# Configuration

Everything is configured at runtime, in one file: `deploy/.env`, copied from
`deploy/.env.dist`. The published images carry no configuration, so the same image runs in any
installation.

`deploy/.env.dist` has 59 variables with working defaults for a local run. Eighteen are blank:
sixteen must be filled in, and two (`DOCS_PUBLIC_DOMAIN` and `API_TRUST_PROXY`) are **optional and
blank by design** — see [Shared documentation links](#shared-documentation-links-optional).

## The sixteen

| Variable | What goes in it |
|---|---|
| `DOMAIN`, `OPUS_DOMAIN` | public hostnames of the two frontends, **bare hosts with no scheme** — see below |
| `DATABASE_READONLY_PASSWORD` | password for the read-only user, shared by api and core |
| `IDENTITY_CLIENT_ID`, `IDENTITY_PROJECT_ID` | the identity provider application the frontends use |
| `GESTION_ZITADEL_PROJECT_ID` | the project where the roles live. Must be the same as `IDENTITY_PROJECT_ID`: the api and the auth-callout require it in every token's audience and read the roles only from its claim |
| `WEB_NEXTAUTH_SECRET`, `OPUS_NEXTAUTH_SECRET` | `openssl rand -base64 32`, one each |
| `API_SERVICE_USER_KEY_B64`, `CORE_SERVICE_USER_KEY_B64` | the machine-user keys each service uses to reach the bus — `deploy/service-user-key.sh` |
| `CORE_TRUSTED_PUBLISHER_ID` | the `sub` of the api's machine user. **`core` refuses to start without it** — see below |
| `DUMP_FILE` | optional: a `.sql` with existing data to load the first time; the schema itself is built by the migrations — see [installation.md](installation.md) |
| `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | the mail server notifications go out through — see below |

The identity URLs (`IDENTITY_URL`, `IDENTITY_ISSUER`, `GESTION_ZITADEL_ISSUER_URL`) come with the
placeholder `https://<tu-instancia-zitadel>`: replace it with your instance. `IDENTITY_ISSUER` has to
be exactly the issuer that goes in the tokens' `iss`: the api refuses tokens of any other issuer, and
does not start without it.

Two more are not in that list but must not keep their defaults on a server:
`DATABASE_PASSWORD` and the `STORAGE_S3_*` credentials.

## Groups worth understanding

**Image versions** — `API_VERSION`, `CORE_VERSION`, `WEB_VERSION`, `OPUS_WEB_VERSION`. Pinned per
service, so core can be redeployed without touching the frontends. A release number (`1.0.0`)
pins that release; `dev` tracks the tip of the `dev` branch and is republished on every push.

**Database** — the api connects read-only; migrations use `POSTGRESQL_MIGRATION_USER`, the owner.
Two sets of credentials for one database, which is what enforces the read/write split. `core`
reuses the same read-only role for the queries it serves over the bus, with a pool and a cutoff
of its own: `POSTGRESQL_READ_POOL_MAX`, `POSTGRESQL_STATEMENT_TIMEOUT_MS` and
`POSTGRESQL_READ_RANDOM_PAGE_COST` (default `1.1`, the usual value for SSD storage; without it the
planner ignores the trigram indexes behind the `q` search — raise it only on spinning disks). The statement
timeout must stay **strictly below** `NATS_QUERY_TIMEOUT_MS`, so the database gives up before the
bus does — otherwise a slow query leaves the caller on a timeout that explains nothing.

**Identity** — Jiku authenticates nobody itself. The frontends use an OIDC application (User
Agent / PKCE, no client secret); `api` and `core` each use a machine user to reach the bus, with
**Access Token Type = JWT** — the default `Bearer` issues opaque tokens the bus rejects.

**Bus** — `core` serves **two** services on it: `NATS_COMMAND_SERVICE` (`jiku-commands`, the
writes) and `NATS_QUERY_SERVICE` (`jiku-queries`, the reads), each with its own queue group and
timeout — `NATS_REQUEST_TIMEOUT_MS` and `NATS_QUERY_TIMEOUT_MS`. Renaming either is **not** just
an edit here: the auth-callout authorises those names literally in
`deploy/nats/auth-callout/templates/`, and a mismatch still connects and then fails every publish
with `Authorization Violation`.

`CORE_TRUSTED_PUBLISHER_ID` is how `core` tells the api's channel from any other publisher: on a
match, `core` accepts the `actor` envelope the api attaches to every command — the person's id
and roles, straight from the JWT claim the api already verified — and mirrors that identity into
`users` before authorising. Left empty, every command would take the external branch and nobody
could link what they uploaded, so **core refuses to start**. `NATS_EVENTS_QUEUE` is the queue
group for the authentication event `core` consumes to mirror identities, and `SERVICE_VERSION` is
what each service announces in discovery — validated as strict SemVer, so a `latest` there is a
failed startup, not a default.

`NATS_EVENTS_VERSION` is the version segment of the **domain events** `core` publishes
(`{instance}.events.{version}.{entity}.{action}`), and it is **independent of**
`NATS_PROTOCOL_VERSION` on purpose: sharing one value would drag the commands into a version bump
of events they have nothing to do with. Its real default lives in the code, so the installation
that does not set it gets `v1`. That plane is the only one on JetStream: it needs the
`JIKU_EVENTS` stream to exist and the NATS account to carry JetStream limits — both are
**installation steps, not configuration** (`deploy/nats/create-events-stream.sh` and
`deploy/nats/enable-jetstream.sh`; a fresh `bootstrap.sh` does both).

The optional documentation module (jiku-docs) adds a third registry to the bus: the `JIKU_MODULES`
key-value bucket, where a module announces itself when it starts. Like `JIKU_EVENTS`, it is an
**installation step, not configuration** — `deploy/nats/create-modules-kv.sh`; see
[installation.md](installation.md#the-documentation-module-optional). The module's service name
comes from that registry, but the auth-callout templates authorise `jiku-docs-commands` and
`jiku-docs-queries` **literally**: a module registered under another name builds the right subject
and the bus rejects it. Changing it is a deliberate edit of the templates.

The auth-callout itself is configured by the `GESTION_IDP_*` and `AUTH_CALLOUT_*` variables, all
with defaults, wired to the identity provider and the NATS credentials.

**Storage** — any S3-compatible service, and **only `core` receives the credentials**: the api
has no access to the bucket, so it cannot touch an object core did not sign for it. Bucket and
region are required with no default, on purpose: a wrong default would write objects somewhere
unintended.

Two things about storage are **installation preconditions, not application configuration**, and
both fail in ways that do not name their cause:

- **The bucket needs a CORS policy.** The browser uploads straight to it, so without one the
  `PUT` dies with an opaque network error. Configured differently on each provider —
  [deploy/README.md, step 5](../deploy/README.md#5-bucket-cors).
- **`STORAGE_S3_ENDPOINT` has to be reachable from the browser**, because it is the host that
  ends up inside the signed URL. An internal Docker name works for core and not for the browser,
  and rewriting the host after signing gives `403 SignatureDoesNotMatch` —
  [deploy/README.md, step 6](../deploy/README.md#6-the-bucket-url-the-browser-will-see).

The bucket's URL does reach the browser, inside the `uploadUrl` and the `Location` of the read
`302`. It never arrives through a `NEXT_PUBLIC_*`: nothing about the bucket is baked into the
frontend images, so one image still serves every environment.

Note that the `STORAGE_S3_*` variables are read **lazily, on the first file command**. A core
container that started cleanly proves nothing about the storage being configured correctly.

**Notifications** — `SMTP_HOST`, `SMTP_PORT` (defaults to `587`), `SMTP_USER`, `SMTP_PASSWORD`
and `SMTP_FROM`. This is the only outbound network dependency `core` has; everything else it
talks to is on the internal network. Like the storage credentials they are read **lazily**, at
the first delivery cycle that has something to send, and there is no startup assert: a
misconfigured mail server leaves rows `pending` with a `last_error` recorded, which is noisy and
recoverable, so it does not justify refusing to boot. **A core container that started cleanly
proves nothing about mail working either** — check that notifications are actually arriving.

Three `system_settings` rows tune the delivery process at runtime, without a restart:
`notification-dispatch-interval-seconds` (`60`), `notification-batch-size` (`50`) and
`notification-max-attempts` (`5`). They are read fresh on every cycle.

**The portal's hostname** — `OPUS_DOMAIN` is a **bare host, with no scheme and no trailing
slash** (`opus.example.com`). It is consumed in two forms: bare by the ingress, and as
`https://${OPUS_DOMAIN}` for `NEXTAUTH_URL` and for the `OPUS_URL` that `core` uses to build the
link inside every notification. A value that carries `https://` produces `https://https://…` in
every mail sent, and a broken link in an already-delivered email cannot be fixed afterwards.
**`core` refuses to start if `OPUS_URL` does not reach it**; the composes derive it, so with the
composes under `deploy/` there is nothing to set by hand.

## Shared documentation links (optional)

Only relevant when the documentation module is installed, and only if you want read-only links
that work without logging in. Three variables, two of them yours to set:

**`DOCS_PUBLIC_DOMAIN`** — the public host of those links, a **bare host with no scheme and no
trailing slash** (`docs.example.com`). Empty, the links are off: `features.sharing` is `false`
and `/p/docs/*` answers `404`. It has to be an **own host**, different from `api.<DOMAIN>`,
`DOMAIN` and `OPUS_DOMAIN`: on that host the api serves nothing but `/p/docs/*`, so reusing one of
the others would stop it serving its frontend. **Point the DNS first, then fill the variable** —
the api's certificate becomes a single one for both hosts, and a name that does not resolve breaks
issuing and renewing it, taking the api's certificate with it. Only `docker-compose.yml` reads it.

**`JIKU_PUBLIC_URL`** — derived by the composes from `DOCS_PUBLIC_DOMAIN` (`https://<host>`), so
**do not declare it by hand**. If it is not a URL, is not `http(s)`, or carries a path, query or
fragment, **the api refuses to start**. jiku-docs has a `JIKU_PUBLIC_URL` of its own and the two
have to match. Locally it is fixed at `http://127.0.0.1:3100`.

**`API_TRUST_PROXY`** — how many proxy hops in front of the api to trust when reading the client
IP for the rate limit of `/p/docs/*` (60 per minute per IP). Blank gives `1` in production, which
is right behind the ingress; set `2` or a list of subnets if there is more than one hop. Without
it every request would appear to come from the proxy and share one quota.

The step-by-step is in [deploy/README.md](../deploy/README.md#on-a-server). The access policy that
goes with the module is in the
[auth-callout README](../deploy/nats/auth-callout/README.md#habilitar-el-módulo-de-documentación).

## One that changes behaviour

The api always validates the token: it has no mode that skips authentication. Local work goes
through the fake identity provider of `make up`.

`LOG_COMMANDS` makes core print every command and reply. Off by default because the payloads
carry business data. Signed URLs and the note of worked times and absences are printed as
`[redacted]`.

## Optional variables

| Variable | Service | What it does | Default |
|---|---|---|---|
| `API_TRUST_PROXY` | api | proxy hops to trust for the client address (`1` behind the ingress) | empty |
| `NATS_USER_ID` | api | identity on the bus when there is no machine-user key (tests) | `api` |
| `ZITADEL_SERVICE_USER_KEY` / `ZITADEL_SERVICE_USER_KEY_B64` | api, core | the machine-user key, as a file path or as base64 JSON | — |
| `IDENTITY_ISSUER` | core | issuer of the machine-user token when `ZITADEL_ISSUER_URL` is unset | — |
| `QUERY_TIMING`, `QUERY_TIMING_SQL`, `QUERY_TIMING_LOOP_MS` | core | one `[timing]` log line per message (and its SQL), and the `Jiku-Timing` reply header | `false`, `false`, `30000` |
| `EXTERNAL_LINKS` | web | **no longer has any effect** (#134): the navigation stopped showing shortcuts to external tools. Remove it from your `.env` | — |
| `APP_NAME`, `APP_DESCRIPTION` | web | page title and description | `Jiku`, `Gestión de proyectos` |
| `JIKU_TIME_ZONE` | api, core, web | the team's time zone (an IANA name), in which every «today» of the product is counted: the hours load window, the 10 days to delete an absence, the last 7 days of the time-entry targets, the current month of the task summary by project (`GET /api/projects/objectives-summary`), the current week of «Asignación», the days of «Carga de horas», the periods of «Reporte de horas», task deadlines and overdue projects, the start date of a task or a project created without one (and the one «Nueva tarea» proposes), the start date the upgrade fills in for existing tasks, the day the upgrade gives to project dates stored with a time, and the creation date of a new requirement — never the server's or the browser's. Set it once in `deploy/.env`: the composes give the same value to the three. **A value that is not a time zone stops the three at startup**, naming the variable | `America/Argentina/Buenos_Aires` (also when blank) |

## Reference

`deploy/.env.dist` documents each variable inline, next to its default.
[deploy/README.md](../deploy/README.md) covers how the secrets are split, which of them are
versioned, and how to generate the service user keys and the NATS identity.
