#!/bin/bash
# Diagnose only: inside the emulator action.
OUT=$RUNNER_TEMP/out; mkdir -p "$OUT"
adb install -r expogo.apk
adb shell settings put global window_animation_scale 1
adb reverse tcp:8081 tcp:8081; adb reverse tcp:8090 tcp:8090
(node diag/files.mjs > "$RUNNER_TEMP/files.log" 2>&1 &)
for V in changed today; do
  DIR=$PWD; [ $V = today ] && DIR="$RUNNER_TEMP/base"
  setsid diag/start.sh "$DIR" > "$RUNNER_TEMP/metro-$V.log" 2>&1 &
  M=$!
  for i in $(seq 60); do curl -s localhost:8081/status | grep -q running && break; sleep 2; done
  curl -s -H 'expo-platform: android' -H 'accept: application/expo+json,application/json' localhost:8081/ | head -c 600; echo
  URL=$(curl -s -H 'expo-platform: android' -H 'accept: application/expo+json,application/json' localhost:8081/ | jq -r '.launchAsset.url')
  [ -n "$URL" ] || URL="http://localhost:8081/node_modules/expo-router/entry.bundle?platform=android&dev=false&hot=false&lazy=true&minify=true&transform.engine=hermes&transform.bytecode=1&transform.routerRoot=src%2Fapp&transform.reactCompiler=true&unstable_transformProfile=hermes-stable"
  curl -s -o /dev/null -w 'bundle %{http_code} %{size_download} %{time_total}s\n' "$URL"
  adb shell am force-stop host.exp.exponent; sleep 3
  adb shell am start -a android.intent.action.VIEW -d exp://127.0.0.1:8081 host.exp.exponent
  timeout 1200 python3 diag/android/drags.py $V "$OUT" || true
  echo "--- logcat $V"; adb logcat -d -b crash | tail -40; adb logcat -d | grep -E "ReactNativeJS|unknown:ReactNative|AndroidRuntime|GESTURE HANDLER" | tail -30; adb logcat -c
  kill -- -$M || true; pkill -f "expo start" || true; sleep 3
done
echo "=====RESULTS"; cat "$OUT/results.txt"; echo "=====END"
for f in "$RUNNER_TEMP"/metro-*.log "$RUNNER_TEMP/files.log"; do echo "--- $f"; tail -n 12 "$f"; done
for f in $(ls "$OUT"/*.jpg | head -24); do echo "=====JPG $(basename "${f%.jpg}") $(base64 -w0 "$f")"; done
