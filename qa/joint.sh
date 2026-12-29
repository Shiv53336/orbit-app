#!/bin/bash
# The joint round, one group of tests a job, each part with its own limit. bash qa/joint.sh <a|b|c|d>
MAX=${MAX:-15}; END=$((SECONDS + MAX * 60))
part() { local l=$((END - SECONDS)) m=$1; shift; [ $l -lt 20 ] && { echo "NO  no time left for: $*"; return; }; local t=$SECONDS; timeout $((l < m ? l : m)) "$@"; echo "RES $? after $((SECONDS - t)) s: $*"; }
clean() { git checkout -q HEAD -- components lib; }
build() { npm run -s preview:local > /dev/null; }
case $1 in
a) TAG=after part 200 node qa/repro.mjs allfix
   python3 qa/standinfo.py && build; TAG=after part 230 node qa/repro.mjs infofix
   clean; build; TAG=reg part 130 node qa/repro.mjs alrfix jonfix
   python3 qa/standin.py > /dev/null && build; STANDIN=1 PART=p TAG=reg part 80 node qa/repro.mjs alrfix jonfix
   git fetch -q --depth=1 origin 3ee65aedea49e784c00848221b75e78727a9d571 && rm -rf components lib app public && git checkout -q FETCH_HEAD -- components lib app public && build; TAG=before part 200 node qa/repro.mjs allfix ;;
b) export TAG=reg; for f in homefix newfix importfix photosfix videofix; do part 260 node qa/repro.mjs $f; done ;;
c) export TAG=reg; for f in expfix todofix vaultfix core cards lates stops pics picsnew; do part 260 node qa/repro.mjs $f; done ;;
d) LIST=1,3,4,4b,9,15,18b,26,27,inf41b,inf38,inf12,inf32
   ONLY=$LIST TAG=after part 100 node qa/repro.mjs allfix
   export TAG=reg; for f in agfix-mine agfix-people agfix-rooms agfix-safety agfix-lists; do part 220 node qa/repro.mjs $f; done
   node qa/standin.mjs && build; part 160 node qa/repro.mjs profix
   git fetch -q --depth=1 origin 3ee65aedea49e784c00848221b75e78727a9d571 && rm -rf components lib app public && git checkout -q FETCH_HEAD -- components lib app public && build; ONLY=1,15,18b,26,27 TAG=before part 60 node qa/repro.mjs allfix ;;
esac
exit 0
