# QuizDock — Community store (the store brief)

> The plan for the community catalogue of quiz templates ([#21](https://github.com/quizdock/quizdock/issues/21)):
> the model, the decisions taken, what is delivered, and the road that led to its opening.
> How the store works inside (formats, CI, publication tool) is specified in
> [quizdock-store's SPECIFICATION.md](https://github.com/quizdock/quizdock-store/blob/main/SPECIFICATION.md); this document
> keeps the QuizDock side.

Status: **open** since 0.22.0. QuizDock reads it when `QUIZ_STORE_URL` is set (off by default); how to use it and publish
to it is in the [documentation](https://quizdock.github.io/docs/host/templates-and-community/).

---

## 1. The model

- **QuizDock is the reference.** The bundle format, its JSON Schema and its versions are defined here and only here.
- **The store is an optional satellite.** It depends on QuizDock, never the other way around. An instance without it,
  offline included (#31), loses nothing: the internal template catalogue (#39) stays the main way to share.
- **Authors host their own quizzes**, as in Obsidian community plugins or Homebrew taps. Each author has one
  repository created from the template [`quizdock/quizdock-store-collection`](https://github.com/quizdock/quizdock-store-collection)
  under any name: an author's collection. An author may have several. It holds as many quizzes as they like, **one folder per quiz** (the
  file *Publish* gives for the community store, unzipped). The release of that repository builds the zips and an `index.json`.
- **The store is a registry of sources**: [`quizdock/quizdock-store`](https://github.com/quizdock/quizdock-store) lists
  index URLs. A maintainer reviews each source once, from a registration form; reports and removal are the
  safeguard afterwards.
- **Identity**: its address, `<forge host>/<vendor>/<repository>/<slug>`
  (`github.com/alice/quizdock-store-collection/world-capitals`), put together from what `index.json` says of its source
  and the bundle `slug`. Two collections of one account may use the same slug.
- **The repository is read from the registry**, in the address of the index on its forge: a takedown holds whatever an
  author writes in theirs. An index served as plain files has its own word alone, and a takedown then counts for every
  quiz of the account with that slug.
- **The former address, without the repository** (`github.com/alice/world-capitals`), is still read wherever one was kept:
  an installed copy, a selection, a like, a takedown, an index's `id`. It is taken for the quiz of the first source that
  had it, those of `github.com/quizdock` for the samples' collection. QuizDock never writes it. **Temporary**: all of it is
  behind `store/community/former-address.ts`.
- **Clonable**: an organisation can run a closed store on another forge or a plain web server. Nothing refers to
  `quizdock` or to GitHub URL patterns.
- **Copy, never reference** (RG-17): an imported quiz is independent, ready to present unless a step is unfinished, and carries nothing of its origin.
  Its owner's store alone knows what it was installed from (§3).

**Repositories.** The roles, the flows and the naming are set out at the head of
[quizdock-store's SPECIFICATION.md](https://github.com/quizdock/quizdock-store/blob/main/SPECIFICATION.md).

| Repository | Role |
|---|---|
| `quizdock` | Reads the registries in `QUIZ_STORE_URL`, shows the *Community* page, imports an independent copy |
| `quizdock-store` | The store: `registry.json`, the registration form, the authors' guide, its specification, the publication action |
| `quizdock-store-collection` | The template, and the name of every author's repository (`alice/quizdock-store-collection`) |
| `quizdock-store-samples` | The sample quizzes, published as any author's; generated from `apps/backend/samples` at each release |
| `quizdock.github.io` | The `/store` page and `store.json`, built from the registry |

---

## 2. What is delivered

| Piece | Where | Status |
|---|---|---|
| Licence (CC0 / CC BY / CC BY-SA) and tags in the quiz settings | #80 | Released |
| Category, audience and difficulty from closed lists; the *Publish* window (SPECIFICATIONS-SHARED-PLAY §6) | local branch | Not released |
| Import bounded on the bytes actually unpacked; slug reset on import | #81 | Released |
| Bundle JSON Schema, one file per manifest version (`schema/quiz-bundle.v3.json`) | #84 | Released |
| Quiz language: instance language by default, editable | #86 (closes #83) | Released |
| The community store's file and its checks (`PUBLICATION_MAX_MB`) | #87 | Released |
| A manager reads another host's quiz; failed saves say so | #90 (closes #82), tests #91 | Released |
| Store spec, guide, self-hosting guide, empty registry | quizdock-store | Published |
| Publication CLI and action (folders → reproducible zips + index, rolling release) | quizdock-store #1–#3 | Published |
| Registration form (label `registration`) and review procedure | quizdock-store #4 | Published |
| Themes: `themes/` folders, `.quizdock-theme.zip`, `kind` and `themes` in `index.json`; repositories renamed `quizdock-store` and `quizdock-extensions` | quizdock-store, quizdock-extensions | Published |
| Author template (folders, workflow at `@main`) | quizdock-extensions #1–#2 | Published, marked as template |
| The community page: `QUIZ_STORE_URL` (off by default), `QUIZ_STORE_HOSTS`, guarded downloads, sha256, preview, copy, report link | 64e71c45, 85e0edc3 | Released in v0.13.0 |
| Author template renamed `quizdock-store-collection` (2026-12-14) | quizdock-store 6488e77 | Published |
| End-to-end test with real exports | `fchaussin/quizdock-extensions-test` (private, kept) | Passed |

The end-to-end test checked: the first run starts by itself, `contents: write` is enough for the release, a real
export publishes, the rebuilt zip weighs exactly what QuizDock exported, an unchanged quiz is not uploaded again, an
invalid quiz is annotated without blocking the others, and the zip from the release imports back into QuizDock.

---

## 3. Decisions taken

- **Imitate a proven model, never invent one.** Every choice cites its precedent (Obsidian, Helm / Artifact Hub,
  Homebrew taps, Go / Terraform naming, GitHub Actions versioning).
- **The contributor does not know git.** Web-only path, a guide on one screen; if a step needs explaining, the
  step is wrong.
- **Quizzes are stored as folders, zips are built by the release.** Git diffs `quiz.json` as text and stores an
  unchanged media file once. A zip dropped into `quizzes/` is refused with "unzip it and upload the folder".
- **The slug is the quiz's identity in its repository**, derived from the title at the first file, never one another
  quiz of the same host has, and kept from then on. The quiz remembers when its last file was made and what it held, to
  say it changed since; what the repository holds is not known. Two folders with one slug: the tool publishes neither and explains both cases.
- **Licences**: the quiz settings offer only CC0, CC BY and CC BY-SA, the three the store accepts.
- **Credits are the contributor's responsibility**: a media without a credit is a warning, never a refusal; the
  guide points to reliable open sources.
- **Size**: 20 MB per quiz by default (`PUBLICATION_MAX_MB` in QuizDock, `max-mb` in the action), a store rule
  rather than a format rule.
- **Inbound flow under a whitelist**: `QUIZ_STORE_URL` lists the allowed registries; unset or empty, the flow is
  closed, which is the default (85e0edc3). Instances read the registry, never an aggregate: it stays fresh and a closed
  store has one too.
- **A store of one's own**: any registry works, the official one is only the default example. A store on the
  operator's own network (a forge next to the instance) is read once its hosts are named in
  `QUIZ_STORE_PRIVATE_HOSTS`: those hosts alone may answer from a private address, over plain HTTP, on any port.
  The variable is read from `.env` only, never set from the administration, and no public host may redirect to
  such a host. Every other host keeps the public rules.
- **A quiz's picture**: an author may put a `preview.webp` (or `preview.png`) next to `quiz.json`; the store's action publishes it
  beside the zip and the index names it (`preview`). The community page shows it on the card, cropped, read
  through the instance so that a browser never contacts the store, and shows the app's own icon without one.
  The published samples carry theirs, made from their opening picture by `tools/publish-samples`.
- **No catalogue on the website**: the store is browsed in the app. The site's `/store` page explains it and
  publishes `store.json`; a quiz also installs by hand, from its zip, through the ordinary import.
- **The sample quizzes have one home**, `apps/backend/samples`, so an offline instance has them. Their folders
  in the store's repository are generated from it at each release, never edited by hand.
- **The quizzes in several languages live in that repository** (`quizdock-store-samples`, `sources/`), not in the
  application: one folder per quiz, its media once, one file of texts per language, and one quiz per language built from
  them. The store is where they are found.
- **The list opens on the host's language** when some quiz speaks it, else on every language. The filter names each
  language present in its own words, any BCP 47 tag, with its number of quizzes; *Show all* brings the others back.
- **A category, an audience and a difficulty, from closed lists** (`quiz-terms.ts`): codes, shown in each reader's
  language, asked of every quiz a store takes. The category is the quiz's `domain`; `other`, shown *Other…*, is always last,
  and stands for a value this version does not know, which is kept as it is. The audience and the difficulty have no
  catch-all. They came without a new version of the bundle nor of `index.json`: optional fields a reader may ignore.
- **Tags no longer sort the store**: they are optional, three at most when given (five are still read), shown as small
  plain text on a card and read by the search, as is the category's name in the reader's language. The list is filtered by
  language, category, difficulty and audience, each once a quiz has a value; a choice says how many quizzes the other
  filters leave it, a filter in use is outlined, *Show all* clears them; on a phone they are behind *Filters*.
- **The origin is a filter as the others**: *Built-in* (shipped with the application), *Local* (published by a host here),
  *Community* (any source of the store, the project's own included), each offered once some quiz
  has it. The card's label says the same, but for a community quiz, which names its forge and account
  (`github.com/quizdock`). *Official* is kept for what plugins will bring.
- **One identity per quiz**: its address in the community store, `<forge host>/<vendor>/<repository>/<slug>`. A quiz shipped with the
  application is the one the project publishes under `github.com/quizdock/quizdock-store-samples/<its folder>`: the store shows it **once**, as
  published, what that one does not say filled in from the shipped copy — or as shipped, when its number (`revision`,
  which the publish action writes in the index) says the application is ahead of the store. The shipped one stands in
  while the community store is off or does not answer, the same quiz still: installed from one, it is known from the
  other. Only the project's own collection stands for a shipped quiz, whatever another store calls its own. A quiz two
  stores offer shows once, the first store's. A quiz of the hosts here has no identity beyond the server (`local:<id>`).
- **Which version is newer** is said only when it can be: a file against a file (its SHA-256), a number against a number
  (`revision`, which an index may give). Installed as shipped and shown as published without its number: no *Update*
  rather than a guess.
- **One verb, *Install***, wherever a quiz comes from, on its card and on its page; the host stays in the store. Once
  installed, the button is *Open*, whatever the copy became; archived or deleted, it is *Install* again. Its page still
  offers *Another copy*. One's own quiz published here is *Open* from the start. What a copy was installed from, and
  at which version, are three columns of the quiz (`store_source`, `store_version`, `store_revision`), asked for by `GET /store/installed`
  alone: no other answer of the API, no export nor any other host has them.
- **A community quiz says where it is read**: its folder in its author's collection on GitHub, deduced from its short name
  (`quizzes/<slug>.quizdock`), or the one its index says (`page`) when it was sorted or renamed; on another forge, the
  collection. *Download* gives its file as published. A selection has the same link, and no file.
- **A new version changes nothing without a click**: when the store holds another version than the one installed, the
  button is *Update*. The new one takes the place of a copy **left as it was** (its import fingerprint says so): the
  same quiz, with its selections, its sharing and its past sessions, which each hold their own snapshot. A copy its
  owner **changed** is never touched, even when they change it while the new one downloads: they are told, and the new
  version is installed beside it. Never an older one, when both say their number (`revision`): a store that does not answer, a former file put back leave the copy as it is. Another
  store cannot stand for a quiz shipped with the application, whatever it calls its own. No merge, no update by itself, no notice outside the store. A copy put back to draft stays one.
- **A manager sees every quiz but changes none** (RG-14); whether other hosts may have a quiz stays the owner's call,
  by sharing it as a template (RG-17). No copy from the manager's read-only view.
- **Versions of the action**: none until the store is stable; authors use `@main`. Then `0.x`, as every repository
  of the project; tags are set with the maintainer's agreement only.
- **Kept out of the README and Docker Hub**: no warning banners; upgrade notes live in the changelog, the release
  notes and the upgrade guide.

---

## 4. The road to opening

Lot 0b comes before anything on GitHub. Lots 1, 2 and 3 are independent; lot 4 needs 0b, 2 and 3; lot 5 needs 1;
lot 6b needs 4; lot 7 needs 4, 5, 6 and 6b. Themes come after the opening (lot 8).

### 4.0 This plan

- [x] The plan agreed (2026-12-14), the delivered pieces listed in §2.

### 4.0b The template's name

- [x] `quizdock-extensions` renamed `quizdock-store-collection`; the store's documents, form, action and tests follow.
- [ ] No mention of the old name left in QuizDock, the site and the translations (the locales' editor
  `publicationExport.description`, through Weblate).

### 4.1 QuizDock reads every bundle version from a store

- [x] The index takes any `bundleVersion` up to the one QuizDock exports, read from the contracts, not a fixed 6.
- [x] Preview and copy go through the ordinary import (`parseBundle`, steps), so the store never lags the format:
  questions counted on the steps, media collected as the version says.
- [x] Tests: v9, v10 and v11 bundles built from the samples with the real archiver; a test fails if the index's
  bound falls below the exported version.

### 4.2 The action reads the published schemas

- [x] `publish-action/schema/` holds QuizDock's `schema/` files at the latest release tag, `SOURCE.md` naming it;
  the supported version is the newest file's.
- [x] CI checks the copies are identical to the tag's.
- [x] A real v11 manifest (a sample) in the action's tests; `dist/` rebuilt.
- [x] The branch `feat/published-schemas` merged into the store's `main`; the samples' workflow back on `@main`.

### 4.3 The samples publishable as they are

- [x] Each sample carries a slug and tags, its revision bumped.
- [x] A test: every sample passes the checks of the community store (licence, language, category, audience, difficulty, slug, size).
- [x] A versioned script, `tools/publish-samples/run.sh`, writes `quizzes/<slug>.quizdock/` from
  `apps/backend/samples`; the action's CLI, run on it, publishes 12 and refuses none.

### 4.4 End to end, nothing opened

- [x] `quizdock/quizdock-store-samples` created from the template, its workflow on the lot 4.2 branch of the action.
- [x] Its release `quizzes` holds 12 zips and `index.json`.
- [x] A trial registry on a branch of quizdock-store (`trial/registry`); `main`'s stays empty.
- [x] On the dev stack, with `QUIZ_STORE_URL` on the trial registry: the 12 listed and filtered, slides previewed
  with their layouts, a copy identical to the sample (same API output) and played, the report link right.
  Found there: an index entry without a date (`updatedAt: null`, as the action writes for a hand-written bundle)
  had its whole source refused; fixed in QuizDock, which goes with 4.5.
- [x] Afterwards: `QUIZ_STORE_URL` removed from the dev stack, the trial branch deleted.

### 4.5 A QuizDock release with 4.1

- [x] Without it, released instances cannot read v10 and v11 quizzes. Shipped in 0.21.0. Version, tag and notes: the maintainer's call.

### 4.6 Checks with a brand-new GitHub account

Only a real new account can tell (the maintainer runs them):

- [x] Dragging a folder, with its `media/` sub-folder, onto *Upload files* keeps its structure, in the common
  browsers (2026-12-15). **The key step of the guide.**
- [x] Two-factor authentication is not asked of a new account publishing its first collection (2026-12-15).
- [ ] After sign-up, GitHub brings the user back to the page they came from.
- [x] *Use this template* leaves the name empty, as the guide assumes (2026-12-15).

Each answer updates the guide (`CONTRIBUTING.md`), the template's README and the ticked list in quizdock-store's
specification.

### 4.6b The store on the site

- [x] `quizdock.github.io/store`, built from `registry.json` and the indexes: each quiz's language, tags, licence,
  author and source; a *Publish* part relaying the guide.
- [x] The same build writes `quizdock.github.io/store.json`, the merged catalogue; instances do not read it.
- [x] Rebuilt daily (the site's own schedule), and by hand after a source is admitted: rebuilding on each change of
  `registry.json` would need a token across repositories. No call to a registry from a visitor's browser.
- [x] A source that cannot be reached does not fail the build.

### 4.7 Opening

- [x] `quizdock-store-samples` added to `registry.json`.
- [x] "Submissions are not open yet" and "(in preparation)" removed from the store's repositories.
- [x] quizdock-store's specification says `QUIZ_STORE_URL` is off by default, and the value that turns it on.
- [x] The `/store` page online; the store mentioned on the website and in the README.
- [ ] The rewritten text of #21 posted by the maintainer.

### 4.8 After opening

- [ ] Themes in QuizDock's community page.
- [ ] Robustness at scale: a repository with many quizzes, quizzes near 20 MB, GitHub API limits on assets. If many
  sources slow the page, QuizDock may read `store.json`, re-reading the source's index for the sha256 at copy time.
  Tried locally (2026-12-14): 501 quizzes built in 15 s, an index of 330 kB; a quiz just under 20 MB published,
  just over refused with what to do. Two defects fixed: the action published past the 500 quizzes QuizDock reads
  from one source, which made the whole collection vanish (the store's branch `fix/collection-limit`); a source
  without a homepage or an issues page was refused whole (QuizDock). Not tried: GitHub's API limits when
  hundreds of assets are uploaded in one run, and its 1,000 assets per release.
- [ ] Practise the review procedure on the first registrations and adjust the form.
- [ ] Watch the load of moderation: one maintainer for now.
- [x] Moderation an author cannot bypass (2026-12-16): the report link opens the registry's `reports` tracker,
  never the source's; instances leave out the quizzes in the registry's `takedowns` file (by address, or one version by
  sha256); `banned.json` stays on the store's side, where its CI refuses a registry listing a banned account. See
  the store's specification, *Moderation*. In QuizDock since 0.23.0; the site's `store.json` should leave out the takedowns too.

---

## 5. Out of scope for now

- Authenticated registries or sources (a token per source).
- Signed indexes.
- Editorial curation, ratings (likes rank nothing: SPECIFICATIONS-STORE-LIKES).
- A *Publish* button in QuizDock that pushes to the author's repository.
- What changed in a new version: no author says it anywhere yet.
