"""Test coverage by ID and evidence from JUnit reports. See .claude/specs/engineering.md (Testing)."""

import datetime
import os
import re
import xml.etree.ElementTree as ET

from .lang import value
from .md import TEST_TAG_RE, render_table

SKIP_DIRS = {".git", "node_modules", "vendor", "dist", "build", ".next", ".astro", "coverage",
             ".dart_tool", "reports", "_jflow", "docs", ".claude", "target", "__pycache__", ".venv"}
TEST_FILE_RE = re.compile(r"(?i)(test|spec|e2e)")
CODE_EXT = {".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".go", ".dart", ".py", ".astro", ".vue",
            ".svelte", ".java", ".kt", ".rb", ".php", ".rs", ".cs"}


def scan_tests(root):
    """{tag: [file:line]} for every [ID] tag found in test files."""
    found = {}
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS]
        for fn in filenames:
            ext = os.path.splitext(fn)[1]
            if ext not in CODE_EXT:
                continue
            path = os.path.join(dirpath, fn)
            if not TEST_FILE_RE.search(path):
                continue
            try:
                text = open(path, encoding="utf-8", errors="ignore").read()
            except OSError:
                continue
            for i, line in enumerate(text.splitlines(), 1):
                for tag in TEST_TAG_RE.findall(line):
                    found.setdefault(tag, []).append(f"{os.path.relpath(path, root)}:{i}")
    return found


def coverage_for(repo, ids):
    tags = scan_tests(repo.root)
    return {i: tags.get(i, []) for i in ids}


def built_ids(defn):
    """Every ID the product must have a test for: requirements and failures of every block (the
    definition describes only what is built), the invariants applied in them, and their guarantees."""
    ids = []
    built = list(defn.blocks)
    for p in built:
        req, fail = defn.block_rows(p)
        ids += [r["ID"] for r in req + fail]
    invs = [i["ID"] for i in defn.invariants()
            if set(x.strip() for x in i.get("Applied in", "").split(",")) & set(built)]
    ids += invs
    from .md import ids_in
    for g in defn.guarantees():
        if set(ids_in(g.get("Rule", ""))) & set(ids):
            ids.append(g["ID"])
    return ids


# ---------- JUnit ----------

def branch_start(repo):
    """When the work of the current branch started: the commit time of its merge-base with its base, or
    None on the base itself. JUnit reports older than that belong to other work."""
    from .workflow import base_of
    base = base_of(repo)
    if repo.git("rev-parse", "--abbrev-ref", "HEAD", check=False) == base:
        return None
    mb = repo.git("merge-base", base, "HEAD", check=False)
    t = repo.git("log", "-1", "--format=%ct", mb, check=False) if mb else ""
    return int(t) if t.isdigit() else None


def read_junit(reports_dir, since=None, stale=None):
    """[{name, classname, file, status, message}] from every JUnit XML under reports_dir. Reports written
    before `since` (a timestamp) are left out and their names added to `stale`."""
    cases = []
    if not reports_dir.is_dir():
        return cases
    for p in sorted(reports_dir.rglob("*.xml")):
        if since is not None and p.stat().st_mtime < since:
            if stale is not None:
                stale.append(p.name)
            continue
        try:
            root = ET.parse(p).getroot()
        except ET.ParseError:
            continue
        for tc in root.iter("testcase"):
            status, msg = "passed", ""
            for child in tc:
                if child.tag in ("failure", "error"):
                    status, msg = "failed", (child.get("message") or child.text or "").strip()[:200]
                elif child.tag == "skipped":
                    status = "skipped"
            cases.append({"name": tc.get("name", ""), "classname": tc.get("classname", ""),
                          "file": p.name, "status": status, "message": msg})
    return cases


def evidence(repo, id_, criteria_rows, write=True):
    """Criterion -> tests -> result from the JUnit reports. `criteria_rows`: [{ID, Criterion}] of the
    specification (from Jiku), or of the IDs a direct change proves. Writes the table to the working
    folder (evidence-{id}.md) for the MR text. Returns (ok, table_md, summary, failed, path)."""
    stale = []
    cases = read_junit(repo.reports / "junit", since=branch_start(repo), stale=stale)
    by_tag = {}
    for c in cases:
        for tag in TEST_TAG_RE.findall(f"{c['classname']} {c['name']}"):
            by_tag.setdefault(tag, []).append(c)
    rows, ok = [], True
    for crit in criteria_rows:
        cid = crit["ID"].strip()
        if value(crit.get("Change")) == "remove":
            continue
        tests = by_tag.get(cid, [])
        if not tests:
            result, ok = "❌ no test", False
        elif any(t["status"] == "failed" for t in tests):
            result, ok = "❌ fails", False
        elif all(t["status"] == "skipped" for t in tests):
            result, ok = "❌ skipped", False
        else:
            n = sum(1 for t in tests if t["status"] == "passed")
            result = f"✅ passes ({n})"
        names = "<br>".join(f"{t['name'][:90]}" for t in tests[:4]) + (" …" if len(tests) > 4 else "")
        rows.append([cid, crit.get("Criterion", "")[:120], names or "—", result])
    total = len(cases)
    failed = sum(1 for c in cases if c["status"] == "failed")
    passed = sum(1 for c in cases if c["status"] == "passed")
    commit = f"`{repo.git('rev-parse', '--short', 'HEAD', check=False) or '—'}`"
    if repo.git("status", "--porcelain", "--untracked-files=no", check=False):
        commit += " plus uncommitted changes (commit them and run it again for the MR)"
    nrep = len(list((repo.reports / "junit").rglob("*.xml"))) if (repo.reports / "junit").is_dir() else 0
    summary = (f"Computed on {datetime.datetime.now().strftime('%Y-%m-%d %H:%M')} at commit {commit} "
               f"with `jflow.py evidence`, from {nrep - len(stale)} JUnit reports: {total} tests, {passed} pass, "
               f"{failed} fail.")
    if stale:
        summary += (f" Left out, written before this branch started (other work): {', '.join(stale[:6])}"
                    f"{' …' if len(stale) > 6 else ''}.")
    table = render_table(["Criterion", "What is verified", "Tests", "Result"], rows)
    path = repo.tmp / f"evidence-{int(id_)}.md"
    if write:
        path.write_text(summary + "\n\n" + table + "\n", encoding="utf-8")
    return ok, table, summary, failed, path
