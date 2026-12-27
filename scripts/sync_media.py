#!/usr/bin/env python3
"""Sync Bangumi (bgm.tv) collections or Douban CSV/JSON exports into data/imported-shelf.js."""

from __future__ import annotations

import argparse
import csv
import json
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
DEFAULT_OUTPUT = ROOT_DIR / "data" / "imported-shelf.js"

BGM_TYPE_MAP = {
    1: "book",   # 书籍
    2: "anime",  # 动画
    4: "anime",  # 游戏 / Galgame
    6: "movie",  # 三次元 / 影视
}

BGM_STATUS_MAP = {
    1: "想看",
    2: "看过",
    3: "在看",
    4: "搁置",
    5: "抛弃",
}

GRADIENTS = {
    "book": [
        "linear-gradient(135deg, #1b3a4b 0%, #2b5c6e 100%)",
        "linear-gradient(135deg, #273742 0%, #4b616e 100%)",
    ],
    "movie": [
        "linear-gradient(135deg, #0d3b52 0%, #21738f 100%)",
        "linear-gradient(135deg, #2e4358 0%, #567d96 100%)",
    ],
    "anime": [
        "linear-gradient(135deg, #0b4a69 0%, #2b8fb3 100%)",
        "linear-gradient(135deg, #1f3c56 0%, #49769c 100%)",
    ],
}


def pick_gradient(media_type: str, idx: int) -> str:
    options = GRADIENTS.get(media_type, GRADIENTS["anime"])
    return options[idx % len(options)]


def fetch_bangumi(username: str, subject_types: list[int], limit: int) -> list[dict]:
    items: list[dict] = []
    encoded_user = urllib.parse.quote(username.strip())
    headers = {
        "User-Agent": "Frostmoss/AllAboutFrostmoss (https://github.com/frostmoss)",
        "Accept": "application/json",
    }

    for s_type in subject_types:
        url = (
            f"https://api.bgm.tv/v0/users/{encoded_user}/collections"
            f"?subject_type={s_type}&limit={limit}&offset=0"
        )
        req = urllib.request.Request(url, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=20) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            raise SystemExit(f"Bangumi API 错误 (subject_type={s_type}): HTTP {exc.code}") from exc
        except urllib.error.URLError as exc:
            raise SystemExit(f"无法连接 Bangumi API: {exc.reason}") from exc

        for row in payload.get("data", []):
            subj = row.get("subject") or {}
            subj_id = row.get("subject_id") or subj.get("id")
            media_type = BGM_TYPE_MAP.get(row.get("subject_type") or s_type, "anime")
            status = BGM_STATUS_MAP.get(row.get("type"), "已收藏")
            if media_type == "book":
                status = status.replace("看", "读")
            elif row.get("subject_type") == 4:
                status = status.replace("看", "玩")

            images = subj.get("images") or {}
            cover = images.get("common") or images.get("medium") or images.get("large") or ""
            title = (subj.get("name_cn") or subj.get("name") or "未命名条目").strip()
            rate = row.get("rate") or 0
            comment = (row.get("comment") or "").strip()
            summary = (subj.get("short_summary") or subj.get("summary") or "").strip()
            note = comment if comment else (summary[:90] + "…" if len(summary) > 90 else summary)
            creator = (subj.get("date") or "Bangumi").strip()

            items.append(
                {
                    "type": media_type,
                    "title": title,
                    "creator": creator,
                    "rating": f"{rate} / 10" if rate else "未评分",
                    "status": status,
                    "cover": cover,
                    "gradient": pick_gradient(media_type, len(items)),
                    "note": note or "来自 Bangumi 收藏记录。",
                    "externalUrl": f"https://bgm.tv/subject/{subj_id}" if subj_id else "",
                    "source": "Bangumi",
                }
            )
    return items


def normalize_douban_type(raw: str) -> str:
    text = (raw or "").strip().lower()
    if any(k in text for k in ("book", "书", "读")):
        return "book"
    if any(k in text for k in ("game", "anime", "动画", "番", "游戏", "二次元")):
        return "anime"
    return "movie"


def normalize_douban_rating(raw) -> str:
    if raw is None or str(raw).strip() == "":
        return "未评分"
    text = str(raw).strip()
    try:
        val = float(text)
        if 0 < val <= 5:
            return f"{val * 2:.1f} / 10"
        if val > 5:
            return f"{val:g} / 10"
    except ValueError:
        pass
    return text


