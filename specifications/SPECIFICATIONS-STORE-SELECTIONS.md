# QuizDock — Selections in the store (the published selection brief)

> A **selection** published in a store: a list of references to quizzes, never a copy of them. How a reference is
> written, what a collection holds, what installing and updating one does. Selections inside one server are in
> [SPECIFICATIONS-SELECTION.md](./SPECIFICATIONS-SELECTION.md), the store in [SPECIFICATIONS-STORE.md](./SPECIFICATIONS-STORE.md).

Status: **in progress** (local branches, not released). The format and the screens (mock) were agreed on 2026-12-29. Built.

---

## 1. References

A selection names each of its quizzes by a **reference**, written as an import is in JavaScript:

| Written | Names |
|---|---|
| `./discover-france` | A quiz of the **same collection**, by its short name (`slug`) |
| `./europe/discover-france` | The same, with the sorting folder it is in, under `quizzes/` |
| `github.com/quizdock/quizdock-store-samples/discover-japan` | A quiz of **another collection**, by its address in the store |

- **`./` first: relative; anything else: absolute.** No `../`: a reference never leaves its collection by a path.
- **The short name decides, the folders help.** A short name is unique in a collection, whatever its sorting. A quiz moved
  to another folder is still found, and the action's report says the path to correct. Only a short name that no quiz of
  the collection has is an error.
- **A reference names a quiz, never one of its versions.** A collection serves the current version of each quiz only: a
  version written down would soon be nowhere. An author corrects a quiz without touching the selections that hold it.

- **A reference without its repository** (`github.com/quizdock/discover-japan`), the former form, is still read, with a
  warning in the action's report, and never written. It is temporary (SPECIFICATIONS-STORE §1).

**One converter**, used wherever a reference is read or written:

- *reading*, a relative reference becomes the absolute address in its collection. QuizDock handles nothing else;
- *publishing*, a quiz deposited with the selection becomes relative, any other keeps its absolute address, another collection of the same author's included. A collection can then
  move to another repository, or be copied from a template, without breaking its selections.

## 2. In a collection

    quizzes/europe/discover-france.quizdock/…
    selections/european-tour.quizdock-selection/
      selection.json
      preview.webp          (optional)

```json
{
  "format": "quizdock/selection",
  "version": 1,
  "slug": "european-tour",
  "revision": 4,
  "name": "European tour",
  "description": "…",
  "language": "en",
  "updatedAt": "2026-12-29T20:00:00Z",
  "quizzes": [
    { "quiz": "./europe/discover-france", "mode": "manual", "autoStart": true },
    { "quiz": "github.com/quizdock/quizdock-store-samples/discover-japan", "mode": "auto", "autoStart": true }
  ]
}
```

- **The rules of `quizzes/` and `themes/`**: one folder each, sorting folders up to three levels, the identity from the
  `slug`, an invalid one left out and reported while the others are published. The author deposits it, as a quiz.
- **Each line keeps its pace** (`mode`) and whether it starts on its own (`autoStart`), as a selection does. 1 to 50
  lines, each quiz once.
- **No licence of its own**: it holds no content. Each quiz keeps its licence.
- **Its address** is `<forge host>/<vendor>/<repository>/selections/<slug>`, beside the themes': a quiz and a selection may share a slug.
- **The action checks relative references only.** Another collection may be unreachable, or change after: the reader
  deals with what it does not find (§4). An absolute reference to its own collection is taken, with a note.

**In `index.json`**, a `selections` list beside `quizzes` and `themes`. An entry holds the whole selection, its references
**absolute**, with its `revision`, its `preview` and a `sha256` of what it says. There is nothing else to download. A reader
from before ignores the list.

## 3. The local index

The selections published on a server (*Local*) say what one of a collection's index does, and are shown, installed and
updated as those. A quiz there has the id its installed copies carry, `local:<id>`; a selection refers to those, and to the
community store's quizzes by their addresses. A `local:` reference never leaves its server.

- They are in `selections.json`, beside the quizzes' `index.json`, their pictures in `selections/`. A file of their own: a
  release from before writes `index.json` whole, and would lose them.
- Only the hosts and the administrators of the server read them. Its author, or an administrator, withdraws one: its quizzes
  stay in the store, as the copies already taken.
- To its author it is *Your selection*: opened, not installed.

## 4. Installing

- **The store shows selections among the quizzes**, with a filter *Quizzes / Selections*. The other filters keep a selection
  when one of its quizzes matches; the language, when it is its own too.
