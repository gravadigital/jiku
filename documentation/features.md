# What Jiku does

Two surfaces over one domain: an internal tool for the team, and a portal where clients follow
and request work without seeing anything internal.

## The domain

**Actors** are the organisations work is done for. Each has members and projects.

**Projects** belong to an actor and move through `analisis` → `activo` → `inactivo` /
`finalizado` / `cancelado`. A project carries a team, free-form properties (links to
documentation, design, a task board) and status updates over time.

**Requirements** are what a client asks for — feature, improvement, incident or other, with a
priority. They move along:

```
analisis → planificacion → en_cola → desarrollo → revision → resuelto
```

Nothing enforces that order: the state reflects what the team says it is, and any state is
reachable from any other — including back out of `resuelto` or `cancelado`, which clears the
stored resolution. Requirements carry responsible people, an activity feed, comments,
subscribers and attachments. Resolving one records a resolution type and a conclusion; both are
**required only for an `incidencia`**, and optional for every other type.

**Tasks** are the concrete work, optionally linked to a requirement. Same shape: responsible
people, priority, estimated finish date, comments, activity history. A task also has an optional
**start date**, a calendar day (`YYYY-MM-DD`) that the estimated finish date cannot precede: a task
created without one starts on the team's current day, unless its estimated finish date is already
past. In the internal frontend the first responsible person is shown as «Responsable» and the rest
as «Equipo»; «Nueva tarea» creates one task at a time, in `backlog`, and «Clonar otra tarea» fills
the form from an existing task (without its attachments, comments or hours).

A resolved or cancelled requirement does not keep open work. Resolving or cancelling one that
still has open tasks (`backlog`, `activo`, `en_revision`) asks first: both frontends show how many
there are, and confirming closes them in the same operation — `finalizado` when the requirement is
resolved, `cancelado` when it is cancelled. Without the confirmation nothing changes. A task can
not be created in, or moved to, a resolved or cancelled requirement. Both rules apply on the bus
too: a connector that resolves or cancels requirements sends `closeOpenTasks: true` (or handles
`requirement_has_open_tasks`), and one that creates tasks handles `requirement_closed`.

> Tasks are called `objectives` in the database and in the HTTP API, and `task` on the bus.
> Same entity.

The internal frontend's listings of projects, requirements and tasks share one bar: a quick filter
(«Activos», «En curso», «Activas»… with how many results each gives), a key filter (the actor or
the project), the search, a «Filtros» panel that shows how many results each option would give, and
the order. Filters, search, order, page and page size (10, 25 or 50 rows) live in the address, so a
link reopens the same view. «Documentación» has its own quick filters, and «Actores» pages its list
the same way. A global search in the top bar (`Ctrl K` or `⌘K`) finds projects, requirements, tasks,
actors and documents from any screen, ignoring case and, except in documents, accents. The counts come from `GET /api/projects/counts`, `/api/requirements/counts` and
`/api/objectives/counts`, which take the same filters as their listings.

**Worked time** is logged against a task or a requirement. **Unworked time** records absences
with a reason. Both carry an optional note (up to 500 characters, visible to the whole team) and can
be edited afterwards: the destination, time and note of worked time; the reason, time and note of
an absence. The day, the person and present/absent are not edited: delete and log again.
«Carga de horas» shows the eleven days of the load window, weekends included: each working day
(Monday to Friday) needs at least «horas por día» hours (`hours_per_day` in the system settings, 6 by default), and the days short of it
are marked in red and listed in a warning. The sidebar shows whoever uses the frontend their own
missing days and today's hours. There is no holiday calendar: an absence covers a
holiday. **Time allocation** assigns expected weekly hours per person and project, which
is what the reports compare against: each person's weekly capacity is «horas por día» × 5, the
administrator picks each cell's hours from a menu in steps of half a day and saves the whole week,
and the grid can be searched by project, filtered by project type and person, limited to the
projects with hours, and folded by group.

«Reporte de horas» aggregates hours by person and by project, with a column per day (or per week
for periods longer than 14 days), the total and the share of each row, and rows that unfold down to
requirements, tasks and people. In the view by person, the working days already over in which
someone loaded less than «horas por día» (worked plus absences) are shown in red. A search box
narrows the table to people or projects, the «Filtros» panel filters by project type, and
«Exportar CSV» downloads what the table shows, with a column per day (semicolon separated, decimal
comma, UTF-8 with BOM). A requirement's detail shows the hours each person worked on it.

**Notifications** reach a requirement's subscribers by email, on four events: the requirement is
created, it is resolved, it is reopened, and a **public** comment lands on a **public**
requirement. The actor never gets a mail about their own action. Mail is enqueued inside the
same transaction that writes the change — if the write fails there is no mail — and delivered by
a separate process, so an unreachable mail server never blocks anyone's work. It needs
`SMTP_*` configured; see [configuration.md](configuration.md).

