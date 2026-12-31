# Quiz bundle (import / export)

A quiz leaves and enters QuizDock as a **bundle**: a `quiz.json` manifest next
to a `media/` folder, zipped (`<slug>.quizdock.zip`). The same layout, unzipped,
is what a Quiz Store repository holds.

**JSON Schema.** The manifest is published as a JSON Schema (draft 2020-12),
one file per manifest version, in [`schema/`](../schema/) — currently
[`quiz-bundle.v12.json`](../schema/quiz-bundle.v12.json), which validates every
version up to its own. It is generated from the
importer's own schema and a test keeps the two in step, so a tool outside
QuizDock (a community store, a CI check) validates exactly what an import
accepts. A published version changes only by gaining optional fields an older
reader may ignore (`audience`, `difficulty`, `mediaFocus`, `backgroundFocus`, `themeTypography`); any
other change to the format comes with a new manifest version and a new file. The schema is structural, like the
first step of an import; the per-type rules of each question and slide are
checked afterwards.

**Format guide.** [`schema/quiz-format-guide.md`](../schema/quiz-format-guide.md)
is the same format in prose, text only, rules per type included: what someone —
or a chatbot — needs to write a `quiz.json` by hand
([import a quiz](https://quizdock.github.io/docs/host/import-a-quiz/)).
It is generated too, from the content schemas this time, and follows the
importer rather than a manifest version. A test fails when a field of the
format is neither described in it nor listed as left out.

Contributors changing the bundle schema or a content schema run
`pnpm generate:schema` and commit the result.

> **Videos and audio (version 3).** A question's visual may be an MP4 video
> (H.264, AAC or no audio) and its audio slot an MP3 or an M4A (AAC, what the
> editor converts every audio to). Other audio formats (ogg, wav) are refused:
> the editor converts them before upload, an import does not.

- **Export** — the quiz's menu in the editor (⋮) → *Export*, `GET /api/v1/quizzes/:id/export`, or
  `qd quiz:export <id> <file.zip>` from the operator CLI
  ([the CLI](https://quizdock.github.io/docs/operator/cli/)). An export fixes the quiz's `slug`
  (derived from the title the first time) and leaves its `revision` alone — that
  counter moves when the quiz is *published* on the local store.
- **The community store's file** — *Publish* → *Community store* (#21). What a
  store would refuse is asked first: the quiz must be *ready*, with a licence
  among CC0 / CC BY / CC BY-SA, a language, a category, an audience, a difficulty,
  and a bundle within `PUBLICATION_MAX_MB` (20 MB by default, the heaviest media
  listed when it is over). Media without a credit are listed as a reminder, never
  a block: the contributor answers for the rights. The `slug`, the name a store
  knows the quiz by in its author's repository, is derived from the title the first
  time and kept. The file is `<slug>.quizdock.zip`.
  `GET /api/v1/quizzes/:id/publication` returns the checks and whether the quiz
  changed since its last file, `POST /api/v1/quizzes/:id/publication/export`
  (`{"slug"}`) the zip, with a `README.md` for the collection that no import reads, `DELETE /api/v1/quizzes/:id/publication` forgets it.
- **A selection's file** — `POST /api/v1/selections/:id/publication/export` gives
  `<slug>.quizdock-selection.zip`: a `selection.json` (`format: "quizdock/selection"`,
  `version: 1`), a `README.md` and, when there is one, its picture `preview.webp`. It carries
  no quiz, only references: `./<slug>` for a quiz of the same collection, the full store
  address for any other. See
  [SPECIFICATIONS-STORE-SELECTIONS](../specifications/SPECIFICATIONS-STORE-SELECTIONS.md).
- **Import** — *My quizzes* → *New quiz* → *Import a file…* (zip, or a bare `quiz.json` when there is
  no media), `POST /api/v1/quizzes/import` (multipart field `file`), or
  `qd quiz:import <file> <sub|email>`. The result is a **new draft** owned by
  the importer, with its own copies of the media. Nothing is merged or
  overwritten. Importing the very same file again (the same bytes: a second
  click on a store's quiz, a zip uploaded twice) opens the quiz it made the
  first time, as long as its owner has not changed it; once changed, or
  archived, the file makes a fresh draft.
- **From another tool** — a QTI package or item (3, 2.2, 2.1) imports as is ([qti.md](./qti.md#importing-a-package)); so does a Kahoot spreadsheet (`.xlsx`), through the
  same menu. Anything else: a chatbot prompt writes the `quiz.json` from a PDF,
  screenshots or a spreadsheet
  ([import a quiz](https://quizdock.github.io/docs/host/import-a-quiz/)); an assistant
  connected through the MCP server checks and imports it itself (`validate_quiz`,
  `import_quiz`).
- **Check without importing** — `POST /api/v1/quizzes/validate` (`{"json": "<the
  quiz.json text>"}`) answers what an import would say of it, schema and per-type
  rules, without creating anything: the check behind the MCP server's
  `validate_quiz` and `qd quiz:validate`, for a tool that writes `quiz.json` files.

## `quiz.json`

```json
{
  "format": "quizdock/quiz",
  "version": 3,
  "quiz": {
    "slug": "capitals",
    "namespace": null,
    "revision": 3,
    "updatedAt": "2026-09-20T12:00:00.000Z",
    "title": "Capitals",
    "description": "Markdown, inline images allowed: ![map](media/map.png)",
    "language": "en",
    "domain": "geography",
    "audience": "everyone",
    "difficulty": "easy",
    "tags": ["capitals", "europe"],
    "license": "CC-BY-4.0",
    "feedbackEnabled": true,
    "mediaTailS": 3,
    "cover": "media/cover.jpg"
  },
  "media": {
    "media/cover.jpg": { "alt": "The port of Rotterdam at dusk" },
    "media/anthem.mp3": { "durationMs": 31000, "peaks": [0.12, 0.4, "… 200 values in 0–1"], "loudnessLufs": -17.2, "peakDbfs": -0.9 }
  },
  "items": [
    {
      "kind": "slide",
      "blocks": [
        { "type": "heading", "id": "h1", "text": "Welcome", "level": 1 },
        { "type": "image", "id": "i1", "media": "media/map.png", "size": "large", "align": "center" }
      ],
      "backgroundGradient": { "angle": 135, "colors": ["#1e3a8a", "#0f172a"] },
      "textTone": "light",
      "displayDelayS": 0
    },
    {
      "kind": "question",
      "type": "single_choice",
      "prompt": "Capital of France?",
      "media": "media/eiffel.jpg",
      "answerExplanation": "Paris has been the capital since 987.",
      "timeLimitS": 20,
      "pointsMode": "standard",
      "options": [
        { "text": "Paris", "color": "green", "shape": "square", "isCorrect": true },
        { "text": "Lyon", "color": "red", "shape": "triangle" }
      ]
    },
    { "kind": "question", "type": "text_input", "prompt": "Capital of Italy?", "acceptedAnswers": ["Rome", "Roma"] },
    { "kind": "question", "type": "numeric", "prompt": "Departments in France?", "numericValue": 101, "numericTolerance": 0 },
    { "kind": "question", "type": "numeric", "prompt": "Height of the Eiffel Tower (m)?", "numericValue": 330, "numericTolerance": 5, "scoring": "closest", "pointsMode": "fixed" }
  ]
}
```

- `items` lists slides and questions **in sequence order**; a slide sits before
  the next question, or at the end.
- Media are referenced by relative path under `media/` (flat, no
  sub-folders), including inline Markdown images. Accepted types: png, jpg,
  gif, webp, avif, mp4, mp3, m4a — checked by content like any upload, each within
  its kind's limit (`MEDIA_MAX_BYTES`, `MEDIA_MAX_VIDEO_MB`,
  `MEDIA_MAX_AUDIO_MB`), the whole zip within `IMPORT_MAX_BYTES` (raise it for
  quizzes carrying videos). Nothing the archive declares is trusted: sizes are
  counted on the bytes actually unpacked, which may not exceed twice
  `IMPORT_MAX_BYTES` in total, over at most 2,000 entries.
- `quiz.mediaTailS` (version 3, 0–30, default 1): the pause kept after a
  question's audio or video. A media longer than its question stretches the
  question to the end of the media plus this pause — nothing is cut mid-play.
- `quiz.loudnessTargetLufs`, `quiz.audioTarget` and an item's `audioTarget`
  (versions 3 and 5): read and ignored. The playback level and who hears the
  audio are the lobby's settings; an export no longer writes them.
- A question's `media` is its visual (an image or an MP4), `audio` its audio file
  (an MP3 or an M4A). Never both a video and an audio: the video carries its own.
- `waveformSize` (version 3): how thick its audio's waveform is drawn — `S`,
  `M` (default) or `L`; `hidden` (version 4): not drawn on the projection nor
  the phones, only on the host's console (the audio still plays).
- Slides with media (version 5), set like a question's: `video` (an MP4 filling
  the slide behind its content) with `videoLoop` and `videoSound` (both `true`
  when omitted), `audio` (an audio file) with its `waveformSize` (`hidden` when
  omitted). A slide plays **one audio at
  most**: a video with its audio and an `audio` together are refused
  (`slide.two_sounds`).
- Image choice (version 6): a question of type `image_choice` has 2 or 4
  options, each a picture — `media` with its `alt`, in the quiz's language —
  and no `text`; `multiSelect: true` lets several be right. It has no `media`
  of its own (an `audio` is fine).
- `mediaPosition` (version 7): where a question's picture or video sits against
  its text on the projection — `bottom` (default, under the text), `top`,
  `left` or `right`; since version 9, `behind` (the text laid over the media, the
  answers outside it) or `alone` (the media in the text's place, the host reads the
  question out). The answers stay below; the phones are unchanged.
- `mediaStyle` (version 9): how a question's picture or video is shown — `ratio`
  of its frame as `W:H` (whole numbers, 1:4 to 4:1; the file's own when absent),
  `fit` (`contain`, the default, or `cover`), `focus` where a `cover` is cropped
  (`center`, `top`, `bottom`, `left`, `right`), and for a picture `revealS`: blurred
  until the answers open, it sharpens over that many seconds. Absent, the media
  shows as its file is.
- `mediaFocus` and `backgroundFocus`, on an item or a step: where its picture or video, and
  its background, are cropped when they fill their frame, among nine places — `top left`,
  `top`, `top right`, `left`, `center`, `right`, `bottom left`, `bottom`, `bottom right`.
  They came without a new version: a reader that does not know them ignores them, and crops
  the background at its centre, the picture at its `mediaStyle.focus`, which an export sets
  to the nearest edge. `mediaFocus` wins over that one, and is written for a corner alone.
- A slide's `image`, `mediaPosition` and `mediaStyle` (version 9): its own picture
  (never with a `video`), where its picture or video sits against its blocks —
  the same places as a question's, `behind` when absent, as a slide's video
  always was — and how it is framed (no `revealS` on a slide).
- `hint` (version 9): a question's hint — `text` (140 characters at most),
  `image` or `video` and `audio` (media paths; a video brings its own sound, so
  never with an `audio`), one of them at least, `afterS` (seconds after the
  answers open) and `penaltyPct` (the share of the question's points an answer
  given after it loses, 0 to 100).
- `fifty` (version 10): a question's 50:50 — `afterS` and `penaltyPct`, as a
  hint's; single, multiple and picture choices only. The answers it strikes carry
  `struck: true`: wrong ones, at least one, never every wrong one.
- `matching` (version 12): a question whose options go in pairs, 2 to 6 — each
  option's `text` and, in `fields.match`, the one it goes with in the second list, no
  text said twice in its list. The pairs are written in the right order: the second
  list is mixed at import.
- `fields` (version 12): what one kind of question alone has, by name, on an option or
  on the question — texts (Markdown) or numbers. `match` is the only one today. A field
  the question's type does not have is refused.
- A step's `background` (version 8): its background as one object — `image` (a
  media path) or `gradient`, `textTone`, and how it is laid: `mode` (`watermark`
  centred, `cover` filling the screen, `contain` whole on its `color`, `pattern`
  tiled), `color` (the base colour), `size` (% of the screen's short side), `opacity`,
  `grayscale`, `blur` and, for a cover, a `veil` (`color`, `opacity`). It takes the
  place of `backgroundImage`, `backgroundGradient` and `textTone`, which are still read
  as a cover. An export writes it only for a step laid by a style.
- `theme` (version 8, top level): the quiz's look on the live screens. Either
  `{ "builtin": "<key>" }`, a theme shipped with QuizDock (`classic`, `sober`, `kids`,
  `festive`, `night`, `high-contrast`, `high-contrast-light`, `halloween`, `christmas`, `new-year`, `easter`,
  `summer`), or a whole theme: `name`, `parent` (a shipped key), `overrides` (what it
  changes: `background`, `slots` by colour name with their `color` and `icon`,
  `accent`, `font` — `{ "builtin": "<key>" }` or `{ "file", "license" }` —, `sounds`,
  `motion`, `markers`), `slug`, `revision`, `license`, and `accessibility` (shown,
  never trusted: recomputed at import). Its files sit in the same `media/` folder: an
  icon is a square monochrome SVG (rebuilt from an allowlist at import), a font a
  woff2; SVG and woff2 are accepted only there. Absent: the importing instance's
  default theme.
- At import, a whole theme identical to one already in the library (same parent,
  overrides and file bytes) is reused; otherwise a copy is created, owned by the
  importer. A file that cannot be used gives the quiz the theme's parent instead, and
  an unknown key the instance's default; the import says so (`importWarnings`:
  `theme.fallback`, `theme.unknown`).
- The export takes `?theme=`: `full` (default, the theme with its files),
  `fallback` (only `{ "builtin": "<parent>" }`) or `none` (no theme, step backgrounds
  written in the older fields: a bundle for an instance before version 8).
- **Theme bundle.** A theme alone travels as `<slug>.quizdock-theme.zip`: a
  `theme.json` (`format: "quizdock/theme"`, `version: 1`, `theme` — the same object as
  above, whole —, `media`) next to its `media/` folder; JSON Schema
  [`theme-bundle.v1.json`](../schema/theme-bundle.v1.json). Exported and imported
  from the themes' library (`GET /themes/:id/export`, `POST /themes/import`).
- Questions and slides follow the API content rules (question types and their
  fields, block types, colour/shape names, limits). Defaults apply when a
  field is omitted: `timeLimitS` 20, `pointsMode` standard, `textTone` light,
  `displayDelayS` null (engine default; `0` = the host clicks).
- `scoring` picks a per-type rule (`standard` when omitted): numeric `closest`
  (answers ranked by distance, scored at the reveal), multiple_choice /
  ordering / matching `partial` (credit per right element), text_input `lenient`
  (typos tolerated). `pointsMode` accepts `standard`, `double`, `none`, `fixed`
  (full points, no speed weighting).
- An invalid bundle is refused as a whole. An item whose content breaks its schema is
  named, with its field (`import.invalid_item`); a bundle whose structure is wrong is
  refused as one (`import.invalid_bundle`).
- An imported quiz is a **draft**: a step may still miss what it needs to be played
  (a question's right answer, target number, picture or alt text; a slide that shows
  nothing). The editor marks it *Unfinished*, and publishing the quiz waits until every
  step is complete.

## Versions 11 and 12: the quiz as its steps

Up to version 10 a quiz is a list of `items`, questions and slides. Version 11
writes it as its **steps**, as the database holds them: `steps` takes the place of
`items`; `quiz`, `media` and `theme` are unchanged. Version 12, which brings the
`matching` question, takes either form.

```json
{
  "format": "quizdock/quiz",
  "version": 11,
  "quiz": { "title": "Capitals", "language": "en" },
  "steps": [
    { "type": "slide", "blocks": [{ "type": "text", "id": "t", "md": "# Capitals" }] },
    {
      "type": "single_choice",
      "prompt": "Capital of France?",
      "config": { "timeLimitS": 30, "pointsMode": "double" },
      "elements": [
        { "kind": "image", "data": { "ratio": "16:9" }, "visual": "media/paris.webp" },
        { "kind": "hint", "offsetS": 5, "data": { "text": "A tower", "penaltyPct": 20 } },
        { "kind": "explanation", "data": { "text": "On the Seine." } }
      ],
      "options": [
        { "text": "Paris", "color": "green", "shape": "square", "isCorrect": true },
        { "text": "Lyon", "color": "red", "shape": "triangle" }
      ]
    }
  ]
}
```

A step:

- `type`: a question type (`single_choice`, `true_false`…) or `slide`. The steps
  play in the order they are listed: a slide is a step among the others, anchored to
  nothing.
- `prompt`, `options`, `acceptedAnswers`: as in an item. `blocks`: a slide's, when
  no layout lays it out.
- `layout`: how its zones are arranged; absent, its type's own. A slide under one of
  the layouts below and without `blocks` is laid out by it, and `zones` is its
  content. On any other step it is kept as written, and so are the layouts that
  only place a slide's media against its blocks (`mediaAbove`, `mediaBelow`,
  `mediaLeft`, `mediaRight`, `mediaBehind`, `mediaOnly`).
- `zones`: what the places of a slide's layout hold — `title` and `subtitle`
  (plain text, 200 characters), `text` and `source` (Markdown, 5000), and `columns`,
  each with a `title` and a `text`. A place left out is empty. A slide's picture or
  video is still its `image` or `video` element, drawn where the layout puts it:

  | `layout` | `zones` |
  |---|---|
  | `title`, `behindTitle`, `mediaTitle` | `title` |
  | `titleSubtitle`, `section` | `title`, `subtitle` |
  | `titleText`, `titleTextMedia`, `welcome` | `title`, `text` |
  | `quote` | `text`, `source` |
  | `textMedia` | `columns`: the first, `title` and `text` (the media is the second) |
  | `mediaText` | `columns`: the second, `title` and `text` (the media is the first) |
  | `twoColumns`, `threeColumns` | `columns`: two or three, each `title` and `text` |
  | `titleTwoColumns` | `title`; `columns`: two, each `text` |
  | `mediaAlone` | none |

  ```json
  { "type": "slide", "layout": "titleText", "zones": { "title": "Capitals", "text": "Ten questions." } }
  ```
- `mediaPosition`: absent, below a question's text and behind a slide's.
- `config`: its type's settings — a question's `timeLimitS`, `revealDelayS`,
  `timerAfterMedia`, `pointsMode`, `scoring`, `numericValue`,
  `numericTolerance`, `multiSelect`; a slide's `displayDelayS`.
- `background` (the object of version 8, its `textTone` in it) and `textOutline`.
- `elements`: what it carries besides its answers, each with its `kind`, its
  settings (`data`), its files (`visual`: a picture or a video; `audio`: a sound)
  and, for those that start after the answers open, its `offsetS` in seconds:

  | `kind` | On | `data` | Files |
  |---|---|---|---|
  | `image` | question, slide | `ratio`, `fit`, `focus` | `visual` |
  | `video` | question, slide | the same; on a slide `loop`, `sound` | `visual` |
  | `audio` | question, slide | `waveformSize` | `audio` |
  | `reveal` | question, with an `image` | `revealS` | — |
  | `hint` | question | `text`, `penaltyPct`; `offsetS` | `visual`, `audio` |
  | `fifty` | question | `penaltyPct`; `offsetS` | — |
  | `explanation` | question | `text` | — |

**Export.** The rule of the lowest version holds: a quiz is written as its steps
only when one of them holds what no question nor slide can say — a `layout`, an
element or a setting they have no field for. Every other quiz is still written as
`items`, in version 3 to 10, or 12 with a `matching` question.

**Import.** A manifest of steps is read as the questions and slides it stands
for, then checked by the same content rules as an item. A slide laid out by its
layout is created with that layout and its zones; any other step keeps its `layout`
as written. The schema is open where the model is — a `type`, a `kind`
and their settings are read as written — but the import refuses, by its place and
its field (`import.invalid_item`), a step it cannot hold whole rather than drop a
part of it: a type or a kind of element it does not know, two elements of one kind,
a picture with a video, an `anchor`, a setting or a file its kind or its type does
not take, `zones` on a question, beside `blocks`, without a `layout` or under one
that arranges no content, a zone its layout has no place for.

## Store fields

The `quiz` object carries what a store will need, so bundles
exported today stay valid there. The licence, the category
(`domain`), the audience, the difficulty and the tags are set in the quiz settings
(*Sharing*), or in the *Publish* window when a store lacks one;
`namespace` is not editable yet and exports at `null`. An imported bundle keeps whatever it carried, except its identity
(`slug`, `namespace`).

| Field | Type | Meaning |
|---|---|---|
| `version` (top level) | integer | Manifest schema version, up to `12`. An export stamps the **lowest version it needs** — `3`, `4` once a waveform is `hidden`, `5` once a slide carries a video or an audio, `6` once a question is an image choice, `7` once a question's picture or video sits above or beside its text (`mediaPosition`), `8` once the quiz carries a theme or a step a laid-out `background`, `9` once a question's picture or video sits behind its text or alone (`mediaPosition` `behind`, `alone`) or is framed (`mediaStyle`), a question has a `hint`, or a slide has its own `image`, `mediaPosition` or `mediaStyle`, `10` once a question has a `fifty`, `11` (the quiz as its `steps`, above) once a step holds what no item can say, `12` once a question is a `matching` one — so an instance whose importer stops at an older version still takes a quiz that uses nothing newer. Absent in the earliest bundles: read as `0`, same layout. A bundle from a newer schema is refused. |
| `media` (top level) | object | What each media file carries beyond its bytes, keyed by the same path the items reference: an `alt`, the description read aloud by screen readers (version 2); a `credit` (author, licence, source; 300 characters at most) and a `name` (the file's name in the author's library, 200 at most); for an audio or a video, what the editor measured (version 3) — `durationMs`, `peaks` (200 values in 0–1, the waveform the screens draw), `origin` (`upload` or `recording`), `loudnessLufs` and `peakDbfs` (the playback gain). An audio needs `durationMs` and `peaks`. Absent in a version 1 bundle, and an image with no alternative text simply has no entry. |
| `themeTypography` (top level) | object | What a theme sets of its text, beside its `theme` block, which an earlier release would refuse for an unknown key: any of `sizeAdjust`, `leading`, `tracking`, `textWeight`, `titleWeight`, `figureWeight` ([look.md](look.md#typography)), and `font` when the theme names a shipped font those releases do not know (`onest`). Written when set, in a theme bundle too; an earlier release takes the theme without them. |
| `slug` | `^[a-z0-9]+(-[a-z0-9]+)*$`, ≤ 60 | The identity that travels — never an internal id. Fixed by the owner's first export (derived from the title); the zip is named after it. Ignored on import: a copy carries nothing of its origin and gets its own slug at its first export. |
| `namespace` | string or `null` | Reserved; `null` on a quiz created here. Ignored on import. A community store does not use it: it names a quiz `<forge host>/<vendor>/<repository>/<slug>`, from where its collection is. |
| `revision` | integer ≥ 0 | Publication counter of the quiz the bundle came from: **+1 every time it is published** on a local store. An import starts the copy back at 0 — it has never been shared itself. An integer, not semver. |
| `updatedAt` | ISO 8601 UTC | When the quiz was last saved (the export moment, since the export itself stamps it). Informative: ignored on import. |
| `language` | BCP 47 | A dedicated field, never a tag. Any language, `mul` for several, `und` when it is not said (a code that is none reads so). Set in the quiz settings; a new quiz takes its host's; a bundle without one imports in the instance's language (`APP_LANG`). |
| `domain` | string or `null` | What the quiz is about, one code of a closed list: `general`, `geography`, `history`, `science`, `nature`, `mathematics`, `languages`, `literature`, `arts`, `music`, `screen`, `sport`, `food`, `technology`, `society`, `work`, `other`. Each reader shows it in its own language. A store asks for one of these; another value is read and kept, never refused, and shown as `other`. |
| `audience` | string or `null` | Whom it is for: `everyone`, `children`, `teenagers`, `adults`. Written when set. Another value says nothing. |
| `difficulty` | string or `null` | `easy`, `medium`, `hard`. Written when set. Another value says nothing. |
| `tags` | kebab-case strings, 5 at most | Optional, for the search alone; the editor gives three at most. Lowercase, `^[a-z0-9]+(-[a-z0-9]+)*$`, ≤ 30 chars each. |
| `license` | SPDX identifier or `null` | The quiz settings offer `CC0-1.0`, `CC-BY-4.0` and `CC-BY-SA-4.0`, the three a community store accepts. An imported bundle may carry another identifier: it is kept. Required to publish the quiz on a store. |

**A reader ignores an optional field it does not know**: that is how `audience` and `difficulty`,
then `mediaFocus` and `backgroundFocus`, were added without a new version, which would have
closed new quizzes to older readers. A new version is for what an older reader would get wrong.

Every field is optional in the manifest: a bundle exported before they existed
imports with the defaults above. Nothing about the emitting instance travels —
no ids, no owner, no absolute URL; media paths are relative to the bundle root.