- **Its picture** is the one its author chose, else the fan *My selections* shows, made of its first quizzes' pictures. Its
  author has nothing to provide. A picture chosen in the selection's settings shows everywhere the fan does: *My
  selections*, the home page, the store, where it is published as `preview`. An installed selection keeps it.
- ***Install* installs the quizzes it lacks, then the selection.** A quiz already there is used as it is, changed by its host
  or not: never a second copy. The page says beforehand how many are to be installed, and their size.
- **A quiz not found** (taken down, a collection this server does not read) is left out and named. The selection is installed
  with the others; with none at all, it is refused.
- **Labels on a picture** (origin, *Selection*, language) are outlined in their own text's colour, to stand out on any photo.
- **Stopped halfway**, the quizzes already installed stay, and *Install* again goes on from there.

## 5. Versions and updates

**A selection has its own number** (`revision`) and `sha256`, compared as a quiz's. They change with its name, its
description, its lines and their settings, not when one of its quizzes gets a new version.

***Update*** is offered when the store holds a newer selection, a newer version of one of its quizzes, or a listed quiz that
could not be installed before. One click, after saying what it does (*1 quiz added, 2 new versions*). A quiz its host changed is no reason for one:

| Case | What happens |
|---|---|
| A quiz its host left as it was | Its new version takes its place |
| A quiz its host changed | Theirs stays in the selection, and it is said |
| Added by the author | Installed, and put in its place |
| Removed by the author | Leaves the selection, stays in *My quizzes* |
| No longer in the store | Kept when installed |
| The selection itself changed by its host | Never overwritten: the new one can be installed beside it |

- The rules are a quiz's (SPECIFICATIONS-STORE §3): nothing without a click, nothing its host changed is replaced, never an
  older version.
- **A quiz is installed once**, whatever the number of selections it is in: updated from one, it is updated in all. The
  announcement says so. Of several copies, the one the selection holds.
- **The selection changes last**, once its quizzes are there: an update that fails leaves its list as it was. What its
  host chose for it stays: shared, played alone from the home page.
- An archived quiz stays in the selection as it is.

## 6. Publishing

From a selection's `⋮`, the *Publish* window of a quiz: a switch a place, the hosts here, solo mode, the local store, the
community store. The first two are also in the selection's settings: the same setting. The rest is asked for a store only.

Each quiz is named by a reference:

| The quiz | In the community store | In the local store |
|---|---|---|
| Installed from a community store, left as it was | Its address there | The same |
| The host's own | `./<slug>`, once published there: deposited in the same collection | `local:<id>`; published along with the selection when it is not there yet |
| Installed, then changed | The host chooses: the store's version, or theirs as one of their own | The same |
| Another host's | None: only its owner publishes it | `local:<id>`, once its owner published it |

- **Nothing is published while a quiz has no reference.** The window says what each one lacks: a category, being ready, a
  file of its own, a choice, its owner. In the local store all are looked at first: one that cannot be leaves everything as
  it was.
- **"Done" updates a store that has an older selection**, and withdraws from a place switched off.
- QuizDock cannot see a collection: that the quizzes were deposited is checked by the action.
- The file is `<slug>.quizdock-selection.zip`: `selection.json`, the picture, cut to 16:9, 1280 × 720 at most, and a
  `README.md` with its name, its description and its quizzes, which its forge shows where the store's *Source* leads. A
  quiz's file for a collection has one too. Neither is ever a file alone: macOS would unzip it without its folder.
- **Its number moves when it says something else** than the last file made. The short name stays when the selection is renamed.
- Its language is the one its author chose in its settings, else its quizzes' (SPECIFICATIONS-SELECTION).

## 7. Data (sketch)

- `selection`: `cover_media_id`, its own picture; `slug`, `revision`, `community_at`, `community_sha256`: its last file; `publication_id`: its entry in the local store; `store_source`, `store_version`,
  `store_revision`, `import_fingerprint`, as a quiz has them. New columns, with their `down.sql`.
- Nothing on `selection_item`: a line's quiz knows where it came from.

## 8. Order of work

1. quizdock-store: `selections/` read, checked and indexed; the published schema.
2. QuizDock: the converter, the local index, the selections in the store, *Install*.
3. *Update*.
4. *Publish*.

Each with the tests that fail without it. At least: a quiz moved to another folder; two selections sharing a quiz; an
installation stopped halfway; a quiz changed while its selection is updated; another store naming a quiz of ours.
