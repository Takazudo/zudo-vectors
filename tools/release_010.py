"""Read-only evidence for the one legacy combined-step failure. No replay path."""
import re
import time

from release import NAME, digest, parse, require

SOURCE = "5fa8f5111bf27001a9893672ba449700a6a10b6b"
RUN = 53023375302
BINDING = "47062482436b03031526fb06573705e0614f101919addde60e69366e4a4fcb53"
MARKER = "b80e1047e35c0b6b0ff2ebdb1393af9853e571fc"
TAG = "c92175babd11c49f0aba89828eee087ac5b31b2c"
DRAFT = 505750020
REVISION = "05191561359da5b8ff72ad3c7d14d5c8a926a385997c2cfade7d674eb6293af8"
STAGE = "8ec19ca87fb9c1ad1ecb7ef90e70c4e344e6d7e23e5afc42703e573dbde2aaee"
# All seven attempt-1 jobs, including every step and timestamp, keyed by job name.
JOBS = "890386fc90ece5d1d6f3676eae37e9c137fd2b881553c66fa816fe31c91a0ce2"
FIELDS = ("id", "name", "steps", "status", "started_at", "completed_at", "run_id",
          "run_attempt", "head_sha", "conclusion")
# Timestamped traceback through runner exit. Witness failed at active_upload:178.
# Submit exited at rendezvous:696 before the sole subprocess invocation at 699.
TRACES = {
    164184569043: "8d1059b1e65c1705f1884c119708a296bc4d401ca72223a1b0bf3c9384c6827a",
    164184569085: "68d64459aa925c5842bacec68dcbb66381abfd185c32261f62f155b809c92dcb",
}


def outcome(raw, prior, merged_at):
    """Validate the owner statement, never infer private queue state from the public stub."""
    from vectors_release import canonical, timestamp
    doc = parse(raw)
    pending = doc.get("pendingSubmission") if type(doc) is dict else None
    require(type(pending) is dict, "missing reservation inspection")
    inspected = pending.get("ownerInspectedAt")
    require(type(inspected) is str and re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z", inspected),
            "owner inspection UTC seconds")
    checked = timestamp(inspected)
    require(timestamp("2026-12-31T19:21:16Z") < checked < merged_at and checked <= time.time(),
            "inspection outside recovery window")
    # The authenticated UI reports the staging minute, not seconds.
    approved = dict(status="ONLY_IDENTIFIED_RESERVATION", package=NAME, version="0.0.1",
                    sha1="8c8ec9341d83c4bfa27783a28aecb73baced44d7", stagedAt="2026-12-27T10:40Z",
                    ownerInspectedAt=inspected, otherPending=0)
    expected = dict(outcome="CONSUMED_WITHOUT_UPLOAD", version="0.1.0", marker=MARKER,
                    source=SOURCE, run=RUN, manifest=prior.digest, receipt=BINDING,
                    pendingSubmission=approved, draft=DRAFT, revision=REVISION)
    # Byte equality also excludes false, -0 and 0.0 in place of the integer zero.
    require(prior.version == "0.1.0" and raw == (canonical(expected) + "\n").encode(),
            "wrong recovery decision")
    return checked


def trace(raw):
    lines = raw.decode("utf-8-sig").splitlines()
    start, = [i for i, line in enumerate(lines) if line.endswith("Traceback (most recent call last):")]
    end, = [i for i, line in enumerate(lines) if "##[error]Process completed with exit code" in line]
    require(start < end, "incomplete historical trace")
    return digest("\n".join(lines[start:end + 1]).encode())


def failure(get, binding, op, jobs):
    from vectors_release import canonical, same
    same(op, id=RUN, run_attempt=1, head_sha=SOURCE, status="completed", conclusion="failure")
    same(binding, source=SOURCE, run=RUN, attempt=1, version="0.1.0")
    require(digest(canonical(binding).encode()) == BINDING, "legacy claim changed")
    selected = {name: {key: job[key] for key in FIELDS} for name, job in jobs.items()}
    require(digest(canonical(selected).encode()) == JOBS, "legacy job history changed")
    for ident, expected in TRACES.items():
        require(trace(get(f"actions/jobs/{ident}/logs", binary=True)) == expected,
                "unverified legacy failure")


def draft(get, prior):
    from vectors_release import compare, listed, revision, same
    row = get(f"releases/{DRAFT}")
    same(row, id=DRAFT, tag_name="v0.1.0", name=prior.title, target_commitish=SOURCE,
         draft=True, prerelease=False, published_at=None, body=prior.notes.read_text(), assets=[])
    require(revision(row) == REVISION and get(f"releases/{DRAFT}/assets") == [],
            "frozen draft changed")
    current = listed(prior, DRAFT)
    require(current is not None, "missing frozen draft")
    compare(current, row)
    compare(get(f"releases/{DRAFT}"), row)
