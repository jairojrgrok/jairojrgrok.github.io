#!/usr/bin/env python3
"""Verify that every animals.json entry has a valid photo and a non-silent MP3."""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "data" / "animals.json"


def mean_volume(path: Path) -> float:
    out = subprocess.check_output(
        ["ffmpeg", "-i", str(path), "-af", "volumedetect", "-f", "null", "-"],
        stderr=subprocess.STDOUT,
        text=True,
    )
    for line in out.splitlines():
        if "mean_volume:" in line:
            return float(line.split("mean_volume:")[1].split("dB")[0].strip())
    raise RuntimeError(f"no mean_volume for {path}")


def probe_mp3(path: Path) -> None:
    subprocess.check_call(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", str(path)],
        stdout=subprocess.DEVNULL,
    )


def main() -> int:
    data = json.loads(CATALOG.read_text(encoding="utf-8"))
    animals = data.get("animals") or []
    errors = []
    if len(animals) < 1:
        errors.append("animals.json has no animals")
    ids = set()
    for animal in animals:
        aid = animal.get("id")
        if not aid or aid in ids:
            errors.append(f"duplicate or missing id: {aid}")
        ids.add(aid)
        photo = ROOT / animal["photo"]
        sound = ROOT / animal["sound"]
        if not photo.is_file():
            errors.append(f"missing photo {photo}")
        else:
            if photo.stat().st_size <= 3000:
                errors.append(f"photo too small {photo}")
            try:
                with Image.open(photo) as im:
                    im.verify()
                with Image.open(photo) as im:
                    if im.size[0] < 200 or im.size[1] < 200:
                        errors.append(f"photo dimensions too small {photo} {im.size}")
            except Exception as exc:  # noqa: BLE001
                errors.append(f"corrupt photo {photo}: {exc}")
        if not sound.is_file():
            errors.append(f"missing sound {sound}")
        else:
            try:
                probe_mp3(sound)
                vol = mean_volume(sound)
                if vol <= -45:
                    errors.append(f"silent sound {sound} mean_volume={vol}")
            except Exception as exc:  # noqa: BLE001
                errors.append(f"bad sound {sound}: {exc}")
    if errors:
        print("FAIL")
        for err in errors:
            print(" -", err)
        return 1
    print(f"OK {len(animals)} animals, photos and sounds verified")
    return 0


if __name__ == "__main__":
    sys.exit(main())
