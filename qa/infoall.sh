#!/bin/bash
# The one round for Trip info and the joined code: one job, most important first, each part with its own limit. Ends itself before the job's 15 minutes.
END=$((SECONDS + 13 * 60)); part() { local l=$((END - SECONDS)) m=$1; shift; [ $l -lt 20 ] && { echo "NO  no time left for: $*"; return; }; local t=$SECONDS; timeout $((l < m ? l : m)) "$@"; echo "RES $? after $((SECONDS - t)) s: $*"; }
clean() { git checkout -q -- components lib; }
[ -n "$JAVA_HOME_21_X64" ] && export JAVA_HOME=$JAVA_HOME_21_X64 PATH=$JAVA_HOME_21_X64/bin:$PATH
(npx -y firebase-tools@15 setup:emulators:firestore && npx -y firebase-tools@15 setup:emulators:storage) > /tmp/fb 2>&1 &
export TAG=after
python3 qa/standinfo.py && npm run -s preview:local > /dev/null; part 210 node qa/repro.mjs infofix
clean; NEXT_PUBLIC_REPO_PROVIDER=local NEXT_PUBLIC_AUTH_PROVIDER=device part 100 npm run -s build:static > /tmp/st 2>&1; tail -3 /tmp/st | sed 's/^/RES /'
part 110 node qa/sharedlook.mjs
python3 qa/standinfo.py && npm run -s preview:local > /dev/null; part 170 node qa/infolook.mjs
clean; part 120 npm run -s test:rules > /tmp/rules 2>&1; grep -E "Tests|FAIL|✗|×|AssertionError|rror:" /tmp/rules | head -30 | sed 's/^/RES rules: /'; tail -3 /tmp/rules | sed 's/^/RES /'
npm run -s preview:local > /dev/null; part 110 node qa/repro.mjs alrfix jonfix
python3 qa/standin.py > /dev/null && npm run -s preview:local > /dev/null; STANDIN=1 PART=p part 80 node qa/repro.mjs alrfix jonfix
clean; node qa/standin.mjs && npm run -s preview:local > /dev/null; part 130 node qa/repro.mjs profix
exit 0
