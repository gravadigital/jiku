# Changelog

All notable changes to jiku flow are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres
to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.3.1] - 2026-12-28

### Fixed

- **`jflow.py spec check` and `spec push` accept the specification of a requirement already built.** An
  `add` of a parameter it added itself was refused (`S14`), and so was an `add` of an ID that another
  requirement modified later, or a `remove` already done (`S4`, `S14`): the specification could not be
  corrected or reopened. They now look at the git history of the definition, not only at the current
  `Origin`. A new value for a parameter it added is also checked against the rows that state the old one
  (`S13`).

## [1.3.0] - 2026-12-28

### Changed

- **`/jflow-build` and `/jflow-fix` no longer stop the work to ask.** A decision that comes up mid-run
  (while building, or in a verifier's findings) is asked only after the work that does not depend on it
  is running in background subagents — the other findings, the other pieces —, so a question left
  unanswered for hours (a run left overnight) holds only the point that needs the answer.

### Added

- **`jflow.py e2e-matrix {id}`**: crosses each criterion of a requirement with the entries of
  `testing.md` the branch touches and the actors of its row (a failure condition, or a row with no
  actor, takes every touched entry), and finds the end-to-end test of each cell. End-to-end tests now
  name the actor they enter as besides the criterion (`[HOR-22][U-01] …`); a cell that does not apply
  is listed with why in `e2e-{id}.md` of the working folder. `/jflow-build` completes the matrix
  before the verifier, and the verifier works from the same list every round, so a missing admin or
  refusal case is seen in the first round instead of the second. Tests written before get the actor
  tag when a requirement touches them.

### Fixed

- **`jflow.py visual-pairs` with an HTML reference** (a prototype screen, which the specification
  allows) no longer crashes with `UnidentifiedImageError`: it renders the page, whole, at the
  screenshot's width, with a headless Chromium (`JFLOW_CHROME`, the one Playwright installed, or
  Chrome/Chromium on the PATH) into `reports/screenshots/{id}/references/`, and renders it again only
  when the package changes. Products no longer need an end-to-end harness of their own to capture the
  references. A reference it cannot render, or a screenshot that is not an image, is a `MISSING`
  line instead of a crash.
- **`jflow.py def-check` reads a response written on one line** (`'401': { $ref: '#/components/responses/X' }`
  or `'404': { description: …, x-failure: ACC-E1 }`), also in `components.responses`. It reported every one
  of them as having no `x-failure` (`A4`), and did not see a `$ref` to a response that does not exist.

## [1.2.0] - 2026-12-10

### Added

- **`/jflow-batch-fix`**: resolves several open incidencias in one run. The user picks them from a list,
  every decision is asked in one round up front, and each one runs through `/jflow-fix` or `/jflow-spec`
  + `/jflow-build` in a subagent, on its own branch stacked on a `fixes/{date}-{slug}` batch branch
  (`jflow.py base set`), verified by the skill's verifier loop and merged into the batch only when
  approved. Nothing is pushed; the batch is merged into `dev` locally when the user says so.
- **`jflow.py jiku list --type TYPE --detail`**: keeps one type of requirement and adds the priority,
  the creation date and a one-line summary of the description.

## [1.1.3] - 2026-12-04

### Fixed

- **`/jflow-framework-update` follows the new version of itself after installing it**: it reads its
  `SKILL.md` again right after `update` and goes on from Step 4, so changes to the update itself (such as
  verifying and committing) apply in the same run, not only in the next update.
- **`framework-update.sh verify` after `cleanup`** no longer reports a version mismatch, and it checks
  that the migrations ran (`.jflow-version` equals `VERSION`).

## [1.1.2] - 2026-12-04

### Changed

- **`/jflow-framework-update` verifies everything and commits the update** (only `.claude/`, never
  pushed): every file of the manifest in place and as shipped, the scripts parse and load, the hooks of
  `settings.json` exist (`jflow.py verify-install`). It asks first when `.claude/` has uncommitted changes,
  and does not commit when something fails.

### Fixed

- **The update no longer ends in a syntax error** when `framework-update.sh update` replaces the script
  that is running (it stopped the steps after it). **Updating from 1.1.1 or earlier still runs the old
  script and skill once**: the error may appear and nothing is committed, though the update is applied;
  run `migrate` and `verify` if they did not run, and commit `.claude/`. From 1.1.2 on it is fixed.

## [1.1.1] - 2026-12-03

### Fixed

