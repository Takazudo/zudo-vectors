"""Offline design tests only. No live evidence, production imports of this file or authority."""
from copy import deepcopy
import unittest

from pathlib import Path
from unittest.mock import patch

from release import digest
import release_010 as legacy
from vectors_release import canonical, timestamp
import preclaim_review as check

QUEUE = check.QUEUE
TRACE = b"synthetic preclaim failure"
WORKFLOW = Path(".github/workflows/publish-vectors.yml").read_bytes()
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


PIN = dict(check.IDENTITY, jobs=pin(fixture()), trace=digest(TRACE))


def model(raw, observed):
    return check.review(raw, canonical(observed).encode(), trace=TRACE, workflow=WORKFLOW)


class PreclaimProposal(unittest.TestCase):
    def setUp(self):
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
        self.enterContext(patch.multiple(check, JOBS_SHA=PIN["jobs"], TRACE_SHA=PIN["trace"]))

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
        self.assertEqual(model(self.raw, self.read), "REVIEW_ONLY")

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
