#!/usr/bin/env python3
"""Check that every joke has an image, a narration and matching catalog fields."""
from __future__ import annotations

import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CATALOG_PATH = ROOT / "data" / "jokes.json"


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


def lin(channel: float) -> float:
    value = channel / 255
    return value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4


def luminance(color: str) -> float:
    raw = color.lstrip("#")
    red, green, blue = int(raw[0:2], 16), int(raw[2:4], 16), int(raw[4:6], 16)
    return 0.2126 * lin(red) + 0.7152 * lin(green) + 0.0722 * lin(blue)


def contrast(a: str, b: str) -> float:
    lighter, darker = sorted((luminance(a), luminance(b)), reverse=True)
    return (lighter + 0.05) / (darker + 0.05)


def check_paint(label: str, paint: dict) -> None:
    needed = ("background", "color", "activeBackground", "activeColor")
    missing = [key for key in needed if not paint.get(key)]
    if missing:
        raise SystemExit(f"{label}: faltam cores {missing}")
    pairs = (
        (paint["background"], paint["color"]),
        (paint["activeBackground"], paint["activeColor"]),
    )
    for background, color in pairs:
        ratio = contrast(background, color)
        if ratio < 4.5:
            raise SystemExit(f"{label}: contraste {ratio:.2f} abaixo de WCAG AA")


def validate_joke(joke: dict, catalog: dict | None = None) -> None:
    joke_id = joke.get("id")
    if not joke_id:
        raise SystemExit("cartão sem id")
    image = ROOT / joke["image"]
    audio = ROOT / joke["audio"]
    if not image.is_file():
        raise SystemExit(f"falta a imagem {image}")
    if not audio.is_file():
        raise SystemExit(f"falta o áudio {audio}")
    if image.stat().st_size < 8000:
        raise SystemExit(f"imagem pequena demais: {image}")
    info = probe(audio)
    stream = info["streams"][0]
    duration = float(info["format"]["duration"])
    if int(stream["sample_rate"]) != 44100 or int(stream["channels"]) != 1:
        raise SystemExit(f"formato de áudio inválido {audio}: {stream}")
    if duration < 3:
        raise SystemExit(f"narração curta demais {audio}: {duration}")
    if not joke.get("lines") or joke.get("punchAt") is None:
        raise SystemExit(f"faltam tempos de legenda em {joke_id}")
    punches = [line for line in joke["lines"] if line.get("punch")]
    if not punches:
        raise SystemExit(f"nenhum final marcado em {joke_id}")
    for line in joke["lines"]:
        if not line.get("speaker") or not line.get("text"):
            raise SystemExit(f"linha incompleta em {joke_id}")
        if line.get("start") is None or line.get("end") is None:
            raise SystemExit(f"linha sem tempo em {joke_id}")
    if catalog:
        narrator = catalog.get("narrator")
        speakers = catalog.get("speakers") or {}
        if narrator and narrator in speakers:
            check_paint(f"narrador {narrator}", speakers[narrator])
        for paint in catalog.get("palette") or []:
            check_paint("palette", paint)
        for name, paint in (joke.get("speakers") or {}).items():
            check_paint(f"{joke_id}:{name}", paint)


def main() -> None:
    catalog = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    jokes = catalog.get("jokes") or []
    if not jokes:
        raise SystemExit("o catálogo não tem cartões")
    ids = [joke["id"] for joke in jokes]
    if len(set(ids)) != len(ids):
        raise SystemExit("os ids dos cartões precisam ser únicos")
    narrator = catalog.get("narrator")
    if not narrator:
        raise SystemExit("o catálogo precisa de 'narrator'")
    if narrator not in (catalog.get("speakers") or {}):
        raise SystemExit("a cor do narrador precisa estar em speakers")
    if not catalog.get("palette"):
        raise SystemExit("o catálogo precisa de uma palette para falantes novos")
    for joke in jokes:
        validate_joke(joke, catalog)
        print(f"{joke['id']:12} {joke.get('duration', 0):5.1f}s final@{joke['punchAt']:.2f}")
    print(f"ok {len(jokes)} cartões")


if __name__ == "__main__":
    main()
