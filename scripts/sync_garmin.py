#!/usr/bin/env python3
"""Export & sync Garmin China activities into data/training-data.js (privacy-safe: no GPS or secrets)."""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import tempfile
from collections import defaultdict
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
DEFAULT_DB = Path.home() / "HealthData" / "DBs" / "garmin_activities.db"
DEFAULT_OUT = ROOT_DIR / "data" / "training-data.js"


def find_garmindb_cli() -> Path | None:
    py_dir = f"Python{sys.version_info.major}{sys.version_info.minor}"
    candidates: list[Path] = [
        Path(sys.executable).resolve().parent / "Scripts" / "garmindb_cli.py",
    ]
    found = shutil.which("garmindb_cli.py")
    if found:
        candidates.append(Path(found))
    candidates.extend(
        [
            Path.home() / "AppData" / "Local" / "Programs" / "Python" / py_dir / "Scripts" / "garmindb_cli.py",
            Path.home() / "AppData" / "Roaming" / "Python" / py_dir / "Scripts" / "garmindb_cli.py",
        ]
    )
    for candidate in candidates:
        if candidate.is_file():
            return candidate
    return None

DEFAULT_BASE_RUN_KM = 2144.0

DEFAULT_MONTHLY_OVERRIDES: dict[str, float] = {
    "2026-09": 168.3,
}

DEFAULT_PBS = [
    {"label": "1K", "value": "3:22", "date": "2026-10-19"},
    {"label": "5K", "value": "19:04", "date": "2026-10-15"},
    {"label": "10K", "value": "40:29", "date": "2026-11-14"},
    {"label": "HM", "value": "1:41:04", "date": "2026-09-27"},
]


def parse_duration_seconds(val) -> float:
    if val is None or val == "":
        return 0.0
    if isinstance(val, (int, float)):
        return max(0.0, float(val))
    text = str(val).strip()
    parts = text.split(":")
    try:
        if len(parts) == 3:
            return int(parts[0]) * 3600 + int(parts[1]) * 60 + float(parts[2])
        if len(parts) == 2:
            return int(parts[0]) * 60 + float(parts[1])
        return float(text)
    except ValueError:
        return 0.0


def format_duration(seconds: float) -> str:
    sec = max(0, int(round(seconds)))
    h, rem = divmod(sec, 3600)
    m, s = divmod(rem, 60)
    if h > 0:
        return f"{h}:{m:02d}:{s:02d}"
    return f"{m}:{s:02d}"


def format_pace(duration_sec: float, distance_km: float) -> str:
    if distance_km <= 0.1 or duration_sec <= 0:
        return ""
    pace_sec = int(round(duration_sec / distance_km))
    m, s = divmod(pace_sec, 60)
    return f"{m}:{s:02d}"


def normalize_sport(raw_sport: str, raw_name: str = "") -> str:
    s = f"{raw_sport or ''} {raw_name or ''}".lower()
    if any(k in s for k in ("running", "run", "跑步", "trail", "track")):
        return "running"
    if any(k in s for k in ("cycling", "bike", "骑行", "virtual_ride")):
        return "cycling"
    if any(k in s for k in ("fitness_equipment", "strength", "training", "yoga", "core", "力量", "素质", "核心", "cardio", "hiit")):
        return "strength"
    return "other"


def load_existing_data(out_path: Path) -> dict:
    if not out_path.exists():
        return {"pbs": DEFAULT_PBS, "activities": []}
    text = out_path.read_text(encoding="utf-8")
    match = re.search(r"window\.FROSTMOSS_TRAINING\s*=\s*(\{.*\})\s*;?\s*$", text, re.S)
    if not match:
        return {"pbs": DEFAULT_PBS, "activities": []}
    try:
        parsed = json.loads(match.group(1))
        if isinstance(parsed, dict):
            return parsed
    except json.JSONDecodeError:
        pass
    return {"pbs": DEFAULT_PBS, "activities": []}


