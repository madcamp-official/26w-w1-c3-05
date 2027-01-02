#!/usr/bin/env python3
"""Pull-based production deployer for the camp VM. No inbound SSH required."""
import argparse
import fcntl
import json
import logging
import os
from pathlib import Path
import re
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
from uuid import uuid4

LOG = logging.getLogger("madchestra-deploy")
SLUG = "madcamp-official/26w-w1-c3-05"
WORKFLOW = ".github/workflows/ci-cd.yml"
DEPLOY_BRANCH = "dev"
SHA = re.compile(r"[a-f0-9]{40}")
PROJECT = re.compile(r"[a-z0-9][a-z0-9_-]*")
OVERRIDE = """services:
  backend:
    image: "${DEPLOY_PROJECT}-backend:${DEPLOY_REVISION}"
  nginx:
    image: "${DEPLOY_PROJECT}-nginx:${DEPLOY_REVISION}"
"""
# Run inside the stopped stack's backend image, with its persistent /data volume.
DB_SNAPSHOT = r"""
import os, pathlib, sqlite3, sys
op, name = sys.argv[1:3]
db = pathlib.Path("/data/orchestra.db")
folder = pathlib.Path("/data/deploy-backups")
snapshot = folder / name
if op == "save":
    folder.mkdir(exist_ok=True)
    if not db.exists():
        print("No existing database")
        sys.exit(0)
    tmp = snapshot.with_suffix(".tmp")
    with sqlite3.connect(db.as_uri() + "?mode=ro", uri=True) as src, sqlite3.connect(tmp) as dst:
        src.backup(dst)
    os.replace(tmp, snapshot)
elif op == "restore" and snapshot.exists():
    with sqlite3.connect(snapshot.as_uri() + "?mode=ro", uri=True) as src, sqlite3.connect(db) as dst:
        src.backup(dst)
"""


def run(args, *, cwd=None, env=None, capture=False, stdin=None):
    result = subprocess.run(
        args, cwd=cwd, env=env, input=stdin, text=True, check=True,
        stdout=subprocess.PIPE if capture else None,
    )
    return result.stdout.strip() if capture else None


