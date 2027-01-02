"""Offline design tests only. No live evidence, production imports of this file or authority."""
from copy import deepcopy
import io
import zipfile
import unittest

import subprocess
from pathlib import Path
from unittest.mock import patch
import vectors_release as publisher
import release_evidence as evidence
import vectors_registry as registry
from types import SimpleNamespace

from release import digest
import release_010 as legacy
from vectors_release import canonical, timestamp
import preclaim_review as check

QUEUE = check.QUEUE
TRACE = b"synthetic preclaim failure"
# The failed operation ran the workflow at its original source, which is pinned by digest.
WORKFLOW = subprocess.check_output(["git", "show", check.IDENTITY["source"] + ":" + publisher.FLOW])
NOW = timestamp("2027-01-01T07:00:00Z")


def stamp(sec):
    return f"2027-01-01T06:59:{sec:02d}Z"


def fixture():
    rows = []
    for i, name in enumerate((*check.REQUIRED, *check.SKIPPED)):
        steps = []
        for n, label in enumerate(check.REQUIRED.get(name, []), 1):
            steps.append(dict(number=n, name=label, status="completed",
                              conclusion="failure" if name == "prepare" and n == 3 else "success",
                              started_at=stamp(i*10+n), completed_at=stamp(i*10+n+1)))
        rows.append(dict(id=check.IDENTITY["prepare"] if name == "prepare" else 100+i,
                         name=name, steps=steps, status="completed",
                         runner_id=i+1 if steps else None, runner_group_id=0 if steps else None,
                         conclusion={"gate": "success", "prepare": "failure"}.get(name, "skipped"),
                         run_id=check.IDENTITY["run"], run_attempt=1, head_sha=check.IDENTITY["source"],
                         started_at=stamp(i*10) if steps else None,
                         completed_at=stamp(i*10+8) if steps else None))
    return rows


def pin(rows):
    return digest(canonical({j["name"]: j for j in rows}).encode())


RECEIPT = dict(job=81, artifact=91, archive="a"*64, proof="b"*64, reviewed="c"*64)
PIN = dict(check.IDENTITY, jobs=pin(fixture()), trace=digest(TRACE), contractEvidence=RECEIPT)


def model(raw, observed):
    return check.review(raw, canonical(observed).encode(), trace=TRACE, workflow=WORKFLOW)


