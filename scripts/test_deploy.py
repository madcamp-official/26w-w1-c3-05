"""Offline state-machine and CI-gate checks; no real Docker or GitHub writes."""
import io
import json
from pathlib import Path
import tempfile
import sqlite3
import subprocess
import sys
import unittest
from unittest.mock import patch

from deploy import DB_SNAPSHOT, WORKFLOW, Deployer, ci_passed

OLD = "a" * 40
NEW = "b" * 40


class FakeDeployer(Deployer):
    def __init__(self, root):
        super().__init__(root, "test-project", 8080)
        self.calls = []
        self.existing = False
        self.fail_start = None
        self.fail_build = False
        self.fail_restore = False

    def latest(self):
        return NEW

    def release(self, sha):
        return self.root

    def compose(self, sha, *args, **kwargs):
        self.calls.append((sha, *args))
        return "running-id" if self.existing else ""

    def build(self, sha):
        self.calls.append(("build", sha))
        if self.fail_build:
            raise RuntimeError("build failed")

    def stop(self, sha):
        self.calls.append(("stop", sha))

    def snapshot(self, sha, op, name):
        self.calls.append((op, sha))
        if op == "restore" and self.fail_restore:
            raise RuntimeError("restore failed")

    def start(self, sha):
        self.calls.append(("start", sha))
        if sha == self.fail_start:
            raise RuntimeError("unhealthy")


class DeployTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.deployer = FakeDeployer(Path(self.temp.name))
        self.state = self.deployer.load()

    def test_latest_fetches_dev_only(self):
        deployer = Deployer(Path(self.temp.name), "test-project", 8080)
        with patch.object(deployer, "git", side_effect=[None, NEW]) as git:
            self.assertEqual(deployer.latest(), NEW)
        from unittest.mock import call
        self.assertEqual(git.call_args_list, [
            call("fetch", "--no-tags", "origin", "+refs/heads/dev:refs/remotes/origin/dev"),
            call("rev-parse", "refs/remotes/origin/dev", capture=True)])

    def test_waits_for_ci(self):
        with patch("deploy.ci_passed", return_value=False):
            self.deployer.deploy(self.state)
        self.assertEqual(self.deployer.calls, [])

    def test_same_commit_is_noop(self):
        self.state["current"] = NEW
        with patch("deploy.ci_passed") as ci:
            self.deployer.deploy(self.state)
        ci.assert_not_called()

    def test_success_preserves_order_and_records_commit(self):
        self.state["current"] = OLD
        with patch("deploy.ci_passed", return_value=True):
            self.deployer.deploy(self.state)
        self.assertEqual(self.deployer.calls, [
            ("build", NEW), ("stop", NEW), ("save", NEW), ("start", NEW)])
        saved = self.deployer.load()
        self.assertEqual(saved["current"], NEW)
        self.assertIsNone(saved["pending"])

    def test_build_failure_never_stops_previous(self):
        self.state["current"] = OLD
        self.deployer.fail_build = True
        with patch("deploy.ci_passed", return_value=True), self.assertRaises(RuntimeError):
            self.deployer.deploy(self.state)
        self.assertEqual(self.deployer.calls, [("build", NEW)])

    def test_failed_release_rolls_back_and_is_quarantined(self):
        self.state["current"] = OLD
        self.deployer.fail_start = NEW
        with patch("deploy.ci_passed", return_value=True), self.assertRaises(RuntimeError):
            self.deployer.deploy(self.state)
        self.assertEqual(self.deployer.calls, [
            ("build", NEW), ("stop", NEW), ("save", NEW), ("start", NEW),
            ("stop", NEW), ("restore", NEW), ("start", OLD)])
        state = self.deployer.load()
        self.assertEqual(state["current"], OLD)
        self.assertEqual(state["failed"], NEW)
        with patch("deploy.ci_passed") as ci:
            self.deployer.deploy(state)
        ci.assert_not_called()
        self.deployer.fail_start = None
        with patch("deploy.ci_passed", return_value=True):
            self.deployer.deploy(state, retry=True)
        self.assertEqual(self.deployer.load()["current"], NEW)

    def test_restart_recovers_journal_before_fetching(self):
        self.state["current"] = OLD
        self.state["pending"] = {"target": NEW, "previous": OLD, "backup": "test.db",
                                 "snapshot_ready": True}
        self.deployer.save(self.state)
        self.deployer.deploy(self.deployer.load())
        self.assertEqual(self.deployer.calls, [
            ("stop", NEW), ("restore", NEW), ("start", OLD)])
        self.assertIsNone(self.deployer.load()["pending"])

    def test_recovery_failure_keeps_journal(self):
        self.state["current"] = OLD
        self.state["pending"] = {"target": NEW, "previous": OLD, "backup": "test.db",
                                 "snapshot_ready": True}
        self.deployer.save(self.state)
        self.deployer.fail_restore = True
        with self.assertRaises(RuntimeError):
            self.deployer.deploy(self.deployer.load())
        self.assertIsNotNone(self.deployer.load()["pending"])

    def test_first_deploy_refuses_unadopted_running_stack(self):
        self.deployer.existing = True
        with patch("deploy.ci_passed", return_value=True), self.assertRaises(RuntimeError):
            self.deployer.deploy(self.state)
        self.assertEqual(self.deployer.calls, [(NEW, "ps", "-q")])

    def test_first_deploy_failure_stops_candidate(self):
        self.deployer.fail_start = NEW
        with patch("deploy.ci_passed", return_value=True), self.assertRaises(RuntimeError):
            self.deployer.deploy(self.state)
        self.assertEqual(self.deployer.calls[-2:], [("stop", NEW), ("restore", NEW)])
        self.assertIsNone(self.deployer.load()["current"])

    def test_config_mismatch_cannot_use_existing_state(self):
        self.deployer.save(self.state)
        with self.assertRaises(RuntimeError):
            Deployer(self.temp.name, "other-project", 8080).load()


