"""The end-to-end matrix of a requirement: each criterion, crossed with the entries the branch touches
(`architecture/testing.md`) and the actors of its row, and the end-to-end test that proves each cell.
The builder and the verifier read the same list. See .claude/specs/engineering.md (Testing).

A cell of a requirement row is (ID, entry, actor), for each actor of the row that the entry has; it
is proven by a line of the entry's end-to-end test files that carries both tags, `[ID]` and `[U-NN]`
(the test's name). A failure condition, or a requirement whose row names no actor, has a cell per
touched entry, proven by a line with `[ID]`. Only the entries that have an actor of the requirement's rows count. A cell that does not
apply is listed, with why, in `e2e-{id}.md` of the working folder — IDs as a comma list or a glob,
the entry and the actor as written or `*`:

    - HOR-E12 | Gestor interno | - | the web never sends an edit of another person's record
    - HOR-E8, HOR-E10, HOR-E11 | core NATS | * | validations, proven by the core integration tests
"""

import fnmatch
import os
import re

from .evidence import CODE_EXT, SKIP_DIRS
from .md import TEST_TAG_RE

ACTOR_RE = re.compile(r"\bU-\d+\b")
PATH_RE = re.compile(r"`([^`]+)`")
NA_RE = re.compile(r"^\s*-\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*(.+?)\s*$")


def _ids(cell):
    return [x.strip() for x in re.split(r"[,;]", cell or "") if x.strip()]


def changed_files(repo, base):
    """Files the branch changes against its base, committed or not."""
    out = set(repo.git("diff", "--name-only", f"{base}...HEAD", check=False).splitlines())
    out |= set(repo.git("diff", "--name-only", "HEAD", check=False).splitlines())
    out |= set(repo.git("ls-files", "--others", "--exclude-standard", check=False).splitlines())
    return {f.strip() for f in out if f.strip()}


def touched_services(defn, files):
    """{service} whose folder (`Folder` of services.md) holds a changed file."""
    out = set()
    for s in defn.services():
        folder = (s.get("Folder") or "").strip().strip("`").rstrip("/")
        if folder and folder not in ("—", "-") and any(f == folder or f.startswith(folder + "/") for f in files):
            out.add(s["Service"].strip())
    return out


def _test_files(root, entry):
    """The files of the entry's `Test` column (a folder is walked)."""
    files = []
    for raw in PATH_RE.findall(entry.get("Test", "")):
        p = root / raw.strip()
        if p.is_file():
            files.append(p)
        elif p.is_dir():
            for dirpath, dirnames, filenames in os.walk(p):
                dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS]
                files += [root / dirpath / f for f in filenames if os.path.splitext(f)[1] in CODE_EXT]
    return files


def _tagged_lines(root, files):
    """[(file:line, {tags}, {actors})] of every line with a test tag."""
    out = []
    for f in files:
        try:
            text = f.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            continue
        for i, line in enumerate(text.splitlines(), 1):
            tags = set(TEST_TAG_RE.findall(line))
            if tags:
                actors = {t for t in tags if ACTOR_RE.fullmatch(t)}
                out.append((f"{f.relative_to(root)}:{i}", tags - actors, actors))
    return out


def not_applicable(path):
    """[(ID patterns, entry, actor, why)] from e2e-{id}.md; entry and actor may be `*`."""
    out = []
    if path.is_file():
        for line in path.read_text(encoding="utf-8").splitlines():
            m = NA_RE.match(line)
            if m:
                ids, entry, actor, why = m.groups()
                if not (ACTOR_RE.fullmatch(actor) or actor == "*"):
                    actor = "-"
                out.append((_ids(ids), entry, actor, why))
    return out


def _why_na(rules, cid, entry, actor):
    for ids, e, a, why in rules:
        if (any(fnmatch.fnmatchcase(cid, p) for p in ids) and e in (entry, "*") and a in (actor, "*")):
            return why
    return None


def matrix(repo, defn, ids, base, na_path):
    """(cells, outside, entries) — cells: [(ID, entry, actor or "-", status, where)] with status ok,
    n/a or MISSING; outside: [(ID, why it has no cells)]; entries: the touched entry names."""
    reqs, fails = {}, set()
    for prefix in defn.blocks:
        req, fail = defn.block_rows(prefix)
        for r in req:
            reqs[r["ID"]] = set(ACTOR_RE.findall(r.get("Actor", "")))
        fails |= {r["ID"] for r in fail}
    services = touched_services(defn, changed_files(repo, base))
    actors = set().union(*(reqs[c] for c in ids if c in reqs))
    entries = [e for e in defn.test_entries() if e.get("Service", "").strip() in services
               and (not actors or actors & set(ACTOR_RE.findall(e.get("Actors", ""))))]
    na = not_applicable(na_path)
    lines = {e["Entry point"]: _tagged_lines(repo.root, _test_files(repo.root, e)) for e in entries}
    cells, outside = [], []
    for cid in ids:
        if cid in reqs:
            if not reqs[cid]:           # a rule of the product, no actor: like a failure condition
                wanted = [(e, "-") for e in entries]
            else:
                wanted = [(e, a) for e in entries
                          for a in sorted(reqs[cid] & set(ACTOR_RE.findall(e.get("Actors", ""))))]
                if not wanted:
                    outside.append((cid, "no touched entry has its actors"))
        elif cid in fails:
            wanted = [(e, "-") for e in entries]
        else:
            outside.append((cid, "not a requirement or failure condition of a block"))
            continue
        for e, actor in wanted:
            name = e["Entry point"]
            hit = [w for w, tags, actors in lines[name]
                   if cid in tags and (actor == "-" or actor in actors)]
            if hit:
                cells.append((cid, name, actor, "ok", ", ".join(hit[:2])))
            elif _why_na(na, cid, name, actor) is not None:
                cells.append((cid, name, actor, "n/a", _why_na(na, cid, name, actor)))
            else:
                cells.append((cid, name, actor, "MISSING", ""))
    return cells, outside, [e["Entry point"] for e in entries]
