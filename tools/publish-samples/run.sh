#!/bin/sh
# Writes the sample quizzes as a store collection's quizzes/ folder: one
# <slug>.quizdock/ folder per sample, its quiz.json and its media, as an unzipped
# Export for publication, plus its preview.webp for the store's cards. Run at each release into quizdock/quizdock-store-samples,
# whose publication action then checks them, zips them and lists them.
#
#   tools/publish-samples/run.sh <collection-dir>
#
# The samples have one home, apps/backend/samples; the collection is never edited
# by hand. A sample removed here is removed from the collection.
set -eu

out="${1:?usage: tools/publish-samples/run.sh <collection-dir>}"
src="$(cd "$(dirname "$0")/../.." && pwd)/apps/backend/samples"

mkdir -p "$out/quizzes"
for folder in "$out"/quizzes/*.quizdock; do
  [ -d "$folder" ] || continue
  name=$(basename "$folder" .quizdock)
  [ -f "$src/$name/quiz.json" ] || rm -rf "$folder"
done
for sample in "$src"/*/; do
  name=$(basename "$sample")
  [ -f "$sample/quiz.json" ] || continue
  dest="$out/quizzes/$name.quizdock"
  rm -rf "$dest"
  mkdir -p "$dest"
  cp "$sample/quiz.json" "$dest/"
  if [ -d "$sample/media" ]; then cp -R "$sample/media" "$dest/"; fi
done
echo "$(ls -d "$out"/quizzes/*.quizdock | wc -l | tr -d ' ') samples written to $out/quizzes"

# Each sample's picture for the store's cards, from its cover or its opening step.
# Only Docker is needed on the host: ffmpeg comes with the sample-media image.
here=$(cd "$(dirname "$0")" && pwd)
docker build -q -t quizdock-sample-media "$here/../sample-media" >/dev/null
docker run --rm --entrypoint node -v "$here/previews.mjs:/tools/previews.mjs:ro" \
  -v "$(cd "$out" && pwd)/quizzes:/work" quizdock-sample-media /tools/previews.mjs /work
