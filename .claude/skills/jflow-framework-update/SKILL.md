---
name: jflow-framework-update
description: Update jiku flow in this repository to the latest version (or a given one) - compare versions, show the changes, decide what to do with local modifications, back up, update only what belongs to jiku flow and run the migrations
argument-hint: "[version, e.g. v1.2.0]"
allowed-tools: "Read, Bash, AskUserQuestion"
---

# Update Tools

## Purpose

Bring jiku flow in this repository's `.claude/` to the latest version (or the one the user names), without
losing local modifications, and run the migrations between the installed version and the new one. Only
what belongs to jiku flow changes: the files listed in `.claude/.jflow-manifest`, plus jiku flow's own
entries in `settings.json` and its block in `.claude/CLAUDE.md`; the user's own skills, agents and
settings are never touched. Everything mechanical is done by `.claude/scripts/framework-update.sh`, which
installs with the `jflow.py` of the downloaded version; the agent interprets its output, asks the user
what to do with local changes, and runs the agent migrations.

**Flow:**

```
Step 0: Download and compare versions
  |
Step 1: Show what changes (CHANGELOG)
  |
Step 2: Local modifications → the user decides
  |
Step 3: Back up and update
  |
Step 4: Script migrations, then agent migrations
  |
Step 5: Verify everything, commit, clean up, report
```

**Result:** `.claude/` at the new version, `.claude/.jflow-version` updated, the migrations applied,
everything verified, and the update committed (`chore: update jiku flow to {new}`, only `.claude/`); a
backup of the previous `.claude/` in the system's temp folder (it stays after `cleanup`).

**This command does NOT:**

- Push the update (it commits it, only `.claude/`, once everything is verified)
- Install jiku flow in a repository that does not have it (that is `install.sh`, see the README)
- Touch the user's own files in `.claude/`
- Touch the product's code, definition or guides

## References

**Read [Migrations README](.claude/migrations/README.md)** — only when there are agent migrations to
run (Step 4): their format and how to apply them.

## Pre-loaded Context

### Language

!`python3 .claude/scripts/jflow.py lang 2>/dev/null || echo "Talk to the user in the language they write in"`

## CRITICAL RULES

1. **Language** - Talk to the user in the language they write in (the product language until they write in their own words; with no project yet, the language of the request): the messages quoted below are
   templates, said in that language (the options of every question too: never copied in English). The commit message is English. See
   [Language](.claude/specs/language.md)
2. **Everything through the script** - `framework-update.sh` compares, backs up, updates, migrates and
   verifies. Never copy or delete files of `.claude/` by hand
3. **Only jiku flow's files change** - The script never touches a file that is not in the manifest;
   `settings.local.json`, `local-config.yaml` and `.jflow-version` are never shipped
4. **Local modifications are the user's call** - Ask with `AskUserQuestion` before replacing any
   `MODIFIED` file
