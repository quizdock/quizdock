# Live session

What a running session guarantees (`apps/backend/src/game/`).

## Snapshot, substance and form

A session is created from a **snapshot** of the quiz. The **substance** — the
questions, their order, type, prompt, media, options, right answers, scoring
and timing — stays as launched, so statistics remain consistent. The **form**
follows the editor at every step change: backgrounds, text contrast, answer
explanations, reveal delays, the quiz's feedback flag, and the slides in full
(blocks, backgrounds, timing, insertions, removals). A question deleted
meanwhile keeps its frozen version.

A snapshot outlives the release that wrote it — in Redis while its game lasts, then
archived with the session (`game_session_log.quiz_snapshot`) for the history. It
carries the `version` of its shape (`SNAPSHOT_VERSION`, 1; absent on those written
before it) and is read at one place, `game/snapshot-version.ts`: `readSnapshot` for
a game, `readArchivedSnapshot` for the history, which reads its title and its
questions' order, prompt, type and options. Nothing stored is rewritten.

## Another host's shared quiz

A host may present a quiz another host shares (`quiz.shared`), as it is: `ready`,
with a question. Its snapshot is marked `borrowed` and its game `keepResults: false`
(the game hash, and the `notice` every screen receives, capture and tracking then
false). `SessionArchiveService.archive()` writes nothing for such a game, whatever
the path: ending, going back to the lobby, the host gone for good. Its ratings
still reach the quiz, with `quiz_feedback.nickname` null. The owner may edit,
unshare or delete the quiz meanwhile: the game plays its snapshot to the end, and
a rating after a deletion is refused.

## A solo game

A host may play a quiz alone (`solo:start { quizId }`, the same quizzes as
`host:create`). Unless `SOLO_LISTING=unlisted`, a quiz its owner offers
(`quiz.solo_listed`, ready, with a question) is listed on the home page
(`GET /games/solo`), after them the shipped samples while `SOLO_SAMPLES=listed`, and anyone who may join a lobby plays it alone
(`solo:start { quizId, nickname }`): the room is the owner's, open access under
OIDC only where `ALLOW_ANONYMOUS_PARTICIPANTS` allows it. `SoloStarts` counts the
starts of an address (20 a minute, `solo.too_many_starts`). The room opens with `solo` on its hash, unlisted, out of the host's
games in progress, its game at the auto pace and `keepResults: false`; the host
joins it as its one participant (`remote` presence, their display name), the room
then closes (`joinLocked`) and the first step starts. The ack is `player:join`'s;
the page follows the game as a participant, and `notice.solo` tells it.

That participant's device stands for the host: `countHostSockets` counts a socket
marked `soloHost`, so its disconnection starts the host's grace
(`HOST_DISCONNECTED`, then the end after the window), and `player:reconnect` on a
solo room marks the socket again and resumes the game as `host:attach` does. The
quiz's standings after a reveal are skipped; the podium ends the game at once,
nothing archived.

## A room opened from a selection

A host may open a room from a selection (`host:create { selectionId }`,
SPECIFICATIONS-SELECTION) they own or that is shared with them. The room keeps it
(`room.selectionId`) and opens on its first quiz they may play. Going back to the
lobby (`host:back-to-lobby`) opens the next one — the first of the list the room has
not played (`room:{pin}:played-quizzes`) — with the pace the selection gives it, its
countdown armed when it starts on its own; nothing when none is left or it cannot be
opened. *Change* still picks any quiz. The console is sent `room:selection`: the
quizzes its host may play, those played, the next one. Every game folded into the
room's standings is also listed in order with its pace (`room:{pin}:played-order`),
which *Save as a selection* reads. A session archived from a room its host opened from
their own selection carries `selection_id`; another host's launch never does.

A selection is played alone too (`solo:start { quizId, selectionId }`): each quiz is a solo
game of its own, started by the page once the one before is over, and the page adds up the
scores. Offered on the home page (`selection.solo_listed`), it opens its owner's ready quizzes
to anyone, inside it; another host's only when they offer it.

## States

