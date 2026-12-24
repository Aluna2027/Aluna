#!/usr/bin/env bash
set -euo pipefail

evidence="$RUNNER_TEMP/aluna-android-evidence"
app=network.aluna.app
activity="$app/.MainActivity"
remote_video=/sdcard/aluna-neon-ignition.mp4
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

# Make the loading state observable on the recording. Only the test device's
# network is slowed. The app starts its WebView normally.
adb emu network delay 350
adb shell settings put global animator_duration_scale 1
adb shell am force-stop "$app"
adb logcat -c
adb shell screenrecord --size 540x960 --bit-rate 2000000 --time-limit 5 "$remote_video" &
recording=$!
sleep 1
adb shell am start -W -n "$activity" >"$evidence/cold-start.txt"
sleep 0.45
adb exec-out screencap -p >"$evidence/startup.png"
wait "$recording"
adb pull "$remote_video" "$evidence/neon-ignition.mp4"
adb shell pidof "$app" | tr -d '\r' >"$evidence/cold-pid.txt"

adb shell input keyevent KEYCODE_HOME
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
