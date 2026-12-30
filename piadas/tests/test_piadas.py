#!/usr/bin/env python3
"""Playwright checks for the Hora da Piada page."""
from __future__ import annotations

import http.server
import json
import os
import socketserver
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
PAGE = ROOT / "piadas"
ARTIFACTS = Path("/opt/cursor/artifacts")
ARTIFACTS.mkdir(parents=True, exist_ok=True)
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


def load_jokes():
    data = json.loads((PAGE / "data" / "jokes.json").read_text(encoding="utf-8"))
    return data["jokes"]


def attach(page, errors, missing):
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
    page.on(
        "response",
        lambda response: missing.append(f"{response.status} {response.url}")
        if response.status >= 400
        else None,
    )


def wait_ready(page):
    page.wait_for_selector("body[data-ready='true']", timeout=15000)
    page.wait_for_selector("[data-testid='grid'] .card", timeout=10000)


def assert_no_overflow(page, label):
    metrics = page.evaluate(
        """() => ({
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth
        })"""
    )
    if metrics["scrollWidth"] > metrics["clientWidth"] + 1:
        raise AssertionError(f"horizontal overflow on {label}: {metrics}")


def open_card(page, joke_id):
    page.click(f"[data-testid='card-{joke_id}']")
    page.wait_for_selector("[data-testid='player']:not([hidden])", timeout=8000)
    page.wait_for_function(
        """(id) => window.Piadas && window.Piadas.audio.getCurrentId() === id""",
        arg=joke_id,
        timeout=8000,
    )


