#!/usr/bin/env bash
set -euo pipefail

report_webview() {
  local observation
  mkdir -p "$RUNNER_TEMP/aluna-android-evidence"
  icon="$RUNNER_TEMP/aluna-android-evidence/launcher-icon.png"
  if adb exec-out run-as network.aluna.app cat files/aluna-launcher-icon.png >"$icon" &&
    python3 -c 'import pathlib,sys; sys.exit(not pathlib.Path(sys.argv[1]).read_bytes().startswith(bytes.fromhex("89504e470d0a1a0a")))' "$icon"; then
    echo "Captured the installed adaptive icon at 48 dp."
  else
    printf '%s\n' 'No icon raster is available from the installed package.'
    mv "$RUNNER_TEMP/aluna-android-evidence/launcher-icon.png" "$RUNNER_TEMP/aluna-android-evidence/icon-capture-error.txt"
  fi
  observation=$(adb logcat -d -s AlunaAcceptance:I 2>/dev/null | sed -n 's/^.* I AlunaAcceptance: WebView /WebView /p' | tail -1)
  if [[ -n "$observation" ]]; then
    echo "::notice title=Installed WebView::$observation"
  fi
}
trap report_webview EXIT

cd android
./gradlew :app:testDebugUnitTest :app:connectedDebugAndroidTest
