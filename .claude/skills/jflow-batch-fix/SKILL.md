---
name: jflow-batch-fix
description: Resolve several pending Jiku incidencias in one run - the user picks them from a list, every decision is asked in one round up front, then each one runs through the real skill (/jflow-fix, or /jflow-spec + /jflow-build) in a subagent, on its own branch stacked on a temporary fixes/ batch branch, verified, never pushed; at the end the batch is merged into dev locally when the user says so
allowed-tools: "Read, Write, Edit, Bash, Glob, Grep, Agent, SendMessage, AskUserQuestion"
argument-hint: "[incidencia ids, or empty to choose from the list] [branch slug]"
---

# Resolve Pending Incidencias

## Purpose

Move many Jiku **incidencias** forward in one session without the user running each skill by hand. The
main agent is an **orchestrator**: it lists the open incidencias for the user to choose, triages them,
gets every decision from the user in one round, runs one subagent per incidencia — each one runs the
real skill, which stays the source of truth for *how* the change is made — checks every delivery and
reports. It adds only the batch: the choice, the decisions up front, one batch branch, the order, the
check of each delivery and the closing.

**Flow:**

```
Step 0: Check git; list the open incidencias → the user writes which ones
  |
Step 1: Inventory and triage (fix / spec+build / spec only / close / postpone)
  |
Step 2: Every decision, in one round of questions
  |
Step 3: Batch branch fixes/{date}-{slug}, recorded as the base
  |
Step 4: One incidencia at a time: subagent runs the skill on its own branch → APPROVED → merge into the batch
  |
Step 5: Report, leftovers, merge into dev when the user says so
```

**Result:** Branch `fixes/{date}-{slug}` with one `fix/{id}-…` or `feat/{id}-…` branch merged into it per
incidencia, each verified (APPROVED); the specifications, tasks, comments and out-of-scope records in
Jiku that each skill writes; a batch report. Nothing pushed.

**This command does NOT:**

- Work on requirements that are not of type `incidencia` (features, improvements): those go through
  `/jflow-spec` + `/jflow-build` on their own
- Implement a requirement itself: the subagents run `/jflow-fix`, `/jflow-spec` and `/jflow-build`
- Push anything, or move a requirement to `en_cola`, `revision`, `resuelto` or `cancelado`
- Release: that is `/jflow-release`

## References

**Read [Jiku](.claude/specs/jiku.md)** — the states, what each skill writes, what is seen out of scope.

**Read [Engineering](.claude/specs/engineering.md)** — git: the base branch, commits, the MR.

The briefs each subagent reads, in this skill's folder: [brief-fix.md](references/brief-fix.md),
[brief-spec-build.md](references/brief-spec-build.md), [brief-spec-only.md](references/brief-spec-only.md);
the report: [report-template.md](references/report-template.md).

**Agents:** `general-purpose` runs each incidencia; `jflow-verifier-agent` verifies it (Step 4).

## Pre-loaded Context

### Language

!`python3 .claude/scripts/jflow.py lang 2>/dev/null || echo "Talk to the user in the language they write in"`

### Working Tree

!`git status --porcelain 2>/dev/null | head -5; git rev-parse --abbrev-ref HEAD 2>/dev/null`

## CRITICAL RULES

1. **Language** - Talk to the user in the language they write in (the product language until they
   write in their own words); every message, question and option quoted below is a template, said in
   that language, never copied in English. Subagent prompts are in English (they are for agents);
   their reports are never pasted: say what matters in the user's language. What goes to Jiku is in the product language, as each
   skill says. Commits and branch names in English. See [Language](.claude/specs/language.md)
2. **The skills decide how; this skill only batches** - Each incidencia runs through
   `/jflow-fix`, or `/jflow-spec` + `/jflow-build`, followed in full by its subagent. The briefs only
   change what a batch needs: the decisions come from the user up front, nothing is pushed, the work
   stacks on the batch branch. Never redo by prose what the skill does, and never do a subagent's work
   yourself: a blocked subagent is resumed with what it needs, or its incidencia ends as not done —
   you never write its specification, its code or its Jiku text
