# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## Versioning policy

The whole monorepo shares a single version: `api`, `core`, `web`, `opus-web` and the
packages under `packages/` are released together and always carry the same number. The
per-service variables in `deploy/` (`API_VERSION`, `CORE_VERSION`, …) exist so a single
service can be redeployed without touching the others, not to version them separately.

What each bump means:

| Bump      | When                                                                                                                                                                                                                |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **major** | A breaking change to the HTTP API or to the NATS protocol. The protocol also carries a `version` segment in its subjects (`v1`), which is the mechanism that lets old and new consumers coexist during a migration. |
| **minor** | New functionality, backwards compatible.                                                                                                                                                                            |
| **patch** | Bug fixes and internal changes with no effect on either contract.                                                                                                                                                   |

The database schema is not versioned separately: migrations under
`api/db-upgrade/migrations/` run on startup and are expected to be additive.

### Cutting a release

The version lives in eight `package.json` files, the lockfile and four `*_VERSION`
defaults in `deploy/.env.dist`. One script writes all of them:

```sh
scripts/set-version.sh 1.2.3      # bump everything
scripts/set-version.sh --check    # verify they agree (CI runs this)
```

Then move the `[Unreleased]` entries under the new heading, commit on `dev`, merge to
`main`, and tag:

```sh
git tag v1.2.3 && git push origin v1.2.3
```

Pushing the tag is what publishes. `release.yml` re-checks that the tag matches the
tree, runs build, lint and the full suite, and then pushes four images to Docker Hub —
`gravadigital/jiku-{api,core,web,opus-web}`, each tagged `1.2.3`, `1.2` and `latest`.

A tag that disagrees with `package.json` fails before anything is built, so a
mislabelled image never reaches the registry.

### The `dev` tag

Separately from releases, every push to `dev` republishes the same four images tagged
`dev`, overwriting the previous ones. It is a moving pointer to the tip of the branch,
useful for a staging environment; it is not a release and carries no stability promise.

Each build also publishes an immutable `dev-<commit-sha>` tag, so a specific dev image
stays reachable after the `dev` tag has moved on.

To run against it, set the per-service versions to `dev` in `deploy/.env`:

```
API_VERSION=dev
CORE_VERSION=dev
WEB_VERSION=dev
OPUS_WEB_VERSION=dev
```

---

## [Unreleased]

## [2.2.0] - 2026-12-30

**Mermaid diagrams in the documents.** Compatible with 2.1.0: no contract, environment variable or
migration changes.

Contracts at this release, the same as 2.1.0: api 2.16.0, core commands 1.8.0, core queries 1.5.0,
core events 1.1.0, modules 1.0.0 (`_jflow/apis/`).

### Added

