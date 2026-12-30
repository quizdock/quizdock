<p align="center">
  <img src="https://quizdock.github.io/logo.svg" width="220" alt="QuizDock" />
</p>

<h1 align="center">QuizDock</h1>

<p align="center">
  <strong>Open-source live quiz platform you can run on your own infrastructure.</strong>
</p>

<p align="center">
  <a href="https://github.com/quizdock/quizdock/releases"><img alt="Release" src="https://img.shields.io/github/v/release/quizdock/quizdock?logo=github&color=6f42c1" /></a>
  <a href="https://github.com/quizdock/quizdock/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/quizdock/quizdock/ci.yml?branch=main&logo=github&label=CI" /></a>
  <a href="https://github.com/quizdock/quizdock/actions/workflows/security.yml"><img alt="Security" src="https://img.shields.io/github/actions/workflow/status/quizdock/quizdock/security.yml?branch=main&logo=github&label=security" /></a>
  <a href="https://hub.docker.com/r/fchaussin/quizdock"><img alt="Docker pulls" src="https://img.shields.io/docker/pulls/fchaussin/quizdock?logo=docker&logoColor=white&label=pulls" /></a>
  <a href="https://hosted.weblate.org/engage/quizdock/"><img alt="Translation status" src="https://hosted.weblate.org/widget/quizdock/svg-badge.svg" /></a>
  <a href="https://github.com/quizdock/quizdock/blob/main/LICENSE"><img alt="License" src="https://img.shields.io/github/license/quizdock/quizdock?color=blue" /></a>
</p>

<p align="center">
  <a href="https://quizdock.github.io"><b>Website</b></a> ·
  <a href="https://quizdock-standalone.onrender.com">Live demo</a> ·
  <a href="https://quizdock.github.io/docs/">Documentation</a> ·
  <a href="https://hub.docker.com/r/fchaussin/quizdock">Docker Hub</a>
</p>

<p align="center">
  <a href="https://render.com/deploy?repo=https://github.com/quizdock/quizdock"><img src="https://render.com/images/deploy-to-render-button.svg" alt="Deploy to Render" /></a>
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/quizdock/quizdock/main/docs/screenshots/demo.gif" width="800" alt="The host's console, the big screen and a player's phone: players join by PIN, Léa answers first and right, the reveal, the standings, her podium" />
</p>

