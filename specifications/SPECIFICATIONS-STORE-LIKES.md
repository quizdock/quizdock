# QuizDock — Likes on the community store (brief)

> A host likes a quiz of the community store in one click, without an account elsewhere; its author sees that it is
> appreciated. The store itself: [SPECIFICATIONS-STORE.md](./SPECIFICATIONS-STORE.md).

Status: **in QuizDock and in the store's repository, not released**. The public counter is online
(`quizdock-store/likes-counter`); the public registry does not name it yet, so no heart shows from it.

---

## 1. What it is for

Thanking authors, the first ones above all. It is not a ranking: no sort by likes, no badge, no "most liked".

**Decided**

- **No tracker.** Likes come with the community store, which is off by default. Nothing is sent without a click.
- **The number shows from 1.** With no like yet, the heart stands alone: never a zero.
- **One's own like shows at once**, and a second click withdraws it.
- **A private store may have its own counter**, on its own network.

## 2. What a host sees

- A heart at the left of the card's action row, facing *Install* or *Open*, and on the quiz's preview page.
- **Community quizzes only**, and only from a store that names a counter. A *Local* quiz has none.
- One like per account and quiz. Only hosts like: they are the ones who see the store.
- The counter does not answer: the heart goes back to what it was, and the card says so. The rest of the store works.
  Totals that cannot be read leave the heart without its number.
- The public demo shows the numbers but takes no like: its account is shared by every visitor.

## 3. The registry names the counter

`registry.json` gains two optional fields. A reader that does not know them reads the registry unchanged.

| Field | Meaning |
|---|---|
| `likes` | The counter's base address. Absent: no heart for this store |
| `likesTotals` | Where the totals are read. Absent: `<likes>/likes.json` |

- **The public store** gives both. Its totals are a file beside the registry, refreshed every day: reading the store
  contacts no new service, and only a click reaches the counter.
- **A private store** gives `likes` alone: its totals are read from its counter, always fresh.
- **Several stores**: a like goes to the counter of the store the quiz was read from, never to another.
- **A copied registry**: an organisation that starts from ours removes `likes` or puts its own. The self-hosting guide
  says so.

**The counter's host follows the store's rules.** It is reached only when `QUIZ_STORE_HOSTS` allows it, or
`QUIZ_STORE_PRIVATE_HOSTS` for a private address; ours joins the default list. A host that is not allowed: no heart, and
the server's log says why.

## 4. The counter

Three requests, the same whatever runs behind them. An organisation may write its own.

| Request | Effect |
|---|---|
| `PUT /likes/<token>` with `{ "address": "<address>" }` | Counts a like. Sent twice, it counts once |
| `DELETE /likes/<token>` | Withdraws it. Unknown token: nothing, same answer |
| `GET /likes.json` | The totals of the quizzes liked at least once |

```json
{
  "format": "quizdock/likes",
  "version": 1,
  "generatedAt": "2027-01-10T04:00:00Z",
  "quizzes": { "github.com/alice/quizdock-store-collection/world-capitals": 12 }
}
```

- **`<token>`**: 128 random bits drawn by QuizDock for that one like. It proves the right to withdraw it, and links it to
  nothing: two likes of one host, or of one server, cannot be told to be so.
- **Only known quizzes**: the counter keeps its registry's list in its database, read again every hour, and refuses an address it does not find there. A quiz
  taken down or gone leaves the totals.

- **The former address, for a time**: QuizDock also sends `quiz`, the address without its repository, for a counter that
  only knows that one, and adds the total kept under it to the quiz's own.

**What the counter keeps**: the token's hash, the quiz's address, the day. No name, no account, no server.
**The sender's IP address** is seen, as by any service. It only serves the daily limit of likes (withdrawing one is
never limited), as a hash salted with bytes
drawn each day, and is erased with them.

**One source, two ways to run it**, in `quizdock-store`:

- a Cloudflare Worker with D1, for the public store, on the model of `tools/demo-stats`;
- one Node file with SQLite, for a private store: a stock `node` image, the file and a volume. No image to publish.

## 5. In QuizDock

- **`store_like`**: the account, the store, the quiz's address, the token, when it was liked, when it was withdrawn. Unique per
  account, store and quiz. One given again before the store recounts keeps the date the first was withdrawn at: the total
  still holds that one. This link between a host and a quiz never leaves the server.
- **`PUT` and `DELETE /community-store/:key/like`**, for hosts. QuizDock sends the request first and writes the like
  only once the counter has answered (5 s at most).
- **The catalogue** gives each entry its likes: the total and whether this host is in it, or nothing without a counter.
- **The number shown** is the file's, corrected by this host's own like or withdrawal when it is more recent than
  `generatedAt`.
- **The copy still carries nothing of its origin** (RG-17): one likes a quiz from the store, not from one's own quizzes.
- **A deleted account** takes its rows with it. The totals stay, tied to no one.

## 6. Turning it on

There is no setting of its own: the store on, likes are on.

- **`./quizdock init`** asks one more question, *no* by default: *Turn the community store on? Hosts take quizzes other
  authors publish, and can like them.* Yes writes the official address in `QUIZ_STORE_URL`.
- **The setup wizard** shows the administration's switch in its first step, for an installation made with Docker alone.
- **The administration's switch** is unchanged. Its note gains one sentence: *A like sends the quiz's identifier and a
  random number, nothing else.*

**An installation whose store is already on** gets likes when it upgrades: the release notes and the upgrade guide say
so, and that turning the store off turns them off.

## 7. Abuse

A like without a verified account can be forged. The limits make it tedious, not impossible: known quizzes only, a number
of likes per sender and day, wide enough for a school behind one address. The maintainer can erase the likes of a quiz for
a given day. This is why likes never rank anything.

## 8. What is left

- `likes` and `likesTotals` in the public registry: an older QuizDock ignores them, so they may come at any time; the
  hearts show from the first release that reads them.
- The release notes and the upgrade guide: an installation whose store is on gets likes when it upgrades.
- The self-hosting guide: a copied registry gives its own counter, or removes the field.

## 9. Open points

- The public counter's address: the one Cloudflare gives, or a domain of ours. It is hard to change once published; the
  registry may name another at any time.
- The daily limit per sender: 200 to start with, to adjust.
- Whether an author is told of new likes. Nothing for now: they read them on their quiz's card.
