"""Offline checks of the version-aware release protocol. No network, tags or publication."""

from contextlib import redirect_stderr, redirect_stdout
from email.message import Message
import traceback
import base64
import hashlib
import io
import json
import os
import socket
import subprocess
from pathlib import Path
import tempfile
import unittest
import zipfile
from urllib.error import HTTPError
from unittest.mock import patch

import vectors_registry as registry
import release_evidence as evidence
import release_010 as legacy
import vectors_release as r
import release_spec as spec

HERE = Path.cwd()
NOTES = "# @takazudo/zudo-vectors 0.2.0\n\n## English\n\nFixture.\n\n## 日本語\n\nフィクスチャ。\n"


def manifest(version="0.2.0", previous="0.1.0", **change):
    raw = NOTES.replace("0.2.0", version).encode()
    row = dict(
        schema=1,
        package=spec.NAME,
        version=version,
        previous=previous,
        notes="notes/" + version + ".md",
        notesSha256=hashlib.sha256(raw).hexdigest(),
        candidate="c" * 64,
        sha256="d" * 64,
        integrity="sha512-" + base64.b64encode(b"x" * 64).decode(),
        packed=1000,
        installed=4000,
        files=6046,
        exports=4016,
    )
    row.update(change)
    return row


def hypothetical(tmp, **change):
    row = manifest(**change)
    notes = Path(tmp) / Path(row["notes"]).name
    notes.write_text(NOTES.replace("0.2.0", row["version"]))
    release = spec.Release(row, spec.manifest_bytes(row))
    release.notes = notes
    return release