5. **Done means verified and committed** - Run each command of the script on its own (not chained with
   `&&`), and read its output. The update ends with `verify` clean and its commit; with a problem it is
   not committed: report it and how to go back (the backup's path)
6. **After `update`, follow the new version of this skill** - The skill you started with is the
   installed one, the old version: `update` replaces it. Right after `update`, read
   `.claude/skills/jflow-framework-update/SKILL.md` again and go on from its Step 4 as it says now
   (new steps, such as verifying and committing, come with the new version)

## Execution

### Step 0: Versions

```bash
bash .claude/scripts/framework-update.sh check-version
bash .claude/scripts/framework-update.sh fetch-remote {version}  # the version the user gave; without one, the latest release
bash .claude/scripts/framework-update.sh compare
```

| Output | Action |
|---|---|
| `COMPARISON:0` | Same version: ask whether to reinstall it |
| `COMPARISON:1` | The local version is newer (local development of jiku flow?): warn and ask whether to continue |
| `COMPARISON:2` | Continue |

```bash
bash .claude/scripts/framework-update.sh check-clean
```

`CLAUDE_DIRTY` (it lists the files): `.claude/` has uncommitted changes, which the update's commit would
take. Ask: "Commit them first, apart (Recommended)" / "Include them in the update's commit" / "Cancel".
With the first, commit them yourself (`chore: local changes to .claude`, only those files).

---

### Step 1: What Changes

```bash
bash .claude/scripts/framework-update.sh changelog
```

Summarize for the user, in a few lines, what changes between the two versions (new or removed skills,
changes in how they work).

---

### Step 2: Local Modifications

```bash
bash .claude/scripts/framework-update.sh detect-changes
```

It lists what the update would do, by kind:

| Kind | Meaning |
|---|---|
| `NEW`, `UPDATE`, `REMOVE` | jiku flow's files to add, replace or delete: nothing of the user's |
| `MODIFIED` | jiku flow's files the user changed since they were installed |
| `CLASH` | a file of the user's with the same path as one of jiku flow's (no manifest yet) |
| `KEEP_REMOVED` | dropped by the new version but changed by the user: left in place |

If there are `MODIFIED` or `CLASH` files, ask with `AskUserQuestion`, for all of them or one by one:
1. Take the new version (the user's is saved next to it as `{file}.bkp`)
2. Keep the user's version (the new one is saved next to it as `{file}.new`)
3. Show the diff first
4. Cancel

---

### Step 3: Back Up and Update

```bash
bash .claude/scripts/framework-update.sh backup
bash .claude/scripts/framework-update.sh update                       # every MODIFIED file replaced
bash .claude/scripts/framework-update.sh update --keep {file1} {file2}  # these keep the user's version
```

Now read `.claude/skills/jflow-framework-update/SKILL.md` again — `update` just installed its new
version — and continue from its Step 4 (Rule 6). If `update` printed a syntax error after «Updated to»,
it was the old script reading itself after being replaced: the update is applied; go on.

---

### Step 4: Migrations

```bash
bash .claude/scripts/framework-update.sh migrate
```

It runs the script migrations whose target is between the installed version and the new one, updates
`.claude/.jflow-version`, and lists in `.claude/agent-migrations-pending.md` the ones that need the
agent.

```bash
cat .claude/agent-migrations-pending.md 2>/dev/null || echo "NO_PENDING"
```

For each listed migration (a `.md` file in `.claude/migrations/`): check its `requires` field against
this repository, and if it applies, follow its steps. When all are done, delete
`.claude/agent-migrations-pending.md`.

---

### Step 5: Verify, Commit and Report

```bash
bash .claude/scripts/framework-update.sh verify
```

It checks the version, that every file of the manifest is in place and as shipped (a kept file, with
its `.new`, is the user's), that the scripts parse and load, that the hooks of `settings.json` exist and
that every skill has its `SKILL.md`. Any problem: stop here, without committing, and report it with the
backup's path. Clean:

```bash
bash .claude/scripts/framework-update.sh commit {previous}
bash .claude/scripts/framework-update.sh cleanup
```

`commit` stages and commits only `.claude/`, with `chore: update jiku flow to {new}`; it never pushes.

```markdown
## jiku flow updated: {previous} → {new}

- Backup: {path}
- Your changes: {replaced (yours in `.bkp`) and kept (the new one in `.new`), or "none"}
- Left in place although the new version dropped them: {list or "none"}
- Migrations: {script and agent ones run, or "none"}
- Verified, and committed: `{commit}` (not pushed){{if the installer listed what is not jiku flow: "- Not
  jiku flow in `.claude/` (yours, or a previous framework's): {summary}; the hooks of settings.json that
  still run: {list}"}}
```

## Output

- `.claude/` at the new version, `.claude/.jflow-version` updated
- A backup of the previous `.claude/` in the system's temp folder
- One commit with the update, only `.claude/`, not pushed