3. **Each incidencia on its own branch, stacked on the batch** - `jflow.py base set fixes/…` once;
   each skill cuts its `fix/{id}-…` / `feat/{id}-…` from it with `jflow.py branch` as usual, so
   `evidence`, `spec diff`, `mr-text` and the verifier compare against the batch and see only that
   incidencia. The orchestrator merges it into the batch (`--no-ff`) only after APPROVED. Never commit
   a requirement directly on the batch branch
4. **Nothing is done until a clean-context verifier approves it** - The `jflow-verifier-agent` loop of
   the skill, with its rules: a new verifier every round, the previous findings passed on, stop when a
   finding survives three fixes or after eight rounds. A subagent that hands back without the verdict
   is not done (Step 4.3)
5. **Never push** - Not the incidencia branches, not the batch, not `dev`, not tags. Give the user the
   exact push commands
6. **One writer at a time** - Incidencias that change the repository run one after another: they share
   the Docker stack, the test databases and the definition's IDs. A specification without
   implementation (spec only) may run in parallel with them
7. **Questions only up front, and only the user's** - The choice of incidencias, the triage, the
   product decisions and the branch slug, in Step 0–2. After that, ask only what a subagent stopped on
   (a genuinely new product decision). Every question about an incidencia also offers «Leave it as a
   separate incidencia and continue». Never ask about the process
8. **Verify every claim an option makes before offering it** - An option that says «X applies only
   to the portal» must be true in the definition; a wrong option leads the user to approve something
   that then has to be corrected. Take «Other» answers literally: they are the decision, not a hint
9. **Jiku only through `jflow.py`** - The subagents move a requirement to `desarrollo` (the user
   confirms it when they confirm the run); the states after that are the user's
10. **Deterministic work through `jflow.py`** - `git-check`, `jiku list --type incidencia --detail`,
    `jiku fetch`, `status`, `load`, `base set`, `base clear`, `out-of-scope --list`, `def-check`,
    `workdir`
11. **Do NOT dump content in chat** - Except the list of Step 0, which is what the user chooses from:
    the report goes to a file in the working folder, with a summary in the chat

## Execution

### Step 0: Choose the Incidencias

```bash
python3 .claude/scripts/jflow.py git-check --mode implement
```

