#!/bin/bash
# Auto look on an Android emulator: does Orbit follow the phone's dark mode, also while it is open (PRO-12)
set -u; A=qa/emu; mkdir -p $A; PKG=com.minionlabs.orbit; n=0
snap() { n=$((n+1)); adb exec-out screencap -p > $A/x.png; convert $A/x.png -resize 540x -quality 60 $A/x.jpg; node -e '
const fs=require("fs");const s=fs.readFileSync(process.argv[1]).toString("base64"),n=Math.ceil(s.length/7600);for(let i=0;i<n;i++)console.log("@@P|"+process.argv[2]+"|"+i+"|"+n+"|"+s.slice(i*7600,(i+1)*7600))' $A/x.jpg "emu-theme-$n-$1"; }
start() { adb shell am force-stop $PKG; adb shell am start -W -n $PKG/.MainActivity > /dev/null; sleep "${1:-8}"; P=$(adb shell pidof $PKG | tr -d '\r'); adb forward tcp:9222 localabstract:webview_devtools_remote_$P >/dev/null; }
js() { echo "RES $1: $(node qa/cdp.mjs js qa/emujs/theme.js "" "")"; }
adb install -r "$1" > /dev/null; adb shell cmd uimode night no; start 10; node qa/cdp.mjs seed tirth; sleep 2; echo "RES before: $(node qa/cdp.mjs js qa/emujs/nopick.js "" "")"; sleep 10; js "after taking the choice away"; sleep 2; start 8; js "phone light"; snap light
adb shell cmd uimode night yes; sleep 3; js "phone turned dark while open"; snap turned-dark; adb shell cmd uimode night no; sleep 3; js "and light again"; adb shell cmd uimode night yes; sleep 3; js "and dark again"; snap dark-again; start 8; js "started on a dark phone"; snap dark
node qa/cdp.mjs tap "Your profile"; sleep 2; snap profile-dark; adb shell cmd uimode night no; sleep 3; js "phone turned light while open"; snap profile-light
exit 0