`LOBBY → ([MEDIA_LOADING →] SLIDE_SHOW | [MEDIA_LOADING →] ANSWERING → REVEAL [→ LEADERBOARD])* → PODIUM → ENDED`,
plus `HOST_DISCONNECTED` (chrono frozen, 2 min to come back). `MEDIA_LOADING`
only happens before a step, question or slide, whose sound or video a device has
not loaded (see below). `LEADERBOARD` is the quiz's standings, after the reveal of a
question that scores, the last one apart. The order of the steps, where the game
stands in it and what a step goes through by its type are read in one place
(`game/steps.ts`: `sequenceOf`, `positionOf`, `phasesOf`). The host paces by
hand or in automatic mode (per-slide display time, per-question reveal delay,
engine defaults `GAME_AUTO_ADVANCE_MS` / `GAME_READ_DELAY_MS`), and can pause.

In automatic mode, a slide the game leaves by itself shows its countdown on the
projection and the phones, as a question does; paused, it stands at the slide's whole
time, which starts again on resume. A slide whose display time is `0` waits for the
host and shows none.

## Looking back

From a reveal, a slide, the podium or a question they paused, the host can show
any **played step** again (`host:review`): a question comes back with its archived
reveal and each participant's own result, a slide as it was. Nothing is replayed
or rescored; answers are refused; `host:next` (*Back to live*) returns every screen
to the live position. From a paused question, *Resume* does too, then runs its
clock again. `game:state.nav` carries what is reachable.

## Restarts and reconnections

Timers live in the server process: at boot the engine re-arms them from Redis
(question deadlines, automatic pace). A socket that reconnects on its own
re-attaches (host, projection, participant) and catches up on the current
state — including the question when attaching at a reveal.

**A page left open across an upgrade** reloads itself (`game/page-version.ts`, frontend). The server says its release
on each connection (`server:version`); a page of another release, on a game's address (`/join/…`, `/session/…`),
reloads once the instance serves another page than its own, looked for every two seconds for five minutes, and takes
its place back. Once per release, never while an answer waits for the connection, and never elsewhere (the editor). A
development build is not compared.

## Media on every device

The media brief (`specifications/SPECIFICATIONS-MEDIA.md` §5) as built:

- **Presence** — a participant joins *on site* or *remote* (`presence`, `room` or
  `remote`, on `player:join`, kept on the player record); the join form always asks. The
  host picks the one it has ticked ahead (`host:options.defaultPresence`, on the room,
  under the lobby's invitation; `player:peek` tells it): each participant may take the
  other. A host keeps the one their next lobbies open with, as they do the display
  names, the audience's language and the transitions (`user.preferences.lobby`: *Default
  settings…* in the lobby, the profile).
- **Audio target** — which devices play the sound: the room's setting alone
  (`host:sounds.audioTarget`, kept with the room's sounds and from one quiz to
  the next). Read at each step into `question:start`, `slide:show` and
  `media:preload`; every device gets it in `game:media`, again when it changes.
- **Loudness** — every sound the room plays is brought to the room's target
  (`host:sounds.loudnessTargetLufs`: −14, −16 by default, −23): a quiz's media
  through the snapshot (their gains follow the target at each step), the music
  and the effects through `room:sounds.gains`.
- **Preload** — `media:preload` goes to every device with only what it will
  show or play (`preload.ts`): the first question from the lobby, then the next
  one with each reveal, plus the images of the slides before it. Phones load
  into the two elements the Join click started (iOS).
- **Projection** — the PIN is enough to watch (`spectator:join`), but a screen is
  the room's **projection** only when its socket is the room's host (the window the
  console opens) or once the host paired it. A projection window on another computer
  shows a 4-digit code (the `spectator:join` ack); the host types it in the console,
  from the button next to *Projection window* (`host:pair-screen`), and the screen gets a token
  over its socket (`screen:paired`), kept in the room's hash and in the tab, to stay
  the projection when it reconnects. Any other screen is a copy, like a
  participant's (`follow`, #104): never counted as ready, never a source for the
  position.
- **Readiness** — a device sends `media:ready` once what it fetched can play
  through; the server counts the room's projection windows and the participants whose
  device plays a sound or a video (`game:{id}:ready:{q}`), and tells the screens
  (`media:readiness`). The console's embedded tabs share the host socket and are
  not counted.
