#!/usr/bin/env python3
"""Writes the release notes of a fnOS release from the commits it holds.

The releases of this repository are made straight from a push, without a pull
request, so GitHub's own release notes have nothing to say and fall back to a
link. This reads the commits between the last release and this one, and
writes what they changed, grouped by the kind of change, in Chinese.

    ./scripts/release-notes.py --version 0.5.11.4 --out release-notes.md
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

# A commit says what it is: feat(web-ui): the subject. Or just: the subject.
COMMIT = re.compile(
    r"^(?P<kind>[a-z]+)(?:\((?P<scope>[^)]*)\))?(?P<breaking>!)?:\s*(?P<subject>.+)$"
)

# How many of a kind are written out before the rest is counted.
MAX_PER_KIND = 25

# The subject of a commit says what it did, in the words of the person who
# wrote it. These are the ones this repository uses; anything else is written
# out as it was said.
SUBJECTS = {
    "make the fnOS console easier to read, reach and trust":
        "界面更好读、更好用，也不再显示过期或缺失的信息",
    "make top issue banner dismissible and configurable":
        "顶部故障提醒条可以关闭，也可以设置是否显示",
    "rename home tab label from 今日 to 总控 to match upstream UI":
        "首页标签由「今日」改名为「总控」，与上游界面一致",
    "add Web UI toggle, listen address config, token reset, and connect snippets for MCP HTTP":
        "新增 MCP HTTP 的界面开关、监听地址设置、令牌重置与接入命令",
    "add CI cleanup, update rollback/mirror/badge, HTTP clipboard, and process display":
        "新增 CI 清理、更新回滚与镜像、HTTP 复制与进程显示",
    "default README to Chinese for fnOS NAS edition and credit upstream Bowel":
        "README 默认为中文，并向致谢上游 Bowel",
    "add GitHub Releases self-update API and Web UI controls":
        "新增 GitHub Releases 自更新接口与界面入口",
    "point maintainer URL to IronManCantFix/bowel_fn and add auto-release workflow":
        "维护者地址指向本仓库，并加入自动发布流水线",
    "serve Web UI via fnOS Unified Gateway Unix socket (zero exposed port)":
        "界面通过飞牛统一网关的 Unix socket 提供，不暴露端口",
    "pack with official fnpack 1.2.3 and fix manifest/checksum/hooks/icon":
        "改用官方 fnpack 1.2.3 打包，并修正 manifest、校验和、钩子与图标",
    "preserve web/dist/.gitkeep across vite builds":
        "vite 构建后保留 web/dist/.gitkeep",
    "address all critical and important code review findings":
        "修正代码审查发现的关键与重要问题",
    "use nowindow.CommandContext and include web/dist in .dockerignore":
        "改用 nowindow.CommandContext，并把 web/dist 纳入 .dockerignore",
    "add .fpk package template, lifecycle script and dual-arch build script":
        "新增 .fpk 包模板、生命周期脚本与双架构构建脚本",
    "implement Activity, Providers and Settings pages":
        "实现「活动」「订阅」「设置」三个页面",
    "implement Home dashboard and Routes/Nodes/Rules pages":
        "实现「总控」首页与「路由」「节点」「规则」页面",
    "scaffold React Paper design system, API/WS client and app shell":
        "搭建 React 纸墨设计系统、API/WS 客户端与应用外壳",
    "add routes, activity, providers, settings and backup APIs":
        "新增路由、活动、订阅、设置与备份接口",
    "add core status, NAS diagnostics, mode and gateway APIs":
        "新增内核状态、NAS 诊断、模式与网关接口",
    "add embedded HTTP/WS server with fnOS socket and prefix support":
        "新增内嵌 HTTP/WS 服务，支持飞牛 socket 与路径前缀",
    "add fnOS native .fpk plugin implementation plan":
        "新增飞牛原生 .fpk 插件实现计划",
    "add fnOS native .fpk plugin design spec":
        "新增飞牛原生 .fpk 插件设计文档",
}

# The points under a subject, when the commit spells them out in English.
DETAILS = {
    "The muted grey failed the contrast rule on light paper (3.43:1). It is":
        "浅色纸面上的弱化灰色未达对比度标准（3.43:1），现已加深",
    "The body text and the labels were small; they are a size larger.":
        "正文与标签字号偏小，均已加大一号",
    "Two styles pointed at things that do not exist: a background that":
        "两处样式指向不存在的变量：一处背景失效，一处错误徽标显示为普通样式",
    "The focus outline was taken away and never given back. Every control that":
        "焦点轮廓被移除后未补回，现在每个可用键盘操作的控件都显示焦点位置",
    "The switches say whether they are on, for a reader of the screen.":
        "开关会告知自身是否处于开启状态",
    "Choosing a node, a route group and opening a connection are possible with":
        "选择节点、切换路由组、展开连接详情均可只用键盘完成",
    "The dialogs take the focus when they open, keep it while they are there,":
        "弹窗打开时移入焦点，停留其间锁住焦点，关闭后归还焦点",
    "Every field says what it is.":
        "每个输入项都标注了用途",
    "The first load is retried until the backend answers, so a service that is":
        "首次加载会一直重试直到后端应答，服务启动较慢时不再停留在「重连中」",
    "The diagnostics no longer hold the whole application back when they fail.":
        "诊断信息读取失败时不再阻塞整个界面",
    "The lists are read one after another, so an older answer cannot land on":
        "列表改为依次读取，旧响应不会覆盖新数据，日志也不会重复计数",
    "The state is kept in three parts, so a tick that goes by no longer draws":
        "状态拆为三部分，每秒的流量更新不再重绘整个界面",
    "17 component tests, covering the focus of the dialogs, the retry, the":
        "新增 17 个组件测试，覆盖弹窗焦点、加载重试、轮询、键盘操作与开关状态",
    "The build now checks the types, and the tests run and stop on their own.":
        "构建流程现在会检查类型，测试会自动运行并结束",
}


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


def group(commits: list[dict]) -> list[tuple[str, list[dict]]]:
    """The commits, by the kind of change they are, in the order to write."""
    buckets: dict[str, list[dict]] = {}
    for commit in commits:
        parsed = parse(commit)
        kind = parsed["kind"] if parsed["kind"] in KIND_NAMES else ""
        buckets.setdefault(kind, []).append(parsed)

    groups = []
    for kind in KIND_ORDER:
        if buckets.get(kind):
            groups.append((KIND_NAMES[kind], buckets.pop(kind)))
    if buckets.get(""):
        groups.append(("其他", buckets.pop("")))
    return groups


def body_lines(body: str) -> list[str]:
    """The lines of a commit's body, as they are written out."""
    lines = []
    for raw in body.splitlines():
        line = raw.strip()
        if not line:
            continue
        lines.append(line)
    return lines


