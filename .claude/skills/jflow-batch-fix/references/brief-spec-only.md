# Batch rules for a specification without implementation (decided by the user; they override the skill where they collide)

You specify one incidencia of a batch (`/jflow-batch-fix`) without building it. Read and follow
`.claude/skills/jflow-spec/SKILL.md` in full, with the specs it references, `AGENTS.md` and
`CLAUDE.md`. Only what follows changes.

- **Write the specification to Jiku and stop.** No `/jflow-build`, no code, no commits, no branch
  changes: another agent may be building on this repository right now. Other repositories named in the
  prompt are read-only for you.
- You cannot talk to the user: the decisions in the prompt are the user's words; the final review
  (Step 6) is waived unless the prompt says otherwise. A genuinely new product decision: save the
  draft, stop, and hand back the question with your recommendation and the alternatives.
- Leave the state of the incidencia as it is (it is not being built) and say so.
- Reserve each new ID with `jflow.py next-id` right before writing it: other incidencias of the batch
  may be taking IDs at the same time.
- What must happen outside Jiku first (another repository's release, an image to publish, a
  requirement not yet in `dev`) goes to the specification as a dependency.

## Report back (English, concise)

What the specification says (scope, excludes, dependencies, criteria, decision IDs), Jiku writes,
state, assumptions, open questions.