def run_viewport(browser, name, viewport, jokes, user_agent=None):
    context_kwargs = {"viewport": viewport}
    if user_agent:
        context_kwargs["user_agent"] = user_agent
        context_kwargs["is_mobile"] = True
        context_kwargs["has_touch"] = True
    context = browser.new_context(**context_kwargs)
    page = context.new_page()
    errors = []
    missing = []
    attach(page, errors, missing)
    page.goto(BASE + "/piadas/", wait_until="networkidle")
    wait_ready(page)
    cards = page.locator("[data-testid='grid'] .card")
    if cards.count() != 15:
        raise AssertionError(f"{name}: expected 15 cards, got {cards.count()}")
    titles = page.locator("[data-testid='grid'] .card strong").all_text_contents()
    expected_titles = [joke["title"] for joke in jokes]
    if titles != expected_titles:
        raise AssertionError(f"{name}: titles mismatch {titles}")
    assert_no_overflow(page, name + " home")
    if name.endswith("desktop"):
        page.screenshot(path=str(ARTIFACTS / "piadas_home_desktop.png"), full_page=True)
    if name.endswith("iphone"):
        page.screenshot(path=str(ARTIFACTS / "piadas_home_iphone.png"), full_page=True)

    for joke in jokes:
        open_card(page, joke["id"])
        page.click("[data-testid='pause']")
        page.wait_for_function("() => window.Piadas.audio.isPaused()", timeout=3000)
        shown_title = page.locator("[data-testid='joke-title']").inner_text()
        if shown_title != joke["title"]:
            raise AssertionError(f"{name}: title {shown_title} != {joke['title']}")
        setup = [line["text"] for line in joke["lines"] if not line.get("punch")]
        visible = page.locator("[data-testid='transcript'] .txt").all_text_contents()
        if visible != setup:
            raise AssertionError(f"{name}: setup text mismatch for {joke['id']}: {visible}")
        punch_hidden = page.locator("[data-testid='punch-wait']").is_visible()
        if not punch_hidden:
            raise AssertionError(f"{name}: punchline revealed too early for {joke['id']}")
        page.click("[data-testid='pause']")
        page.wait_for_function("() => !window.Piadas.audio.isPaused()", timeout=3000)
        playing = page.evaluate(
            """() => {
              const a = window.Piadas.audio.getPlayer();
              return {
                paused: a.paused,
                currentId: window.Piadas.audio.getCurrentId(),
                channels: window.Piadas.audio.getActiveChannels(),
                src: a.currentSrc || a.src
              };
            }"""
        )
        if playing["paused"] or playing["channels"] != 1 or playing["currentId"] != joke["id"]:
            raise AssertionError(f"{name}: narration not playing for {joke['id']}: {playing}")
        if joke["id"] not in playing["src"] and "blob:" not in playing["src"]:
            raise AssertionError(f"{name}: unexpected audio src {playing['src']}")
        page.click("[data-testid='back']")
        page.wait_for_selector("[data-testid='home']:not([hidden])")
        stopped = page.evaluate(
            """() => ({
              id: window.Piadas.audio.getCurrentId(),
              channels: window.Piadas.audio.getActiveChannels(),
              paused: window.Piadas.audio.getPlayer().paused
            })"""
        )
        if stopped["id"] or stopped["channels"] or not stopped["paused"]:
            raise AssertionError(f"{name}: leaving joke did not stop audio: {stopped}")

    # punchline appears after seeking near the end of the first joke
    first = jokes[0]
    open_card(page, first["id"])
    page.evaluate(
        """(punchAt) => {
          const a = window.Piadas.audio.getPlayer();
          a.currentTime = Math.max(0, punchAt + 0.05);
          a.dispatchEvent(new Event('timeupdate'));
        }""",
        first["punchAt"],
    )
    page.wait_for_function("() => window.Piadas.app.isPunchRevealed()", timeout=4000)
    punch_texts = page.locator("[data-testid='transcript'] .line.punch .txt").all_text_contents()
    expected_punch = [line["text"] for line in first["lines"] if line.get("punch")]
    if punch_texts != expected_punch:
        raise AssertionError(f"{name}: punchline text mismatch {punch_texts}")
    if name.endswith("desktop"):
        page.screenshot(path=str(ARTIFACTS / "piadas_joke_desktop.png"), full_page=True)
    if name.endswith("iphone"):
        page.screenshot(path=str(ARTIFACTS / "piadas_joke_iphone.png"), full_page=True)

    page.click("[data-testid='pause']")
    page.wait_for_function("() => window.Piadas.audio.isPaused()", timeout=3000)
    page.click("[data-testid='pause']")
    page.wait_for_function("() => !window.Piadas.audio.isPaused()", timeout=3000)
    page.click("[data-testid='replay']")
    page.wait_for_function("() => window.Piadas.app.isPunchRevealed() === false", timeout=3000)
    page.click("[data-testid='next']")
    page.wait_for_function(
        """(id) => window.Piadas.audio.getCurrentId() === id""",
        arg=jokes[1]["id"],
        timeout=5000,
    )
    page.click("[data-testid='prev']")
    page.wait_for_function(
        """(id) => window.Piadas.audio.getCurrentId() === id""",
        arg=jokes[0]["id"],
        timeout=5000,
    )

    # rapid switching must never overlap
    page.click("[data-testid='back']")
    wait_ready(page)
    ids = [joke["id"] for joke in jokes]
    for i in range(24):
        joke_id = ids[i % len(ids)]
        if page.evaluate("() => window.Piadas.app.getScreen()") != "home":
            page.click("[data-testid='back']")
            page.wait_for_selector("[data-testid='home']:not([hidden])")
        page.click(f"[data-testid='card-{joke_id}']")
        page.wait_for_selector("[data-testid='player']:not([hidden])")
        page.wait_for_timeout(40)
        if i % 3 == 0:
            page.click("[data-testid='next']")
            page.wait_for_timeout(30)
        if i % 4 == 0:
            page.click("[data-testid='back']")
            page.wait_for_selector("[data-testid='home']:not([hidden])")
    channels = page.evaluate("() => window.Piadas.audio.getActiveChannels()")
    current = page.evaluate("() => window.Piadas.audio.getCurrentId()")
    screen = page.evaluate("() => window.Piadas.app.getScreen()")
    if screen == "home" and (channels or current):
        raise AssertionError(f"{name}: audio still active on home after chaos")
    if channels > 1:
        raise AssertionError(f"{name}: overlapping channels {channels}")

    # keyboard
    if screen != "home":
        page.keyboard.press("Escape")
        page.wait_for_selector("[data-testid='home']:not([hidden])")
    page.locator("[data-testid='card-pato']").focus()
    page.keyboard.press("Enter")
    page.wait_for_selector("[data-testid='player']:not([hidden])")
    page.keyboard.press(" ")
    page.wait_for_function("() => window.Piadas.audio.isPaused()", timeout=3000)
    page.keyboard.press("Escape")
    page.wait_for_selector("[data-testid='home']:not([hidden])")

    if errors:
        raise AssertionError(f"{name}: console/page errors: {errors}")
    if missing:
        raise AssertionError(f"{name}: missing assets: {missing}")
    context.close()
    print(f"ok {name}")


def main():
    jokes = load_jokes()
    if len(jokes) != 15:
        raise SystemExit("catalog must have 15 jokes")
    httpd = socketserver.TCPServer(("127.0.0.1", 0), Handler)
    port = httpd.server_address[1]
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    global BASE
    BASE = f"http://127.0.0.1:{port}"
    try:
        with sync_playwright() as playwright:
            engines = [("chromium", playwright.chromium)]
            try:
                probe = playwright.webkit.launch()
                probe.close()
                engines.append(("webkit", playwright.webkit))
            except Exception as exc:  # noqa: BLE001
                raise SystemExit(f"WebKit unavailable: {exc}")
            for engine_name, engine in engines:
                browser = engine.launch()
                run_viewport(browser, f"{engine_name}-iphone", {"width": 390, "height": 844}, jokes, IPHONE_UA)
                run_viewport(browser, f"{engine_name}-desktop", {"width": 1280, "height": 800}, jokes)
                browser.close()
    finally:
        httpd.shutdown()
    print("all checks passed")


if __name__ == "__main__":
    main()
