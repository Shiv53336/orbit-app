#!/bin/bash
# Notifications on an Android 15 phone: the question on opening, a real address from Google, its place in the account, a message drawn by Android.
set -u; A=qa/emu; mkdir -p $A; PKG=com.minionlabs.orbit; n=0; REL=120.apk; NEW=new.apk
snap() { n=$((n+1)); adb exec-out screencap -p > $A/x.png; convert $A/x.png -resize 540x -quality 70 $A/x.jpg; node -e '
const fs=require("fs");const s=fs.readFileSync(process.argv[1]).toString("base64"),n=Math.ceil(s.length/7600);for(let i=0;i<n;i++)console.log("@@P|"+process.argv[2]+"|"+i+"|"+n+"|"+s.slice(i*7600,(i+1)*7600))' $A/x.jpg "push-$(printf %02d $n)-$1"; }
wire() { P=$(adb shell pidof $PKG | tr -d '\r'); adb forward tcp:9222 localabstract:webview_devtools_remote_$P > /dev/null; }
open_() { adb shell am force-stop $PKG; adb shell am start -W -n $PKG/.MainActivity > /dev/null; sleep "${1:-7}"; wire; }
js() { node qa/cdp.mjs js qa/push/$1.js; }
press() { adb shell uiautomator dump /sdcard/u.xml > /dev/null 2>&1; adb shell cat /sdcard/u.xml | python3 -c '
import re,sys
s=sys.stdin.read(); m=re.search(r"resource-id=\"com.android.permissioncontroller:id/"+sys.argv[1]+r"\"[^>]*bounds=\"\[(\d+),(\d+)\]\[(\d+),(\d+)\]",s)
print("%d %d"%((int(m[1])+int(m[3]))//2,(int(m[2])+int(m[4]))//2) if m else "")' $1; }
asked() { [ -n "$(press permission_message)" ] && echo "@ask $1: YES" || echo "@ask $1: no"; }
tap() { XY=$(press $1); [ -n "$XY" ] && adb shell input tap $XY && echo "@tap $1" || echo "@tap $1: not there"; sleep 2; }
perm() { echo "@perm $1 $(adb shell dumpsys package $PKG | grep 'POST_NOTIFICATIONS: granted' | tr -d '\r')"; }
msg() { adb shell "am broadcast -n $PKG/com.google.firebase.iid.FirebaseInstanceIdReceiver -a com.google.android.c2dm.intent.RECEIVE --es from 959854398323 --es google.message_id 0:qa$1 --es google.delivered_priority high --es google.original_priority high --es gcm.n.e 1 --es gcm.notification.e 1 --es gcm.notification.title 'Goa with friends' --es gcm.notification.body 'Ravi added an expense: Lunch' --es gcm.notification.tag t1-expense --es tripId t1 --es tab expenses" | tail -1; }
shade() { echo "@posted $1 $(adb shell dumpsys notification --noredact | grep -A40 "NotificationRecord.*$PKG" | grep -E 'channel=|importance=|icon=|android.title|android.text=' | tr -d '\r' | tr -s ' ' | head -6 | tr '\n' ';')"; }
saved() { echo "@account $1 $(curl -s -H 'Authorization: Bearer owner' "http://127.0.0.1:8080/v1/projects/demo-orbit/databases/(default)/documents/users" | jq -c '[.documents[]?|{name:.fields.name.stringValue,phones:[.fields.pushTokens.arrayValue.values[]?.stringValue|length]}]')"; }
adb root > /dev/null 2>&1; sleep 3; adb reverse tcp:9099 tcp:9099; adb reverse tcp:8080 tcp:8080; adb shell cmd uimode night no; adb shell getprop ro.build.version.sdk
echo "== A: the code of 0.12.0"; adb install $REL > /dev/null; open_ 14; asked A-released; perm A; snap released-open; adb shell pm grant $PKG android.permission.POST_NOTIFICATIONS; open_ 8; js token; adb shell input keyevent 3; sleep 2; msg 1; sleep 3; shade A; adb shell cmd statusbar expand-notifications; sleep 2; snap released-shade; adb shell cmd statusbar collapse
echo "== B: the code of 0.12.0, never asked, then updated"; adb uninstall $PKG > /dev/null; adb install $REL > /dev/null; open_ 10; asked B-before; adb install -r $NEW | tail -1; open_ 12; asked B-updated; snap updated-asks; tap permission_deny_button; perm B-no; open_; asked B-after-no; js see
echo "== C: new, first opening, allowed before signing in"; adb uninstall $PKG > /dev/null; adb install $NEW > /dev/null; open_ 12; asked C-first; snap first-asks; tap permission_allow_button; perm C; saved before-sign-in; js in; sleep 12; saved after-sign-in; js token; snap signed-in
msg 2; sleep 2; js see; snap while-open; adb shell input keyevent 3; sleep 2; msg 3; sleep 1; snap heads-up; sleep 2; shade C; adb shell cmd statusbar expand-notifications; sleep 2; snap shade; adb shell cmd statusbar collapse; open_; asked C-again
echo "== D: closed in the list of open apps, then a message"; adb shell input keyevent 3; sleep 1; adb shell am kill $PKG; adb shell cmd notification list > /dev/null 2>&1; msg 4; sleep 4; shade D
adb logcat -d | grep -E "FATAL EXCEPTION|Process: com.minionlabs" | head -8; exit 0