QuizDock is a live quiz you run yourself: a host presents a quiz on the big screen, players
join from their phones with a PIN or a QR code, on site or remote, and every result lands in
your own database. A quiz can also be played alone, at one's own pace. The product, its
uses and its documentation are on **[quizdock.github.io](https://quizdock.github.io)**; this
repository is the code.

## Why QuizDock

- **Plug-and-play.** No identity provider to start: a host takes the seat by name, with a
  passphrase if they like, and players join with a PIN. A setup wizard in the browser,
  sample quizzes, a script that backs up, upgrades and checks the instance.
  [More](https://quizdock.github.io/plug-and-play/)
- **Your infrastructure.** The application, PostgreSQL, Redis and a media volume. No
  telemetry, no third-party scripts in the pages; with the offline preset and local
  accounts, the server makes no outgoing request. [More](https://quizdock.github.io/self-hosted/)
- **Real time, measured.** The server sets every start and deadline and stamps every
  answer on arrival; the benchmarks are published with their method and limits.
  [More](https://quizdock.github.io/real-time/)
- **From a classroom to an organisation.** Local mode first, then your OpenID Connect
  provider with the same image: roles, a web administration, lockable settings, an audit
  trail. [More](https://quizdock.github.io/enterprise/)
- **Video and audio.** Media in questions and slides, converted in the browser, started on
  the server's clock; remote participants get them on their own device.
  [More](https://quizdock.github.io/media/)
- **Quizzes that travel.** Install one from the store, or a whole selection of them, and
  publish yours. Import a Kahoot spreadsheet or a QTI package, export a quiz whole or its
  questions as QTI 3.
  [More](https://quizdock.github.io/docs/host/templates-and-community/)
- **Open source, MIT.** Docker images for amd64 and arm64, sixteen interface languages.

## Quick start

The recommended way, with Docker Compose, PostgreSQL and Redis:

```sh
curl -fsSLO https://raw.githubusercontent.com/quizdock/quizdock/main/quizdock
chmod +x quizdock
./quizdock init
./quizdock up
```

Or one container to try it, at `http://localhost:18080`:

```sh
docker run -p 18080:3000 -v quizdock:/data fchaussin/quizdock:standalone
```

Or without installing anything, the live demo or your own instance on Render in one
click: [try QuizDock](https://quizdock.github.io/docs/try/).

Other setups, OIDC and the full option with a bundled Keycloak or Authentik:
[choose a deployment](https://quizdock.github.io/docs/operator/choose-a-deployment/).

## Screenshots

<table>
  <tr>
    <td width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/quizdock/quizdock/main/docs/screenshots/editor.dark.png" /><img src="https://raw.githubusercontent.com/quizdock/quizdock/main/docs/screenshots/editor.png" alt="Quiz builder" /></picture><br /><sub><b>Quiz builder</b>: nine question types, slides, video and audio</sub></td>
    <td width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/quizdock/quizdock/main/docs/screenshots/console-lobby.dark.png" /><img src="https://raw.githubusercontent.com/quizdock/quizdock/main/docs/screenshots/console-lobby.png" alt="Host console, lobby" /></picture><br /><sub><b>Host console</b>: PIN, QR code, who is in, the lobby's audio</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="https://raw.githubusercontent.com/quizdock/quizdock/main/docs/screenshots/player-play.png" alt="A player's phone" /><br /><sub><b>Player</b>: colour and shape on every answer, then their own result</sub></td>
    <td width="50%"><img src="https://raw.githubusercontent.com/quizdock/quizdock/main/docs/screenshots/projection-reveal.png" alt="Big screen, reveal" /><br /><sub><b>Big screen</b>: distribution, explanation, leaderboard</sub></td>
  </tr>
  <tr>
    <td width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/quizdock/quizdock/main/docs/screenshots/admin-settings.dark.png" /><img src="https://raw.githubusercontent.com/quizdock/quizdock/main/docs/screenshots/admin-settings.png" alt="Administration, settings" /></picture><br /><sub><b>Administration</b>: every setting, where it comes from, changed from the page</sub></td>
    <td width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/quizdock/quizdock/main/docs/screenshots/media-library.dark.png" /><img src="https://raw.githubusercontent.com/quizdock/quizdock/main/docs/screenshots/media-library.png" alt="Media library" /></picture><br /><sub><b>Media library</b>: your media and the instance's, with their credits</sub></td>
  </tr>
  <tr>
    <td width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/quizdock/quizdock/main/docs/screenshots/templates.dark.png" /><img src="https://raw.githubusercontent.com/quizdock/quizdock/main/docs/screenshots/templates.png" alt="Store" /></picture><br /><sub><b>Store</b>: quizzes and selections to install, from the hosts here and, if you turn it on, from the community</sub></td>
    <td width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/quizdock/quizdock/main/docs/screenshots/publish-selection.dark.png" /><img src="https://raw.githubusercontent.com/quizdock/quizdock/main/docs/screenshots/publish-selection.png" alt="Publish" /></picture><br /><sub><b>Publish</b>: where people can find a selection, and what its quizzes still need</sub></td>
  </tr>
</table>

Every screen: [full gallery](https://github.com/quizdock/quizdock/blob/main/docs/screenshots/README.md).

## Performance

Lobbies of 30 players playing at once, answers acknowledged (ms):

| Lobbies | Players | p95 | p99 |
|--:|--:|--:|--:|
| 10 | 300 | 7 | 11 |
| 30 | 900 | 7 | 12 |
| 50 | 1500 | 9 | 14 |
| 60 | 1800 | 25 | 105 |

Measured on 2026-09-27, on release 0.10.0; answers have been graded by another engine since
0.24.0, and the figures were not taken again. The backend was pinned to one 2.1 GHz core,
with PostgreSQL and Redis on the same machine, players simulated over loopback, no media, one
run per step. Raw results and method: [`docs/dev/load-results`](https://github.com/quizdock/quizdock/tree/main/docs/dev/load-results);
what it means for a server: [sizing](https://quizdock.github.io/docs/operator/sizing/).

## Administration and operations

A web administration: what is played right now, the last twelve months, every setting with
its source and help, accounts and roles, every quiz and media of the instance, health
checks, an audit of every action, and a setup wizard for a new instance. On the server,
`./quizdock` runs `status`, `doctor`, `backup`, `restore`, `upgrade` and `rollback`; every
administrative operation is a `qd` command too. A newer release is announced in the
administration. [Administration](https://quizdock.github.io/docs/admin/overview/) ·
[operations](https://quizdock.github.io/docs/operator/cli/).

## Features

<details>
<summary>Everything QuizDock does</summary>

- **Live quiz, in real time** — players join by 6-digit PIN or QR code from any
  device, no account; a Socket.IO engine with authoritative server timing keeps everyone
  in step; each player gets a generated [Multiavatar](https://multiavatar.com) avatar.
- **Made for the big screen** — bright, high-contrast projection screens, with
  separate projection and control windows; manual or automatic pacing.
- **A real quiz builder** — the steps beside the open one, its preview and its fields side
  by side on a wide screen, a click on the preview to edit what it shows, a new step picked
  by type and layout from one dialog; nine question types (single/multi choice, true-false,
  text, numeric, reorder, matching, poll, and image choice — pictures as the answers), images with
  alternative text, Markdown everywhere, content
  slides between questions, backgrounds, answer explanations at the reveal. Each step's
  media are laid out on a timeline drawn to scale (or as a list), and the whole quiz's on
  another, its length estimated; a picture is framed, cropped, and can sharpen progressively
  as the answers open; a slide places its own picture as a question does. A new quiz
  starts from a draft: an intro slide and a first question to complete. Sixteen sample
  quizzes wait in the store, one per country, every question
  type but matching in them, with pictures and audio from Wikimedia Commons.
- **Video & audio** — videos and audio in questions and slides,
  loudness-matched, drawn as a waveform with a playhead; played on the projection and on
  the devices of **remote participants** (who hears what, and how loud, is set for the
  lobby), started on the same instant everywhere, fetched ahead from the lobby, and
  the lobby waits a moment for a device still loading. *Listen first* questions open the
  answers only once the media has played:
  [media](https://quizdock.github.io/docs/host/media/).
- **A media library** — drop any image, video or audio file your browser reads: it is
  converted **in the browser** to one format per kind (WebP, MP4 H.264/AAC, M4A) and
  stored once, whoever uploads it again. *My images / videos / audio* reuse what you
  uploaded; **global media** are what the instance provides to every host; each media
  carries its **credit** (author, licence, source), shown with the quiz and under the
  podium. Links to free libraries (Openverse, Wikimedia Commons, Freesound…).
- **Hints** — a question can carry a hint, a text, a picture, a sound or a video, revealed
  to the whole room at its place on the timeline; the answers given after it lose a share
  of the question's points, set per question, never the streak bonus. The host switches
  hints off or on during the game and hides or replays them on the projection. A choice
  question can carry a 50:50 too: at its time, it strikes wrong answers the author marked,
  never every wrong one, with its own share of the points.
- **Scoring that rewards speed** — time-weighted points, streak bonuses, the standings
  after each question, final podium; per-question rules (*closest answer wins*, partial
  credit, typo-tolerant text, double or fixed points).
- **Several quizzes in one lobby** — players join once and stay: after a quiz, everyone
  meets again in the lobby, where the host picks the next one, which starts on its
  own after 30 s or once everyone is ready, and the lobby keeps its own standings across the
  quizzes, shown live and kept in *History* with the results.
- **Self-hosted and private** — one Docker image (`amd64` / `arm64`), no SaaS, no
  telemetry, no ads; interface in sixteen languages —
  each host picks theirs, the big screen and the phones speak the
  quiz's language or the lobby's; rebrand name, logo and CSS without a rebuild.
- **An administration in the browser** — what is played right now and the last twelve
  months of use; every setting with its value, where it comes from and its help, changed
  from the page once the operator allows it; health checks, accounts and roles, every
  quiz of the instance (hand one over, export, archive), the media, and an audit of every
  action. A fresh instance opens on a setup wizard. Each operation is a `qd` command too:
  [administration](https://quizdock.github.io/docs/admin/overview/).
- **Quiz themes** — the look of a quiz on the big screen and the phones: background, the answers' colours and icons (or letters, or numbers), font, effects and motion; twelve shipped, two of them high-contrast, and those the hosts make. A theme says *Accessible* only when its contrasts and marks pass every check.
- **Rich text** — prompts, options and descriptions in Markdown with a visual editor (bold, italic, lists), the Markdown source a click away.
- **Content slides** — ready-made layouts of headings, text and columns between questions, the slide's picture or video placed among them, beside them or behind them; columns stack in reading order on a phone held upright; image or gradient backgrounds for slides and questions, with a faithful 16:9 preview. A slide can play a video behind its content (looped or once, with its audio or muted) and an audio, set like a question's; in automatic mode it waits for them to play. Its text, like a question's, can name the quiz and the lobby — `{title}`, `{pin}`, `{players}`, `{question}` and more, picked from the field's bar and filled wherever it shows.
- **Answer explanations** — shown at the reveal, with a per-question reveal delay in automatic mode.
- **Preview** — rehearse your quiz exactly as it will look on the big screen, answers shown.
- **Selections** — line quizzes up in a named, saved list and launch them into a lobby in one go: after each quiz, the lobby picks the next one not played yet, each with its pace, and you can still change it on the spot. Save a lobby you improvised as a selection, from its console or from the history; compare a selection's launches; share it with the other hosts, who present it or create their own from it. Give it a picture of its own, and publish it where a quiz is published: in the local store its quizzes go with it, in the community store it names them and copies none.
- **Share with the other hosts** — one switch in a quiz's settings: the other hosts of the instance find it in their quizzes, marked with a lock, read it step by step (as it will show, and how each question is scored), present it as it is — nothing of that game is kept, its ratings reach you without names — or create their own copy from it. Off by default: a quiz stays yours alone.
- **Credits** — author, licence and source on every media, carried with a quiz when it is exported or shared; listed on the preview page and in small print under the podium, as a CC-BY licence asks.
- **Instance media** _(administrators)_ — disk used by kind and by owner, the clean-up (unused media and stray files, listed for you to confirm, or automatic once you turn it on), every file as a list or a grid, the chosen one beside it with its size in pixels, owners and usages (an audio on its waveform); global media uploaded or added from any file; a file deleted even when used (moderation), once its usages are listed.
- **The store** — what the hosts here publish, quizzes and selections, installed in one click as copies of one's own: *Publish* asks where people can find a quiz, the other hosts, the home page or a store, one switch each. When its author publishes a new version, *Update* brings it, never over what a host changed.
- **The community store** _(opt-in)_ — with `QUIZ_STORE_URL` set, or turned on from the administration, the store lists what authors elsewhere publish beside the instance's own: filter by origin, category, difficulty, audience and language, preview, check the source and licence, install, thank an author with a like. Off by default: no outgoing request. [The store](https://quizdock.github.io/docs/host/templates-and-community/). Questions: [help with the store](https://github.com/orgs/quizdock/discussions/321).
- **Media housekeeping** — each file stored once (SHA-256), nothing deleted until an administrator confirms it or turns on the hourly clean-up, older formats kept playing.
- **Host in control** — Console / Projection / Participant views, the space bar pauses and resumes the game, look back over played questions without replaying anything, layout edits reach a running session at its next step.
- **The audio in the host's hands** — from the console, play / pause the question's audio or video on every device at once, click or drag its waveform to a point, or take it back to the top; a waveform can be hidden from the screens and still show on the console; every start and stop fades, no clicks. The background track steps out under a question's own audio and comes back, unless the host lets it play lower; every mixer has a mute per channel. The game's own effects, synthesised in the browser: a ding as a question appears, a tick per answer, a tick-tock on the last five seconds, a gong when the question ends, one for a hint and one for a 50:50 — all off in a new lobby, each switched on, previewed on the console, or replaced by an audio of the library.
- **Your quizzes at a glance** — My quizzes and the store as a list or a grid (each quiz showing its first slide), filtered by status, owner, language and tags, each quiz with its size, language, date, licence and tags; archived quizzes kept out of the way.
- **Remote participants** — a participant following from home says so when joining (the host sets which choice is ticked ahead) and gets the whole question on their device, audio and video included; the console shows who is remote and whose media are loaded.
- **The projection on your own device** — a participant shares the big screen to a tablet or a computer (a link or a QR code, never their seat): it follows the projection, muted on site, with audio for someone following from home. On the same phone, one tap switches between the answers and the big screen.
- **Ready!** — participants say they are ready in the lobby; the host sees one count, including whose media are still loading, and still starts when they choose. The lobby's next quiz starts on its own once everyone is ready, or after 30 s unless the host stops the countdown.
- **Background music** — a track from your library while players answer or the whole game, period by period if you like; set for the lobby, kept from one quiz to the next. An audio button on every screen that plays something, a mixer for the lobby on the console, and one per device; *Without audio* for whoever prefers silence.
- **Players without an account** — where everyone signs in, a host can still open a game to the PIN and a nickname alone, for visitors or trainees who have no account; chosen at each launch, or once and for all in *My account*.
- **Open lobbies on the home page** — on a private instance (`LOBBY_LISTING=listed`), the lobbies open to newcomers are listed under the PIN field, joined in one click; a host takes theirs off the list at any time.
- **Default lobby settings** — a host keeps the settings their next lobbies open with: on site or remote, display names, language, transitions; from a lobby, or in *My account*.
- **Play alone** — a host plays any of their quizzes alone from the dashboard, at the auto pace, with nothing kept; a selection too, one quiz after the other; the quizzes and selections a host offers are listed on the home page for visitors to play alone too (`SOLO_LISTING=unlisted` turns it off), with the sample quizzes on a new installation (`SOLO_SAMPLES`).
- **Keep the lobby to itself** — close the game to newcomers once everyone is in (or during play), remove a player, and guessing PINs is slowed down.
- **Invitation address** — the QR code and join link point where participants can actually reach the instance (public URL, LAN IP, or any address), chosen from the console.
- **Player feedback** — players rate the quiz (stars + optional comment) at the end; hosts see the distribution and browse the reviews. Can be switched off per quiz.
- **Answer capture** — optionally record every player's individual answers for audit, certification or individual follow-up.
- **History & exploration** — browse archived sessions: per-question success rates, average times, per-player answer sheets.
- **CSV export** — overall results and per-player answer sheets.
- **Licence, tags and language of a quiz** — set in the quiz settings and carried with it, so whoever receives a copy knows what they may do with it and what it is about.
- **Quiz import / export** — a quiz travels as a [portable bundle](https://github.com/quizdock/quizdock/blob/main/docs/quiz-bundle.md) (`quiz.json` + `media/`, zipped): back it up, move it between instances, share it — from the app or the operator CLI. Coming from Kahoot? Its spreadsheet template imports as a draft, the rows to finish flagged. From a tool that exports QTI (2.1, 2.2 or 3)? Its package imports too, with a report of what changed and what was left out; a quiz's questions go out as QTI 3 the same way. From another tool, a [chatbot prompt](https://quizdock.github.io/docs/host/import-a-quiz/) turns a PDF, screenshots or a spreadsheet into a quiz to import, and a local [MCP connector](https://quizdock.github.io/docs/operator/cli/) _(experimental)_ lets a chatbot client check the quiz and import it itself.
- **Multilingual** — sixteen languages; the instance's by default, everyone's own when they pick it (kept in their account, or on their device without one), the quiz's or the lobby's on the big screen, and on a player's phone unless they picked theirs; a [glossary](https://hosted.weblate.org/projects/quizdock/glossary/) and a [translation guide](https://github.com/quizdock/quizdock/blob/main/apps/frontend/src/i18n/GLOSSARY.md) keep the wording consistent across all of them.
- **White-label** — name, logo and CSS via env + a mounted folder, no rebuild; the interface's colours, font, corners and light or dark mode from the administration.
- **On the home screen** — an icon and a manifest: it can be added to a phone's or a tablet's home screen, and the screen stays on during a game.
- **Feedback** — *Feedback*, at the foot of the home page, opens the links to report a bug, suggest a feature, fix a translation or ask a question, pre-filled with the version and the browser, and an invitation to star QuizDock on GitHub; pointed at your own repository or hidden with `APP_FEEDBACK_URL`.
- **Hardened runtime** — distroless image, non-root, read-only root FS, all Linux capabilities dropped, `no-new-privileges`; a Content-Security-Policy on every page (no inline script, no `eval`).

</details>

## Documentation

- [Hosting quizzes](https://quizdock.github.io/docs/host/getting-started/): create, present, read the results.
- [Administering an instance](https://quizdock.github.io/docs/admin/overview/): accounts, settings, quizzes, media, health, audit.
- [Operating it](https://quizdock.github.io/docs/operator/choose-a-deployment/): install, configure, back up, upgrade.
- [Changelog](CHANGELOG.md).

## Tech stack

**Backend** NestJS + Socket.IO · Prisma 7 / PostgreSQL · Redis (live state) ·
answers graded by a [QTI 3 engine](https://github.com/quizdock/quizdock/blob/main/docs/qti.md) ·
**Frontend** React + Vite + shadcn/ui + TanStack · i18next ·
**Packaging** single distroless image · Docker Compose. Front/back are kept in sync via an
auto-generated OpenAPI client (Orval) and a shared TypeScript WebSocket contract.

## Translations

QuizDock speaks English, French, Spanish, Chinese (simplified and traditional), Turkish,
German, Hindi, Italian, Japanese, Polish, Russian, Portuguese (European and Brazilian), Czech
and Swedish;
the six from German to Russian are machine-assisted and wait for a native reviewer, and
so does European Portuguese.
Missing your language, or spotted an awkward word? Translate it on
[Weblate](https://hosted.weblate.org/engage/quizdock/), right in the browser, no setup needed;
new languages are welcome. Changes come back as pull requests to `dev`. To see your work in
the app, the [translation staging](https://quizdock-l10n-standalone.onrender.com) runs `dev`
with the translations not merged yet, at most an hour after they were typed; asleep when
unused, it takes about a minute to wake up. Questions about a
term? Ask in the [translation discussion](https://github.com/orgs/quizdock/discussions/243).

<a href="https://hosted.weblate.org/engage/quizdock/"><img alt="Translation status" src="https://hosted.weblate.org/widget/quizdock/horizontal-auto.svg" /></a>

## Development

Dev runs backend (NestJS, hot-reload) and frontend (Vite) as separate services. To send a
change, see [CONTRIBUTING.md](CONTRIBUTING.md): pull requests go to `dev`.

```bash
pnpm install
docker compose up -d
# Front: http://localhost:15173   ·   API: http://localhost:13000   ·   API docs: http://localhost:13000/api/docs
```

With `AUTH_MODE=oidc`, the dev stack's Keycloak has two accounts: `host` / `animateur`
(roles host and admin) and `player` / `participant`. Its own console is
http://localhost:18080 (`admin` / `admin`), to manage Keycloak, not QuizDock.

A hundred ready quizzes to stress the lists (`[stress]` titles, given to the host-seat holder;
`--count N`, `--owner <subject>`, `--clean` to remove them):
`pnpm --filter @quiz-dock/backend db:seed-stress`.

Design references live in [`specifications/`](https://github.com/quizdock/quizdock/blob/main/specifications/README.md);
ongoing notes and decisions in [`docs/`](https://github.com/quizdock/quizdock/blob/main/docs/README.md)
(see the [ADRs](https://github.com/quizdock/quizdock/tree/main/docs/adr)).

## Security

<a href="https://github.com/quizdock/quizdock/actions/workflows/security.yml"><img alt="Security" src="https://img.shields.io/github/actions/workflow/status/quizdock/quizdock/security.yml?branch=main&logo=github&label=security" /></a>
<a href="https://github.com/quizdock/quizdock/tree/main/docs/security"><img alt="Scanned by Trivy" src="https://img.shields.io/badge/scanned%20by-Trivy-1904DA?logo=aqua&logoColor=white" /></a>

Dependencies and images are scanned on every push, every PR and weekly
([`Security` workflow](https://github.com/quizdock/quizdock/actions/workflows/security.yml)):
`pnpm audit` gates app CVEs, Trivy scans the filesystem and the published image (results in
the **Security** tab). Point-in-time audits live in
[`docs/security/`](https://github.com/quizdock/quizdock/tree/main/docs/security); report a
vulnerability via [`SECURITY.md`](https://github.com/quizdock/quizdock/blob/main/SECURITY.md).

## License

[MIT](https://github.com/quizdock/quizdock/blob/main/LICENSE) — free to use, modify and
redistribute, including for internal self-hosting, provided the copyright notice is kept.
