#!/usr/bin/env python3
"""Playwright check for the 10-animal audio lab on an iPhone viewport."""
from __future__ import annotations

import http.server
import socketserver
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
LAB = ROOT / "lab-animais"


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def log_message(self, format, *args):
        return


def main() -> None:
    httpd = socketserver.TCPServer(("127.0.0.1", 0), Handler)
    port = httpd.server_address[1]
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    base = f"http://127.0.0.1:{port}/lab-animais/"

    errors: list[str] = []
    failed: list[str] = []

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        context = browser.new_context(
            viewport={"width": 390, "height": 844},
            is_mobile=True,
            has_touch=True,
            user_agent=(
                "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) "
                "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 "
                "Mobile/15E148 Safari/604.1"
            ),
        )
        page = context.new_page()
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
        page.on("response", lambda response: failed.append(f"{response.status} {response.url}") if response.status >= 400 else None)

        page.goto(base, wait_until="networkidle")
        page.wait_for_selector('[data-testid="card-cachorro"]')
        assert page.locator(".card").count() == 10

        page.locator('[data-testid="unlock-btn"]').click()
        page.wait_for_function("() => window.LabAnimais && window.LabAnimais.isReady()")
        ready_text = page.locator('[data-testid="audio-ready"]').inner_text()
        assert "10 sons prontos" in ready_text
        assert page.evaluate("() => window.LabAnimais.decodedCount()") == 10

        page.evaluate("() => { window.__tapAt = performance.now(); }")
        page.locator('[data-testid="card-cachorro"]').click()
        page.wait_for_function("() => window.LabAnimais.getActiveId() === 'cachorro'")
        latency = page.evaluate("() => window.LabAnimais.getLastPlayAt() - window.__tapAt")
        assert latency < 200, f"playback latency {latency:.1f}ms"

        starts_before = page.evaluate("() => window.LabAnimais.getPlayStarts()")
        page.locator('[data-testid="card-cachorro"]').click()
        page.wait_for_timeout(80)
        starts_after = page.evaluate("() => window.LabAnimais.getPlayStarts()")
        assert starts_after == starts_before, "same-card tap stacked audio"
        assert page.evaluate("() => window.LabAnimais.getActiveId()") == "cachorro"

        page.locator('[data-testid="card-gato"]').click()
        page.wait_for_function("() => window.LabAnimais.getActiveId() === 'gato'")
        assert page.evaluate("() => window.LabAnimais.getPlayStarts()") == starts_before + 1

        # Direct asset checks
        for animal_id in [
            "cachorro", "gato", "vaca", "leao", "galo",
            "elefante", "lobo", "coruja", "golfinho", "sapo",
        ]:
            photo = page.request.get(f"{base}assets/photos/{animal_id}.jpg")
            audio = page.request.get(f"{base}assets/audio/{animal_id}.mp3")
            assert photo.status == 200, photo.status
            assert audio.status == 200, audio.status
            assert len(audio.body()) > 8000

        browser.close()

    httpd.shutdown()

    if errors:
        raise SystemExit("console/page errors: " + "; ".join(errors))
    if failed:
        raise SystemExit("failed requests: " + "; ".join(failed))
    print(f"OK: iPhone 390x844 lab check passed, tap latency {latency:.1f}ms")


if __name__ == "__main__":
    main()
