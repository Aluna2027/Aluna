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

cd android
./gradlew :app:testDebugUnitTest :app:connectedDebugAndroidTest
