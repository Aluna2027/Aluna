#!/usr/bin/env bash
set -euo pipefail

configuration=${IOS_PREVIEW_CONFIGURATION:-Debug}
app="$RUNNER_TEMP/aluna-ios/Build/Products/$configuration-iphonesimulator/App.app"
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
app_id=network.aluna.app

wait_for_preview_prompt() {
  for attempt in {1..15}; do
    if xcrun simctl spawn "$device" log show --last 2m --style compact \
        --predicate 'process == "App" AND eventMessage CONTAINS "Aluna Preview access prompt displayed"' \
        | grep -F 'Aluna Preview access prompt displayed' >"$evidence/preview-observation.log"; then
      xcrun simctl io "$device" screenshot "$evidence/protected-preview.png"
      cat "$evidence/preview-observation.log"
      return 0
    fi
    sleep 2
  done
  xcrun simctl io "$device" screenshot "$evidence/preview-prompt-not-observed.png"
  echo "The installed simulator app did not show the scoped access prompt." >&2
  return 1
}

if [[ "$configuration" == Release ]]; then
  xcrun simctl launch "$device" "$app_id" | tee "$evidence/cold-start.txt"
  wait_for_preview_prompt
  exit 0
fi

xcrun simctl io "$device" screenshot "$evidence/home-after-install.png"
# Bound recording independently of simulator boot and app checks. Reset the
# inherited background SIGINT disposition so simctl can finalize the movie.
python3 - "$device" "$evidence/neon-ignition.mp4" >"$evidence/recorder.log" 2>&1 <<'PYVIDEO' &
import os
import signal
import subprocess
import sys
from pathlib import Path

signal.signal(signal.SIGINT, signal.SIG_DFL)
device, output = sys.argv[1:]
process = subprocess.Popen(
    ["xcrun", "simctl", "io", device, "recordVideo", "--codec=h264", "--force", output],
    start_new_session=True,
)
try:
    process.wait(timeout=20)
except subprocess.TimeoutExpired:
    os.killpg(process.pid, signal.SIGINT)
    try:
        process.wait(timeout=8)
    except subprocess.TimeoutExpired:
        os.killpg(process.pid, signal.SIGTERM)
        try:
            process.wait(timeout=3)
        except subprocess.TimeoutExpired:
            os.killpg(process.pid, signal.SIGKILL)
            process.wait()
if not Path(output).is_file() or Path(output).stat().st_size == 0:
    sys.exit("Simulator recording was not saved")
PYVIDEO
recorder=$!
# Wait for the simulator recorder to attach before starting the process.
for attempt in {1..30}; do
  if grep -qi 'recording started' "$evidence/recorder.log" || [[ -s "$evidence/neon-ignition.mp4" ]]; then
    break
  fi
  kill -0 "$recorder"
  sleep 0.25
done
xcrun simctl launch "$device" "$app_id" | tee "$evidence/cold-start.txt"
sleep 0.4
xcrun simctl io "$device" screenshot "$evidence/startup.png"

prompt_result=0
wait_for_preview_prompt || prompt_result=$?
wait "$recorder"
if [[ "$prompt_result" != 0 ]]; then
  exit "$prompt_result"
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
