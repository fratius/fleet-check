#!/bin/bash
# Diagnose only: `start.sh DIR` serves that copy of the app to Expo Go on port 8081.
cd "$1"
export EXPO_OVERRIDE_METRO_CONFIG=$PWD/preview/metro.config.js FLEET_TEST_MODE=1 EXPO_OFFLINE=1 CI=1 EXPO_NO_TELEMETRY=1
export FIREBASE_WEB_CONFIG='{"apiKey":"preview","appId":"preview","projectId":"preview"}'
export REACT_NATIVE_PACKAGER_HOSTNAME=127.0.0.1
exec npx expo start --go --lan --port 8081 --no-dev --minify
