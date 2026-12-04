"""What is left to do: the specification in Jiku against what the definition and the tests of the
current branch already have. Used to resume an open branch, or to adapt a reopened requirement whose
specification changed after it was implemented."""

import re
from pathlib import Path

from .evidence import scan_tests
from .lang import value
from .md import LOCAL_AC_RE, prefix_of, render_table


def _norm(s):
    return re.sub(r"\s+", " ", (s or "").replace("\\|", "|")).strip().rstrip(".").lower()


def definition_text(defn):
    """{id: (text as a criterion, origin)} for every row a criterion can map to."""
    out = {}
    for p in defn.blocks:
        req, fail = defn.block_rows(p)
        for r in req:
            text = r.get("Requirement") or (f"{r.get('Event', '')}: {r.get('Channel', '')} → {r.get('Recipient', '')} — "
                                            f"{r.get('Content', '')}")
            out[r["ID"]] = (text, r.get("Origin", "").strip())
        for r in fail:
            out[r["ID"]] = (f"{r.get('Condition', '')} → {r.get('Result', '')}", r.get("Origin", "").strip())
    for r in defn.invariants():
        out[r["ID"]] = (r.get("Rule", ""), r.get("Origin", "").strip())
    for r in defn.guarantees():
        out[r["ID"]] = (f"{r.get('Guarantee', '')}: {r.get('Mechanism', '')}", r.get("Origin", "").strip())
    return out


DECISION_TEXT = ("Topic", "Decision", "Rejected", "Reason")


def integration_definition(repo):
    """The definition as the current branch's base has it (the integration branch, or the base recorded
    when the branch was cut from another one), read into a temporary folder; None when the current branch
    is that base or it has no definition."""
    import io
    import shutil
    import subprocess
    import tarfile

    from .definition import Definition
    from .repo import Repo

    from .workflow import base_of
    branch = base_of(repo)
    if repo.git("rev-parse", "--abbrev-ref", "HEAD", check=False).strip() == branch:
        return None
    r = subprocess.run(["git", "archive", "--format=tar", branch, "_jflow"], cwd=repo.root, capture_output=True)
    if r.returncode != 0:
        return None
    tmp = Path(repo.tmp) / "integration-definition"
    shutil.rmtree(tmp, ignore_errors=True)
    tmp.mkdir(parents=True)
    with tarfile.open(fileobj=io.BytesIO(r.stdout)) as tar:
        tar.extractall(tmp, filter="data")
    return Definition(Repo(tmp))


def definition_changes(base, defn, spec):
    """D1–D3: what changed in the definition between the integration branch and this branch that the
    specification does not account for. [[ID, Change, State, Detail]]"""
    rows = []
    crit = {c["ID"] for c in spec.criteria()[0]}
    decisions = spec.decisions()
    # D1: a decision changes only by reverting it (it moves to Reverted, and a `new` one replaces it)
    now = {d["ID"]: d for d in defn.decisions() if d.get("ID")}
    for d in base.decisions():
        cur = now.get(d.get("ID"))
        if not cur:
            continue
        changed = [c for c in DECISION_TEXT if _norm(d.get(c)) != _norm(cur.get(c))]
        if changed:
            rows.append([d["ID"], "—", "decision changed without reverting it",
                         f"{', '.join(changed)} changed: restore the integration branch's text and, if the change is "
                         f"on purpose, have the specification revert it (`reverts` + `new`)"])
    # D2: a row of the definition changes only through a criterion
    before, after = definition_text(base), definition_text(defn)
    for cid, (text, _) in sorted(before.items()):
        if cid in after and cid not in crit and _norm(text) != _norm(after[cid][0]):
            rows.append([cid, "—", "row changed without a criterion",
                         "restore the previous text, or have the specification include it with «modify»"])
    # D3: a row leaves «out of scope» only with the decision that brings it in
    gone = ({_norm(r.get("Out of scope")): r.get("Out of scope") for r in base.rows("out-of-scope.md", "Out of scope")}
            .items())
    still = {_norm(r.get("Out of scope")) for r in defn.rows("out-of-scope.md", "Out of scope")}
    reverted = {d.get("ID", "").strip() for d in decisions if value(d.get("Type")) == "reverts"}
    cited = _norm(" ".join(" ".join(d.values()) for d in decisions
                           if value(d.get("Type")) in ("new", "reverts"))
                  + " " + " ".join(" ".join(d.values()) for d in base.decisions() if d.get("ID") in reverted))
    for key, item in gone:
        if key and key not in still and key not in cited:
            rows.append(["Out of scope", "—", "row removed without a decision",
                         f"«{item}»: the specification needs the decision that brings it in; otherwise, restore the row"])
    return rows



