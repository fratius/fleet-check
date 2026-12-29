#!/bin/bash
# Diagnose only: `patch.sh DIR` gives that copy of the app the sample company, and the models from this computer.
set -e
HERE=$(cd "$(dirname "$0")/.." && pwd); D=$1
[ "$HERE" = "$D" ] || cp "$HERE/preview/native-world.js" "$D/preview/"
for f in app auth firestore functions storage; do
  { echo "import '../native-world';"; cat "$D/preview/fakes/$f.js"; } > "$D/f.tmp" && mv "$D/f.tmp" "$D/preview/fakes/$f.js"
done
perl -0pi -e "s/export function webAppUrl\(\) \{/export function webAppUrl(): string {\n  if (typeof document === 'undefined') return 'http:\/\/127.0.0.1:8090';/" "$D/src/lib/people.ts"
# (Expo Go on Android can't load the notifications package, and the start picture stays on.)
perl -0pi -e "s/mod = Platform\.OS === 'web' \|\| .*?;/mod = null;/s" "$D/src/lib/nativepush.ts"
grep -n "mod = null" "$D/src/lib/nativepush.ts"
