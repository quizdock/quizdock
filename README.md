<p align="center">
  <picture><img src="https://quizdock.github.io/logo.svg" width="220" alt="QuizDock" /></picture>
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
  <a href="https://quizdock-standalone.onrender.com"><img src="https://raw.githubusercontent.com/quizdock/quizdock/main/docs/screenshots/demo.gif" width="800" alt="The host's console, the big screen and a player's phone: players join by PIN, Léa answers first and right, the reveal, the standings, her podium" /></a>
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
    <td width="50%"><a href="https://quizdock.github.io/docs/host/create-a-quiz/"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/quizdock/quizdock/main/docs/screenshots/editor.dark.png" /><img src="https://raw.githubusercontent.com/quizdock/quizdock/main/docs/screenshots/editor.png" alt="Quiz builder" /></picture></a><br /><sub><b>Quiz builder</b>: nine question types, slides, video and audio</sub></td>
    <td width="50%"><a href="https://quizdock.github.io/docs/host/start-a-room/"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/quizdock/quizdock/main/docs/screenshots/console-lobby.dark.png" /><img src="https://raw.githubusercontent.com/quizdock/quizdock/main/docs/screenshots/console-lobby.png" alt="Host console, lobby" /></picture></a><br /><sub><b>Host console</b>: PIN, QR code, who is in, who is ready</sub></td>
  </tr>
  <tr>
    <td width="50%"><a href="https://quizdock.github.io/docs/host/invite-players/"><img src="https://raw.githubusercontent.com/quizdock/quizdock/main/docs/screenshots/player-play.png" alt="A player's phone" /></a><br /><sub><b>Player</b>: colour and shape on every answer, then their own result</sub></td>
    <td width="50%"><a href="https://quizdock.github.io/docs/host/sound-and-projection/"><img src="https://raw.githubusercontent.com/quizdock/quizdock/main/docs/screenshots/projection-reveal.png" alt="Big screen, reveal" /></a><br /><sub><b>Big screen</b>: the right answer, who chose what, the explanation</sub></td>
  </tr>
  <tr>
    <td width="50%"><a href="https://quizdock.github.io/docs/admin/settings/"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/quizdock/quizdock/main/docs/screenshots/admin-settings.dark.png" /><img src="https://raw.githubusercontent.com/quizdock/quizdock/main/docs/screenshots/admin-settings.png" alt="Administration, settings" /></picture></a><br /><sub><b>Administration</b>: every setting, where it comes from, changed from the page</sub></td>
    <td width="50%"><a href="https://quizdock.github.io/docs/host/media/"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/quizdock/quizdock/main/docs/screenshots/media-library.dark.png" /><img src="https://raw.githubusercontent.com/quizdock/quizdock/main/docs/screenshots/media-library.png" alt="Media library" /></picture></a><br /><sub><b>Media library</b>: your media and the instance's, with their credits</sub></td>
  </tr>
  <tr>
    <td width="50%"><a href="https://quizdock.github.io/docs/host/templates-and-community/"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/quizdock/quizdock/main/docs/screenshots/templates.dark.png" /><img src="https://raw.githubusercontent.com/quizdock/quizdock/main/docs/screenshots/templates.png" alt="Store" /></picture></a><br /><sub><b>Store</b>: quizzes and selections to install, from the hosts here and, if you turn it on, from the community</sub></td>
    <td width="50%"><a href="https://quizdock.github.io/docs/host/selections/"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/quizdock/quizdock/main/docs/screenshots/publish-selection.dark.png" /><img src="https://raw.githubusercontent.com/quizdock/quizdock/main/docs/screenshots/publish-selection.png" alt="Publish" /></picture></a><br /><sub><b>Publish</b>: where people can find a selection, and what its quizzes still need</sub></td>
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

- **Live, in step.** Players join by PIN or QR code, without an account; the server times
  every question, and the points reward speed.
- **Nine question types.** Single and multiple choice, true or false, text, number, ordering,
  matching, image choice and poll, with slides between them.
- **A visual editor.** The preview, the timeline and the fields side by side; themes,
  layouts, [hints](https://quizdock.github.io/docs/host/hints/) and explanations.
- **Video and audio.** Converted in the browser, started together on every screen, with the
  mixer in the host's hands.
- **On site or remote.** A remote participant gets the whole question on their own device.
- **Several quizzes in one lobby.** Players stay from one quiz to the next;
  [selections](https://quizdock.github.io/docs/host/selections/) line them up in advance.
- **Play alone.** The quizzes a host offers, at one's own pace, from the home page.
- **A store.** Install quizzes and selections, publish yours; the community store is opt-in.
- **Import and export.** Kahoot spreadsheets, QTI 2.1 to 3, results as CSV, and a
  [portable quiz file](https://github.com/quizdock/quizdock/blob/main/docs/quiz-bundle.md).
- **Results that stay.** History, success rates, answer sheets and players' ratings.
- **Your brand, your language.** Name, logo, colours and CSS without a rebuild; sixteen
  interface languages.

Everything else is in the [documentation](https://quizdock.github.io/docs/).

## Documentation

- [Hosting quizzes](https://quizdock.github.io/docs/host/getting-started/): create, present, read the results.
- [Administering an instance](https://quizdock.github.io/docs/admin/overview/): accounts, settings, quizzes, media, health, audit.
- [Operating it](https://quizdock.github.io/docs/operator/choose-a-deployment/): install, configure, back up, upgrade.
- [Changelog](CHANGELOG.md).

## Tech stack

**Backend** NestJS + Socket.IO · Prisma 7 / PostgreSQL · Redis (live state) ·
**Frontend** React + Vite + shadcn/ui + TanStack · i18next ·
**Packaging** single distroless image · Docker Compose ·
**Contracts** OpenAPI client generated by Orval, WebSocket events typed in one shared package ·
**Grading** [QTI 3 engine](https://github.com/quizdock/quizdock/blob/main/docs/qti.md)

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