def spec_diff(repo, defn, spec):
    tag = f"#{spec.id}"
    have = definition_text(defn)
    tests = scan_tests(repo.root)
    rows, pending = [], 0
    crit, bad = spec.criteria()
    from .spec import decided_local
    listed = {c["ID"] for c in crit}
    for cid in decided_local(repo, spec.id):
        # decided in this branch and listed: checked like a criterion until `spec amend` adds it
        if cid not in listed and cid in have:
            crit.append({"ID": cid, "Change": "add", "Criterion": have[cid][0]})
    mentioned = set()
    for c in crit:
        cid, change = c["ID"], value(c.get("Change"))
        mentioned.add(cid)
        has_test = bool(tests.get(cid))
        if LOCAL_AC_RE.fullmatch(cid):
            state = "done" if has_test else "test missing"
            rows.append([cid, change, state, ""])
            pending += state != "done"
            continue
        cur = have.get(cid)
        if change == "remove":
            if cur:
                rows.append([cid, change, "still in the definition", ""])
                pending += 1
            if has_test:
                rows.append([cid, change, "tests still carry its ID", ", ".join(tests[cid][:3])])
                pending += 1
            if not cur and not has_test:
                rows.append([cid, change, "done", ""])
            continue
        notes = []
        if not cur:
            notes.append("missing in the definition")
        elif _norm(cur[0]) != _norm(c.get("Criterion")):
            notes.append(f"the definition's text is different: «{cur[0][:80]}»")
        elif change in ("add", "modify") and cur[1] != tag:
            notes.append(f"Origin is «{cur[1]}», not {tag}")
        if not has_test:
            notes.append("test missing")
        rows.append([cid, change, "done" if not notes else "pending", "; ".join(notes)])
        pending += bool(notes)
    for cid, (text, origin) in sorted(have.items()):
        if origin == tag and cid not in mentioned:
            rows.append([cid, "—", "left over: the specification no longer includes it",
                         "take it out of the definition, with its code and its tests"])
            pending += 1
    known = {r["ID"] for r in defn.decisions()}
    reverted = {r["ID"] for r in defn.reverted()}
    for d in spec.decisions():
        did, kind = d.get("ID", "").strip(), value(d.get("Type"))
        if kind == "new" and did not in known:
            rows.append([did, "new", "missing in decisions.md", ""])
            pending += 1
        elif kind == "reverts" and did not in reverted:
            rows.append([did, "reverts", "not moved to Reverted yet", ""])
            pending += 1
    params = {p["Parameter"].strip().lower(): p for p in defn.parameters()}
    for p in spec.parameters():
        name, change = p.get("Parameter", "").strip(), value(p.get("Change"))
        cur = params.get(name.lower())
        if change == "remove" and cur:
            rows.append([name, change, "still in parameters.md", ""])
            pending += 1
        elif change in ("add", "modify") and (not cur or _norm(cur.get("Value")) != _norm(p.get("Value"))):
            rows.append([name, change, "pending", "missing in parameters.md or with another value"])
            pending += 1
    base = integration_definition(repo)
    if base is not None:
        for r in definition_changes(base, defn, spec):
            rows.append(r)
            pending += 1
    for n, line in bad:
        rows.append(["?", "?", "unreadable criterion", line[:80]])
    head = (f"#{spec.id}: {pending} pending. The technical detail (data, schema, interface, flows, architecture) "
            "is compared by hand against _jflow/.\n\n")
    return head + render_table(["ID", "Change", "State", "Detail"], rows)


# ---------- def-check --requirement ----------

E2E_RE = re.compile(r"(^|/)(e2e|end-to-end|playwright)(/|\.)|\.e2e\.", re.I)
HTTP_CODE_RE = re.compile(r"\b[45]\d\d\b")


def _op_key(op):
    return op["id"] or f"{op['method']} {op['path']}"


def _op_sig(op):
    return {k: v for k, v in op.items() if k not in ("line",)}


def _base_contracts(repo, base, paths):
    """{path: ops} of the contracts as the base branch has them."""
    import subprocess
    from .definition import parse_contract
    out = {}
    tmp = Path(repo.tmp) / "base-contracts"
    tmp.mkdir(parents=True, exist_ok=True)
    for p in paths:
        rel = repo.rel(p)
        r = subprocess.run(["git", "show", f"{base}:{rel}"], cwd=repo.root, capture_output=True, text=True)
        if r.returncode != 0:
            out[p] = []
            continue
        f = tmp / p.name
        f.write_text(r.stdout, encoding="utf-8")
        out[p] = parse_contract(f)
    return out


