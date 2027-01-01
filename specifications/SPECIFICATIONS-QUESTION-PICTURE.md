# QuizDock — How a question's picture is shown (the picture brief)

> The options of a question's picture or video, set in its timeline panel
> ([SPECIFICATIONS-QUESTION-TIMELINE.md](./SPECIFICATIONS-QUESTION-TIMELINE.md)): its frame, how it fills it, where it
> is cropped, and a progressive reveal.

Status: **delivered** in 0.18.0.

---

## 1. Why

Before 0.18.0, a question's picture was shown as its file is, fitted whole in the room its layout leaves
(`mediaPosition`). The author could not frame it (a portrait photo next to the text, a square crop), fill the room with it, nor make it the game itself:
a picture that sharpens while the room answers.

## 2. Decisions taken (2026-11-19)

- **One stored field, `mediaStyle`**: an object, like `backgroundStyle`, every setting optional. Absent, the picture is
  shown as today. One migration for all of it; a later setting needs none.
- **Ratio**: the file's own by default; presets 16:9, 4:3, 1:1, 3:4; or free, typed `W:H` (whole numbers, between 1:4
  and 4:1). The frame takes the largest size of that ratio the layout's room allows.
- **Fill**: `contain` (the whole picture in the frame, the default) or `cover` (the frame filled, the picture cropped).
- **Crop point**, for `cover`: nine places, picked on a grid as they are in the picture — the centre (default), the
  four edges, the four corners. A step's background laid as a cover has its own, and so has a theme's
  ([themes.md](../docs/themes.md)).
- **Behind the text** (`mediaPosition: behind`): the media fills the text's area, always cropped; only the crop point
  applies.
- **No static effects** (black and white, blur): the progressive reveal does the one that matters.
- **Progressive reveal** (`revealS`, a picture only): blurred while the question is read, it sharpens from the answers'
  opening over `revealS` seconds (at most the answer time), then stays sharp. Projection and phones alike (a phone must
  not show the room the answer), and as hard to recognise on both at any moment: the blur is a share of the size the
  picture is drawn at. A revealing picture cannot be zoomed on a phone. The host's console sees it sharp.
  On the timeline, the reveal is an element of the visual row over the picture.
- **Video**: ratio, fill and crop point apply; the reveal does not.
- **Bundles**: `mediaStyle` travels with the question, in bundle version 9 (with `behind`/`alone`). A corner, and a
  background's crop point, are said beside the styles (`mediaFocus`, `backgroundFocus`), with no new version: a reader
  that does not know them takes the quiz, cropped at the nearest edge or at the centre.

## 3. Open questions

- A reveal by tiles or by zoom, beside the blur.
