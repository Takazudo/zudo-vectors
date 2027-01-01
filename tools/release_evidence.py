"""Read-only evidence for a qualified merge. IDs are never discovered by job title alone."""
import json
import re
import time

import release_010 as legacy
import release_012 as c08

from release import NAME, digest, parse, require
from vectors_release import REPO, RID, FLOW, CI, same, timestamp, canonical

CONTRACT = 469846376
SITE = 469846375
PUBLISHER = 469970703
JOBS = {
    "vector-contract": ["Run npm test", "Run python3 -B tools/rehearse_release.py"],
    "site-checks": ["Run node site/" + cmd for cmd in (
        "build.js", "test.js", "admission.js", "admission-test.js", "deploy-test.js",
        "deploy.js --dry-run")],
    **{engine + "-checks": ["Run node site/build.js", "Run node site/engines-test.js " + engine]
       for engine in ("firefox", "webkit")},
}
PREFIX = "vectors-release "


def positive(value):
    require(type(value) is int and value > 0, "invalid evidence ID")
    return value


def run_identity(run, sha, tree, workflow, event, branch):
    for field in ("repository", "head_repository"):
        same(run[field], id=RID, full_name=REPO)
    same(run, head_sha=sha, head_branch=branch, workflow_id=workflow, run_attempt=1,
         event=event, path={CONTRACT: CI, SITE: ".github/workflows/site.yml", PUBLISHER: FLOW}[workflow])
    same(run["head_commit"], id=sha, tree_id=tree)
    positive(run["id"])


def executed(job, run, required):
    same(job, head_sha=run["head_sha"], run_id=run["id"], run_attempt=1,
         status="completed", conclusion="success")
    start, end = timestamp(job["started_at"]), timestamp(job["completed_at"])
    require(timestamp(run["run_started_at"]) <= start <= end <= timestamp(run["updated_at"]),
            "job outside run")
    number, names = 0, []
    for step in job["steps"]:
        same(step, status="completed", conclusion="success")
        require(number < step["number"] and start <= timestamp(step["started_at"])
                <= timestamp(step["completed_at"]) <= end, "step interval")
        start, number = timestamp(step["completed_at"]), step["number"]
        names.append(step["name"])
    require([n for n in names if n in required] == required, "missing or duplicate required step")
    return positive(job["id"])


def jobs(get, run):
    rows = get(f"actions/runs/{run['id']}/attempts/1/jobs?per_page=100")
    same(rows, total_count=len(rows["jobs"]))
    by_name = {job["name"]: job for job in rows["jobs"]}
    require(len(by_name) == len(rows["jobs"]), "ambiguous jobs")
    return by_name


def pr_checks(get, pr, tree, deadline):
    head = pr["head"]["sha"]
    rows = get(f"actions/runs?event=pull_request&head_sha={head}&per_page=100")
    same(rows, total_count=len(rows["workflow_runs"]))
    checks = {}
    for workflow, names in ((CONTRACT, {"vector-contract"}), (SITE, set(JOBS) - {"vector-contract"})):
        matches = [run for run in rows["workflow_runs"] if run["workflow_id"] == workflow]
        require(len(matches) == 1, "missing or duplicate PR run")
        run, = matches
        run_identity(run, head, tree, workflow, "pull_request", pr["head"]["ref"])
        same(run, status="completed", conclusion="success")
        require(timestamp(pr["created_at"]) <= timestamp(run["created_at"])
                <= timestamp(run["run_started_at"]) <= timestamp(run["updated_at"]) <= deadline,
                "late or stale check")
        # GitHub can drop the PR array after a merge. The admission binds the
        # pre-merge association, head, branch, base and exact run and job IDs.
        if run["pull_requests"] or not pr.get("merged"):
            link, = run["pull_requests"]
            same(link, number=pr["number"])
            same(link["base"], ref="main", sha=pr["base"]["sha"])
            same(link["head"], sha=head)
            for side in ("base", "head"):
                same(link[side]["repo"], id=RID)
        by_name = jobs(get, run)
        require(names == set(by_name), "unexpected PR jobs")
        for name in names:
            checks[name] = dict(workflow=workflow, run=run["id"], attempt=1,
                                job=executed(by_name[name], run, JOBS[name]))
    require(len({v["job"] for v in checks.values()}) == 4 and
            len({v["run"] for v in checks.values()}) == 2, "reused job or run")
    return checks


