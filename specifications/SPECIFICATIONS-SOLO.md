# QuizDock — Playing alone (the solo brief)

> A host plays one of their quizzes alone, on one device, with no console and no projection: to practise, or to go
> through a quiz as its audience will. The first lot of the solo idea in the roadmap backlog
> ([SPECIFICATIONS-ROADMAP.md](./SPECIFICATIONS-ROADMAP.md) §7); the asynchronous challenge (a date window, one
> leaderboard for every participant) is another lot, built on this one.

Status: **draft**, built on a branch.

---

## 1. The model

- **Who**: a host, on a quiz they may present (their own, `ready`, at least one question; or another host's shared
  quiz, as for *Present without keeping results*). A visitor without an account plays no solo game.
- **Where from**: the quiz card's ⋮ on the dashboard, *Play alone*. The game opens at once on the participant's page,
  `/join/<pin>`, with the whole question on the device (the `remote` presence): no lobby, no PIN to hand out.
- **A room like any other**, with one participant: the same engine, the same snapshot, the same steps, scoring, hints
  and media. What differs:
  - the pace is **auto**, from the first step (hints and the 50:50 come on their own time, as in any auto game);
  - the room is **closed** (`joinLocked`) and **unlisted** from its opening, and is not among the host's games in
    progress (the dashboard never offers to resume it from the console);
  - the quiz's **standings** after a reveal are skipped: one participant has nothing to compare;
  - at the **podium** the game ends: the device shows the final score, *Play again* and *Back to the dashboard*.
- **Nothing is kept** (`keepResults: false`): no archived session, no per-participant result, no per-question stat,
  no rating. The quiz's history and statistics stay those of its real audiences.

## 2. Presence

A room's host is present through their console (`HOST_DISCONNECTED` after a grace, SPECIFICATIONS-LIVE). A solo room
has no console: **its participant's device stands for it**. That device leaving starts the same grace; coming back
(`player:reconnect` with its session token, a reload or a dropped connection) cancels it, or resumes a game that froze
meanwhile. A device that never comes back lets the room end after the host's window, as any room left by its host.

## 3. The contract

- `solo:start { quizId }` → `{ pin, sessionToken, playerId, nickname }`: host authentication required. The room opens,
  the host joins it as its participant (their display name), and the first step starts.
- `notice.solo: true` tells the participant's page it is a solo game.

## 4. Decisions taken

- **No archive** (2026-12-21): a solo game is practice; archiving it would mix it into the quiz's statistics, and
  telling it apart would need a column, a badge and filters for no reader yet.
- **Hosts only** (2026-12-21): a solo game open to anyone (a store quiz, an anonymous visitor) raises authentication
  and abuse questions of its own; another lot.
