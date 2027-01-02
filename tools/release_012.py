"""Read-only evidence for the single published 0.1.2 verification failure."""
from release import digest, require
from vectors_release import canonical, revision, same, timestamp

PUBLISH_HISTORY = "8e672e82cf22fb33e427dcc0936a4a342d9426dd550b2df2780c374368470451"
AUDIT_HISTORY = "1b7d34179f9ad24b60688a48ddc9fcc50eef3cd9165eb3a972c57eb4b9aee8f0"
SOURCE = "8e73c9d313116444bb4754a8dfc1922076361bbf"
RUN = 53126193364
AUDIT = 53156131565
HEAD = "4f4845faa0ed8195a2789bff23c302619ae200ff"
TREE = "96fc89dedc560626c1143103b20182253040309c"
FINISHED = "2027-01-01T15:08:45Z"
BINDING = "68ea2bbeff69efceca4fb2ed748593afc3c1dc4ef6363a5967509840e1eea429"
VERIFIED = "bb90281d7c122fd8b7a2cbb93b95a90a3b6b18132ecbe4dd4b11680f6bbcd7c9"
MARKER = "f4860a653a25b65a7debd581f9a732ab7ac3fd39"
TAG = "9edfe33ef6a468e7fac5bc137b8c9dc76eb34148"
DRAFT = "7076fe5a52e4da68a2af37d8425b59771fb7a67e996b54ebe4def16040cedc46"


def fingerprint(run, jobs):
    # Exclude volatile runner assignments and URLs. Preserve all ordered steps.
    identity = {k: run[k] for k in (
        "id", "run_number", "run_attempt", "head_sha", "head_branch", "workflow_id",
        "event", "path", "status", "conclusion", "created_at", "run_started_at", "updated_at")}
    rows = {name: {k: job[k] for k in (
        "id", "run_id", "run_attempt", "head_sha", "status", "conclusion", "started_at",
        "completed_at", "steps")} for name, job in jobs.items()}
    return digest(canonical([identity, rows]).encode())


def evidence(get, prior, binding, uploaded, op, steps):
    from release_evidence import WITNESS_JOBS, REPO, RID, executed, jobs

    require(uploaded and prior.version == "0.1.2" and digest(canonical(binding).encode()) == BINDING,
            "wrong C08 claim")
    same(op, id=RUN, conclusion="failure", head_sha=SOURCE, run_attempt=1)
    for name in ("witness", "submit"):
        executed(steps[name], op, WITNESS_JOBS[name])
    same(steps["verify"], id=164515638023, conclusion="failure")
    same(steps["finalize"], id=164517955928, conclusion="skipped", steps=[])
    require(fingerprint(op, steps) == PUBLISH_HISTORY, "publisher history drift")

    audit = get(f"actions/runs/{AUDIT}")
    same(audit, id=AUDIT, workflow_id=476813204, run_attempt=1, event="pull_request",
         head_sha=HEAD, status="completed", conclusion="success", updated_at=FINISHED)
    same(audit["head_commit"], id=HEAD, tree_id=TREE)
    for run in (op, audit):
        same(run["actor"], login="Takazudo", id=128233)
        for field in ("repository", "head_repository"):
            same(run[field], full_name=REPO, id=RID)
    require(timestamp(op["updated_at"]) < timestamp(audit["created_at"]), "C08 chronology")
    checks = jobs(get, audit)
    require(set(checks) == {"audit"} and executed(checks["audit"], audit, [
        "Verify public bytes, provenance and installed consumer"]) == 164606019412, "wrong C08 job")
    require(fingerprint(audit, checks) == AUDIT_HISTORY, "C08 history drift")


def publication(marker, tag, public, verified):
    # The original draft's updated_at changes upon publication.
    same(public, id=506367439, draft=False, prerelease=False)
    require(marker == MARKER and tag == TAG and verified == VERIFIED, "C08 binding drift")
    require(revision(dict(public, updated_at="2027-01-01T10:39:47Z")) == DRAFT
            and timestamp(FINISHED) < timestamp(public["published_at"]), "C08 release drift")
