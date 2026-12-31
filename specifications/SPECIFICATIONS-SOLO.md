# QuizDock — Playing alone (the solo brief)

> A host plays one of their quizzes alone, on one device, with no console and no projection: to practise, or to go
> through a quiz as its audience will. The first lot of the solo idea in the roadmap backlog
> ([SPECIFICATIONS-ROADMAP.md](./SPECIFICATIONS-ROADMAP.md) §7); the asynchronous challenge (a date window, one
> leaderboard for every participant) is another lot, built on this one.

Status: **delivered** in 0.23.0; the home page lists the offered quizzes by default since 0.24.0.

---

## 1. The model

- **Who**: a host, on a quiz they may present (their own, `ready`, at least one question; or another host's shared
  quiz, as for *Present without keeping results*). And anyone who may join a lobby, on a quiz offered on the home
  page (§1.1).
- **Where from**: the *Play alone* icon beside *Present*, on the quiz's card and on its page; or the home page's *Play alone* list. The game
  opens on the participant's page, `/join/<pin>`, with the whole question on the device (the `remote` presence): no
  lobby, no PIN to hand out.
- **A room like any other**, with one participant: the same engine, the same snapshot, the same steps, scoring, hints
  and media. What differs:
  - the pace is **auto**, from the first step (hints and the 50:50 come on their own time, as in any auto game);
  - the room is **closed** (`joinLocked`) and **unlisted** from its opening, and is not among the host's games in
    progress (the dashboard never offers to resume it from the console);
  - the quiz's **standings** after a reveal are skipped: one participant has nothing to compare;
  - at the **podium** the game ends: the device shows the final score, *Play again* and *Back to the dashboard*.
- **Nothing is kept** (`keepResults: false`): no archived session, no per-participant result, no per-question stat,
  no rating. The quiz's history and statistics stay those of its real audiences.

### 1.1 Offered on the home page

- **The instance's choice**: `SOLO_LISTING=listed`, the default in every image. Set to `unlisted`, the list
  empties and a visitor can start none. A public demo (`DEMO_MODE`) offers all of its samples.
- **The host's choice, quiz by quiz**: *Solo mode (home page)* in the *Publish* window
  (SPECIFICATIONS-SHARED-PLAY §6), off by default (`quiz.solo_listed`). Only a `ready` quiz with a question is listed. It never travels in a
  bundle.
- **The shipped samples** (`SOLO_SAMPLES=listed`, the default): a new installation's home page has quizzes to play from
  the start. They are quizzes of QuizDock's own account (`system:samples`), made in the background after the first
  start, brought to each release's version in place, and counted nowhere among the hosts' quizzes. They come after the
  hosts' own. An installation that already had an account when the setting arrived starts with `unlisted`, written by
  the migration as an administrator's choice would be: its home page does not change by itself.
- **Who plays**: the rules of joining a lobby. `AUTH_MODE=none`: anyone, under a nickname. OIDC: an account, unless
  the instance allows participants without one (`ALLOW_ANONYMOUS_PARTICIPANTS`).
- **On the home page**, under the open lobbies (renamed *Live lobbies*, with a line saying a host leads them): *Play
  alone*, a line saying it is at one's own pace with nothing kept, then a card per quiz (cover, title, questions,
  length, language, *Play*): six at first, then *Load more*. The page alone scrolls, no frame inside it: it comes to rest on a section's start, whose title stays in sight. A card leads to `/play/<quizId>`: the quiz, the nickname when no account names the
  player, and *Play*, whose tap also lets the device play the quiz's sound.
- **The room is the quiz owner's**, out of their games in progress like any solo room. Starts are limited per address
  (20 a minute).
- At the end, a visitor gets *Play again* and *Back to the home page*.

### 1.2 A selection

- **Its quizzes one after the other, in the selection's order**, each a solo game of its own: the engine knows nothing
  of it. The participant's device keeps the run for the tab's visit (`lib/solo-run.ts`): the scores, and where it is,
  which outlives a reload. Nothing is kept beyond it.
- **Where from**: the *Play alone* icon beside *Present*, in the selections and on its page, for the hosts who may present it; or its card on the home page, among the quizzes to play
  alone and before them. Both lead to `/play/selection/<selectionId>`: its quizzes, the nickname once for all, *Play*.
- **Between two quizzes**, the score and *Next quiz*, when the player is ready: no countdown. At the end, the total and
  each quiz's score, *Play again*, the way back.
- **Offered by its host** (*Solo mode (home page)* in the selection's *Sharing*, off by default, `selection.solo_listed`),
  under `SOLO_LISTING`. It opens its host's `ready` quizzes to anyone **inside it** (`solo:start` with `selectionId`),
  whether they are offered by themselves or not, and its setting says how many that adds. **Another host's quiz stays theirs
  to offer**: not offered, it is left out. `GET /games/solo` gives the selections with the quizzes a visitor may play.

## 2. Presence

A room's host is present through their console (`HOST_DISCONNECTED` after a grace, SPECIFICATIONS-LIVE). A solo room
has no console: **its participant's device stands for it**. That device leaving starts the same grace; coming back
(`player:reconnect` with its session token, a reload or a dropped connection) cancels it, or resumes a game that froze
meanwhile. A device that never comes back lets the room end after the host's window, as any room left by its host.

## 3. The contract

- `solo:start { quizId, nickname?, selectionId? }` → `{ pin, sessionToken, playerId, nickname }`: a host on a quiz they may
  present, or anyone who may join a lobby on an offered quiz (`nickname` when no account names them). The room opens,
  the caller joins it as its participant, and the first step starts. `solo.too_many_starts` past the limit.
- `GET /games/solo` (public) → `{ listing, quizzes, selections }`: the quizzes and the selections offered, with their length at the auto pace.
- `notice.solo: true` tells the participant's page it is a solo game.

## 4. Decisions taken

- **No archive** (2026-12-21): a solo game is practice; archiving it would mix it into the quiz's statistics, and
  telling it apart would need a column, a badge and filters for no reader yet.
- **Hosts only** (2026-12-21), reopened the same day: quizzes are offered on the home page, quiz by quiz, under
  an instance setting, to whoever may join a lobby; a limit per address keeps visitors from opening rooms in bulk.
- **A selection alone** (2026-12-29, mock): a button between two quizzes rather than a countdown, the selection's own order
  rather than a choice.
- **A quiz marked ready is not public** (2026-12-29): offering every ready quiz by default was refused, an exam or an
  internal quiz would be anyone's to play, answers included. The shipped samples fill a new home page instead.
- **Home page, stacked sections** (2026-12-21, mock variant A of three): live lobbies, then quizzes to play alone,
  told apart by heading, icon, line and card.
