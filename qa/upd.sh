#!/bin/bash
# The update as a tester gets it: 0.11.1 used first, then 0.12.0 over it. Both are the release files themselves.
set -u; A=qa/emu; mkdir -p $A; PKG=com.minionlabs.orbit; n=0
snap() { n=$((n+1)); adb exec-out screencap -p > $A/x.png; convert $A/x.png -resize 480x -quality 55 $A/x.jpg; node -e '
const fs=require("fs");const s=fs.readFileSync(process.argv[1]).toString("base64"),n=Math.ceil(s.length/7600);for(let i=0;i<n;i++)console.log("@@P|"+process.argv[2]+"|"+i+"|"+n+"|"+s.slice(i*7600,(i+1)*7600))' $A/x.jpg "upd-$(printf %02d $n)-$1"; }
open_() { adb shell am start -W -n $PKG/.MainActivity > /dev/null; sleep "${1:-12}"; P=$(adb shell pidof $PKG | tr -d '\r'); adb forward tcp:9222 localabstract:webview_devtools_remote_$P > /dev/null; }
ver() { echo "@v $1 $(adb shell dumpsys package $PKG | grep -E 'versionName|versionCode' | tr -d '\r\n' | tr -s ' ')"; }
look() { ver "$1"; echo "@look $1"; node qa/cdp.mjs js qa/where.js; [ "${2:-}" = pic ] && snap "$1"; }
adb root > /dev/null 2>&1; sleep 2; adb shell dumpsys webviewupdate | grep -i "current webview"
echo "== A: used, closed, updated, opened three times"
adb install 101.apk; open_ 25; look A-old pic; node qa/cdp.mjs js qa/keep.js; adb shell am force-stop $PKG; open_; look A-old-again
adb shell am force-stop $PKG; adb install -r 120.apk; open_ 20; look A-new-1 pic; adb shell am force-stop $PKG; open_; look A-new-2; adb shell am force-stop $PKG; open_; look A-new-3 pic
echo "== B: updated while it stands open"
adb uninstall $PKG; adb install 101.apk; open_ 20; node qa/cdp.mjs js qa/keep.js; adb install -r 120.apk; sleep 3; open_ 18; look B-new-1 pic; adb shell input keyevent 3; sleep 2; open_; look B-new-2
echo "== C: an older start, 0.10.2, then 0.11.1, then 0.12.0"
adb uninstall $PKG; adb install 1002.apk; open_ 20; node qa/cdp.mjs js qa/keep.js; look C-0102; adb shell am force-stop $PKG; adb install -r 101.apk; open_ 15; look C-0111; adb shell am force-stop $PKG; adb install -r 120.apk; open_ 18; look C-new pic
echo "== D: what if a web worker had been left on the phone (no build of ours starts one)"
adb uninstall $PKG; adb install 101.apk; open_ 20; node qa/cdp.mjs js qa/reg.js; adb shell am force-stop $PKG; open_ 15; look D-old; adb shell am force-stop $PKG; adb install -r 120.apk; open_ 18; look D-new-1 pic; adb shell am force-stop $PKG; open_; look D-new-2 pic
adb logcat -d | grep -E "FATAL EXCEPTION|Process: com.minionlabs" | head -8; exit 0
