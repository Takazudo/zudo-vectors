"""Version-aware release protocol. Only claim, submit and finalize perform remote writes.

The release is whichever reviewed manifest in contract/releases/ pins this
tree's private candidate (release_spec.target).
"""

import datetime
import io
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time
import urllib.request
import zipfile

import release_spec as spec
import release_010 as legacy
from release import digest, parse, require
from rehearse_release import NAME, stable, source

REPO = "Takazudo/zudo-vectors"
RID = 1512335506
FLOW = ".github/workflows/publish-vectors.yml"
CI = ".github/workflows/contract.yml"

ENV = os.environ
REGISTRY = "https://registry.npmjs.org/@takazudo%2fzudo-vectors"
# One standing tag ruleset retains every release tag and attempt marker.
PATTERNS = ["refs/tags/v*", "refs/tags/zudo-vectors-attempt/**/*"]
TAG_POLICY = Path("contract/release-tag-policy.json")


def same(actual, **expected):
    for key, value in expected.items():
        require(type(actual[key]) is type(value) and actual[key] == value, key)


def output(name, value):
    require(re.fullmatch("[a-f0-9]+", value), "unsafe output")
    with open(ENV["GITHUB_OUTPUT"], "a") as f:
        print(name + "=" + value, file=f)


def archive(raw, meta):
    same(meta, expired=False, size_in_bytes=len(raw), digest="sha256:" + digest(raw))
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        require(
            sorted(z.namelist()) == ["browser.json", "imports.json", "pack.json", "rehearsal.json"],
            "members",
        )
        require(all(i.file_size < 16000000 for i in z.infolist()) and not z.testzip(), "inventory")
        return z.read("rehearsal.json")


def api(path, create=None, binary=False, *, finalize=False):
    if ENV.get("GITHUB_JOB") == "witness":
        require(create is None and not finalize, "read-only witness")
    # gh does read-only downloads including GitHub's signed artifact redirect.
    url = "repos/" + REPO + "/" + path
    if create is None:
        data = subprocess.check_output(["gh", "api", url], timeout=60)
        return data if binary else parse(data)

    # Never follow redirects or retry a write.
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *args):
            return None

    req = urllib.request.Request(
        "https://api.github.com/" + url,
        json.dumps(create).encode(),
        {"Authorization": "Bearer " + ENV["GH_TOKEN"], "Content-Type": "application/json"},
    )
    if finalize:
        require(path == "releases/" + ENV["DRAFT"] and create["draft"] is False and create["target_commitish"] == ENV["GITHUB_SHA"], "finalization only")
        req.method = "PATCH"
    with urllib.request.build_opener(NoRedirect).open(req, timeout=30) as res:
        require(res.status == (200 if finalize else 201), "create acknowledgement")
        return parse(res.read())


def event_check(event, run, op, sha, tree, rid, oid, wid):
    same(event, action="completed")
    same(event["repository"], id=RID, full_name=REPO)
    for row in [event["workflow_run"], run, op]:
        for field in ["head_repository", "repository"]:
            same(row[field], id=RID, full_name=REPO)
        same(row, head_sha=sha, head_branch="main", run_attempt=1)
        same(row["head_commit"], id=sha, tree_id=tree)
    for row in [event["workflow_run"], run]:
        same(
            row,
            id=rid,
            workflow_id=469846376,
            path=CI,
            event="push",
            status="completed",
            conclusion="success",
        )
    same(
        op,
        id=oid,
        workflow_id=wid,
        path=FLOW,
        event="workflow_run",
        status="in_progress",
        conclusion=None,
    )
    require(
        oid != rid and wid != 469846376 and all(type(i) is int and i > 0 for i in (oid, rid, wid)),
        "distinct operations",
    )


