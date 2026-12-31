#!/usr/bin/env bash
set +x
set -euo pipefail

for name in APPLE_DISTRIBUTION_P12_BASE64 APPLE_DISTRIBUTION_P12_PASSWORD APPLE_APP_STORE_PROFILE_BASE64; do
  if [[ -z "${!name:-}" ]]; then
    echo "::error::Missing $name in the ios-testflight environment." >&2
    exit 1
  fi
done
p12_password=$APPLE_DISTRIBUTION_P12_PASSWORD
unset APPLE_DISTRIBUTION_P12_PASSWORD

umask 077
signing_dir=$(mktemp -d "$RUNNER_TEMP/aluna-signing.XXXXXXXX")
keychain="$signing_dir/signing.keychain-db"
installed_profile=
cleanup() {
  set +e
  if [[ -s "$signing_dir/keychains.txt" ]]; then
    python3 - "$signing_dir/keychains.txt" <<'PYKEYCHAINS'
import pathlib
import shlex
import subprocess
import sys

original = shlex.split(pathlib.Path(sys.argv[1]).read_text())
subprocess.run(["security", "list-keychains", "-d", "user", "-s", *original], check=True)
PYKEYCHAINS
  fi
  if [[ -f "$keychain" ]]; then
    security delete-keychain "$keychain" >/dev/null 2>&1
  fi
  if [[ -n "$installed_profile" ]]; then
    rm -f "$installed_profile"
  fi
  rm -rf "$signing_dir"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

python3 - "$signing_dir" <<'PYASSETS'
import base64
import binascii
import os
import pathlib
import sys

directory = pathlib.Path(sys.argv[1])
for variable, filename in (
    ("APPLE_DISTRIBUTION_P12_BASE64", "distribution.p12"),
    ("APPLE_APP_STORE_PROFILE_BASE64", "app-store.mobileprovision"),
):
    try:
        content = base64.b64decode("".join(os.environ[variable].split()), validate=True)
    except binascii.Error:
        raise SystemExit(f"{variable} must contain base64-encoded signing data.") from None
    if not content:
        raise SystemExit(f"{variable} is empty.")
    (directory / filename).write_bytes(content)
PYASSETS
unset APPLE_DISTRIBUTION_P12_BASE64 APPLE_APP_STORE_PROFILE_BASE64

keychain_password=$(openssl rand -hex 32)
security list-keychains -d user > "$signing_dir/keychains.txt"
security create-keychain -p "$keychain_password" "$keychain"
security set-keychain-settings -lut 2700 "$keychain"
security unlock-keychain -p "$keychain_password" "$keychain"
security list-keychains -d user -s "$keychain"
xcrun clang -Wno-deprecated-declarations -framework CoreFoundation -framework Security \
  scripts/import-ios-signing-identity.c -o "$signing_dir/import-signing-identity"
APPLE_DISTRIBUTION_P12_PASSWORD="$p12_password" \
  "$signing_dir/import-signing-identity" "$signing_dir/distribution.p12" "$keychain"
unset p12_password
rm -f "$signing_dir/distribution.p12"
security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$keychain_password" "$keychain" \
  > /dev/null 2>&1
unset keychain_password

security cms -D -i "$signing_dir/app-store.mobileprovision" > "$signing_dir/profile.plist"
security find-identity -v -p codesigning "$keychain" > "$signing_dir/identities.txt"
python3 - "$signing_dir" <<'PYPROFILE'
import datetime
import hashlib
import os
import pathlib
import plistlib
import re
import sys
import uuid

directory = pathlib.Path(sys.argv[1])
with (directory / "profile.plist").open("rb") as source:
    profile = plistlib.load(source)
team = os.environ["ALUNA_IOS_TEAM"]
bundle = os.environ["ALUNA_IOS_BUNDLE"]
entitlements = profile["Entitlements"]
application_ids = {f"{prefix}.{bundle}" for prefix in profile["ApplicationIdentifierPrefix"]}
if (
    team not in profile["TeamIdentifier"]
    or entitlements.get("com.apple.developer.team-identifier") != team
    or entitlements.get("application-identifier") not in application_ids
):
    raise SystemExit("The App Store provisioning profile belongs to a different Apple team or bundle.")
if (
    profile.get("ProvisionedDevices")
    or profile.get("ProvisionsAllDevices")
    or entitlements.get("get-task-allow")
    or not entitlements.get("beta-reports-active")
):
    raise SystemExit("An App Store distribution provisioning profile is required.")
if not entitlements.get("com.apple.developer.associated-domains"):
    raise SystemExit("The provisioning profile must allow Associated Domains.")
expires = profile["ExpirationDate"].replace(tzinfo=datetime.timezone.utc)
if expires <= datetime.datetime.now(datetime.timezone.utc):
    raise SystemExit("The App Store provisioning profile has expired.")

identity_output = (directory / "identities.txt").read_text()
identities = {
    digest.upper()
    for digest in re.findall(
        r'^\s*\d+\)\s+([0-9A-Fa-f]{40})\s+"(?:Apple|iPhone) Distribution:',
        identity_output,
        flags=re.MULTILINE,
    )
}
profile_certificates = {
    hashlib.sha1(certificate).hexdigest().upper()
    for certificate in profile["DeveloperCertificates"]
}
matching_identities = identities & profile_certificates
if len(matching_identities) != 1:
    raise SystemExit("Supply one valid Apple Distribution identity matching the App Store provisioning profile.")

profile_uuid = str(uuid.UUID(profile["UUID"])).upper()
profile_name = profile.get("Name")
if not isinstance(profile_name, str) or not profile_name.strip():
    raise SystemExit("The App Store provisioning profile has no name for Xcode to select.")
identity = matching_identities.pop()
(directory / "profile-uuid").write_text(profile_uuid)
(directory / "profile-name").write_text(profile_name)
(directory / "identity").write_text(identity)
with (directory / "ExportOptions.plist").open("wb") as target:
    plistlib.dump({
        "destination": "export",
        "method": "app-store-connect",
        "signingStyle": "manual",
        "signingCertificate": identity,
        "provisioningProfiles": {bundle: profile_name},
        "teamID": team,
        "manageAppVersionAndBuildNumber": False,
    }, target)
print("Validated the Apple Distribution identity and matching App Store profile.")
PYPROFILE

profile_uuid=$(cat "$signing_dir/profile-uuid")
profile_name=$(cat "$signing_dir/profile-name")
identity=$(cat "$signing_dir/identity")
profile_directory="$HOME/Library/Developer/Xcode/UserData/Provisioning Profiles"
mkdir -p "$profile_directory"
profile_path="$profile_directory/$profile_uuid.mobileprovision"
if [[ -e "$profile_path" ]]; then
  echo '::error::A profile with this UUID is already installed. Use a clean signing runner.' >&2
  exit 1
fi
installed_profile="$profile_path"
cp "$signing_dir/app-store.mobileprovision" "$installed_profile"

archive="$signing_dir/Aluna.xcarchive"
echo '::group::Archive the manually signed iOS app'
xcodebuild archive \
  -project ios/App/App.xcodeproj \
  -scheme App \
  -configuration Release \
  -destination 'generic/platform=iOS' \
  -archivePath "$archive" \
  ALUNA_RELEASE_SIGNING_STYLE=Manual \
  ALUNA_RELEASE_SIGNING_IDENTITY="$identity" \
  ALUNA_RELEASE_SIGNING_PROFILE="$profile_name" \
  ALUNA_RELEASE_SIGNING_TEAM="$ALUNA_IOS_TEAM" \
  OTHER_CODE_SIGN_FLAGS="--keychain \"$keychain\"" \
  ALUNA_DOMAIN="$ALUNA_PREVIEW_HOST"
echo '::endgroup::'

app="$archive/Products/Applications/App.app"
test -s "$app/public/index.html"
codesign --verify --strict "$app"
codesign -d --entitlements :- "$app" > "$signing_dir/app-entitlements.plist" 2> /dev/null
security cms -D -i "$app/embedded.mobileprovision" > "$signing_dir/archived-profile.plist"
python3 - "$app" "$signing_dir/app-entitlements.plist" "$signing_dir/archived-profile.plist" "$profile_uuid" <<'PYPREVIEW'
import json
import os
import pathlib
import plistlib
import re
import sys

app = pathlib.Path(sys.argv[1])
with pathlib.Path(sys.argv[3]).open("rb") as source:
    profile = plistlib.load(source)
if profile.get("UUID", "").upper() != sys.argv[4]:
    raise SystemExit("The archive must embed the validated App Store provisioning profile.")
host = os.environ["ALUNA_PREVIEW_HOST"]
server = json.loads((app / "capacitor.config.json").read_text())["server"]
if server["url"] != f"https://{host}" or server.get("cleartext") is not False:
    raise SystemExit("The archived Capacitor app must target the protected HTTPS Aluna Preview.")
with pathlib.Path(sys.argv[2]).open("rb") as source:
    entitlements = plistlib.load(source)
if f"applinks:{host}" not in entitlements.get("com.apple.developer.associated-domains", []):
    raise SystemExit("The archived signature must include the Aluna Preview associated domain.")
with (app / "Info.plist").open("rb") as source:
    metadata = plistlib.load(source)
if metadata["CFBundleIdentifier"] != os.environ["ALUNA_IOS_BUNDLE"]:
    raise SystemExit("The archived app has an unexpected bundle identifier.")
version = metadata["CFBundleShortVersionString"]
build = metadata["CFBundleVersion"]
if not all(re.fullmatch(r"[0-9]+(?:\.[0-9]+){0,2}", item) for item in (version, build)):
    raise SystemExit("The archived iOS version or build number is invalid.")
with open(os.environ["GITHUB_OUTPUT"], "a") as output:
    output.write(f"version={version}\nbuild={build}\n")
print(f"Verified the signed Aluna Preview archive. Version {version}, build {build}.")
PYPREVIEW

echo '::group::Export the App Store IPA with manual signing'
xcodebuild -exportArchive \
  -archivePath "$archive" \
  -exportOptionsPlist "$signing_dir/ExportOptions.plist" \
  -exportPath "$RUNNER_TEMP/aluna-testflight-export"
echo '::endgroup::'
