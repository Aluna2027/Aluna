#!/usr/bin/env python3
"""Read the App Store Connect and internal TestFlight state of one uploaded build."""

import os
import pathlib
import re
import runpy
import subprocess
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid


api = runpy.run_path(str(pathlib.Path(__file__).with_name("upload-ios-testflight.py")))


def find_build(opener, token, app_id, version, build):
    result = api["read_apple"](opener, token, "/v1/builds", {
        "filter[app]": app_id, "filter[version]": build, "include": "preReleaseVersion",
    })
    release_versions = {
        row["id"]: row["attributes"]["version"]
        for row in result.get("included", [])
        if row["type"] == "preReleaseVersions"
        and row["attributes"].get("platform") in {None, "IOS"}
    }
    for row in result.get("data", []):
        release = row.get("relationships", {}).get("preReleaseVersion", {}).get("data") or {}
        if release_versions.get(release.get("id")) == version:
            return row
    return None


def check_build(opener, token, bundle, version, build):
    get = api["read_apple"]
    apps = get(opener, token, "/v1/apps", {"filter[bundleId]": bundle})
    app = next((row for row in apps.get("data", [])
                if row["attributes"].get("bundleId") == bundle), None)
    if app is None:
        return "missing", "App Store Connect did not return the requested bundle."

    row = find_build(opener, token, app["id"], version, build)
    if row is None:
        return "processing", "App Store Connect has not listed the uploaded version and build yet."
    state = row["attributes"].get("processingState")
    if state in {"INVALID", "FAILED"}:
        return "invalid", "Apple reported an invalid or failed build."
    if row["attributes"].get("expired"):
        return "invalid", "Apple reported that the TestFlight build expired."
    if state != "VALID":
        return "processing", "Apple has not marked the build as valid."

    path = "/v1/builds/" + urllib.parse.quote(row["id"], safe="")
    detail = get(opener, token, f"{path}/buildBetaDetail")
    beta_state = detail["data"]["attributes"].get("internalBuildState")
    if beta_state in {"MISSING_EXPORT_COMPLIANCE", "IN_EXPORT_COMPLIANCE_REVIEW"}:
        return "compliance", f"Apple processing is valid. Internal TestFlight state: {beta_state}."
    if beta_state != "IN_BETA_TESTING":
        if beta_state in {"PROCESSING_EXCEPTION", "INVALID", "EXPIRED"}:
            return "invalid", f"Apple processing is valid. Internal TestFlight state: {beta_state}."
        if beta_state in {"READY_FOR_BETA_TESTING", "READY_FOR_TESTING"}:
            return "assignment", f"Apple processing is valid. Internal TestFlight state: {beta_state}."
        return "processing", "Apple processing is valid. Internal TestFlight is still pending."

    groups = get(opener, token, f"{path}/betaGroups")
    if any(group["attributes"].get("isInternalGroup") for group in groups.get("data", [])):
        return "available", "Apple processing is valid. The build is available to an internal TestFlight group."
    app_path = "/v1/apps/" + urllib.parse.quote(app["id"], safe="")
    groups = get(opener, token, f"{app_path}/betaGroups")
    if any(group["attributes"].get("isInternalGroup") and group["attributes"].get("hasAccessToAllBuilds")
           for group in groups.get("data", [])):
        return "available", "Apple processing is valid. An internal TestFlight group has access to all builds."
    return "assignment", "Apple processing is valid. No internal TestFlight group is linked to the build."


def main():
    os.umask(0o077)
    bundle = os.environ["ALUNA_IOS_BUNDLE"]
    version = os.environ["ALUNA_ARCHIVE_VERSION"]
    build = os.environ["ALUNA_ARCHIVE_BUILD"]
    key_id = os.environ.get("APPLE_API_KEY_ID", "")
    issuer = os.environ.get("APPLE_API_ISSUER_ID", "")
    private_key = os.environ.pop("APPLE_API_PRIVATE_KEY", "").replace("\\n", "\n").replace("\r\n", "\n").strip()
    if not re.fullmatch(r"[A-Za-z0-9]{10}", key_id) or not private_key.startswith("-----BEGIN PRIVATE KEY-----"):
        raise SystemExit("A valid App Store Connect key ID and .p8 private key are required.")
    try:
        uuid.UUID(issuer)
    except ValueError:
        raise SystemExit("A valid App Store Connect issuer ID is required.") from None

    with tempfile.TemporaryDirectory(dir=os.environ["RUNNER_TEMP"], prefix="aluna-testflight-status.") as scratch:
        path = pathlib.Path(scratch) / "api-key.p8"
        path.write_text(private_key + "\n")
        del private_key
        try:
            token = api["app_store_token"](path, key_id, issuer)
        except (ValueError, subprocess.SubprocessError):
            raise SystemExit("Could not authenticate the App Store Connect status check.") from None

        opener = urllib.request.build_opener(api["RefuseRedirects"]())
        deadline = time.monotonic() + 300
        while True:
            try:
                status, detail = check_build(opener, token, bundle, version, build)
            except urllib.error.HTTPError as error:
                status = "processing" if error.code in {404, 429, 500, 502, 503, 504} else "error"
                detail = f"App Store Connect returned HTTP {error.code} during the read-only status check."
            except (urllib.error.URLError, TimeoutError):
                status, detail = "processing", "App Store Connect was temporarily unreachable."
            if status != "processing" or time.monotonic() >= deadline:
                break
            time.sleep(min(20, max(0, deadline - time.monotonic())))

    print(detail)
    with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as summary:
        summary.write(f"Aluna {version} ({build})\n\n{detail}\n")
    if status == "available":
        print("GO FOR PHYSICAL IPHONE TESTING. The build is available to an internal TestFlight group.")
    elif status in {"invalid", "error", "missing"}:
        raise SystemExit("Internal TestFlight availability could not be verified.")
    else:
        print("::warning::UPLOAD SUCCESS — TESTFLIGHT AVAILABILITY PENDING")


if __name__ == "__main__":
    main()
