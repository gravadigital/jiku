# Batch rules for a /jflow-spec + /jflow-build run (decided by the user; they override the skills where they collide)

You run one incidencia of a batch (`/jflow-batch-fix`). Read and follow
`.claude/skills/jflow-spec/SKILL.md` and then `.claude/skills/jflow-build/SKILL.md` in full, with the
specs they reference, `AGENTS.md`, `CLAUDE.md` and the `AGENTS.md` of each service you touch. Only what
follows changes.

## You cannot talk to the user

- The user already answered the product decisions; they are in your prompt. Use them as the user's
  words (their reasons are the user's, not `(proposed)`); what you decide around them is `(proposed)`,
  as the skills say.
- Where the skills would ask something the prompt already decides, apply it and go on. The final
  review of `/jflow-spec` (Step 6) is waived unless the prompt says otherwise: write the specification
  to Jiku, then build it.
- Moving the incidencia to `desarrollo` is confirmed by the user.
- A **genuinely new product decision** — what `/jflow-spec` Rule 3 would ask, a conflict with a
  decision of `_jflow/prd/decisions.md`, a change that affects how an external integrator or connector
  works today (even an additive one), or a large gap `/jflow-build` Rule 3 would ask — is never
  guessed: save the draft, stop, and hand back the exact question(s), your recommendation and the
  alternatives, «Leave it as a separate incidencia» among them.
- Record every assumption in your report.

## Other incidencias of the batch

- They may take definition IDs while you work: reserve each new ID with `jflow.py next-id` right before
  writing it, and when you are resumed, check every ID of your draft again.

## Git

- `git-check` says `OK` on the batch branch: it is the recorded base. `jflow.py branch` cuts your
  branch from it. Never commit on the batch branch itself, and never merge into it: the orchestrator
  does after APPROVED.
- **Never `git push`** (Step 7 of `/jflow-build` pushes: skip it, and still write the MR text). The
  final message says «not pushed».

## Verifier

Run `/jflow-build` Step 6. If you have no `Agent` tool, hand back with `VERIFY REQUEST` followed by the
exact text you would pass the verifier (branch, base, specification, previous findings and the commit
they were at); you are resumed with the verdict as it came. Do not close before an APPROVED verdict; if
you must stop, say so.

## Report back (English, concise)

Branch, commits (sha + subject), definition IDs added, changed and reverted, contract versions, tests,
verifier verdict and rounds, Jiku writes, out-of-scope ids, MR text path, what `run-end` reported,
assumptions, what is left open and why, and anything needed outside this repository before a release.
