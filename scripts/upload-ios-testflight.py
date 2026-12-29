#!/usr/bin/env python3
"""Upload a manually exported Aluna IPA and check its internal TestFlight availability."""

import base64
import json
import os
import pathlib
import re
import subprocess
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid


class RefuseRedirects(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def app_store_token(key_path, key_id, issuer_id):
    def encode(data):
        return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")

    now = int(time.time())
    header = {"alg": "ES256", "typ": "JWT", "kid": key_id}
    claims = {"iss": issuer_id, "iat": now, "exp": now + 600, "aud": "appstoreconnect-v1"}
    unsigned = ".".join(encode(json.dumps(part).encode()) for part in (header, claims))
    der = subprocess.check_output(
        ["/usr/bin/openssl", "dgst", "-sha256", "-sign", key_path], input=unsigned.encode("ascii")
    )
    parsed = subprocess.check_output(
        ["/usr/bin/openssl", "asn1parse", "-inform", "DER"], input=der
    ).decode("ascii")
    integers = re.findall(r"prim:\s*INTEGER\s*:([0-9A-Fa-f]+)", parsed)
    if len(integers) != 2:
        raise ValueError("Unexpected App Store Connect signature encoding.")
    signature = b"".join(int(part, 16).to_bytes(32, "big") for part in integers)
    return f"{unsigned}.{encode(signature)}"


def read_apple(opener, token, path, query=None):
    url = f"https://api.appstoreconnect.apple.com{path}"
    if query:
        url += "?" + urllib.parse.urlencode(query)
    request = urllib.request.Request(
        url, headers={"Authorization": f"Bearer {token}", "Accept": "application/json"}
    )
    with opener.open(request, timeout=15) as response:
        return json.load(response)


def build_status(opener, token, app_id, version, build):
    result = read_apple(opener, token, "/v1/builds", {
        "filter[app]": app_id, "filter[version]": build, "include": "preReleaseVersion",
    })
    release_versions = {
        row["id"]: row["attributes"]["version"]
        for row in result.get("included", [])
        if row["type"] == "preReleaseVersions"
    }
    for row in result.get("data", []):
        release = row.get("relationships", {}).get("preReleaseVersion", {}).get("data") or {}
        if release_versions.get(release.get("id")) != version:
            continue
        state = row["attributes"].get("processingState")
        if state in {"FAILED", "INVALID"}:
            return "invalid"
        if state != "VALID" or row["attributes"].get("expired"):
            return "pending"
        path = "/v1/builds/" + urllib.parse.quote(row["id"], safe="")
        beta = read_apple(opener, token, f"{path}/buildBetaDetail")
        beta_state = beta["data"]["attributes"].get("internalBuildState")
        if beta_state != "IN_BETA_TESTING":
            return "pending"
        groups = read_apple(opener, token, f"{path}/betaGroups")
        if any(group["attributes"].get("isInternalGroup") for group in groups.get("data", [])):
            return "available"
    return "pending"


def wait_for_testflight(token, bundle, version, build):
    opener = urllib.request.build_opener(RefuseRedirects())
    deadline = time.monotonic() + 480
    app_id = None
    while time.monotonic() < deadline:
        try:
            if app_id is None:
                apps = read_apple(opener, token, "/v1/apps", {"filter[bundleId]": bundle})
                app_id = next(
                    (row["id"] for row in apps.get("data", []) if row["attributes"].get("bundleId") == bundle),
                    None,
                )
            if app_id is not None:
                status = build_status(opener, token, app_id, version, build)
                if status != "pending":
                    return status
        except urllib.error.HTTPError as error:
            if error.code not in {404, 429, 500, 502, 503, 504}:
                print(f"App Store Connect availability check returned HTTP {error.code}.")
                return "pending"
        except (urllib.error.URLError, TimeoutError):
            pass
        remaining = deadline - time.monotonic()
        if remaining > 0:
            time.sleep(min(30, remaining))
    return "pending"


def main():
    os.umask(0o077)
    runner_temp = pathlib.Path(os.environ["RUNNER_TEMP"])
    ipas = list((runner_temp / "aluna-testflight-export").glob("*.ipa"))
    if len(ipas) != 1 or not ipas[0].stat().st_size:
        raise SystemExit("Expected one manually signed App Store IPA.")
    key_id = os.environ.get("APPLE_API_KEY_ID", "")
    issuer_id = os.environ.get("APPLE_API_ISSUER_ID", "")
    if not re.fullmatch(r"[A-Za-z0-9]{10}", key_id):
        raise SystemExit("A valid App Store Connect key ID is required.")
    try:
        uuid.UUID(issuer_id)
    except ValueError:
        raise SystemExit("A valid App Store Connect issuer ID is required.") from None
    private_key = os.environ.pop("APPLE_API_PRIVATE_KEY", "")
    private_key = private_key.replace("\\n", "\n").replace("\r\n", "\n").strip()
    if not private_key.startswith("-----BEGIN PRIVATE KEY-----"):
        raise SystemExit("A valid App Store Connect .p8 private key is required.")

    version = os.environ["ALUNA_ARCHIVE_VERSION"]
    build = os.environ["ALUNA_ARCHIVE_BUILD"]
    with tempfile.TemporaryDirectory(dir=runner_temp, prefix="aluna-testflight-upload.") as temporary:
        directory = pathlib.Path(temporary)
        private_keys = directory / "private_keys"
        private_keys.mkdir(mode=0o700)
        key_path = private_keys / f"AuthKey_{key_id}.p8"
        key_path.write_text(private_key + "\n")
        del private_key
        try:
            upload = subprocess.run(
                ["xcrun", "altool", "--upload-app", "--type", "ios", "--file", ipas[0],
                 "--apiKey", key_id, "--apiIssuer", issuer_id, "--output-format", "json"],
                cwd=directory, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=420,
            )
        except subprocess.TimeoutExpired:
            raise SystemExit("The App Store upload timed out. Check Apple processing before retrying.") from None
        if upload.returncode:
            codes = sorted(set(re.findall(rb"\bITMS-\d{5}\b", upload.stdout)))
            details = ", ".join(code.decode("ascii") for code in codes)
            suffix = f" ({details})" if details else ""
            raise SystemExit(f"App Store Connect upload failed with exit code {upload.returncode}{suffix}.")
        print(f"App Store Connect accepted version {version}, build {build}.", flush=True)

        try:
            token = app_store_token(key_path, key_id, issuer_id)
            status = wait_for_testflight(token, os.environ["ALUNA_IOS_BUNDLE"], version, build)
        except (KeyError, ValueError, subprocess.SubprocessError):
            status = "pending"
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as summary:
            summary.write(f"App Store Connect accepted Aluna {version} ({build}).\n\n")
            summary.write(f"Internal TestFlight availability: **{status}**.\n")
        if status == "invalid":
            raise SystemExit("Apple reported that TestFlight processing failed.")
        if status == "pending":
            print("::warning::UPLOAD SUCCESS — TESTFLIGHT AVAILABILITY PENDING")
        else:
            print("GO FOR PHYSICAL IPHONE TESTING. The build is available to an internal TestFlight group.")


if __name__ == "__main__":
    main()