def in_chinese(subject: str) -> str:
    """The subject of a commit, in Chinese when it is known."""
    return SUBJECTS.get(subject.strip(), subject.strip())


def is_written_in_chinese(text: str) -> bool:
    """Whether a text is already Chinese, and needs no translation."""
    han = sum(1 for ch in text if "一" <= ch <= "鿿")
    return han >= max(4, len(text) // 8)


def write_notes(
    groups: list[tuple[str, list[dict]]],
    version: str,
    previous: str,
    repo: str,
    current: str,
) -> str:
    out = [f"## {version} 的更新内容", ""]

    if not groups:
        out.append("这一次没有改动界面的提交。")
        out.append("")

    for name, commits in groups:
        out.append(f"### {name}")
        shown = commits[:MAX_PER_KIND]
        for commit in shown:
            scope = f" `{commit['scope']}`" if commit["scope"] else ""
            link = f"[{commit['hash'][:7]}](https://github.com/{repo}/commit/{commit['hash']})"
            out.append(f"- {in_chinese(commit['subject'])} ({link}){scope}")
            for line in body_lines(commit["body"]):
                if line.lower().startswith("made with"):
                    continue
                if is_written_in_chinese(line):
                    out.append(f"  {line}")
                    continue
                if line.startswith(("- ", "* ")):
                    text = line[2:].strip()
                    # Only a point that is known is written out; one that is
                    # not is left out, rather than shown in another language.
                    if text in DETAILS:
                        out.append(f"  - {DETAILS[text]}")
                else:
                    if line in DETAILS:
                        out.append(f"  {DETAILS[line]}")
        if len(commits) > len(shown):
            out.append(f"- …… 以及另外 {len(commits) - len(shown)} 条同类改动")
        out.append("")

    if previous:
        out.append(
            f"**全部改动**: https://github.com/{repo}/compare/{previous}...{current}"
        )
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
