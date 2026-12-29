#!/bin/bash
# The APK for the phone opens and stays open; then a look at Map on Android with made-up trips (a second build that keeps everything on the phone).
set -u; A=qa/emu; mkdir -p $A; PKG=com.minionlabs.orbit; n=0
snap() { n=$((n+1)); adb exec-out screencap -p > $A/x.png; convert $A/x.png -resize 540x -quality 60 $A/x.jpg; node -e '
const fs=require("fs");const s=fs.readFileSync(process.argv[1]).toString("base64"),n=Math.ceil(s.length/7600);for(let i=0;i<n;i++)console.log("@@P|"+process.argv[2]+"|"+i+"|"+n+"|"+s.slice(i*7600,(i+1)*7600))' $A/x.jpg "apk-$(printf %02d $n)-$1"; }
q() { node qa/cdp.mjs "$@"; }
dead() { echo "== $1: alive $(adb shell pidof $PKG | tr -d '\r')"; adb logcat -d | grep -E "FATAL EXCEPTION|AndroidRuntime: |Process: com.minionlabs" | head -12; adb logcat -c; }
adb logcat -c; adb install -r "$1"; adb shell am start -W -n $PKG/.MainActivity | grep -i total; for t in 20 20 20 20; do sleep $t; snap release; done; dead release
adb shell dumpsys webviewupdate | grep -i "current webview"; adb logcat -d | grep -iE "Capacitor|chromium" | grep -iE "error|fail" | head; exit 0
