# HTTP API reference

The 100 endpoints the API serves, generated from the route definitions. For the bus contract
behind the writes, see [`_jflow/apis/core.asyncapi.yaml`](../_jflow/apis/core.asyncapi.yaml).

## How authentication works

**Authentication is applied globally per HTTP method, not per route.** `services/api/app.ts` installs
`validateToken` for every path _except_ an explicit exemption list in `services/api/config/public.ts`,
built as a negative-lookahead regex. It is deny-by-default, which is the right shape, but it
means a route file can look unprotected while being covered.

**That exemption list has a single entry**, `GET /p/docs/` (the shared documentation links,
see [Public endpoints](#public-endpoints)), so `validateToken` covers every other path:
**every endpoint outside that section requires a bearer token**. The mechanism stays in place
because declaring something public has to remain a one-line change in a file whose only
purpose is to enumerate what is public — a change that shows up in review. Adding an entry
there makes an endpoint reachable without credentials, so only something with its own
documented access control belongs on it.

The exemption interface covers `GET`, `PATCH`, `POST`, `PUT` and `DELETE`. A new method has to
be added both in `services/api/config/public.ts` and in `services/api/app.ts`.

The token must be a JWT **access token** from the configured identity provider, sent as
`Authorization: Bearer <token>`. There is no query-parameter fallback. The person's identity token
(the `id_token` of the login) is refused with the same `401 unauthorized`, although it carries the
same issuer, audience and roles: the api requires the token id (`jti`) Zitadel puts in every access
token and refuses tokens carrying `nonce`, `at_hash` or `c_hash` (#688).

`req.user` is built entirely from the verified JWT claim — the api does not look the subject up
in `users` on the request path, so there is no `user_not_found` response anymore. See
[known-limitations.md](known-limitations.md).

**Roles** come from a claim on the token. A dash in the Roles column means the endpoint has no
`hasAnyRole` check, so any authenticated user reaches it — some of those validate access
inside the handler instead, per entity. **Every write of the internal endpoints requires `user` or
`admin` in the api itself** (#629): without either role it answers 403 `access_denied` «Access
denied» before validating the body, looking the entity up or publishing the command — a client user
writes only through the portal endpoints. Then the api publishes the command to `core`, whose role →
command map authorises it again, mirrors the identity and applies every entity/project and business
rule (for `PUT /api/week-assigned-times`, `core` accepts only `admin`).

**Bus** marks the endpoints that publish a command to `core` instead of touching the database
directly. Most of them are writes, but the attachment and file reads are marked too: signing a
download URL is `core`'s job, so the `api` asks for it over the bus and answers `302`. Those have
three failure modes. The first two used to be one single `503`, and they are told apart on purpose:
they mean opposite things about whether it is safe to retry.

- **`503 service_unavailable`** — **nobody is subscribed** to the subject. The server answers *no
  responders* in milliseconds, it does not wait for the timeout. It is a **deployment** problem: core
  is not running. **The operation did not happen, so retrying is safe.**
- **`504 gateway_timeout`** — someone was listening but the reply did not arrive within
  `NATS_REQUEST_TIMEOUT_MS` (default 5000 ms). It is a **performance** problem, and
  **THE OPERATION MAY HAVE HAPPENED**: without JetStream there is no ack and commands are not
  idempotent, so **retrying blindly can duplicate**.
- **`503 service_unavailable`** — any other exception falls back here, which is the behaviour that
  predates the split.

`gateway_timeout` is not a core error code and is **not** in `STATUS_BY_ERROR_CODE`: the api produces
it in the `catch`, when there is no reply at all to translate.

## Internal endpoints

### Actors

| Method | Path                              | Roles       | Bus |
| ------ | --------------------------------- | ----------- | --- |
| GET    | `/api/clients`                    | user, admin |     |
| POST   | `/api/clients`                    | user, admin | ●   |
| GET    | `/api/clients/:id`                | user, admin |     |
| PATCH  | `/api/clients/:id`                | user, admin | ●   |
| GET    | `/api/clients/:clientId/projects` | user, admin |     |

### Projects

| Method | Path                               | Roles       | Bus |
| ------ | ---------------------------------- | ----------- | --- |
| GET    | `/api/projects`                    | user, admin |     |
| GET    | `/api/projects/counts`             | user, admin |     |
| POST   | `/api/projects`                    | user, admin | ●   |
| GET    | `/api/projects/:id`                | user, admin |     |
| PATCH  | `/api/projects/:id`                | user, admin | ●   |
| GET    | `/api/projects/:projid/persons`    | user, admin |     |
| GET    | `/api/projects/objectives-summary` | user, admin |     |

### Requirements

| Method | Path                                    | Roles       | Bus |
| ------ | --------------------------------------- | ----------- | --- |
| GET    | `/api/requirements`                     | user, admin |     |
| GET    | `/api/requirements/counts`              | user, admin |     |
| POST   | `/api/requirements`                     | user, admin | ●   |
| GET    | `/api/requirements/:reqid`              | user, admin |     |
| PATCH  | `/api/requirements/:reqid`              | user, admin | ●   |
| POST   | `/api/requirements/:reqid/comments`     | user, admin | ●   |
| PATCH  | `/api/requirements/:reqid/comments/:cid` | user, admin | ●   |
| GET    | `/api/requirements/:reqid/worked-hours` | user, admin |     |
| GET    | `/api/requirements/report`              | user, admin |     |
| GET    | `/api/requirements/tags/suggestions`    | user, admin |     |

### Tasks

Called `objectives` here; the bus protocol calls them `task`. Same entity — see
[README.md](README.md).

| Method | Path                               | Roles | Bus |
| ------ | ---------------------------------- | ----- | --- |
| GET    | `/api/objectives`                  | user, admin |     |
| GET    | `/api/objectives/counts`           | user, admin |     |
| POST   | `/api/objectives`                  | user, admin | ●   |
| GET    | `/api/objectives/:id`              | user, admin |     |
| PATCH  | `/api/objectives/:id`              | user, admin | ●   |
| POST   | `/api/objectives/:id/comments`     | user, admin | ●   |
| PATCH  | `/api/objectives/:id/comment/:cid` | user, admin | ●   |

### Worked and unworked time

| Method | Path                                          | Roles       | Bus |
| ------ | --------------------------------------------- | ----------- | --- |
| GET    | `/api/worked-times`                           | user, admin |     |
| POST   | `/api/worked-times`                           | user, admin | ●   |
| PATCH  | `/api/worked-times/:id`                       | user, admin | ●   |
| DELETE | `/api/worked-times/:id`                       | user, admin | ●   |
| GET    | `/api/worked-times/person-objectives`         | user, admin |     |
| GET    | `/api/worked-times/person-requirements`       | user, admin |     |
| GET    | `/api/worked-times/report/by-person`          | user, admin |     |
| GET    | `/api/worked-times/report/by-project`         | user, admin |     |
| GET    | `/api/worked-times/report/by-project/:projid` | user, admin |     |
| GET    | `/api/unworked-times`                         | user, admin |     |
| POST   | `/api/unworked-times`                         | user, admin | ●   |
| PATCH  | `/api/unworked-times/:id`                     | user, admin | ●   |
| DELETE | `/api/unworked-times/:id`                     | user, admin | ●   |
| GET    | `/api/unworked-times/reasons`                 | user, admin |     |
| GET    | `/api/unworked-times/report`                  | user, admin |     |
| GET    | `/api/week-assigned-times`                    | admin, user |     |
| PUT    | `/api/week-assigned-times`                    | admin       | ●   |

> `/api/week-assigned-times` is the only `PUT` outside documentation, and its future is undecided —
> see [known-limitations.md](known-limitations.md).

### Attachments

The reads carry no `hasAnyRole` check; asking for an upload ticket and unlinking an attachment
require `user` or `admin` (#629: a client user uploads through `POST /api/opus/attachments`). The
ones that resolve a link validate access **per entity** inside the handler. An `external-user` reaches only the attachments of the project, of
public requirements and of public comments of public requirements, in projects granted to them;
those of internal requirements or comments, tasks and task comments answer 403 `access_denied`.
`GET /api/files/:id/preview` is authorised by **the JWT alone** in the api (core checks the
file's links for an `external-user`, with the same rule), and `POST /api/attachments` by the role: the upload
body no longer declares an entity, and a file with no link has no entity to check against. The per-entity check moved to the moment of linking, where the entity
exists.

| Method | Path                            | Roles | Bus |
| ------ | ------------------------------- | ----- | --- |
| GET    | `/api/attachments`              | —     |     |
| POST   | `/api/attachments`              | user, admin | ●   |
| GET    | `/api/attachments/:id`          | —     |     |
| DELETE | `/api/attachments/:id`          | user, admin | ●   |
| POST   | `/api/projects/:id/attachments` | user, admin | ●   |
| GET    | `/api/attachments/:id/download` | —     | ●   |
| GET    | `/api/attachments/:id/preview`  | —     | ●   |
| GET    | `/api/files/:id/preview`        | —     | ●   |

`POST /api/attachments` does **not** receive the file. It takes `fileName`, `mimeType`,
`fileSize` and an optional `checksum`, and returns an upload ticket the browser uses to `PUT`
the byte straight to the bucket. One file per request. `GET /api/files/:id/preview` previews a
file that is not linked to anything yet, which is the state an upload form is in before the
entity is saved.

`POST /api/projects/:id/attachments` links to a project files the caller uploaded, with body
`{ "fileIds": [15, 16] }` (1 to 10 ids). Files already linked to the project are skipped, and the
other ones follow the rules of linking to a requirement: each has to exist, be active and have
been uploaded by the caller, or nothing is linked. It answers 201 with the links it created, in
the shape of `GET /api/attachments` (`[]` when every file was already linked), and 400
`project_not_found` when the project does not exist.

### Other

| Method | Path                          | Roles       | Bus |
| ------ | ----------------------------- | ----------- | --- |
| GET    | `/api/persons`                | user, admin |     |
| GET    | `/api/search`                 | user, admin |     |
| GET    | `/api/settings/hours-per-day` | admin, user |     |
| POST   | `/api/auth/present`           | —           |     |

> **`POST /api/auth/present` is a no-op.** It responds 200 and does nothing. It used to
> register a user on first login and is the one write that never became a command. See
> [known-limitations.md](known-limitations.md).

### Documentation

Only available when the optional documentation module (jiku-docs) is installed. Every route here
runs `requireModule('docs')`, so it answers `404 module_not_installed` when the module is not
installed, `503 module_unavailable` when it does not answer its registration and
`504 gateway_timeout` when a query or command does not come back in time. The api does not
authorise the domain: the role only lets the request through, and jiku-docs applies the
per-folder permissions (`permission_denied`). **In this table `Bus` means the request queries or
sends a command to jiku-docs, not to `core`.** `/api/modules` reports the optional modules held
in memory and makes no bus call per request. `POST` and `PUT` accept bodies up to 768 KiB; above
that the response is `413 payload_too_large`.

| Method | Path                                | Roles                      | Bus |
| ------ | ----------------------------------- | -------------------------- | --- |
| GET    | `/api/docs/documents`               | user, admin                | ●   |
| POST   | `/api/docs/documents`               | user, admin                | ●   |
| GET    | `/api/docs/documents/:id`           | user, admin                | ●   |
| PUT    | `/api/docs/documents/:id`           | user, admin                | ●   |
| DELETE | `/api/docs/documents/:id`           | user, admin                | ●   |
| GET    | `/api/docs/documents/:id/versions`  | user, admin                | ●   |
| POST   | `/api/docs/documents/:id/relations` | user, admin                | ●   |
| GET    | `/api/docs/documents/:id/suggested-relations` | user, admin      | ●   |
| POST   | `/api/docs/documents/:id/move`      | user, admin                | ●   |
| POST   | `/api/docs/documents/:id/restore`   | user, admin                | ●   |
| POST   | `/api/docs/documents/:id/lock`      | user, admin                | ●   |
| POST   | `/api/docs/documents/:id/unlock`    | user, admin                | ●   |
| GET    | `/api/docs/documents/:id/shares`    | user, admin                | ●   |
| POST   | `/api/docs/documents/:id/shares`    | user, admin                | ●   |
| DELETE | `/api/docs/shares/:id`              | user, admin                | ●   |
| GET    | `/api/docs/search`                  | user, admin                | ●   |
| GET    | `/api/docs/suggestions`             | user, admin                | ●   |
| GET    | `/api/docs/topics`                  | user, admin                | ●   |
| GET    | `/api/docs/folders`                 | user, admin                | ●   |
| GET    | `/api/docs/folders/:id`             | user, admin                | ●   |
| POST   | `/api/docs/attachments`             | user, admin                | ●   |
| POST   | `/api/docs/attachments/:id/confirm` | user, admin                | ●   |
| GET    | `/api/docs/attachments/:id`         | user, admin                | ●   |
| DELETE | `/api/docs/attachments/:id`         | user, admin                | ●   |
| GET    | `/api/modules`                      | admin, user, external-user |     |

## Client portal endpoints

Served under `/api/opus/*` and consumed by `opus-web`. Three restrictions apply, and they are
independent:

- **By project permission** — an `external-user` only sees the projects they were granted.
- **By requirement visibility** — the portal serves only requirements with
  `visibilityLevel: 'public'`, **for every role**, `user` and `admin` included. The trim belongs
  to the surface, not the caller: the portal is the screen shared with the client. A requirement
  marked `internal` is absent from the listing and answers `404 requirement_not_found` on every
  other path — the same response as a non-existent id, so the 404 does not confirm it exists.

- **By document visibility** — the portal serves only documents that are `public`, for every
  role. A document that is not `public` (and its attachments) answers `404 document_not_found`,
  and an attachment that does not belong to the requested document answers
  `404 attachment_not_found`. When the documentation module refuses the person
  (`permission_denied`), the portal answers the same way — `404 document_not_found` for the
  document, `404 attachment_not_found` for the download — so the response never confirms that a
  document exists. The `/api/opus/docs/*` routes need the documentation module
  (`module_not_installed`, `module_unavailable`, `gateway_timeout`, as above).

The one exception is `DELETE .../subscriptors/:userId`, which only ever removes the caller's own
subscription: it stays reachable so nobody is left subscribed to a requirement that turned
internal with no way to unsubscribe.

| Method  | Path                                                 | Roles                      | Bus |
| ------- | ---------------------------------------------------- | -------------------------- | --- |
| GET     | `/api/opus/projects`                                 | user, external-user        |     |
| GET     | `/api/opus/projects/:projid/requirements`            | user, external-user        |     |
| GET     | `/api/opus/projects/:projid/users`                   | user, external-user        |     |
| POST    | `/api/opus/requirements`                             | user, external-user        | ●   |
| GET     | `/api/opus/requirements/:reqid`                      | user, external-user        |     |
| PATCH   | `/api/opus/requirements/:reqid`                      | user, admin                | ●   |
| POST    | `/api/opus/requirements/:reqid/comments`             | user, external-user        | ●   |
| POST    | `/api/opus/requirements/:reqid/subscriptors`         | external-user              | ●   |
| DELETE  | `/api/opus/requirements/:reqid/subscriptors/:userId` | external-user              | ●   |
| POST    | `/api/opus/attachments`                              | user, external-user        | ●   |
| GET     | `/api/opus/attachments/:id/preview`                  | user, external-user        | ●   |
| GET     | `/api/opus/docs/documents`                           | external-user, admin, user | ●   |
| GET     | `/api/opus/docs/documents/:id`                       | external-user, admin, user | ●   |
| GET     | `/api/opus/docs/documents/:documentId/attachments/:id` | external-user, admin, user | ●   |
| GET     | `/api/opus/modules`                                  | admin, user, external-user |     |

## Public endpoints

The shared documentation links. They are mounted at the root, not under `/api`, and need no
token: they are the only entry in the exemption list of `services/api/config/public.ts`, and they carry
their own controls. They answer only on the exclusive public host (`JIKU_PUBLIC_URL`; any other
host gets `404`), are rate limited to 60 requests per minute per IP, and the 256-bit token is
validated by jiku-docs against its hash. Any invalid link answers an indistinguishable `404`,
and the responses are read-only (CSP, `noindex`, `no-store`). They answer HTML, not JSON. See
[known-limitations.md](known-limitations.md).

| Method | Path                             | Roles | Bus |
| ------ | -------------------------------- | - | --- |
| GET    | `/p/docs/:token`                 | — | ●   |
| GET    | `/p/docs/:token/attachments/:id` | — | ●   |

## Errors

Responses carry a `code` and a `message`. Common codes:

| Code                     | Meaning                                                                 |
| ------------------------ | ----------------------------------------------------------------------- |
| `unauthorized`           | missing or invalid token                                                |
| `access_denied`          | authenticated, but the role, the entity or the project permission does not allow it |
| `no_permission`          | a client user creating a requirement from the portal chose a subscriber without access to the project |
| `caller_not_authorized`  | authenticated, but the role does not authorise this command             |
| `not_found`              | no such route or entity                                                 |
| `payload_too_large`      | status `413`: the JSON body exceeds the route's limit (768 KiB on `/api/docs` writes, 100 kb elsewhere); answered before the route runs |

**There is no closed catalogue of error codes**, and no documented mapping from the bus's
`errorCode` to HTTP statuses. Messages are currently in Spanish, because the frontends display
them directly to the user. Both are tracked in
[known-limitations.md](known-limitations.md).

## Regenerating this list

The tables above are derived from the route definitions. To check them against the code:

```sh
grep -rhoE "\.(get|post|patch|put|delete)\(\s*'[^']+'" services/api/lib/routes/*.ts services/api/lib/public-routes/*.ts | sort
```

Note that four routes put the path on the following line, so a single-line regex undercounts
by four (85 lines plus those four make the 89). The routes in `public-routes` are mounted at the
root; the rest are mounted under `/api`.
