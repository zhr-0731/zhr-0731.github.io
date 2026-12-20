#!/usr/bin/env python3
"""
convert_domain_to_relative.py

将仓库中所有指向 zhr-0731.github.io 的绝对 URL 转换为相对路径。
- 支持子目录 HTML（根据当前文件位置自动计算 ../）
- 根目录 index.html（/index.html 或 /）会转换为目录形式（./、../、../../ 等，以 / 结尾）
- 保留 ?query 和 #hash

环境变量：
    REPO_NAME    当前仓库名（由 workflow 注入）。若等于 zhr-0731.github.io 视为根站点，否则视为项目站点。
    REPO_PREFIX  手动指定站点前缀（如 /my-repo），优先于 REPO_NAME。
    SITE_ROOT    若 Pages 从 docs/ 等子目录部署，指定该目录。
    DRY_RUN      设为 1/true 时只打印，不修改文件。
"""
from __future__ import annotations

import os
import re
import sys
from pathlib import Path

DOMAIN = "zhr-0731.github.io"


def _repo_prefix() -> str:
    if "REPO_PREFIX" in os.environ:
        p = "/" + os.environ["REPO_PREFIX"].strip("/")
        return "" if p == "/" else p
    name = os.environ.get("REPO_NAME", "").strip()
    if not name or name == DOMAIN:
        return ""
    return f"/{name}"


REPO_PREFIX = _repo_prefix()
SITE_ROOT = os.environ.get("SITE_ROOT", "").strip("/")
DRY_RUN = os.environ.get("DRY_RUN", "").lower() in {"1", "true", "yes"}

TEXT_EXTS = {
    ".html", ".htm", ".xhtml",
    ".md", ".markdown", ".mdx",
    ".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs",
    ".vue", ".svelte", ".astro",
    ".css", ".scss", ".sass", ".less",
    ".json", ".xml", ".yml", ".yaml", ".toml",
    ".txt", ".svg", ".webmanifest",
}

SKIP_DIRS = {
    ".git", ".github", "node_modules", "bower_components",
    "dist", "build", "out", ".next", ".nuxt", ".svelte-kit",
    "vendor", ".venv", "venv", "__pycache__",
}

URL_RE = re.compile(
    r"(?:https?:)?//"
    + re.escape(DOMAIN)
    + r"(?P<path>/[^\s\"'<>);\u3000-\u303f\uff00-\uffef]*)?",
    re.IGNORECASE,
)


def split_path(p: str) -> tuple[str, str, str]:
    """拆出 path / query / hash 三部分。"""
    query = hash_ = ""
    if "#" in p:
        p, h = p.split("#", 1)
        hash_ = "#" + h
    if "?" in p:
        p, q = p.split("?", 1)
        query = "?" + q
    return p, query, hash_


def to_relative(from_file: Path, abs_path: str) -> str:
    """根据 from_file 的位置，把站内绝对路径 abs_path 转为相对路径。"""
    if SITE_ROOT:
        try:
            from_file = from_file.relative_to(SITE_ROOT)
        except ValueError:
            pass

    from_parts = list(from_file.parent.parts)
    target_parts = [s for s in abs_path.split("/") if s]

    force_trailing_slash = abs_path.endswith("/")

    # 根目录 index.html -> 目录形式（以 / 结尾）
    if target_parts == ["index.html"]:
        target_parts = []
        force_trailing_slash = True

    # 找公共前缀
    i = 0
    while i < len(from_parts) and i < len(target_parts) and from_parts[i] == target_parts[i]:
        i += 1

    parts = [".."] * (len(from_parts) - i) + target_parts[i:]

    if not parts:
        rel = "./"
    else:
        if parts[0] == "..":
            rel = "/".join(parts)
        else:
            rel = "./" + "/".join(parts)
        if force_trailing_slash and not rel.endswith("/"):
            rel += "/"

    return rel


def process_file(path: Path) -> int:
    try:
        original = path.read_text(encoding="utf-8")
    except (UnicodeDecodeError, OSError):
        return 0

    count = 0

    def repl(m: re.Match) -> str:
        nonlocal count
        raw = m.group(0)
        p = m.group("path") or "/"

        # 去掉项目站点前缀；不是当前仓库的链接则跳过
        if REPO_PREFIX:
            if p == REPO_PREFIX:
                p = "/"
            elif p.startswith(REPO_PREFIX + "/"):
                p = p[len(REPO_PREFIX):]
            else:
                return raw

        path_part, query, hash_ = split_path(p)
        rel = to_relative(path, path_part)
        count += 1
        return rel + query + hash_

    new_text = URL_RE.sub(repl, original)

    if count:
        # 警告：含 <base href>，相对路径语义会被改写
        if re.search(
            r'<base\s+[^>]*href\s*=\s*["\'][^"\']*["\']',
            new_text,
            re.IGNORECASE,
        ):
            print(f"⚠  {path} 包含 <base href=...>，请人工检查相对路径是否有效")

        if new_text != original:
            if not DRY_RUN:
                path.write_text(new_text, encoding="utf-8")
            tag = "[dry-run] " if DRY_RUN else ""
            print(f"{tag}{path}: {count} 处替换")

    return count


def iter_files(root: Path):
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS]
        for fn in filenames:
            p = Path(dirpath) / fn
            if p.suffix.lower() in TEXT_EXTS:
                yield p.relative_to(root)


def main() -> int:
    root = Path.cwd()
    total = sum(process_file(p) for p in iter_files(root))
    print(f"完成，共替换 {total} 处。")
    return 0


if __name__ == "__main__":
    sys.exit(main())