> The two visibility defaults run in opposite directions: a requirement defaults to `public`, a
> comment defaults to `internal`. A comment posted without an explicit visibility notifies nobody.

**Comments** on a task or a requirement can be edited afterwards by their author, or by an
`admin` — text and attachments alike. Editing never notifies, and the "edited" marker is shown
only on the internal frontend, never on the portal.

**Attachments** go on tasks, requirements and comments, and can be referenced inline in text so
they render in place. Storage is any S3-compatible service. Images (JPEG, PNG, GIF, WebP), PDFs
and text files (plain text, CSV, Markdown) open in the browser; every other type is always
downloaded. SVG is not accepted. Each attachment has a visibility
level — that is what lets an internal comment carry a file the portal will not serve.

> State, type and priority values are stored in Spanish because they are baked into the database
> schema. They are opaque identifiers — see [known-limitations.md](known-limitations.md).

## Documentation (optional module)

If jiku-docs is installed — a separate service, optional — documentation lives next to the work.
Without it nothing of this appears; with it down, the screens show a notice and disable the
actions that need it.

On the internal frontend:

- A **documentation panel** on every project, requirement and task, plus a `/docs` page that
  browses folders level by level and searches.
- A viewer, and a **markdown editor** with a preview. Editing takes a **reservation** on the
  document, so two people cannot overwrite each other; it is renewed while the editor is open and
  expires on its own.
- **Diagrams**: a code block marked as `mermaid` is drawn as a diagram (flowcharts, sequence
  diagrams and every other Mermaid type) in the viewer, in the editor's preview and in the client
  portal, and opens full screen with a click. A block that cannot be drawn shows its code with a
  notice. Shared links keep showing the code.
- **Attachments** on documents. Each one says who uploaded it (a name jiku-docs provides since 1.2.0;
  «—» with an older version).
- **Shared links**, read-only, for sharing a document with someone who has no account. The link is shown
  **once**, expires after at most 180 days and can be revoked.

The portal shows only documents marked `public` and linked to the client's projects, read-only,
and never says who uploaded an attachment.

## Three rules that surprise people

`core` enforces these, and they produce errors that look like bugs:

- You log **your own** hours; an administrator can also log, edit or delete them for anyone on the team.
- Only for **today and the ten days before it** (also to edit or delete worked time).
- A **daily limit of 24 hours**: worked time alone may not pass it, and an absence may not take worked time plus absences past it.

The internal frontend ships a **light and a dark theme**, with a selector in the sidebar; the
choice is remembered per browser. The portal does not have one.

## Who sees what

| Role | Sees |
|---|---|
| `admin` | everything, including settings |
| `user` | the internal frontend: all projects, tasks and requirements, plus their own hours |
| `external-user` | the portal, restricted to the projects they were explicitly granted |

Roles come from the identity provider as a claim on the token; they are not managed inside Jiku.
Who may see or edit a document is decided by jiku-docs, not by Jiku.

A client user reaches only the projects granted to them, can create requirements — the main
point of the portal — comment, subscribe, and download the attachments of the project, its public requirements and
their public comments. They never see hours, absences, tasks, the team's people and clients, internal comments or other clients' projects.
They write only through the portal: the internal endpoints answer them 403, and what they create or
comment is always what the portal allows — a public requirement in analysis, without the team's fields
and with subscribers who have access to the project, and public comments on public requirements.

**Requirements also carry a visibility level, and the portal serves only the public ones.**
That trim does not depend on the role: a `user` or an `admin` browsing the portal sees exactly
the same requirements a client does. Marking a requirement `internal` is what keeps it off the
screen the team shares with the client — it stays fully visible on the internal frontend.

## What Jiku does not do

Stated plainly, because some of it used to exist and was removed before publishing:

- **No reminders or recurring reports.** Apart from the notification delivery process, the only
  timers are health checks: the api checks the documentation module every 30 seconds and the
  frontends every 60.
- **The documentation screens are not an administration tool.** Folders and their permissions are
  managed outside Jiku, and the interface does not show version history, move, delete or restore
  a document (the api supports them), nor update in real time.
- **No user administration.** Users come from the identity provider. Whoever connects to the bus
  is created automatically from the authentication event; someone who only uses the web and is
  not yet in the database gets a 401 — see [known-limitations.md](known-limitations.md).
- **No external-system integration.** The schema prepared to sync tasks with an external tracker
  was dropped: it never had code behind it.
- **No multi-tenancy.** One installation serves one organisation.
- **Spanish-only interface.** Both frontends are in Spanish, with no i18n layer yet.
