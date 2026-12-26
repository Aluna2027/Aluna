#!/usr/bin/env bash
set -euo pipefail

evidence="$RUNNER_TEMP/aluna-android-evidence"
app=network.aluna.app
activity="$app/.MainActivity"
original_scale=$(adb shell settings get global animator_duration_scale | tr -d '\r')

restore_settings() {
  adb emu network delay none >/dev/null || true
  if [[ "$original_scale" == null ]]; then
    adb shell settings delete global animator_duration_scale >/dev/null || true
  else
    adb shell settings put global animator_duration_scale "$original_scale" || true
  fi
}
trap restore_settings EXIT

adb shell settings put global animator_duration_scale 1

record_cold_start() {
  local name="$1" remote_video="/sdcard/aluna-$1.mp4" recording
  adb shell am force-stop "$app"
  adb logcat -c
  adb shell screenrecord --bit-rate 4000000 --time-limit 8 "$remote_video" &
  recording=$!
  sleep 1
  adb shell am start -W -n "$activity" >"$evidence/$name-start.txt"
  wait "$recording"
  adb pull "$remote_video" "$evidence/$name.mp4"
  adb logcat -d -v epoch -s AlunaStartup:I >"$evidence/$name.log"
  python3 - "$evidence/$name.log" <<'PY'
import sys
from pathlib import Path

lines = Path(sys.argv[1]).read_text().splitlines()

def timestamp(event):
    return float(next(line.split()[0] for line in lines if event in line))

started = timestamp("ignition started")
lit = timestamp("logo fully lit")
removed = timestamp("cover removed")
assert lit - started >= 0.749, lines
assert removed - lit >= 0.299, lines
if any("preview prompt shown" in line for line in lines):
    assert timestamp("preview prompt shown") >= removed, lines
print(f"Illumination: {lit - started:.3f}s. Full logo before reveal: {removed - lit:.3f}s.")
PY
}

# Capture normal networking and a delayed response separately.
adb emu network delay none
record_cold_start neon-ignition
adb emu network delay 1500
record_cold_start neon-ignition-slow
adb emu network delay none
adb shell pidof "$app" | tr -d '\r' >"$evidence/cold-pid.txt"

adb shell am start -W -a android.settings.SETTINGS >"$evidence/background-app.txt"
adb shell am start -W -n "$activity" >"$evidence/warm-start.txt"
adb shell pidof "$app" | tr -d '\r' >"$evidence/warm-pid.txt"
cmp "$evidence/cold-pid.txt" "$evidence/warm-pid.txt"
adb logcat -d -s AlunaStartup:I >"$evidence/cold-warm-startup.log"
[[ "$(grep -c 'ignition started' "$evidence/cold-warm-startup.log")" == 1 ]]

adb shell am force-stop "$app"
adb shell settings put global animator_duration_scale 0
adb shell am start -W -n "$activity" >"$evidence/reduced-motion-start.txt"
sleep 0.4
adb exec-out screencap -p >"$evidence/reduced-motion.png"
adb logcat -d -s AlunaStartup:I >"$evidence/startup.log"
[[ "$(grep -c 'static reduced motion' "$evidence/startup.log")" == 1 ]]
[[ "$(grep -c 'ignition started' "$evidence/startup.log")" == 1 ]]