def timestamp(value):
    require(type(value) is str, "UTC timestamp")
    require(re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z", value), "timestamp")
    return datetime.datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp()


def canonical(setup):
    return json.dumps(setup, sort_keys=True, separators=(",", ":"))


def revision(row):
    same(row["author"], login="github-actions[bot]", id=41898282)
    require(timestamp(row["updated_at"]) >= timestamp(row["created_at"]) and row["node_id"], "revision")
    return digest(json.dumps([row["node_id"], row["created_at"], row["updated_at"]]).encode())


def proof(release):
    raw = Path("evidence/rehearsal.json").read_bytes()
    same(parse(raw), **source(), manifest=release.digest, prepared=True, decision="REVIEW",
         sha256=release.sha256, candidate=release.candidate, inventory=release.manifest["inventory"])
    return raw


def inspect(release):
    """Bind this operation to the exact successful main push CI run and artifact."""
    same(
        ENV,
        GITHUB_REPOSITORY=REPO,
        GITHUB_REPOSITORY_ID=str(RID),
        GITHUB_RUN_ATTEMPT="1",
        GITHUB_REF="refs/heads/main",
        GITHUB_EVENT_NAME="workflow_run",
        GITHUB_WORKFLOW_REF=REPO + "/" + FLOW + "@refs/heads/main",
    )
    sha = ENV["GITHUB_SHA"]
    tree = source()["tree"]
    same(source(), commit=sha)
    same(ENV, GITHUB_WORKFLOW_SHA=sha)
    event = parse(Path(ENV["GITHUB_EVENT_PATH"]).read_bytes())
    rid, oid = int(ENV["UPSTREAM"]), int(ENV["GITHUB_RUN_ID"])
    run = api(f"actions/runs/{rid}")
    op = api(f"actions/runs/{oid}")
    wf = api("actions/workflows/publish-vectors.yml")
    same(wf, id=469970703, path=FLOW, state="active")
    event_check(event, run, op, sha, tree, rid, oid, wf["id"])
    same(api("git/commits/" + sha)["tree"], sha=tree)
    now = time.time()
    require(
        now - 5400
        <= timestamp(run["created_at"])
        <= timestamp(run["updated_at"])
        <= timestamp(op["created_at"])
        <= now,
        "stale run",
    )
    jobs = api(f"actions/runs/{rid}/attempts/1/jobs")
    same(jobs, total_count=1)
    require([j["name"] for j in jobs["jobs"]] == ["vector-contract"], "jobs")
    (job,) = jobs["jobs"]
    same(job, run_id=rid, run_attempt=1, head_sha=sha, status="completed", conclusion="success")
    require(type(job["id"]) is int and job["id"] > 0, "contract job identity")
    last = timestamp(job["started_at"])
    contract_end = timestamp(job["completed_at"])
    require(
        timestamp(run["run_started_at"]) <= last <= contract_end <= timestamp(run["updated_at"]),
        "job interval",
    )
    number = 0
    for step in job["steps"]:
        same(step, status="completed", conclusion="success")
        require(
            number < step["number"]
            and last <= timestamp(step["started_at"]) <= timestamp(step["completed_at"]) <= contract_end,
            "execution",
        )
        last, number = timestamp(step["completed_at"]), step["number"]
    names = [s["name"] for s in job["steps"]]
    a, b = "Run npm test", "Run python3 -B tools/rehearse_release.py"
    require(names.count(a) == names.count(b) == 1 and names.index(a) < names.index(b), "checks")
    rehearsal_end = timestamp(job["steps"][names.index(b)]["completed_at"])
    artifacts = api(f"actions/runs/{rid}/artifacts")
    same(artifacts, total_count=1)
    require([m["name"] for m in artifacts["artifacts"]] == ["vector-evidence-" + sha], "artifacts")
    (meta,) = artifacts["artifacts"]
    same(
        meta["workflow_run"],
        id=rid,
        repository_id=RID,
        head_repository_id=RID,
        head_sha=sha,
        head_branch="main",
    )
    require(rehearsal_end <= timestamp(meta["created_at"]) <= contract_end, "artifact creation")
    require(timestamp(meta["expires_at"]) > now and 0 < meta["size_in_bytes"] < 8000000, "artifact")
    aid = meta["id"]
    data = archive(api(f"actions/artifacts/{aid}/zip", binary=True), meta)
    same(
        parse(data),
        commit=sha,
        tree=tree,
        publisher=digest(Path(FLOW).read_bytes()),
        workflow=digest(Path(CI).read_bytes()),
        manifest=release.digest,
        sha256=release.sha256,
        packed=release.packed,
        notes=digest(release.notes.read_bytes()),
        package=NAME,
        version=release.version,
        prepared=True,
    )
    binding = dict(
        ciJob=job["id"], contractId=run["workflow_id"], publisherId=wf["id"], attempt=1,
        source=sha,
        tree=tree,
        ci=rid,
        run=oid,
        artifact=aid,
        archive=meta["digest"],
        proof=digest(data),
        manifest=release.digest,
        sha256=release.sha256,
        package=NAME,
        version=release.version,
    )
    return data, canonical(binding)


def retention(rule, policy):
    same(
        rule,
        id=policy["id"],
        target="tag",
        enforcement="active",
        source=REPO,
        updated_at=policy["updated_at"],
        source_type="Repository",
    )
    patterns = rule["conditions"]["ref_name"]
    same(patterns, exclude=[])
    require(sorted(patterns["include"]) == sorted(PATTERNS), "tag patterns")
    # Reader tokens can lack the bypass list. Pin the admin-inspected revision.
    require(
        rule.get("bypass_actors", []) == []
        and {r["type"] for r in rule["rules"]} == {"deletion", "update"},
        "tag retention",
    )


def versions(package):
    return set(package.get("versions", {})) | (set(package.get("time", {})) - {"created", "modified"})


def published(package, release):
    """True only when the registry holds exactly the reviewed bytes for this version."""
    if release.version not in versions(package):
        return False
    row = package.get("versions", {}).get(release.version)
    require(row and row["dist"]["integrity"] == release.integrity, "conflicting registry version")
    return True


def audit_name(release):
    return release.mark.removesuffix("/publish") + "/verified"


def completion(binding, marker, tag, row, verified):
    require(spec.HEX.fullmatch(verified), "registry verification digest")
    return canonical(dict(binding=digest(binding.encode()), marker=marker, tag=tag,
                          release=row["id"], revision=revision(row), verified=verified))


def introduction(path):
    commits = spec.git("log", "--first-parent", "--diff-filter=A", "--format=%H", "HEAD",
                       "--", path).splitlines()
    require(len(commits) == 1, "missing or reused record")
    return commits[0]


def consumed_without_upload(prior, binding, marker, op):
    """A separate owner-merged recovery decision is required, even after a skipped upload."""
    path = f"contract/release-outcomes/{prior.version}.json"
    sha = introduction(path)
    expected = dict(outcome="CONSUMED_WITHOUT_UPLOAD", version=prior.version, marker=marker,
                    source=binding["source"], run=op["id"], manifest=prior.digest,
                    receipt=digest(canonical(binding).encode()))
    raw = Path(path).read_bytes()
    checked = None
    if op["id"] == legacy.RUN:
        same(op, id=legacy.RUN, run_attempt=1, head_sha=legacy.SOURCE, status="completed", conclusion="failure")
        same(binding, attempt=1, run=legacy.RUN, source=legacy.SOURCE, version="0.1.0")
        require(marker == legacy.MARKER and expected["receipt"] == legacy.BINDING, "legacy claim drift")
        checked = legacy.outcome(raw, prior, int(spec.git("show", "-s", "--format=%ct", sha)))
    else:
        require(raw == (canonical(expected) + "\n").encode(), "outcome drift")
    verify_recovery_merge(sha, path, raw, op, checked)
    require(not exact_ref(audit_name(prior)), "conflicting completed audit")


def verify_recovery_merge(sha, path, raw, op, checked=None):
    require(subprocess.check_output(["git", "show", sha + ":" + path]) == raw, "outcome drift")
    commit = api("commits/" + sha)
    same(commit, sha=sha)
    require(len(commit["parents"]) == 2 and len(commit["files"]) == 1, "recovery merge")
    same(commit["files"][0], filename=path, status="added")
    merged, = [pr for pr in api(f"commits/{sha}/pulls") if pr.get("merge_commit_sha") == sha]
    pr = api(f"pulls/{merged['number']}")
    same(pr, merged=True, merge_commit_sha=sha, changed_files=1)
    same(pr["merged_by"], login="Takazudo", id=128233)
    same(pr["base"], ref="main", sha=commit["parents"][0]["sha"])
    same(pr["base"]["repo"], id=RID, full_name=REPO)
    same(pr["head"], sha=commit["parents"][1]["sha"])
    require(timestamp(pr["merged_at"]) > timestamp(op["updated_at"]), "premature recovery")
    if checked is not None:
        require(timestamp(op["updated_at"]) < checked < timestamp(pr["merged_at"]), "inspection order")


def audit_prior(prior, row):
    from release_evidence import annotated, historical_runs, PUBLISHER
    sha = introduction(f"contract/releases/{prior.version}.json")
    require(subprocess.check_output(["git", "show", f"{sha}:contract/releases/{prior.version}.json"])
            == prior.raw, "altered prior manifest")
    policy = prior.manifest["policy"]
    marker, raw = annotated(api, prior.mark, sha, policy)
    binding = parse(raw)
    require(raw == canonical(binding), "noncanonical prior claim")
    commit = api("commits/" + sha)
    tree = spec.git("rev-parse", sha + "^{tree}")
    same(binding, source=sha, tree=tree, publisherId=PUBLISHER, contractId=469846376, attempt=1,
         package=NAME, version=prior.version,
         manifest=prior.digest, sha256=prior.sha256)
    require(spec.HEX.fullmatch(binding["proof"]) and
            re.fullmatch(r"sha256:[0-9a-f]{64}", binding["archive"]), "prior proof")
    expected = verify_merge_owner(commit, sha, prior, tree)
    require(canonical(expected) == canonical(binding["admission"]), "stale prior admission")
    op = historical_runs(api, prior, binding, row is not None)
    tag, tag_binding = annotated(api, prior.tag, sha, policy)
    require(tag_binding == raw, "mismatched predecessor tag")
    if prior.version == "0.1.0":
        require(row is None and op["id"] == legacy.RUN and marker == legacy.MARKER
                and tag == legacy.TAG, "wrong legacy objects")
        # Only these two pre-submit jobs can see unpublished drafts.
        require(ENV["GITHUB_JOB"] in ("prepare", "claim", "witness", "submit"), "unexpected job")
        if ENV["GITHUB_JOB"] in ("claim", "witness"):
            legacy.draft(api, prior)
    if row is None:
        consumed_without_upload(prior, binding, marker, op)
        return
    _, audit = annotated(api, audit_name(prior), sha, policy)
    public = api("releases/tags/" + prior.tag)
    same(public, tag_name=prior.tag, target_commitish=sha, draft=False, prerelease=False,
         name=prior.title, body=prior.notes.read_text(), assets=[])
    published_at(public)
    if prior.version == "0.1.2":
        import release_012
        release_012.publication(marker, tag, public, parse(audit)["verified"])
    else:
        require(timestamp(public["published_at"]) <= timestamp(op["updated_at"]), "late publication")
    require(completion(raw, marker, tag, public, parse(audit)["verified"]) == audit, "prior audit")
    # Re-fetch exact bytes and verify signed provenance against the original operation.
    import vectors_registry as registry
    verified = registry.audit_version(row, raw, prior, sha, str(op["id"]), verify=True)
    require(verified[1] == parse(audit)["verified"], "registry audit changed")


def registration_document(package, release):
    """Check the unpublished registry snapshot without running privileged audits."""
    same(package, name=NAME)
    require(any(m["name"] == "takazudo" for m in package["maintainers"]), "scope maintainer")
    require(isinstance(package.get("time"), dict) and isinstance(package.get("versions"), dict),
            "registry history")
    chain = {r.version: r for r in spec.manifests()}
    for version in versions(package):
        row = package["versions"][version]
        same(row, name=NAME, version=version)
        if version == "0.0.0-stage":
            require(not row.get("deprecated"), "deprecated reservation")
        else:
            require(version in chain and not row.get("stub"), "unknown registry version")
            same(row["dist"], integrity=chain[version].integrity)

    seen = versions(package)
    require(
        isinstance(package["versions"], dict)
        and release.version not in seen
        and release.version not in package["dist-tags"].values(),
        "already used",
    )
    require(all(spec.loose(v) < spec.core(release.version) for v in seen), "version order")
    if release.previous == "0.1.0":
        require(release.version == "0.1.1" and digest(canonical(package).encode()) == legacy.STAGE,
                "unqualified first successor")
    if release.previous == "0.1.1":
        require(release.version == "0.1.2" and digest(canonical(package).encode()) == legacy.STAGE,
                "unqualified preclaim successor")
    return seen


def waiting_document(package, release):
    """Validate propagation reads without replaying privileged pre-submit audits."""
    seen = registration_document(package, release)
    # The submit gate already audited the complete chain. Compare this read
    # against that same checkout, including any later consumed releases.
    expected = set()
    for prior in spec.manifests():
        version = prior.version
        if spec.core(version) >= spec.core(release.version) or version in ("0.1.0", "0.1.1"):
            continue
        if not Path(f"contract/release-outcomes/{version}.json").is_file():
            expected.add(version)
    require(seen - {"0.0.0-stage"} == expected, "unexpected predecessor history")
    registration_state(package, release, seen, max(expected, key=spec.core, default=None))


def registration(package, release):
    seen = registration_document(package, release)
    registration_state(package, release, seen, predecessor(package, release))


def registration_state(package, release, seen, published_):
    if published_:
        require(package["dist-tags"] == {"latest": published_}, "latest predecessor")
    else:
        require(set(seen) == {"0.0.0-stage"} and
                package["dist-tags"] in ({}, {"latest": "0.0.0-stage"}), "unexpected reservation")
        # Pin the owner's separately inspected npm response, never infer authorization from a stub.
        require(digest(canonical(package).encode()) == tag_policy()["stageSha256"], "unreviewed reservation")
    # The packed version differs per release, so compare the private catalog:
    # a catalog already published under an ancestor is never a new release.
    if published_ is not None:
        chain = {r.version: r for r in spec.manifests()}
        require(all(chain[v].candidate != release.candidate for v in versions(package) if v in chain),
                "catalog already published")


def predecessor(package, release):
    """Newest published ancestor. Skipped ancestors must be absent and claimed."""
    chain = {r.version: r for r in spec.manifests()}
    successor, version = release.version, release.previous
    newest = None
    while version is not None:
        require(version in chain, "unclaimed predecessor")
        prior = chain[version]
        if version == "0.1.1":
            import preclaim_review
            require(version not in versions(package) and version not in package["dist-tags"].values(),
                    "unexpected 0.1.1 history")
            preclaim_review.audit(prior, successor)
        elif version in package["versions"]:
            audit_prior(prior, package["versions"][version])
            newest = newest or version
        else:
            require(version not in versions(package), "conflicting predecessor history")
            if version == "0.1.0":
                require(successor == "0.1.1", "wrong recovery successor")
            audit_prior(prior, None)
        successor, version = version, prior.previous
    return newest


def exact_ref(name):
    """Exact tag lookup; matching-refs is a prefix match."""
    ref = "refs/tags/" + name
    return [row for row in api("git/matching-refs/tags/" + name) if row["ref"] == ref]


def all_releases():
    rows, page = [], 1
    while True:
        batch = api(f"releases?per_page=100&page={page}")
        require(isinstance(batch, list) and page <= 100, "release listing")
        rows += batch
        if len(batch) < 100:
            return rows
        page += 1


def release_intent(commit, sha, release):
    """Only the reviewed release PR merge adding this manifest can publish."""
    same(commit, sha=sha)
    if len(commit.get("parents", [])) != 2:
        return False
    require(commit["parents"][0]["sha"] == release.manifest["base"], "wrong release base")
    files = commit.get("files", [])
    return len(files) == 3 and {f["filename"]: f["status"] for f in files} == {
        "CHANGELOG.md": "modified" if release.previous else "added",
        f"contract/releases/{release.version}.json": "added",
        f"notes/{release.version}.md": "added",
    }


def verify_merge_owner(commit, sha, release, tree):
    from release_evidence import admission
    require(release_intent(commit, sha, release), "not a release merge")
    pulls = api(f"commits/{sha}/pulls")
    matches = [pr for pr in pulls if pr["base"]["ref"] == "main"
               and pr.get("merge_commit_sha") == sha and pr.get("merged_at")]
    require(len(matches) == 1, "exact merged release PR")
    pr = api(f"pulls/{matches[0]['number']}")
    same(pr, merged=True, merge_commit_sha=sha)
    same(pr["base"], ref="main")
    same(pr["base"]["repo"], full_name=REPO, id=RID)
    same(pr["head"], sha=commit["parents"][1]["sha"])
    same(pr["merged_by"], login="Takazudo", id=128233)
    same(pr["head"]["repo"], full_name=REPO, id=RID)
    same(pr, changed_files=3)
    head = pr["head"]["sha"]
    same(api("git/commits/" + head)["tree"], sha=tree)
    return admission(api, pr, tree, release)


def accepted(release, binding):
    data = parse(binding)
    sha = ENV["GITHUB_SHA"]
    same(data, source=sha, tree=source()["tree"])
    current = verify_merge_owner(api("commits/" + sha), sha, release, data["tree"])
    require(canonical(current) == canonical(data["admission"]), "changed admission")


def bound_inspection(release):
    from release_evidence import reviewed_proof
    proof_bytes, raw = inspect(release)
    result = parse(raw)
    sha = result["source"]
    result["admission"] = verify_merge_owner(api("commits/" + sha), sha, release, result["tree"])
    review = result["admission"]
    require(reviewed_proof(proof_bytes, review["head"]) == review["rehearsal"],
            "independent rehearsal differs from main")
    return proof_bytes, canonical(result)


def tag_policy():
    policy = parse(TAG_POLICY.read_bytes())
    require(spec.HEX.fullmatch(policy["stageSha256"]), "stage reservation pin")
    require(not TAG_POLICY.is_symlink() and set(policy) == {"id", "updated_at", "stageSha256"}, "tag policy fields")
    require(type(policy["id"]) is int and policy["id"] > 0, "ruleset ID")
    timestamp(policy["updated_at"])
    return policy


def package_document():
    with urllib.request.urlopen(REGISTRY, timeout=20) as r:
        require(r.status == 200 and r.url == REGISTRY, "registry")
        return parse(r.read())


def frozen_history(package, release):
    """Recheck each public snapshot, including the last one before finalization."""
    same(package, name=NAME)
    require(all(isinstance(package.get(key), dict) for key in ("versions", "time", "dist-tags")),
            "registry history")
    seen = versions(package) | set(package["dist-tags"].values())
    for version in ("0.1.0", "0.1.1"):
        if spec.core(release.version) > spec.core(version):
            require(version not in seen, "frozen registry history")


def ready(release, binding, after=False):
    accepted(release, binding)
    policy = tag_policy()
    retention(api(f"rulesets/{policy['id']}"), policy)
    if after:
        package = package_document()
        frozen_history(package, release)
        if ENV["GITHUB_JOB"] == "finalize" or release.version in package["versions"]:
            require(published(package, release) and package["dist-tags"] == {"latest": release.version},
                    "publication changed before finalization")
        else:
            waiting_document(package, release)
        if spec.core(release.version) >= (0, 1, 2):
            import preclaim_review
            prior, = [r for r in spec.manifests() if r.version == "0.1.1"]
            preclaim_review.after_submission(prior)
    else:
        registration(package_document(), release)
    branch = api("branches/main")
    same(branch, protected=True)
    checks = branch["protection"]["required_status_checks"]
    same(checks, enforcement_level="everyone")
    (check,) = [x for x in checks["checks"] if x["context"] == "vector-contract"]
    same(check, app_id=15368)
    same(branch["commit"], sha=ENV["GITHUB_SHA"])


def tag_message(binding):
    return canonical(dict(binding=binding, tagPolicySha256=digest(TAG_POLICY.read_bytes())))


def verify_tag(name, oid, binding):
    message = tag_message(binding)
    require(re.fullmatch("[a-f0-9]{40}", oid), "tag object")
    ref = api("git/ref/tags/" + name)
    same(ref, ref="refs/tags/" + name)
    same(ref["object"], type="tag", sha=oid)
    tag = api("git/tags/" + oid)
    same(tag, sha=oid, tag=name)
    require(tag["message"] in (message, message + "\n"), "tag message")
    same(tag["object"], type="commit", sha=ENV["GITHUB_SHA"])


def create_tag(name, binding):
    obj = api(
        "git/tags", dict(tag=name, message=tag_message(binding), object=ENV["GITHUB_SHA"], type="commit")
    )
    oid = obj["sha"]
    ref = "refs/tags/" + name
    created = api("git/refs", dict(ref=ref, sha=oid))
    same(created, ref=ref)
    same(created["object"], sha=oid, type="tag")
    verify_tag(name, oid, binding)
    return oid


def draft_digest(binding, draft_id, release, rev):
    return digest(
        json.dumps(
            [binding, draft_id, rev, ENV["GITHUB_SHA"], release.tag, release.title, release.notes.read_text(), True, False, []]
        ).encode()
    )


def fields(release, draft):
    return dict(tag_name=release.tag, target_commitish=ENV["GITHUB_SHA"], name=release.title,
                body=release.notes.read_text(), draft=draft, prerelease=False)


def listed(release, ident, *, target=None):
    rows = [row for row in all_releases() if row["tag_name"] == release.tag
            or row["name"] == release.title or row["id"] == ident
            or (target is not None and row["target_commitish"] == target)]
    require(len(rows) <= 1, "duplicate release")
    return rows[0] if rows else None


def snapshot(row):
    return {k: row[k] for k in ("id", "node_id", "name", "tag_name", "target_commitish",
            "draft", "prerelease", "body", "created_at", "updated_at", "published_at", "assets")}


def compare(row, expected):
    same(row, **snapshot(expected))
    require(revision(row) == revision(expected), "revision changed")


def confirm(release, expected):
    ident = expected["id"]
    row = listed(release, ident)
    require(row is not None, "missing draft")
    compare(row, expected)
    same(api("branches/main")["commit"], sha=ENV["GITHUB_SHA"])
    compare(api(f"releases/{ident}"), expected)


def write_release(release, binding, tag, previous=None):
    draft = previous is None
    data = fields(release, draft)
    verify_tag(release.tag, tag, binding)
    if previous is not None:
        confirm(release, previous)
        result = api("releases/" + str(previous["id"]), data, finalize=True)
        same(result, id=previous["id"], node_id=previous["node_id"], created_at=previous["created_at"])
        require(timestamp(result["updated_at"]) >= timestamp(previous["updated_at"]), "older release")
    else:
        result = api("releases", data)
    ident = result["id"]
    require(type(ident) is int and ident > 0, "release id")
    same(result, assets=[], **data)
    require((result["published_at"] is None) == draft, "publication state")
    revision(result)
    if not draft:
        published_at(result)
    for delay in (0, .25, .75, 1.5, 3):
        if delay:
            time.sleep(delay)
        compare(api(f"releases/{ident}"), result)
        row = listed(release, ident)
        if row is None:
            continue
        if previous is not None and snapshot(row) == snapshot(previous):
            compare(row, previous)
            continue
        compare(row, result)
        verify_tag(release.tag, tag, binding)
        confirm(release, result)
        return result
    raise TimeoutError("release listing did not converge; never retry the write")


def claim(binding, release):
    for name in [release.mark, release.tag, audit_name(release)]:
        require(not exact_ref(name), "existing tag")
    require(listed(release, None) is None, "existing release")
    ready(release, binding)
    marker = create_tag(release.mark, binding)
    tag = create_tag(release.tag, binding)
    result = write_release(release, binding, tag)
    rev = revision(result)
    output("revision", rev)
    output("draftproof", draft_digest(binding, result["id"], release, rev))
    output("marker", marker)
    output("tag", tag)
    output("draft", str(result["id"]))


def rebuild(release):
    # Run only the fixed pack chain without GitHub or OIDC environment variables.
    from test_package import pack

    private = Path("evidence/candidate.tgz")
    private.parent.mkdir(exist_ok=True)
    private.write_bytes(pack(Path("dist"), False)[0])
    with tempfile.TemporaryDirectory() as tmp:
        from rehearse_release import measure
        path = stable(Path(tmp), private, release)
        require(all(release.manifest[k] == v for k, v in measure(path).items()), "rebuild mismatch")
        raw = path.read_bytes()
        if release.prepared:
            require(len(raw) == release.packed and digest(raw) == release.sha256, "submit pack")
        with open("evidence/submit.tgz", "xb") as f:
            f.write(raw)


def witness(binding, release):
    from release_evidence import active_readiness, current_jobs
    same(ENV, GITHUB_JOB="witness")
    require(active_readiness(current_jobs(api, int(ENV["GITHUB_RUN_ID"]), ENV["GITHUB_SHA"])["submit"])
            is not None, "missing active readiness")
    ready(release, binding)
    verify_tag(release.mark, ENV["MARKER"], binding)
    verify_tag(release.tag, ENV["TAG_OBJECT"], binding)
    draft_id = int(ENV["DRAFT"])
    same(ENV, DRAFT_PROOF=draft_digest(binding, draft_id, release, ENV["REVISION"]))
    row = api(f"releases/{draft_id}")
    check_release(row, False, release)
    require(api(f"releases/{draft_id}/assets") == [], "draft assets")
    confirm(release, row)


def submit(binding, release):
    from release_evidence import upload_witness
    same(ENV, GITHUB_JOB="submit", GITHUB_RUN_ATTEMPT="1")
    verify_tag(release.mark, ENV["MARKER"], binding)
    verify_tag(release.tag, ENV["TAG_OBJECT"], binding)
    draft_id = int(ENV["DRAFT"])
    same(ENV, DRAFT_PROOF=draft_digest(binding, draft_id, release, ENV["REVISION"]))
    ready(release, binding)
    path = Path("evidence/submit.tgz")
    require(digest(path.read_bytes()) == release.sha256, "submission digest")
    require(all(ENV.get(k) for k in ("ACTIONS_ID_TOKEN_REQUEST_TOKEN", "ACTIONS_ID_TOKEN_REQUEST_URL")),
            "OIDC required")
    env = {
        k: v
        for k, v in ENV.items()
        if k in ("PATH", "HOME", "CI", "RUNNER_ENVIRONMENT", "RUNNER_OS",
                 "ACTIONS_ID_TOKEN_REQUEST_TOKEN", "ACTIONS_ID_TOKEN_REQUEST_URL",
                 "GITHUB_ACTIONS", "GITHUB_WORKFLOW_REF", "GITHUB_REPOSITORY",
                 "GITHUB_SERVER_URL", "GITHUB_EVENT_NAME", "GITHUB_REPOSITORY_ID",
                 "GITHUB_REPOSITORY_OWNER_ID", "GITHUB_REF", "GITHUB_SHA",
                 "GITHUB_RUN_ID", "GITHUB_RUN_ATTEMPT")
    }
    env.update(
        NPM_CONFIG_USERCONFIG="/dev/null",
        NPM_CONFIG_GLOBALCONFIG="/dev/null.disabled",
        NPM_CONFIG_FETCH_RETRIES="0",
    )
    require(subprocess.check_output(["npm", "--version"], env=env).strip() == b"11.9.0", "npm version")
    observed = upload_witness(api, int(ENV["GITHUB_RUN_ID"]), ENV["GITHUB_SHA"])
    same(api("branches/main")["commit"], sha=ENV["GITHUB_SHA"])
    require(0 <= time.time() - observed <= 90, "expired witness")
    subprocess.run(
        [
            "npm",
            "publish",
            str(path.resolve()),
            "--ignore-scripts",
            "--access",
            "public",
            "--tag",
            "latest",
            "--provenance",
            "--registry=https://registry.npmjs.org/",
        ],
        env=env,
        check=True,
    )


def published_at(row):
    require(timestamp(row["created_at"]) <= timestamp(row["published_at"])
            <= timestamp(row["updated_at"]) <= time.time(), "publication timestamp")


def check_release(row, published_, release):
    same(
        row,
        id=int(ENV["DRAFT"]),
        tag_name=release.tag,
        target_commitish=ENV["GITHUB_SHA"],
        name=release.title,
        body=release.notes.read_text(),
        draft=not published_,
        prerelease=False,
        assets=[],
    )
    if published_:
        published_at(row)
        revision(row)
    else:
        same(row, published_at=None)
        same(ENV, REVISION=revision(row))


def finish(binding, mode, release):
    import vectors_registry as registry

    same(ENV, DRAFT_PROOF=draft_digest(binding, int(ENV["DRAFT"]), release, ENV["REVISION"]))
    if mode == "verify":
        verify_tag(release.mark, ENV["MARKER"], binding)
        verify_tag(release.tag, ENV["TAG_OBJECT"], binding)
        ready(release, binding, after=True)
        raw, result = registry.wait_for_registry(binding, release)
        ENV.pop("GH_TOKEN", None)
        registry.installed(raw, release)
        output("verified", result)
        return
    _, result = registry.registry(binding, release)
    same(ENV, VERIFIED=result)
    ready(release, binding, after=True)
    verify_tag(release.mark, ENV["MARKER"], binding)
    verify_tag(release.tag, ENV["TAG_OBJECT"], binding)
    path = "releases/" + str(int(ENV["DRAFT"]))
    row = api(path)
    check_release(row, False, release)
    require(api(path + "/assets") == [], "unexpected release assets")
    result = write_release(release, binding, ENV["TAG_OBJECT"], previous=row)
    compare(api("releases/tags/" + release.tag), result)
    create_tag(audit_name(release), completion(binding, ENV["MARKER"], ENV["TAG_OBJECT"],
                                               result, ENV["VERIFIED"]))


def held(release):
    """True when this tree has nothing to release. Registry errors and conflicts raise."""
    if not release or not release.prepared:
        print("HOLD: no reviewed manifest pins this catalog; see RELEASE.md")
        return True
    if published(package_document(), release):
        print("HOLD: " + release.title + " is already published with the reviewed bytes")
        return True
    return False


def prepare(release):
    if held(release):
        return
    sha = ENV["GITHUB_SHA"]
    commit = api(f"commits/{sha}")
    if not release_intent(commit, sha, release):
        print("HOLD: this main commit did not merge the matching release manifest and notes")
        return
    data, binding = bound_inspection(release)
    require(data == proof(release), "independent reports")
    output("binding", digest(binding.encode()))
    ready(release, binding)
    output("ready", "1")


def main(mode):
    source()
    release = spec.target()
    if mode == "admission":
        from release_evidence import admission
        pr = api(f"pulls/{int(sys.argv[2])}")
        same(pr, state="open", merged=False)
        same(pr["head"], sha=source()["commit"])
        require(release and release.prepared, "no candidate")
        print(admission(api, pr, source()["tree"], release, preview=True))
        return
    if mode in ("synchronize", "await-witness"):
        from release_evidence import rendezvous
        waiting = mode == "synchronize"
        same(ENV, GITHUB_JOB="witness" if waiting else "submit", GITHUB_RUN_ATTEMPT="1")
        rendezvous(api, int(ENV["GITHUB_RUN_ID"]), ENV["GITHUB_SHA"], waiting)
        return
    if mode == "status":
        rows = spec.manifests()
        print(canonical(dict(**source(), previous=rows[-1].version if rows else None,
                             decision="REVIEW" if release else "HOLD")))
        return
    if mode == "rebuild":
        require(release and release.prepared, "unprepared release")
        rebuild(release)
        return

    if mode == "gate":
        if not held(release):
            output("candidate", "1")
        return
    if mode == "prepare":
        prepare(release)
        return
    require(release and release.prepared, "unprepared release")
    data, binding = bound_inspection(release)
    same(ENV, BINDING=digest(binding.encode()))
    if mode == "claim":
        claim(binding, release)
    elif mode in ("verify", "finalize"):
        finish(binding, mode, release)
    elif mode == "witness":
        witness(binding, release)
    elif mode == "submit":
        submit(binding, release)
    else:
        raise ValueError("operation")


if __name__ == "__main__":
    main(sys.argv[1])
