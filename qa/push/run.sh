#!/bin/bash
# Notifications on an Android 15 phone: the question on opening, a real address from Google, its place in the account, a message drawn by Android.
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
echo "== A: the code of 0.12.0, allowed by hand"; quiet $REL; open_ 9; asked A-old; perm A; snap old-open; adb shell pm grant $PKG android.permission.POST_NOTIFICATIONS; open_ 6; js token; js token; adb shell input keyevent 3; sleep 1; msg 1; sleep 3; shade A
echo "== B: never asked, then updated; no; the way back"; quiet $REL; open_ 6; asked B-before 4; adb install -r $NEW | tail -1; open_ 6; asked B-updated; snap updated-asks; tap permission_deny_button; perm B-no; open_ 6; asked B-after-no; js see; js in; sleep 7; q tap "profile|your account"; sleep 2; js see; snap profile-off; q tap "^Phone alerts"; asked B-turn-on; snap profile-asks; tap permission_allow_button; sleep 5; js see; snap profile-on; saved B
echo "== C: new, first opening, allowed before signing in"; quiet $NEW; open_ 6; asked C-first; snap first-asks; tap permission_allow_button; perm C; js in; sleep 7; saved C; js token; msg 2; sleep 1; snap while-open; js see
adb shell input keyevent 3; sleep 1; msg 3; sleep 1; snap heads-up; shade C; adb shell input tap 540 300; sleep 5; wire; js see; snap opened-by-tap; open_ 5; asked C-again 4
echo "== D: closed, then a message"; adb shell cmd statusbar collapse; adb shell input keyevent 3; sleep 1; adb shell am kill $PKG; sleep 1; echo "@alive D [$(adb shell pidof $PKG | tr -d '\r')]"; msg 4; sleep 3; shade D
adb logcat -d | grep -E "FATAL EXCEPTION|Process: com.minionlabs|ANR in com.min|Reason: Input" | head -8; exit 0