def requirement_check(repo, defn, id_):
    """What a verifier rejects again and again and a script can see, for the work of #id on this branch
    against its base. Returns (observations, things to check by hand)."""
    from .workflow import base_of
    tag = f"#{int(id_)}"
    base = base_of(repo)
    obs, notes = [], []
    changed = set(repo.git("diff", "--name-only", f"{base}...HEAD", check=False).splitlines())
    added = set(repo.git("diff", "--name-only", "--diff-filter=A", f"{base}...HEAD", check=False).splitlines())

    # R1: an operation this branch adds or changes carries x-origin '#id'
    before = _base_contracts(repo, base, list(defn.contracts))
    touched_ops = []
    for p, ops in defn.contracts.items():
        old = {_op_key(o): _op_sig(o) for o in before.get(p, [])}
        for op in ops:
            key = _op_key(op)
            if old.get(key) == _op_sig(op):
                continue
            touched_ops.append(op)
            if op.get("origin") != tag:
                obs.append(f"[R1] {repo.rel(p)}: {key} {'is new' if key not in old else 'changed'} in this branch: "
                           f"its x-origin is «{op.get('origin') or '—'}», not '{tag}'")

    # R2: a failure condition of #id with an HTTP code in its result is in some x-failure
    in_contracts = " ".join(" ".join(o["failures"]) for ops in defn.contracts.values() for o in ops)
    for p in defn.contracts:
        in_contracts += " " + p.read_text(encoding="utf-8")
    for prefix in defn.blocks:
        _, fail = defn.block_rows(prefix)
        for r in fail:
            if r.get("Origin", "").strip() == tag and HTTP_CODE_RE.search(r.get("Result", "")) \
                    and not re.search(rf"\b{re.escape(r['ID'])}\b", in_contracts):
                notes.append(f"[R2] {r['ID']} («{r.get('Result', '').strip()[:60]}») is in no x-failure of the "
                             "contracts: list it in the response that answers it (also a shared "
                             "components.responses entry)")

    # R3: how it is tested — new end-to-end test files are named in testing.md; rows changed here say Origin #id
    trel = "_jflow/prd/architecture/testing.md"
    ttext = (repo.arch / "testing.md").read_text(encoding="utf-8") if (repo.arch / "testing.md").exists() else ""
    for f in sorted(added):
        if E2E_RE.search(f) and re.search(r"\.(spec|test)\.[a-z]+$|_test\.\w+$", f):
            name = Path(f).name
            if name not in ttext and f not in ttext and str(Path(f).parent) not in ttext:
                obs.append(f"[R3] {f}: a new end-to-end test that {trel} does not name (its entry's «Test»)")
    if trel in changed:
        base_def = integration_definition(repo)
        old_rows = {}
        if base_def is not None:
            for fn in (base_def.test_entries, base_def.test_identities, base_def.test_externals):
                for row in fn():
                    old_rows[next(iter(row.values()), "")] = row
        for fn in (defn.test_entries, defn.test_identities, defn.test_externals):
            for row in fn():
                key = next(iter(row.values()), "")
                if old_rows.get(key) != row and row.get("Origin", "").strip() != tag:
                    obs.append(f"[R3] {trel}: the row «{key}» changed in this branch: its Origin is "
                               f"«{row.get('Origin', '').strip() or '—'}», not {tag}")

    # R4: a flow that names an operation this branch changed, and the flow did not change
    for d in defn.flows:
        rel = repo.rel(d.path)
        if rel in changed:
            continue
        text = d.path.read_text(encoding="utf-8")
        for op in touched_ops:
            names = [n for n in (op["id"], op["path"]) if n]
            if any(n in text for n in names):
                notes.append(f"[R4] {rel} names {_op_key(op)}, which this branch changed: check the flow still "
                             "describes it")
                break
    # R5: what whoever deploys must do (a new variable, another image version) has its note in the CHANGELOG
    ops = []
    env_old = repo.git("show", f"{base}:.env.example", check=False)
    env_new = (repo.root / ".env.example").read_text(encoding="utf-8") if (repo.root / ".env.example").exists() else ""
    var = re.compile(r"^\s*#?\s*([A-Z][A-Z0-9_]+)=", re.M)
    new_vars = sorted(set(var.findall(env_new)) - set(var.findall(env_old)))
    if new_vars:
        ops.append("new variables in .env.example: " + ", ".join(new_vars[:8]))
    for f in sorted(changed):
        if re.search(r"(^|/)(docker-)?compose[^/]*\.ya?ml$", f):
            d = repo.git("diff", f"{base}...HEAD", "--", f, check=False)
            imgs = sorted({l[1:].strip() for l in d.splitlines() if re.match(r"^\+\s*image:", l)})
            if imgs:
                ops.append(f"images changed in {f}: " + ", ".join(imgs[:4]))
    if ops:
        from .lang import say
        cl = (repo.root / "CHANGELOG.md").read_text(encoding="utf-8") if (repo.root / "CHANGELOG.md").exists() else ""
        um = re.search(r"^## \[(?:Sin publicar|Unreleased)\][^\n]*\n(.*?)(?=^## |\Z)", cl, re.M | re.S | re.I)
        unreleased = um.group(1) if um else ""
        heads = (say("Notes for existing installations", "en"), say("Notes for existing installations", "es"))
        nm = re.search(r"^### (?:" + "|".join(map(re.escape, heads)) + r")\s*\n(.*?)(?=^### |\Z)", unreleased, re.M | re.S)
        from .md import cited_ids
        if not nm or int(id_) not in cited_ids(nm.group(1)):
            notes.append(f"[R5] {'; '.join(ops)}: if whoever deploys must do something, add it under «"
                         f"{say('Notes for existing installations', repo.language)}» of [Unreleased] in CHANGELOG.md, "
                         f"citing {tag}")
    return obs, notes
