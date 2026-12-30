#!/usr/bin/env python3
"""Check that every joke has an image, a narration and matching catalog fields."""
from __future__ import annotations

import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CATALOG = json.loads((ROOT / "data" / "jokes.json").read_text(encoding="utf-8"))


def probe(path: Path) -> dict:
    raw = subprocess.check_output(
        [
            "ffprobe", "-v", "error",
            "-select_streams", "a:0",
            "-show_entries", "stream=sample_rate,channels,bit_rate:format=duration",
            "-of", "json", str(path),
        ],
        text=True,
    )
    return json.loads(raw)


def main() -> None:
    jokes = CATALOG["jokes"]
    if len(jokes) != 15:
        raise SystemExit(f"expected 15 jokes, got {len(jokes)}")
    ids = [joke["id"] for joke in jokes]
    if len(set(ids)) != 15:
        raise SystemExit("joke ids must be unique")
    for joke in jokes:
        image = ROOT / joke["image"]
        audio = ROOT / joke["audio"]
        if not image.is_file():
            raise SystemExit(f"missing image {image}")
        if not audio.is_file():
            raise SystemExit(f"missing audio {audio}")
        if image.stat().st_size < 8000:
            raise SystemExit(f"image too small {image}")
        info = probe(audio)
        stream = info["streams"][0]
        duration = float(info["format"]["duration"])
        if int(stream["sample_rate"]) != 44100 or int(stream["channels"]) != 1:
            raise SystemExit(f"bad audio format {audio}: {stream}")
        if duration < 4:
            raise SystemExit(f"narration too short {audio}: {duration}")
        if not joke.get("lines") or joke.get("punchAt") is None:
            raise SystemExit(f"missing cues for {joke['id']}")
        punches = [line for line in joke["lines"] if line.get("punch")]
        if not punches:
            raise SystemExit(f"no punchline marked for {joke['id']}")
        print(f"{joke['id']:12} {duration:5.1f}s punch@{joke['punchAt']:.2f} {audio.stat().st_size}B")
    print("ok 15 jokes")


if __name__ == "__main__":
    main()
