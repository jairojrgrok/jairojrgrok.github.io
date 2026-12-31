#!/usr/bin/env python3
"""Generate narration and caption timings without adding the card to the catalog."""
from __future__ import annotations

import argparse
import asyncio
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPTS))

from add_card import load_json, prepare  # noqa: E402
from build_audio import build_joke  # noqa: E402

TIMED = Path("/tmp/piadas-stage2/timed")


async def produce(path: Path) -> None:
    joke = prepare(load_json(path))
    print("gerando narração de", joke["id"])
    await build_joke(joke)
    TIMED.mkdir(parents=True, exist_ok=True)
    dest = TIMED / f"{joke['id']}.json"
    dest.write_text(json.dumps(joke, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"timed {dest}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Gera áudio e tempos sem publicar o cartão")
    parser.add_argument("script")
    args = parser.parse_args()
    asyncio.run(produce(Path(args.script).resolve()))


if __name__ == "__main__":
    main()