- **The release of 1.1.0 is published on GitHub**: a test that failed only where Python writes bytecode
  stopped its release workflow. No change for products: 1.1.1 has the same skills and scripts as 1.1.0.

## [1.1.0] - 2026-12-03

### Added

- **The specification draft lists the allowed values** of its tables in the product language
  («agrega | modifica | elimina», «nueva | revierte | respeta»…).
- **`jflow.py clean-clone`** (run the checks on what git has) and **`jflow.py moved-paths`** (every place
  that still names a folder the branch moved), used by the adoption and its verifier. Only one clean clone is kept, and `run-end` removes it.
- **The installer lists what in `.claude/` is not jiku flow** — your skills, or what a previous framework
  left, including hooks in `settings.json` that still run on every session —, without removing it.
- **`jflow.py def-check --requirement {id}`** checks, before the verifier, what it rejected most often:
  the `x-origin` of every operation the branch changed, the end-to-end tests it added named in
  `testing.md`, and — to check by hand — failure conditions missing from `x-failure` and flows that
  name a changed operation.
- **A verdict says which commit it verified** («Verified at»), and `mr-text` warns when code changed
  after it.
- **Every skill knows from the start which language to talk in** (`jflow.py lang` in its pre-loaded
  context), and says every message, question and option in it instead of copying the English
  templates.
- **`jflow.py run-start` / `run-end`**: `/jflow-build`, `/jflow-fix` and `/jflow-product-brownfield`
  leave the machine as they found it — they bring down what they brought up and remove the containers
  they created; the verifier always ends with `make down`.

### Changed

- **Build and fix never change another repository.** What a requirement needs from outside goes first
  in the MR, under «Before merging», and in the Jiku comment; if nothing can be met without it, it is
  asked.