def read_from_garmindb(db_path: Path) -> list[dict]:
    if not db_path.exists():
        raise SystemExit(f"找不到本地 GarminDB 数据库: {db_path}")

    con = sqlite3.connect(str(db_path))
    con.row_factory = sqlite3.Row
    try:
        rows = con.execute(
            """
            SELECT activity_id, name, sport, sub_sport, start_time,
                   moving_time, elapsed_time, distance, avg_hr, max_hr,
                   avg_cadence, training_load, ascent, calories
            FROM activities
            ORDER BY start_time DESC
            """
        ).fetchall()
    finally:
        con.close()

    items: list[dict] = []
    for row in rows:
        start_raw = str(row["start_time"] or "").strip()
        if not start_raw:
            continue
        date_str = start_raw[:10]
        datetime_str = start_raw[:16].replace("T", " ")
        sport = normalize_sport(row["sport"], row["name"])
        distance_km = round(float(row["distance"] or 0.0), 2)
        dur_sec = parse_duration_seconds(row["moving_time"] or row["elapsed_time"])
        raw_cad = row["avg_cadence"]
        cadence_spm = None
        if raw_cad is not None and float(raw_cad) > 0:
            cad_val = float(raw_cad)
            if sport == "running" and cad_val < 120:
                cad_val *= 2
            cadence_spm = int(round(cad_val))

        avg_hr = int(round(float(row["avg_hr"]))) if row["avg_hr"] else None
        max_hr = int(round(float(row["max_hr"]))) if row["max_hr"] else None
        load = round(float(row["training_load"]), 1) if row["training_load"] else None
        ascent = int(round(float(row["ascent"]))) if row["ascent"] else 0
        calories = int(round(float(row["calories"]))) if row["calories"] else None

        items.append(
            {
                "id": str(row["activity_id"]),
                "date": date_str,
                "datetime": datetime_str,
                "name": str(row["name"] or sport).strip(),
                "sport": sport,
                "distanceKm": distance_km,
                "durationSec": int(round(dur_sec)),
                "durationText": format_duration(dur_sec),
                "paceText": format_pace(dur_sec, distance_km) if sport == "running" else "",
                "avgHr": avg_hr,
                "maxHr": max_hr,
                "cadenceSpm": cadence_spm,
                "load": load,
                "ascentM": ascent,
                "calories": calories,
            }
        )
    return items


def fetch_from_garmin_cn(limit: int) -> list[dict]:
    email = os.environ.get("GARMIN_EMAIL", "").strip()
    password = os.environ.get("GARMIN_PASSWORD", "").strip()
    if not email or not password:
        raise SystemExit("缺少环境变量 GARMIN_EMAIL 或 GARMIN_PASSWORD。")

    from garminconnect import Garmin

    client = Garmin(email=email, password=password, is_cn=True)
    client.login()
    raw_list = client.get_activities(0, limit) or []

    items: list[dict] = []
    for act in raw_list:
        if not isinstance(act, dict):
            continue
        act_id = act.get("activityId")
        start_local = str(act.get("startTimeLocal") or act.get("startTimeGMT") or "").strip()
        if not act_id or not start_local:
            continue
        date_str = start_local[:10]
        datetime_str = start_local[:16].replace("T", " ")
        sport_key = (act.get("activityType") or {}).get("typeKey", "")
        name = str(act.get("activityName") or sport_key).strip()
        sport = normalize_sport(sport_key, name)
        distance_km = round(float(act.get("distance") or 0.0) / 1000.0, 2)
        dur_sec = float(act.get("movingDuration") or act.get("duration") or 0.0)
        avg_hr = int(round(float(act["averageHR"]))) if act.get("averageHR") else None
        max_hr = int(round(float(act["maxHR"]))) if act.get("maxHR") else None

        raw_cad = act.get("averageRunningCadenceInStepsPerMinute") or act.get("averageBikingCadenceInRevPerMinute")
        cadence_spm = None
        if raw_cad is not None and float(raw_cad) > 0:
            cad_val = float(raw_cad)
            if sport == "running" and cad_val < 120:
                cad_val *= 2
            cadence_spm = int(round(cad_val))

        load = round(float(act["activityTrainingLoad"]), 1) if act.get("activityTrainingLoad") else None
        ascent = int(round(float(act["elevationGain"]))) if act.get("elevationGain") else 0
        calories = int(round(float(act["calories"]))) if act.get("calories") else None

        items.append(
            {
                "id": str(act_id),
                "date": date_str,
                "datetime": datetime_str,
                "name": name,
                "sport": sport,
                "distanceKm": distance_km,
                "durationSec": int(round(dur_sec)),
                "durationText": format_duration(dur_sec),
                "paceText": format_pace(dur_sec, distance_km) if sport == "running" else "",
                "avgHr": avg_hr,
                "maxHr": max_hr,
                "cadenceSpm": cadence_spm,
                "load": load,
                "ascentM": ascent,
                "calories": calories,
            }
        )
    return items


def merge_activities(existing: list[dict], incoming: list[dict]) -> list[dict]:
    merged: dict[str, dict] = {}
    for item in existing:
        if isinstance(item, dict) and item.get("id"):
            merged[str(item["id"])] = item
    for item in incoming:
        merged[str(item["id"])] = item
    return sorted(
        merged.values(),
        key=lambda x: (x.get("datetime") or x.get("date") or "", str(x.get("id") or "")),
        reverse=True,
    )


