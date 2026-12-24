#!/usr/bin/env python3
"""Writes the release notes of a fnOS release from the commits it holds.

The releases of this repository are made straight from a push, without a pull
request, so GitHub's own release notes have nothing to say and fall back to a
link. This reads the commits between the last release and this one, and
writes what they changed, grouped by the kind of change.

A commit says what it is in its first line, in the words of the person who
wrote it; those words are what the reader of the release sees. Write that
line in Chinese and the release reads in Chinese:

    feat(web-ui): 界面更好读，也不再显示过期信息

The part after the kind is the sentence the reader reads. Anything after a
blank line is a note under it, written as a list.

    ./scripts/release-notes.py --version 0.5.11.5 --out release-notes.md
"""

from __future__ import annotations

import argparse
import re
import subprocess
import sys
from pathlib import Path

# The kind of change, as the commit says it, and what it is called here.
KINDS = [
    ("feat", "新增"),
    ("fix", "修复"),
    ("perf", "性能"),
    ("revert", "回退"),
    ("refactor", "重构"),
    ("docs", "文档"),
    ("build", "构建"),
    ("ci", "持续集成"),
    ("test", "测试"),
    ("style", "样式"),
    ("chore", "杂项"),
]

# The order they are written in: what a reader wants first comes first.
KIND_ORDER = [kind for kind, _ in KINDS]
KIND_NAMES = dict(KINDS)

# The kinds a reader of the release cares about; the rest are gathered under
# one name, so that what matters is not buried among them.
MAJOR = ["feat", "fix", "perf", "revert", "refactor"]

# A commit says what it is: feat(web-ui): the sentence. Or just: the sentence.
COMMIT = re.compile(
    r"^(?P<kind>[a-z]+)(?:\((?P<scope>[^)]*)\))?(?P<breaking>!)?:\s*(?P<subject>.+)$"
)

# How many of a kind are written out before the rest is counted.
MAX_PER_KIND = 25

# The kinds that say nothing about what the reader of the release cares about.
QUIET = {"chore", "ci", "docs", "test", "style", "build"}


def git(*args: str) -> str:
    out = subprocess.run(
        ["git", *args],
        check=True,
        capture_output=True,
        text=True,
    )
    return out.stdout


def previous_release(sha: str) -> str:
    """The last release before this commit, if there was one."""
    try:
        return git("describe", "--tags", "--abbrev=0", f"{sha}^").strip()
    except subprocess.CalledProcessError:
        return ""


def commits_between(previous: str, sha: str) -> list[dict]:
    """The commits of this release, the newest first."""
    rng = f"{previous}..{sha}" if previous else sha
    text = git(
        "log",
        rng,
        "--no-merges",
        "--pretty=format:%H%x1f%s%x1f%b%x1e",
    )
    commits = []
    for block in text.split("\x1e"):
        block = block.strip("\n")
        if not block.strip():
            continue
        parts = block.split("\x1f")
        if len(parts) < 2:
            continue
        commits.append(
            {
                "hash": parts[0].strip(),
                "subject": parts[1].strip(),
                "body": parts[2].strip() if len(parts) > 2 else "",
            }
        )
    return commits


def parse(commit: dict) -> dict:
    """What kind of change a commit is, and what it is about."""
    subject = commit["subject"]
    m = COMMIT.match(subject)
    if not m:
        return {
            "hash": commit["hash"],
            "kind": "",
            "scope": "",
            "subject": subject,
            "body": commit["body"],
        }
    return {
        "hash": commit["hash"],
        "kind": m.group("kind"),
        "scope": (m.group("scope") or "").strip(),
        "subject": m.group("subject").strip(),
        "body": commit["body"],
    }