`OK` continue; `BEHIND`, `DIRTY`, `NO_DEV` stop and say what to do; `NO_REMOTE` warn in one line and
continue; `OTHER_BRANCH` stop: the batch starts from an up-to-date, clean `dev` (on a batch branch of a
previous run, say so and ask whether to continue it — then skip Step 3's creation and go on from it).

`$ARGUMENTS` = `{ids} {slug}`, both optional.

**With ids:** fetch each one (`jflow.py jiku fetch {id}`) and keep only those of type `incidencia`. For
any other, say in one line that it is not an incidencia, its type, and that it goes through
`/jflow-spec` + `/jflow-build` on its own.

**Without ids:** list the open incidencias:

```bash
python3 .claude/scripts/jflow.py jiku list analisis,planificacion,en_cola,desarrollo,revision --type incidencia --detail
```

Show that table **in the chat, as text, every row**, with the column names and the states in the
user's language (the titles and summaries as they are) — it is what the user reads to choose. Do not
summarize it, group it, recommend, or put it in an `AskUserQuestion` dialog (the dialog hides the chat
and cannot hold the list). Below it, one line, and **end your turn** to wait for the written answer:

```markdown
Write the ids of the incidencias to resolve (for example: `705, 713`) or «all».
```

Accept any reasonable answer («705 y 713», «all but 669», «#707»). An id not in the list: say so and
ask again the same way. An empty list: say there are no open incidencias and stop.

---

### Step 1: Inventory and Triage

```bash
python3 .claude/scripts/jflow.py status
python3 .claude/scripts/jflow.py jiku fetch {id}     # each chosen one
```

Cross Jiku with git (`git branch -a`, `git log --all --oneline | grep "(#{id})"`) and look for:

- incidencias already covered by another one's commits;
- incidencias in `desarrollo` with no branch and no commits (an inconsistency to report);
- leftovers written in the last comments of incidencias already resolved («remains open…», «Does not
  include…»): nobody sees them again unless this run surfaces them.

Read each one enough to classify it — the code it touches and the definition around it (`jflow.py load
--id …`), against `/jflow-fix` Rule 2:

| Class | When | Runs as |
|---|---|---|
| **fix** | A bug, or a small change that touches nothing documented | `/jflow-fix`, [brief-fix.md](references/brief-fix.md) |
| **spec+build** | Changes a documented element, or needs a product decision | `/jflow-spec` then `/jflow-build`, in one subagent, [brief-spec-build.md](references/brief-spec-build.md) |
| **spec only** | The change lives in another repository, or the user wants it specified now and built later | `/jflow-spec` only, [brief-spec-only.md](references/brief-spec-only.md) |
| **close** | Already solved by another requirement | The user closes it in Jiku |
| **postpone** | The user decides so | Stays as it is in Jiku |

Order: security first, then what unblocks others, then the rest. Show the user the triage as a short
table (id, title, class, why) — the user confirms it in Step 2.

---

### Step 2: Every Decision, in One Round

For each spec+build and spec-only incidencia, find its real decisions: what `/jflow-spec` would ask
(scope, business rules, security policy and permissions, stored data, user experience, contradictions
with a decision) — not what a default, a standard or consistency settles. Then ask, in as few
`AskUserQuestion` calls as possible (at most 4 questions each, your recommendation first and marked,
each question self-contained: it names the incidencia, because the dialog may be all the user sees):

- the triage, if any class is debatable (a fix that may not be small);
- each product decision, with «Leave it as a separate incidencia and continue» among the options;
- the branch slug, if not given;
- whether specifications are written to Jiku directly with the user's answers (recommended: yes,
  stopping only on a new decision) or shown for review before building.

Confirming the run confirms moving each incidencia to `desarrollo` when its work starts: say so.

**WAIT for the user's answers.**

---

### Step 3: Batch Branch

```bash
git switch dev && git pull --ff-only     # git pull only if there is a remote
git branch -a --list "*fixes/{YYYY-MM-DD}-{slug}"    # must print nothing: if it exists, pick another slug
git switch -c fixes/{YYYY-MM-DD}-{slug}
python3 .claude/scripts/jflow.py base set fixes/{YYYY-MM-DD}-{slug}
```

From here on, `jflow.py branch` cuts every incidencia's branch from the batch, and `git-check` accepts
standing on it.

Gather the repository's environment notes the subagents need (ports that clash, known flaky tests,
images that must exist locally) in `$(python3 .claude/scripts/jflow.py workdir)/batch-notes.md`.

---

### Step 4: One Incidencia at a Time

**4.1 Start its subagent**

Stand on the batch branch. Start one `general-purpose` subagent in the background, with this prompt:

