#!/bin/bash
# The APK for the phone opens and stays open; then a look at Map on Android with made-up trips (a second build that keeps everything on the phone).
set -u; A=qa/emu; mkdir -p $A; PKG=com.minionlabs.orbit; n=0
snap() { n=$((n+1)); adb exec-out screencap -p > $A/x.png; convert $A/x.png -resize 540x -quality 60 $A/x.jpg; node -e '
const fs=require("fs");const s=fs.readFileSync(process.argv[1]).toString("base64"),n=Math.ceil(s.length/7600);for(let i=0;i<n;i++)console.log("@@P|"+process.argv[2]+"|"+i+"|"+n+"|"+s.slice(i*7600,(i+1)*7600))' $A/x.jpg "apk-$(printf %02d $n)-$1"; }
q() { node qa/cdp.mjs "$@"; }
dead() { echo "== $1: alive $(adb shell pidof $PKG | tr -d '\r')"; adb logcat -d | grep -E "FATAL EXCEPTION|AndroidRuntime: |Process: com.minionlabs" | head -12; adb logcat -c; }
start() { adb shell am force-stop $PKG; adb shell am start -W -n $PKG/.MainActivity | grep -i total; sleep "${1:-7}"; P=$(adb shell pidof $PKG | tr -d '\r'); adb forward tcp:9222 localabstract:webview_devtools_remote_$P > /dev/null; }
adb install -r "$1"; adb root > /dev/null 2>&1; sleep 2; start 14; q seed tirth; start 14; q go trip-tirth; sleep 6; q tap "^Map$"; sleep 12; q tap "Open the map full screen"; sleep 9; snap full; adb shell input keyevent 4; sleep 9; snap full-after-back
q tap "Near this stop"; sleep 12; snap near; adb shell input keyevent 4; sleep 9; snap near-after-back
q tap "^All\s*days"; sleep 9; snap all; q tap "^Make a trip video"; sleep 8; q tap "^Pause"; sleep 1; q tap "^Make the video"; for i in 1 2 3 4 5 6 7 8 9; do sleep 40; q js qa/said.js; done; snap video; dead local; exit 0