- **Notes for existing installations.** What a requirement asks of whoever deploys (a new variable,
  configuration of the identity provider, another component's version) goes under its own heading of
  the unreleased CHANGELOG section; `def-check --requirement` reminds it (R5) and `/jflow-release`
  carries it to the version and to its final message.
- **Two modes for running the product**: `make up` uses the identity provider and external systems of
  `.env`; the fake issuer and the fakes live only in the `test` profile that `make test-e2e` brings up.
  **The adoption minimum adds a healthcheck per service, `make up` waiting for them and host ports from
  `.env`**: `conformance` now marks them in products adopted before.
- **The adoption** asks what to do with the documentation the repository already has (ADRs always
  become decisions), updates every guide that tells how to start, test, deploy or contribute, proves
  the minimum on a clean clone, asks when a row of the minimum contradicts a decision taken on purpose,
  writes one behavior per suspected bug and a section on the impact outside the repository, and says in
  each security incidencia which rows document it today.
- **The verifier no longer approves with a failure it did not reproduce on the base branch**, runs only
  what changed in a rejected later round (the full run is still needed to approve), and each round is a
  new verifier, never the previous one resumed.
- **Fewer questions.** `/jflow-spec` asks only what is the user's — scope, business rules, who can do
  what, the effect on existing data, real choices of time, concurrency or user experience, and
  contradictions — and decides what engineering defaults, established standards or what is already
  built settle, marked «(proposed)» and listed in the review. `/jflow-build` decides what has one
  reasonable answer (also how a security rule works, never who may do what), writes it to the
  specification in Jiku, and no longer asks about the requirement's state when its specification is
  ready.
- **The specification's review is a minimal summary and one confirmation**, from the new
  `jflow.py spec review`.
- **What needs no decision is fixed on the way.** `/jflow-build` and `/jflow-fix` fix, in the same branch
  and each in its own commit with its test, what they see outside the specification and needs no
  choice: errors against the definition, intermittent tests, test infrastructure, traceability, small
  security problems (commented on the requirement being worked on). Only what needs the user's
  definition, or is too big, goes to Jiku: one incidencia per subject, saying first what it needs.
- **Every question can be left for later.** Each question of `/jflow-spec`, `/jflow-build` and
  `/jflow-fix` offers «Leave it as a separate incidencia and continue»: the point is recorded in Jiku
  with what was found and the options, and the work goes on without it.
- **A batch branch as base.** `jflow.py base set {branch}` makes new requirement branches start from it
  (`branch --from` for one), and `spec diff`, the MR text and the verifier compare against it.

### Fixed

- **A commit that names several requirements** («(#672, #673)») counts for each of them in the release,
  the CHANGELOG and the dependency checks.
- **`evidence` needs the requirement id** (a direct change no longer shares `evidence-0.md` with every
  other), leaves out JUnit reports from before the branch started, and says when there are uncommitted
  changes. Options are no longer accepted abbreviated (`--id` for `--ids`).
- **`mr-text` never overwrites an MR text written by hand** (the adoption's), unless `--force`.
- **`spec check` refuses a decision whose «Affects» names an ID that does not exist or a local criterion**
  (`S20`), instead of `def-check` finding it after the build.
- **`def-check` follows `$ref` to shared responses** and refuses response keys such as `x-error-403`.
- **`out-of-scope` no longer creates duplicates**: it lists the open requirements that look alike and
  creates only with `--new`; `/jflow-spec` also searches the requirements in Análisis.
- **«Specification: ready» lost by an edit in Jiku** after `spec push` is restored with
  `jflow.py spec mark-ready`, when the fields are unchanged; `/jflow-build` tries it before stopping.
- **`jflow.py --root` with a relative path** no longer uses a different working folder from the one the
  skills see, so drafts and recorded bases are found.

## [1.0.1] - 2026-11-27

### Added

- **A GitHub release for every version tag**, with its CHANGELOG section as notes.

### Fixed

- **The installer and `/jflow-framework-update` no longer print a git warning** ("refs/tags/vX.Y.Z … is
  not a commit") when they download a version: they fetch the tag instead of cloning it.

## [1.0.0] - 2026-11-27

First public release.

### Added

- **Skills** for the whole life of a product, connected to Jiku:
  - `/jflow-product-discover`: define a new product with the user — a decision-complete discovery
    (functional, domain, technical, database schemas) and the initial plan, created in Jiku as the base
    requirement plus one requirement per part, numbered in the order they are built.
  - `/jflow-product-scaffold`: specify and build the base product — every service's skeleton, tests at
    every level, CI, observability, the definition of what is built and the guides.
  - `/jflow-product-brownfield`: adopt an existing product — survey its code into the definition and
    bring the repository to the minimum (layout, Make, Compose, tests, CI), with an adoption report.
  - `/jflow-spec`: specify a requirement with the user, against the definition and the pending
    requirements; the specification lives in Jiku.
  - `/jflow-build`: implement a requirement end to end — plan, code, tests, definition and contracts —
    finished only when a clean-context verifier approves the evidence.
  - `/jflow-fix`: a bug fix or a small change that touches nothing documented.
  - `/jflow-release`, `/jflow-status` and `/jflow-framework-update`.
- **`jflow-verifier-agent`**: a read-only subagent that checks, in a clean context, that every
  acceptance criterion is proven by a passing test and that the definition and contracts are true.
- **`jflow.py`**: the deterministic half of the method (plan from the discovery, definition, indexes,
  checks, ID allocation against Jiku, context loading, specification in Jiku, branches, coverage,
  evidence from JUnit, MR text, release, status). Python standard library only.
- **The product definition** in `_jflow/`: what is built, with stable IDs that link Jiku criteria,
  code and tests.
- **Configurable language**: the user is answered in their language; what the product's people read
  (Jiku, discovery, README, `docs/`, CHANGELOG) goes in the product language (`language` in
  `_jflow/project.yaml`, Spanish by default); git, code and agent files in English. Document structure
  is read in English or Spanish.
- **`install.sh`**: installs jiku flow into a repository without touching the user's own `.claude/`
  content; `settings.json` and `CLAUDE.md` are merged and `.claude/.jflow-manifest` records jiku flow's
  files, so updates replace only what belongs to jiku flow and ask about local changes.
- **Engineering defaults** for every product: OpenTelemetry, health endpoints with version and
  dependencies, RFC 9457 errors, graceful shutdown, JUnit reports, an end-to-end test per entry point.

[Unreleased]: https://github.com/gravadigital/jiku-flow/compare/v1.3.1...HEAD
[1.3.1]: https://github.com/gravadigital/jiku-flow/compare/v1.3.0...v1.3.1
[1.3.0]: https://github.com/gravadigital/jiku-flow/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/gravadigital/jiku-flow/compare/v1.1.3...v1.2.0
[1.1.3]: https://github.com/gravadigital/jiku-flow/compare/v1.1.2...v1.1.3
[1.1.2]: https://github.com/gravadigital/jiku-flow/compare/v1.1.1...v1.1.2
[1.1.1]: https://github.com/gravadigital/jiku-flow/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/gravadigital/jiku-flow/compare/v1.0.1...v1.1.0
[1.0.1]: https://github.com/gravadigital/jiku-flow/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/gravadigital/jiku-flow/releases/tag/v1.0.0
