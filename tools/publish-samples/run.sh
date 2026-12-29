#!/bin/sh
# Writes the sample quizzes as a store collection's quizzes/ folder: one
# <slug>.quizdock/ folder per sample and language, its quiz.json and its media, as an unzipped
# Export for publication, plus its preview.webp for the store's cards. Run at each release into quizdock/quizdock-store-samples,
# whose publication action then checks them, zips them and lists them.
#
#   tools/publish-samples/run.sh <collection-dir>
#
# The samples have one home, apps/backend/samples; the collection is never edited
# by hand. A sample removed here is removed from the collection.
set -eu

out="${1:?usage: tools/publish-samples/run.sh <collection-dir>}"
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
mkdir -p "$out/quizzes"
docker run --rm -u "$(id -u):$(id -g)" -v "$root:/repo:ro" -v "$(cd "$out" && pwd)/quizzes:/out" \
  node:24 node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON \
  /repo/tools/publish-samples/collection.mjs /repo/apps/backend/samples /out

# Each sample's picture for the store's cards, from its cover or its opening step.
# Only Docker is needed on the host: ffmpeg comes with the sample-media image.
docker build -q -t quizdock-sample-media "$here/../sample-media" >/dev/null
docker run --rm --entrypoint node -v "$here/previews.mjs:/tools/previews.mjs:ro" \
  -v "$(cd "$out" && pwd)/quizzes:/work" quizdock-sample-media /tools/previews.mjs /work