def context(pr, tree, release):
    same(pr["base"], ref="main", sha=release.manifest["base"])
    return dict(repo=REPO, repositoryId=RID, pr=positive(pr["number"]), package=NAME,
                version=release.version, base=pr["base"]["sha"], head=pr["head"]["sha"],
                tree=tree, manifest=release.digest, integrity=release.integrity)


def record(get, pr, row, kind):
    ident = positive(row["id"])
    url = f"https://github.com/{REPO}/pull/{pr['number']}#issuecomment-{ident}"
    same(row["user"], login="Takazudo", id=128233)
    same(row, updated_at=row["created_at"], html_url=url)
    direct = get(f"issues/comments/{ident}")
    same(direct, **{k: row[k] for k in ("id", "body", "created_at", "updated_at", "html_url")})
    same(direct["user"], login="Takazudo", id=128233)
    prefix = PREFIX + kind + " "
    require(row["body"].startswith(prefix), "unexpected decision")
    data = parse(row["body"][len(prefix):])
    require(row["body"] == prefix + canonical(data), "noncanonical record")
    return data, dict(id=ident, url=url, sha256=digest(row["body"].encode()), at=row["created_at"])


def reviewed_proof(raw, head):
    """Only the commit ID changes between the reviewed tree and its normal merge."""
    data = parse(raw)
    data["commit"] = head
    return digest(json.dumps(data, sort_keys=True).encode())


def admission(get, pr, tree, release, preview=False):
    facts = context(pr, tree, release)
    reviews = get(f"pulls/{pr['number']}/reviews?per_page=100")
    require(len(reviews) < 100 and all(x["state"] in ("COMMENTED", "APPROVED") for x in reviews),
            "withdrawn or ambiguous review")
    comments = get(f"issues/{pr['number']}/comments?per_page=100")
    require(len(comments) < 100, "incomplete release discussion")
    records = [c for c in comments if c["body"].strip().lower().startswith("vectors-release")]
    require(len(records) == (1 if preview else 2), "missing, duplicate or withdrawn evidence")
    report, reference = record(get, pr, records[0], "review")
    rehearsal = report["rehearsal"]
    require(re.fullmatch("[a-f0-9]{64}", rehearsal), "review evidence digest")
    require(canonical(report) == canonical(dict(**facts, verdict="PASS", independent=True,
            inventory=release.manifest["inventory"], sha256=release.sha256, tests="PASS",
            consumer="PASS", rehearsal=rehearsal, disclosure="FAIL 8/18")), "independent review mismatch")
    require(timestamp(pr["created_at"]) <= timestamp(reference["at"]), "stale report")
    if preview:
        from vectors_release import proof
        require(digest(proof(release)) == rehearsal, "independent rehearsal mismatch")
        deadline = time.time()
    else:
        decision, receipt = record(get, pr, records[1], "admit")
        deadline = timestamp(receipt["at"])
        require(reference["id"] < receipt["id"] and timestamp(reference["at"]) <= deadline
                < timestamp(pr["merged_at"]), "admission outside review interval")
    expected = dict(**facts, review=reference, rehearsal=rehearsal, checks=pr_checks(get, pr, tree, deadline),
                    decision="ADMIT")
    if preview:
        return PREFIX + "admit " + canonical(expected)
    require(canonical(decision) == canonical(expected), "wrong manager admission")
    return dict(**expected, receipt=receipt)


