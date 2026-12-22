#!/bin/sh
# Runs the prototype in throwaway node containers: nothing installed on the host.
# The check itself runs without a network: the standard templates must not be fetched.
set -e
cd "$(dirname "$0")"
docker run --rm -v "$PWD:/w" -w /w node:24 npm install --no-audit --no-fund --silent
docker run --rm --network none -v "$PWD:/w" -w /w node:24 sh -c 'npx --offline tsc --noEmit && npx --offline tsx src/run.ts'