def is_chinese(text: str) -> bool:
    """Whether a text is written in Chinese."""
    han = sum(1 for ch in text if "一" <= ch <= "鿿")
    return han >= max(4, len(text) // 6)


def notes_of(commit: dict) -> list[str]:
    """The lines under a commit, as they are written out."""
    lines: list[str] = []
    paragraph: list[str] = []

    def flush() -> None:
        """A paragraph of a note, put back together as it was written."""
        if not paragraph:
            return
        text = " ".join(part.strip() for part in paragraph).strip()
        if text:
            lines.append(text)
        paragraph.clear()

    for raw in commit["body"].splitlines():
        line = raw.strip()
        if not line:
            flush()
            continue
        # The model that wrote the commit is of no interest to a reader.
        if line.lower().startswith("made with"):
            continue
        if line.startswith(("- ", "* ")):
            flush()
            lines.append(line[2:].strip())
        else:
            paragraph.append(line)
    flush()
    return lines


def group(commits: list[dict]) -> list[tuple[str, list[dict]]]:
    """The commits, by the kind of change they are, in the order to write."""
    buckets: dict[str, list[dict]] = {}
    for commit in commits:
        parsed = parse(commit)
        kind = parsed["kind"] if parsed["kind"] in KIND_NAMES else ""
        buckets.setdefault(kind, []).append(parsed)

    groups = []
    for kind in MAJOR:
        if buckets.get(kind):
            groups.append((KIND_NAMES[kind], buckets.pop(kind)))
    # The rest are gathered under one name.
    rest: list[dict] = []
    for kind in KIND_ORDER:
        if kind in MAJOR:
            continue
        rest.extend(buckets.pop(kind, []))
    if buckets.get(""):
        rest.extend(buckets.pop(""))
    if rest:
        groups.append(("其他", rest))
    return groups


def write_notes(
    groups: list[tuple[str, list[dict]]],
    version: str,
    previous: str,
    repo: str,
    current: str,
) -> str:
    out = [f"## {version} 的更新内容", ""]

    if not groups:
        out.append("这一版没有改动。")
        out.append("")

    for name, commits in groups:
        out.append(f"### {name}")
        shown = commits[:MAX_PER_KIND]
        for commit in shown:
            scope = f" `{commit['scope']}`" if commit["scope"] else ""
            link = f"[{commit['hash'][:7]}](https://github.com/{repo}/commit/{commit['hash']})"
            out.append(f"- {commit['subject']} ({link}){scope}")
            for line in notes_of(commit):
                # A note that is written in another language is left out, so
                # that the release reads in one language.
                if is_chinese(line):
                    out.append(f"  - {line}")
        if len(commits) > len(shown):
            out.append(f"- …… 以及另外 {len(commits) - len(shown)} 条同类改动")
        out.append("")

    if previous:
        out.append(f"**全部改动**: https://github.com/{repo}/compare/{previous}...{current}")
    else:
        out.append(f"**全部改动**: https://github.com/{repo}/commits/{current}")
    out.append("")
    return "\n".join(out)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--version", required=True, help="the version being released")
    ap.add_argument("--sha", default="HEAD", help="the commit being released")
    ap.add_argument("--repo", default="", help="owner/name, for the links")
    ap.add_argument("--out", default="", help="the file to write; stdout when empty")
    args = ap.parse_args()

    repo = args.repo
    if not repo:
        try:
            repo = git("config", "--get", "remote.origin.url").strip()
            repo = re.sub(r"^.*[:/]([^/]+/[^/]+?)(?:\.git)?$", r"\1", repo)
        except subprocess.CalledProcessError:
            repo = ""

    sha = git("rev-parse", args.sha).strip()
    previous = previous_release(sha)
    commits = commits_between(previous, sha)
    groups = group(commits)

    current_tag = f"v{args.version}" if not args.version.startswith("v") else args.version
    notes = write_notes(groups, args.version, previous, repo, current_tag)

    if args.out:
        Path(args.out).write_text(notes, encoding="utf-8")
        print(f"wrote {args.out}", file=sys.stderr)
    else:
        print(notes)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
