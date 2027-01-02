"""Read-only proof for the single 0.1.3 failure before npm invocation."""
import release_010 as legacy
from release import digest, require

SOURCE = "95436ff73be6df4abc80646a9141e7498da5ffa8"
RUN = 53255019053
SUBMIT = 164923716914
BINDING = "9ec0119b33337f352a77b0bf085ca6ea28f88aff740113de97afcf9561f28880"
HISTORY = "0b667afef62cb7a202c695cd045819a65c88bb0503b14baf8c40b7ec73715eca"
# release_010.trace joins the timestamped traceback through runner exit without a final LF.
# vectors_release.py:784 failed in upload_witness before the only publish call at 787.
TRACE = "0a6fdc39509879ddf13ea4cfc31eb6104a18dae26d06a034d90b2d5396fefd94"
MARKER = "0c2739e1543a8eeb5ab0cfc716954ab1ce427187"
TAG = "9b682abed01fa5c49ee509ee81627b8704c41ed1"
DRAFT = 507287511
REVISION = "324b7b8e73ba66812e9b318a698be7cbc0a0d94d628af8162e6b29d4c2e9c2cc"


def failure(prior, binding, uploaded, op, steps):
    from release_012 import fingerprint
    from vectors_release import canonical, same

    require(not uploaded and prior.version == "0.1.3", "frozen 0.1.3")
    same(op, id=RUN, run_attempt=1, head_sha=SOURCE, status="completed", conclusion="failure")
    same(binding, source=SOURCE, run=RUN, attempt=1, version=prior.version)
    require(digest(canonical(binding).encode()) == BINDING, "frozen claim drift")
    require(fingerprint(op, steps) == HISTORY, "frozen operation drift")
    legacy.verified_traces(frozen_013=True)


def draft(get, prior):
    legacy.check_draft(get, prior, "v0.1.3", DRAFT, SOURCE, REVISION)


def local_decision(prior, successor, base):
    """The signed-in queue check stays private. Only the owner-merged outcome is public."""
    import subprocess
    from vectors_release import canonical

    require(prior.version == "0.1.3" and successor == "0.1.4", "wrong frozen successor")
    expected = dict(outcome="CONSUMED_WITHOUT_UPLOAD", version=prior.version, marker=MARKER,
                    source=SOURCE, run=RUN, manifest=prior.digest, receipt=BINDING)
    path = "contract/release-outcomes/0.1.3.json"
    raw = subprocess.check_output(["git", "show", base + ":" + path])
    require(raw == (canonical(expected) + "\n").encode(), "missing or changed recovery decision")
