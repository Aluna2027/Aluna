#!/usr/bin/env bash
set -euo pipefail

app="$RUNNER_TEMP/aluna-ios/Build/Products/Debug-iphonesimulator/App.app"
evidence="$RUNNER_TEMP/aluna-ios-evidence"
mkdir -p "$evidence"
device=$(xcrun simctl list devices available --json | python3 -c '
import json, sys
devices = json.load(sys.stdin)["devices"]
for runtime in reversed(devices.values()):
    for device in runtime:
        if device["name"].startswith("iPhone ") and device["isAvailable"]:
            print(device["udid"])
            raise SystemExit
raise SystemExit("No iPhone simulator runtime")
')

xcrun simctl boot "$device"
trap 'xcrun simctl shutdown "$device" || true' EXIT
xcrun simctl bootstatus "$device" -b
xcrun simctl install "$device" "$app"
xcrun simctl io "$device" screenshot "$evidence/home-after-install.png"
xcrun simctl launch "$device" network.aluna.app

for attempt in {1..15}; do
  if xcrun simctl spawn "$device" log show --last 2m --style compact \
      --predicate 'eventMessage CONTAINS "Aluna Preview access prompt displayed"' \
      | grep -F 'Aluna Preview access prompt displayed' >"$evidence/preview-observation.log"; then
    xcrun simctl io "$device" screenshot "$evidence/protected-preview.png"
    cat "$evidence/preview-observation.log"
    exit 0
  fi
  sleep 2
done
xcrun simctl io "$device" screenshot "$evidence/preview-prompt-not-observed.png"
echo "The installed simulator app did not show the scoped access prompt." >&2
exit 1
