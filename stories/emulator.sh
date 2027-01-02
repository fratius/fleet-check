#!/usr/bin/env bash
# On the started simulator (the Story tester workflow): installs the app, lets it take the newest update from Deploy, as
# a phone from Google Play does, and plays the stories.
set -euo pipefail
adb root > /dev/null || true; adb wait-for-device
adb shell 'settings put global auto_time_zone 0; setprop persist.sys.timezone Europe/Berlin; service call alarm 3 s16 Europe/Berlin; settings put global window_animation_scale 0; settings put global transition_animation_scale 0; settings put global animator_duration_scale 0; settings put secure show_ime_with_hard_keyboard 0; svc power stayon true' > /dev/null || true
adb install -r fratius.apk
open() { adb shell monkey -p com.fratius.app -c android.intent.category.LAUNCHER 1 > /dev/null 2>&1; }
# A link opens Chrome's page straight away, not its welcome.
adb shell "echo 'chrome --disable-fre --no-default-browser-check --no-first-run' > /data/local/tmp/chrome-command-line; am set-debug-app --persistent com.android.chrome; pm grant com.android.chrome android.permission.POST_NOTIFICATIONS" > /dev/null 2>&1 || true
# The first start fetches the update, the next one runs it.
open; sleep 50; adb shell am force-stop com.fratius.app; open; sleep 25; adb shell am force-stop com.fratius.app
adb shell "date '+%H:%M, %Z'"
python3 stories/run.py play "$STORIES" || echo "::warning::The run stopped early."
# What the app itself logged when something failed, for the closed report.
adb logcat -d -t 4000 '*:E' ReactNativeJS:V > "$STORY_WORK/logcat.txt" 2> /dev/null || true