def build_payload(
    activities: list[dict],
    pbs: list[dict],
    base_run_km: float = DEFAULT_BASE_RUN_KM,
    monthly_overrides: dict[str, float] | None = None,
) -> dict:
    runs = [a for a in activities if a.get("sport") == "running"]
    synced_run_km = round(sum(float(a.get("distanceKm") or 0) for a in runs), 1)
    total_run_km = round(float(base_run_km) + synced_run_km, 1)
    latest_date = activities[0]["date"] if activities else ""

    anchor = dt.date.fromisoformat(latest_date) if latest_date else dt.date.today()
    cutoff_30 = anchor - dt.timedelta(days=29)
    recent_runs = [
        a for a in runs if a.get("date") and dt.date.fromisoformat(a["date"]) >= cutoff_30
    ]
    last30_km = round(sum(float(a.get("distanceKm") or 0) for a in recent_runs), 1)
    hr_runs = [a["avgHr"] for a in recent_runs if a.get("avgHr")]
    last30_avg_hr = int(round(sum(hr_runs) / len(hr_runs))) if hr_runs else None

    monthly_map: dict[str, dict] = defaultdict(lambda: {"km": 0.0, "runs": 0, "hr_sum": 0.0, "hr_n": 0})
    weekly_map: dict[str, dict] = defaultdict(lambda: {"km": 0.0, "runs": 0, "start": None})

    for a in runs:
        d_str = a.get("date") or ""
        if len(d_str) < 10:
            continue
        ym = d_str[:7]
        km = float(a.get("distanceKm") or 0)
        monthly_map[ym]["km"] += km
        monthly_map[ym]["runs"] += 1
        if a.get("avgHr"):
            monthly_map[ym]["hr_sum"] += float(a["avgHr"])
            monthly_map[ym]["hr_n"] += 1

        d_obj = dt.date.fromisoformat(d_str)
        monday = d_obj - dt.timedelta(days=d_obj.weekday())
        wk_key = monday.isoformat()
        weekly_map[wk_key]["km"] += km
        weekly_map[wk_key]["runs"] += 1
        weekly_map[wk_key]["start"] = monday

    overrides = {
        str(k): round(float(v), 1)
        for k, v in (monthly_overrides if monthly_overrides is not None else DEFAULT_MONTHLY_OVERRIDES).items()
    }
    monthly = []
    for ym in sorted(set(monthly_map.keys()) | set(overrides.keys())):
        m = monthly_map.get(ym, {"km": 0.0, "runs": 0, "hr_sum": 0.0, "hr_n": 0})
        km = overrides[ym] if ym in overrides else round(m["km"], 1)
        monthly.append(
            {
                "month": ym,
                "km": km,
                "runs": m["runs"],
                "avgHr": int(round(m["hr_sum"] / m["hr_n"])) if m["hr_n"] else None,
            }
        )

    # Recent 8 calendar weeks ending with the week containing anchor
    this_monday = anchor - dt.timedelta(days=anchor.weekday())
    weekly = []
    for i in range(7, -1, -1):
        wk_start = this_monday - dt.timedelta(days=7 * i)
        wk_key = wk_start.isoformat()
        entry = weekly_map.get(wk_key, {"km": 0.0, "runs": 0})
        weekly.append(
            {
                "label": wk_start.strftime("%m/%d"),
                "startDate": wk_key,
                "km": round(entry["km"], 1),
                "runs": entry["runs"],
            }
        )

    return {
        "source": "Garmin Connect CN",
        "updatedAt": dt.datetime.now().strftime("%Y-%m-%d %H:%M"),
        "latestDate": latest_date,
        "baseRunKm": round(float(base_run_km), 1),
        "monthlyOverrides": overrides,
        "summary": {
            "totalActivities": len(activities),
            "totalRuns": len(runs),
            "syncedRunKm": synced_run_km,
            "totalRunKm": total_run_km,
            "last30dKm": last30_km,
            "last30dRuns": len(recent_runs),
            "last30dAvgHr": last30_avg_hr,
        },
        "pbs": pbs or DEFAULT_PBS,
        "monthly": monthly,
        "weekly": weekly,
        "activities": activities,
    }


def _without_updated_at(data: dict) -> dict:
    return {k: v for k, v in data.items() if k != "updatedAt"}


def pull_garmindb() -> None:
    cli_path = find_garmindb_cli()
    if cli_path is None:
        print("提示：未找到 garmindb_cli.py，跳过拉取，直接读取本地数据库。")
        return
    cmd = [
        sys.executable,
        str(cli_path),
        "--activities",
        "--download",
        "--import",
        "--analyze",
        "--latest",
    ]
    log_dir = DEFAULT_DB.parent.parent if DEFAULT_DB.parent.parent.exists() else Path(tempfile.gettempdir())
    print(f"正在通过 {cli_path} 从佳明中国拉取最新活动到 GarminDB……")
    proc = subprocess.run(cmd, cwd=str(log_dir), check=False)
    if proc.returncode != 0:
        raise SystemExit(f"garmindb_cli.py 执行失败（exit {proc.returncode}）")


