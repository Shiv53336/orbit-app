#!/bin/bash
# Drives the local-only app on an Android emulator: text size, display size, back button, keyboard, refused permissions.
set -u; A=qa/emu; mkdir -p $A; PKG=com.minionlabs.orbit; n=0
snap() { n=$((n+1)); adb exec-out screencap -p > $A/x.png; convert $A/x.png -resize 540x -quality 55 $A/x.jpg; node -e '
const fs=require("fs");const s=fs.readFileSync(process.argv[1]).toString("base64"),n=Math.ceil(s.length/7600);for(let i=0;i<n;i++)console.log("@@P|"+process.argv[2]+"|"+i+"|"+n+"|"+s.slice(i*7600,(i+1)*7600))' $A/x.jpg "emu-$(printf %03d $n)-$1"; }
eval_() { node qa/cdp.mjs "$@"; }
adb install -r "$1"; adb shell settings put global window_animation_scale 1; adb shell settings put system time_12_24 12
adb root >/dev/null 2>&1; sleep 2; adb shell cmd uimode night no
start() { adb shell am force-stop $PKG; adb shell am start -W -n $PKG/.MainActivity > /dev/null; sleep "${1:-7}"; P=$(adb shell pidof $PKG | tr -d '\r'); adb forward tcp:9222 localabstract:webview_devtools_remote_$P >/dev/null; }
adb shell dumpsys webviewupdate | grep -i "current webview"
start 9; snap first-launch
eval_ seed tirth; start; snap home
for fs in 1.0 1.3 2.0; do adb shell settings put system font_scale $fs; start 6; for r in orbits trip-tirth trip-tirth-todo trip-tirth-photos trip-tirth-expenses trip-tirth-vault; do eval_ go "$r"; sleep 3; snap "fs$fs-$r"; if [ $fs != 1.0 ]; then eval_ scroll 0.7; sleep 1; snap "fs$fs-$r-2"; fi; done; done
adb shell settings put system font_scale 1.0; adb shell wm density 560; start 6; for r in orbits trip-tirth trip-tirth-expenses; do eval_ go "$r"; sleep 3; snap "big-display-$r"; done; adb shell settings put system font_scale 2.0; start 6; for r in orbits trip-tirth trip-tirth-expenses trip-tirth-vault; do eval_ go "$r"; sleep 3; snap "big-display-fs2-$r"; done
adb shell wm density reset; adb shell settings put system font_scale 1.0; start 6
# keyboard over a form, then Back
eval_ go trip-tirth-expenses; sleep 2; eval_ tap "Add an expense|Add expense"; sleep 2; snap add-expense; eval_ focus "input"; sleep 2; adb shell input tap 540 700; sleep 3; snap add-expense-keyboard; adb shell input keyevent 4; sleep 1; snap back-1; adb shell input keyevent 4; sleep 1; snap back-2; adb shell input keyevent 4; sleep 1; snap back-3; adb shell input keyevent 4; sleep 2; snap back-4
# refused location
start 6; eval_ go trip-tirth; sleep 3; eval_ tap "^Map$"; sleep 9; snap map; eval_ tap "Where am I|Show where I am|my location|Locate"; sleep 3; snap ask-location; adb shell input keyevent 4; sleep 3; snap location-refused
eval_ tap "Full screen|full screen|Expand|bigger"; sleep 5; snap map-full; adb shell input keyevent 4; sleep 1; snap map-full-back
# turned on its side, then dark
adb shell settings put system accelerometer_rotation 0; adb shell settings put system user_rotation 1; sleep 3; snap sideways; adb shell settings put system user_rotation 0; sleep 2
adb shell cmd uimode night yes; sleep 3; start 6; snap phone-in-dark-mode; adb shell cmd uimode night no
eval_ seed names; start; snap names-home; eval_ go trip-names; sleep 3; snap names-plan; eval_ seed agency; start; snap agency-home; eval_ go trip-varan-manage; sleep 3; snap agency-manage
adb shell settings put system font_scale 2.0; start 6; snap agency-home-fs2; eval_ go trip-varan-manage; sleep 3; snap agency-manage-fs2
# time to open: 5 cold starts
for i in 1 2 3 4 5; do adb shell am force-stop $PKG; adb shell am start -W -n $PKG/.MainActivity | grep -i totaltime; sleep 3; done
adb logcat -d -t 4000 | grep -i "AndroidRuntime\|FATAL\|Capacitor/Console.*E " | head -30
exit 0
