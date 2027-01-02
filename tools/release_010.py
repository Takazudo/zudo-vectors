"""Read-only evidence for the one legacy combined-step failure. No replay path."""
from contextlib import closing
from http.client import HTTPSConnection
import re
import signal
from urllib.parse import parse_qs, urlsplit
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


MAX_LOG = 16 * 1024 * 1024


def trace(raw):
    text = raw.decode("utf-8-sig")
    if "\r\n" in text:
        text = text.replace("\r\n", "\n")
        require(text.count("\n") == raw.count(b"\r\n"), "mixed newlines")
    # No splitlines(): alternate separators must never canonicalize to LF.
    require(text.count("\n") <= 200000, "log line count")
    lines = text.split("\n")
    start, = [i for i, line in enumerate(lines) if "Traceback (most recent call last):" in line]
    end, = [i for i, line in enumerate(lines) if "##[error]Process completed with exit code" in line]
    require(start < end, "incomplete historical trace")
    # Runner colour outside the pinned excerpt may be present. Never strip
    # anything from the bytes being compared, including formatting sequences.
    for i, line in enumerate(lines):
        if i < start or i > end:
            line = re.sub(r"\x1b\[[0-9;]*m", "", line).replace("\t", " ")
        require(line.isprintable(), "unexpected log control")
    return digest("\n".join(lines[start:end + 1]).encode())


def _download(ident):
    from vectors_release import ENV, REPO, RID, FLOW, same
    from release_013 import SUBMIT
    require(type(ident) is int and (ident in TRACES or ident == SUBMIT), "unknown historical job")
    same(ENV, GITHUB_REPOSITORY=REPO, GITHUB_REPOSITORY_ID=str(RID),
         GITHUB_EVENT_NAME="workflow_run", GITHUB_RUN_ATTEMPT="1", GITHUB_REF="refs/heads/main",
         GITHUB_WORKFLOW_REF=REPO + "/" + FLOW + "@refs/heads/main")
    require(ENV["GITHUB_JOB"] in ("prepare", "claim", "submit")
            and ENV["GH_TOKEN"], "historical log reader scope")
    # No redirect handler, cookies, credential forwarding, retries or CLI output.
    with closing(HTTPSConnection("api.github.com", timeout=10)) as api:
        api.request("GET", f"/repos/{REPO}/actions/jobs/{ident}/logs",
                    headers={"Authorization": "Bearer " + ENV["GH_TOKEN"],
                             "User-Agent": "zudo-vectors-release"})
        with api.getresponse() as response:
            require(response.status == 302, "expected log redirect")
            location, = response.headers.get_all("Location")
    require(re.fullmatch(r"https://[!-~]{1,8192}", location) and not any(c in location for c in "#\\"),
            "invalid redirect")
    url = urlsplit(location)
    require(re.fullmatch(r"productionresultssa[0-9]+\.blob\.core\.windows\.net", url.netloc)
            and len(url.path) > 1 and not url.path.startswith("//"), "unrecognized storage")
    signature, = parse_qs(url.query, keep_blank_values=True, strict_parsing=True, max_num_fields=64)["sig"]
    require(signature, "unsigned redirect")
    with closing(HTTPSConnection(url.netloc, timeout=10)) as store:
        store.request("GET", url.path + "?" + url.query)
        with store.getresponse() as response:
            require(response.status == 200 and not any(k in response.headers for k in
                    ("Location", "Content-Range", "Content-Encoding", "Transfer-Encoding")), "log framing")
            length, = response.headers.get_all("Content-Length")
            require(re.fullmatch("[1-9][0-9]{0,7}", length) and int(length) <= MAX_LOG, "log size")
            raw = response.read(int(length) + 1)
            require(len(raw) == int(length), "short log")
            return trace(raw)


def verified_traces(*, frozen_013=False):
    from release_013 import SUBMIT, TRACE
    traces = {SUBMIT: TRACE} if frozen_013 else TRACES
    # Dedicated Linux publisher process. Bound both downloads together,
    # including DNS and slow responses. Never expose URL, headers or log data.
    # socket.create_connection catches OSError (including TimeoutError)
    # and tries another address. The shared deadline must escape that loop.
    class DeadlineExpired(Exception):
        pass

    def timeout(*_):
        raise DeadlineExpired

    require(signal.getitimer(signal.ITIMER_REAL) == (0, 0), "existing deadline")
    previous = signal.signal(signal.SIGALRM, timeout)
    try:
        deadline = time.monotonic() + 45
        signal.alarm(45)
        result = {}
        for job, expected in traces.items():
            result[job] = _download(job)
            require(result[job] == expected, "trace mismatch")
        require(time.monotonic() < deadline, "historical deadline")
        return result
    except Exception:
        raise ValueError("unverified legacy failure") from None
    finally:
        signal.alarm(0)
        signal.signal(signal.SIGALRM, previous)


def failure(binding, op, jobs):
    from vectors_release import canonical, same
    same(op, id=RUN, run_attempt=1, head_sha=SOURCE, status="completed", conclusion="failure")
    same(binding, source=SOURCE, run=RUN, attempt=1, version="0.1.0")
    require(digest(canonical(binding).encode()) == BINDING, "legacy claim changed")
    selected = {name: {key: job[key] for key in FIELDS} for name, job in jobs.items()}
    require(digest(canonical(selected).encode()) == JOBS, "legacy job history changed")
    return verified_traces()


def draft(get, prior):
    check_draft(get, prior, "v0.1.0", DRAFT, SOURCE, REVISION)


def check_draft(get, prior, tag, ident, source, expected_revision):
    from vectors_release import compare, listed, revision, same
    row = get(f"releases/{ident}")
    same(row, id=ident, tag_name=tag, name=prior.title, target_commitish=source,
         draft=True, prerelease=False, published_at=None, body=prior.notes.read_text(), assets=[])
    require(revision(row) == expected_revision and get(f"releases/{ident}/assets") == [],
            "frozen draft changed")
    current = listed(prior, ident)
    require(current is not None, "missing frozen draft")
    compare(current, row)
    compare(get(f"releases/{ident}"), row)
