#!/usr/bin/env python3
"""Portable AI Studio — workspace report.

Prints what this studio copy actually contains: version, platform, model
inventory per kind, generated media, installed backends and free disk space.
Handy from a terminal on a machine without a browser.

    python3 tools/python/studio_report.py
    python3 tools/python/studio_report.py --json
    STUDIO_ROOT=/media/usb/studio python3 tools/python/studio_report.py
"""

from __future__ import annotations

import argparse
import json
import os
import platform
import shutil
import sys
from pathlib import Path

MODEL_FOLDERS = [
    ("image", "Image checkpoints", "app/models"),
    ("text", "Text models (GGUF)", "app/llm-models"),
    ("speech", "Speech models", "app/speech-models"),
    ("tts", "TTS models", "app/tts-models"),
    ("openvino", "OpenVINO models", "app/openvino-models"),
]

DATA_FOLDERS = [
    ("outputs", "Generated images", "app/outputs"),
    ("videos", "Generated videos", "app/videos"),
    ("transcriptions", "Transcriptions", "app/transcriptions"),
    ("tts", "Generated audio", "app/tts-outputs"),
    ("chats", "Chat history", "app/chat-history"),
    ("config", "Settings & plugins", "app/config"),
]

BACKEND_PATHS = [
    ("Image backend (Windows)", "app/backend/win/vulkan/sd-vulkan.exe"),
    ("Image backend (Linux CPU)", "app/backend/linux/cpu/sd-server-cpu"),
    ("Image backend (macOS)", "app/backend/mac/sd"),
    ("llama.cpp backend", "app/llm-backend"),
    ("Whisper backend", "app/speech-backend"),
    ("Kokoro backend", "app/tts-backend"),
]


def human(bytes_value: int) -> str:
    size = float(bytes_value or 0)
    for unit in ("B", "KB", "MB", "GB", "TB"):
        if size < 1024 or unit == "TB":
            return f"{size:.0f} {unit}" if unit == "B" else f"{size:.2f} {unit}"
        size /= 1024
    return f"{size:.2f} TB"


def default_root() -> Path:
    override = os.environ.get("STUDIO_ROOT")
    if override:
        return Path(override).expanduser().resolve()
    return Path(__file__).resolve().parents[2]


def read_version(root: Path) -> str:
    try:
        return json.loads((root / "package.json").read_text(encoding="utf-8")).get("version", "unknown")
    except (OSError, ValueError):
        return "unknown"


def folder_report(root: Path, relative: str) -> dict:
    directory = root / relative
    files = []
    total = 0
    if directory.is_dir():
        for item in sorted(directory.iterdir()):
            if item.is_file() and not item.name.endswith(".part"):
                size = item.stat().st_size
                total += size
                files.append({"name": item.name, "bytes": size})
    return {"folder": relative, "count": len(files), "bytes": total, "files": files}


def build_report(root: Path) -> dict:
    disk = shutil.disk_usage(root if root.exists() else Path.cwd())
    return {
        "studio": {
            "version": read_version(root),
            "root": str(root),
            "writable": os.access(root, os.W_OK) if root.exists() else False,
            "os": f"{platform.system()} {platform.release()}",
            "machine": platform.machine(),
            "python": platform.python_version(),
        },
        "disk": {"totalBytes": disk.total, "freeBytes": disk.free},
        "models": [
            {"kind": kind, "label": label, **folder_report(root, relative)}
            for kind, label, relative in MODEL_FOLDERS
        ],
        "data": [
            {"kind": kind, "label": label, **folder_report(root, relative)}
            for kind, label, relative in DATA_FOLDERS
        ],
        "backends": [
            {"label": label, "path": relative, "present": (root / relative).exists()}
            for label, relative in BACKEND_PATHS
        ],
    }


def print_report(report: dict) -> None:
    studio = report["studio"]
    print(f"Portable AI Studio {studio['version']}")
    print(f"  Folder : {studio['root']} ({'writable' if studio['writable'] else 'read-only'})")
    print(f"  System : {studio['os']} {studio['machine']} · Python {studio['python']}")
    print(f"  Disk   : {human(report['disk']['freeBytes'])} free of {human(report['disk']['totalBytes'])}")

    print("\nModels")
    for group in report["models"]:
        print(f"  {group['label']:<22} {group['count']:>3} file(s)  {human(group['bytes']):>10}")
        for item in group["files"][:5]:
            print(f"      - {item['name']} ({human(item['bytes'])})")
        if group["count"] > 5:
            print(f"      … {group['count'] - 5} more")

    print("\nGenerated data")
    for group in report["data"]:
        print(f"  {group['label']:<22} {group['count']:>3} file(s)  {human(group['bytes']):>10}")

    print("\nBackends")
    for backend in report["backends"]:
        state = "installed" if backend["present"] else "missing"
        print(f"  {backend['label']:<28} {state}")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Report the contents of a Portable AI Studio folder.")
    parser.add_argument("--root", help="studio folder (defaults to STUDIO_ROOT or the repository root)")
    parser.add_argument("--json", action="store_true", help="machine-readable output")
    args = parser.parse_args(argv)

    root = Path(args.root).expanduser().resolve() if args.root else default_root()
    if not root.exists():
        print(f"Studio folder not found: {root}", file=sys.stderr)
        return 1

    report = build_report(root)
    if args.json:
        print(json.dumps(report, indent=2))
    else:
        print_report(report)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
