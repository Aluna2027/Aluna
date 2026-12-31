#!/usr/bin/env bash
set -euo pipefail

report_webview() {
  local observation
  observation=$(adb logcat -d -s AlunaAcceptance:I 2>/dev/null | sed -n 's/^.* I AlunaAcceptance: WebView /WebView /p' | tail -1)
  if [[ -n "$observation" ]]; then
    echo "::notice title=Installed WebView::$observation"
  fi
}
trap report_webview EXIT

repo="$PWD"
cd android
./gradlew :app:testDebugUnitTest :app:assembleDebug :app:assembleDebugAndroidTest

# Retain the installed package until its native icon has been copied. Gradle's
# connected test task uninstalls the debuggable package at the end of the run.
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb install -r app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
adb shell wm dismiss-keyguard
adb shell settings put secure show_ime_with_hard_keyboard 1
# Isolate instrumentation from the emulator's launcher window and any launcher ANR dialog.
adb shell am force-stop com.google.android.apps.nexuslauncher
adb shell am start -W -a android.settings.SETTINGS >/dev/null
evidence="$RUNNER_TEMP/aluna-android-evidence"
mkdir -p "$evidence"
adb shell am instrument -w network.aluna.app.test/androidx.test.runner.AndroidJUnitRunner |
  tee "$evidence/instrumentation.txt"
adb logcat -d -s AlunaAcceptance:I >"$evidence/preview-instrumentation.log"

adb exec-out run-as network.aluna.app cat files/aluna-launcher-icon.png >"$evidence/launcher-icon.png"
python3 - "$evidence/launcher-icon.png" <<'PY'
import pathlib, sys
assert pathlib.Path(sys.argv[1]).read_bytes().startswith(bytes.fromhex("89504e470d0a1a0a")), "No installed icon PNG"
PY
status=0
grep -Eq '^OK \([1-9][0-9]* tests?\)' "$evidence/instrumentation.txt" || status=1
bash "$repo/scripts/check-android-launch.sh" || status=1
exit "$status"
