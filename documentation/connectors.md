# Building a connector

A **connector** is a service that integrates with Jiku from the outside: it reads from Jiku, writes
into it, or both. A GitHub synchronizer, a mail-to-requirement ingester, a chat bot, an agent that
analyses tickets, a calendar: all of them are connectors.

This guide is for anyone — person or agent — about to build one. It covers **how to integrate
correctly with Jiku**: identity, the bus, events, data and the rules that hold at the boundary. It
does not cover how to implement the connector's own domain; that belongs to the team that builds it.

Read it top to bottom before writing code. It is one document on purpose: every section applies to
every connector.

---

## 1. Is it a connector?

Jiku is an open-source, general-purpose product. Its core is what every installation needs to
manage projects, requirements, tasks and worked hours. **Everything else is a connector**, even when
it is essential to the organization building it: what one company cannot live without, another
will never install.

Two consequences:

- **Jiku works without your connector and does not change for it.** No fields, tags, tables or
  code in Jiku hold your connector's mapping or state.
- **If your connector needs something Jiku does not offer** — a command, a query, an event, a
  field — that is a change to Jiku's core, requested as a Jiku requirement. It has to make sense for
  any installation, not only for your connector. Do not work around a missing capability.

---

## 2. How Jiku is wired

Jiku has no HTTP API for connectors. Everything goes through a **NATS bus**.

```
 identity provider (Zitadel) ──JWT access token──┐
                                                  ▼
 connector ──sentinel creds + token──► NATS ──auth-callout──► permissions for that identity
                                        │
        ┌───────────────────────────────┼──────────────────────────────┐
        ▼                               ▼                              ▼
  jiku-queries / jiku-commands     JIKU_EVENTS (JetStream)        JIKU_KV
  core, request/reply              16 domain events, 7 days       a key/value space
  read and write Jiku              at-least-once, best effort     private to each identity
```

- **Core** is the only writer. Every write is a **command**, every read a **query**, both
  request/reply.
- After a command commits, core publishes **domain events** about requirements and tasks.
- The **auth-callout** turns your identity's token into bus permissions. A connector has the role
  `internal-app`.
- **`JIKU_KV`** gives each identity its own keys. Connectors use it to store their own state.

Subjects have the form `{instance}.{identity}.{service}.{version}.{method}`. The identity in the
subject is how core knows who is calling, and the bus only lets you publish under your own. You
never build these subjects yourself: the SDK does.

**Today every `internal-app` identity can run every command and every query, and sees every row**,
internal data included. Per-connector permissions, managed inside Jiku, are planned. Build your
connector as if it only had the permissions it needs.

---

## 3. The rules

These hold for every connector, whatever it does. The rest of the guide shows where each one
applies.

| # | Rule | Why |
|---|---|---|
| R1 | **Own identity.** One machine user per connector, with role `internal-app`. Never share it between connectors, never use a person's identity. | It is how Jiku attributes what the connector writes, and how per-connector permissions will be granted. |
| R2 | **Use an SDK for the bus.** Never hand-build subjects, the inbox or tokens. | One wrong byte in the inbox and every request times out with no error to explain it. |
| R3 | **Survive startup and a lost bus.** Core may not know your identity on the first request; if the bus connection closes for good, the process must not stay alive without it. | Both happen in production and both leave a connector running and doing nothing. |
| R4 | **Jiku is the source of truth for its entities.** Your connector's state lives in the connector, never in Jiku's database or fields. | Jiku must work without your connector (section 1). |
| R5 | **Write knowing commands are not idempotent.** No blind retries; recognize your own writes when they come back; handle errors by code. | A retried command runs twice. |
| R6 | **Respect visibility.** Anything you take out of Jiku must honour `visibilityLevel`. | A connector sees internal requirements and comments. Leaking them is the easiest mistake to make. |
| R7 | **Events are hints, not truth.** Deduplicate, expect gaps, and query for the current state. | Delivery is at-least-once, unordered, and a failed publish is lost silently. |
| R8 | **Standard configuration.** Read the `JIKU_*` variables below. | Any installation configures any connector the same way. |

---

## 4. Step by step

### 4.1 Choose an SDK

