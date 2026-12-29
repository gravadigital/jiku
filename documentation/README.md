# Jiku documentation

Project management for a services team, with a separate portal so clients can follow and
request work without access to the internal tool.

This is the documentation for **using and running Jiku**. The definition of what is built — its
rules, decisions, contracts, schema and flows — lives in [`_jflow/`](../_jflow/), written for the
team and its agents. [`docs/`](../docs/) holds, in Spanish, the operations guide and the adoption
report. The documents of the previous methodology (architecture per service, conventions,
stories, decision records, design system) were removed; they remain in git history.

| | |
|---|---|
| [features.md](features.md) | what the product does |
| [installation.md](installation.md) | how to run it |
| [configuration.md](configuration.md) | what to configure |
| [api-reference.md](api-reference.md) | the 60 HTTP endpoints |
| [connectors.md](connectors.md) | how to build a connector: a service that integrates with Jiku over the bus |
| [known-limitations.md](known-limitations.md) | **read before adopting** |

## How the parts fit together

```
   browser
      │
      │  same-origin HTTP
      ▼
  web / opus-web ──────HTTP──────▶ api ──────NATS──────▶ core
   (Next.js)                    (reads)   request/reply  (writes)
                                    │                       │
                                    └──── PostgreSQL ◀───────┘
                                       SELECT      INSERT/UPDATE
```

Five deployables and one external dependency:

| Part | What it is responsible for |
|---|---|
| `web` | Internal frontend. What the team uses. |
| `opus-web` | Client portal. A restricted view of the same data. |
| `api` | The only HTTP surface. Authenticates, reads the database, turns writes into bus commands. |
| `core` | Serves commands, authorises by role, validates business rules, writes. No HTTP at all. |
| `nats` | The bus between api and core. Commands and queries are request/reply with no JetStream; domain events are a separate plane, on JetStream. |
| `auth-callout` | Authorises bus connections against the identity provider. A published image, not part of this repository. |

Identity is not Jiku's job: an external provider (Zitadel) authenticates people and carries
their role on the token. **Jiku does not create or manage users** — see
[known-limitations.md](known-limitations.md).

## Only one service writes

The api reads the database directly. Every mutation is published as a command on the bus, and
`core` is the only service that writes.

**Database permissions enforce this, not convention.** The api connects with a role that holds
only `SELECT`, so an accidental `INSERT` fails at the driver rather than in code review.

Two consequences when deploying:

- The read-only role must be created with `ALTER DEFAULT PRIVILEGES`, or tables created by
  future migrations become invisible to the api. See [installation.md](installation.md).
- **Migrations are the exception.** They run at api startup and do need to write, so they use
  separate credentials.

The cost of the split is a network hop and one more moving part. It pays off because writes
carry real business rules and now live in one place; it would not pay off for a CRUD.

## The frontends proxy the api

Neither frontend lets the browser reach the api. The browser calls `/api/...` on the frontend
itself, and a route handler forwards it server-side, attaching the access token.

Two things follow. The token never reaches the browser. And **the published images carry no
configuration**: Next.js bakes `NEXT_PUBLIC_*` into the browser bundle at build time, so an api
URL there would tie an image to one installation. Reading it from `API_URL` on the server means
one image runs anywhere.

## When a write fails

Because writes cross the bus, a failed mutation has one more place to look than a read.

- **503 `service_unavailable`** — **nobody is subscribed** to the subject: a deployment problem,
  answered in milliseconds rather than at the timeout. The command was never received, so
  **retrying is safe**.
- **504 `gateway_timeout`** — core did not answer in time: a performance problem. There is no
  JetStream, so **the command may have been applied anyway** — **check before retrying**, since
  commands are not idempotent.
- **Anything else** — any other exception, and the error codes core returns in a reply, keep the
  behaviour they had before the split: the former fall back to `503 service_unavailable`, the latter
  are translated to HTTP by `httpStatusFor`.

Same symptom for the user, opposite recovery: that is why the first two are separate statuses instead
of one 503. `gateway_timeout` is not a core error code — the api produces it in the `catch`, when
there is no reply at all to translate.

`deploy/bus-inspect.sh` shows what is happening on the bus. See
[deploy/README.md](../deploy/README.md).

## Going further

- The bus contract, command by command: [`_jflow/apis/core.asyncapi.yaml`](../_jflow/apis/core.asyncapi.yaml)
  (AsyncAPI). It is the source of truth for anything crossing the bus.
- Services, modules and how they interact: [`_jflow/prd/architecture/`](../_jflow/prd/architecture/); each service's stack and conventions in its `AGENTS.md` (`services/{service}/AGENTS.md`).
- Running and operating a deployment: [`deploy/README.md`](../deploy/README.md).
- Contributing: [`CONTRIBUTING.md`](../CONTRIBUTING.md).