1. "Read the batch rules first: `.claude/skills/jflow-batch-fix/references/brief-{fix | spec-build |
   spec-only}.md`, and the repository notes: `{batch-notes.md path}`. They override the skill where
   they collide."
2. The skill(s) to run on which id; the batch branch `fixes/…` (the recorded base).
3. The incidencia in two lines, `jflow.py jiku fetch {id}` for the full text, and the code and
   definition pointers you already found.
4. **The user's decisions, quoted as the user's words.**
5. The scope edges: what not to touch, what only to report.

Tell the user in one line what is running and what comes next. Do not poll its output: wait for its
hand-back. A spec-only incidencia may start at the same time as one that writes the repository.

**4.2 When the subagent stops with a question**

Ask the user (one `AskUserQuestion` round, with «Leave it as a separate incidencia and continue»),
then resume **the same subagent** (`SendMessage`) with the answers and with what changed since it
stopped: the new head of the batch, the definition IDs other incidencias took meanwhile (it re-runs
`jflow.py next-id` for every new ID in its draft), contract versions that moved. Meanwhile, the next
incidencia may run if it does not depend on the stopped one and does not write the repository at the
same time.

A subagent blocked by something that is not a decision (a tool or a permission it lacks, a command
that fails outside its change): tell the user what blocks it and what would unblock it, and resume it
once that is solved; if it cannot be solved in this run, the incidencia ends as not done. Never finish
its work yourself.

A fix whose subagent finds it is not small (`/jflow-fix` Step 1 writes `not-small-{id}.md`) becomes
spec+build: ask its decisions, then run it again with the other brief.

**4.3 When the subagent asks for the verifier**

The skill launches its own `jflow-verifier-agent`. A subagent that cannot (no `Agent` tool) hands back
with `VERIFY REQUEST` and the exact text the skill would pass the verifier. Then you launch a **new**
`jflow-verifier-agent` in the foreground with that text (and the previous findings, «Previous round
at {commit}: …», from the second round on), and resume the same subagent with the verdict as it came:
REJECTED → it fixes every finding and asks again; APPROVED → it saves the verdict and closes. The stop
rule is the skill's: a finding that survives three fixes, or eight rounds, ends that incidencia as not
done.

**4.4 Check the delivery**

Before telling the user an incidencia is done:

```bash
git log --oneline fixes/{…}..{its branch}     # its commits, (#id) in each subject
git status --short                             # clean tree
python3 .claude/scripts/jflow.py out-of-scope {id} --list
```

- The verdict is **APPROVED**, as the verifier wrote it (rounds and findings in the report).
- What it found out of scope is recorded in Jiku, not only in its report.
- Its assumptions do not contradict the user's decisions.
- Its `run-end` left nothing running; stop any background task or agent of its own still alive.

Then merge it into the batch and tell the user, in two or three lines, what the product does now and
what stays open:

```bash
git switch fixes/{…}
git merge --no-ff {its branch} -m "Merge branch '{its branch}' into fixes/{…}"
```

An incidencia that ends not done is not merged: say what is open, and go on with the next one.

---

### Step 5: Close the Batch

**5.1 Report**

Write the report with [report-template.md](references/report-template.md) to
`$(python3 .claude/scripts/jflow.py workdir)/batch-report-{slug}.md`, show its summary in the chat
with the file's absolute path as a link.

**5.2 Leftovers**

For each incidencia of the batch, list what its closing comment leaves open. For each item: is it
recorded in an **open** requirement? If not, ask the user (one round): record it (`jflow.py
out-of-scope`), do it now (a new run of this batch under the same id), or drop it — a dropped item gets
an internal comment on its incidencia saying it was decided not to do it and why.

**5.3 For the user**

- Which incidencias can move to `resuelto`, which to close as already covered (they do it in Jiku).
- What a release needs outside the repository: images or tools to publish (checked on the registry,
  not assumed), connectors to ship first, identity-provider settings, new environment variables.
- The push command of the batch branch, if they want an MR from it to `dev` (the MR texts of each
  incidencia are in the working folder).

**5.4 Merge into dev** — only when the user says so:

```bash
git switch dev && git pull --ff-only     # git pull only if there is a remote
git merge --no-ff fixes/{…} -m "Merge branch 'fixes/{…}' into dev"
python3 .claude/scripts/jflow.py def-check
python3 .claude/scripts/jflow.py base clear
```

Say how far ahead of `origin/dev` it is and give `git push origin dev` for the user to run.

## Output

- Branch `fixes/{date}-{slug}`, with each verified incidencia's branch merged into it; local only
- `dev` with the batch merged, when the user asked for it; local only
- `batch-report-{slug}.md` in the working folder, plus each skill's MR text and verdict there
- Jiku: what each skill writes (specification, task, `desarrollo`, closing comment, out-of-scope
  records), and the comments on dropped leftovers