def git_push_training(out_path: Path) -> None:
    rel_posix = out_path.resolve().relative_to(ROOT_DIR.resolve()).as_posix()
    try:
        subprocess.run(["git", "-C", str(ROOT_DIR), "add", "--", rel_posix], check=True)
        diff = subprocess.run(
            ["git", "-C", str(ROOT_DIR), "diff", "--cached", "--quiet", "--", rel_posix],
            check=False,
        )
        if diff.returncode != 0:
            today = dt.date.today().isoformat()
            subprocess.run(
                [
                    "git",
                    "-C",
                    str(ROOT_DIR),
                    "commit",
                    "-m",
                    f"chore: sync Garmin CN training data ({today})",
                    "--",
                    rel_posix,
                ],
                check=True,
            )
        else:
            ahead = subprocess.run(
                ["git", "-C", str(ROOT_DIR), "rev-list", "--count", "origin/main..HEAD"],
                check=True,
                capture_output=True,
                text=True,
            )
            if int((ahead.stdout or "0").strip() or "0") == 0:
                print("训练数据无变化，无需推送。")
                return
            print("检测到未推送的本地提交，准备推送……")

        subprocess.run(["git", "-C", str(ROOT_DIR), "pull", "--rebase", "--autostash", "origin", "main"], check=True)
        subprocess.run(["git", "-C", str(ROOT_DIR), "push", "origin", "main"], check=True)
        print("已推送到 GitHub Pages！")
    except subprocess.CalledProcessError as exc:
        raise SystemExit(f"Git 操作失败（退出码 {exc.returncode}）：{' '.join(str(c) for c in exc.cmd)}")


def main() -> None:
    parser = argparse.ArgumentParser(description="同步佳明中国训练记录到 data/training-data.js")
    parser.add_argument("--from-db", default=str(DEFAULT_DB), help="本地 GarminDB garmin_activities.db 路径")
    parser.add_argument("--pull", action="store_true", help="先运行 garmindb_cli.py 拉取最新佳明中国活动")
    parser.add_argument("--garmin-cn", action="store_true", help="使用环境变量中的 GARMIN_EMAIL/GARMIN_PASSWORD 直接从佳明中国拉取")
    parser.add_argument("--limit", type=int, default=40, help="--garmin-cn 模式拉取条数（默认 40）")
    parser.add_argument("--output", default=str(DEFAULT_OUT), help="输出 JS 文件路径")
    parser.add_argument("--push", action="store_true", help="导出后自动 commit & push 到 GitHub Pages")
    args = parser.parse_args()

    out_path = Path(args.output)
    existing_data = load_existing_data(out_path)
    pbs = existing_data.get("pbs") or DEFAULT_PBS
    base_run_km = float(existing_data.get("baseRunKm", DEFAULT_BASE_RUN_KM))
    monthly_overrides = dict(DEFAULT_MONTHLY_OVERRIDES)
    if isinstance(existing_data.get("monthlyOverrides"), dict):
        for k, v in existing_data["monthlyOverrides"].items():
            monthly_overrides[str(k)] = round(float(v), 1)

    if args.garmin_cn:
        incoming = fetch_from_garmin_cn(max(1, min(100, args.limit)))
        merged = merge_activities(existing_data.get("activities") or [], incoming)
    else:
        if args.pull:
            pull_garmindb()
        incoming = read_from_garmindb(Path(args.from_db))
        merged = merge_activities(existing_data.get("activities") or [], incoming)

    payload = build_payload(merged, pbs, base_run_km=base_run_km, monthly_overrides=monthly_overrides)
    if out_path.exists() and _without_updated_at(payload) == _without_updated_at(existing_data):
        print("训练数据无变化，无需更新本地文件。")
    else:
        out_path.parent.mkdir(parents=True, exist_ok=True)
        content = f"window.FROSTMOSS_TRAINING = {json.dumps(payload, ensure_ascii=False, indent=2)};\n"
        out_path.write_text(content, encoding="utf-8")

        s = payload["summary"]
        print(
            f"已导出 {s['totalActivities']} 条活动（跑步 {s['totalRuns']} 次 / {s['totalRunKm']} km，"
            f"最新日期 {payload['latestDate']}）-> {out_path}"
        )

    if args.push:
        git_push_training(out_path)


if __name__ == "__main__":
    main()
