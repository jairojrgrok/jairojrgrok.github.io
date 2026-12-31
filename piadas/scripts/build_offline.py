#!/usr/bin/env python3
"""Build a single offline HTML file with catalog, images, audio, CSS and JS."""
from __future__ import annotations

import base64
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = Path("/opt/cursor/artifacts/piadas-narradas.html")


def data_uri(path: Path, mime: str) -> str:
    payload = base64.b64encode(path.read_bytes()).decode("ascii")
    return f"data:{mime};base64,{payload}"


def main() -> None:
    catalog = json.loads((ROOT / "data" / "jokes.json").read_text(encoding="utf-8"))
    for joke in catalog["jokes"]:
        joke["image"] = data_uri(ROOT / joke["image"], "image/webp")
        joke["audio"] = data_uri(ROOT / joke["audio"], "audio/mpeg")

    html = (ROOT / "index.html").read_text(encoding="utf-8")
    css = (ROOT / "styles.css").read_text(encoding="utf-8")
    audio_js = (ROOT / "js" / "audio.js").read_text(encoding="utf-8")
    app_js = (ROOT / "js" / "app.js").read_text(encoding="utf-8")
    embedded = json.dumps(catalog, ensure_ascii=False)

    html = html.replace('<link rel="stylesheet" href="styles.css">', f"<style>\n{css}\n</style>")
    html = html.replace('<script src="js/audio.js"></script>', f"<script>\n{audio_js}\n</script>")
    html = html.replace(
        '<script src="js/app.js"></script>',
        "<script>window.PIADAS_CATALOG = "
        + embedded
        + ";</script>\n<script>\n"
        + app_js
        + "\n</script>",
    )
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(html, encoding="utf-8")
    size_mb = OUT.stat().st_size / (1024 * 1024)
    print(f"wrote {OUT} ({size_mb:.2f} MB)")
    if size_mb > 25:
        raise SystemExit("offline file is larger than 25 MB")


if __name__ == "__main__":
    main()
