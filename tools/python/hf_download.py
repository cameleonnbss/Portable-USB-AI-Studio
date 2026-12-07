#!/usr/bin/env python3
"""Portable AI Studio — resumable Hugging Face downloader.

Useful when a model must be fetched from a terminal (headless server, SSH, a
slow USB stick) or when the browser download was interrupted: the transfer
resumes from the bytes already on disk instead of starting over.

    python3 tools/python/hf_download.py \
      https://huggingface.co/mradermacher/Qwen2.5-7B-Instruct-abliterated-GGUF/resolve/main/Qwen2.5-7B-Instruct-abliterated.Q4_K_M.gguf \
      --dest app/llm-models

    HF_TOKEN=hf_xxx python3 tools/python/hf_download.py <gated-url> --dest app/llm-models

A gated repository needs a read token; the token is only sent to
huggingface.co and is never written to disk.
"""

from __future__ import annotations

import argparse
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

CHUNK = 1024 * 1024


def human(bytes_value: float) -> str:
    size = float(bytes_value or 0)
    for unit in ("B", "KB", "MB", "GB", "TB"):
        if size < 1024 or unit == "TB":
            return f"{size:.0f} {unit}" if unit == "B" else f"{size:.1f} {unit}"
        size /= 1024
    return f"{size:.1f} TB"


def http_get(url: str, token: str | None, offset: int = 0):
    headers = {"User-Agent": "PortableAIStudio/1.5"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    if offset:
        headers["Range"] = f"bytes={offset}-"
    return urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=60)


def download(url: str, destination: Path, token: str | None = None, expected_name: str | None = None) -> Path:
    destination.mkdir(parents=True, exist_ok=True)
    name = expected_name or Path(url.split("?")[0]).name
    if not name or "/" in name:
        raise SystemExit("Could not work out a filename; pass --name explicitly.")
    target = destination / name
    partial = target.with_suffix(target.suffix + ".part")

    start = partial.stat().st_size if partial.exists() else 0
    try:
        response = http_get(url, token, start)
    except urllib.error.HTTPError as error:
        if error.code == 416 and partial.exists():
            partial.rename(target)
            print(f"Already complete: {target}")
            return target
        if error.code in (401, 403):
            raise SystemExit(f"HTTP {error.code}: this repository probably needs a token (set HF_TOKEN).")
        raise SystemExit(f"HTTP {error.code} while opening {url}")

    status = response.getcode()
    total = None
    if status == 206:
        content_range = response.headers.get("Content-Range", "")
        if "/" in content_range:
            total = int(content_range.rsplit("/", 1)[1])
        print(f"Resuming at {human(start)}")
    else:
        start = 0
        content_length = response.headers.get("Content-Length")
        total = int(content_length) if content_length else None
        if partial.exists():
            partial.unlink()

    written = start
    started = time.time()
    mode = "ab" if status == 206 else "wb"
    with partial.open(mode) as handle:
        while True:
            chunk = response.read(CHUNK)
            if not chunk:
                break
            handle.write(chunk)
            written += len(chunk)
            if total:
                percent = written * 100 / total
                speed = written - start
                speed = speed / max(0.001, time.time() - started)
                sys.stdout.write(
                    f"\r  {percent:5.1f}%  {human(written)} / {human(total)}  {human(speed)}/s"
                )
                sys.stdout.flush()
    response.close()
    sys.stdout.write("\n")

    if total and written != total:
        raise SystemExit(f"Incomplete download: {human(written)} of {human(total)} — run the command again to resume.")

    if target.exists():
        target.unlink()
    partial.rename(target)
    print(f"Saved {target} ({human(written)})")
    return target


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Download a Hugging Face file with resume support.")
    parser.add_argument("url", help="direct resolve URL (https://huggingface.co/<repo>/resolve/main/<file>)")
    parser.add_argument("--dest", default="app/llm-models", help="destination folder (default: app/llm-models)")
    parser.add_argument("--name", help="override the output filename")
    parser.add_argument("--token", default=os.environ.get("HF_TOKEN"), help="Hugging Face token (or HF_TOKEN)")
    args = parser.parse_args(argv)

    if not args.url.startswith("https://"):
        print("Only https:// URLs are accepted.", file=sys.stderr)
        return 2
    destination = Path(args.dest).expanduser().resolve()
    try:
        download(args.url, destination, args.token, args.name)
    except KeyboardInterrupt:
        print("\nInterrupted — the .part file is kept, rerun the command to resume.", file=sys.stderr)
        return 130
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
