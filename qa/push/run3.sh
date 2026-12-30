#!/bin/bash
# Round 3. Notifications on an Android 15 phone: the question on opening, a real address from Google, its place in the account, a message drawn by Android.
set -u; A=qa/emu; mkdir -p $A; PKG=com.minionlabs.orbit; n=0; REL=120.apk; NEW=new.apk
snap() { n=$((n+1)); adb exec-out screencap -p > $A/x.png; convert $A/x.png -resize 540x -quality 70 $A/x.jpg; node -e '
const fs=require("fs");const s=fs.readFileSync(process.argv[1]).toString("base64"),n=Math.ceil(s.length/7600);for(let i=0;i<n;i++)console.log("@@P|"+process.argv[2]+"|"+i+"|"+n+"|"+s.slice(i*7600,(i+1)*7600))' $A/x.jpg "push-$(printf %02d $n)-$1"; }
wire() { P=$(adb shell pidof $PKG | tr -d '\r'); adb forward tcp:9222 localabstract:webview_devtools_remote_$P > /dev/null; }
open_() { adb shell am force-stop $PKG; adb shell am start -W -n $PKG/.MainActivity > /dev/null; sleep "${1:-7}"; wire; }
js() { node qa/cdp.mjs js qa/push/$1.js; }
press() { for k in 1 2 3 4; do adb shell rm -f /sdcard/u.xml; adb shell uiautomator dump /sdcard/u.xml > /dev/null 2>&1; XY=$(adb shell cat /sdcard/u.xml 2>/dev/null | python3 -c '
import re,sys
s=sys.stdin.read(); m=re.search(r"resource-id=\"com.android.permissioncontroller:id/"+sys.argv[1]+r"\"[^>]*bounds=\"\[(\d+),(\d+)\]\[(\d+),(\d+)\]",s)
print("%d %d"%((int(m[1])+int(m[3]))//2,(int(m[2])+int(m[4]))//2) if m else "")' $1); [ -n "$XY" ] && break; sleep 1; done; echo "$XY"; }
up() { adb shell dumpsys activity activities | grep -m1 -E 'topResumedActivity|ResumedActivity' | grep -c GrantPermissions; }
asked() { for k in $(seq ${2:-9}); do [ "$(up)" = 1 ] && { echo "@ask $1: YES"; sleep 2; return; }; sleep 1; done; echo "@ask $1: no"; }
tap() { XY=$(press $1); if [ -n "$XY" ]; then adb shell input tap $XY; sleep 2; echo "@tap $1, question gone: $([ "$(up)" = 0 ] && echo yes || echo NO)"; else echo "@tap $1: not there"; fi; }
q() { node qa/cdp.mjs "$@"; }
perm() { echo "@perm $1 $(adb shell dumpsys package $PKG | grep 'POST_NOTIFICATIONS: granted' | tr -d '\r')"; }
msg() { adb shell "am broadcast -n $PKG/com.google.firebase.iid.FirebaseInstanceIdReceiver -a com.google.android.c2dm.intent.RECEIVE --es from 959854398323 --es google.message_id 0:qa$1 --es google.delivered_priority high --es google.original_priority high --es gcm.n.e 1 --es gcm.notification.e 1 --es gcm.notification.title 'Goa with friends' --es gcm.notification.body 'Ravi added an expense: Lunch' --es gcm.notification.tag t1-expense --es tripId t1 --es tab expenses" | tail -1; }
shade() { echo "@posted $1 $(adb shell dumpsys notification --noredact | grep -A40 "NotificationRecord.*$PKG" | grep -E 'channel=|importance=|icon=|android.title|android.text=' | tr -d '\r' | tr -s ' ' | head -6 | tr '\n' ';')"; }
saved() { echo "@account $1 $(curl -s -H 'Authorization: Bearer owner' "http://127.0.0.1:8080/v1/projects/demo-orbit/databases/(default)/documents/users" | jq -c '[.documents[]?|{name:.fields.name.stringValue,phones:[.fields.pushTokens.arrayValue.values[]?.stringValue|length]}]')"; }
adb root > /dev/null 2>&1; sleep 3; adb reverse tcp:9099 tcp:9099; adb reverse tcp:8080 tcp:8080; adb shell cmd uimode night no; for x in window_animation_scale transition_animation_scale animator_duration_scale; do adb shell settings put global $x 0; done
quiet() { adb uninstall $PKG > /dev/null; adb install "$1" > /dev/null; }
gms() { adb logcat -d | grep -iE "FirebaseMessaging|Firebase-Installations|SERVICE_NOT_AVAILABLE|FIS_|AUTHENTICATION_FAILED|CheckinService|GCM *:" | tail -${1:-6} | cut -c1-220; adb logcat -c; }
adb logcat -c
echo "== A: the code of 0.12.0, allowed by hand, from the first minute after the phone started"; quiet $REL; adb shell pm grant $PKG android.permission.POST_NOTIFICATIONS; open_ 6
for k in 1 2 3 4 5 6; do echo "@at $(adb shell cut -d. -f1 /proc/uptime | tr -d '\r') s after start"; OUT=$(js token); echo "$OUT"; echo "$OUT" | grep -q '"token"' && break; gms; sleep 15; done; gms
echo "== A2: the same version installed again"; quiet $REL; adb shell pm grant $PKG android.permission.POST_NOTIFICATIONS; open_ 6; js token; gms
adb shell input keyevent 3; sleep 4; msg 1; sleep 3; shade A2; adb shell cmd statusbar expand-notifications; sleep 2; snap old-shade; adb shell cmd statusbar collapse; sleep 1
echo "== C: new, a tap on the notification"; quiet $NEW; open_ 6; asked C; tap permission_allow_button; js in; sleep 7; saved C; adb shell input keyevent 3; sleep 4; msg 3; sleep 1; snap heads-up; sleep 2; shade C
adb shell cmd statusbar expand-notifications; sleep 2; snap shade; adb shell rm -f /sdcard/n.xml; adb shell uiautomator dump /sdcard/n.xml > /dev/null 2>&1; XY=$(adb shell cat /sdcard/n.xml | python3 -c '
import re,sys
m=re.search(r"text=\"Ravi added an expense: Lunch\"[^>]*bounds=\"\[(\d+),(\d+)\]\[(\d+),(\d+)\]",sys.stdin.read()); print("%d %d"%((int(m[1])+int(m[3]))//2,(int(m[2])+int(m[4]))//2) if m else "")'); echo "@tap note at [$XY]"; [ -n "$XY" ] && adb shell input tap $XY; sleep 5; wire; js see; snap opened-by-tap
exit 0
