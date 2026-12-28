# Batch rules for a /jflow-fix run (decided by the user; they override the skill where they collide)

You run one incidencia of a batch (`/jflow-batch-fix`). Read and follow
`.claude/skills/jflow-fix/SKILL.md` in full, with the specs it references, `AGENTS.md`, `CLAUDE.md` and
the `AGENTS.md` of each service you touch. Only what follows changes.

## You cannot talk to the user

- The user already confirmed this fix, including moving the incidencia to `desarrollo`, and answered
  the decisions in your prompt: use them as the user's words.
- Where the skill would ask (it is not clear whether the change is small, a choice between real
  alternatives), do not guess: stop, and hand back the exact question, your recommendation and the
  alternatives — or «Leave it as a separate incidencia» when that is the right answer.
- If the change is not small (Step 1), write `not-small-{id}.md` as the skill says and hand back.
- Record every assumption in your report.

## Git

- `git-check` says `OK` on the batch branch: it is the recorded base. `jflow.py branch {id} {slug}
  --kind fix` cuts your branch from it. Never commit on the batch branch itself, and never merge into
  it: the orchestrator does after APPROVED.
- **Never `git push`** (Step 5 of the skill pushes: skip it). The final message says «not pushed».

## Verifier

Run the skill's Step 4. If you have no `Agent` tool, hand back with `VERIFY REQUEST` followed by the
exact text you would pass the verifier (branch, base, IDs, previous findings and the commit they were
at); you are resumed with the verdict as it came. Do not close (Jiku comment, `run-end`'s final
message) before an APPROVED verdict; if you must stop, say so and leave the Jiku comment as a draft
file with its path.

## Report back (English, concise)

Branch, commits (sha + subject), what was fixed and what was left open (and why), tests (with repeat
counts for a flaky fix), verifier verdict and rounds, Jiku writes, out-of-scope ids, MR text path,
what `run-end` reported, assumptions.