REBUILD = "Rebuild pinned bytes without job credentials"
READINESS = "Await fresh draft witness"
UPLOAD = "Publish verified package once"
WITNESS = "Verify live draft"
PUBLISH_JOBS = {name: ["Run python3 -B tools/vectors_release.py " + name]
                for name in ("gate", "prepare", "claim", "verify", "finalize")}
PUBLISH_JOBS.update(submit=[REBUILD, READINESS, UPLOAD],
                    witness=["Wait for submit readiness", WITNESS])


def current_jobs(get, run_id, sha):
    result = jobs(get, {"id": run_id})
    require(len({positive(j["id"]) for j in result.values()}) == len(result), "duplicate live job ID")
    for job in result.values():
        same(job, run_id=run_id, run_attempt=1, head_sha=sha)
    return result


def unstarted(row):
    if row["status"] not in ("pending", "queued"):
        return False
    same(row, conclusion=None, started_at=None, completed_at=None)
    if "steps" in row:
        require(all(unstarted(step) for step in row["steps"]), "premature step")
    return True


def active_readiness(job):
    """A waiting step never authorizes a draft check, even if the job has started."""
    require(len([s for s in job["steps"] if s["name"] == UPLOAD]) <= 1, "duplicate upload")
    if unstarted(job):
        return None
    same(job, status="in_progress", conclusion=None, completed_at=None)
    steps = [s for s in job["steps"] if s["name"] == READINESS]
    require(len(steps) <= 1, "duplicate readiness")
    for step in job["steps"]:
        if step["name"] == UPLOAD:
            require(unstarted(step), "premature upload")
    if not steps or unstarted(steps[0]):
        return None
    step, = steps
    same(step, status="in_progress", conclusion=None, completed_at=None)
    start = timestamp(step["started_at"])
    require(timestamp(job["started_at"]) <= start <= time.time(), "readiness interval")
    return start


def fresh_witness(witness, run_id, sha, start):
    now = time.time()
    executed(witness, dict(id=run_id, head_sha=sha, run_started_at=witness["started_at"],
                           updated_at=witness["completed_at"]), PUBLISH_JOBS["witness"])
    step, = [s for s in witness["steps"] if s["name"] == WITNESS]
    observed = timestamp(step["started_at"])
    require(start <= observed <= timestamp(witness["completed_at"]) <= now
            and now - observed <= 90, "stale or premature witness")
    return observed


def rendezvous(get, run_id, sha, waiting_for_submit):
    """Only the two reversible wait steps poll. Never repeat draft verification."""
    deadline = time.monotonic() + (900 if waiting_for_submit else 150)
    while time.monotonic() < deadline:
        live = current_jobs(get, run_id, sha)
        submit = live.get("submit")
        if submit is not None:
            start = active_readiness(submit)
            if start is not None:
                if waiting_for_submit:
                    return start
                witness = live.get("witness")
                if witness is not None and not unstarted(witness):
                    if witness["status"] == "completed":
                        return fresh_witness(witness, run_id, sha, start)
                    same(witness, status="in_progress", conclusion=None, completed_at=None)
                    timestamp(witness["started_at"])
        time.sleep(4)
    raise TimeoutError("no same-attempt rendezvous")


def upload_witness(get, run_id, sha):
    """One final direct read. Bind this active step to the preceding successful wait."""
    live = current_jobs(get, run_id, sha)
    submit, witness = live["submit"], live["witness"]
    same(submit, status="in_progress", conclusion=None, completed_at=None)
    rebuild, wait, upload = [s for s in submit["steps"] if s["name"] in PUBLISH_JOBS["submit"]]
    same(rebuild, name=REBUILD, status="completed", conclusion="success")
    same(wait, name=READINESS, status="completed", conclusion="success")
    same(upload, name=UPLOAD, status="in_progress", conclusion=None, completed_at=None)
    start = timestamp(wait["started_at"])
    observed = fresh_witness(witness, run_id, sha, start)
    require(rebuild["number"] < wait["number"] < upload["number"] and
            timestamp(submit["started_at"]) <= timestamp(rebuild["started_at"])
            <= timestamp(rebuild["completed_at"]) <= start <= observed
            <= timestamp(witness["completed_at"]) <= timestamp(wait["completed_at"])
            <= timestamp(upload["started_at"]) <= time.time(), "invalid upload interval")
    return observed


