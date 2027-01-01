"""Version-aware public registry checks. Read-only: fetches, verifies and installs."""

import base64
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import time
import urllib.error
import urllib.request

from release import inventory, parse, digest, require

ROOT = "https://registry.npmjs.org/"
PACKAGE = "@takazudo%2fzudo-vectors"
DOCUMENT = ROOT + PACKAGE
SLSA = "https://slsa.dev/provenance/v1"


def fetch(url):
    with urllib.request.urlopen(url, timeout=25) as res:
        require(res.url == url and res.status == 200, "registry response")
        data = res.read(64000000)
        require(0 < len(data) < 64000000, "registry size")
        return data


def tarball(version):
    return ROOT + "@takazudo/zudo-vectors/-/zudo-vectors-" + version + ".tgz"


def attest(version):
    return ROOT + "-/npm/v1/attestations/" + PACKAGE + "@" + version


def metadata(package, raw, release):
    from vectors_release import same, NAME

    require(len(raw) == release.packed and digest(raw) == release.sha256, "public package bytes")
    same(package, name=NAME)
    require(package["dist-tags"].get("latest") == release.version, "latest")
    version = package["versions"][release.version]
    same(version, name=NAME, version=release.version)
    require(not version.get("stub"), "stub")
    sha = hashlib.sha512(raw).digest()
    integrity = "sha512-" + base64.b64encode(sha).decode()
    require(integrity == release.integrity, "manifest integrity")
    same(
        version["dist"],
        tarball=tarball(release.version),
        integrity=integrity,
        shasum=hashlib.sha1(raw).hexdigest(),
    )
    info = version["dist"]["attestations"]
    same(info, url=attest(release.version))
    same(info["provenance"], predicateType=SLSA)
    return sha.hex()


def claims(sha, run, archive, version):
    from vectors_release import FLOW, REPO, RID

    repo = "https://github.com/" + REPO
    ref = "refs/heads/main"
    workflow = repo + "/" + FLOW + "@" + ref
    invocation = f"{repo}/actions/runs/{run}/attempts/1"
    github = dict(event_name="workflow_run", repository_id=str(RID), repository_owner_id="128233")
    build = dict(
        buildType="https://slsa-framework.github.io/github-actions-buildtypes/workflow/v1",
        externalParameters=dict(workflow=dict(ref=ref, repository=repo, path=FLOW)),
        internalParameters=dict(github=github),
        resolvedDependencies=[dict(uri="git+" + repo + "@" + ref, digest=dict(gitCommit=sha))],
    )
    details = dict(
        builder=dict(id="https://github.com/actions/runner/github-hosted"),
        metadata=dict(invocationId=invocation),
    )
    statement = dict(
        _type="https://in-toto.io/Statement/v1",
        predicateType=SLSA,
        subject=[
            dict(name="pkg:npm/%40takazudo/zudo-vectors@" + version, digest=dict(sha512=archive))
        ],
        predicate=dict(buildDefinition=build, runDetails=details),
    )
    return statement, {
        9: workflow,
        10: sha,
        11: "github-hosted",
        12: repo,
        13: sha,
        14: ref,
        15: str(RID),
        17: "128233",
        18: workflow,
        19: sha,
        20: "workflow_run",
        21: invocation,
        22: "public",
    }


def provenance(bundle, sha, run, archive, version, integrity, signatures):
    statement, extensions = claims(sha, run, archive, version)
    env = bundle["dsseEnvelope"]
    require(
        env["payloadType"] == "application/vnd.in-toto+json"
        and parse(base64.b64decode(env["payload"], validate=True)) == statement,
        "wrong provenance",
    )
    with tempfile.TemporaryDirectory() as cache:
        subprocess.run(
            ["node", "tools/npm-provenance.js", shutil.which("npm"), cache],
            input=json.dumps(dict(bundle=bundle, extensions=extensions, version=version, integrity=integrity, signatures=signatures)).encode(),
            check=True,
            env={k: os.environ[k] for k in ("PATH", "HOME")},
        )


class RegistryPending(ValueError):
    """Exact submitted version is not yet publicly visible."""


def public_resource(url):
    try:
        return fetch(url)
    except urllib.error.HTTPError as error:
        error.close()
        if error.code == 404 and error.url == url:
            raise RegistryPending("registry resource returned HTTP 404: " + url) from error
        raise


def registry(binding, release, verify=False):
    package = parse(fetch(DOCUMENT))
    from vectors_release import frozen_history, spec, versions, waiting_document

    frozen_history(package, release)
    require(all(spec.loose(v) <= spec.core(release.version) for v in versions(package)), "unexpected registry version")
    if release.version not in package["versions"]:
        require(release.version not in versions(package), "conflicting registry history")
        waiting_document(package, release)
        # Asking for the archive before npm lists it can leave a cached 404 behind.
        raise RegistryPending("version metadata not visible yet")
    require(package["dist-tags"] == {"latest": release.version}, "published tags")
    return audit_version(package["versions"][release.version], binding, release,
                         os.environ["GITHUB_SHA"], os.environ["GITHUB_RUN_ID"], verify)


def audit_version(row, binding, release, sha, run, verify):
    from vectors_release import NAME, same
    package = {"name": NAME, "dist-tags": {"latest": release.version}, "versions": {release.version: row}}
    same(row, name=NAME, version=release.version)
    require(not row.get("stub"), "stub")
    same(row["dist"], integrity=release.integrity, tarball=tarball(release.version))
    raw = public_resource(tarball(release.version))
    require(len(raw) == release.packed and digest(raw) == release.sha256, "public package bytes")
    archive = metadata(package, raw, release)
    attestations = parse(public_resource(attest(release.version)))["attestations"]
    (bundle,) = [a["bundle"] for a in attestations if a["predicateType"] == SLSA]
    signatures = row["dist"]["signatures"]
    require(signatures, "unsigned registry version")
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "registry.tgz"
        path.write_bytes(raw)
        from rehearse_release import measure
        require(all(release.manifest[k] == v for k, v in measure(path).items()), "download drift")
        _, pkg = inventory(path)
        for key in ("name", "version", "repository", "dependencies", "description", "license",
                    "homepage", "bugs", "exports", "imports", "type", "sideEffects", "keywords"):
            same(row, **{key: pkg[key]})
        require(not row.get("private") and not row.get("scripts"), "unexpected registry metadata")
    if verify:
        provenance(bundle, sha, run, archive,
                   release.version, release.integrity, signatures)
    return raw, digest(json.dumps([binding, archive, bundle, signatures], sort_keys=True).encode())


def wait_for_registry(binding, release, budget=1200, clock=time.monotonic, sleep=time.sleep):
    """Poll only verification reads, never submission or a finalization write."""
    end = clock() + budget
    delay = 5
    while True:
        try:
            return registry(binding, release, verify=True)
        except RegistryPending as error:
            remaining = end - clock()
            if remaining <= 0:
                raise TimeoutError("npm registry visibility timed out; do not republish or rerun") from error
            remaining_delay = min(delay, remaining)
            if remaining_delay == remaining:
                sleep(remaining_delay)
                raise TimeoutError("npm registry visibility timed out; do not republish or rerun") from error
            sleep(remaining_delay)
            delay = min(delay * 2, 60)


def installed(raw, release):
    from rehearse_release import consumer, stable
    from test_package import pack

    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        private = root / "baseline"
        private.write_bytes(pack(Path("dist"), False)[0])
        path = stable(root, private, release)
        require(path.read_bytes() == raw, "reproduced registry tarball")
        consumer(root, path, release.version)
