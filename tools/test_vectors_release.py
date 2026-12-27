"""Offline checks of the version-aware release protocol. No network, tags or publication."""

import base64
import hashlib
import io
import json
import os
import subprocess
from pathlib import Path
import tempfile
import unittest
import zipfile
from urllib.error import HTTPError
from unittest.mock import patch

import vectors_registry as registry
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
            name="vector-contract", run_id=1, run_attempt=1, head_sha=sha, status="completed", conclusion="success",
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
        approval = dict(user=owner, body=f"vectors-release review PASS {self.head} {release.digest} independent receipt",
                        created_at=stamp, updated_at=stamp)
        def check(comments):
            with patch.object(r, "api", side_effect=[[pr], pr, dict(tree=dict(sha="t")), [], comments]), \
                 patch.object(r, "source", return_value=dict(tree="t")):
                r.verify_merge_owner(commit, self.sha, release)
        check([approval])
        for invalid in [[], [dict(approval, body=approval["body"].replace(self.head, "old"))], [dict(approval, body="approve")],
                        [dict(approval, user=dict(id=2))], [dict(approval, updated_at="edited")]]:
            with self.assertRaises(ValueError):
                check(invalid)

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
        self.assertEqual(text.count("contents: write"), 2)
        self.assertNotIn("contents: write", text.split("  submit:")[1].split("  verify:")[0])
        self.assertNotIn("secrets.", text)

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
                        ACTIONS_ID_TOKEN_REQUEST_TOKEN="fixture", ACTIONS_ID_TOKEN_REQUEST_URL="fixture"), \
             patch.object(r, "verify_tag"), patch.object(r, "ready"), \
             patch.object(Path, "read_bytes", return_value=raw), \
             patch.object(subprocess, "check_output", return_value=b"11.9.0"), \
             patch.object(subprocess, "run", side_effect=TimeoutError) as send:
            with patch.dict(r.ENV, REVISION="changed"), self.assertRaises(ValueError):
                r.submit(self.binding, self.release)
            send.assert_not_called()
            with self.assertRaises(TimeoutError):
                r.submit(self.binding, self.release)
            send.assert_called_once()
            args, kwargs = send.call_args
            self.assertIn("--provenance", args[0])
            self.assertEqual(kwargs["env"]["NPM_CONFIG_FETCH_RETRIES"], "0")
            self.assertNotIn("GH_TOKEN", kwargs["env"])

    def test_consumed_or_published(self):
        first = self.release
        with tempfile.TemporaryDirectory() as tmp:
            second = hypothetical(tmp, version="0.1.1", previous=first.version)
            package = {"name": spec.NAME, "maintainers": [dict(name="takazudo")],
                       "versions": {first.version: dict(name=spec.NAME, version=first.version,
                                                       dist=dict(integrity=first.integrity))},
                       "time": {}, "dist-tags": {"latest": first.version}}
            with patch.object(spec, "manifests", return_value=[first, second]):
                self.assertTrue(r.published(package, first))
                with self.assertRaisesRegex(ValueError, "catalog already published"):
                    r.registration(package, second)
                second.candidate = "f"*64
                r.registration(package, second)
                package["versions"].clear()
                with self.assertRaisesRegex(ValueError, "unclaimed predecessor"):
                    r.predecessor(package, second, lambda _: False)
                self.assertIsNone(r.predecessor(package, second, lambda _: True))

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

    def test_normal_review_bound_to_head(self):
        pr = dict(number=4, user=dict(id=1), created_at="2026-01-01T00:00:00Z",
                  merged_at="2026-01-01T00:02:00Z")
        review = dict(user=dict(id=2), author_association="COLLABORATOR", state="APPROVED",
                      commit_id=self.head, submitted_at="2026-01-01T00:01:00Z")
        with patch.object(r, "api", return_value=[review]):
            r.reviewed(pr, self.head, self.release)
        for change in [dict(commit_id="stale"), dict(state="CHANGES_REQUESTED"),
                       dict(state="DISMISSED"), dict(user=dict(id=1)), dict(author_association="NONE")]:
            with patch.object(r, "api", side_effect=[[dict(review, **change)], []]), self.assertRaises(ValueError):
                r.reviewed(pr, self.head, self.release)


if __name__ == "__main__":
    unittest.main()