class SnapshotTests(unittest.TestCase):
    def test_sqlite_snapshot_restores_original_rows(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "orchestra.db"
            with sqlite3.connect(path) as db:
                db.execute("CREATE TABLE records (name TEXT)")
                db.execute("INSERT INTO records VALUES ('original')")
            script = DB_SNAPSHOT.replace('"/data/orchestra.db"', repr(str(path))).replace(
                '"/data/deploy-backups"', repr(str(Path(folder) / "deploy-backups")))
            subprocess.run([sys.executable, "-c", script, "save", "backup.db"], check=True)
            with sqlite3.connect(path) as db:
                db.execute("UPDATE records SET name = 'changed'")
            subprocess.run([sys.executable, "-c", script, "restore", "backup.db"], check=True)
            with sqlite3.connect(path) as db:
                self.assertEqual(db.execute("SELECT name FROM records").fetchall(), [("original",)])

    def test_actual_worktree_uses_exact_revision_and_leaves_checkout_untouched(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder)
            def git(*args):
                return subprocess.check_output(["git", *args], cwd=path, text=True).strip()
            git("init", "-q")
            git("config", "user.email", "test@example.invalid")
            git("config", "user.name", "CI Test")
            (path / ".gitignore").write_text(".deploy/\n")
            (path / "compose.yaml").write_text("first")
            git("add", ".")
            git("commit", "-qm", "initial")
            first = git("rev-parse", "HEAD")
            (path / "compose.yaml").write_text("second")
            git("commit", "-qam", "second")
            second = git("rev-parse", "HEAD")
            deployer = Deployer(path, "test-project", 8080)
            release = deployer.release(first)
            self.assertEqual((release / "compose.yaml").read_text(), "first")
            self.assertEqual(git("rev-parse", "HEAD"), second)
            self.assertEqual((path / "compose.yaml").read_text(), "second")
            self.assertEqual(git("status", "--porcelain"), "")


class GateTests(unittest.TestCase):
    def run_gate(self, **changes):
        run = dict(path=WORKFLOW, head_sha=NEW, head_branch="dev", event="push",
                   status="completed", conclusion="success")
        run.update(changes)
        with patch("deploy.urllib.request.urlopen",
                   return_value=io.BytesIO(json.dumps({"workflow_runs": [run]}).encode())):
            return ci_passed(NEW)

    def test_exact_success_only(self):
        self.assertTrue(self.run_gate())
        for key, value in (("path", ".github/workflows/other.yml"), ("head_sha", OLD), ("head_branch", "main"), ("event", "pull_request"),
                           ("status", "in_progress"), ("conclusion", "failure")):
            with self.subTest(key=key):
                self.assertFalse(self.run_gate(**{key: value}))

    def test_other_workflow_cannot_hide_newest_ci_failure(self):
        run = dict(path=WORKFLOW, head_sha=NEW, head_branch="dev", event="push",
                   status="completed", conclusion="success")
        runs = [dict(run, path=".github/workflows/other.yml"),
                dict(run, conclusion="failure"), run]
        with patch("deploy.urllib.request.urlopen", return_value=io.BytesIO(
                json.dumps({"workflow_runs": runs}).encode())):
            self.assertFalse(ci_passed(NEW))

    def test_network_error_is_not_approval(self):
        with patch("deploy.urllib.request.urlopen", side_effect=OSError("offline")):
            self.assertFalse(ci_passed(NEW))


if __name__ == "__main__":
    unittest.main()