def annotated(get, name, sha, policy):
    ref = get("git/ref/tags/" + name)
    same(ref, ref="refs/tags/" + name)
    same(ref["object"], type="tag")
    oid = ref["object"]["sha"]
    require(re.fullmatch("[0-9a-f]{40}", oid), "annotated object")
    tag = get("git/tags/" + oid)
    same(tag, sha=oid, tag=name)
    same(tag["object"], type="commit", sha=sha)
    message = parse(tag["message"])
    same(message, tagPolicySha256=policy)
    require(set(message) == {"binding", "tagPolicySha256"}
            and tag["message"] in (canonical(message), canonical(message) + "\n"), "tag message")
    return oid, message["binding"]


def historical_runs(get, prior, binding, uploaded):
    """A registry integrity field or a ref alone cannot establish prior success."""
    sha, tree = binding["source"], binding["tree"]
    ci = get(f"actions/runs/{positive(binding['ci'])}")
    op = get(f"actions/runs/{positive(binding['run'])}")
    run_identity(ci, sha, tree, CONTRACT, "push", "main")
    run_identity(op, sha, tree, PUBLISHER, "workflow_run", "main")
    same(ci, id=binding["ci"], status="completed", conclusion="success")
    same(op, id=binding["run"], status="completed")
    require(ci["id"] != op["id"] and timestamp(ci["updated_at"]) <= timestamp(op["created_at"])
            <= timestamp(op["run_started_at"]) <= timestamp(op["updated_at"]),
            "wrong predecessor operation")
    checks = jobs(get, ci)
    require(set(checks) == {"vector-contract"}, "prior contract jobs")
    require(executed(checks["vector-contract"], ci, JOBS["vector-contract"]) == binding["ciJob"],
            "prior contract job")
    steps = jobs(get, op)
    require(set(steps) == set(PUBLISH_JOBS), "missing publisher jobs")
    for name in ("gate", "prepare", "claim"):
        executed(steps[name], op, PUBLISH_JOBS[name])
    if op["id"] == legacy.RUN or sha == legacy.SOURCE or binding.get("version") == "0.1.0":
        require(not uploaded and prior.version == "0.1.0", "frozen predecessor")
        legacy.failure(binding, op, steps)
        return op
    if op["id"] == c08.RUN or sha == c08.SOURCE or prior.version == "0.1.2":
        c08.evidence(get, prior, binding, uploaded, op, steps)
        return op
    if uploaded:
        same(op, conclusion="success")
        for name in ("submit", "witness", "verify", "finalize"):
            executed(steps[name], op, PUBLISH_JOBS[name])
    else:
        # An upload step that even started could have succeeded. Freeze it.
        require(op["conclusion"] in ("failure", "cancelled"), "unresolved operation")
        submit = steps["submit"]
        same(submit, run_id=op["id"], run_attempt=1, head_sha=sha, status="completed")
        require(submit["conclusion"] in ("failure", "cancelled", "skipped"), "upload state")
        require(not any(s["name"] == "Await fresh draft witness and publish once"
                        for s in submit["steps"]), "ambiguous legacy upload")
        step, = [s for s in submit["steps"] if s["name"] == UPLOAD]
        same(step, status="completed", conclusion="skipped")
        require(step["started_at"] == step["completed_at"], "ambiguous skipped upload")
        if step["started_at"] is not None:
            timestamp(step["started_at"])
        for name in ("verify", "finalize"):
            same(steps[name], run_id=op["id"], run_attempt=1, head_sha=sha,
                 status="completed", conclusion="skipped")
    return op
