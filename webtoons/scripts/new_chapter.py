#!/usr/bin/env python3
"""Converte um capítulo em texto puro para chapter.json.

Marcadores de arte:

    [DIREÇÃO DE ARTE 1 — plano geral]
    Descrição da imagem na linha seguinte.

A linha imediatamente após cada marcador vira o alt do bloco de imagem,
com src img/0N.webp (N com dois dígitos).

Este script gera narração, diálogo, ênfase, quebras, imagens e o fim.
Janelas de sistema entram depois, direto no chapter.json:

    {"type":"system","text":"O sistema despertou."}

    {"type":"status","title":"STATUS","rows":[{"label":"Nome","value":"Kothe"},{"label":"HP","value":"130 / 130","bar":1.0}],"sections":[{"title":"Habilidades","items":["Combate Desarmado (Nv. 1)"]}],"highlight":["Sorte"],"note":"opcional"}

`bar` (0-1) desenha uma barra fina. Rótulos listados em `highlight` ganham o visual anômalo. Campos desconhecidos são ignorados pelo leitor.

Uso:
    python3 scripts/new_chapter.py --input cap.txt --output series/kothe/cap-003/chapter.json --number 3 --title "Título"
    python3 scripts/new_chapter.py --input cap.txt --number 3 --title "Título"
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

ART_RE = re.compile(
    r"^\[DIRE[CÇ][AÃ]O DE ARTE\s+(\d+)\s*[—\-–:]\s*(.*?)\]\s*$",
    re.IGNORECASE,
)
BREAK_RE = re.compile(r"^(\*\s*\*\s*\*|---|\*\*\*|⁂)$")
END_RE = re.compile(r"^fim do cap[ií]tulo\b", re.IGNORECASE)
EMPHASIS_RE = re.compile(r"^\*(.+)\*$|^_(.+)_$")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Converte texto de capítulo em chapter.json")
    parser.add_argument("--input", "-i", required=True, help="Arquivo de texto do capítulo")
    parser.add_argument("--output", "-o", help="Caminho de saída do chapter.json (padrão: stdout)")
    parser.add_argument("--number", "-n", type=int, required=True, help="Número do capítulo")
    parser.add_argument("--title", "-t", required=True, help="Título do capítulo")
    parser.add_argument(
        "--layout",
        default="full",
        choices=["hero", "full", "panel", "tall"],
        help="Layout padrão das imagens (a primeira imagem usa hero, salvo se você mudar)",
    )
    return parser.parse_args()


def flush_paragraph(lines: list[str], blocks: list[dict]) -> None:
    text = " ".join(part.strip() for part in lines if part.strip()).strip()
    lines.clear()
    if not text:
        return
    if END_RE.match(text):
        blocks.append({"type": "end", "text": text})
        return
    emphasis = EMPHASIS_RE.match(text)
    if emphasis:
        blocks.append({"type": "emphasis", "text": (emphasis.group(1) or emphasis.group(2) or "").strip()})
        return
    if text.startswith("—") or text.startswith("- "):
        blocks.append({"type": "dialogue", "text": text if text.startswith("—") else "— " + text[2:].strip()})
        return
    blocks.append({"type": "text", "text": text})


def convert(raw: str, number: int, title: str, default_layout: str) -> dict:
    lines = raw.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    blocks: list[dict] = []
    paragraph: list[str] = []
    image_count = 0
    i = 0
    while i < len(lines):
        line = lines[i]
        stripped = line.strip()
        art = ART_RE.match(stripped)
        if art:
            flush_paragraph(paragraph, blocks)
            image_count += 1
            num = int(art.group(1) or image_count)
            direction = (art.group(2) or "").strip()
            description = ""
            j = i + 1
            while j < len(lines) and not lines[j].strip():
                j += 1
            if j < len(lines) and not ART_RE.match(lines[j].strip()):
                description = lines[j].strip()
                i = j
            alt = description or direction or f"Ilustração {num}"
            layout = "hero" if image_count == 1 else default_layout
            blocks.append(
                {
                    "type": "image",
                    "src": f"img/{num:02d}.webp",
                    "alt": alt,
                    "layout": layout,
                }
            )
            i += 1
            continue
        if not stripped:
            flush_paragraph(paragraph, blocks)
            i += 1
            continue
        if BREAK_RE.match(stripped):
            flush_paragraph(paragraph, blocks)
            blocks.append({"type": "break"})
            i += 1
            continue
        paragraph.append(stripped)
        i += 1
    flush_paragraph(paragraph, blocks)
    if not any(block.get("type") == "end" for block in blocks):
        blocks.append({"type": "end", "text": f"Fim do Capítulo {number}"})
    return {"number": number, "title": title, "blocks": blocks}


def main() -> int:
    args = parse_args()
    source = Path(args.input)
    if not source.is_file():
        print(f"Arquivo não encontrado: {source}", file=sys.stderr)
        return 1
    chapter = convert(source.read_text(encoding="utf-8"), args.number, args.title, args.layout)
    payload = json.dumps(chapter, ensure_ascii=False, indent=2) + "\n"
    if args.output:
        out = Path(args.output)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(payload, encoding="utf-8")
        print(f"Escreveu {out} com {len(chapter['blocks'])} blocos.")
    else:
        sys.stdout.write(payload)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
