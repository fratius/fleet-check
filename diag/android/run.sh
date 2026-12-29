#!/bin/bash
# Diagnose only: inside the emulator action.
OUT=$RUNNER_TEMP/out; mkdir -p "$OUT"
adb install -r expogo.apk
adb shell settings put global window_animation_scale 1
adb reverse tcp:8081 tcp:8081; adb reverse tcp:8090 tcp:8090
(node diag/files.mjs > "$RUNNER_TEMP/files.log" 2>&1 &)
for V in today changed; do
  DIR=$PWD; [ $V = today ] && DIR="$RUNNER_TEMP/base"
  setsid diag/start.sh "$DIR" > "$RUNNER_TEMP/metro-$V.log" 2>&1 &
  M=$!
  for i in $(seq 60); do curl -s localhost:8081/status | grep -q running && break; sleep 2; done
  URL=$(curl -s -H 'expo-platform: android' -H 'accept: application/expo+json,application/json' localhost:8081/ | jq -r '.launchAsset.url')
  curl -s -o /dev/null -w 'bundle %{http_code} %{size_download} %{time_total}s\n' "$URL"
  adb shell am force-stop host.exp.exponent
  adb shell am start -a android.intent.action.VIEW -d exp://127.0.0.1:8081 host.exp.exponent
  timeout 1200 python3 diag/android/drags.py $V "$OUT" || true
  kill -- -$M || true; pkill -f "expo start" || true; sleep 3
done
echo "=====RESULTS"; cat "$OUT/results.txt"; echo "=====END"
tail -12 "$RUNNER_TEMP"/metro-*.log; tail -6 "$RUNNER_TEMP/files.log"
for f in $(ls "$OUT"/*.jpg | head -14); do echo "=====JPG $(basename "${f%.jpg}") $(base64 -w0 "$f")"; done
