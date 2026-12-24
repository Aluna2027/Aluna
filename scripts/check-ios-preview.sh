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
app_id=network.aluna.app
xcrun simctl io "$device" recordVideo --codec=h264 --force "$evidence/neon-ignition.mp4" &
recorder=$!
trap 'kill -INT "$recorder" 2>/dev/null || true; xcrun simctl shutdown "$device" || true' EXIT
sleep 1
xcrun simctl launch "$device" "$app_id" | tee "$evidence/cold-start.txt"
sleep 0.4
xcrun simctl io "$device" screenshot "$evidence/startup.png"

prompt_found=0
for attempt in {1..15}; do
  if xcrun simctl spawn "$device" log show --last 2m --style compact \
      --predicate 'process == "App" AND eventMessage CONTAINS "Aluna Preview access prompt displayed"' \
      | grep -F 'Aluna Preview access prompt displayed' >"$evidence/preview-observation.log"; then
    xcrun simctl io "$device" screenshot "$evidence/protected-preview.png"
    cat "$evidence/preview-observation.log"
    prompt_found=1
    break
  fi
  sleep 2
done
kill -INT "$recorder" 2>/dev/null || true
wait "$recorder" || true
trap 'xcrun simctl shutdown "$device" || true' EXIT
if [[ "$prompt_found" != 1 ]]; then
  xcrun simctl io "$device" screenshot "$evidence/preview-prompt-not-observed.png"
  echo "The installed simulator app did not show the scoped access prompt." >&2
  exit 1
fi

# Switch apps to create a warm foreground return without terminating Aluna.
xcrun simctl launch "$device" com.apple.mobilesafari >/dev/null
xcrun simctl launch "$device" "$app_id" | tee "$evidence/warm-start.txt"
cmp "$evidence/cold-start.txt" "$evidence/warm-start.txt"
startup_logs() {
  xcrun simctl spawn "$device" log show --last 4m --style compact \
      --predicate 'process == "App" AND eventMessage CONTAINS "AlunaStartup"'
}
startup_logs >"$evidence/cold-warm-startup.log"
[[ "$(grep -c 'ignition started' "$evidence/cold-warm-startup.log")" == 1 ]]

# Simulator runtime settings differ by version. Credit reduced motion only
# when the installed app actually reports the accessibility state.
xcrun simctl terminate "$device" "$app_id"
xcrun simctl spawn "$device" defaults write com.apple.Accessibility ReduceMotionEnabled -bool true
xcrun simctl launch "$device" "$app_id" >"$evidence/reduced-motion-start.txt"
sleep 1
startup_logs >"$evidence/startup.log"
if grep -q 'static reduced motion' "$evidence/startup.log"; then
  xcrun simctl io "$device" screenshot "$evidence/reduced-motion.png"
  echo 'iOS Reduce Motion observed in the installed app.'
else
  echo 'iOS Reduce Motion was not observed on this simulator runtime.' | tee "$evidence/reduced-motion-not-observed.txt"
fi