def get_first(row: dict, keys: tuple[str, ...]) -> str:
    lower_map = {str(k).strip().lower(): v for k, v in row.items()}
    for key in keys:
        if key in row and row[key] not in (None, ""):
            return str(row[key]).strip()
        lk = key.lower()
        if lk in lower_map and lower_map[lk] not in (None, ""):
            return str(lower_map[lk]).strip()
    return ""


def parse_douban(file_path: Path) -> list[dict]:
    if not file_path.exists():
        raise SystemExit(f"找不到文件: {file_path}")

    raw_text = file_path.read_text(encoding="utf-8-sig")
    if file_path.suffix.lower() == ".json":
        parsed = json.loads(raw_text)
        rows = parsed if isinstance(parsed, list) else parsed.get("data", parsed.get("items", []))
    else:
        reader = csv.DictReader(raw_text.splitlines())
        rows = list(reader)

    items: list[dict] = []
    for row in rows:
        if not isinstance(row, dict):
            continue
        title = get_first(row, ("标题", "书名", "片名", "名称", "title", "name"))
        if not title:
            continue
        raw_type = get_first(row, ("类型", "分类", "category", "type", "subject_type"))
        media_type = normalize_douban_type(raw_type)
        creator = get_first(row, ("作者", "导演", "创作者", "简介", "creator", "author", "date")) or "豆瓣"
        rating = normalize_douban_rating(get_first(row, ("我的评分", "评分", "个人评分", "rating", "score", "star")))
        status = get_first(row, ("状态", "标记", "收藏状态", "status")) or ("已读" if media_type == "book" else "已看")
        comment = get_first(row, ("短评", "评论", "评价", "备注", "comment", "note")) or "来自豆瓣导出记录。"
        cover = get_first(row, ("封面", "封面链接", "图片", "cover", "image", "pic"))
        ext_url = get_first(row, ("链接", "条目链接", "地址", "url", "link"))

        items.append(
            {
                "type": media_type,
                "title": title,
                "creator": creator,
                "rating": rating,
                "status": status,
                "cover": cover,
                "gradient": pick_gradient(media_type, len(items)),
                "note": comment,
                "externalUrl": ext_url,
                "source": "豆瓣",
            }
        )
    return items


def write_imported_js(items: list[dict], out_path: Path) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    content = (
        "// Auto-generated by scripts/sync_media.py\n"
        f"window.FROSTMOSS_IMPORTED_SHELF = {json.dumps(items, ensure_ascii=False, indent=2)};\n"
    )
    out_path.write_text(content, encoding="utf-8")
    print(f"已写入 {len(items)} 条书影音记录到: {out_path}")


def main() -> None:
    parser = argparse.ArgumentParser(
        description="从 Bangumi API v0 或豆瓣导出的 CSV/JSON 生成 data/imported-shelf.js"
    )
    parser.add_argument("--bangumi", help="Bangumi 用户名或 UID（如 sai）")
    parser.add_argument(
        "--types",
        default="1,2,4,6",
        help="Bangumi 条目类型，逗号分隔：1=书籍, 2=动画, 4=游戏, 6=三次元（默认 1,2,4,6）",
    )
    parser.add_argument("--limit", type=int, default=30, help="每种类型拉取上限（默认 30，最大 50）")
    parser.add_argument("--douban", help="豆瓣导出的 CSV 或 JSON 文件路径")
    parser.add_argument("--output", default=str(DEFAULT_OUTPUT), help="输出 JS 文件路径")
    args = parser.parse_args()

    if not args.bangumi and not args.douban:
        parser.error("请至少提供 --bangumi <用户名> 或 --douban <文件路径>")

    items: list[dict] = []
    if args.bangumi:
        type_list = [int(t.strip()) for t in args.types.split(",") if t.strip().isdigit()]
        clamped_limit = max(1, min(50, args.limit))
        items.extend(fetch_bangumi(args.bangumi, type_list, clamped_limit))
    if args.douban:
        items.extend(parse_douban(Path(args.douban)))

    write_imported_js(items, Path(args.output))


if __name__ == "__main__":
    sys.exit(main())
