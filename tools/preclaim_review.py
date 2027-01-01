"""Offline proposal for the #141 stop. No publisher integration, transport or writes."""
import re
import time

from release import NAME, digest, parse, require
import release_010 as legacy
from vectors_release import canonical, timestamp

# Attempt 1 list projection. Reproduce independently before adoption.
# No caller-supplied digest may replace the missing original failure pin.
JOB_FIELDS = (*legacy.FIELDS, "runner_id", "runner_group_id")
JOBS_SHA = "622d6fbbe2e3644d0718782f2805eb924cc7b4d0435b06f897522595916251ea"
TRACE_SHA = None
ENDED = timestamp("2027-01-01T06:36:28Z")
WORKFLOW = "cfd1926b9dcd1e36849427662d449af2848e3681273b3002f24472218f596b28"
IDENTITY = dict(package=NAME, version="0.1.1", successor="0.1.2",
                source="d0d1f474c6651413c5a6c2a6f7059522773c73af",
                tree="03b952a735a1e1ece63367c3f224ac49f1355f10",
                manifest="d808148c2d1fbd1a9762b5971733e116cb109ce13399b8041f947de0a2c83420",
                contract=53100277235, run=53100883132, attempt=1, prepare=164433476075,
                outcome="STOPPED_BEFORE_CLAIM")
SKIPPED = ("claim", "witness", "submit", "verify", "finalize")
PERMISSIONS = dict(gate={"contents": "read"},
                   prepare={k: "read" for k in ("contents", "issues", "pull-requests", "actions")})
QUEUE = dict(package=NAME, version="0.0.1", stagedAt="2026-12-27T10:40Z",
             sha1="8c8ec9341d83c4bfa27783a28aecb73baced44d7", provenance=True)
FROZEN = dict(tag=legacy.TAG, claim=legacy.MARKER, draft=legacy.DRAFT,
              revision=legacy.REVISION, assets=[], traces=list(legacy.TRACES.values()),
              jobs=legacy.JOBS, outcome="73e7794e55dbc5637c4b5396b1efa5182a662984c39f9c093fd72c3c29615aa2")
REQUIRED = dict(gate=["Run python3 -B tools/vectors_release.py gate"],
                prepare=["Run npm test", "Run python3 -B tools/rehearse_release.py",
                         "Run python3 -B tools/vectors_release.py prepare"])


def check_jobs(rows, observed):
    require(type(rows) is list and len(rows) == 7, "incomplete jobs")
    jobs = {}
    ids = set()
    for j in rows:
        require(type(j) is dict and set(j) == set(JOB_FIELDS), "job fields")
        name = j["name"]
        require(type(name) is str and name in (*REQUIRED, *SKIPPED) and name not in jobs, "job name")
        require(type(j["id"]) is int and j["id"] > 0 and j["id"] not in ids, "job id")
        jobs[name] = j
        ids.add(j["id"])
        for field, key in (("run_id", "run"), ("run_attempt", "attempt"), ("head_sha", "source")):
            require(type(j[field]) is type(IDENTITY[key]) and j[field] == IDENTITY[key], "wrong run")
        require(j["status"] == "completed" and type(j["steps"]) is list, "incomplete job")
        if name in SKIPPED:
            # GitHub also emits lifecycle timestamps for skipped jobs.
            # Preserve those verbatim in the digest, never infer a step from them.
            require(j["conclusion"] == "skipped" and not j["steps"]
                    and j["runner_id"] is None and j["runner_group_id"] is None,
                    "possible execution: " + name)
        else:
            require(type(j["runner_id"]) is int and j["runner_id"] > 0
                    and type(j["runner_group_id"]) is int, "missing runner")
    require(jobs["prepare"]["id"] == IDENTITY["prepare"], "wrong prepare")
    previous = 0
    for name, names in REQUIRED.items():
        job = jobs[name]
        start, end = timestamp(job["started_at"]), timestamp(job["completed_at"])
        require(previous <= start <= end <= observed and end-start <= (300 if name == "gate" else 1800),
                "job interval")
        outcome = "success" if name == "gate" else "failure"
        require(job["conclusion"] == outcome, "job outcome")
        number, seen = 0, []
        for step in job["steps"]:
            require(type(step) is dict and set(step) == {"number", "name", "status", "conclusion",
                                                          "started_at", "completed_at"}, "step fields")
            require(type(step["number"]) is int and step["number"] > number
                    and step["status"] == "completed", "step ordinal")
            number = step["number"]
            require(start <= timestamp(step["started_at"]) <= timestamp(step["completed_at"]) <= end,
                    "step interval")
            start = timestamp(step["completed_at"])
            if step["name"] in names:
                seen.append(step["name"])
            require(step["conclusion"] == (outcome if step["name"] == names[-1] else "success"),
                    "wrong failure")
        require(seen == names, "step sequence")
        previous = end
    require(previous < observed and digest(canonical(jobs).encode()) == JOBS_SHA, "job proof")


def review(raw, snapshot, *, trace, workflow):
    require(all(type(pin) is str and re.fullmatch("[0-9a-f]{64}", pin)
                for pin in (JOBS_SHA, TRACE_SHA)), "missing independent pins")
    require(digest(trace) == TRACE_SHA and digest(workflow) == WORKFLOW, "evidence bytes")
    identity = dict(IDENTITY, jobs=JOBS_SHA, trace=TRACE_SHA)
    require(raw == (canonical(identity) + "\n").encode(), "noncanonical decision")
    data = parse(snapshot)
    require(type(data) is dict and set(data) >= {"observedAt", "observer", "jobs"}, "snapshot")
    observed = timestamp(data["observedAt"])
    require(ENDED < observed and 0 <= time.time() - observed < 90, "stale or future inspection")
    require(data["observer"] in ("owner", "authorized-coordinator"), "observer")
    check_jobs(data["jobs"], observed)
    require(data.get("claimStarts") == [], "possible claim")
    require(data.get("submitStarts") == [] and data.get("uploadStarts") == [], "possible submission")
    # Strict comparison includes types, empty arrays, and nested field sets.
    expected = dict(identity=identity, jobs=data["jobs"], permissions=PERMISSIONS, workflow=WORKFLOW,
                    phase="pre-successor-merge", stage=legacy.STAGE, versionHttp=404, attestationHttp=404,
                    registryHistory=[], tags=[], drafts=[], releases=[], otherRuns=[], claimStarts=[],
                    submitStarts=[], uploadStarts=[], executedSteps=[], pending=[QUEUE], otherPending=0, legacy=FROZEN,
                    ownerMerge=True, independentReview=True, complete=True, authorizedObserver=True,
                    observedAt=data["observedAt"], observer=data["observer"])
    require(canonical(data) == canonical(expected), "incomplete or conflicting evidence")
    return "REVIEW_ONLY"