class PreclaimProposal(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.multiple(check, TRACE_SHA=None, CONTRACT_RECEIPT=None))
        self.raw = (canonical(PIN) + "\n").encode()
        self.read = deepcopy(dict(identity=PIN, jobs=fixture(), permissions=check.PERMISSIONS,
                             workflow=check.WORKFLOW, claimStarts=[], submitStarts=[], executedSteps=[], uploadStarts=[],
                             otherPending=0, observedAt=stamp(58), observer="authorized-coordinator",
                             legacy=check.FROZEN, phase="pre-successor-merge", stage=legacy.STAGE,
                             versionHttp=404, attestationHttp=404, registryHistory=[], tags=[], drafts=[],
                             releases=[], otherRuns=[], pending=[QUEUE], ownerMerge=True,
                             independentReview=True, complete=True, authorizedObserver=True))
        self.enterContext(patch.object(check.time, "time", return_value=NOW))

    def test_unmeasured_pins_stay_closed(self):
        with self.assertRaisesRegex(ValueError, "missing independent pins"):
            model(self.raw, self.read)

    def pins(self):
        self.enterContext(patch.multiple(check, JOBS_SHA=PIN["jobs"], TRACE_SHA=PIN["trace"], CONTRACT_RECEIPT=RECEIPT))

    def test_missing_and_contradictory_observations(self):
        self.pins()
        for change in (dict(unknown=True), dict(claimStarts=[1]), dict(submitStarts=[1]), dict(executedSteps=["submit"]),
                       dict(otherPending=False), dict(otherPending=0.0), dict(otherPending=1),
                       dict(observer="other"), dict(observedAt="2027-01-01T07:00:01Z"),
                       dict(observedAt=stamp(18)), dict(observedAt="not a date"),
                       dict(permissions=dict(check.PERMISSIONS, prepare={"contents":"write"})),
                       dict(workflow="other")):
            with self.assertRaises(ValueError):
                model(self.raw, dict(self.read, **change))
        with patch.object(check.time, "time", return_value=NOW+88), self.assertRaises(ValueError):
            model(self.raw, self.read)
        for trace, workflow in ((TRACE+b"x", WORKFLOW), (TRACE, WORKFLOW+b"x")):
            with self.assertRaises(ValueError):
                check.review(self.raw, canonical(self.read).encode(), trace=trace, workflow=workflow)
        with self.assertRaises(ValueError):
            check.review(self.raw, b'{"jobs":[],"jobs":[]}', trace=TRACE, workflow=WORKFLOW)

    def test_claim_and_submit_are_independent(self):
        self.pins()
        for key, error in (("claimStarts", "possible claim"), ("submitStarts", "possible submission"),
                           ("uploadStarts", "possible submission")):
            with self.assertRaisesRegex(ValueError, error):
                model(self.raw, dict(self.read, **{key: [stamp(22)]}))
        for i in range(2, 7):
            for change in (dict(runner_id=1), dict(runner_group_id=0), dict(conclusion="success")):
                rows = fixture()
                rows[i].update(change)
                with patch.object(check, "JOBS_SHA", pin(rows)), self.assertRaisesRegex(
                        ValueError, "possible execution: " + rows[i]["name"]):
                    check.check_jobs(rows, timestamp(stamp(58)))
        end = "2027-01-01T06:36:28Z"
        with patch.object(check.time, "time", return_value=check.ENDED), self.assertRaisesRegex(
                ValueError, "stale or future inspection"):
            model(self.raw, dict(self.read, observedAt=end))

    def test_seven_jobs_even_with_recomputed_digest(self):
        for i, change in [(i, dict(steps=[{}])) for i in range(2, 7)] + [
                (0, dict(unknown=1)), (1, dict(run_attempt=True)), (1, dict(id=5)),
                (1, dict(completed_at=stamp(59))), (1, dict(steps=[])), (0, dict(id=102)),
                (2, dict(conclusion="success")), (4, dict(name="claim")), (3, dict(status="queued"))]:
            rows = fixture()
            rows[i].update(change)
            with patch.object(check, "JOBS_SHA", pin(rows)), self.assertRaises(ValueError):
                check.check_jobs(rows, timestamp(stamp(58)))
        for change in (dict(number=1), dict(unknown=0), dict(conclusion="success"),
                       dict(started_at=stamp(1)), dict(status="running")):
            rows = fixture()
            rows[1]["steps"][-1].update(change)
            with patch.object(check, "JOBS_SHA", pin(rows)), self.assertRaises(ValueError):
                check.check_jobs(rows, timestamp(stamp(58)))
        for rows in (fixture()[:-1], fixture()+fixture()[:1]):
            with self.assertRaises(ValueError):
                check.check_jobs(rows, timestamp(stamp(58)))

    def test_never_authorizes_publication(self):
        self.pins()
        with self.assertRaisesRegex(ValueError, "missing contract archive"):
            model(self.raw, self.read)

    def test_closed_before_record_or_network(self):
        from rehearse_release import prepare, PRIVATE
        prior = SimpleNamespace(version="0.1.1", candidate=PRIVATE)
        with patch.object(publisher, "api") as api:
            with self.assertRaisesRegex(ValueError, "missing independent pins"):
                check.audit(prior, "0.1.2")
            api.assert_not_called()
        with patch("rehearse_release.source"), patch.object(publisher.spec, "manifests", return_value=[prior]), \
                patch.object(publisher.spec, "git", return_value="base"), patch("rehearse_release.rehearse") as build:
            with self.assertRaisesRegex(ValueError, "missing independent pins"):
                prepare("0.1.2", "0.1.1")
            build.assert_not_called()

    def test_original_chain_and_no_reuse(self):
        old = SimpleNamespace(version="0.1.0", previous=None)
        prior = SimpleNamespace(version="0.1.1", previous=old.version, digest=PIN["manifest"])
        next_release = SimpleNamespace(version="0.1.2", previous=prior.version)
        package = {"versions": {}, "time": {}, "dist-tags": {}}
        with patch.object(publisher.spec, "manifests", return_value=[old, prior]), \
                patch.object(check, "audit") as pre, patch.object(publisher, "audit_prior") as legacy_check:
            self.assertIsNone(publisher.predecessor(package, next_release))
            pre.assert_called_once_with(prior, "0.1.2")
            legacy_check.assert_called_once_with(old, None)
            for key in package:
                value = {"latest": "0.1.1"} if key == "dist-tags" else {"0.1.1": {}}
                with self.assertRaises(ValueError):
                    publisher.predecessor(dict(package, **{key: value}), next_release)
            self.assertEqual(pre.call_count, 1)
        self.pins()
        for wrong in ("0.1.0", "0.1.1", "0.1.3"):
            with self.assertRaisesRegex(ValueError, "wrong preclaim chain"):
                check.local_decision(prior, wrong, "HEAD")

    def test_separate_single_file_decision(self):
        self.pins()
        prior = SimpleNamespace(version="0.1.1", previous="0.1.0", digest=PIN["manifest"])
        replies = ["merge", "base topic", "base", "tree", "tree", "A\t"+check.OUTCOME,
                   "100644 blob 0000", str(int(check.ENDED)+1), ""]
        def run(seq):
            with patch.object(Path, "is_file", return_value=True), patch.object(Path, "is_symlink", return_value=False), \
                    patch.object(Path, "read_bytes", return_value=self.raw), \
                    patch.object(publisher.spec, "git", side_effect=seq), \
                    patch.object(check.subprocess, "check_output", return_value=self.raw):
                return check.local_decision(prior, "0.1.2", "HEAD")
        self.assertEqual(run(replies), ("merge", self.raw))
        for i, bad in [(0, "one\ntwo"), (1, "base"), (2, "other"), (4, "drift"),
                       (5, "M\t"+check.OUTCOME), (6, "120000 blob 0000"), (7, str(int(check.ENDED)))]:
            with self.assertRaises(ValueError):
                run(replies[:i]+[bad]+replies[i+1:])

    def test_absence_requires_two_definitive_404s(self):
        prior = SimpleNamespace(tag="v0.1.1", mark="zudo-vectors-attempt/0.1.1/publish")
        missing = registry.RegistryPending("synthetic 404")
        with patch.dict(publisher.ENV, GITHUB_JOB="claim"), patch.object(publisher, "listed", return_value=None) as listed, \
                patch.object(publisher, "exact_ref", return_value=[]) as refs, \
                patch.object(registry, "public_resource", side_effect=missing) as read:
            check.absence(prior)
            self.assertEqual([a.args[0] for a in refs.call_args_list],
                             [prior.tag, prior.mark, "zudo-vectors-attempt/0.1.1/verified"])
            self.assertEqual([a.args[0] for a in read.call_args_list],
                             [registry.DOCUMENT+"/0.1.1", registry.attest("0.1.1")])
            for response in ([b"present"], [missing, b"present"], [TimeoutError()], [missing, OSError()]):
                read.side_effect = response
                with self.assertRaises((ValueError, OSError)):
                    check.absence(prior)
            listed.return_value = {"draft": True}
            with self.assertRaisesRegex(ValueError, "conflicting 0.1.1 release"):
                check.absence(prior)
            for i in range(3):
                refs.side_effect = [[]]*i + [["occupied"]]
                with self.assertRaisesRegex(ValueError, "conflicting 0.1.1 ref"):
                    check.absence(prior)

    def test_visibility_wait_is_read_only_for_both_frozen_paths(self):
        stage = "0.0.0-stage"
        package = dict(name=publisher.NAME, maintainers=[dict(name="takazudo")], time={},
                       versions={stage: dict(name=publisher.NAME, version=stage)})
        package["dist-tags"] = {"latest": stage}
        sha = digest(canonical(package).encode())
        with patch.dict(publisher.ENV, GITHUB_JOB="verify", GITHUB_SHA="sha", GITHUB_RUN_ID="run"), \
                patch.object(legacy, "STAGE", sha), patch.object(publisher, "tag_policy", return_value=dict(stageSha256=sha)), \
                patch.object(registry, "audit_version", return_value="verified"), \
                patch.object(check, "audit", side_effect=ValueError("unexpected reader")) as audit, \
                patch.object(publisher, "audit_prior", side_effect=ValueError("unexpected job")) as old:
            chain = [SimpleNamespace(version="0.1.0", previous=None), SimpleNamespace(version="0.1.1", previous="0.1.0")]
            for i, version in enumerate(("0.1.1", "0.1.2")):
                release = SimpleNamespace(version=version, previous=chain[i].version)
                visible = deepcopy(package)
                visible["versions"][version] = {}
                visible["dist-tags"]["latest"] = version
                with self.subTest(version=version), patch.object(publisher.spec, "manifests", return_value=chain), \
                        patch.object(registry, "fetch", side_effect=[canonical(p).encode() for p in (package, visible)]), \
                        patch.object(registry.time, "sleep") as sleep:
                    self.assertEqual(registry.wait_for_registry("binding", release, sleep=sleep), "verified")
                    sleep.assert_called_once_with(5)
                for change in (dict(extra=True), dict(time={version: "used"}), {"dist-tags": {"latest": version}}):
                    with patch.object(registry, "fetch", return_value=canonical(dict(package, **change)).encode()), \
                            patch.object(registry.time, "sleep", side_effect=AssertionError("unexpected retry")) as sleep, self.assertRaises(ValueError) as raised:
                        registry.wait_for_registry("binding", release, sleep=sleep)
                    self.assertNotIsInstance(raised.exception, registry.RegistryPending)
                    sleep.assert_not_called()
            audit.assert_not_called()
            old.assert_not_called()

    def test_ordinary_visibility_wait_after_frozen_ancestors(self):
        old = SimpleNamespace(version="0.1.0", previous=None)
        frozen = SimpleNamespace(version="0.1.1", previous=old.version)
        prior = SimpleNamespace(version="0.1.2", previous=frozen.version, candidate="old", integrity="prior")
        release = SimpleNamespace(version="0.1.3", previous=prior.version, candidate="new")
        row = dict(name=publisher.NAME, version=prior.version, dist=dict(integrity=prior.integrity))
        package = dict(name=publisher.NAME, maintainers=[dict(name="takazudo")],
                       versions={prior.version: row}, time={prior.version: "published"})
        package["dist-tags"] = {"latest": prior.version}
        visible = deepcopy(package)
        visible["versions"][release.version] = {}
        visible["dist-tags"]["latest"] = release.version
        with patch.dict(publisher.ENV, GITHUB_JOB="verify", GITHUB_SHA="sha", GITHUB_RUN_ID="run"), \
                patch.object(publisher.spec, "manifests", return_value=[old, frozen, prior, release]), \
                patch.object(registry, "audit_version", return_value="verified"), \
                patch.object(check, "audit", side_effect=ValueError("unexpected reader")) as audit, \
                patch.object(publisher, "audit_prior") as history:
            with patch.object(registry, "fetch", side_effect=[canonical(p).encode() for p in (package, visible)]), \
                    patch.object(registry.time, "sleep") as sleep:
                self.assertEqual(registry.wait_for_registry("binding", release, sleep=sleep), "verified")
                sleep.assert_called_once_with(5)
            audit.assert_not_called()
            history.assert_not_called()
            bad = dict(row, dist=dict(integrity="changed"))
            for change in (dict(versions={prior.version: bad}), dict(versions={}, time={}),
                           dict(time={release.version: "used"}), dict(time={frozen.version: "used"}),
                           dict(time={old.version: "used"}), {"dist-tags": {"latest": "0.1.1"}},
                           {"dist-tags": {}}, {"dist-tags": {"latest": release.version}}):
                with patch.object(registry, "fetch", return_value=canonical(dict(package, **change)).encode()), \
                        self.assertRaises((ValueError, KeyError)):
                    registry.wait_for_registry("binding", release, sleep=self.fail)
            with patch.object(release, "candidate", prior.candidate), self.assertRaisesRegex(ValueError, "catalog"):
                publisher.waiting_document(package, release)
            later = SimpleNamespace(version="0.1.4", previous=release.version, candidate="later")
            with patch.object(publisher.Path, "is_file", autospec=True, side_effect=lambda p: p.name == "0.1.3.json"):
                publisher.waiting_document(package, later)
            with patch.object(publisher.Path, "is_file", return_value=False), \
                    self.assertRaisesRegex(ValueError, "unexpected predecessor history"):
                publisher.waiting_document(package, later)
            with self.assertRaisesRegex(ValueError, "unexpected reader"):
                publisher.registration(package, release)
            audit.assert_called_once_with(frozen, prior.version)
            history.assert_called_once_with(prior, row)

    def test_frozen_history_rejected_with_visible_successor(self):
        release = SimpleNamespace(version="0.1.2", previous="0.1.1")
        for job in ("verify", "finalize"):
            for field in ("versions", "time"):
                for version in ("0.1.1", "0.1.0"):
                    package = dict(name=publisher.NAME, versions={release.version: {}}, time={})
                    package["dist-tags"] = {"latest": release.version}
                    package[field][version] = {}
                    with self.subTest(job=job, field=field, version=version), \
                            patch.dict(publisher.ENV, GITHUB_JOB=job, GITHUB_SHA="sha", GITHUB_RUN_ID="run"), \
                            patch.object(registry, "fetch", return_value=canonical(package).encode()), \
                            patch.object(registry, "audit_version") as audit:
                        with self.assertRaisesRegex(ValueError, "frozen registry history"):
                            registry.registry("binding", release, verify=job == "verify")
                        audit.assert_not_called()

    def test_other_named_release_targeting_preclaim_merge(self):
        prior = SimpleNamespace(tag="v0.1.1", mark="zudo-vectors-attempt/0.1.1/publish", title="prior")
        row = dict(id=123, name="other", tag_name="other", target_commitish=check.IDENTITY["source"], draft=True)
        with patch.dict(publisher.ENV, GITHUB_JOB="claim"), patch.object(publisher, "all_releases", return_value=[row]), \
                patch.object(publisher, "exact_ref", return_value=[]), \
                patch.object(registry, "public_resource", side_effect=registry.RegistryPending("missing")):
            for draft in (True, False):
                with self.subTest(draft=draft), patch.dict(row, draft=draft), \
                        self.assertRaisesRegex(ValueError, "conflicting 0.1.1 release"):
                    check.absence(prior)
            with patch.dict(row, target_commitish="main"):
                check.absence(prior)

    def test_last_read_before_finalization_and_verify_is_independent(self):
        release = SimpleNamespace(version="0.1.2", previous="0.1.1", integrity="current")
        prior = SimpleNamespace(version="0.1.1", title="prior", tag="v0.1.1", mark="prior/publish")
        package = dict(name=publisher.NAME, versions={release.version: dict(dist=dict(integrity="current"))}, time={})
        package["dist-tags"] = {"latest": release.version}
        checks = dict(enforcement_level="everyone", checks=[dict(context="vector-contract", app_id=15368)])
        branch = dict(protected=True, protection=dict(required_status_checks=checks), commit=dict(sha="sha"))
        with patch.object(publisher, "accepted"), patch.object(publisher, "retention"), \
                patch.object(publisher, "api", return_value=branch), patch.object(publisher, "exact_ref", return_value=[]), \
                patch.object(publisher, "package_document", return_value=package), \
                patch.object(publisher.spec, "manifests", return_value=[prior]), \
                patch.object(publisher, "all_releases", return_value=[]) as rows, \
                patch.object(registry, "public_resource", side_effect=registry.RegistryPending("missing")) as read:
            with patch.dict(publisher.ENV, GITHUB_JOB="finalize"), self.assertRaisesRegex(ValueError, "missing independent pins"):
                publisher.ready(release, "binding", after=True)
            read.assert_not_called()
            self.pins()
            for job in ("verify", "finalize"):
                with patch.dict(publisher.ENV, GITHUB_JOB=job, GITHUB_SHA="sha"):
                    with self.assertRaisesRegex(ValueError, "unexpected reader"):
                        check.absence(prior)
                    read.reset_mock()
                    publisher.ready(release, "binding", after=True)
                    self.assertEqual(read.call_count, 2)
                    for key in ("versions", "time", "dist-tags"):
                        with patch.dict(package[key], {"0.1.1": "0.1.1"}), self.assertRaisesRegex(ValueError, "frozen registry history"):
                            publisher.ready(release, "binding", after=True)
                    rows.return_value = [dict(id=5, name="other", tag_name="other", target_commitish=check.IDENTITY["source"])]
                    with self.assertRaisesRegex(ValueError, "conflicting 0.1.1 release"):
                        publisher.ready(release, "binding", after=True)
                    rows.return_value = []
            with patch.dict(publisher.ENV, GITHUB_JOB="finalize"), patch.dict(package, versions={}), \
                    self.assertRaisesRegex(ValueError, "publication changed"):
                publisher.ready(release, "binding", after=True)

    def test_history_and_contract_artifact(self):
        self.pins()
        sha, tree = PIN["source"], PIN["tree"]
        repo = dict(id=publisher.RID, full_name=publisher.REPO)
        common = dict(repository=repo, head_repository=repo, head_commit=dict(id=sha, tree_id=tree),
                      head_sha=sha, head_branch="main", run_attempt=1, status="completed")
        ci = dict(common, id=PIN["contract"], workflow_id=evidence.CONTRACT, path=publisher.CI,
                  event="push", conclusion="success", run_started_at="2027-01-01T06:58:00Z",
                  updated_at="2027-01-01T06:58:59Z")
        op = dict(common, id=PIN["run"], workflow_id=evidence.PUBLISHER, path=publisher.FLOW,
                  event="workflow_run", conclusion="failure", created_at=stamp(0),
                  run_started_at=stamp(0), updated_at=stamp(28))
        job = dict(id=81, run_id=ci["id"], run_attempt=1, head_sha=sha, status="completed",
                   name="vector-contract", conclusion="success", started_at=ci["run_started_at"],
                   completed_at=ci["updated_at"], steps=[
                       dict(number=i, name=name, status="completed", conclusion="success",
                            started_at=ci["run_started_at"], completed_at=ci["run_started_at"])
                       for i, name in enumerate(evidence.JOBS["vector-contract"], 1)])
        meta = dict(id=91, name="vector-evidence-"+sha, digest="sha256:"+RECEIPT["archive"],
                    workflow_run=dict(id=ci["id"], repository_id=repo["id"], head_repository_id=repo["id"],
                                      head_branch="main", head_sha=sha), created_at=ci["updated_at"],
                    expires_at="2027-01-02T00:00:00Z", expired=False, size_in_bytes=1024)
        lookup = {f"actions/runs/{r['id']}": r for r in (ci, op)}
        runs = dict(total_count=1, workflow_runs=[op])
        lookup[f"actions/workflows/{evidence.PUBLISHER}/runs?head_sha={sha}&per_page=100"] = runs
        lookup[f"actions/runs/{ci['id']}/artifacts"] = dict(total_count=1, artifacts=[meta])
        for run, rows in ((ci, [job]), (op, fixture())):
            lookup[f"actions/runs/{run['id']}/attempts/1/jobs?per_page=100"] = dict(total_count=len(rows), jobs=rows)
        with patch.object(check, "ENDED", timestamp(op["updated_at"])):
            def run_check():
                return check.history(lookup.__getitem__, dict(rehearsal=RECEIPT["reviewed"]))
            self.assertEqual(run_check(), op)
            for row, delta in [(ci, dict(run_attempt=2)), (op, dict(conclusion="success")),
                               (op, dict(head_branch="other")), (runs, dict(total_count=2)),
                               (job, dict(id=82)), (meta, dict(expired=True)), (meta, dict(id=92)),
                               (meta, dict(digest="sha256:"+"b"*64)), (meta, dict(created_at=stamp(1))),
                               (meta["workflow_run"], dict(head_sha="other"))]:
                with patch.dict(row, delta), self.assertRaises(ValueError):
                    run_check()

    def test_archive_requires_original_ci_bytes_and_admitted_head(self):
        self.pins()
        prior = SimpleNamespace(sha256="e"*64, digest=PIN["manifest"])
        report = canonical(dict(commit=PIN["source"], tree=PIN["tree"], version="0.1.1",
                                manifest=prior.digest, package=check.NAME, sha256=prior.sha256,
                                prepared=True, publisher=check.WORKFLOW, workflow=check.CI_SHA,
                                decision="REVIEW")).encode()
        archive = io.BytesIO()
        with zipfile.ZipFile(archive, "w") as z:
            z.writestr("rehearsal.json", report)
            for name in ("browser", "imports", "pack"):
                z.writestr(name+".json", b"{}")
        raw = archive.getvalue()
        reviewed = evidence.reviewed_proof(report, check.HEAD)
        receipt = dict(RECEIPT, proof=digest(report), archive=digest(raw), reviewed=reviewed)
        meta = dict(id=91, expired=False, name="vector-evidence-"+PIN["source"],
                    size_in_bytes=len(raw), digest="sha256:"+digest(raw),
                    workflow_run=dict(id=PIN["contract"], head_sha=PIN["source"], head_branch="main",
                                      repository_id=publisher.RID, head_repository_id=publisher.RID))
        admission = dict(head=check.HEAD, rehearsal=reviewed)
        with patch.object(check, "CONTRACT_RECEIPT", receipt):
            pin_row = dict(PIN, contractEvidence=receipt)
            snapshot = canonical(dict(self.read, identity=pin_row)).encode()
            self.assertEqual(check.review((canonical(pin_row)+"\n").encode(), snapshot, trace=TRACE,
                                          workflow=WORKFLOW, archive=(raw, meta, prior, admission)), "REVIEW_ONLY")
            for body, record, admitted in ((raw+b"x", meta, admission), (raw, dict(meta, expired=True), admission),
                    (raw, dict(meta, id=92), admission), (raw, meta, dict(admission, head="other")),
                    (raw, meta, dict(admission, rehearsal=digest(report)))):
                with self.assertRaises(ValueError):
                    check.verify_archive(body, record, prior, admitted)

    def test_only_original_source_accepts_a_separate_owner_decision(self):
        self.pins()
        prior = SimpleNamespace(digest=PIN["manifest"])
        admission = dict(pr=141, head=check.HEAD)
        with patch.object(check, "local_decision", return_value=("merge", self.raw)), \
                patch.object(publisher, "introduction", return_value=PIN["source"]), \
                patch.object(publisher, "api", return_value={}), \
                patch.object(publisher, "verify_merge_owner", return_value=admission), \
                patch.object(check, "history", return_value={"id": PIN["run"]}), \
                patch.object(publisher, "verify_recovery_merge") as owner, patch.object(check, "absence") as absent:
            check.audit(prior, "0.1.2")
            owner.assert_called_once_with("merge", check.OUTCOME, self.raw, {"id": PIN["run"]})
            absent.assert_called_once_with(prior)
            with patch.dict(admission, pr=142), self.assertRaises(ValueError):
                check.audit(prior, "0.1.2")
            owner.side_effect = ValueError("wrong owner")
            with self.assertRaisesRegex(ValueError, "wrong owner"):
                check.audit(prior, "0.1.2")

    def test_record(self):
        self.pins()
        for key in PIN:
            row = dict(PIN)
            del row[key]
            with self.assertRaises(ValueError):
                model((canonical(row)+"\n").encode(), self.read)
        for change in (dict(marker=legacy.MARKER), dict(receipt=legacy.BINDING), dict(attempt=True),
                       dict(version="0.1.0"), dict(successor="0.1.1"), dict(successor="0.1.3"),
                       dict(outcome="CONSUMED_WITHOUT_UPLOAD")):
            with self.assertRaises(ValueError):
                model((canonical(dict(PIN, **change))+"\n").encode(), self.read)
        with self.assertRaises(ValueError):
            model(self.raw.rstrip(), self.read)

    def test_no_ambiguous_observations(self):
        self.pins()
        for key in self.read:
            row = dict(self.read)
            del row[key]
            with self.assertRaises((KeyError, ValueError)):
                model(self.raw, row)
        for key in ("ownerMerge", "independentReview", "complete", "authorizedObserver"):
            for value in (False, 1, None):
                with self.assertRaises(ValueError):
                    model(self.raw, dict(self.read, **{key: value}))
        for change in (dict(stage="changed"), dict(phase="old"), dict(identity=dict(PIN, attempt=2)),
                       dict(jobs=[]), dict(jobs=fixture()[1:])):
            with self.assertRaises(ValueError):
                model(self.raw, dict(self.read, **change))
        for key in ("registryHistory", "tags", "drafts", "releases", "otherRuns", "uploadStarts"):
            with self.assertRaises(ValueError):
                model(self.raw, dict(self.read, **{key: ["conflict"]}))
        for key in ("versionHttp", "attestationHttp"):
            for status in (200, 301, 401, 403, 429, 500, None, "404", 404.0):
                with self.assertRaises(ValueError):
                    model(self.raw, dict(self.read, **{key: status}))
        for key in ("identity", "legacy", "permissions"):
            for field in self.read[key]:
                row = deepcopy(self.read)
                row[key][field] = "drift"
                with self.assertRaises(ValueError):
                    model(self.raw, row)
        for pending in ([], [QUEUE, QUEUE], [QUEUE, dict(QUEUE, version="0.1.1")],
                        [dict(QUEUE, provenance=False)], [dict(QUEUE, sha1="unknown")]):
            with self.assertRaises(ValueError):
                model(self.raw, dict(self.read, pending=pending))


if __name__ == "__main__":
    unittest.main()