class UpstreamRun(unittest.TestCase):
    """inspect() binds publication to exactly one reviewed CI job and artifact."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.release = hypothetical(tmp.name)
        sha, tree = "a" * 40, "b" * 40
        repo = dict(id=r.RID, full_name=r.REPO)
        self.run_ = dict(
            repository=repo, head_repository=repo, head_sha=sha, head_branch="main", run_attempt=1,
            head_commit=dict(id=sha, tree_id=tree), id=1, workflow_id=469846376, path=r.CI, event="push",
            status="completed", conclusion="success", created_at="2026-01-01T00:00:00Z",
            run_started_at="2026-01-01T00:00:00Z", updated_at="2026-01-01T00:10:00Z",
        )
        op = dict(self.run_, id=2, workflow_id=469970703, path=r.FLOW, event="workflow_run", status="in_progress",
                  conclusion=None, created_at="2026-01-01T00:11:00Z")

        def step(number, name, start, end):
            return dict(number=number, name=name, status="completed", conclusion="success",
                        started_at=f"2026-01-01T00:0{start}:00Z", completed_at=f"2026-01-01T00:0{end}:00Z")

        self.job = dict(
            id=5, name="vector-contract", run_id=1, run_attempt=1, head_sha=sha, status="completed", conclusion="success",
            started_at="2026-01-01T00:01:00Z", completed_at="2026-01-01T00:09:00Z",
            steps=[step(1, "Run npm test", 1, 3),
                   step(2, "Run python3 -B tools/rehearse_release.py", 3, 7)],
        )
        self.data = json.dumps(dict(
            commit=sha, tree=tree, publisher=r.digest(Path(r.FLOW).read_bytes()),
            workflow=r.digest(Path(r.CI).read_bytes()), manifest=self.release.digest, sha256=self.release.sha256,
            packed=self.release.packed, notes=r.digest(self.release.notes.read_bytes()), package=spec.NAME,
            version=self.release.version, prepared=True,
        )).encode()
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, "w") as z:
            for name in ("browser", "imports", "pack", "rehearsal"):
                z.writestr(name + ".json", self.data if name == "rehearsal" else b"{}")
        self.zip = buffer.getvalue()
        self.meta = dict(
            id=9, name="vector-evidence-" + sha, expired=False, size_in_bytes=len(self.zip),
            digest="sha256:" + r.digest(self.zip), created_at="2026-01-01T00:08:00Z",
            expires_at="2026-04-01T00:00:00Z",
            workflow_run=dict(id=1, repository_id=r.RID, head_repository_id=r.RID, head_sha=sha, head_branch="main"),
        )
        event = Path(tmp.name) / "event.json"
        event.write_text(json.dumps(dict(action="completed", repository=repo, workflow_run=self.run_)))
        self.env = dict(
            GITHUB_REPOSITORY=r.REPO, GITHUB_REPOSITORY_ID=str(r.RID), GITHUB_RUN_ATTEMPT="1",
            GITHUB_REF="refs/heads/main", GITHUB_EVENT_NAME="workflow_run", GITHUB_SHA=sha, GITHUB_WORKFLOW_SHA=sha,
            GITHUB_WORKFLOW_REF=r.REPO + "/" + r.FLOW + "@refs/heads/main", GITHUB_EVENT_PATH=str(event),
            UPSTREAM="1", GITHUB_RUN_ID="2",
        )
        self.source = dict(commit=sha, tree=tree)
        self.rows = {
            "actions/runs/1": self.run_,
            "actions/runs/2": op,
            "actions/workflows/publish-vectors.yml": dict(id=469970703, path=r.FLOW, state="active"),
            "git/commits/" + sha: dict(tree=dict(sha=tree)),
            "actions/artifacts/9/zip": self.zip,
        }

    def inspect(self, jobs=None, artifacts=None):
        jobs = [self.job] if jobs is None else jobs
        artifacts = [self.meta] if artifacts is None else artifacts
        rows = dict(self.rows)
        rows["actions/runs/1/attempts/1/jobs"] = dict(total_count=len(jobs), jobs=jobs)
        rows["actions/runs/1/artifacts"] = dict(total_count=len(artifacts), artifacts=artifacts)
        with (
            patch.dict(r.ENV, self.env),
            patch.object(r, "source", return_value=self.source),
            patch.object(r, "api", side_effect=lambda path, **_: rows[path]),
            patch.object(r.time, "time", return_value=r.timestamp("2026-01-01T00:12:00Z")),
        ):
            return r.inspect(self.release)

    def test_exact_run(self):
        data, binding = self.inspect()
        self.assertEqual(data, self.data)
        self.assertEqual(json.loads(binding)["artifact"], 9)

    def test_job_set(self):
        renamed = dict(self.job, name="legacy-seed")
        for jobs in ([], [self.job, renamed], [self.job, self.job], [renamed]):
            with self.subTest(names=[j["name"] for j in jobs]), self.assertRaises(ValueError):
                self.inspect(jobs=jobs)

    def test_job_execution(self):
        test, rehearsal = self.job["steps"]
        for change in [
            dict(conclusion="failure"),
            dict(head_sha="c" * 40),
            dict(run_attempt=2),
            dict(completed_at="2026-01-01T00:11:00Z"),
            dict(steps=[]),
            dict(steps=[test]),
            dict(steps=[rehearsal, test]),
            dict(steps=[test, dict(rehearsal, conclusion="skipped")]),
            dict(steps=[test, dict(rehearsal, name="Other")]),
            dict(steps=[test, dict(rehearsal, started_at="2026-01-01T00:02:00Z")]),
        ]:
            with self.subTest(change=change), self.assertRaises(ValueError):
                self.inspect(jobs=[dict(self.job, **change)])

    def test_artifact_set(self):
        for artifacts in (
            [],
            [self.meta, dict(self.meta, id=10, name="legacy-seed-15d9708")],
            [self.meta, self.meta],
            [dict(self.meta, name="vector-evidence-other")],
            [dict(self.meta, digest="sha256:" + "0" * 64)],
            [dict(self.meta, created_at="2026-01-01T00:06:00Z")],
            [dict(self.meta, workflow_run=dict(self.meta["workflow_run"], head_sha="c" * 40))],
        ):
            with self.subTest(artifacts=artifacts), self.assertRaises(ValueError):
                self.inspect(artifacts=artifacts)

    def test_contract_workflow_is_read_only(self):
        workflow = Path(r.CI).read_text()
        for forbidden in ("workflow_dispatch", "id-token:", ": write", "environment:", "npm publish"):
            self.assertNotIn(forbidden, workflow)


class Controls(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.release = hypothetical(tmp.name, version="0.1.0", previous=None, base="b"*40)
        self.sha = "a"*40
        self.head = "c"*40
        self.binding = "test"
        env = patch.dict(r.ENV, GITHUB_SHA=self.sha)
        env.start()
        self.addCleanup(env.stop)

    def test_hold_has_no_network(self):
        with patch.object(spec, "target", return_value=None), patch.object(r, "source"), \
             patch.object(r, "api", side_effect=AssertionError), \
             patch.object(r, "package_document", side_effect=AssertionError):
            r.main("gate")
            r.main("prepare")
            for mode in ["claim", "submit", "verify", "finalize", "rebuild"]:
                with self.assertRaises(ValueError):
                    r.main(mode)

    def test_manifest(self):
        with tempfile.TemporaryDirectory() as tmp:
            self.addCleanup(os.chdir, HERE)
            os.chdir(tmp)
            Path("notes").mkdir()
            spec.ROOT.mkdir(parents=True)
            notes = Path("notes/0.1.0.md")
            notes.write_text("## English\nSupplemental raster FAIL 8/18\n## 日本語")
            row = manifest("0.1.0", None, base="a"*40, policy="b"*64, inventory="c"*64,
                           notesSha256=r.digest(notes.read_bytes()))
            path = spec.ROOT / "0.1.0.json"
            path.write_bytes(spec.manifest_bytes(row))
            self.assertEqual(spec.manifests()[0].version, "0.1.0")
            for change in [dict(base="main"), dict(previous="0.0.1"), dict(files=True),
                           dict(package="other"), dict(notesSha256="f"*64), dict(exports=0),
                           dict(version="0.1.0-alpha"), dict(policy=""), dict(extra=True)]:
                path.write_bytes(spec.manifest_bytes(dict(row, **change)))
                with self.assertRaises(ValueError):
                    spec.manifests()
            with self.assertRaises(ValueError):
                r.parse('{"version":"1","version":"2"}')
            os.chdir(HERE)

    def test_merge_and_review(self):
        release = self.release
        commit = dict(sha=self.sha, parents=[dict(sha="b"*40), dict(sha=self.head)],
                      files=[dict(filename=f, status="added") for f in
                             ("CHANGELOG.md", "contract/releases/0.1.0.json", "notes/0.1.0.md")])
        self.assertTrue(r.release_intent(commit, self.sha, release))
        self.assertFalse(r.release_intent(dict(commit, files=[]), self.sha, release))
        with self.assertRaises(ValueError):
            r.release_intent(dict(commit, parents=[dict(sha=self.sha)]*2), self.sha, release)
        owner = dict(id=128233, login="Takazudo")
        repo = dict(id=r.RID, full_name=r.REPO)
        stamp = "2026-01-01T00:01:00Z"
        pr = dict(number=12, merged=True, merged_by=owner, merge_commit_sha=self.sha,
                  merged_at=stamp, created_at=stamp, changed_files=3,
                  head=dict(sha=self.head, repo=repo), base=dict(repo=repo, ref="main"))
        with patch.object(r, "api", side_effect=[[pr], pr, dict(tree=dict(sha="t"))]), \
             patch.object(evidence, "admission", return_value={"receipt": 1}):
            self.assertEqual(r.verify_merge_owner(commit, self.sha, release, "t"), {"receipt": 1})
        pr["merged_by"] = dict(id=2, login="other")
        with patch.object(r, "api", side_effect=[[pr], pr]), self.assertRaises(ValueError):
            r.verify_merge_owner(commit, self.sha, release, "t")

    def test_reservation_and_consumption(self):
        stage = "0.0.0-stage"
        package = {"name": spec.NAME, "maintainers": [{"name": "takazudo"}],
                   "versions": {stage: dict(name=spec.NAME, version=stage)}, "time": {stage: "date"},
                   "dist-tags": {"latest": stage}}
        policy = dict(stageSha256=r.digest(r.canonical(package).encode()))
        with patch.object(r, "tag_policy", return_value=policy), \
             patch.object(spec, "manifests", return_value=[self.release]):
            r.registration(package, self.release)
            for change in [{"versions": {}}, {"maintainers": []}, {"dist-tags": {"latest": "0.1.0"}},
                           {"time": {"0.1.0": "gone"}}, {"versions": {"1.0.0": {}}}, {"extra": 1}]:
                with self.assertRaises((KeyError, ValueError)):
                    r.registration(dict(package, **change), self.release)
            self.release.previous = "0.0.1"
            with self.assertRaises(ValueError):
                r.registration(package, self.release)

    def draft(self):
        return dict(**r.fields(self.release, True), id=7, node_id="draft",
                    created_at="2026-01-01T00:00:00Z", updated_at="2026-01-01T00:00:01Z",
                    published_at=None, assets=[], author=dict(login="github-actions[bot]", id=41898282))

    def write(self, response, lists, previous=None, direct=None):
        with patch.object(r, "verify_tag"), patch.object(r.time, "sleep"), \
             patch.object(r, "all_releases", side_effect=lists):
            writes = []
            def api(path, data=None, **kwargs):
                if data:
                    writes.append(data)
                    self.assertEqual(data, r.fields(self.release, previous is None))
                    if isinstance(response, Exception):
                        raise response
                    return response
                if path == "branches/main":
                    return dict(commit=dict(sha=self.sha))
                self.assertEqual(path, "releases/7")
                return (direct or response) if writes else previous
            with patch.object(r, "api", side_effect=api):
                try:
                    return r.write_release(self.release, self.binding, "tag", previous)
                finally:
                    self.assertLessEqual(len(writes), 1)

    def test_list_delay_and_prior_revision(self):
        old = self.draft()
        self.assertEqual(self.write(old, [[], [old], [old]]), old)
        new = dict(old, draft=False, published_at="2026-01-01T00:00:02Z",
                   updated_at="2026-01-01T00:00:02Z")
        self.assertEqual(self.write(new, [[old], [old], [], [new], [new]], old), new)
        with self.assertRaises(TimeoutError):
            self.write(old, [[]]*5)
        with self.assertRaises(ConnectionError):
            self.write(ConnectionError(), [])
        with self.assertRaises(ConnectionError):
            self.write(ConnectionError(), [[old]], old)

    def test_draft_conflicts(self):
        old = self.draft()
        for change in [dict(tag_name="v2"), dict(target_commitish="main"), dict(name="other"),
                       dict(id=8), dict(body="altered"), dict(node_id="new"),
                       dict(updated_at="2026-01-01T00:00:03Z"), dict(assets=[1])]:
            bad = dict(old, **change)
            with self.assertRaises(ValueError):
                self.write(old, [[bad]])
            with self.assertRaises(ValueError):
                self.write(old, [], direct=bad)
        with self.assertRaises(ValueError):
            self.write(old, [[old, old]])
        with self.assertRaises(ValueError):
            self.write(dict(old, tag_name="wrong"), [])

    def test_duplicate_before_write(self):
        with patch.object(r, "exact_ref", return_value=[{}]), \
             patch.object(r, "api", side_effect=AssertionError):
            with self.assertRaises(ValueError):
                r.claim(self.binding, self.release)

    def test_publication_boundary(self):
        text = Path(r.FLOW).read_text()
        self.assertIn("workflows: [Vector contracts]", text)
        self.assertNotIn("workflow_dispatch", text)
        self.assertEqual(text.count("id-token: write"), 1)
        self.assertEqual(text.count("contents: write"), 3)
        witness = text.split("  witness:")[1].split("  submit:")[0]
        submit = text.split("  submit:")[1].split("  verify:")[0]
        self.assertEqual(submit.count("tools/vectors_release.py submit"), 1)
        self.assertIn("env -u ACTIONS_ID_TOKEN_REQUEST_TOKEN -u ACTIONS_ID_TOKEN_REQUEST_URL", submit)
        self.assertLess(submit.index("tools/vectors_release.py await-witness"), submit.index(evidence.UPLOAD))
        self.assertIn("if: success() && !cancelled() && github.run_attempt == '1'", submit)
        self.assertIn("tools/vectors_release.py witness", witness)
        self.assertNotIn("id-token:", witness)
        self.assertNotIn("npm ", witness)
        self.assertIn("needs.witness.result == 'success'", text)
        self.assertNotIn("contents: write", text.split("  submit:")[1].split("  verify:")[0])
        self.assertNotIn("secrets.", text)

    def test_tuf_registry_signing_role(self):
        subprocess.run(["node", "tools/npm-signing-key.test.js"], cwd=HERE, check=True)

    def test_registry_and_provenance_tamper(self):
        with self.assertRaises(ValueError):
            registry.metadata({}, b"wrong", self.release)
        statement, _ = registry.claims(self.sha, "1", "abc", self.release.version)
        for key in ("subject", "predicate", "predicateType"):
            env = dict(payloadType="application/vnd.in-toto+json",
                       payload=base64.b64encode(json.dumps(dict(statement, **{key: None})).encode()).decode())
            with patch.object(subprocess, "run", side_effect=AssertionError), self.assertRaises(ValueError):
                registry.provenance(dict(dsseEnvelope=env), self.sha, "1", "abc",
                                    self.release.version, "wrong", [])


    def test_registry_poll_delayed_and_bounded(self):
        tick = [0]
        delays = []

        def advance(seconds):
            delays.append(seconds)
            tick[0] += seconds

        with patch.object(registry, "registry", side_effect=[
            registry.RegistryPending("tarball"), registry.RegistryPending("metadata"), (b"bytes", "proof")
        ]) as read:
            self.assertEqual(registry.wait_for_registry("binding", self.release, clock=lambda: tick[0], sleep=advance),
                             (b"bytes", "proof"))
        self.assertEqual(delays, [5, 10])
        self.assertTrue(all(call.kwargs == {"verify": True} for call in read.call_args_list))

        tick[0] = 0
        delays.clear()
        with patch.object(registry, "registry", side_effect=registry.RegistryPending("attestation")) as read:
            with self.assertRaisesRegex(TimeoutError, "do not republish or rerun"):
                registry.wait_for_registry("binding", self.release, budget=75, clock=lambda: tick[0], sleep=advance)
        self.assertEqual(delays, [5, 10, 20, 40])
        self.assertEqual(read.call_count, 4)

    def test_registry_poll_only_retries_exact_not_found(self):
        url = registry.tarball(self.release.version)
        for status, at, expected in [
            (404, url, registry.RegistryPending),
            (404, registry.DOCUMENT, HTTPError),
            (403, url, HTTPError),
            (500, url, HTTPError),
        ]:
            with self.subTest(status=status, at=at):
                with patch.object(registry, "fetch", side_effect=HTTPError(at, status, "", None, io.BytesIO())):
                    with self.assertRaises(expected):
                        registry.public_resource(url)
        for error in (ValueError("public package bytes"), ValueError("wrong provenance"),
                      ValueError("unexpected latest"), ValueError("unexpected registry version"),
                      json.JSONDecodeError("malformed attestation", "!", 0),
                      HTTPError(url, 403, "", None, io.BytesIO())):
            with self.subTest(error=error):
                if isinstance(error, HTTPError):
                    error.close()
                with patch.object(registry, "registry", side_effect=error) as read, patch.object(registry.time, "sleep") as sleep:
                    with self.assertRaises(type(error)) as failure:
                        registry.wait_for_registry("binding", self.release, sleep=sleep)
                    self.assertIs(failure.exception, error)
                    read.assert_called_once()
                    sleep.assert_not_called()

    def test_rule(self):
        rule = dict(
            id=1,
            target="tag",
            enforcement="active",
            source=r.REPO,
            updated_at="t",
            source_type="Repository",
            conditions=dict(ref_name=dict(exclude=[], include=list(reversed(r.PATTERNS)))),
            rules=[dict(type="update"), dict(type="deletion")],
        )
        policy = dict(id=1, updated_at="t")
        r.retention(rule, policy)
        legacy = dict(ref_name=dict(exclude=[], include=["refs/tags/v0.1.0", "refs/tags/zudo-vectors-attempt/0.1.0/publish"]))
        for bad in [
            dict(conditions=legacy),
            dict(bypass_actors=[1]),
            dict(enforcement="evaluate"),
            dict(rules=[dict(type="deletion")]),
            dict(updated_at="other"),
        ]:
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                r.retention(dict(rule, **bad), policy)

    def test_submit_is_single_attempt_and_checks_revision(self):
        raw = b"synthetic candidate"
        self.release.sha256 = r.digest(raw)
        rev = r.revision(self.draft())
        proof = r.draft_digest(self.binding, 7, self.release, rev)
        with patch.dict(r.ENV, REVISION=rev, DRAFT_PROOF=proof, DRAFT="7", MARKER="m", TAG_OBJECT="t",
                        GH_TOKEN="blocked", GITHUB_TOKEN="blocked", GITHUB_RUN_ID="25",
                        GITHUB_JOB="submit", GITHUB_RUN_ATTEMPT="1",
                        ACTIONS_ID_TOKEN_REQUEST_TOKEN="fixture", ACTIONS_ID_TOKEN_REQUEST_URL="fixture"), \
             patch.object(r, "verify_tag"), patch.object(r, "ready"), \
             patch.object(evidence, "upload_witness", return_value=r.time.time()), \
             patch.object(r, "api", return_value=dict(commit=dict(sha=self.sha))), \
             patch.object(Path, "read_bytes", return_value=raw), \
             patch.object(subprocess, "check_output", return_value=b"11.9.0"), \
             patch.object(subprocess, "run", side_effect=TimeoutError) as send:
            with patch.dict(r.ENV, REVISION="changed"), self.assertRaises(ValueError):
                r.submit(self.binding, self.release)
            with patch.object(evidence, "upload_witness", return_value=r.time.time()-91), self.assertRaises(ValueError):
                r.submit(self.binding, self.release)
            send.assert_not_called()
            with self.assertRaises(TimeoutError):
                r.submit(self.binding, self.release)
            send.assert_called_once()
            args, kwargs = send.call_args
            self.assertIn("--provenance", args[0])
            self.assertEqual(kwargs["env"]["NPM_CONFIG_FETCH_RETRIES"], "0")
            self.assertNotIn("GH_TOKEN", kwargs["env"])
            self.assertNotIn("GITHUB_TOKEN", kwargs["env"])

    def test_consumed_or_published(self):
        with tempfile.TemporaryDirectory() as tmp:
            first = hypothetical(tmp, version="0.2.0", previous=None)
            second = hypothetical(tmp, version="0.2.1", previous=first.version)
            package = {"name": spec.NAME, "maintainers": [dict(name="takazudo")],
                       "versions": {first.version: dict(name=spec.NAME, version=first.version,
                                                       dist=dict(integrity=first.integrity))},
                       "time": {}, "dist-tags": {"latest": first.version}}
            with patch.object(spec, "manifests", return_value=[first, second]), patch.object(r, "audit_prior") as audit:
                self.assertTrue(r.published(package, first))
                with self.assertRaisesRegex(ValueError, "catalog already published"):
                    r.registration(package, second)
                second.candidate = "f"*64
                r.registration(package, second)
                package["versions"].clear()
                audit.side_effect = ValueError("unclaimed predecessor")
                with self.assertRaisesRegex(ValueError, "unclaimed predecessor"):
                    r.predecessor(package, second)
                audit.side_effect = None
                self.assertIsNone(r.predecessor(package, second))
                audit.assert_called_with(first, None)

    def test_tag_and_revision_conflict(self):
        row = self.draft()
        with patch.dict(r.ENV, DRAFT="7", REVISION=r.revision(row)):
            r.check_release(row, False, self.release)
            for change in [dict(tag_name="other"), dict(updated_at="2026-01-01T00:00:08Z"),
                           dict(author=dict(id=0, login="test")), dict(node_id="alien")]:
                with self.assertRaises(ValueError):
                    r.check_release(dict(row, **change), False, self.release)
        bad = dict(ref="refs/tags/" + self.release.tag, object=dict(type="commit", sha=self.sha))
        with patch.object(r, "api", return_value=bad), patch.object(r, "tag_message"), self.assertRaises(ValueError):
            r.verify_tag(self.release.tag, self.sha, self.binding)


    def test_prepare_only_writes_review_files(self):
        from rehearse_release import prepare
        with tempfile.TemporaryDirectory() as tmp:
            self.addCleanup(os.chdir, HERE)
            os.chdir(tmp)
            Path("notes").mkdir()
            Path("contract").mkdir()
            r.TAG_POLICY.write_text("synthetic policy")
            Path("notes/0.1.0.md").write_text("## English\\nFAIL 8/18\\n## 日本語")
            proof = manifest("0.1.0", None, inventory="a"*64)
            with patch("rehearse_release.source"), patch("rehearse_release.rehearse", return_value=proof), \
                 patch.object(spec, "git", side_effect=["b"*40, "b"*40, "A\tnotes/0.1.0.md"]):
                with self.assertRaises(ValueError):
                    prepare("1.0.0")
                prepare("0.1.0")
            row, = spec.manifests()
            self.assertEqual(row.manifest["base"], "b"*40)
            self.assertEqual(Path("CHANGELOG.md").read_bytes(), spec.changelog([row]))
            with patch.object(spec, "git", return_value="b"*40):
                self.assertIsNone(spec.target())  # later maintenance commit
            with patch.object(spec, "git", side_effect=["b"*40, "", "b"*40, "M\tsite/page.tsx"]), \
                 patch.object(subprocess, "run"), self.assertRaises(ValueError):
                spec.target()
            os.chdir(HERE)

    def test_witness_draft(self):
        draft = self.draft()
        rev = r.revision(draft)
        proof = r.draft_digest(self.binding, 7, self.release, rev)
        with patch.dict(r.ENV, GITHUB_JOB="witness", GITHUB_RUN_ID="1", DRAFT="7",
                        REVISION=rev, DRAFT_PROOF=proof, MARKER="m", TAG_OBJECT="t"), \
             patch.object(evidence, "current_jobs", return_value={"submit": {}}), \
             patch.object(evidence, "active_readiness", return_value=1), \
             patch.object(r, "ready"), patch.object(r, "verify_tag"):
            with self.assertRaisesRegex(ValueError, "read-only"):
                r.api("releases", draft)
            for change in [dict(id=8), dict(tag_name="other"), dict(body="drift"), dict(draft=False),
                           dict(updated_at="2026-01-01T00:00:04Z"), dict(target_commitish="main")]:
                with patch.object(r, "api", return_value=dict(draft, **change)), self.assertRaises(ValueError):
                    r.witness(self.binding, self.release)
            with patch.object(r, "api", side_effect=[draft, [], [draft], dict(commit=dict(sha=self.sha)), draft]):
                r.witness(self.binding, self.release)

    def test_bad_publication_date(self):
        for value in [None, "", 1, "not a date", "2000-01-01T00:00:01Z", "2999-01-01T00:00:00Z"]:
            with self.assertRaises(ValueError):
                r.published_at(dict(self.draft(), published_at=value))

    def test_changed_admission_after_prepare(self):
        raw = r.canonical(dict(source=self.sha, tree="tree", admission={"id": 1}))
        with patch.object(r, "source", return_value={"tree": "tree"}), patch.object(r, "api"), \
             patch.object(r, "verify_merge_owner", return_value={"id": 2}), self.assertRaises(ValueError):
            r.accepted(self.release, raw)

    def test_prior_requires_verified_registry_and_finalization(self):
        prior = hypothetical(self.release.notes.parent, version="0.2.0")
        prior.manifest["policy"] = "p"
        verified = "a"*64
        published = dict(self.draft(), name=prior.title, tag_name=prior.tag, body=prior.notes.read_text(), draft=False, updated_at=stamp(15), published_at=stamp(12))
        bound = dict(source=self.sha, tree="tree", publisherId=evidence.PUBLISHER, contractId=469846376, attempt=1,
                     package=r.NAME, version=prior.version, manifest=prior.digest, sha256=prior.sha256,
                     proof="f"*64, archive="sha256:"+"a"*64, admission={"receipt": 1})
        raw = r.canonical(bound)
        complete = r.completion(raw, "marker", "tag", published, verified)
        def check(audit=complete, recorded=verified):
            with patch.object(r, "introduction", return_value=self.sha), patch.object(subprocess, "check_output", return_value=prior.raw), \
                 patch.object(r, "api", side_effect=[{}, published]), \
                 patch.object(spec, "git", return_value="tree"), \
                 patch.object(r, "verify_merge_owner", return_value={"receipt": 1}), \
                 patch.object(evidence, "historical_runs", return_value=dict(id=42, updated_at=stamp(20))), \
                 patch.object(evidence, "annotated", side_effect=[("marker", raw), ("tag", raw), ("audit", audit)]), \
                 patch.object(registry, "audit_version", return_value=(b"artifact", recorded)) as signed:
                r.audit_prior(prior, {})
                signed.assert_called_once_with({}, raw, prior, self.sha, "42", verify=True)
        check()
        with self.assertRaises(ValueError):
            check(recorded="b"*64)
        with self.assertRaises(ValueError):
            check(audit=complete.replace("marker", "alien"))

    def test_historical_reader(self):
        one, two = legacy.TRACES
        env = dict(GITHUB_REPOSITORY=r.REPO, GITHUB_REPOSITORY_ID=str(r.RID),
                   GITHUB_EVENT_NAME="workflow_run", GITHUB_RUN_ATTEMPT="1", GITHUB_REF="refs/heads/main",
                   GITHUB_WORKFLOW_REF=r.REPO + "/" + r.FLOW + "@refs/heads/main",
                   GITHUB_JOB="prepare", GH_TOKEN="synthetic-auth")
        host = "productionresultssa12.blob.core.windows.net"
        url = "https://" + host + "/sample?sig=synthetic-signature"
        def excerpt(job):
            return f"Traceback (most recent call last):\nsynthetic-body-{job}\n##[error]Process completed with exit code 1.".encode()
        pins = {k: r.digest(excerpt(k)) for k in (one, two)}
        calls = []

        def run(*, body=excerpt(one), location=url, first=302, last=200,
                length=None, extra=(), change=None, fail=None):
            calls.clear()
            class Connection:
                def __init__(self, origin, timeout):
                    self.origin = origin
                    self.timeout = timeout
                def request(self, method, path, headers=None):
                    calls.append((self.origin, self.timeout, method, path, headers))
                    if fail:
                        raise fail
                def getresponse(self):
                    data = body if len(calls) <= 2 else excerpt(two)
                    response = io.BytesIO(data)
                    response.headers = Message()
                    if self.origin == "api.github.com":
                        response.status = first
                        if location is not None:
                            response.headers["Location"] = location
                    else:
                        response.status = last
                        if length != "":
                            response.headers["Content-Length"] = str(len(data)) if length is None else length
                    for k, v in extra:
                        response.headers[k] = v
                    return response
                def close(self):
                    pass
            with patch.dict(r.ENV, {**env, **(change or {})}, clear=True), \
                    patch.object(legacy, "HTTPSConnection", Connection), patch.object(legacy, "TRACES", pins):
                return legacy.verified_traces()

        for body in [excerpt(one), b"\xef\xbb\xbf"+excerpt(one).replace(b"\n", b"\r\n"),
                     b"\x1b[36;1msetup\x1b[0m\n"+excerpt(one)+b"\ncleanup\n"]:
            self.assertEqual(run(body=body), pins)
            self.assertEqual(calls, [item for job in (one, two) for item in (
                ("api.github.com", 10, "GET", f"/repos/{r.REPO}/actions/jobs/{job}/logs",
                 {"Authorization": "Bearer synthetic-auth", "User-Agent": "zudo-vectors-release"}),
                (host, 10, "GET", "/sample?sig=synthetic-signature", None))])
        bad = [dict(first=i) for i in (200, 301, 307, 401, 403, 404, 410, 429, 500)]
        bad += [dict(last=i) for i in (206, 302, 403, 404, 503)]
        bad += [dict(location=x) for x in (None, "", url.replace("https", "http"),
                url.replace(host, host+".example"), url.replace(host, "x@"+host),
                url.replace(host, host+":443"), url+"#", url+"&sig=x", url.split("?")[0],
                url+"\\", url+"\n", url+"x"*8192, "https://api.github.com/log?sig=x")]
        bad += [dict(length=x) for x in ("", "0", "01", "2", "10000", str(legacy.MAX_LOG+1))]
        bad += [dict(extra=[(k, "1")]) for k in ("Content-Length", "Location", "Content-Range",
                                                  "Content-Encoding", "Transfer-Encoding")]
        bad += [dict(body=x) for x in (b"", b"\xff", excerpt(two), excerpt(one)*2,
                b"\n".join(reversed(excerpt(one).splitlines())), excerpt(one)[:-1],
                excerpt(one).replace(b"\n", b"\r\n", 1), b"\x00\n"+excerpt(one))]
        bad += [dict(body=excerpt(one).replace(b"\n", sep)) for sep in
                (b"\r", b"\v", b"\f", b"\x1c", b"\x1d", b"\x1e", b"\xc2\x85",
                 b"\xe2\x80\xa8", b"\xe2\x80\xa9", b"\n\x1b[0m", b"\n\x00")]
        for case in bad + [dict(fail=TimeoutError(url)), dict(fail=OSError("synthetic-auth"))]:
            out = io.StringIO()
            with redirect_stdout(out), redirect_stderr(out):
                try:
                    run(**case)
                except ValueError:
                    error = traceback.format_exc()
                else:
                    self.fail("accepted malformed evidence")
            self.assertEqual(out.getvalue(), "")
            self.assertNotRegex(error, "synthetic-|https://")
            self.assertLessEqual(len(calls), 2)
        for k in env:
            with self.assertRaises(ValueError):
                run(change={k: ""})
            self.assertFalse(calls)
        with patch.object(legacy, "HTTPSConnection") as connect:
            for ident in (one+1, str(one), float(one), True):
                with self.assertRaises(ValueError):
                    legacy._download(ident)
            connect.assert_not_called()

    def test_legacy_deadline_during_address_fallback(self):
        # Exercise real create_connection address iteration, with no real sockets.
        addresses = [(socket.AF_INET, socket.SOCK_STREAM, 0, "", (ip, 443))
                     for ip in ("192.0.2.1", "192.0.2.2")]
        alarm = legacy.signal.SIGALRM
        original = legacy.signal.getsignal(alarm)
        for position in (1, 2, 3, 4, None):
            with self.subTest(position=position), patch.object(socket, "getaddrinfo", return_value=addresses), \
                    patch.object(socket, "socket") as fake:
                attempts = []

                def connect(address):
                    attempts.append(address)
                    if len(attempts) == position:
                        legacy.signal.getsignal(alarm)(alarm, None)

                def download(job):
                    for _ in range(2):  # API and storage
                        socket.create_connection(("mock.invalid", 443), timeout=10).close()
                    return legacy.TRACES[job]

                fake.return_value.connect.side_effect = connect
                with patch.object(legacy, "_download", download):
                    if position is None:
                        self.assertEqual(legacy.verified_traces(), legacy.TRACES)
                    else:
                        with self.assertRaisesRegex(ValueError, "unverified legacy failure"):
                            legacy.verified_traces()
                self.assertEqual(attempts, [addresses[0][-1]] * (position or 4))
                self.assertEqual(legacy.signal.getsignal(alarm), original)
                self.assertEqual(legacy.signal.getitimer(legacy.signal.ITIMER_REAL), (0, 0))

    def test_legacy_monotonic_deadline(self):
        for elapsed in (44.999, 45, 46):
            with self.subTest(elapsed=elapsed), patch.object(legacy.time, "monotonic",
                    side_effect=[100, 100 + elapsed]), patch.object(legacy, "_download", legacy.TRACES.get):
                if elapsed < 45:
                    self.assertEqual(legacy.verified_traces(), legacy.TRACES)
                else:
                    with self.assertRaisesRegex(ValueError, "unverified legacy failure"):
                        legacy.verified_traces()

    def test_legacy_failure_only(self):
        # Synthetic evidence substitutes only the expected content digests.
        op = dict(id=legacy.RUN, run_attempt=1, head_sha=legacy.SOURCE, status="completed",
                  conclusion="failure")
        binding = dict(source=legacy.SOURCE, run=legacy.RUN, attempt=1, version="0.1.0")
        jobs = {k: dict.fromkeys(legacy.FIELDS) for k in evidence.PUBLISH_JOBS}
        for k, ident in (("witness", 164184569043), ("submit", 164184569085)):
            jobs[k].update(id=ident, name=k, status="completed", conclusion="failure", steps=[dict(number=2)])
        logs = {k: f"Traceback (most recent call last):\n{k}\n##[error]Process completed with exit code 1.".encode()
                for k in legacy.TRACES}
        def check():
            with patch.object(legacy, "_download", side_effect=lambda key: legacy.trace(logs[key])):
                legacy.failure(binding, op, jobs)
        with patch.object(legacy, "BINDING", r.digest(r.canonical(binding).encode())), \
             patch.object(legacy, "JOBS", r.digest(r.canonical(jobs).encode())), \
             patch.object(legacy, "TRACES", {k: r.digest(v) for k, v in logs.items()}):
            check()
            for key, value in logs.items():
                for broken in (b"", value+value, value.replace(b"1.", b"0.")):
                    with patch.dict(logs, {key: broken}), self.assertRaises(ValueError):
                        check()
            for obj, change in [(op, dict(run_attempt=2)), (op, dict(id=legacy.RUN+1)),
                                (op, dict(conclusion="cancelled")), (binding, dict(source=self.sha)),
                                (binding, dict(version="0.1.1")), (binding, dict(extra=True)),
                                (jobs["submit"], dict(id=1)), (jobs["witness"], dict(conclusion="success")),
                                (jobs["submit"], dict(steps=[dict(number=1)])),
                                (jobs["witness"], dict(run_attempt=2))]:
                with patch.dict(obj, change), self.assertRaises(ValueError):
                    check()

    def test_frozen_draft_and_reservation(self):
        row = dict(self.draft(), id=legacy.DRAFT, target_commitish=legacy.SOURCE)
        def check(actual, assets):
            with patch.object(r, "listed", return_value=row):
                legacy.draft(lambda path: assets if path.endswith("/assets") else actual, self.release)
        with patch.object(legacy, "REVISION", r.revision(row)):
            check(row, [])
            for change in [dict(id=1), dict(tag_name="v0.1.1"), dict(node_id="changed"),
                           dict(target_commitish="main"), dict(draft=False), dict(assets=[1]),
                           dict(published_at=stamp(55)), dict(body="changed")]:
                with self.assertRaises(ValueError):
                    check(dict(row, **change), [])
            with self.assertRaises(ValueError):
                check(row, [1])
        stage = "0.0.0-stage"
        package = dict(name=r.NAME, maintainers=[dict(name="takazudo")], time={},
                       versions={stage: dict(name=r.NAME, version=stage)})
        package["dist-tags"] = {"latest": stage}
        sha = r.digest(r.canonical(package).encode())
        next_release = hypothetical(self.release.notes.parent, version="0.1.1")
        self.assertEqual(legacy.STAGE, r.tag_policy()["stageSha256"])
        with patch.object(r, "predecessor", return_value=None), patch.object(spec, "manifests", return_value=[]), \
             patch.object(r, "tag_policy", return_value=dict(stageSha256=sha)), patch.object(legacy, "STAGE", sha):
            r.registration(package, next_release)
            with self.assertRaises(ValueError):
                r.registration(dict(package, extra=True), next_release)
            next_release.version = "0.1.2"
            with self.assertRaises(ValueError):
                r.registration(package, next_release)

    def test_recovery_is_a_separate_owner_merge(self):
        binding = dict(source=self.sha)
        op = dict(id=52, updated_at=stamp(22))
        decision = dict(outcome="CONSUMED_WITHOUT_UPLOAD", marker="m", version=self.release.version,
                        run=52, source=self.sha, manifest=self.release.digest,
                        receipt=r.digest(r.canonical(binding).encode()))
        raw = (r.canonical(decision) + "\n").encode()
        commit = dict(sha="outcome", parents=[dict(sha="base"), dict(sha="head")],
                      files=[dict(filename="contract/release-outcomes/0.1.0.json", status="added")])
        pr = dict(merged=True, merged_at=stamp(26), merge_commit_sha="outcome", number=13, changed_files=1,
                  merged_by=dict(login="Takazudo", id=128233), head=dict(sha="head"),
                  base=dict(ref="main", sha="base", repo=dict(id=r.RID, full_name=r.REPO)))
        def check(body=raw, conflicts=None, marker="m"):
            with patch.object(r, "introduction", return_value="outcome"), \
                 patch.object(Path, "read_bytes", return_value=body), \
                 patch.object(subprocess, "check_output", return_value=body), \
                 patch.object(r, "api", side_effect=[commit, [pr], pr]), \
                 patch.object(r, "exact_ref", return_value=conflicts or []):
                r.consumed_without_upload(self.release, binding, marker, op)
        check()
        with self.assertRaises(ValueError):
            check(raw.replace(b'52', b'99'))
        with self.assertRaises(ValueError):
            check(conflicts=["already finalized"])
        with patch.dict(pr, merged_at=stamp(19)), self.assertRaises(ValueError):
            check()
        with patch.dict(pr["merged_by"], id=2), self.assertRaises(ValueError):
            check()

        claim = dict(source=legacy.SOURCE, run=legacy.RUN, attempt=1, version="0.1.0")
        pending = dict(status="ONLY_IDENTIFIED_RESERVATION", package=spec.NAME, version="0.0.1",
                       sha1="8c8ec9341d83c4bfa27783a28aecb73baced44d7", stagedAt="2026-12-27T10:40Z",
                       ownerInspectedAt="2026-12-31T19:22:00Z", otherPending=0)
        receipt = r.digest(r.canonical(claim).encode())
        attested = dict(decision, run=legacy.RUN, source=legacy.SOURCE, marker=legacy.MARKER,
                        receipt=receipt, pendingSubmission=pending, draft=legacy.DRAFT, revision=legacy.REVISION)

        def body(**changes):
            return (r.canonical(dict(attested, **changes)) + "\n").encode()

        with patch.dict(op, id=legacy.RUN, run_attempt=1, head_sha=legacy.SOURCE, status="completed",
                        conclusion="failure", updated_at="2026-12-31T19:21:16Z"), \
                patch.dict(pr, merged_at="2026-12-31T19:23:00Z"), patch.dict(binding, claim), \
                patch.object(legacy, "BINDING", receipt), patch.object(spec, "git", return_value="1798750962"):
            check(body(), marker=legacy.MARKER)
            for bad in (raw, body(draft=8), body(revision="wrong"), body(extra=True),
                        body(pendingSubmission="NONE"), body(pendingSubmission=None),
                        body(pendingSubmission=dict(pending, extra=True)), body().strip(), body()+b"\n",
                        body().replace(b'"otherPending":0', b'"otherPending":-0'),
                        body().replace(b'"otherPending":0', b'"otherPending":1,"otherPending":0')):
                with self.assertRaises(ValueError):
                    check(bad, marker=legacy.MARKER)
            for key, invalid in {
                "status": ["NONE", "only_identified_reservation"],
                "version": ["0.0.0-stage", "0.1.0", "0.1.1"],
                "package": ["@takazudo/zudo-icons", spec.NAME + " "],
                "sha1": [pending["sha1"].upper(), "0"*40],
                "stagedAt": ["2026-12-27T10:41Z", "2026-12-27T10:40:00Z"],
                "otherPending": [False, True, 0.0, "0", 1, -1, None],
                "ownerInspectedAt": [None, 0, "", "2026-12-31", "2026-12-31T19:22:00+00:00",
                                     "2026-12-31T19:22:00.000Z", "2026-12-32T19:22:00Z",
                                     "2026-12-31T19:21:16Z", "2026-12-31T19:23:00Z",
                                     "2099-01-01T00:00:00Z"],
            }.items():
                for value in invalid:
                    with self.subTest(key=key, value=value), self.assertRaises(ValueError):
                        check(body(pendingSubmission=dict(pending, **{key: value})), marker=legacy.MARKER)
            for change in [dict(run_attempt=2), dict(id=legacy.RUN+1), dict(head_sha="other"),
                           dict(conclusion="success"), dict(updated_at=pending["ownerInspectedAt"])]:
                with patch.dict(op, change), self.assertRaises(ValueError):
                    check(body(), marker=legacy.MARKER)
            with self.assertRaises(ValueError):
                check(body())
            with patch.dict(binding, attempt=2), self.assertRaises(ValueError):
                check(body(), marker=legacy.MARKER)
            with patch.object(legacy.time, "time", return_value=1), self.assertRaises(ValueError):
                check(body(), marker=legacy.MARKER)

    def test_reservation_only_for_immediate_successor(self):
        with patch.object(spec, "manifests", return_value=[self.release]), patch.object(r, "audit_prior") as audit:
            package = {"versions": {}, "time": {}}
            successor = hypothetical(self.release.notes.parent, version="0.1.1")
            r.predecessor(package, successor)
            audit.assert_called_once_with(self.release, None)
            successor.version = "0.1.2"
            with self.assertRaisesRegex(ValueError, "wrong recovery successor"):
                r.predecessor(package, successor)


def stamp(sec):
    return f"2026-01-01T00:00:{sec:02d}Z"


class Evidence(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.head, self.tree, base = "a"*40, "b"*40, "c"*40
        self.release = hypothetical(tmp.name, inventory="f"*64, base=base)
        repo = dict(full_name=r.REPO, id=r.RID)
        self.pr = dict(number=23, head=dict(sha=self.head, ref="release", repo=repo),
                       base=dict(sha=base, ref="main", repo=repo), created_at=stamp(0),
                       merged_at=stamp(40), merged=True)
        self.runs, self.jobs = [], {}
        for idx, wid in enumerate([evidence.CONTRACT, evidence.SITE]):
            run = dict(id=idx+1, workflow_id=wid, head_sha=self.head, head_branch="release",
                       head_commit=dict(id=self.head, tree_id=self.tree), event="pull_request",
                       repository=repo, head_repository=repo, created_at=stamp(1), run_started_at=stamp(2),
                       updated_at=stamp(25), conclusion="success", status="completed", run_attempt=1,
                       path=[r.CI, ".github/workflows/site.yml"][idx], pull_requests=[self.pr])
            self.runs.append(run)
            self.jobs[idx+1] = [self.job(name, names, idx+1, i+5)
                                for i, (name, names) in enumerate(evidence.JOBS.items())
                                if (i == 0) == (idx == 0)]
        facts = evidence.context(self.pr, self.tree, self.release)
        report = dict(**facts, verdict="PASS", independent=True, inventory="f"*64,
                      sha256=self.release.sha256, tests="PASS", consumer="PASS",
                      rehearsal=r.digest(b"evidence"), disclosure="FAIL 8/18")
        self.comments = [self.comment(30, "vectors-release review " + r.canonical(report))]
        self.comments.append(self.comment(32, self.admission(True)))

    def job(self, name, names, run, ident):
        return dict(id=ident, name=name, run_id=run, head_sha=self.head, run_attempt=1,
                    status="completed", conclusion="success", started_at=stamp(3), completed_at=stamp(22),
                    steps=[dict(name=n, number=i+1, started_at=stamp(4+i), completed_at=stamp(5+i),
                                status="completed", conclusion="success") for i, n in enumerate(names)])

    def comment(self, ident, body):
        return dict(user=dict(id=128233, login="Takazudo"), body=body,
                    created_at=stamp(ident), updated_at=stamp(ident), id=ident,
                    html_url=f"https://github.com/{r.REPO}/pull/23#issuecomment-{ident}")

    def get(self, path):
        if path.startswith("actions/runs?"):
            return dict(total_count=len(self.runs), workflow_runs=self.runs)
        if path.startswith("actions/runs/"):
            rows = self.jobs[int(path.split("/")[2])]
            return dict(total_count=len(rows), jobs=rows)
        if "/reviews?" in path:
            return []
        if path.startswith("issues/comments/"):
            return next(row for row in self.comments if row["id"] == int(path.split("/")[-1]))
        if path.startswith("issues/23/comments?"):
            return self.comments
        raise AssertionError(path)

    def admission(self, preview=False):
        with patch.object(r, "proof", return_value=b"evidence"):
            return evidence.admission(self.get, self.pr, self.tree, self.release, preview)

    def test_reviewed_bytes(self):
        report = dict(commit=self.head, tree=self.tree, reports={"browser": "original"})
        reviewed = r.digest(json.dumps(report, sort_keys=True).encode())
        main = dict(report, commit="e"*40)
        review = dict(head=self.head, rehearsal=reviewed)
        def check():
            with patch.object(r, "inspect", return_value=(json.dumps(main).encode(), r.canonical(
                     dict(source=main["commit"], tree=self.tree)))), patch.object(r, "api"), \
                 patch.object(r, "verify_merge_owner", return_value=review):
                r.bound_inspection(self.release)
        check()
        main["reports"]["browser"] = "changed"
        with self.assertRaises(ValueError):
            check()

    def test_actual_jobs_required(self):
        self.assertEqual(len(self.admission()["checks"]), 4)
        for run in self.runs:
            for change in [dict(run_attempt=2), dict(head_sha="old"), dict(conclusion="failure"),
                           dict(event="push"), dict(updated_at=stamp(35)), dict(workflow_id=666)]:
                with patch.dict(run, change), self.assertRaises(ValueError):
                    self.admission()
        for rows in self.jobs.values():
            for job in rows:
                for change in [dict(id=80), dict(run_attempt=2), dict(steps=[]), dict(conclusion="skipped"),
                               dict(head_sha="other"), dict(name="substitute")]:
                    with patch.dict(job, change), self.assertRaises(ValueError):
                        self.admission()
        self.runs.append(self.runs[0])
        with self.assertRaises(ValueError):
            self.admission()

    def test_review_records(self):
        report, admit = self.comments
        for rows in [[], [admit], [report], [report, report, admit], [report, admit, admit],
                     [report, admit, self.comment(38, "vectors-release withdraw")]]:
            with patch.object(self, "comments", rows), self.assertRaises(ValueError):
                self.admission()
        for row in [report, admit]:
            for change in [dict(body="vectors-release review PASS NO REVIEW"), dict(updated_at=stamp(33)),
                           dict(user=dict(id=2, login="other")), dict(html_url="other"),
                           dict(body=row["body"].replace(self.head, "d"*40)),
                           dict(body=row["body"].replace("0.2.0", "0.3.0")),
                           dict(body=row["body"].replace(self.tree, "d"*40))]:
                with patch.dict(row, change), self.assertRaises(ValueError):
                    self.admission()
        with patch.dict(self.pr, merged_at=stamp(31)), self.assertRaises(ValueError):
            self.admission()

    def test_unrelated_marker(self):
        name = self.release.mark
        ref = dict(ref="refs/tags/"+name, object=dict(type="tag", sha="f"*40))
        tag = dict(tag=name, sha="f"*40, object=dict(type="commit", sha=self.head),
                   message=r.canonical(dict(binding="b", tagPolicySha256="p")))
        def read():
            return evidence.annotated(lambda path: ref if "ref/" in path else tag, name, self.head, "p")
        self.assertEqual(read(), ("f"*40, "b"))
        for obj, change in [(ref["object"], dict(type="commit")), (tag["object"], dict(sha="x"*40)),
                            (tag, dict(message="{}")), (tag, dict(tag="v99"))]:
            with patch.dict(obj, change), self.assertRaises((ValueError, KeyError)):
                read()

    def test_completed_or_explicitly_skipped(self):
        ci = dict(self.runs[0], head_branch="main", event="push")
        op = dict(ci, id=3, created_at=stamp(26), event="workflow_run",
                  path=r.FLOW, workflow_id=evidence.PUBLISHER)
        op.update(run_started_at=stamp(27), updated_at=stamp(55))
        self.jobs[3] = [self.job(k, v, 3, i+10) for i, (k, v) in enumerate(evidence.PUBLISH_JOBS.items())]
        for job in self.jobs[3]:
            job.update(started_at=stamp(30), completed_at=stamp(48))
            for i, step in enumerate(job["steps"]):
                step.update(started_at=stamp(31+i), completed_at=stamp(32+i))
        def read(path):
            return {"actions/runs/1": ci, "actions/runs/3": op}.get(path) or self.get(path)
        bound = dict(ci=1, ciJob=5, run=3, tree=self.tree, source=self.head)
        def check(uploaded):
            return evidence.historical_runs(read, self.release, bound, uploaded)
        self.assertEqual(check(True), op)
        for obj, change in [(op, dict(run_attempt=2)), (op, dict(head_sha="alien")),
                            (ci, dict(workflow_id=55)), (self.jobs[3][3], dict(conclusion="skipped"))]:
            with patch.dict(obj, change), self.assertRaises(ValueError):
                check(True)
        op["conclusion"] = "failure"
        with self.assertRaises(ValueError):
            check(True)
        with self.assertRaises(ValueError):
            check(False)
        for job in self.jobs[3]:
            if job["name"] in ("verify", "finalize"):
                job["conclusion"] = "skipped"
            if job["name"] == "submit":
                job["conclusion"] = "failure"
                upload = job["steps"][-1]
        with self.assertRaises(ValueError):
            check(False)
        upload["conclusion"] = "skipped"
        with self.assertRaises(ValueError):
            check(False)
        upload["started_at"] = upload["completed_at"]
        self.assertEqual(check(False), op)
        with patch.dict(upload, name="Await fresh draft witness and publish once"), self.assertRaises(ValueError):
            check(False)

    def test_wait_for_readiness(self):
        submit = self.job("submit", [evidence.READINESS], 3, 90)
        submit.update(status="in_progress", conclusion=None, completed_at=None)
        step = submit["steps"][0]
        step.update(status="in_progress", conclusion=None, completed_at=None)
        for status in ("pending", "queued"):
            queued = dict(step, status=status, started_at=None)
            pending = dict(submit, steps=[queued])
            waiting = dict(pending, status=status, started_at=None)
            with patch.object(evidence, "current_jobs", side_effect=[
                    {"submit": waiting}, {"submit": pending}, {"submit": submit}]), \
                 patch.object(evidence.time, "sleep") as pause:
                self.assertEqual(evidence.rendezvous(self.get, 3, self.head, True), r.timestamp(stamp(4)))
                self.assertEqual(pause.call_count, 2)
            for obj in (waiting, queued):
                for change in (dict(started_at=stamp(3)), dict(completed_at=stamp(4)),
                               dict(conclusion="failure"), dict(status="unknown")):
                    with patch.dict(obj, change), self.assertRaises(ValueError):
                        evidence.active_readiness(waiting if obj is waiting else pending)
            with self.assertRaises(ValueError):
                evidence.active_readiness(dict(pending, steps=[queued, queued]))
            with patch.object(evidence.time, "monotonic", side_effect=[1, 2, 902]), \
                 patch.object(evidence.time, "sleep"), patch.object(evidence, "current_jobs",
                 return_value={"submit": pending}), self.assertRaises(TimeoutError):
                evidence.rendezvous(self.get, 3, self.head, True)

    def test_final_read_cannot_wait_or_reuse_a_witness(self):
        submit = self.job("submit", evidence.PUBLISH_JOBS["submit"], 3, 90)
        submit.update(status="in_progress", conclusion=None, completed_at=None)
        build, wait, upload = submit["steps"]
        wait.update(completed_at=stamp(22))
        upload.update(started_at=stamp(23), completed_at=None, status="in_progress", conclusion=None)
        witness = self.job("witness", evidence.PUBLISH_JOBS["witness"], 3, 91)
        self.jobs[3] = [submit, witness]
        def final(age=25):
            with patch.object(evidence.time, "time", return_value=r.timestamp(stamp(0))+age), \
                 patch.object(evidence.time, "sleep", side_effect=AssertionError):
                return evidence.upload_witness(self.get, 3, self.head)
        self.assertEqual(final(95), r.timestamp(stamp(5)))
        with self.assertRaises(ValueError):
            final(96)
        for obj, change in [(build, dict(conclusion="failure")), (wait, dict(conclusion="skipped")),
                            (wait, dict(completed_at=stamp(20))), (wait, dict(started_at=stamp(6))),
                            (upload, dict(status="pending")), (upload, dict(started_at=stamp(20))),
                            (witness, dict(run_id=2)), (witness, dict(conclusion="failure")),
                            (submit, dict(run_attempt=2)), (submit, dict(steps=[build, wait, wait, upload]))]:
            with patch.dict(obj, change), self.assertRaises(ValueError):
                final()

    def test_fresh_witness(self):
        submit = self.job("submit", [evidence.READINESS], 3, 90)
        submit.update(status="in_progress", conclusion=None, completed_at=None)
        submit["steps"][0].update(status="in_progress", conclusion=None, completed_at=None)
        witness = self.job("witness", evidence.PUBLISH_JOBS["witness"], 3, 91)
        self.jobs[3] = [submit, witness]
        def check(sec):
            with patch.object(evidence.time, "time", return_value=r.timestamp(stamp(0))+sec):
                return evidence.rendezvous(self.get, 3, self.head, False)
        self.assertEqual(check(23), r.timestamp(stamp(5)))
        with patch.dict(witness, id=submit["id"]), self.assertRaises(ValueError):
            check(23)
        with self.assertRaises(ValueError):
            check(120)
        for obj, change in [(witness, dict(run_attempt=2)), (witness, dict(head_sha="wrong")),
                            (witness, dict(conclusion="failure")), (witness["steps"][1], dict(conclusion="skipped")),
                            (submit["steps"][0], dict(started_at=stamp(10)))]:
            with patch.dict(obj, change), self.assertRaises(ValueError):
                check(23)


class SplitVerification(unittest.TestCase):
    def test_exact_pair_only(self):
        import release_012 as c
        prior = spec.manifests()[2]
        binding = dict(source=c.SOURCE, attempt=1, run=c.RUN)
        repo = dict(id=r.RID, full_name=r.REPO)
        start = '2027-01-01T15:00:00Z'
        audit = dict(id=c.AUDIT, run_number=1, workflow_id=476813204, head_sha=c.HEAD,
                     head_commit=dict(id=c.HEAD, tree_id=c.TREE), head_branch='topic',
                     repository=repo, head_repository=repo, actor=dict(login='Takazudo', id=128233),
                     run_attempt=1, status='completed', conclusion='success', event='pull_request',
                     path='audit', created_at=start, run_started_at=start, updated_at=c.FINISHED)
        op = dict(audit, id=c.RUN, head_sha=c.SOURCE, conclusion='failure',
                  updated_at='2027-01-01T14:59:00Z')

        def job(run, name, ident, names, result='success'):
            steps = [dict(name=n, number=i, status='completed', conclusion='success',
                          started_at=start, completed_at=start) for i, n in enumerate(names, 1)]
            return dict(name=name, id=ident, run_id=run['id'], head_sha=run['head_sha'], run_attempt=1,
                        status='completed', conclusion=result, started_at=start, completed_at=start, steps=steps)

        op['run_started_at'] = op['updated_at']
        rows = {n: job(op, n, i, evidence.PUBLISH_JOBS[n]) for i, n in enumerate(('witness', 'submit'), 1)}
        for row in rows.values():
            for item in [row] + row['steps']:
                item.update(started_at=op['updated_at'], completed_at=op['updated_at'])
        rows['verify'] = job(op, 'verify', 164515638023, [], 'failure')
        rows['finalize'] = job(op, 'finalize', 164517955928, [], 'skipped')
        check = job(audit, 'audit', 164606019412, ['Verify public bytes, provenance and installed consumer'])
        responses = {f'actions/runs/{c.AUDIT}': audit,
                     f'actions/runs/{c.AUDIT}/attempts/1/jobs?per_page=100': dict(total_count=1, jobs=[check])}

        def prove(uploaded=True):
            c.evidence(responses.__getitem__, prior, binding, uploaded, op, rows)

        with patch.multiple(c, BINDING=r.digest(r.canonical(binding).encode()),
                            PUBLISH_HISTORY=c.fingerprint(op, rows),
                            AUDIT_HISTORY=c.fingerprint(audit, {'audit': check})):
            prove()
            with self.assertRaises(ValueError):
                prove(False)
            with patch.object(prior, 'version', '0.1.3'), self.assertRaises(ValueError):
                prove()
            for target, delta in [
                (binding, dict(run=1)), (op, dict(conclusion='success')), (op, dict(run_attempt=2)),
                (rows['verify'], dict(conclusion='success')), (rows['finalize'], dict(steps=[{}])),
                (rows['submit'], dict(id=23)), (audit, dict(id=1)), (audit, dict(run_attempt=2)),
                (audit, dict(path='other')), (audit['head_commit'], dict(tree_id='a'*40)),
                (check, dict(id=2)), (check, dict(conclusion='failure')), (check, dict(steps=[])),
                (check['steps'][0], dict(number=4)),
            ]:
                with patch.dict(target, delta), self.assertRaises(ValueError):
                    prove()

    def test_publication_identity_and_boundary(self):
        import release_012 as c
        row = dict(id=506367439, node_id='fixture', draft=False, prerelease=False,
                   author=dict(login='github-actions[bot]', id=41898282),
                   created_at='2027-01-01T10:39:45Z', updated_at='2027-01-01T16:00:00Z',
                   published_at='2027-01-01T16:00:00Z')
        with patch.object(c, 'DRAFT', r.revision(dict(row, updated_at='2027-01-01T10:39:47Z'))):
            args = [c.MARKER, c.TAG, row, c.VERIFIED]
            c.publication(*args)
            for delta in (dict(id=1), dict(node_id='other'), dict(draft=True), dict(published_at=c.FINISHED)):
                with patch.dict(row, delta), self.assertRaises(ValueError):
                    c.publication(*args)
            for i in (0, 1, 3):
                changed = args.copy()
                changed[i] = '0'*len(args[i])
                with self.assertRaises(ValueError):
                    c.publication(*changed)


if __name__ == "__main__":
    unittest.main()
