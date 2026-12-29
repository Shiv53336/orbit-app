#!/bin/bash
ONLY=1,15,24,25 TAG=after timeout 60 node qa/repro.mjs allfix
ONLY=02-back,61-ticks,61-look,63-heading,64-hotel,65-name TAG=reg timeout 90 node qa/repro.mjs importfix
git fetch -q --depth=1 origin 3ee65aedea49e784c00848221b75e78727a9d571 && rm -rf components lib app public && git checkout -q FETCH_HEAD -- components lib app public && npm run -s preview:local > /dev/null; ONLY=1,15 TAG=before timeout 60 node qa/repro.mjs allfix
exit 0
