# QuizDock — MCP connector (writing and editing a quiz from a chatbot)

> The **MCP connector** lets a chatbot client work on a host's quizzes: today it checks a text-only `quiz.json`
> and imports it as a new draft (#116, experimental). This brief takes it further on one need only, **creating
> quizzes**: reading and editing what exists, describing the whole format so a chatbot can also build a bundle
> with its media, and later attaching media found in an open library
> ([SPECIFICATIONS-MEDIA-LIBRARY.md §6 bis](./SPECIFICATIONS-MEDIA-LIBRARY.md)).

Status: **draft** (2026-12-16). Nothing below is built beyond §2. The open points of §8 come before any code.

---

## 1. Why

- **A chatbot is good at the tedious part of a quiz**: turning a document into questions, writing wrong answers,
  rephrasing, translating, adding an explanation to each answer.
- **One shot is not enough.** The connector creates a draft and stops there: the assistant cannot read a quiz
  back, fix the third question or add five more. Every correction means a new import and a new quiz.
- **No AI in the server.** The model is the one the host already uses, in their own client. QuizDock gives it
  tools and a format, holds no key and calls no provider.

Not the aim, and left out of this brief: presenting a live session from a chatbot, and adding questions to a
session while it runs (§7).

---

## 2. What exists

- `qd mcp [--user=<sub|email>]` (`./quizdock mcp`) serves MCP on **stdin/stdout**, on the machine that runs the
  instance. Without `--user` it only checks; with a host account it also imports, into that account.
- Three tools: `quiz_format` (the format guide), `validate_quiz` (what an import would say, nothing written),
  `import_quiz` (a new draft, never an overwrite).
- **Text only.** The guide (`schema/quiz-format-guide.md`, generated from the importer's schemas) describes what a
  converted quiz carries and leaves out media, hints, 50:50, multiple selection, image choice, backgrounds and
  layouts. A file naming a media is refused.
- Limits: 60 calls and 10 imports a minute, one import at a time, 1 MB of JSON, the host role checked again
  before each write.

---

## 3. Frame

- **Stdio stays the transport.** The operator starts the connector for one account; the client runs on the same
  machine or reaches it through the operator's own shell. A network endpoint, with the question of who the
  caller is under each `AUTH_MODE`, is a separate subject (§7).
- **The connector is a caller of the existing services**, as the REST controllers are: the same ownership checks,
  the same per-type rules, the same errors. It adds no rule of its own and no second way to write a step.
- **The configured account's own quizzes only.** Nothing shared by another host, nothing of the instance.
- **No remote fetch.** The connector never downloads from an address a model gives it.

---

## 4. Lot 1 — reading and editing

New tools, each available only with `--user`:

| Tool | Does | Writes |
|------|------|--------|
| `list_quizzes` | The account's quizzes: id, title, status, language, number of steps, last change | no |
| `get_quiz` | One quiz in the format of the guide, each step with its id | no |
| `update_quiz` | Title, description, language | yes |
| `add_steps` | One or several steps, at the end or after a given step | yes |
| `update_step` | Replaces the text content of one step | yes |
| `move_step` | Puts a step after another | yes |
| `remove_step` | Deletes one step | yes, destructive |

Rules:

- **Steps are named by id**, never by position: positions shift at each insertion.
- **What the guide does not describe is kept.** `get_quiz` says which steps carry media, a hint or a layout the
  text form cannot show, without describing them; `update_step` changes the described fields and leaves the rest
  of the step as it was. A chatbot cannot drop a picture by rewriting a prompt.
- **A step that cannot be edited as text is read-only** for the connector (an image choice, whose answers are
  pictures) and says so.
- **Every write is checked first** as `validate_quiz` checks an import: structural errors refuse the call,
  completeness warnings come back with the result, as incomplete drafts are allowed.
- **No tool deletes a quiz, changes its status, shares it or starts a session.**
- Each tool carries its MCP annotations (`readOnlyHint`, `destructiveHint`) so a client can ask before a removal.
- The quotas of §2 cover the new tools; writes share the import's one-at-a-time rule.

The **guide grows** with what is text and was left out because a converted quiz rarely has it: the text hint and
its penalty, the 50:50, multiple selection. `GUIDE_FIELDS` keeps sorting every field into *described* or *left*.

---

## 5. Lot 2 — the whole format, and a bundle built by a chatbot

A chatbot with a code sandbox can write `quiz.json`, put the files its user gave it under `media/`, zip the whole
and hand back a `.quizdock.zip` the host imports from the dashboard. Nothing runs on the server and it works for
any instance, a local network one included. It is the way to create a quiz **with its media** in one go; the
connector stays the way to go back and forth on the text.

What it takes:

- a **complete guide**, generated like the text-only one, that also describes how a step names a file of
  `media/`, the formats and sizes an import accepts, alternative text and credits;
- a **documented prompt** on the site's import page, next to the existing one;
- nothing in the connector: a binary file does not travel through a tool call in any practical way.

Limits to state plainly: an import does not convert media (the editor does, in the browser), so the files must
already be in the accepted formats; the rights to a picture are the host's to answer for.

---

## 6. Lot 3 — media from an open library

Depends on the library search of [SPECIFICATIONS-MEDIA-LIBRARY.md §6 bis](./SPECIFICATIONS-MEDIA-LIBRARY.md),
and exists only where the administrator turned it on.

- `search_media` — a query, a kind (image, sound), returns results with an id, a title, the author and the licence.
- `attach_media` — puts one result on a step, by the result's id. The server resolves the id itself; the model
  never supplies an address. The credit is filled from the result.
- A tool to pick from the account's own media library, by id, with the same `attach_media`.

---

## 7. Out of scope

- **A network transport** (MCP over HTTP inside the backend), so that a host connects their own client without
  the operator. It needs an identity for a caller that is not a browser under each `AUTH_MODE` — a bearer token
  is already accepted with OpenID Connect, nothing exists for local mode or the host seat's passphrase.
- **Presenting a session** from a chatbot.
- **Generating questions during a session.**

---

## 8. Open points

1. **A quiz in use.** What the editor allows on a quiz with a session running, or a ready or shared quiz, has to
   be read in the services; the connector follows it and reports it clearly.
2. **Two editors at once.** A host with the editor open while the assistant writes: last write wins today. Is a
   change counter on the quiz needed so a stale `update_step` is refused?
3. **Undo.** `remove_step` has no way back. Keep it in lot 1, or leave removals to the editor at first?
4. **Slides.** How much of a slide's blocks the text form can carry since the step model, and what `update_step`
   may touch on a slide laid out by zones.
5. **Formats an import accepts** for pictures, to write the complete guide of lot 2 from the code and not from
   memory.
6. **Media without a browser** (lot 3). The editor converts every media in the author's browser; a file attached
   by the connector does not go through it. Either the server keeps only results already in an accepted format
   and size, or the attachment waits for the host to open the step in the editor.
7. **Leaving "experimental".** Which lot makes the connector a documented, supported feature.
