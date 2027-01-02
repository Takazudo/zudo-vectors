"""Read-only checks for the exact #141 pre-claim failure. No replay path."""
from pathlib import Path
import subprocess
import re
import time

from release import NAME, digest, parse, require
import release_010 as legacy
from vectors_release import canonical, timestamp

# Attempt 1 list projection. Reproduce independently before adoption.
# Timestamped prepare traceback through the runner exit, without trailing LF.
JOB_FIELDS = (*legacy.FIELDS, "runner_id", "runner_group_id")
JOBS_SHA = "622d6fbbe2e3644d0718782f2805eb924cc7b4d0435b06f897522595916251ea"
TRACE_SHA = "e87fface1ac723f13245b459a648c6edeaf7220f4dfcbc600780133d8f00f7ce"
# Independently reviewed CI job, artifact, archive and rehearsal receipt.
# Never learn these values from the proposed outcome or the current build.
CONTRACT_RECEIPT = dict(
    job=164431518321, artifact=18385712984,
    archive="46f70c723f51ccb481f122d421376beb4cd7897050825e8215463e4f450eda07",
    proof="037c4d82758d5fe645a3a35f8eeaae3b0dab40eabcc0915ab369ecd5682a351e",
    reviewed="637c67e8f4864926416b3a4073580dce97b5e242822970e548a41f4287cd19a4",
)
HEAD = "2c3ddd9ea9c34fbff6aea7b247cee9b3161f868d"
CI_SHA = "3051624e39739a9ece69cf3cb4a342c18a6554786e8527d6656e4b562190fefd"
OUTCOME = "contract/release-outcomes/0.1.1.json"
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


def identity():
    receipt = CONTRACT_RECEIPT
    require(type(receipt) is dict and set(receipt) == {"job", "artifact", "archive", "proof", "reviewed"}
            and all(type(receipt[k]) is int and receipt[k] > 0 for k in ("job", "artifact"))
            and all(type(pin) is str and re.fullmatch("[0-9a-f]{64}", pin)
                    for pin in (JOBS_SHA, TRACE_SHA, receipt["archive"], receipt["proof"], receipt["reviewed"])),
            "missing independent pins")
    return dict(IDENTITY, jobs=JOBS_SHA, trace=TRACE_SHA, contractEvidence=receipt)


def decision(raw):
    expected = identity()
    require(raw == (canonical(expected) + "\n").encode(), "noncanonical decision")
    return expected


def review(raw, snapshot, *, trace, workflow, archive=None):
    expected_identity = decision(raw)
    require(digest(trace) == TRACE_SHA and digest(workflow) == WORKFLOW, "evidence bytes")
    data = parse(snapshot)
    require(type(data) is dict and set(data) >= {"observedAt", "observer", "jobs"}, "snapshot")
    observed = timestamp(data["observedAt"])
    require(ENDED < observed and 0 <= time.time() - observed < 90, "stale or future inspection")
    require(data["observer"] in ("owner", "authorized-coordinator"), "observer")
    check_jobs(data["jobs"], observed)
    require(data.get("claimStarts") == [], "possible claim")
    require(data.get("submitStarts") == [] and data.get("uploadStarts") == [], "possible submission")
    # Strict comparison includes types, empty arrays, and nested field sets.
    expected = dict(identity=expected_identity, jobs=data["jobs"], permissions=PERMISSIONS, workflow=WORKFLOW,
                    phase="pre-successor-merge", stage=legacy.STAGE, versionHttp=404, attestationHttp=404,
                    registryHistory=[], tags=[], drafts=[], releases=[], otherRuns=[], claimStarts=[],
                    submitStarts=[], uploadStarts=[], executedSteps=[], pending=[QUEUE], otherPending=0, legacy=FROZEN,
                    ownerMerge=True, independentReview=True, complete=True, authorizedObserver=True,
                    observedAt=data["observedAt"], observer=data["observer"])
    require(canonical(data) == canonical(expected), "incomplete or conflicting evidence")
    require(type(archive) is tuple and len(archive) == 4, "missing contract archive")
    verify_archive(*archive)
    return "REVIEW_ONLY"


def local_decision(prior, successor, base):
    """Require a separate, unchanged single-file recovery merge before preparing N/C."""
    from release_spec import git
    identity()  # fail closed before looking for any record
    require(prior.version == IDENTITY["version"] and prior.digest == IDENTITY["manifest"]
            and prior.previous == "0.1.0" and successor == IDENTITY["successor"], "wrong preclaim chain")
    path = Path(OUTCOME)
    require(path.is_file() and not path.is_symlink() and not path.parent.is_symlink(), "missing outcome")
    raw = path.read_bytes()
    decision(raw)
    merge, = git("log", "--first-parent", "--format=%H", base, "--", OUTCOME).splitlines()
    parent, child = git("show", "-s", "--format=%P", merge).split()
    require(git("show", "-s", "--format=%P", child) == parent
            and git("rev-parse", merge + "^{tree}") == git("rev-parse", child + "^{tree}")
            and git("diff", "--name-status", parent, merge) == "A\t" + OUTCOME
            and git("ls-tree", merge, "--", OUTCOME).startswith("100644 blob ")
            and int(git("show", "-s", "--format=%ct", merge)) > ENDED, "recovery history")
    git("merge-base", "--is-ancestor", IDENTITY["source"], parent)
    require(subprocess.check_output(["git", "show", merge + ":" + OUTCOME]) == raw,
            "changed recovery record")
    return merge, raw


