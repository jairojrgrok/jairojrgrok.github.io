#!/usr/bin/env python3
"""Add or replace one joke card from a script file.

Usage:
  python3 piadas/scripts/add_card.py piadas/cards/<id>.json
"""
from __future__ import annotations

import argparse
import asyncio
import json
import sys
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "data" / "jokes.json"
SCRIPTS = Path(__file__).resolve().parent
SAO_PAULO = ZoneInfo("America/Sao_Paulo")
KEEP_ON_UPDATE = ("addedAt", "quality", "new")
sys.path.insert(0, str(SCRIPTS))

from build_audio import build_joke  # noqa: E402
from sfx import EFFECTS  # noqa: E402
from verify_assets import validate_joke  # noqa: E402


def fail(message: str) -> None:
    raise SystemExit(f"erro: {message}")


def load_json(path: Path) -> dict:
    if not path.is_file():
        fail(f"não achei o roteiro {path}")
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        fail(f"JSON inválido em {path}: {exc}")
    if not isinstance(data, dict):
        fail("o roteiro precisa ser um objeto JSON")
    return data


def require_text(card: dict, key: str) -> str:
    value = str(card.get(key) or "").strip()
    if not value:
        fail(f"falta o campo '{key}'")
    return value


def prepare(card: dict) -> dict:
    joke_id = require_text(card, "id")
    if not joke_id.replace("-", "").isalnum() or joke_id.lower() != joke_id:
        fail("o id deve usar só letras minúsculas, números e hífen")
    title = require_text(card, "title")
    blurb = require_text(card, "blurb")
    image_alt = require_text(card, "imageAlt")
    lines = card.get("lines")
    if not isinstance(lines, list) or not lines:
        fail("o cartão precisa de pelo menos uma linha em 'lines'")
    speakers = set()
    punches = 0
    cleaned = []
    for index, line in enumerate(lines, start=1):
        if not isinstance(line, dict):
            fail(f"a linha {index} precisa ser um objeto")
        speaker = str(line.get("speaker") or "").strip()
        text = str(line.get("text") or "").strip()
        voice = str(line.get("voice") or "").strip()
        if not speaker:
            fail(f"a linha {index} está sem 'speaker'")
        if not text:
            fail(f"a linha {index} está sem 'text'")
        if not voice:
            fail(f"a linha {index} está sem 'voice'")
        speakers.add(speaker)
        if line.get("punch"):
            punches += 1
        sfx = line.get("sfx") or []
        if isinstance(sfx, dict):
            sfx = [sfx]
        for effect in sfx:
            effect_id = (effect or {}).get("id")
            if effect_id not in EFFECTS:
                known = ", ".join(sorted(EFFECTS))
                fail(f"efeito desconhecido '{effect_id}' na linha {index}. Use: {known}")
        cleaned.append(line)
    if punches < 1:
        fail("marque o final com \"punch\": true em pelo menos uma linha")
    if len(speakers) < 1:
        fail("o cartão precisa de falantes")

    image = ROOT / "assets" / "images" / f"{joke_id}.webp"
    if not image.is_file():
        fail(f"falta a imagem {image.relative_to(ROOT)}")
    if image.stat().st_size < 8000:
        fail(f"a imagem {image.name} está pequena demais")

    joke = {
        "id": joke_id,
        "title": title,
        "blurb": blurb,
        "image": f"assets/images/{joke_id}.webp",
        "imageAlt": image_alt,
        "audio": f"assets/audio/{joke_id}.mp3",
        "lines": cleaned,
    }
    if card.get("speakers"):
        joke["speakers"] = card["speakers"]
    genres = card.get("genres")
    if genres is None and card.get("genre"):
        genres = [card.get("genre")]
    if genres is not None:
        if isinstance(genres, str):
            genres = [genres]
        if not isinstance(genres, list):
            fail("genres precisa ser uma lista de ids, por exemplo [\"caipira\"]")
        cleaned_genres = []
        for item in genres:
            genre_id = str(item or "").strip().lower()
            if not genre_id or not genre_id.replace("-", "").isalnum():
                fail("cada gênero precisa ser um id minúsculo, como caipira")
            if genre_id not in cleaned_genres:
                cleaned_genres.append(genre_id)
        if cleaned_genres:
            joke["genres"] = cleaned_genres
    return joke


def now_added_at() -> str:
    return datetime.now(SAO_PAULO).isoformat(timespec="seconds")


def upsert(joke: dict) -> None:
    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    jokes = catalog.get("jokes") or []
    replaced = False
    for index, current in enumerate(jokes):
        if current.get("id") == joke["id"]:
            kept = dict(joke)
            for key in KEEP_ON_UPDATE:
                if key in current:
                    kept[key] = current[key]
            jokes[index] = kept
            replaced = True
            break
    if not replaced:
        stamped = dict(joke)
        stamped["addedAt"] = now_added_at()
        jokes.append(stamped)
    catalog["jokes"] = jokes
    CATALOG.write_text(json.dumps(catalog, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


async def add_card(path: Path) -> None:
    card = load_json(path)
    joke = prepare(card)
    print("gerando narração de", joke["id"])
    built = await build_joke(joke)
    upsert(joke)
    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    stored = next(item for item in catalog["jokes"] if item["id"] == joke["id"])
    validate_joke(stored, catalog)
    print(
        f"ok {built['id']}: {built['duration']:.1f}s, "
        f"final em {built['punchAt']:.2f}s, {built['bytes']} bytes"
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Gera, valida e adiciona um cartão ao catálogo")
    parser.add_argument("script", help="arquivo JSON do cartão, por exemplo piadas/cards/teste.json")
    args = parser.parse_args()
    asyncio.run(add_card(Path(args.script).resolve()))


if __name__ == "__main__":
    main()
