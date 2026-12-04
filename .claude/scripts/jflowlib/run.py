"""What a run leaves running: a snapshot of the repository's containers when a skill starts, and the
cleanup when it ends, so the machine is left as the run found it.

`run-start` records which containers of this repository's Compose project exist and run, and every
container id on the machine. `run-end` brings down what the run brought up (`make down` when the stack
was not up at the start), removes the containers of this repository the run created, and lists the other
containers created during the run without touching them: they may belong to another project, and the
agent decides with the repository's test scripts in view.

Docker is called through `JFLOW_DOCKER` (default `docker`), so the tests can replace it."""

import datetime
import json
import os
import subprocess

LABEL_DIR = "com.docker.compose.project.working_dir"


def _docker(*args):
    exe = os.environ.get("JFLOW_DOCKER", "docker")
    try:
        r = subprocess.run([exe, *args], capture_output=True, text=True, timeout=120)
    except (OSError, subprocess.TimeoutExpired):
        return None
    return r.stdout if r.returncode == 0 else None


def _containers(repo):
    """[{id, name, running, ours, created}] of every container on the machine; None without docker."""
    out = _docker("ps", "-a", "--no-trunc", "--format", "{{json .}}")
    if out is None:
        return None
    root = str(repo.root.resolve())
    rows = []
    for line in out.splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            c = json.loads(line)
        except ValueError:
            continue
        labels = dict(kv.split("=", 1) for kv in (c.get("Labels") or "").split(",") if "=" in kv)
        rows.append({"id": c.get("ID", ""), "name": c.get("Names", ""), "running": c.get("State") == "running",
                     "ours": labels.get(LABEL_DIR, "").rstrip("/") == root, "created": c.get("CreatedAt", "")})
    return rows


def state_path(repo, id_):
    return repo.tmp / f"run-{int(id_)}.json"


def start(repo, id_):
    """Record what exists before the run. Returns the message to print."""
    rows = _containers(repo)
    data = {"at": datetime.datetime.now().isoformat(timespec="seconds"), "docker": rows is not None,
            "all": sorted(c["id"] for c in rows or []),
            "ours_running": sorted(c["id"] for c in rows or [] if c["ours"] and c["running"])}
    state_path(repo, id_).write_text(json.dumps(data, indent=1), encoding="utf-8")
    if rows is None:
        return "run-start: docker is not available; nothing to record (run-end will only stop what you started)"
    up = len(data["ours_running"])
    return (f"run-start: {len(data['all'])} containers on the machine, {up} of this repository running "
            f"({'the stack is up' if up else 'the stack is down'})")


def _make_down(repo):
    if not (repo.root / "Makefile").exists():
        return False, "no Makefile"
    r = subprocess.run(["make", "down"], cwd=repo.root, capture_output=True, text=True)
    return r.returncode == 0, (r.stderr or r.stdout).strip()[-400:]


def end(repo, id_, not_ours=()):
    """Leave the machine as `start` found it. Containers in `not_ours` (id prefixes the agent checked
    belong to another project) are not reported again. Returns (clean, [lines])."""
    p = state_path(repo, id_)
    if not p.exists():
        return False, [f"run-end: no snapshot for #{id_}: run `jflow.py run-start {id_}` at the start of the run; "
                       "now only `make down` can be judged by hand"]
    before = json.loads(p.read_text(encoding="utf-8"))
    from .workflow import remove_clean_clones
    lines, clean = [], True
    if remove_clean_clones(repo):
        lines.append("removed the clean clone of the working folder")
    rows = _containers(repo)
    if rows is None:
        p.unlink()
        return True, [f"run-end: {line}" for line in lines] + \
            ["run-end: docker is not available; stop by hand any process the run started"]
    was_up = bool(before["ours_running"])
    ours_up = [c for c in rows if c["ours"] and c["running"] and c["id"] not in before["ours_running"]]
    if ours_up and not was_up:
        ok, msg = _make_down(repo)
        lines.append("make down: ok" if ok else f"make down failed: {msg}")
        clean &= ok
        rows = _containers(repo) or []
    known = set(before["all"])
    leftover = [c for c in rows if c["id"] not in known and c["ours"]]
    if was_up:
        # the stack was up: a service the run recreated keeps running; only what stopped is removed
        for c in leftover:
            if c["running"]:
                lines.append(f"kept {c['name']} ({c['id'][:12]}): the stack was up at the start")
        leftover = [c for c in leftover if not c["running"]]
    for c in leftover:
        if _docker("rm", "-f", "-v", c["id"]) is None:
            lines.append(f"could not remove {c['name']} ({c['id'][:12]})")
            clean = False
        else:
            lines.append(f"removed {c['name']} ({c['id'][:12]}): created by this run")
    if was_up:
        lines.append("the stack was up at the start: it stays up")
    foreign = [c for c in (_containers(repo) or []) if c["id"] not in known and not c["ours"]
               and not any(c["id"].startswith(x) for x in not_ours)]
    for c in foreign:
        state = "running" if c["running"] else "stopped"
        lines.append(f"NOT OURS? {c['name']} ({c['id'][:12]}, {state}, created {c['created']}): created during the run "
                     "but not by this repository's Compose — remove it if the run's tests created it "
                     f"(`docker rm -f -v {c['id'][:12]}`), never if it belongs to another project: then `run-end --not-ours {c['id'][:12]}`")
        clean = False
    if not lines:
        lines.append("nothing left: the machine is as the run found it")
    if clean:
        p.unlink()  # kept otherwise: run `run-end` again after removing what is left
    else:
        lines.append("something is left: deal with it and run `jflow.py run-end` again")
    return clean, [f"run-end: {line}" for line in lines]
