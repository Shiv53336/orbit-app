#!/bin/bash
# Signing out with the real Firebase code on Google's local emulators, with a stand-in address for alerts. qa/profcloud.sh <before|after>
set -e
sed -i 's/^let token: string | null = null;/let token: string | null = (globalThis as any).qaToken ?? null;/' lib/push.ts; grep -q qaToken lib/push.ts
sed -i 's#cloud.mjs#profcloud.mjs#' qa/cloud.sh
bash qa/cloud.sh "$1"