def atomic_write(path, data):
    tmp = path.with_name(path.name + ".tmp")
    with tmp.open("w") as handle:
        handle.write(data)
        handle.flush()
        os.fsync(handle.fileno())
    os.replace(tmp, path)
    # Persist the rename before starting or stopping any containers.
    fd = os.open(path.parent, os.O_RDONLY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def ci_passed(sha):
    query = urllib.parse.urlencode({"head_sha": sha, "branch": DEPLOY_BRANCH, "event": "push", "per_page": 100})
    url = f"https://api.github.com/repos/{SLUG}/actions/runs?{query}"
    request = urllib.request.Request(url, headers={
        "Accept": "application/vnd.github+json",
        "User-Agent": "madchestra-vm-deployer",
    })
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            runs = json.load(response)["workflow_runs"]
    except (OSError, ValueError, KeyError) as exc:
        LOG.warning("CI status unavailable, not deploying: %s", exc)
        return False
    # Use repository runs because this workflow lives on dev before the final main merge.
    # Only the newest run of this exact workflow, branch and commit can approve deployment.
    matching = next((item for item in runs
                     if item.get("path") == WORKFLOW
                     and item.get("head_sha") == sha
                     and item.get("head_branch") == DEPLOY_BRANCH
                     and item.get("event") == "push"), None)
    return bool(matching and matching.get("status") == "completed"
                and matching.get("conclusion") == "success")


class Deployer:
    def __init__(self, root, project, port):
        self.root = Path(root).resolve()
        self.project = project
        self.port = port
        self.state_dir = self.root / ".deploy"
        self.releases = self.state_dir / "releases"
        self.state_file = self.state_dir / "state.json"
        self.releases.mkdir(parents=True, exist_ok=True)
        self.override = self.state_dir / "images.yaml"

    def git(self, *args, capture=False):
        return run(["git", *args], cwd=self.root, capture=capture)

    def save(self, state):
        atomic_write(self.state_file, json.dumps(state, indent=2) + "\n")

    def load(self):
        if self.state_file.exists():
            state = json.loads(self.state_file.read_text())
            if state["project"] != self.project or state["port"] != self.port:
                raise RuntimeError("Project/port differ from saved deployment configuration")
            return state
        return {"project": self.project, "port": self.port, "current": None,
                "pending": None, "failed": None}

    def check_origin(self):
        origin = self.git("remote", "get-url", "origin", capture=True)
        allowed = {f"https://github.com/{SLUG}", f"git@github.com:{SLUG}"}
        if origin.removesuffix(".git") not in allowed:
            raise RuntimeError("Unexpected origin; refusing to deploy")

    def latest(self):
        self.git("fetch", "--no-tags", "origin", f"+refs/heads/{DEPLOY_BRANCH}:refs/remotes/origin/{DEPLOY_BRANCH}")
        return self.git("rev-parse", f"refs/remotes/origin/{DEPLOY_BRANCH}", capture=True)

    def release(self, sha):
        if not SHA.fullmatch(sha):
            raise ValueError(f"Invalid commit SHA: {sha!r}")
        path = self.releases / sha
        if not path.exists():
            self.git("worktree", "add", "--detach", str(path), sha)
        actual = run(["git", "rev-parse", "HEAD"], cwd=path, capture=True)
        dirty = run(["git", "status", "--porcelain"], cwd=path, capture=True)
        if actual != sha or dirty:
            raise RuntimeError(f"Release worktree is modified: {path}")
        if not (path / "compose.yaml").is_file():
            raise RuntimeError(f"No compose.yaml in {sha}")
        return path

    def compose(self, sha, *args, capture=False, stdin=None):
        path = self.release(sha)
        env = {**os.environ, "DEPLOY_PROJECT": self.project, "DEPLOY_REVISION": sha,
               "ORCHESTRA_PORT": str(self.port)}
        command = ["docker", "compose", "-p", self.project, "-f", str(path / "compose.yaml"),
                   "-f", str(self.override)]
        if (self.root / ".env").is_file():
            command.extend(["--env-file", str(self.root / ".env")])
        return run([*command, *args], cwd=path, env=env, capture=capture, stdin=stdin)

    def build(self, sha):
        self.compose(sha, "build")

    def stop(self, sha):
        # Shut down the public entrypoint first, then quiesce SQLite writers.
        self.compose(sha, "stop", "nginx")
        self.compose(sha, "stop", "backend")

    def snapshot(self, sha, op, name):
        self.compose(sha, "run", "--rm", "--no-deps", "--pull", "never", "-T", "--entrypoint", "python",
                     "backend", "-", op, name, stdin=DB_SNAPSHOT)

    def start(self, sha):
        # Do not expose the new backend until Alembic and its health check succeed.
        self.compose(sha, "up", "-d", "--no-build", "--pull", "never", "--no-deps", "--wait",
                     "--wait-timeout", "180", "backend")
        self.compose(sha, "up", "-d", "--no-build", "--pull", "never", "--wait",
                     "--wait-timeout", "180", "nginx")
        self.verify()

    def verify(self):
        base = f"http://127.0.0.1:{self.port}"
        with urllib.request.urlopen(base + "/api/health", timeout=10) as response:
            if json.load(response).get("status") != "ok":
                raise RuntimeError("API health check failed")
        with urllib.request.urlopen(base + "/", timeout=10) as response:
            if b'id="root"' not in response.read():
                raise RuntimeError("Frontend health check failed")

    def rollback(self, state):
        pending = state["pending"]
        target, previous = pending["target"], pending["previous"]
        LOG.warning("Recovering interrupted/failed deployment %s", target[:8])
        # If rollback fails, keep the journal intact; next invocation retries recovery.
        self.stop(target)
        if pending["snapshot_ready"]:
            self.snapshot(target, "restore", pending["backup"])
            pending["snapshot_ready"] = False
            self.save(state)
        if previous:
            self.start(previous)  # immutable commit-tagged images; no rebuild or network pull
            LOG.info("Restored release %s", previous[:8])
        else:
            LOG.warning("No earlier release. Services left stopped; inspect logs before retrying.")
        state["pending"] = None
        state["failed"] = target
        self.save(state)

    def adopt(self, state):
        if state["current"] or state["pending"]:
            raise RuntimeError("Deployment already initialized")
        sha = self.git("rev-parse", "HEAD", capture=True)
        services = self.compose(sha, "ps", "--status", "running", "--services", capture=True)
        if not {"backend", "nginx"}.issubset(services.splitlines()):
            raise RuntimeError("Selected Compose project does not have both services running")
        self.verify()
        self.build(sha)
        state["current"] = sha
        self.save(state)
        LOG.info("Adopted running release %s (operator confirmed deployed HEAD)", sha[:8])

    def deploy(self, state, *, retry=False):
        if state["pending"]:
            self.rollback(state)
            return
        target = self.latest()
        if target == state["current"] or (target == state["failed"] and not retry):
            return
        if not ci_passed(target):
            LOG.info("Waiting for successful %s CI: %s", DEPLOY_BRANCH, target[:8])
            return
        self.release(target)
        if not state["current"] and self.compose(target, "ps", "-q", capture=True):
            raise RuntimeError("Existing stack detected. Adopt the running HEAD before enabling deployment.")
        # Build without touching the active stack. Do not hammer an invalid build every minute.
        try:
            self.build(target)
        except Exception:
            state["failed"] = target
            self.save(state)
            raise
        pending = {"target": target, "previous": state["current"],
                   "backup": f"{target[:12]}-{uuid4().hex}.db", "snapshot_ready": False}
        state["pending"] = pending
        self.save(state)
        try:
            self.stop(target)
            self.snapshot(target, "save", pending["backup"])
            pending["snapshot_ready"] = True
            self.save(state)
            self.start(target)
        except Exception:
            LOG.exception("Release failed; attempting rollback")
            self.rollback(state)
            raise
        state.update(current=target, pending=None, failed=None)
        self.save(state)
        LOG.info("Deployed %s", target)

    def execute(self, *, retry=False, adopt=False):
        with (self.state_dir / "lock").open("a") as lock:
            try:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                LOG.info("Another deploy is in progress")
                return
            self.check_origin()
            atomic_write(self.override, OVERRIDE)
            state = self.load()
            if adopt:
                self.adopt(state)
            else:
                self.deploy(state, retry=retry)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--project", required=True, help="Existing Compose project name")
    parser.add_argument("--port", type=int, default=8080)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--retry", action="store_true", help="Retry the previously failed commit")
    mode.add_argument("--adopt-current", action="store_true",
                      help="Only if the healthy running stack was built from checkout HEAD")
    args = parser.parse_args()
    if not PROJECT.fullmatch(args.project) or not 1024 <= args.port <= 65535:
        parser.error("Use a valid Compose project name and port 1024-65535")
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    try:
        Deployer(args.repo, args.project, args.port).execute(retry=args.retry, adopt=args.adopt_current)
    except Exception:
        LOG.exception("Deployment did not complete")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