def verify_archive(raw, meta, prior, admission):
    """Offline review of the original CI archive only. Never build a substitute."""
    from vectors_release import archive, same
    from release_evidence import reviewed_proof
    pin = identity()["contractEvidence"]
    same(meta, id=pin["artifact"], digest="sha256:" + pin["archive"],
         name="vector-evidence-" + IDENTITY["source"])
    same(meta["workflow_run"], id=IDENTITY["contract"], head_sha=IDENTITY["source"],
         repository_id=1512335506, head_repository_id=1512335506, head_branch="main")
    require(admission["head"] == HEAD and prior.digest == IDENTITY["manifest"]
            and 0 < len(raw) < 8000000, "contract archive")
    proof = archive(raw, meta)
    same(parse(proof), commit=IDENTITY["source"], tree=IDENTITY["tree"], version="0.1.1",
         manifest=IDENTITY["manifest"], package=NAME, sha256=prior.sha256, prepared=True,
         publisher=WORKFLOW, workflow=CI_SHA, decision="REVIEW")
    require(digest(proof) == pin["proof"] and reviewed_proof(proof, admission["head"])
            == pin["reviewed"] == admission["rehearsal"], "contract proof")


def history(get, admission):
    from release_evidence import CONTRACT, PUBLISHER, JOBS, executed, jobs, run_identity
    from vectors_release import RID, same
    pin = identity()["contractEvidence"]
    sha, tree = IDENTITY["source"], IDENTITY["tree"]
    ci, op = (get(f"actions/runs/{IDENTITY[k]}") for k in ("contract", "run"))
    run_identity(ci, sha, tree, CONTRACT, "push", "main")
    run_identity(op, sha, tree, PUBLISHER, "workflow_run", "main")
    same(ci, id=IDENTITY["contract"], status="completed", conclusion="success")
    same(op, id=IDENTITY["run"], status="completed", conclusion="failure")
    require(timestamp(ci["updated_at"]) <= timestamp(op["created_at"])
            <= timestamp(op["run_started_at"]) < timestamp(op["updated_at"]) == ENDED, "run chronology")
    runs = get(f"actions/workflows/{PUBLISHER}/runs?head_sha={sha}&per_page=100")
    same(runs, total_count=1)
    listed, = runs["workflow_runs"]
    same(listed, id=op["id"], head_sha=sha, run_attempt=1, conclusion="failure")
    contracted = jobs(get, ci)
    require(set(contracted) == {"vector-contract"}, "contract jobs")
    job = contracted["vector-contract"]
    require(executed(job, ci, JOBS["vector-contract"]) == pin["job"], "contract identity")
    result = get(f"actions/runs/{ci['id']}/artifacts")
    same(result, total_count=1)
    meta, = result["artifacts"]
    same(meta["workflow_run"], id=ci["id"], repository_id=RID, head_repository_id=RID,
         head_sha=sha, head_branch="main")
    same(meta, expired=False, id=pin["artifact"], digest="sha256:" + pin["archive"],
         name="vector-evidence-" + sha)
    done, = [s["completed_at"] for s in job["steps"] if s["name"] == JOBS["vector-contract"][-1]]
    require(timestamp(done) <= timestamp(meta["created_at"]) <= timestamp(job["completed_at"])
            and timestamp(meta["expires_at"]) > time.time() and 0 < meta["size_in_bytes"] < 8000000
            and admission["rehearsal"] == pin["reviewed"], "contract evidence")
    rows = jobs(get, op)
    require(timestamp(op["run_started_at"]) <= timestamp(rows["gate"]["started_at"]), "early gate")
    check_jobs([{k: j[k] for k in JOB_FIELDS} for j in rows.values()], ENDED)
    return op


def absence(prior):
    from vectors_release import ENV
    require(ENV["GITHUB_JOB"] in ("prepare", "claim", "submit"), "unexpected reader")
    _check_absence(prior)


def after_submission(prior):
    from vectors_release import ENV
    require(ENV["GITHUB_JOB"] in ("verify", "finalize"), "unexpected reader")
    identity()
    _check_absence(prior)


def _check_absence(prior):
    from vectors_release import audit_name, exact_ref, listed
    for name in (prior.tag, prior.mark, audit_name(prior)):
        require(not exact_ref(name), "conflicting 0.1.1 ref")
    require(listed(prior, None, target=IDENTITY["source"]) is None, "conflicting 0.1.1 release")
    registry_absence("0.1.1")


def registry_absence(version):
    from vectors_registry import DOCUMENT, attest, public_resource, RegistryPending
    for url in (DOCUMENT + "/" + version, attest(version)):
        try:
            public_resource(url)
        except RegistryPending:
            continue
        raise ValueError(f"conflicting {version} registry evidence")


def audit(prior, successor):
    from vectors_release import api, introduction, verify_merge_owner, verify_recovery_merge
    from release_spec import git
    merge, raw = local_decision(prior, successor, "HEAD")
    sha = IDENTITY["source"]
    require(introduction("contract/releases/0.1.1.json") == sha
            and git("rev-parse", sha + "^{tree}") == IDENTITY["tree"], "preclaim source")
    for path, expected in (("contract/releases/0.1.1.json", prior.digest),
                           (".github/workflows/publish-vectors.yml", WORKFLOW),
                           (".github/workflows/contract.yml", CI_SHA)):
        require(digest(subprocess.check_output(["git", "show", sha + ":" + path])) == expected,
                "preclaim source drift")
    admission = verify_merge_owner(api("commits/" + sha), sha, prior, IDENTITY["tree"])
    require(admission["pr"] == 141 and admission["head"] == HEAD, "wrong predecessor PR")
    op = history(api, admission)
    verify_recovery_merge(merge, OUTCOME, raw, op)
    absence(prior)
