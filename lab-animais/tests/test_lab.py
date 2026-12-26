#!/usr/bin/env python3
"""Playwright check for the 10-animal audio lab on an iPhone viewport."""
from __future__ import annotations

import http.server
import socketserver
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
ANIMALS = [
    "cachorro", "gato", "vaca", "leao", "galo",
    "elefante", "lobo", "coruja", "golfinho", "sapo",
]
IPHONE_UA = (
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) "
    "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 "
    "Mobile/15E148 Safari/604.1"
)


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def log_message(self, format, *args):
        return


def launch_engines(playwright):
    engines = [("chromium", playwright.chromium)]
    try:
        browser = playwright.webkit.launch()
        browser.close()
        engines.append(("webkit", playwright.webkit))
    except Exception as exc:  # noqa: BLE001
        print(f"WebKit unavailable, Chromium only: {exc}")
    return engines


def attach_probe(page, errors, failed):
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
    page.on(
        "response",
        lambda response: failed.append(f"{response.status} {response.url}") if response.status >= 400 else None,
    )


def decode_all_clips(page):
    return page.evaluate(
        """async (ids) => {
          const AC = window.AudioContext || window.webkitAudioContext;
          const ctx = new AC();
          const out = [];
          for (const id of ids) {
            const res = await fetch('assets/audio/' + id + '.mp3');
            if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + id);
            const bytes = await res.arrayBuffer();
            const buffer = await ctx.decodeAudioData(bytes.slice(0));
            out.push({ id, duration: buffer.duration, length: buffer.length, sampleRate: buffer.sampleRate });
          }
          await ctx.close();
          return out;
        }""",
        ANIMALS,
    )


def run_engine(playwright, engine_name, engine, base):
    errors: list[str] = []
    failed: list[str] = []
    browser = engine.launch()
    context = browser.new_context(
        viewport={"width": 390, "height": 844},
        is_mobile=True,
        has_touch=True,
        user_agent=IPHONE_UA,
    )
    page = context.new_page()
    attach_probe(page, errors, failed)

    page.goto(base, wait_until="networkidle")
    page.wait_for_selector('[data-testid="card-cachorro"]')
    assert page.locator(".card").count() == 10
    page.wait_for_function("() => window.LabAnimais && window.LabAnimais.blobCount() === 10")

    decoded = decode_all_clips(page)
    assert len(decoded) == 10, decoded
    for item in decoded:
        assert item["duration"] > 1.0, item
        assert item["length"] > 1000, item

    page.locator('[data-testid="unlock-btn"]').click()
    page.wait_for_function("() => window.LabAnimais && window.LabAnimais.isUnlocked()")
    page.wait_for_function("() => window.LabAnimais.getContextState() === 'running'")
    page.wait_for_function("() => window.LabAnimais && window.LabAnimais.isReady()")
    ready_text = page.locator('[data-testid="audio-ready"]').inner_text()
    assert "10 sons prontos" in ready_text
    assert page.evaluate("() => window.LabAnimais.decodedCount()") == 10
    assert page.evaluate("() => window.LabAnimais.getContextState()") == "running"
    session = page.evaluate("() => window.LabAnimais.getAudioSessionType()")
    if session not in ("unsupported", "error"):
        assert session == "playback", session
    assert page.evaluate("() => window.LabAnimais.isHtmlUnlocked()")

    page.evaluate("() => { window.__tapAt = performance.now(); }")
    page.locator('[data-testid="card-cachorro"]').click()
    page.wait_for_function("() => window.LabAnimais.getActiveId() === 'cachorro'")
    latency = page.evaluate("() => window.LabAnimais.getLastPlayAt() - window.__tapAt")
    assert latency < 100, f"{engine_name} playback latency {latency:.1f}ms"

    starts_before = page.evaluate("() => window.LabAnimais.getPlayStarts()")
    page.locator('[data-testid="card-cachorro"]').click()
    page.wait_for_timeout(80)
    starts_after = page.evaluate("() => window.LabAnimais.getPlayStarts()")
    assert starts_after == starts_before, "same-card tap stacked audio"
    assert page.evaluate("() => window.LabAnimais.getActiveId()") == "cachorro"

    page.locator('[data-testid="card-gato"]').click()
    page.wait_for_function("() => window.LabAnimais.getActiveId() === 'gato'")
    assert page.evaluate("() => window.LabAnimais.getPlayStarts()") == starts_before + 1

    # Fallback: suspend Web Audio and confirm the pre-unlocked <audio> plays the blob URL.
    page.wait_for_function("() => window.LabAnimais.getActiveId() === null", timeout=8000)
    page.evaluate("() => window.LabAnimais.suspendContext()")
    page.wait_for_function("() => window.LabAnimais.getContextState() !== 'running'")
    page.locator('[data-testid="card-vaca"]').click()
    page.wait_for_function("() => window.LabAnimais.getActiveId() === 'vaca'")
    page.wait_for_function("() => (window.LabAnimais.getHtmlSrc() || '').indexOf('blob:') === 0")
    mode = page.evaluate("() => window.LabAnimais.getLastPlayMode()")
    html_src = page.evaluate("() => window.LabAnimais.getHtmlSrc()")
    blob = page.evaluate("() => window.LabAnimais.getBlobUrl('vaca')")
    assert mode == "html", f"{engine_name} expected html fallback, got {mode}"
    assert blob.startswith("blob:"), blob
    assert html_src.startswith("blob:"), html_src
    assert page.evaluate("() => window.LabAnimais.isHtmlPaused()") is False

    for animal_id in ANIMALS:
        photo = page.request.get(f"{base}assets/photos/{animal_id}.jpg")
        audio = page.request.get(f"{base}assets/audio/{animal_id}.mp3")
        assert photo.status == 200, photo.status
        assert audio.status == 200, audio.status
        assert len(audio.body()) > 8000

    browser.close()
    if errors:
        raise SystemExit(f"{engine_name} console/page errors: " + "; ".join(errors))
    if failed:
        raise SystemExit(f"{engine_name} failed requests: " + "; ".join(failed))
    return latency


def main() -> None:
    httpd = socketserver.TCPServer(("127.0.0.1", 0), Handler)
    port = httpd.server_address[1]
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    base = f"http://127.0.0.1:{port}/lab-animais/"

    latencies = {}
    with sync_playwright() as playwright:
        for engine_name, engine in launch_engines(playwright):
            latencies[engine_name] = run_engine(playwright, engine_name, engine, base)

    httpd.shutdown()
    summary = ", ".join(f"{name} {value:.1f}ms" for name, value in latencies.items())
    print(f"OK: iPhone 390x844 lab check passed ({summary})")


if __name__ == "__main__":
    main()