- **Mermaid diagrams in documents (#781).** A code block marked as `mermaid` is drawn as a diagram, of
  any Mermaid type, in the manager (a document, its previous versions and the editor's preview) and in
  the client portal. A click or the keyboard opens it full screen. A block that cannot be drawn (a
  syntax error, more than 50,000 characters or 500 connections, or the diagram library not
  downloaded) shows its code with a notice. Diagrams carry no links or actions, and the library is
  downloaded only by documents that have one. Public shared links keep showing the code.

### Notes for existing installations

- **Nothing to do.** Existing documents with `mermaid` blocks are drawn as diagrams from this version
  on, in the client portal too, without editing them. The library (`mermaid` 13.0.0) is served by web
  and opus-web themselves: no external address is needed.

## [2.1.0] - 2026-12-28

**The internal manager, redesigned with the Jiku identity, and the features that came with it.**
Compatible with 2.0.0: no HTTP operation, bus command, query or event was removed. Read
_Notes for existing installations_ before upgrading: **one of the four migrations cannot be undone
(#798), so take a backup of the database and check `JIKU_TIME_ZONE` first.**

Contracts at this release: api 2.16.0, core commands 1.8.0, core queries 1.5.0, core events 1.1.0,
modules 1.0.0 (`_jflow/apis/`).

### Added

- **Global search (#787).** `Ctrl K` / `⌘K` in the manager's top bar finds projects, requirements,
  tasks, actors and documents, open ones first. Projects, requirements, tasks and actors come from the
  new `GET /api/search`, which ignores case and accents.
- **Quick filters, filter panel, order and pages in the listings (#786).** Proyectos, Requisitos and
  Tareas share one bar, with how many results each option gives, and pages of 10, 25 or 50 rows; what
  is chosen lives in the address. New operations `GET /api/projects/counts`,
  `/api/requirements/counts` and `/api/objectives/counts`; the listings accept several values per
  filter and new ones (client, responsible person, finish, «mine»).
- **Notes on hours and absences, and editing them (#789).** New `PATCH /api/worked-times/{id}` and
  `/api/unworked-times/{id}`, and bus commands `worked-times.{id}.edit` and `unworked-times.{id}.edit`.
  The note is optional, up to 500 characters, and visible to the whole team.
- **Missing hours at sight (#788, #789).** «Carga de horas» shows the eleven days of the load window and
  marks the working days below «horas por día»; the sidebar shows each person their own missing days
  and today's hours.
- **Hours report by day, with CSV export (#791).** The reports by person and by project carry the
  minutes of each day (`days`), and the table can be searched, filtered and exported.
- **Tasks: start date, team and cloning (#793).** `startDate` over HTTP and the bus; «Clonar otra
  tarea» fills the form from an existing task.
- **Files on projects and in the task form (#134, #795).** `POST /api/projects/{id}/attachments` and the
  bus command `projects.{id}.attachments.new` link uploaded files to a project; tasks accept `fileIds`
  over HTTP on create and edit.
- **Documentation: attachments and links from the manager (#792, #808).** Attach, download and remove a
  document's files (new `DELETE /api/docs/attachments/{id}`), link an existing document from a
  requirement, task, project or actor, and see who uploaded each file.
- **Guide for building connectors**, `documentation/connectors.md`.

### Changed

- **The manager's look and navigation (#134).** New identity, components and screens, in light and dark.
  Clients are called «Actores»; «Horas Trabajadas» is «Carga de horas», «Visualización de Horas» is
  «Reporte de horas» and «Asignación de Tiempo» is «Asignación».
- **«Nueva tarea» creates one task at a time, in Backlog (#793).** Before, it could create several at
  once, and they started as Activa.
- **«Asignación» is picked in hours (#790)**, with its share of the person's week beside it, search,
  filters and foldable groups. The api and the bus do not change.
- **The number on «Filtros» counts the filter groups in use on every screen (#813).**
- **The file maximum per operation counts only new files (#134)**: the ones already linked and kept in
  an edit no longer count.
- **Stricter input.** `GET /api/projects` and `GET /api/requirements` answer 400 `invalid_fields` to a
  state, priority or order outside their lists, where some were ignored or matched nothing; the text
  search of the listings takes up to 1000 characters. A task whose estimated finish date is before its
  start date is refused.
- **The api contract declares each operation's failure conditions once (#776).** Documentation only.

### Removed

- **The manager's screens «Tareas por proyecto» and the requirements report, and the shortcuts to
  external tools (#134).** Their api operations stay.

### Fixed

- **A project's dates are the same day for everyone (#798)**, whatever the browser's time zone.
- **An overdue project is counted against the team's current day (#134)**, not the server's.
- **Linking the same file to a project twice at once leaves a single link (#134).**
- **Contrast of secondary text, pills and allocation cells (#800, #816, #817)** reaches WCAG AA.
- **The top bar's route shortens instead of being cut in narrow windows (#810).**

### Notes for existing installations

- **Upgrading to 2.0.0 or later: give the ingress larger proxy buffers for both frontends (#638),
  or every login answers 502.** Since 2.0.0 the session cookie of web and opus-web also carries the
  identity token, and the response of `/api/auth/callback/zitadel` no longer fits in nginx's default
  `proxy_buffer_size`: the ingress logs `upstream sent too big header while reading response header
  from upstream`. With nginx-proxy, add `proxy_buffer_size 16k; proxy_buffers 8 16k;
  proxy_busy_buffers_size 32k;` to `vhost.d/<DOMAIN>` and `vhost.d/<OPUS_DOMAIN>` and restart both
  frontends: with a new file, reloading nginx is not enough.
  See _On a server_ in `deploy/README.md`.
- **Hours and absences get an optional note (#789).** The api's migration `20261221_01_time_notes` adds
  a nullable `note` column to `worked_times` and `unworked_times`; existing rows stay without one. The
  note of an absence may hold personal data (health reasons, for example): `LOG_COMMANDS` redacts it.
- **`EXTERNAL_LINKS` no longer has any effect (#134).** The internal manager's navigation stopped
  showing shortcuts to external tools, and `deploy/docker-compose.yml` no longer passes the
  variable to web. Nothing breaks if it stays in `deploy/.env`; remove it when convenient.
- **Tasks get a start date, filled in for the existing ones on upgrade (#793).** The api's
  migration adds `objectives.start_date` and sets it, on every existing task, to the day it was
  created in the team time zone (`JIKU_TIME_ZONE` of the api, which runs the migrations), except
  for tasks whose estimated finish date is earlier than that day, which stay without one. Set
  `JIKU_TIME_ZONE` before upgrading if the team is not in the default zone. No other column
  changes. Over HTTP and the bus `startDate` is optional and additive: a client that does not send
  it gets, on create, the team's current day — or no start date when the estimated finish date it
  sends is earlier than that day, so a create with a past estimated date keeps working — and no
  change on edit; a create or edit that leaves the estimated finish date before the start is
  refused with `invalid_fields`. The bus task queries can filter and sort by `startDate`.
- **The global search adds the `unaccent` extension to the database (#787).** The api's migration
  `20261223_01_unaccent` runs `CREATE EXTENSION IF NOT EXISTS unaccent` on startup, like `pg_trgm`
  before it: it needs the database owner (the migration user already is) and the contrib modules of
  PostgreSQL, which the official `postgres` images ship. `unaccent` is a trusted extension since
  PostgreSQL 13, so no superuser is required. A managed PostgreSQL has to allow the extension.
  Nothing else changes in the schema.
- **Who uploaded a document attachment needs jiku-docs 1.2.0 (#808).** The «Adjuntos» panel of a
  document in the manager now shows who uploaded each file, a name the docs module returns as
  `uploadedByName` on every attachment since its version 1.2.0 (queries contract 1.4.0). With an
  older jiku-docs the panel shows «—» in its place; nothing else changes and nothing breaks.
  Upgrade jiku-docs to 1.2.0 or later: its migration runs on startup and it completes the names of
  the existing attachments by itself. There is no variable or step on Jiku's side. The client portal
  never shows that name: the api removes it from the portal's answers.
- **Which jiku-docs version Jiku needs.** The notes of 2.0.0 ask for «jiku-docs 1.3.0 or later»: that
  is the version of its queries contract, not of the module. jiku-docs 1.0.0 already serves it, so
  any released jiku-docs meets that requirement.
- **The start date and the estimated close of a project become calendar days, and the stored ones are
  fixed on upgrade (#798). This cannot be undone.** Everyone now sees the same day, whatever the time
  zone of the browser. The api's migration `20261228_01_project_calendar_dates` rewrites
  `projects.init_date` and `projects.end_date` to 00:00 UTC of their day: a date stored at exactly
  00:00 UTC keeps that day; any other takes its day in the team time zone (`JIKU_TIME_ZONE` of the
  api, which runs the migrations). **Set `JIKU_TIME_ZONE` before upgrading if the team is not in the
  default zone** (`America/Argentina/Buenos_Aires`), and take a backup of the database first: the
  original time is lost, and going back to the previous version does not restore it. A date saved
  from a browser in another time zone cannot be told apart and may end one day off: correct it in
  «Editar». No other column changes, `updated_at` included. Over HTTP and the bus the formats are the
  same: send `YYYY-MM-DD` (of a value with a time, its UTC day is taken) and read the UTC day of the
  answer, which is always at 00:00 — an integration that converts it to its own time zone may show
  the day before. A project created over the bus without `initDate` starts on the team's current day.

## [2.0.0] - 2026-12-17

**Major release: it breaks the HTTP contract and who may connect to the bus.** Read
_Notes for existing installations_ before upgrading. In short:

- **Tokens (#626, #688).** The api and the auth-callout accept only access tokens of the product's
  Zitadel project, with the configured issuer and the project in their audience. Machine users —
  jiku-docs and every connector included — must request the project audience, and an identity token
  is no longer accepted as an access token.
- **Roles (#627, #628, #629).** An `external-user` gets 403 `access_denied` on the team's reads and
  writes; a client user reads and writes only what the portal shows.
- **Uploads (#631).** A signed upload `PUT` must carry exactly the declared size and type; `.svg` is
  no longer accepted.
- **Variables.** `IDENTITY_ISSUER` is required by the api; `JIKU_TIME_ZONE` is new and an invalid
  value stops api, core and web; `LOG_ACCESS_TOKEN`, `AUTH_BYPASS`, `DEV_USER_ID` and
  `KEY_SYNC_ATTEMPS` are gone.

Contracts at this release: api 2.7.1, core commands 1.4.1, core queries 1.1.0, core events 1.0.0,
modules 1.0.0 (`_jflow/apis/`).

### Added

- **Per-identity key-value space for connectors (`JIKU_KV`).** `internal-app` and `docs` can use
  the jiku SDKs' key-value space (jiku-go `Client.KV`, jiku-ts `client.kv()`), which
  jiku-email-tickets needs to start. Each identity reads and writes **only its own keys**
  (`<instance>.<user id>.>`); persons get no access. The new `deploy/nats/create-kv-space.sh`
  creates the bucket and `local.sh up` runs it. **On a server, run it once** before deploying a
  connector that uses the space:
  `cd nats && NATS_DOCKER_NETWORK=jiku_jiku-bus ./create-kv-space.sh`, then restart the
  auth-callout so it reads the new templates.
- **Team time zone, `JIKU_TIME_ZONE` (#704, #708).** Every «today» of the product is counted in the
  team's time zone instead of the server's (UTC) or the browser's: the hours load window, the last 7
  days of the time-entry targets, the 10 days to delete an absence, the current month of «Tareas por
  proyecto», the current week of «Asignación de Tiempo», the day selector of «Horas Trabajadas», the
  periods of «Visualización de Horas», task deadlines and the creation date of a new requirement.
  Before, between 21:00 and 24:00 in Buenos Aires the hours load accepted tomorrow's date and refused
  the oldest day of the window. Default `America/Argentina/Buenos_Aires`.
- **Resolving or cancelling a requirement with open tasks asks how to go on (#357).** In the internal
  web and in the portal the state change shows how many open tasks the requirement has and offers
  «Cerrar tareas y continuar» or «Cancelar». The requirement `PATCH` of both apis accepts
  `closeOpenTasks`, and answers 409 with `openTasks` without it; core's `requirements.{id}.edit` and
  `requirements.{id}.resolve` refuse with `requirement_has_open_tasks` unless `closeOpenTasks` is
  true, which closes the open tasks in the same transaction. No task can be created in, or moved
  to, a resolved or cancelled requirement (`requirement_closed`). Applies to every caller,
  connectors included.
- **A new installation no longer needs a database dump (#621).** `npm run upgrade-db`, which the api
  runs at startup, first applies `services/api/db-upgrade/baseline.js`: on an empty database it
  creates the schema and records the migrations it already contains; on a database that has the
  schema it does nothing. `DUMP_FILE` is now only for bringing existing data.
- **The week of «Asignación de Tiempo» carries each project's status and type (#704)**, so the
  screen opens faster with many projects. Compatible addition to the api contract.

### Changed

- **Repository layout (#621).** The services moved to `services/{api,core,web,opus-web}/`, and the
  repository adopted jiku flow: the product definition and the contracts live in `_jflow/`, the
  checks run through `make`, and the previous methodology's documents were removed from `docs/`.
  The images keep their names; `release.yml` builds them from the new paths.
- **«Asignación de Tiempo» (#704, #106).** A week saved with every cell at 0 saves as no
  allocations and is not preloaded. The preload of the previous week only fills a week known to be
  empty: before, its notice could stay over a week that had its own allocations.
- **An unknown api route answers 404 `not_found` with the api's error shape (#677)**, instead of
  Express's HTML page.
- **A tag in the requirements filter without `:` or with an empty key is 400 `invalid_fields`
  (#632).**

### Removed

- **`AUTH_BYPASS` and `DEV_USER_ID` (#665).** The api always validates the token; it does not start
  without `IDENTITY_URL`. The variables are ignored if still set.
- **`KEY_SYNC_ATTEMPS` (#635).** See _Security_.
- **`LOG_ACCESS_TOKEN` (#633).** See _Security_.

### Fixed

- **Connectors can acknowledge the events they consume (#775).** The `internal-app` role could
  create durable consumers on `JIKU_EVENTS` and `JIKU_DOCS_EVENTS` but not acknowledge their
  messages: the bus refused every ack (a `Publish Violation` in the NATS server log, nothing in the
  connector) and the consumer redelivered the same events forever. A durable consumer per
  connector, as the events contract recommends, now works and resumes where it left off. The
  jiku-docs indexer also stops depending on a 45-second reply window: an event it took longer to
  index was never acknowledged and was redelivered in a loop.
- **«Cerrar sesión» could be undone by a session read in flight (#701, #703).** A read of the
  session answered just after the logout wrote the session cookie back and the person was signed in
  again. Both frontends now drop that renewal.
- **A task edit could deadlock with a requirement resolution (#709)**, and recorded a stale
  previous state. The edit now locks the requirement and the task in the same order as a resolution.
- **The portal offers exactly the file types the server accepts (#670, #706):** `.ppt` / `.pptx` are
  no longer offered, and `.txt` / `.csv` (also as `application/vnd.ms-excel`, as Windows reports
  them) are.
- **The portal answers a document the docs module refuses (`permission_denied`) as one that does
  not exist, 404 (#683)**, and a document not found with the api's fixed text (#636).
- **A new installation built from the baseline had no «horas por día» (#704)**, so «Asignación de
  Tiempo» could not load. Migration `20261202_01_seed_hours_per_day` inserts it (6) only when missing.
- Attachment sizes under 1 KB show in bytes instead of «0 KB», and just under 1 MB as «1.0 MB»
  (#672). Relative «hace …» times no longer break the page's hydration when the minute changes
  (#668). «Acceso no autorizado» fits a 390 px screen (#687).

### Security

- **The api and the bus only accept tokens of the product's project (#626).** Before, the api
  checked only the token's signature and read the instance-wide roles claim, and the auth-callout
  did not check the audience: a user of another project or organization of the same Zitadel
  instance with a role of the same name (`admin`, `user`) got in with that role. Now every token,
  person or machine, must carry the configured issuer (`IDENTITY_ISSUER`) and the product's project
  (`ZITADEL_PROJECT_ID` = `GESTION_ZITADEL_PROJECT_ID`) in its audience, and roles come only from
  that project's claim. A token that fails gets the usual 401 `unauthorized`; the api log says why.
  **Breaks** any HTTP caller of the api, or bus client, whose machine token does not ask for the
  project audience. The api contract moves to 2.0.0.
- **The api refuses an identity token used as an access token (#688).** The person's identity token
  has the same issuer, signature, audience and roles as the access token. The api now requires the
  token id (`jti`) Zitadel puts in every access token and refuses tokens carrying `nonce`,
  `at_hash` or `c_hash`, with 401 `unauthorized`. **Breaks** any caller that sent an identity token.
- **Client users reach only what the portal shows (#627, #628, #629).** Without the `user` or `admin`
  role, the team api answers 403 `access_denied` to listing and reading clients, projects, persons,
  unworked times and tasks, and to every write (clients, projects, requirements, tasks, comments,
  attachments, worked and unworked times, the weekly assignment). For an `external-user`, the
  attachment routes and core's download gate and file queries reach only the project, public
  requirements and their public comments. Over the bus, core rejects a client caller's
  `requirements.new` with an internal state, internal visibility, responsible persons, tags, scope,
  technical solution or acceptance criteria (`access_denied`), or a subscriber without permission
  on the project (`no_permission`, a new error code mapped to 403); `requirements.{id}.comment`
  rejects an internal comment or one on an internal requirement. **Breaks** any `external-user`
  caller that relied on the team routes.
- **SQL injection in the requirements tag filter (#632).** The tag filter of `GET /requirements`
  pasted key and value into the SQL text; it is now passed as a bound value.
- **The person's access token no longer reaches the browser (#630).** It stays in the encrypted
  session cookie and only the frontends' servers read it. Sessions opened before the upgrade keep
  working.
- **Route ids can no longer redirect a request to another api route (#634).** An id with `#`, `?`,
  `../` or its encoded forms took the request, with the person's token, to another route of the api.
  Both frontends now encode each id as a single path segment and refuse dot segments.
- **Uploads are capped for real, SVG is out and only safe types open in the browser (#631).** The
  signed upload link now signs the declared size and MIME type: the storage refuses a `PUT` of
  another size or type (403) or without a size, chunked (411), and stores nothing. Before, only the
  declared size was checked, so a file of any size could be uploaded. `.svg` / `image/svg+xml` are no
  longer accepted (an SVG can carry scripts that ran when opened from the bucket), and `.md` /
  `text/markdown` are. Only JPEG, PNG, GIF and WebP images, PDFs and text files (txt, csv, md) are
  served to open in the browser; any other type — including SVGs already uploaded — is always
  downloaded, whether asked through the api or the bus. When the browser does not report a file's
  type, the internal web and the portal deduce it from the extension.
- **The identity provider's keys are downloaded at most once every 30 s per replica (#635).** A
  token with an unknown key id made the api download them up to `KEY_SYNC_ATTEMPS` times,
  unauthenticated, and without the variable it refused every token. Now concurrent requests wait
  for one download, which times out after 5 s; a failure keeps the previous keys, which expire 10
  minutes after the last successful download.
- **The internal web no longer writes the person's access token to its logs (#633).** The debugging
  variable `LOG_ACCESS_TOKEN` is gone: with it set to `true`, web printed the full access token of
  everyone who signed in.
- **The bus tools keep tokens off the command line (#637).** `deploy/bus-inspect.sh` and
  `deploy/zitadel-token.sh` passed the access token and the signed assertion as arguments, readable
  by any user of the machine through `ps`; they now go through the environment and stdin.
- **«Cerrar sesión» also ends the session in Zitadel (#638).** Before, it deleted only the
  frontend's session and the Zitadel session stayed alive: on a shared computer the next sign-in
  went straight in without asking for credentials, and an account sent to «Acceso no autorizado»
  could not sign in with another one. Now web and opus-web delete their session and send the
  browser to Zitadel's end session, which comes back to the same frontend's login page. The
  identity token is now kept in the encrypted session cookie for that purpose (never in the
  session the browser reads) and is posted to Zitadel in a form body, never in a URL. Sessions
  opened before the upgrade end the Zitadel session naming only the application. Logging out of
  one frontend does not close a session already open in the other, and the access token is not
  revoked: it stays valid until it expires.

### Notes for existing installations

- **Check every machine user before upgrading: it must ask for the project audience** with the
  scope `urn:zitadel:iam:org:project:id:{GESTION_ZITADEL_PROJECT_ID}:aud`. `@jiku/zitadel-auth`
  (api, core) already does it when `ZITADEL_PROJECT_ID` is set. **jiku-docs and every connector have
  to request it too**, or the bus refuses their connection and the api answers them 401.
- **`IDENTITY_ISSUER` is now required by the api** (it was already in `deploy/.env.dist` for the
  frontends): the instance's public issuer, exactly as in the tokens' `iss`. The api does not start
  without it, nor without `GESTION_ZITADEL_PROJECT_ID`; the error names the missing variable.
- **`IDENTITY_PROJECT_ID` and `GESTION_ZITADEL_PROJECT_ID` must be the same project.** If they differ,
  the frontends' tokens lack the audience the api requires and every operation answers 401.
- **Auth-callout 1.1.0** (`AUTH_CALLOUT_VERSION=1.1.0`), with `CALLOUT_ZITADEL_REQUIRE_PROJECT_AUDIENCE=true`
  set by the composes. Its image must be published on Docker Hub before deploying.
- **Restart the auth-callout (#775)** so it reads the new templates: connectors get the ack and
  `JIKU_KV` permissions on their next connection. A connector that moved to an ephemeral consumer
  to work around it (jiku-github-sync: `SYNC_EVENTS_DURABLE` empty) can go back to a durable one.
- **Set `JIKU_TIME_ZONE` in `deploy/.env` (#704, #708)** if the team is not in
  `America/Argentina/Buenos_Aires`. It must be an IANA zone name: a UTC offset or any other value
  **stops api, core and web at startup**, naming the variable.
- **Remove `LOG_ACCESS_TOKEN`, `AUTH_BYPASS`, `DEV_USER_ID` and `KEY_SYNC_ATTEMPS`** from your
  environment: they have no effect now.
- **Register the login pages as Post Logout URIs of the frontends' Zitadel application (#638)**:
  `https://<DOMAIN>/login` and `https://<OPUS_DOMAIN>/login`. Without them, «Cerrar sesión» ends
  the Zitadel session but Zitadel does not return to the application. `AUTH_URL` (web) and
  `NEXTAUTH_URL` (opus-web) must be the public URL of each frontend: the logout returns there and
  is only accepted when requested from that origin.
- **Connectors that upload through `files.request-upload` must `PUT` exactly the declared bytes
  with the declared `Content-Type` (#631)**, and send a `Content-Length` (no chunked transfer):
  anything else now gets 403/411 from the storage. Links signed before the upgrade accept any size
  until they expire (`upload-url-ttl-seconds`).
- **Connectors that resolve or cancel requirements (#357)** now get `requirement_has_open_tasks`
  when the requirement has open tasks: send `closeOpenTasks: true` to close them, or close them
  first. Creating or moving a task into a closed requirement gets `requirement_closed`.
- **Two migrations, neither destructive.** `20261129_01` edits `file-allowed-extensions` and
  `file-allowed-mime-types` (#631): it removes `.svg` / `image/svg+xml` and adds `.md` /
  `text/markdown`, keeping the rest of each list as configured; a missing row is not created. SVGs
  already uploaded stay in the bucket and are now downloaded instead of opened.
  `20261202_01` inserts «horas por día» (6) only when the row is missing (#704).
- **Run `create-kv-space.sh` once** before deploying a connector that uses `JIKU_KV` (see _Added_).

## [1.7.0] - 2026-10-27

### Added

- **Optional documentation module, jiku-docs (REQ-016, REQ-019, REQ-021).** Jiku can talk to an
  external documentation service, jiku-docs, which lives in its own repository. It is **optional**:
  without it Jiku works exactly as before and neither frontend shows anything about documents. The
  design is in [ADR-015](docs/adrs/ADR-015-modulos-opcionales-del-bus.md).
  - **Discovery by registry.** Each module registers itself in the new `JIKU_MODULES` KV bucket
    (contract: `docs/apis/jiku-modules.yaml`); the api watches it and reports the state through
    `GET /api/modules` and `GET /api/opus/modules`. The api **reads documentation over the bus**,
    the second exception to ADR-001.
  - **30 new HTTP operations, all additive**, tagged `x-jiku-module: docs` in `docs/apis/api.yaml`
    (92 in total): the module state, the internal `/api/docs/*` routes (documents, search with list
    filters, versions, lock, attachments, relations to clients/projects/requirements/tasks and their
    suggestions, topics, shared links), three read-only portal routes `/api/opus/docs/*` that only
    ever serve `public` documents, and two public routes `GET /p/docs/*`.
  - **`GET /p/docs/*` is the only route exempt from authentication.** Its own controls: it answers
    only on an exclusive host (`DOCS_PUBLIC_DOMAIN`, 404 on any other), 60 requests/min/IP, a
    256-bit token validated by jiku-docs, an indistinguishable 404 for any invalid link, and
    read-only headers (CSP, `noindex`, `no-store`).
  - **web:** documentation panel, viewer, history, editor with lock and attachments, search without
    folders, sharing, and Documentation cards on project, requirement and task.
  - **opus-web:** the client's public documents, with links between documents rendered as text and a
    "no access" notice distinct from "module down".
  - Every call to jiku-docs on behalf of a person carries the full `actor` (`id`, `roles`, and
    `name`/`username`/`email` when the token has them), the same one core receives.
- **New bus role `docs`** in the auth-callout (`rules.yaml`, `templates/docs.yaml`), and core accepts
  `docs` in `SERVICE_ROLES`.
- **`@jiku/nats-protocol`:** `MODULES_BUCKET`, `ModuleRecord`, `moduleCommandSubject`,
  `moduleQuerySubject`, `modulePingSubject` and `generateUlid` (moved from core, implementation
  unchanged).
- **`users.list` exposes `roles` and `identityType` to the `connector` class only**
  (`includableByClass` in `docs/apis/core-queries.yaml`). For `internal` and `external` callers they
  still do not exist (`invalid_fields`, indistinguishable from an unknown name), and for no class
  are they filterable, sortable or searchable.
- **`GET /api/projects` includes each project's `client`** (`id` and `name`, `null` without client).
- **Two optional variables:** `DOCS_PUBLIC_DOMAIN` and `API_TRUST_PROXY`. See the notes below.

### Changed

- **A body over the size limit answers `413` in JSON** (`code: payload_too_large`) on every route,
  instead of the HTML page Express produced. The limit stays at 100 kb, except `POST`/`PUT` under
  `/api/docs`, which accept 768 KiB.
- **CORS headers are only sent under `/api`**, so the HTML of a shared link cannot be read by script
  from another origin. Nothing under `/api` changes, preflight and 401s included.
- **`PUT` is covered by the global authentication**, like the other four methods; the one existing
  `PUT` (`/api/week-assigned-times`) already authenticated, so its behaviour is unchanged.
- **core logs the normal path of a connector at `debug`** instead of `warn` (`callerClass` in
  `CommandContext`), so a `warn` means something actually anomalous.

### Fixed

- **web:** each editable pill on the requirement detail announces its own attribute to screen
  readers, and the task list no longer shows absurd due dates for an invalid finish date.
- **opus-web:** a requirement that is internal or not accessible shows a clear "not available"
  notice with a way back to the board, instead of a generic error with a "Retry" that can never
  succeed.

### Notes for existing installations

The documentation module is optional. An installation that does not run jiku-docs only needs the
`JIKU_MODULES` bucket and the auth-callout update; nothing breaks without the module.

- **Create the `JIKU_MODULES` KV bucket.** Run `deploy/nats/create-modules-kv.sh` (idempotent;
  needs `nsc`, `docker`, the credentials from `bootstrap.sh` and JetStream enabled in the account).
  Without it the api logs an error and retries every 30 seconds, and the module reports as not
  installed. `./local.sh up` creates it, and therefore **now requires `nsc`**; `./local.sh down -v`
  deletes it.
- **Update and restart the auth-callout.** New `docs` rule, which **must sit above
  `internal-app`**, new `templates/docs.yaml`, and widened `connector` and `person-*` templates. If
  the rule ends up below `internal-app`, the jiku-docs machine user is matched as `internal-app` and
  the module cannot connect.
- **Wider `internal-app` scope.** Because `connector.yaml` was widened, every `internal-app` machine
  user can now call jiku-docs, which treats it as the `service` class and lets it read all
  documentation. Every `internal-app` identity can also read everyone's `roles` through
  `users.list`.
- **Only if you install jiku-docs:**
  - **jiku-docs 1.3.0 or later is required.** There is no runtime check: an older jiku-docs answers
    `invalid_fields` (400) to the full `actor` and to the new list filters, and documentation stops
    working in web and opus-web.
  - Create the `docs` role in the roles project (`GESTION_ZITADEL_PROJECT_ID`) and the jiku-docs
    machine user carrying both `internal-app` and `docs`, with Access Token Type JWT.
  - **Deploy core before jiku-docs connects.** An older core drops the machine user's
    authentication event.
  - The bus policy is literal: it authorizes `jiku-docs-commands` and `jiku-docs-queries` only. A
    module registered under another `serviceName` is rejected.
- **Optional variables, empty by default:**
  - `DOCS_PUBLIC_DOMAIN` — bare host for shared links, **distinct from** `api.<DOMAIN>`, `DOMAIN`
    and `OPUS_DOMAIN`. Create the DNS record **before** setting it: the api certificate becomes a
    single one for both hosts, so a host that does not resolve also breaks the api certificate's
    issuance and renewal. Empty turns shared links off. `JIKU_PUBLIC_URL` is derived from it by the
    composes (do not set it) and must match the one configured in jiku-docs.
  - `API_TRUST_PROXY` — proxy hops in front of the api for the `/p/docs/*` rate limit; defaults to
    `1` in the production compose. A malformed value stops the api at startup.
- **Clients outside `/api` relying on CORS** stop receiving those headers.
- No database migrations.

## [1.6.0] - 2026-09-25

### Changed

- **Faster reads over the bus.** Measured locally end to end, alternating the old and new builds
  with instrumentation off: the median query of the 38-scenario benchmark is **~20 % faster**,
  every one of them improves (from −6 % to −72 %), and throughput under 20 concurrent requests on
  the heaviest page goes from 69 to 87 req/s. What changed in `core`:
  - collection includes run in parallel instead of one after another, and so does the `COUNT` of
    `count: true` with the page query;
  - `timestamptz` values are read straight into the ISO string the bus already returned, without
    building and re-serialising a `Date` — the output is byte for byte the same;
  - read queries are parameterised (`IN (…)` lists become `= ANY($n)`) and prepared with a name,
    so PostgreSQL can reuse their plans (`plan_cache_mode` stays `auto`);
  - the caller's roles are read with a plain `SELECT` instead of through the ORM. Still one
    lookup per request and **no cache** (CA-17 of S-023 is unchanged).
- **A number on a text filter now matches nothing instead of failing.** For example
  `attachments.list` with `filter: { checksum: 12345 }` used to answer `internal_error`, because
  the value reached PostgreSQL as an integer literal compared against `varchar`. Values now travel
  as parameters typed by their column, so the answer is `items: []`, which is what CA-16 of S-061
  specifies. The test had been adjusted to the old answer because the engine could not meet the
  criterion; it now asserts the specified one.

### Added

- **Indexes for the default sort of unfiltered lists** (`20260923_01`): `worked_times (date DESC,
  id DESC)`, `objectives (created_at DESC, id DESC)` and `people_objectives (objective_id)`. An
  unfiltered `worked-times.list` used to sort the whole table to return 50 rows.
- **Trigram indexes for the `q` search of tasks** (`20260923_02`), on `objectives.title` and
  `objectives.description`, with the `pg_trgm` extension. `tasks.list` with `q` is about 60 %
  faster.
- **`POSTGRESQL_READ_RANDOM_PAGE_COST`** (default `1.1`), applied only to `core`'s read-only
  sessions. With PostgreSQL's default of `4` the planner ignores the trigram indexes. Raise it
  only if the database runs on spinning disks.
- **Per-request timing in `core`, off by default.** `QUERY_TIMING=true` logs one `[timing]` line
  per bus request and returns the breakdown in a `Jiku-Timing` reply header; the reply body does
  not change. `QUERY_TIMING_SQL` and `QUERY_TIMING_LOOP_MS` refine it. It costs about 12 % of
  latency while on, so it is a diagnostic tool, not something to leave enabled.

### Notes for existing installations

- **Both migrations run on api startup and are additive.** `20260923_02` runs
  `CREATE EXTENSION IF NOT EXISTS pg_trgm`, which needs the database owner — the migration user
  already is. `pg_trgm` is a trusted extension since PostgreSQL 13, so no superuser is required.
- **Read queries now use named prepared statements**, which do not work through PgBouncer in
  transaction pooling mode. Jiku's own composes connect directly to PostgreSQL; an installation
  that puts PgBouncer in front of `core` has to use session pooling.

## [1.5.0] - 2026-09-21

### Added

- **Email notifications (REQ-015).** Jiku sends email again, on four events: a requirement is
  created, a public comment lands on a public requirement, a requirement is resolved, and a
  requirement is reopened. A command does not send anything — it **declares** what should be
  notified in the new optional `Reply.notifications`, and core resolves recipients, applies the
  filtering rules and writes one `notification_outbox` row per recipient **inside the command's
  own transaction**. That is the guarantee the feature is built on: if the command committed the
  mail exists, and if it rolled back no ghost mail survives. Delivery is a separate periodic
  process, so an unreachable SMTP server never fails a write.
- **Periodic delivery process in `core`.** A chained-`setTimeout` worker claims a batch with
  `FOR UPDATE SKIP LOCKED`, renders the templates, sends over SMTP, and marks each row. Failures
  get exponential backoff and are discarded after `notification-max-attempts`. It starts and
  stops with the service, and the stop waits for the cycle in flight. Tuned at runtime by three
  `system_settings` keys, read fresh every cycle with no cache:
  `notification-dispatch-interval-seconds` (`60`), `notification-batch-size` (`50`) and
  `notification-max-attempts` (`5`).
- **Five `SMTP_*` variables** — `SMTP_HOST`, `SMTP_PORT` (defaults to `587`), `SMTP_USER`,
  `SMTP_PASSWORD` and `SMTP_FROM`. This is the first outbound network dependency `core` has ever
  had: everything else it talks to is on the internal network. Read **lazily**, at the first
  cycle that has something to send, with no startup assert — a misconfigured SMTP server leaves
  rows `pending` with `last_error`, which is noisy and recoverable, so it does not justify
  refusing to boot.
- **`OPUS_URL` in `core`** — the absolute base of the client portal, used to build a
  notification's link when it is enqueued. **Required, with no default, asserted at startup.**
  See the notes below.
- **`notification_outbox` table**, with a **partial** index on `(next_attempt_at, id)` scoped to
  `WHERE status = 'pending'`, so its size tracks the pending queue and not the historical total.
  `type` and `status` are `VARCHAR` and not native `ENUM`, so a future notification type is a new
  row in a code registry rather than an `ALTER TYPE`. There is deliberately no uniqueness
  constraint beyond the primary key: delivery is at-least-once by design, and a unique constraint
  on the natural key would break the legitimate case of two consecutive comments from the same
  author.
- **`subscriberUserIds` on requirement creation**, over HTTP (`POST /requirements` and the
  portal's route) and over the bus (`requirements.new`). Optional and additive: a client that
  does not send it behaves exactly as before. Core validates each id, deduplicates, and inserts
  the subscriptions **in the same transaction as the requirement**.
- **`checksum` on the `attachments` query** — includable and filterable (S-061), so a consumer
  can deduplicate against existing links in a single query by combining it with `uploadedBy`. It
  is not in the base field set, because no screen needs it and it makes every response bigger.
  **It is declared by whoever uploads and verified by nobody**: it is not an integrity guarantee
  about the bytes.

### Changed

- **`GET /requirements/report` now embeds `creator`.** It was the only requirement route that did
  not, which is why the report's "Created by" column — and its CSV export — printed the author's
  Zitadel id instead of their name. The raw `createdBy` is still there. `creator` is optional on
  the `web` side, so the two services do not have to be deployed together.
- **The client portal creates a requirement and its subscriptions in one command.** It used to
  publish `requirements.new` and then one `requirements.{id}.subscriptors.new` per subscriber; if
  one of those failed, the requirement was left created and with no subscribers. Atomicity now
  comes from core's transaction. The creator is still always subscribed.
- **`OPUS_DOMAIN` is now the single declaration of the portal's host.** `OPUS_URL` was removed
  from `deploy/.env.dist`: each compose derives it — `https://${OPUS_DOMAIN}` in production, a
  fixed localhost port in dev and local, where there is no ingress. Two variables holding the
  same domain written twice was an invitation to let them drift apart.
- **The four email templates share one layout**, with the Jiku design: night-blue header with the
  wordmark as text, section label, large title, action button and an automatic-mail footer. No
  remote logo and no unsubscribe or preferences links, deliberately: an image would need hosting
  and a new environment variable, and neither of those routes exists in the product yet. The
  plain-text body is unchanged.

### Removed

- **The three unused tables from the removed mail feature are gone.**
  `objective_mail_threads`, `requirement_mail_threads` and `inbound_mail_threads`, together with
  the two indexes of the latter (`uk_inbound_mail_threads_message_id`,
  `idx_inbound_mail_threads_requirement_id`), are dropped by this release's migration. Their
  three models left `@jiku/models` with them.

### Fixed

- **A task's responsible people never came back through `include`.** `tasks.list` and `tasks.get`
  with `include: ['responsiblePersons']` returned `[]` for every task, including those that did
  have them, while the `responsiblePersonId` filter found the very same task — two reads
  contradicting each other about the same data. The query spec filtered the relation on
  `r.active = true`, but no command ever writes `people_objectives.active`, so it stays `NULL`,
  and in PostgreSQL `NULL = true` is `NULL`, not `false`: the predicate discarded every row.
  **This was not cosmetic.** Because `responsiblePersonIds` replaces the whole list on write, the
  read-add-rewrite procedure for adding one responsible person read `[]` and silently deleted
  whoever was there, leaving no trace in `activity`.
- **Resolving an issue took two clicks.** The first submit failed with "Se requiere tipo y
  conclusión" even with every field filled, and the second worked without a reload. `handleResolve`
  fired one PATCH per changed resolution field plus one for `state`, all in parallel and unawaited;
  core resolves the validation as `payload.resolutionType ?? requirement.resolutionType`, so if the
  `state` PATCH — which did not carry the fields — arrived before the others committed, it read an
  empty row and answered `RESOLUTION_REQUIRED`. The transition and the fields now travel in a single
  payload. "Guardar" had the same latent shape and was collapsed too.
- **The requirement selector in a task only offered the 20 most recent.** `objectives/new` and
  `objectives/edit` called `useRequirements` without `limit`, so the api applied its default of
  20 and a project with more requirements silently lost the oldest ones.
- **The `InputMultipleSelect` menu was unreadable in dark mode.** react-select's menu declared no
  `backgroundColor` and fell back to the library's hardcoded white, while the options used
  `--text-primary` — near-white in dark mode. Only the focused option resolved correctly.
- **The client portal used a random UUID as the session id.** NextAuth v5 discards the `id`
  returned by `profile()` and replaces it with a `crypto.randomUUID()`, but the api looks users up
  in `users` by their Zitadel `sub`: every subscription answered `404 user_not_found`, and
  `isSubscribed` could never be true, so the unsubscribe button was unreachable. The `sub` is now
  recovered from `account.providerAccountId`.
- **Notification links opened on a 404.** The link was built as `${OPUS_URL}/requirements/${id}`,
  a route that does not exist in the portal — its only requirement route is nested under the
  project. It now carries the project segment, taken from data that already travelled in the
  declaration.

### Notes for existing installations

- **`core` will not start without `OPUS_URL`.** It is the absolute base of the client portal
  **with scheme** (for example `https://opus.example.com`), used to build the link in every
  notification. There is deliberately no default: any default would mail everyone a link to the
  wrong domain, and a broken link in an already-sent email cannot be fixed afterwards. If you
  deploy with the composes under `deploy/`, they derive it for you and there is nothing to do. **If
  you run `core` any other way, set it before deploying or the service will refuse to boot.**
- **`OPUS_DOMAIN` must be a bare host, with no scheme and no trailing slash** (`opus.example.com`).
  The production compose now interpolates it as `https://${OPUS_DOMAIN}`, so a value that already
  carries `https://` produces `https://https://…` in every link of every notification sent.
  `OPUS_URL` is no longer declared in `deploy/.env.dist`: remove it from your `.env` if you added
  it by hand.
- **Destructive migration.** `20260917_01_notification_outbox.js` drops `objective_mail_threads`,
  `requirement_mail_threads` and `inbound_mail_threads`. **Verify they hold no rows you care about
  before deploying.** The `down` recreates the three tables empty, so the schema is reversible but
  the data is not. The check is deliberately operational and outside the migration: a migration
  that skips itself depending on the data leaves two different schemas in two installations.
- **Fill in the five `SMTP_*` variables, or nothing gets delivered.** There is no startup assert:
  the service boots fine, enqueues rows normally, and every one of them stays `pending` with a
  `last_error`. `SMTP_PASSWORD` is a secret and ships blank.
- **The product sends email again, and to people who never opted in.** Every subscriber of a
  requirement now receives mail on creation, resolution, reopening, and on any public comment over
  a public requirement. Existing requirements already have subscribers, so the first deployment
  starts mailing them with no further action. Note the two visibility defaults run in opposite
  directions: a requirement defaults to `public`, a comment defaults to `internal`, so a comment
  posted without an explicit `visibilityLevel` notifies nobody. Editing a comment never notifies,
  by product decision.
- **New table `notification_outbox`** and three new `system_settings` keys —
  `notification-dispatch-interval-seconds`, `notification-batch-size` and
  `notification-max-attempts`, seeded with `60`, `50` and `5`. They are read fresh on every cycle,
  so changing one takes effect without a restart.
- **Client-portal sessions issued before this release keep the bad id** until each user logs in
  again. Their subscriptions will keep answering 404 until they do.

## [1.4.0] - 2026-09-14

`core` becomes a publisher for the first time. It emits 16 domain events over JetStream so an
external connector can react to what happens in the product without polling — the mechanism and
the contract that FG-2 (notifications) was blocked on. The connector itself is out of scope and
is built outside Jiku.

**This release is not a drop-in upgrade of the `core` image alone.** It carries two
incompatible changes that need action on an existing installation, both detailed under
*Notes for existing installations*:

- **`core` stops accepting v1 of the authentication event.** The auth-callout must be deployed
  **before** `core`. While the callout still emits v1, `core` discards every authentication
  event and `users` stops being refreshed — no new identities, no role changes — with no error
  surfaced to the user.
- **The bus authorization policy changed.** Two templates were removed (`api.yaml`,
  `observer.yaml`) along with the `external-publisher` and `bus-observer` roles, and
  `rules.yaml` lost its `type` and `service` fields.

The HTTP contract is untouched (the 61 routes are unchanged) and there are no database
migrations.

### Added

- **Domain events: `core` publishes what already happened.** A closed catalogue of **16 events**
  over requirements and tasks, produced by **12 commands**, published on the new subject family
  `{instance}.events.{version}.{entity}.{action}`. The full contract is
  [`docs/apis/core-events.yaml`](docs/apis/core-events.yaml). Each event is **self-contained**:
  it carries a `snapshot` of the resulting state and, where it applies, a `changes` with what
  moved, so a connector needs no follow-up query to notify. Every requirement event also carries
  the resolved subscriber list.

- **Emission happens after the commit, and never blocks the user.** The command *declares* its
  events; the dispatcher *emits* them, after `COMMIT` and before replying. A command has no way
  of knowing whether its write survives, so it is not the one to publish. If publication fails
  after a successful commit the reply is still `success` and the error is not propagated — the
  user's operation did happen — and the failure is logged to `stdout` at error level.

- **JetStream, and only for events.** First use of JetStream in the product: the `JIKU_EVENTS`
  stream, enabled in `nats-server.conf` with a named volume behind `store_dir`. Commands and
  queries stay request/reply **without** JetStream — they are separate planes over the same
  infrastructure, and [ADR-002](docs/adrs/) is not repealed.

- **Three provisioning scripts, so the infrastructure is reproducible rather than remembered.**
  `deploy/nats/create-events-stream.sh` creates and verifies the stream,
  `deploy/nats/enable-jetstream.sh` grants JetStream limits to an account that predates them,
  and `deploy/nats/events-test-consumer.sh` is a throwaway consumer for checking the plane end
  to end. `bootstrap.sh` covers a fresh installation on its own.

- **A connector permission template.** `deploy/nats/auth-callout/templates/connector.yaml`
  defines what an external consumer gets: both command and query planes, plus JetStream
  **scoped to `JIKU_EVENTS`** — never `$JS.API.>`, which is account-wide JetStream
  administration (deleting, purging or reconfiguring any stream). A test enforces that the
  connector carries only `STREAM.INFO` from the stream plane, nothing that mutates.

- **`deploy/nats/auth-callout/README.md`.** The bus authorization policy — who can publish and
  subscribe to what — written down in one place, including the failure modes of a missing
  permission. A missing `sub.allow` shows up as **the service restarting in a loop**, not as a
  clear error; a client that does not set `inboxPrefix` sees **a timeout**, not a permission
  error. Both send you looking in the wrong place.

- **`NATS_EVENTS_VERSION`** in `deploy/.env.dist`. Deliberately **independent** of
  `NATS_PROTOCOL_VERSION`: sharing one variable would drag the 23 commands into a `v2` of events
  they have nothing to do with. Its default lives in the code (`EVENTS_VERSION` of
  `@jiku/nats-protocol`); the line in `.env.dist` exists so the variable is declared where
  someone looks for it.

- **`Reply.events`**, optional and additive. `success()` and `failure()` keep producing an
  envelope without the key, so a reply without events travels **byte-for-byte** as it does
  today and the 23 commands are unchanged.

### Changed

- **`core` consumes v2 of the authentication event, and no longer accepts v1.** The callout's v2
  drops `identity_type` from the payload — that field reported the `type:` a rule declared in
  `rules.yaml`, not anything verified about the principal. The `users.identity_type` **column
  stays**: it is what keeps a service `Usuario` out of `people.list`. What changes is where the
  value comes from — it is now derived from `matched_role`, the role that actually won the rule,
  read from the token: `internal-app` and `core` yield `service`, everything else yields
  `person`. Same partition the derogated `type:` expressed, not a new classification. The
  `email` condition — required for a person, optional for a service user — now rests on that
  same role list, so the rule and the column cannot disagree. **Adding a service role to
  `rules.yaml` means adding it to `SERVICE_ROLES` too**, or that identity is mirrored as
  `person` with nothing failing; a test counts the list so the omission is visible.

- **The bus authorization policy was consolidated.** `api.yaml` is gone: the api is not a
  special case of the bus, it is the first connector, and it uses `connector.yaml` like any
  other. `observer.yaml` and the `bus-observer` role are gone — it listened to everything
  including `_INBOX.>` entire, which made it unsuitable anywhere but a development machine
  (`deploy/bus-inspect.sh` covers that locally). The `external-publisher` role is gone: it
  enumerated 9 write subjects for a channel that was never used and never existed in Zitadel.
  `rules.yaml` lost `type` and `service`, neither of which did anything observable.

- **Event wildcards always carry the version.** `{instance}.events.v1.>`, never
  `{instance}.events.>`, which would swallow `{instance}.events.auth` — a different publisher
  with different semantics, and a consumer would start receiving it without having asked. The
  same reason the `JIKU_EVENTS` stream subject carries the version. A test enforces it.

- **The actor's name is now filled in on every event, including the direct channel.** Events
  originating from `users` and those arriving over the direct channel both resolve the actor's
  name rather than leaving it empty.

- **`docs/apis/core.yaml` and `docs/apis/core-queries.yaml` record what an event is not.** An
  event's `snapshot` deliberately does **not** follow the query document's `base`/`includable`
  split: `description` always travels complete (it is truncatable in a query), and
  `totalMinutes` does not travel at all (it is a calculated value, not a column).

### Fixed

- **The resolution of a closed incident could not be edited.** Once an incident was closed the
  resolution fields were locked, so a correction to what was written at closing time was
  impossible without reopening it.

### Notes for existing installations

Four steps, and **the order of the first two matters**.

1. **Deploy the auth-callout first, before `core`.** `core` 1.4.0 only accepts **v2** of
   `{instance}.events.auth`. Deploying `core` while the callout still emits v1 leaves `core`
   discarding every authentication event: `users` stops being refreshed, new identities are not
   created and role changes never land. Nothing fails loudly — the events are simply dropped.
   The reverse order is safe: a v2-emitting callout with the old `core` is the same situation
   in the opposite direction and resolves as soon as `core` moves.

2. **Give the NATS account JetStream limits, and create the stream.** JetStream is new in this
   release and an account created by an earlier `bootstrap.sh` has no storage limits, so stream
   creation fails.

   ```sh
   deploy/nats/enable-jetstream.sh --operator-key <path-to-seed>   # only on an existing install
   deploy/nats/create-events-stream.sh
   ```

   `enable-jetstream.sh` **needs the operator's signing key**: JetStream limits live in the
   account JWT, and an account JWT is signed by the operator. `bootstrap.sh` generates that key
   into a throwaway store and discards it, so unless you kept the seed outside `creds/` the only
   other way is `bootstrap.sh --force`, which **reissues every credential** and requires
   redistributing them to `api`, `core` and the auth-callout. See
   [`deploy/nats/creds/README.md`](deploy/nats/creds/README.md) for the trade-off.
   A fresh installation needs neither script: `bootstrap.sh` does both.

3. **The `store_dir` needs a volume.** The three compose files mount a named volume for
   `/data/jetstream`. Without it JetStream lives on the container's ephemeral filesystem and
   `JIKU_EVENTS` **disappears on the next recreate, silently**. If you deploy from your own
   compose file, add the volume.

4. **Re-read the auth-callout templates if you customised them.** `templates/api.yaml` and
   `templates/observer.yaml` no longer exist, and `rules.yaml` no longer has `type` or
   `service`. A service that was carrying `external-publisher` or `bus-observer` will be
   **rejected at connection time** — there is no catch-all and no default permission. An api
   deployment pointing at `api.yaml` must point at `connector.yaml`. Consult
   [`deploy/nats/auth-callout/README.md`](deploy/nats/auth-callout/README.md) before changing
   anything there.

`NATS_EVENTS_VERSION` needs no action: it defaults to `v1` in the code, and the line in
`.env.dist` is a declaration, not a requirement.

## [1.3.2] - 2026-09-07

Frontend-only release. No change to the HTTP contract, the NATS protocol, the database schema
or the deployment configuration: only the `web` image needs to move.

### Fixed

- **Opening a task with comments broke the screen.** Any requirement carrying at least one
  comment threw `TypeError: e.getTime is not a function` and the whole detail view fell back to
  the route's "unexpected error" page. The api serializes dates as ISO strings
  (`createdAt: {type: string, format: date-time}`) while `web`'s hand-written domain types
  declared them as `Date`, so nothing caught it at compile time. The normalization now sits in
  the shared date utilities rather than on the one line that failed — the same latent pattern
  was present in five other places, and any caller forgetting a `new Date()` brought the view
  down again.

- **The date fields were not date fields.** `Input variant="date"` rendered `type="text"`: the
  calendar icon was decorative and opened nothing, not even the native picker, and the field
  accepted arbitrary text. Fixing the variant removed the reason for the exception that had kept
  six fields on a raw `<input type="date">`, so the product goes from three parallel mechanisms
  for entering a date down to one component covering all twelve form fields. Inline editing on a
  card (`FinishDateLabel`) deliberately stays on `react-datepicker`.

- **The date field drew two calendar icons.** Once the field became `type="date"` the browser
  added its own indicator next to the design system's, leaving two calendars in the same input —
  a grey one on the left that did nothing and a dark one on the right that worked — because ours
  is `pointer-events: none`. Ours was removed and the browser's kept, since that is the control
  that opens the picker. The magnifier on `search` is unaffected: no native control duplicates it.

- **Twelve selectors had no search box.** Of the 48 selectors in the service only 3 were
  `searchable`, and the ones missing it were precisely those whose options come from the api —
  projects, people, actors, requirements — the lists that grow as the product gets used. The
  worst was the hour-logging target selector: it merges projects, requirements and tasks into the
  longest list in the product, on the most frequently used screen, and its placeholder already
  read "Buscar proyecto, requisito o tarea…" over a menu that filtered nothing. The ~35 selectors
  backed by a fixed constant correctly remain without one.

### Changed

- **Domain date types now say what the api actually sends.** `Person`, `Client`, `Project`,
  `Objective`, `WorkedTime` and `ObjectiveActivity` declare their date fields as `string`, which
  made the compiler flag the 22 places where the value crossed from read to use without
  conversion. Presentation components that receive and format a date accept `Date | string`,
  because both kinds of caller are legitimate. Create/edit form state keeps `Date`, where the
  value is a real object from the date picker validated with `yup.date()`, and the conversion at
  that boundary is now explicit.

- **`searchable` is decided by where the options come from, not by how many there are.**
  Dynamic (mapped from the api) always carries it; fixed (a module constant) does not. Counting
  options describes whichever installation happens to be in front of you — a dynamic list with 8
  options today has 80 once the product is in use, and nobody revisits the selector. Web design
  system `4.0.0` → `4.2.0`.

## [1.3.1] - 2026-09-06

### Fixed

- **The client portal no longer serves internal requirements.** Requirements carry a
  `visibilityLevel` (`public` / `internal`), and `/api/opus/*` ignored it: an `internal`
  requirement was listed, opened, edited, commented and subscribed to from the portal. Only the
  *activity* of a requirement was being filtered. The trim now applies to the requirement itself
  across the surface, and **for every role** — `user` and `admin` included — because visibility
  is a property of the resource, not of the caller: the portal is the screen shared with the
  client. Blocked paths answer `404 requirement_not_found`, identical to a non-existent id, so
  the response does not confirm the requirement exists.

  `DELETE /api/opus/requirements/:reqid/subscriptors/:userId` is deliberately exempt: it only
  removes the caller's own subscription, and blocking it would strand whoever subscribed while
  the requirement was public.

### Notes for existing installations

- **Requirements marked `internal` disappear from the client portal.** The column defaults to
  `public`, so only requirements explicitly set to `internal` are affected. Measure before
  deploying:

  ```sql
  SELECT count(*) FROM requirements WHERE visibility_level = 'internal';
  ```

  If those requirements were visible to clients until now, they vanish from the listing without
  explanation, and a client holding a direct URL to one gets a `404`. No migration, no
  configuration change, and no effect on the internal frontend.

## [1.3.0] - 2026-09-06

Five requests. Comment editing moves onto the bus and reaches requirements for the first time,
the requirement state machine is deliberately taken back out of `core`, listings gain real
totals and multi-state filtering, and `web` is rebuilt on a tokenised Design System with a dark
theme.

**Backwards compatible, with two behavioural notes worth reading.** No endpoint changes its HTTP
status, and the one error-code string that changed had no consumers. But a rule that `1.2.0`
started enforcing server-side is now deliberately gone, and another was narrowed back — both are
in **Changed**, and neither is a bug.

### Added

- **Editing a requirement's comment.** `PATCH /api/requirements/{reqid}/comments/{cid}`, the
  endpoint that closes the long-standing asymmetry where only a task's comment could be edited.
  Author or `admin`, text and attachments together, and `fileIds` is the complete set that must
  end up linked — the same `syncFileLinks` semantics as `requirements.{id}.edit`.
- **Two new bus commands**, 21 → 23: `requirements.{id}.comment.{cid}.edit` and
  `tasks.{id}.comment.{cid}.edit`. Both join the shared role → method constant, which grows from
  18 to 20 enumerated commands for `admin` and `user`.
- **Two new error codes** in `@jiku/nats-protocol`: `comment_not_owned` (403 — not the author and
  not an `admin`) and `activity_not_editable` (400 — the activity exists but is not a `comment`).
- **`edited_at` / `edited_by` on both activity tables**, and an "edited" marker in the feed. The
  marker is shown on the internal frontend only, never on the portal, whatever the comment's
  visibility. Editing does not notify — there is no notification channel in the product.
- **Multi-state filtering on `GET /requirements`.** `state` now accepts a comma-separated list
  and returns requirements in **any** of them. The listing defaults to `planificacion`, `en_cola`,
  `desarrollo`, `revision`; clearing every state shows all of them rather than none.
- **Real totals on listings.** `count=true` on `GET /requirements` returns the number of matches
  instead of the page, so each tab's total is fetched rather than inferred from an incomplete
  page. `count` on `GET /objectives` existed in the code already and is now documented.
- **Hours per requirement, broken down by person.** `GET /requirements/{reqid}/worked-hours`
  gains `byPerson` — `[{ personId, firstName, lastName, minutes }]`, ordered by minutes
  descending — whose sum is exactly `totalMinutes`. Always present, `[]` when there are none.
  The breakdown is by `Person`, so it includes people who are disabled, discharged, or have no
  linked `User`. The response schema is now specified in the contract instead of `type: object`.
- **`include=totalMinutes` on `GET /requirements`**, opt-in, so the listing can render an hours
  column without one call per row. It costs two correlated subqueries per row and is not paid for
  unless asked; `count=true` ignores it. Same gradation as the includable field of the same name
  in the bus query contract.
- **A dark theme for the internal frontend**, with a selector in the sidebar and the choice
  remembered per browser. Contrast is now measured rather than assumed: the six state families
  are checked against WCAG AA on every test run.
- **A pagination window.** Long listings render at most 10 page numbers, centred on the current
  page, instead of one button per page.

### Changed

- **The requirement state sequence is no longer enforced (REQ-012).** `1.2.0` moved the
  `analisis → planificacion → en_cola → desarrollo → revision` table into `core` and enforced it
  for the first time; that is **deliberately derogated**. Any state is now reachable from any
  other, forward or backward, and `resuelto` / `cancelado` stop being terminal.
  `invalid_state_transition` **is no longer emitted** — it stays in the catalog without an
  emitter. This is a loosening: calls that used to fail with 400 now succeed. Anything that
  relied on the server to reject a backwards transition no longer has that guard.
- **Leaving `resuelto` clears the resolution.** Moving a requirement out of `resuelto` into a
  non-terminal state sets `resolutionType`, `resolutionConclusion` and `resolutionComment` to
  `null` in the same update — atomic by construction, not two writes.
- **Mandatory resolution type + conclusion is narrowed back to `incidencia` (REQ-012).** `1.2.0`
  had widened C-17 to every requirement type; for `funcionalidad`, `mejora` and `otro` both
  fields are optional again. `resolution_required` still answers 400, and `type` is still read
  from the stored row rather than the payload. Both `requirements.{id}.edit` and
  `requirements.{id}.resolve` share the one validator.
- **`finishedAt` is rewritten on every entry into `resuelto`**, so it reflects the last
  resolution. `scheduledAt`, `inProgressAt` and `inReviewAt` stay write-once — the asymmetry is
  intentional, now that a requirement can be resolved more than once.
- **`PATCH /api/objectives/{id}/comment/{cid}` publishes to the bus** instead of writing through
  the ORM, which was an undeclared fourth exception to ADR-001. Its `403` body code changes from
  `forbidden` to `comment_not_owned`; the HTTP status is unchanged, and neither frontend consumed
  the old string. It also accepts `fileIds` now, and `admin` may edit another author's comment.
- **`visibilityLevel` is immutable once a comment exists**, on both edit commands, and is
  rejected with `invalid_fields` if sent.
- **`web` runs on a three-tier token layer.** Colour, typography and spacing come from reference,
  semantic and component tokens instead of hardcoded values, and every screen was migrated onto a
  shared component set. The Design System is versioned separately and reached **4.0.0** — see
  [docs/design-system/web/CHANGELOG.md](docs/design-system/web/CHANGELOG.md).
- **The internal frontend is explicitly desktop-only**: the shell declares `min-width: 1400px`
  and scrolls horizontally below it. This replaces an `overflow-x: hidden` that silently clipped
  content and made it unreachable below roughly 900px. See
  [known-limitations.md](documentation/known-limitations.md).

### Fixed

- **Six state families failed WCAG AA contrast in dark mode**, between 1.38:1 and 3.98:1 against
  a 4.5:1 minimum. Dark tints had been derived without redeclaring each family's text colour, so
  every one kept its light-mode ink on a dark tint. Now 7.2:1 to 9.9:1, and asserted by a test.
  `--text-link` had the same problem (3.79:1) and moves to aqua green.
- **A global `span { font-size: 1.25rem }`** forced 20px on every `<span>` in the application,
  overriding what components declared by class — a state `Badge` rendered at 20px instead of 11px.
- **A global `td { max-width: 9.4rem }`** clipped every state pill in a table.
- **The project filter lost its search box** when it moved off `react-select`. `Select` gains an
  opt-in `searchable` with accent-insensitive matching, so `validacion` finds `Validación
  Fiscal`. Keyboard navigation operates on the visible options, not the unfiltered list.
- **The requirement stepper offers all seven states** and suggests the previous one on
  resolution, instead of only the next in a sequence that no longer exists.
- A button's loading spinner was invisible; `(editado)` did not match the size of the edit
  controls beside it; the rich-text editor did not focus when clicked anywhere but its text; the
  state filter overflowed its line and could not be ticked from the menu; the project detail
  rendered an empty stages section.

### Removed

- **`InputSelect`**, `core/src/commands/requirements/state-transitions.ts`, and two dead colour
  maps (`OBJECTIVE_STATE_COLORS`, `OBJECTIVE_AREA_COLORS`, `PROJECT_STATUS_COLORS`) that still
  declared the discontinued palette. A guard test keeps the old palette from re-entering.

### Notes for existing installations

- **One migration, `20260901_01_activity_edited_at_edited_by`.** Adds `edited_at` and `edited_by`
  to `requirement_activity` and `objective_activity`. Both columns are nullable with no default,
  so PostgreSQL only touches the catalog — no table rewrite, no long lock, no downtime. `NULL`
  means "never edited", which is correct for every pre-existing row; there is no backfill. The
  `down` drops all four columns in a transaction.
- **No environment variables were added, renamed or removed.** `deploy/.env.dist` is unchanged
  apart from the version defaults.
- **No changes to NATS roles or permissions.** The two new commands are covered by the existing
  `{instance}.{user_id}.jiku-commands.v1.>` publish permission, so no auth-callout template
  changes and no re-issued credentials.
- **Bus consumers:** the two new commands and two new error codes are additive. If you match on
  `invalid_state_transition` for requirements, note that it is no longer emitted — the code
  remains in the catalog, but nothing raises it.
- **HTTP consumers:** `state` on `GET /requirements` is a superset of what it accepted before, so
  `state=desarrollo` behaves exactly as it did. If you handled the `403` body code `forbidden`
  from `PATCH /api/objectives/{id}/comment/{cid}`, it is now `comment_not_owned`.

## [1.2.0] - 2026-08-27

One request, seven stories. `admin` and `user` gain write access to the bus, and every
business rule that gated a write — role, entity ownership, submission windows, the
requirement state machine, resolution requirements — moves into `core`, the only place
that now enforces any of it.

**Read the security and behaviour notes below even though this is a backwards-compatible
release.** No HTTP status or error code changes shape for a consumer that already mapped
them the way the two frontends do, but three rules start being enforced where they
previously were not, and `admin`/`user` gain real publish permission on the bus.

### Added

- **People publish commands.** `admin` and `user` connect to the bus with permission to
  publish on `{instance}.{user_id}.jiku-commands.v1.>`, not just to query. `external-user`
  is unaffected — still queries only, still only through the portal.
- **The identity envelope.** The `api` attaches `actor` — the caller's id and roles, plus
  name/username/email — to every command it publishes, built straight from the verified
  JWT claim. `core`'s dispatcher extracts it before validation; only
  `CORE_TRUSTED_PUBLISHER_ID` may send one.
- **`core` mirrors identity on every command, not only on the auth event.** With an
  `actor` present, `core` creates or updates the `users` row in its own transaction,
  before authorising. The mirror self-heals on first write, so a stale or missing row is
  no longer a way to get `401`.
- **Command 21: `week-assigned-times.replace`.** The weekly assignment grid was the one
  domain write still going straight to the ORM from the `api`; it is now a command like
  every other write, admin-only, and rejects past weeks.
- **The requirement state machine, enforced server-side for the first time.**
  `analisis → planificacion → en_cola → desarrollo → revision`, incidents skip
  `en_cola`. Both `requirements.{id}.edit` and `requirements.{id}.resolve` check it and
  return `invalid_state_transition` on a bad jump.
- **`access_denied`**, a new shared error code (403) distinguishing "you may not touch
  this entity" (`core`, entity/project-scoped) from `caller_not_authorized` ("your role
  does not enable this method", the role map). Both already mapped to 403 on the HTTP
  side, so no frontend changes.
- `core`'s role → command map now enumerates real methods for `admin` and `user` — 18
  shared commands, one admin-only, one envelope-only — instead of the empty list they
  carried while they had no write path at all.

### Changed

- **Every write rule the `api` used to enforce now lives in `core`.** Role checks,
  entity/project ownership, the worked-time submission window, charging hours to another
  person, task/requirement mutual exclusion, weekly-assignment past-week protection, and
  mandatory resolution type + conclusion — all removed from the `api`'s routes and
  applied once, in `core`, on every channel that reaches them.
- **`validateToken` no longer queries `users`.** `req.user` is built entirely from the
  verified JWT claim. The `401 user_not_found` response is gone from all 61 routes.
- **Resolution type + conclusion (C-17) now applies to every requirement type**, not only
  `incidencia`. The `api` enforced it for incidents alone; `core` enforces it uniformly
  on both `requirements.{id}.edit` and `requirements.{id}.resolve`.
- `worked-times.new`'s `personId` becomes optional in the bus contract — `core` resolves
  it from the actor's linked Person when absent. `unworked-times.new` keeps `personId`
  required; the asymmetry is intentional.
- Eight command schemas' `creator`/`editor`/`author`/`uploader` fields become optional —
  the effective actor is always resolved by `core`'s `resolveActor()`, never enforced by
  Joi presence, closing a gap where the `api` had to duplicate the same id in two places.

### Removed

- **`deploy/nats/auth-callout/templates/person.yaml`**, the single template shared by all
  three person roles. Replaced by `person-internal.yaml` (`admin`/`user`: queries and
  commands) and `person-external.yaml` (`external-user`: queries only, unchanged).
- The `api` middlewares that used to run these rules before delegating to `core`:
  `validateDateRange`, `validatePersonPermission`, `validateWeekNotPast`,
  `validateDeletePermission`, the `.oxor('objectiveId','requirementId')` check and
  `validateResolutionRules`. The transaction middlewares (`startTransaction`/
  `commitTransaction`) lose their only caller along with the ORM-based weekly-assignment
  write they wrapped.

### Fixed

- **Eight command schemas rejected a valid envelope-only payload.** `creator`/`editor`/
  `author` were still `required()` even when `actor` carried the same identity, forcing
  the `api` to send the id twice and risking a spurious `invalid_fields` on a mismatch.

### Security

- **`admin` and `user` gain publish permission on the bus.** This is the release's
  substantive security change (ADR-007): a person's own token now authorises writing to
  `jiku-commands`, not only reading from `jiku-queries`. It is deliberate and is enforced
  twice — once by the auth-callout template, once by `core`'s role → command map — but
  any installation that relied on "people can only read the bus" as a security boundary
  needs to re-examine that assumption before upgrading.

### Behaviour notes (no contract change, but observable)

- Resolving a non-`incidencia` requirement without a resolution type and conclusion now
  fails with `400 resolution_required`, where it previously succeeded.
- A requirement-state jump the `api` never validated (skipping `en_cola`, for instance)
  now fails with `400 invalid_state_transition`.
- When two rules fail on the same `worked-times`/`unworked-times` call, the error code
  returned can differ from before: the rules moved into `core` and are now evaluated in a
  different order. `docs/apis/api.yaml` marks each reordered case explicitly.

### Notes for existing installations

- **No new environment variables, no migrations.** `deploy/.env.dist` and
  `api/db-upgrade/migrations/` are both untouched by this release.
- **`admin` and `user` roles in Zitadel gain real write access to the bus** the moment
  this version is deployed — see *Security* above. If an operator's threat model assumed
  otherwise, that assumption needs revisiting before, not after, the upgrade.
- **Any local override of `deploy/nats/auth-callout/templates/person.yaml`** — outside a
  plain checkout of this repository — needs to move to `person-internal.yaml` /
  `person-external.yaml`. `rules.yaml` already points at the new names; a manual copy of
  the old template left in place is simply unused, not a conflict, but a manual rule that
  still references `person.yaml` by path will fail to resolve.
- `docs/apis/api.yaml` and `docs/apis/core.yaml` are the source of truth for the two
  contracts: where the code disagrees, the document wins.

## [1.1.0] - 2026-08-26

Six requests and twenty-eight stories. The file no longer travels through the `api`, and
the single NATS service `gestion` is replaced by two — `jiku-commands` for writes and
`jiku-queries` for reads.

**Read the two sections at the end before upgrading.** Several changes below are not
backwards compatible — the attachment upload body, `fileIds` in the domain commands, the
service rename, the removed public endpoint — and an installation that upgrades without
following *Notes for existing installations* will break.

### Added

- **Reading the product over the bus.** `jiku-queries` is a second micro service living in
  the same `core` process, with its own queue group, its own read-only database connection
  and its own timeout. Twenty-three endpoints over seventeen resources, with keyset
  pagination over opaque cursors, per-resource filters, `include` for related entities and
  field projection. `docs/apis/core-queries.yaml` is the contract, and `meta.describe`
  returns it as data, derived from the same specs that validate a request.
- **Direct-to-S3 upload from `web` and `opus-web`.** The browser asks the bus for an upload
  ticket, `PUT`s the byte straight to the bucket with a presigned URL and reports real
  progress. Neither the `api` nor NATS ever sees the file.
- **`GET /api/files/{id}/preview`** — previewing a file that is not linked to anything yet,
  which is the state both upload forms are in before the entity is saved.
- **`users.roles` and `users.identity_type`, mirrored from the bus.** `core` consumes the
  `{instance}.events.auth` event the auth-callout publishes on every successful
  authentication and creates or updates the row. Signing up needs no admin approval. The
  event travels over core NATS without JetStream: if the consumer is down the event is lost,
  and the identity is mirrored on its next connection.
- **Bus callers are authorised by role**, in both dispatchers. A role that does not list a
  method gets `caller_not_authorized`; a caller with no row in `users` gets `unknown_caller`.
  The `api` maps the first to 403.
- **People connect to the bus.** `templates/person.yaml` grants the three product roles
  (`admin`, `user`, `external-user`) queries only — not one write subject.
- `identityType` in the authorship payloads, and the badge both frontends render from it, so
  a row written by a service is not shown as if a person had written it. `roles` is not
  exposed in any HTTP response.
- **The bus is introspectable.** Both services register under the micro framework, so
  `nats micro info` and `nats micro stats` list their endpoints and report per-operation
  request counts and latency. `deploy/bus-inspect.sh` wraps the usual queries, and
  `SERVICE_VERSION` is what each service announces in discovery.
- `errorDetails` in the `Reply` envelope, plus `unknown_caller`, `query_timeout`,
  `invalid_cursor`, `comment_not_found` and `task_not_found` in the shared error catalogue.
  All of it additive: `failure()` gained an optional third parameter and no code was retired.
- **The `api` tells 503 from 504.** No subscriber on the subject is `service_unavailable` and
  the operation did not happen; a reply that did not arrive in time is `gateway_timeout` and
  it may have. The branch is chosen from the NATS client's signal, not from elapsed time.
- `tasks.new` and `tasks.{id}.edit` accept files; they did not before.
- Eighteen composite indexes for the keyset orderings (`20260824_02`), created
  `CONCURRENTLY`.
- MinIO in the local development stack, with the bucket created by `deploy/local.sh`.
- The engineering documentation is tracked under `docs/`: the PRD, thirteen ADRs, ten flows,
  three OpenAPI specs, the database schemas, and the requests and stories behind this
  release.

### Changed

- **A file is no longer an attachment.** The new `files` table holds the object — key,
  region, size, checksum, uploader, retention — and `attachments` holds only the link
  between a file and an entity. A file with no link is a valid state, which is what removed
  the five `*_draft` entity types and the re-anchoring they needed.
- **`POST /api/attachments` and `POST /api/opus/attachments` no longer take the file.** They
  take a JSON body of `fileName`, `mimeType`, `fileSize` and an optional `checksum`, and
  return an upload ticket. `entityType`, `entityId`, `description` and `files` are rejected
  with 400, and a `multipart/form-data` body is a 400 as well. One file per request: three
  files are three independent requests.
- **The six domain commands that receive files take `fileIds`, not `attachmentIds`**, and
  only accept a file the caller uploaded — `file_not_owned`, mapped to 403. A `fileId` that
  does not exist falls into `invalid_fields` (400); telling the two apart is deliberate.
  `attachmentScope` is gone with no replacement, and the ten-file cap moved from a `multer`
  transport limit to a domain rule in the bus contract.
- **Reads redirect instead of streaming.** The attachment routes authorise, resolve the
  file, ask `core` for a presigned URL and answer 302. The "stream under 15 MB, presign over
  it" branch is gone; there is one path for every size, and the `api` moves no bytes in
  either direction.
- **The NATS service `gestion` is now `jiku-commands`**, with `jiku-queries` alongside it in
  the third subject segment. The twenty existing commands are registered as micro endpoints
  with no change to their logic. `NATS_SERVICE_NAME` is replaced by `NATS_COMMAND_SERVICE`
  and `NATS_QUERY_SERVICE`; the observer template moved to `bus-observer`.
- **`core` owns the storage.** It is the only service with bucket credentials — it signs both
  the upload and the download URL — and the `STORAGE_S3_*` variables are no longer in the
  `api`'s environment in any compose file. That is an infrastructure guarantee, not a
  convention: the `api` cannot touch an object `core` did not sign for it.
- `internal-app` is the connector role, and it now authorises both planes in the role-to-method
  map. It previously authorised nothing, and the `api` passed only through the trusted-`sub`
  exemption — so a second identity carrying the role could connect and publish, and collected
  a `caller_not_authorized` on every method.
- The user-facing documentation moved from `docs/` to `documentation/`; `docs/` now holds the
  engineering documentation.
- Every push to `dev` publishes the four images tagged `dev`, plus an immutable
  `dev-<commit-sha>`.

### Removed

- **The public attachment endpoint.** `GET /api/opus/attachments/{id}/public` and the
  `GET /attachments/{id}/{fileName}` route in `opus-web` are both gone, together with the
  one entry in `api/config/public.ts`. It was the last surface in the product that could
  originate a download with no credential. The lists in that file are now empty and the
  mechanism is kept on purpose: declaring something public has to stay a one-line change in
  a file whose only job is to enumerate what is public.
- **The external-system integration (Jira).** The tables `external_integration_config`,
  `external_project` and `external_sync_event`, the nine `external_*` columns on tasks, their
  three Sequelize models and two never-taken branches in `web`. It was schema with no code;
  the capability is dropped from the product.
- **The `external-publisher` role**, its rule and its template. It enumerated nine write
  subjects and no queries for a channel that never existed in Zitadel, so the channel was
  never used and the two enumerations were dead configuration kept in sync by hand.
- `multer`, the `api`'s S3 client and `uuid`. The upload no longer buffers 10 MB × 10 files
  in the `api`'s memory.
- `SERVICE_NAME` and `subscriptionSubject()` from `@jiku/nats-protocol`, and the wildcard
  subscription they served.

### Fixed

- **A service identity could not be mirrored, which took down four things at once.** A
  Zitadel machine user has no email address, so with `users.email` `NOT NULL` the consumer
  discarded every service event with `"email" is required` — and with no row in `users` both
  bus gates rejected that identity. The column is now nullable, and the requirement is
  conditional: `core`'s schema still demands an email for a person, where a missing one means
  the publisher is misconfigured and that diagnosis is worth keeping.
- **File linking was broken against a migrated database.** The `Attachment` model still
  declared the ten columns migration `20260819_05` had dropped, and every link wrote them, so
  linking failed with `column "file_name" ... does not exist` and `GET /api/attachments` was
  broken by the same cause. The test suite could not catch it: it builds its schema with
  `sync()` from the model, so for the tests those columns existed. A test comparing the model
  against the columns the migrations leave behind is the guard that was missing.
- Three bugs that crossed the two id spaces — a file id used against the attachment route, a
  `file:` reference rendered as raw text, and an attachment marker saved with a file id.
  They were silent because the two spaces overlap: resolving a file id against the link route
  does not 404, it serves a different file.
- `files.{fileId}.request-download` no longer checks `byte_status`. `pending` meant both "the
  byte never arrived" and "not linked yet", which made a freshly uploaded file impossible to
  preview by construction.

### Notes for existing installations

- **This release contains a destructive migration.** `20260819_05_harden_attachments_schema`
  is a point of no return, and the procedure in
  `docs/changelog/2026-08-19-separacion-file-attachment.md` expects the four additive
  migrations before it to be deployed first, their seven counts read from the log, and the
  result accepted by a human. Both halves ship in this tag, so an installation with data
  should run the first four from a checkout without the fifth and only then move to `2.0.0`.
- **`CORE_TRUSTED_PUBLISHER_ID` is required and `core` will not start without it.** It is the
  `sub` of the `api`'s service user, and it is how `core` tells the `api`'s channel from any
  other publisher. Empty, every command would take the external branch and no user could
  link what they uploaded.
- **`NATS_SERVICE_NAME` is gone.** Set `NATS_COMMAND_SERVICE` and `NATS_QUERY_SERVICE`
  instead, and remember that changing either one is not enough on its own: the auth-callout
  authorises those names literally in `deploy/nats/auth-callout/templates/`. A mismatch still
  connects and then fails every publish with `Authorization Violation`.
- **`STORAGE_S3_ENDPOINT` is now the URL the signature is built from, and the signature ends
  up in the browser.** It has to be an address the browser can resolve — an internal Docker
  name works for `core` and breaks the direct `PUT`. Rewriting the host of an already-signed
  URL gives `403 SignatureDoesNotMatch`, because the host travels in SigV4's `SignedHeaders`.
  The bucket also needs a CORS policy, or the `PUT` dies with an opaque network error. Both
  are covered in `deploy/README.md`, steps 5 and 6.
- New variables read only by `core`: `POSTGRESQL_READ_POOL_MAX`,
  `POSTGRESQL_STATEMENT_TIMEOUT_MS`, `NATS_EVENTS_QUEUE` and `SERVICE_VERSION`.
  `POSTGRESQL_STATEMENT_TIMEOUT_MS` must stay strictly below `NATS_QUERY_TIMEOUT_MS`, or a
  slow query leaves the caller on a bus timeout that explains nothing. `SERVICE_VERSION` is
  validated as strict SemVer: a `latest` or a `1.0` there is a failed startup.
- **The `external-publisher` role must be removed from Zitadel** if it was ever granted, and
  the three product roles now need a `person` rule to exist for `identity_type` to be
  reported correctly. Before those rules existed every event went out as
  `identity_type: "service"`. `deploy/nats/add-events-user.sh` provisions the identity that
  publishes the auth event.
- **Anything already speaking to the bus has to move to `jiku-commands`.** The subject's
  `version` segment is still `v1` — the protocol shape did not change, the service name did —
  so there is no window in which both names answer.
- `docs/apis/core.yaml`, `docs/apis/core-queries.yaml` and `docs/apis/api.yaml` are the
  source of truth for the three contracts: where the code disagrees, the document wins.

## [1.0.0] - 2026-08-12

First public release.

### Added

- Apache-2.0 license, `NOTICE`, contribution guide, security policy and code of conduct.
- Continuous integration running build, lint and the test suites of the four projects.
- Root `build` script and a `postinstall` hook that compiles the shared packages, so a
  fresh clone works with a single `npm install`.
- Shared ESLint configuration for the TypeScript projects.

### Changed

- `web` and `opus-web` are now npm workspaces: one `npm install` from the root covers the
  whole monorepo. Their Dockerfiles build from the repository root as a consequence.
- Container images are published on Docker Hub instead of a private registry.
- The auth-callout is consumed from `gravadigital/nats-zitadel-auth-callout`. That image
  ships only the callout: the NATS server runs as a separate service.
- Every package now declares version `1.0.0`. They were inconsistent (`0.1.0`, `1.3.1`)
  and there were `version.txt` files disagreeing with them.

### Fixed

- **Authentication could be silently disabled.** When `IDENTITY_URL` was empty the API
  skipped token validation entirely and treated every request as an admin, and the
  documented setup path shipped that variable empty. Bypassing authentication is now an
  explicit opt-in (`AUTH_BYPASS=true`, refused when `NODE_ENV=production`), and the
  process refuses to start when the configuration would leave the API open.
- **`GET /api/mattermost/projectobjectives` required no authentication.** Anyone who
  guessed a group name could read a project's objectives. The route was removed: no
  frontend consumed it and the integration that did was decommissioned.
- The access token is no longer accepted through the `?jwt=` query parameter, where it
  could end up recorded in access logs.
- A failed startup now exits with a non-zero status.
- `KEEP_DB=true` had no effect on the API test suite: the container was always removed.

### Removed

- **Mattermost and email notifications, and the hour-reminder cron jobs.** These were
  integrations with one organisation's infrastructure rather than product features: the
  Mattermost bot had already been decommissioned, and the reminders encoded specific
  business rules (a fixed daily hour target, fixed schedules, a named channel). The
  `nodemailer` and `node-schedule` dependencies and around fourteen environment variables
  went with them.
- **`POST /api/objectives/convert-to-requirement`**, together with its button and hook in
  the internal frontend.
- Internal tooling, sprint planning documents and generated catalogues that were tracked
  in the repository (516 files).
- Personal data belonging to a third party that had been pasted into design prototypes.

### Notes for existing installations

- The tables `objective_mail_threads`, `requirement_mail_threads` and
  `inbound_mail_threads` are no longer used, but **no migration drops them**: removing a
  model does not remove its table, and a destructive migration would lose data.
- `STORAGE_S3_BUCKETNAME` and `STORAGE_S3_REGION` are now **required**. They used to fall
  back to one organisation's bucket and region, which meant a misconfigured install failed
  only when the first file was uploaded.
- `STORAGE_S3_KEY_PREFIX` is new and **defaults to the previous hardcoded value**. Object
  keys are stored in `attachments.storage_key`, so changing it on an installation with
  data would make existing attachments unreachable.
