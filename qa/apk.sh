#!/bin/bash
# The APK for the phone opens and stays open; then a look at Map on Android with made-up trips (a second build that keeps everything on the phone).
set -u; A=qa/emu; mkdir -p $A; PKG=com.minionlabs.orbit; n=0
snap() { n=$((n+1)); adb exec-out screencap -p > $A/x.png; convert $A/x.png -resize 540x -quality 60 $A/x.jpg; node -e '
const fs=require("fs");const s=fs.readFileSync(process.argv[1]).toString("base64"),n=Math.ceil(s.length/7600);for(let i=0;i<n;i++)console.log("@@P|"+process.argv[2]+"|"+i+"|"+n+"|"+s.slice(i*7600,(i+1)*7600))' $A/x.jpg "apk-$(printf %02d $n)-$1"; }
q() { node qa/cdp.mjs "$@"; }
dead() { echo "== $1: alive $(adb shell pidof $PKG | tr -d '\r')"; adb logcat -d | grep -E "FATAL EXCEPTION|AndroidRuntime: |Process: com.minionlabs" | head -12; adb logcat -c; }
adb logcat -c; adb install -r "$1"; adb shell am start -W -n $PKG/.MainActivity | grep -i total; sleep 14; snap release-first; dead release
adb shell input keyevent 4; sleep 2; adb shell am start -W -n $PKG/.MainActivity | grep -i total; sleep 6; snap release-again; dead release-again; adb shell dumpsys package $PKG | grep -E "versionName|versionCode" | head -2
adb uninstall $PKG; adb install -r "$2"; adb shell settings put system time_12_24 12; adb root > /dev/null 2>&1; sleep 2; adb shell cmd uimode night no
start() { adb shell am force-stop $PKG; adb shell am start -W -n $PKG/.MainActivity | grep -i total; sleep "${1:-7}"; P=$(adb shell pidof $PKG | tr -d '\r'); adb forward tcp:9222 localabstract:webview_devtools_remote_$P > /dev/null; }
start 9; q seed tirth; start; snap home; q go trip-tirth; sleep 3; snap plan; q tap "^Map$"; sleep 10; snap map-day; q tap "^All\s*days"; sleep 4; snap map-all
q tap "Open the map full screen"; sleep 5; snap map-full; q tap "^Day 4,"; sleep 4; snap map-full-day; adb shell input keyevent 4; sleep 2; snap map-back
q tap "^Move pin"; sleep 5; snap pin; q focus ".om-find input"; sleep 1; adb shell input text "Rameswaram"; sleep 7; snap pin-search; adb shell input keyevent 4; sleep 1; snap pin-back; adb shell input keyevent 4; sleep 2
q tap "Show where I am"; sleep 3; snap locate; adb shell input keyevent 4; sleep 2; snap locate-no
q tap "Near this stop"; sleep 8; snap near; adb shell input keyevent 4; sleep 2; snap near-back
adb shell cmd connectivity airplane-mode enable; sleep 2; start 7; q go trip-tirth; sleep 3; q tap "^Map$"; sleep 6; q tap "^All\s*days"; sleep 3; snap no-signal; adb shell cmd connectivity airplane-mode disable; sleep 12; snap signal-back
adb shell settings put system time_12_24 24; start 7; q go trip-tirth; sleep 3; snap clock-24; adb shell settings put system time_12_24 12
adb shell cmd uimode night yes; sleep 2; start 7; q go trip-tirth; sleep 2; q tap "^Map$"; sleep 8; snap dark-map; adb shell cmd uimode night no
q go trip-tirth; sleep 2; q tap "^Map$"; sleep 4; q tap "^Make a trip video"; sleep 6; snap video; q tap "^Pause"; sleep 1; q tap "^Make the video"; sleep 3; snap video-making; for i in 1 2 3 4; do sleep 15; done; snap video-made; adb shell input keyevent 4; sleep 2; snap video-back; start 6
for r in trip-tirth-photos trip-tirth-expenses trip-tirth-vault trip-tirth-todo; do q go $r; sleep 3; snap $r; done
dead local; for i in 1 2 3; do adb shell am force-stop $PKG; adb shell am start -W -n $PKG/.MainActivity | grep -i totaltime; sleep 3; done
exit 0
