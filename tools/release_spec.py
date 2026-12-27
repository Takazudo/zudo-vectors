"""Reviewed release manifests. Reads only checked-in files; no network or writes."""

import json
import re
import subprocess
from pathlib import Path

from release import NAME, digest, parse, require

ROOT = Path("contract/releases")
# Unprepared catalogs rehearse under a prerelease that is never published.
REHEARSAL = "0.0.0-rehearsal.0"
SEMVER = re.compile(r"(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})")
HEX = re.compile(r"[a-f0-9]{64}")
FIELDS = {
    "schema": int,
    "base": str,
    "inventory": str,
    "policy": str,
    "package": str,
    "version": str,
    "previous": (str, type(None)),
    "notes": str,
    "notesSha256": str,
    "candidate": str,
    "sha256": str,
    "integrity": str,
    "packed": int,
    "installed": int,
    "files": int,
    "exports": int,
}


def core(version):
    match = SEMVER.fullmatch(version)
    require(match, "release version")
    return tuple(map(int, match.groups()))


def loose(version):
    """Order any registry version by its numeric core only."""
    match = re.match(r"(\d+)\.(\d+)\.(\d+)", version)
    require(match, "registry version")
    return tuple(map(int, match.groups()))


class Release:
    def __init__(self, manifest, raw, prepared=True):
        self.manifest = manifest
        self.raw = raw
        self.prepared = prepared
        self.version = manifest["version"]
        self.previous = manifest["previous"]
        self.notes = Path(manifest["notes"])
        self.tag = "v" + self.version
        self.mark = "zudo-vectors-attempt/" + self.version + "/publish"
        self.title = NAME + " " + self.version
        for key in ("candidate", "sha256", "integrity", "packed", "installed", "files", "exports"):
            setattr(self, key, manifest[key])

    @property
    def digest(self):
        return digest(self.raw)


def validate(manifest, raw, name):
    require(type(manifest) is dict and set(manifest) == set(FIELDS), "manifest fields")
    for key, kind in FIELDS.items():
        value = manifest[key]
        require(type(value) is not bool and isinstance(value, kind), "manifest type " + key)
    version = manifest["version"]
    core(version)
    require(name == version + ".json", "manifest name")
    require(raw == (json.dumps(manifest, indent=2, sort_keys=True) + "\n").encode(), "canonical manifest")
    require(manifest["schema"] == 1 and manifest["package"] == NAME, "manifest identity")
    require(manifest["notes"] == "notes/" + version + ".md", "notes path")
    require(re.fullmatch("[0-9a-f]{40}", manifest["base"]), "base commit")
    require(manifest["files"] == 6046 and manifest["exports"] == 4016, "inventory size")
    path = Path(manifest["notes"])
    require(path.is_file() and not path.is_symlink() and not path.parent.is_symlink(), "notes file")
    notes = path.read_bytes()
    require(b"FAIL" in notes and b"8/18" in notes, "supplemental raster disclosure")
    require(b"## English" in notes and "## 日本語".encode() in notes, "bilingual release notes")
    require(digest(notes) == manifest["notesSha256"] and notes.strip(), "notes digest")
    for key in ("notesSha256", "candidate", "sha256", "inventory", "policy"):
        require(HEX.fullmatch(manifest[key]), "manifest digest " + key)
    require(re.fullmatch(r"sha512-[A-Za-z0-9+/]{86}==", manifest["integrity"]), "integrity")
    require(all(manifest[k] > 0 for k in ("packed", "installed", "files", "exports")), "sizes")


def manifests(root=ROOT):
    require(not root.is_symlink(), "manifest directory")
    rows = []
    for path in sorted(root.glob("*")):
        require(path.is_file() and not path.is_symlink(), "manifest file")
        raw = path.read_bytes()
        manifest = parse(raw)
        validate(manifest, raw, path.name)
        rows.append(Release(manifest, raw))
    rows.sort(key=lambda r: core(r.version))
    require(not rows or rows[0].version == "0.1.0", "first version")
    # One reviewed chain: each manifest names its direct predecessor.
    previous = None
    for row in rows:
        require(row.previous == previous, "release chain " + row.version)
        previous = row.version
    return rows


def git(*args):
    return subprocess.check_output(["git", *args], text=True).strip()


def changelog(rows):
    return ("# Changelog\n\n" + "".join(
        f"- [{row.version}]({row.notes.as_posix()})\n" for row in reversed(rows))).encode()


def target():
    """Only the commit introducing the reviewed release files can be a candidate."""
    rows = manifests()
    if not rows:
        require(not git("log", "-1", "--format=%H", "HEAD", "--", str(ROOT)), "removed history")
        require(not git("tag", "--list"), "unexpected tags")
        return None
    latest = rows[-1]
    path = str(ROOT / (latest.version + ".json"))
    # Previously merged records are history, never standing authority.
    parents = git("show", "-s", "--format=%P", "HEAD").split()
    if not parents or git("ls-tree", parents[0], "--", path):
        return None
    base = latest.manifest["base"]
    require(git("rev-parse", base + "^{commit}") == base, "unknown base")
    subprocess.run(["git", "merge-base", "--is-ancestor", base, "HEAD"], check=True)
    require(git("diff", "--name-status", base, "HEAD").splitlines() ==
            [("M" if latest.previous else "A") + "\tCHANGELOG.md",
             "A\t" + path, "A\t" + str(latest.notes)], "release-only diff")
    index = Path("CHANGELOG.md")
    require(not index.is_symlink() and index.read_bytes() == changelog(rows), "changelog drift")
    require(not git("log", "-1", "--format=%H", base, "--", path), "reused manifest")
    require(digest(Path("contract/release-tag-policy.json").read_bytes()) ==
            latest.manifest["policy"], "policy pin")
    return latest


def manifest_bytes(manifest):
    return (json.dumps(manifest, indent=2, sort_keys=True) + "\n").encode()