| SDK | Language | Covers |
|---|---|---|
| [jiku-go](https://github.com/gravadigital/jiku-go) | Go | queries, commands, events, KV, modules, CLI (`jiku`) |
| [jiku-ts](https://github.com/gravadigital/jiku-ts) (`@gravadigital/jiku`) | TypeScript (Node, browser) | queries, commands, KV |

jiku-go is the reference implementation. **jiku-ts does not consume events yet** (parity with
jiku-go is planned): a TypeScript connector that needs events has to wait for it or poll with
queries. The SDKs document their API; this guide does not repeat it.

### 4.2 Create the identity (R1)

In the identity provider (Zitadel), in the project Jiku uses:

1. Create a **machine user** for the connector. Its display name is what people see as the author
   of what it writes and in notification mails: name it for what it is ("GitHub", "Mail tickets").
2. Set **Access Token Type = JWT**. The default (Bearer, opaque) is rejected by the bus: this is the
   most common setup failure.
3. Grant it the role **`internal-app`** on Jiku's project.
4. Create a **JSON key** and keep it as a secret file.

The token must carry the `profile` scope and the project audience. The SDKs request both when you
give them the project id. Without `profile`, core never registers the identity and answers
`caller_not_authorized` to everything.

`deploy/zitadel-token.sh --check <key.json>` checks a key against a running installation.

### 4.3 Configure it (R8)

| Variable | What |
|---|---|
| `JIKU_SERVERS` | the bus URL |
| `JIKU_INSTANCE` | the instance (`dev`, `prod`, …): the first segment of every subject |
| `JIKU_CREDS` | path to the installation's **sentinel creds** file |
| `JIKU_ISSUER` | the identity provider's issuer URL |
| `JIKU_PROJECT_ID` | the identity provider's project id |
| `JIKU_KEY_FILE` | path to the connector's JSON key |
| `JIKU_TIMEOUT` | request timeout; keep it at 15 s or more (core gives up at 10 s) |

There are **two credentials**, and they are different things:

- The **sentinel creds** are the door to the bus, not an identity. They grant nothing by
  themselves, are the same for every client of the installation, and only make the bus ask the
  auth-callout.
- The **JSON key** is the connector's identity. Treat it as a secret: a file with mode `0600`,
  never in the image, the repository, environment dumps or logs.

Your connector's own settings go in its own variables or files. Do not reuse `JIKU_*` names for
anything else.

### 4.4 Connect (R2, R3)

- Create **one long-lived client per process**, not one per request.
- Give the SDK a **token source** (the machine user and its key), not a token string: the token
  expires in about an hour, and the SDK renews it on every reconnect.
- **First request:** core learns about an identity from an event the bus publishes when it
  connects. If that event was lost, or core was down at the time, core answers `unknown_caller` or
  `caller_not_authorized`. Make a cheap first request (for example, list one project); on those two
  codes, reconnect with backoff and try again. Reconnecting publishes the event again.
- **Lost bus:** the SDKs reconnect, but the NATS client gives up for good when a reconnect is
  refused twice with the same authorization error (it happened during an identity-provider
  upgrade). When the connection is **closed for good**, exit with a non-zero code and let the
  process supervisor restart you. Never keep running without a bus.

### 4.5 Read

- Queries share one grammar: `filter`, `sort`, `fields`, `include`, a `limit` and a `cursor`, and
  `count`. 50 items per page by default, 200 at most; a larger limit is cut silently.
- **Paginate until the cursor is absent.** A short or empty page with a cursor is not the end.
- Some fields come only when you ask for them with `include` (for example, a requirement's
  `description`).
- `meta.describe` returns the resources, fields and filters available to you, at runtime. Use it
  instead of hard-coding them.
- A missing id and one you cannot see return the same `*_not_found`: Jiku never reveals whether
  something exists.
- **A project's `initDate` and `endDate` are calendar days.** They come as a UTC date-time, always at
  `00:00:00.000Z`: read the UTC day and never convert it to a local time zone, which could give the
  day before. When you write them, send `YYYY-MM-DD`; of a value with a time, Jiku keeps its UTC day.
- On the bus, tasks are `tasks` (the database calls them `objectives`). Use the bus vocabulary.

### 4.6 Write (R5)

- **Commands are not idempotent.** Repeating one runs it again. If a command times out, you do not
  know whether it ran: **look before you retry**. A practical pattern: record "about to create X" in
  your own state before the command, and on recovery search Jiku for it before creating it again.
- **You are the author.** Everything your connector writes is attributed to its identity; any
  `creator`, `author` or `editor` you put in the body is ignored. When the content comes from a
  person outside Jiku (a GitHub user, a mail sender), say so in the text.
- **Writing notifies people.** A comment on a requirement mails its subscribers, and your
  connector's own writes notify too. Keep that in mind before writing in bulk.
- **Recognize your own writes.** Whatever you write comes back in events and queries. Events carry
  `actor.id`: when it is your own identity, it is your own echo. A connector that syncs both ways
  without this loops forever.
- **Handle errors by code** (`errorCode`, with `errorDetails` when it applies). The catalog is
  open: new codes appear, so never assume you know all of them and never parse the message text.
  A refusal can come from the bus (a permissions violation) or from core (a failure with a code):
  handle both.
- **Only write what you mean to.** Today your identity can run any command, including ones that
  did not exist when you built it. Call only the commands your connector needs, and never take a
  method name from external input (a user, a mail, a model's output).

### 4.7 Consume events (R7)

Core publishes 16 events about requirements and tasks (`requirement.created`,
`task.state.changed`, …) on `{instance}.events.v1.{type}`, in the JetStream stream `JIKU_EVENTS`.
Each event carries an `eventId`, its `type`, the `actor`, the `entity`, a full `snapshot` of the
entity after the change and, when it applies, the `changes` and the `comment`.

- **Deduplicate by `eventId`.** Delivery is at-least-once.
- **Expect gaps.** A failed publish is lost and nothing detects it; events older than 7 days are
  gone. There is no order guarantee, not even between the events of one command.
- **The stream is not the state.** To know how something is now, query it. Rebuilding state from
  events does not work.
- **Use a durable consumer, one per connector, with its own `filter_subject`**, explicit ack, and
  acknowledge each event once it is processed: after a restart the connector resumes where it left
  off. Ack only `JIKU_EVENTS` and `JIKU_DOCS_EVENTS` messages; those are the streams a connector reads.
- **Reconcile anyway when gaps matter.** A durable consumer does not cover a failed publish or
  events older than 7 days: a periodic reconciliation with queries does.
- **Keep the version in the subject** when you filter: `{instance}.events.v1.>`, never
  `{instance}.events.>`, which also matches the bus's internal authentication events.
- Events are **not filtered by visibility**: they include internal requirements and comments (R6).

### 4.8 Keep your own state (R4)

Your connector usually needs to remember things: which external item matches which Jiku id, cursors,
what it already processed. That state is yours:

- **`JIKU_KV`**, the identity's own key/value space. Good for small maps and cursors. It has no key
  listing (keep your own index), no history, a bucket size shared with every other identity, and
  it is **not for secrets**: bus observers can read it.
- **Your own storage** (a database, a volume) when the state is large or relational.
- **Never Jiku's database.** Not to read, not to write.
- **Never Jiku's fields** to hold your mapping: not requirement tags, not project properties.

Whatever format your state has, the next version of your connector must still read it.

### 4.9 Take data out of Jiku carefully (R6)

Your connector sees everything, so it decides what leaves:

- Requirements, tasks and comments have a `visibilityLevel`: `public` or `internal`. A comment's
  visibility is its own: an `internal` comment on a `public` requirement is normal.
- Anything you show to people outside the team — a client's GitHub, a chat channel, a mail — must
  carry only `public` data, unless the installation explicitly decided otherwise.
- Names of team members, hours and internal notes are data too.

### 4.10 Run it

How you run your connector is your decision. What has worked so far:

- A **long-running process** that does all its work on its own; command-line subcommands are for
  diagnostics, never a required step.
- A **restart policy** (R3 relies on it).
- A **health endpoint** that reports the bus connection.
- **Structured logs** with no tokens, keys or content bodies.
- A **dry-run or plan mode** for anything that writes in bulk, such as an initial import.
- Tests against **a test project or a development instance**, never production: most writes cannot
  be undone.

---

## 5. Modules

A **module** is a connector that also *serves* requests: Jiku's api calls it on behalf of the
signed-in person, and the web shows its features. The documentation module (jiku-docs) is the only
one today.

A module runs its own NATS micro services (`{name}-queries`, `{name}-commands`) with the same
grammar as core, registers itself in the `JIKU_MODULES` registry, and answers liveness pings. Today
that needs changes in Jiku: a role and bus permissions of its own, and support in the api and the
web. **A new module starts as a Jiku requirement**, not as a connector.

---

## 6. Checklist

Before calling a connector done:

- [ ] It has its own machine user: JWT token, role `internal-app`, a JSON key kept as a secret.
- [ ] It connects through an SDK, with a token source, one client per process.
- [ ] It reads its configuration from the `JIKU_*` variables.
- [ ] It survives core not knowing it yet on the first request.
- [ ] It exits when the bus connection closes for good, and runs under a restart policy.
- [ ] It never retries a command blindly; it looks before it retries.
- [ ] It recognizes its own writes and does not react to them.
- [ ] It handles errors by code and tolerates unknown codes.
- [ ] It calls only the commands it needs, never one named by external input.
- [ ] If it consumes events: it deduplicates by `eventId`, reconciles with queries, and filters on
      `events.v1`.
- [ ] Its state lives in its own KV space or its own storage; nothing in Jiku's database or fields.
- [ ] Nothing `internal` leaves Jiku through it, unless the installation decided so.
- [ ] Jiku works the same with the connector stopped or uninstalled.

---

## 7. References

- SDKs: [jiku-go](https://github.com/gravadigital/jiku-go) (see its `docs/`: `auth`, `protocol`,
  `events`, `kv`, `modules`) and [jiku-ts](https://github.com/gravadigital/jiku-ts).
- Contracts: [commands](../_jflow/apis/core.asyncapi.yaml),
  [queries](../_jflow/apis/core-queries.asyncapi.yaml),
  [events](../_jflow/apis/core-events.asyncapi.yaml),
  [module registry](../_jflow/apis/jiku-modules.asyncapi.yaml).
- Rules for connectors on the bus: [CON](../_jflow/prd/blocks/CON.md).
- Bus permissions per role: [auth-callout](../deploy/nats/auth-callout/README.md) (in Spanish).
- Connectors to learn from:
  [jiku-github-sync](https://github.com/gravadigital/jiku-github-sync) (two-way sync, events plus
  reconciliation, state in KV) and [jiku-docs](https://github.com/gravadigital/jiku-docs) (a module).
