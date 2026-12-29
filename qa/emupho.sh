#!/bin/bash
# Photos on an Android emulator: the gallery, one name twice, HEIC, closed halfway, Back, old copies.
set -u; A=qa/emu; mkdir -p $A; PKG=com.minionlabs.orbit; n=0
snap() { n=$((n+1)); adb exec-out screencap -p > $A/x.png; convert $A/x.png -resize 540x -quality 55 $A/x.jpg; node -e '
const fs=require("fs");const s=fs.readFileSync(process.argv[1]).toString("base64"),n=Math.ceil(s.length/7600);for(let i=0;i<n;i++)console.log("@@P|"+process.argv[2]+"|"+i+"|"+n+"|"+s.slice(i*7600,(i+1)*7600))' $A/x.jpg "emu-$(printf %03d $n)-$1"; }
eval_() { node qa/cdp.mjs "$@"; }
adb install -r "$1"; adb shell settings put global window_animation_scale 1; adb shell settings put system time_12_24 12
adb root >/dev/null 2>&1; sleep 2; adb shell cmd uimode night no
start() { adb shell am force-stop $PKG; adb shell am start -W -n $PKG/.MainActivity > /dev/null; sleep "${1:-7}"; P=$(adb shell pidof $PKG | tr -d '\r'); adb forward tcp:9222 localabstract:webview_devtools_remote_$P >/dev/null; }
sudo apt-get install -y -q libheif-examples libheif-plugin-x265 > /dev/null 2>&1 || sudo apt-get install -y -q libheif-examples > /dev/null 2>&1; convert public/art/palace.jpg /tmp/p.png && heif-enc -q 80 -o /tmp/p.heic /tmp/p.png > /dev/null 2>&1; ls -la /tmp/p.heic
js() { eval_ js qa/emujs/$1.js "${2:-}" "${3:-}"; }
media() { echo "@gallery $(adb shell content query --uri content://media/external/images/media --projection _display_name:relative_path:_size:is_pending 2>&1 | tr '\r\n' '  ')"; }
files() { echo "@cache $(adb shell "ls -R /data/data/$PKG/cache/shared 2>&1" | tr '\r\n' '  ')"; }
start 9; eval_ seed tirth; sleep 2; js empty; sleep 4
echo "== one name twice, saved to the gallery (5, 7)"; js pick "" 2:same; sleep 6; js state; snap added; media; js pick2; snap picked; eval_ tap "^Save$"; sleep 5; js state; snap saved; media; files
echo "== shared together (7)"; js pick2; eval_ tap "^Share$"; sleep 5; snap share-menu; files; adb shell input keyevent 4; sleep 2; js state
echo "== Back leaves select mode only (10)"; start 7; eval_ go trip-tirth-photos; sleep 3; js pick2; adb shell input keyevent 4; sleep 2; js state; snap back
echo "== HEIC (32)"; js pick /tmp/p.heic 1:heic; sleep 9; js state; snap heic
echo "== closed halfway (1)"; js empty; sleep 4; js pick "" 20:x; adb shell am force-stop $PKG; sleep 1; adb shell am start -W -n $PKG/.MainActivity > /dev/null; sleep 5; start 6; eval_ go trip-tirth-photos; sleep 2; snap again; sleep 12; js state; snap again-done
echo "== old copies go (61)"; adb shell "mkdir -p /data/data/$PKG/cache/shared/1700000000000; echo x > /data/data/$PKG/cache/shared/1700000000000/a.jpg; chmod -R 777 /data/data/$PKG/cache/shared"; files; start 9; files
adb logcat -d -t 4000 | grep -i "AndroidRuntime\|FATAL\|OrbitGallery\|Capacitor/Console.*E " | head -20
exit 0