- **Wait** — `enterStep` enters `MEDIA_LOADING` before a question or a slide that
  plays, when a counted device is not ready; it ends when all are, on `host:next`,
  or after `GAME_MEDIA_WAIT_S` (`media:wait` carries the deadline). One way out per
  step (`media-wait-lock`); re-armed after a restart; a host coming back starts the
  step.
- **Clock** — every client estimates its offset to the server's clock from
  `ping`/`pong` (shortest round trip wins, `clock.ts`); countdowns and media starts
  compare server times with `serverNow()`.
- **Motion** — the transitions between steps are the screens' own (`game/motion/`):
  nothing on the server waits for them. The room keeps whether they run
  (`motion`, from `LIVE_MOTION` when it opens); `host:motion` switches it at any
  time and `room:motion` tells every device, on attach too.
- **Common start** — `question:start` / `question:time` carry `mediaStartAt`, a
  moment ahead of the question's opening; the engine keeps it as a distance from
  `questionStartedAt` (`mediaLeadMs`), so pauses, a host coming back and restarts
  move it with the timer. Devices wait for it, or seek to it when late.
- **Listen first** — `timerAfterMedia` (frozen in the snapshot): `startedAt` is the
  media's end, the time limit is not stretched, answers before it are refused;
  `listenFirst` tells the screens to count the listening down.
- **Position** — the projection reports where it is in the media
  (`media:position`, about once a second and on play / pause / seek); the server
  relays it from the room's projection only. Screens showing a sound without playing it move their playhead with
  it; a device starting late jumps there.

## Hints

A question's hint (SPECIFICATIONS-HINTS) is in the snapshot whole; `question:start`
carries only when it comes (`afterS`, after the answers open) and its `penaltyPct`,
never its content. At that time, when the game's hints are on, the server reveals it
to the whole room: `question:hint` (kind `hint`) with its text, picture, video or sound, `revealedAt`
(what the points are reckoned from, see [scoring](scoring.md)) and `shown`. Its video or
sound starts on one instant for every device that plays it (`mediaStartAt`) and holds
the question its length plus the quiz's pause (`question:time` moves the deadline); while
it plays, it takes over the question's own sound.

From the console: `host:hints` switches the game's hints off or on (`game:hints`; on
late, a hint whose time has passed comes at once), `host:hint-shown` hides or shows it on
the screens (its media paused while hidden, its start moved by that time, `revealedAt`
unchanged), `host:hint-replay` plays its media again from the start. A screen that
attaches gets the hint as the host left it. A phone folds and unfolds it on its own.

A question's 50:50 works the same way: `question:start` carries its `afterS` and
`penaltyPct`, and at that time `question:hint` (kind `fifty`) gives the ids of the answers
it strikes and its `revealedAt`; never which answer is right. The screens grey and cross those
answers out — nothing else says it — and a phone takes them out of its pick. The hints switch turns it off too.
The session report keeps, per question, when the hint and the 50:50 came, how many
answers were given after each and the points they cost.

## Invitation address

The QR code and join link point at the base URL the host picked in the lobby
(`host:join-url`): the instance's public URL, a LAN address of the machine,
the page's own origin, or anything typed. It is stored on the session, sent to
every screen, frozen once the session starts, and remembered by the host's
browser. See [networking](https://quizdock.github.io/docs/operator/networking/) for what each setup offers.

## Home page list

With `LOBBY_LISTING=listed`, a room opened from then on is listed (`listed` in its hash,
its PIN in the `rooms:listed` set); the home page shows the listed rooms still open to
newcomers (`GET /games/listed`, public), each card leading to `/join/{pin}`. The server
tells the pages that show it when it changes (`listing:watch`, `lobbies:changed`); they
read it again every 30 s anyway, for the participants' count. The host switches it at
any time (`host:listed`); `room:listed` tells the console, on attach too, with whether
the instance lists lobbies at all. Back to `unlisted`, the list is empty at once; a room
over, gone or taken off leaves the set as the list is read.
