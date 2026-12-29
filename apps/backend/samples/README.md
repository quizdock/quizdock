# Sample quizzes

One folder per sample, in the bundle format ([docs/quiz-bundle.md](../../../docs/quiz-bundle.md)):
`quiz.json` next to its `media/`. The folder's name identifies the sample from one release to
the next: the catalogue replaces a sample in place when its `quiz.revision` goes up.

The media come from Wikimedia Commons, in the public domain or under CC BY (no SA, NC or ND,
so they fit a CC BY 4.0 quiz). `sources.json` lists where each came from; to fetch or change
them, edit it and run, from the repository root (Docker only):

```sh
tools/sample-media/run.sh [<folder>] [--force]
```

It writes the files under `media/` and each file's name, alt text, credit (and a sound's
waveform and loudness) into the `media` map of `quiz.json`.
`apps/backend/src/quizzes/samples/samples.spec.ts` checks every sample: a bundle the importer
takes, ready to play and to pass the community store's checks; every question type (matching is optional); every slide
laid out by a layout; one aid at most per question; every media credited and used.

## A sample in several languages

`quiz.json` is the quiz in English. A folder that also holds `steps.json` and `locales/` gives
one quiz per language more, on the same media:

- `steps.json` names the steps, in their order: the names make the texts' keys, so a step added
  leaves the others' alone;
- `locales/<language>.json` holds the texts, by key. `locales/en.json` is what `quiz.json` says,
  for a translator to start from: after a change to `quiz.json`, write it again and raise
  `quiz.revision`.

```sh
docker run --rm -v "$PWD:/app" -w /app node:24 node tools/publish-samples/texts.mjs solar-system
```

Tags stay in English, one set for every language. The accepted answers keep the English ones
beside the translated one. Such a sample is in every language of the interface: the checks ask
for each one, whole, with the same right answers.

An instance offers the English samples and those in its own language (`APP_LANG`); every
language is in the community store.

At each release, `tools/publish-samples/run.sh` writes them into the store collection
(`quizdock/quizdock-store-samples`), one folder per language, each with a preview picture for the store's cards.
