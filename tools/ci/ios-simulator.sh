#!/usr/bin/env bash
# Boots a simulator and installs the built IPA in it: ios-simulator.sh <ipa> <iphone|ipad> <iPhone|iPad>
# The binaries are re-marked for the simulator (same arm64 code on Apple Silicon) and signed ad hoc, so
# nothing is compiled twice. Leaves APP in the job's environment, for the steps that follow.
set -euo pipefail
IPA_FILE=$1 TARGET=$2
export DEVICE_FAMILY=$3

unzip -q "$IPA_FILE" -d sim
APP=$(ls -d sim/Payload/*.app | head -n 1)
python3 tools/ci/check-ios-app.py "$APP" "$TARGET"
python3 tools/ci/ios-device-to-simulator.py "$APP"
# Inside out: frameworks, then the app extensions (Live Activity), then the app.
for f in "$APP"/Frameworks/*.framework "$APP"/Frameworks/*.dylib "$APP"/PlugIns/*.appex/Frameworks/*.framework; do
  if [ -e "$f" ]; then codesign --force --sign - --timestamp=none "$f"; fi
done
for f in "$APP"/PlugIns/*.appex; do
  if [ -e "$f" ]; then codesign --force --sign - --timestamp=none "$f"; fi
done
codesign --force --sign - --timestamp=none "$APP"
echo "APP=$APP" >> "$GITHUB_ENV"

DEVICE=$(xcrun simctl list devices available -j | python3 -c 'import json,sys,os; d=json.load(sys.stdin)["devices"]; print(next(x["udid"] for k,v in sorted(d.items(), reverse=True) if "iOS" in k for x in v if x["name"].startswith(os.environ["DEVICE_FAMILY"])))')
mkdir -p launch
xcrun simctl boot "$DEVICE"
xcrun simctl bootstatus "$DEVICE" -b
xcrun simctl install "$DEVICE" "$APP"
