# QuizDock — Presenting a shared quiz (the shared-play brief)

> The other hosts of the instance present a quiz shared with them (`quiz.shared`) as it is, keeping nothing. Before
> 0.16.0 they could only read it and copy it. The model, the decisions
> taken, and the words. It comes before the selections
> ([SPECIFICATIONS-SELECTION.md](./SPECIFICATIONS-SELECTION.md) §4.5), which depend on it.

Status: **delivered** in v0.16.0.

---

## 1. Before 0.16.0

Two mechanisms, often confused, both still there:

- **Sharing** (`quiz.shared`, off by default): the original itself is listed in the other hosts' *My quizzes*,
  read-only (`routes/quiz-read-only.tsx`). They can read it and **create a quiz from it** (`duplicate`): an editable
  copy in their own *My quizzes*. Presenting it came with this brief. Unshared or deleted, it disappears from their list; the copies made stay.
- **Templates** (#39, RG-17): *share as a template* puts a full copy, media included, in the instance's catalogue
  (`STORE_DIR`), licence required. Taking one imports an independent quiz, ready unless a step is unfinished. Neither side follows the other afterwards.

The community store (#21) changes neither.

## 2. The model

- A host may **present a shared quiz they do not own**, as it is: `shared`, `ready`, with at least one question.
- **Nothing is kept.** No copy lands in their *My quizzes*, no session is archived: nothing in *History*, no
  per-participant result, no per-question stat, no answer log. The game runs on the snapshot frozen at its start, as
  every game does.
- **Whoever wants a trace makes a copy first**, with the existing *Create a quiz from this*, and presents their copy
  as usual.

## 3. Decisions taken

- **Played by reference, kept by nobody** (2026-10-13). A reference alone would make other hosts depend on the owner
  (a deleted quiz taking their archives with it, `game_session_log` cascading from its quiz; their sessions listed in
  the owner's *History*, which reads `quiz.ownerId`). Keeping nothing removes both: the owner stays free to edit,
  unshare or delete, and only the launches still to come are affected.
- **Said before the launch**: the read-only view offers **Present without keeping results** next to *Create a quiz
  from this*. Both labels may wrap on two lines, `line-height: 1em` (to check in both modes that accents and
  descenders of the two lines do not touch). In *My quizzes*, where every main action is one word, the button is
  *Present* and the quiz's facts say *results not kept*.
- **Another host's draft is not in the list**: put back to draft, a shared quiz leaves the others' *My quizzes* until it
  is ready again. A selection that holds it still shows it, greyed, and its link still opens it.
- **Where it is presented from** (2026-10-13): the read-only view, the shared quiz's line in *My quizzes*, and the
  room's quiz picker (*Next quiz*, *Change quiz*), which lists the shared quizzes next to the host's own, marked as
  such. Without the picker, a host would have to close the room to present one.
- **What the participants are told** (RG-16): capture and personal tracking are off for such a game, so the notice
  says that nothing is recorded.
- **Ratings stay possible**, without the nickname. They reach the quiz, so its owner reads them in *Reviews*: the
  rating and the comment, never who wrote it. What is public is the quiz, not the other host's audience, who received
  that host's notice and do not know the owner. `quiz_feedback.nickname` becomes nullable (2026-10-13): no nickname
  is `NULL`, never an empty string standing for one, and *Reviews* shows it as anonymous. *Reviews* does not say which ratings came
  from another host's game (2026-10-13): telling it would mean keeping who presented it, which such a game does not.
- **One guard, in the archive** (2026-10-13): such a game carries a flag set at its start (`keepResults: false`), and
  `SessionArchiveService.archive()` writes nothing for it, with no error. Every path goes through it — `host:end` and
  `host:back-to-lobby` with `archive: true`, and `endOrphaned` when the host never came back — and so will any path
  added later. The interface never offers *keep the results* for such a game, so an `archive: true` only comes from an
  old or forged client, which needs no message.
- **In a room**, such a quiz is a game like any other: it counts in the room's live standings (ROOM §6.3), and, being
  unarchived, never in its archived standings (ROOM §5). The *keep the results* choices (end, next quiz, closing a
  quiz) are not offered for it.
- **Media**: nothing to add. A media is served by its id with no authentication (`GET /media/:id`), so another host's
  audience receives it, and it is never deleted while a game in progress holds it (`releaseUnused`). No object
  storage either (SPECIFICATIONS.md, *How media is stored*).
- **RG-17 is unchanged**: it governs the catalogue, where everything travels as a copy. Presenting a shared quiz is the
  one use by reference, and it keeps nothing.

## 4. The words

- **Publish** is the one verb for the places a quiz goes to: the other hosts here, the home page, the local store, the
  community store (§6). **Withdraw** takes it back from one of them.
- **Mark as ready** names the move from draft to ready, which publishes nothing.
- *Shared* stays the word for the state of a quiz the other hosts read here (`quiz.shared`).
- The page of the quizzes to take a copy of is the **Store**, whatever their source.

Every locale follows the Weblate glossary and the translation guide (`apps/frontend/src/i18n/GLOSSARY.md`).

## 5. Tests

Each pull request comes with the tests that fail without it, and coverage does not drop. At least:

- a host presents another host's shared, `ready` quiz; refused once it is unshared, back to `draft`, archived or
  deleted, and for a quiz never shared;
- **nothing is written to PostgreSQL** by such a game, on every archive path (§3), the room's standings included;
- the owner unsharing or deleting the quiz mid-game: the game goes on to its end, the next launch is refused;
- a rating from such a game reaches the quiz without its nickname;
- the participants' notice says that nothing is recorded;
- presenting from the three places (read-only view, *My quizzes*, the room's picker), and the read-only view's two
  actions, in both modes.

## 6. Publishing: one window

**Publish**, beside *Present* on a ready quiz, opens one window: *Where can people find it?*, a switch a place.

| Place | On | Off |
|---|---|---|
| Other hosts here | `quiz.shared` | the same |
| Solo mode (home page) | `quiz.solo_listed`; absent with `SOLO_LISTING=unlisted` | the same |
| Local store | a copy in the catalogue; absent in a demo | the entry is withdrawn |
| Community store | the file is downloaded, then how to add it to one's collection; absent when the instance reads no community store | the quiz forgets it was published there, then how to remove it from one's collection |

- **Nothing is sent before *Done***, which closes the window and applies only what was switched. Each place is a job of
  its own, said under the quiz's title: publishing, published or withdrawn, or why it failed with *Try again*. One
  failure never stops the others.
- **A second window only when a store lacks something**: the licence, the category, the audience or the difficulty, or, the
  first time, a language the text does not confirm. Tags are optional. *Later* publishes the rest and leaves the store
  aside; what was filled in is kept on the quiz. The same fields are in the quiz's settings, under *Sharing*, which leads
  to the window and has no switch of its own.
- **The language**: any there is (BCP 47), found by its name in its own language or the reader's, or by its code. The
  text is read on the device by `franc-min` (loaded when first asked, nothing leaves the browser), which leads to one of
  three messages: another language is named, with a button to switch; *This language does not look right*; or, when
  nothing can be said, *Make sure the language is right*. Nothing is said when it matches. Tuned on the sample quizzes in
  sixteen languages, so as never to raise a false alarm nor name a wrong language.
- **Two choices that are no single language**, for a quiz as for a selection: *Multilingual* (`mul`) and *Not specified*
  (`und`), codes of the standard. The text is then compared with nothing, and the participants' screens stay in the
  instance's language. *Not specified* shows no label and is kept by every language filter: nothing says it is not in it.
- **Everything known of languages is in one place**, `packages/contracts/src/languages.ts`: those the interface speaks,
  what a language looks like, how two compare. A test fails when another file lists them or reads their codes its own way.
- **The community store** ends with its author's own step, on GitHub: unzip the file, drop the folder in the
  collection, and register the collection once. Its address is kept in the host's preferences (`storeCollection`). A file
  over the limit is said beside the switch with its heaviest media, as are the media without a credit.
- **Opened from** the editor, a quiz's `⋮` in *My quizzes*, and the store once a quiz is installed (its card and its
  page): installing stays one click, what to do with the quiz is asked for next, by whoever wants it. From a list, what
  happens after the window closes is said above the list.
- **Changed since**: a store holds a copy. When the quiz is no longer what was published, the page says so with *Update*;
  nothing is sent by itself. The local store compares with its entry, the community store with the last file made here
  (`community_at`, `community_sha256`): what the collection really holds is not known.
- **A quiz that is not ready** has no *Publish* button. If it was published before, its settings still open the window,
  where a place can only be left.
- A manager reading another host's quiz publishes nothing.
