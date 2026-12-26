#!/usr/bin/env python3
"""Offline Playwright checks for Bichinhos da Memória 2."""
from __future__ import annotations

import http.server
import json
import os
import socketserver
import sys
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
GAME = ROOT / "joguinfantil2"
ARTIFACTS = Path("/opt/cursor/artifacts")
ARTIFACTS.mkdir(parents=True, exist_ok=True)
BASE = os.environ.get("JOGU2_BASE", "")


def load_animals():
    data = json.loads((GAME / "data" / "animals.json").read_text(encoding="utf-8"))
    return data["animals"]


class Probe:
    def __init__(self):
        self.console = []
        self.page_errors = []
        self.not_found = []

    def attach(self, page):
        page.on("console", lambda msg: self.console.append(msg.text) if msg.type == "error" else None)
        page.on("pageerror", lambda err: self.page_errors.append(str(err)))
        page.on("response", lambda res: self.not_found.append(res.url) if res.status == 404 else None)


def wait_ready(page):
    page.wait_for_selector("body[data-ready='true']", timeout=15000)
    page.wait_for_selector("[data-testid='play']", timeout=10000)


def overflow(page):
    return page.evaluate(
        """() => ({
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
          bodyScroll: document.body.scrollWidth,
          inner: window.innerWidth
        })"""
    )


def assert_no_overflow(page, label):
    m = overflow(page)
    if m["scrollWidth"] > m["clientWidth"] + 1 or m["bodyScroll"] > m["inner"] + 1:
        raise AssertionError(f"horizontal overflow on {label}: {m}")


def start_game(page):
    page.click("[data-testid='play']", force=True)
    page.wait_for_selector("[data-testid='phase1']", timeout=8000)


def session_ids(page):
    return page.evaluate("() => window.Bichinhos.app.getState().sessionIds")


def solve_memory(page):
    page.wait_for_selector("[data-testid='phase2']", timeout=10000)
    safety = 0
    while safety < 20:
        safety += 1
        if page.locator("[data-testid='victory']").count():
            return
        if page.locator("[data-testid='phase2']").count() == 0:
            page.wait_for_timeout(400)
            continue
        page.wait_for_function("() => !window.Bichinhos.cards.isBoardLocked()", timeout=15000)
        ids = page.evaluate(
            """() => [...document.querySelectorAll('.memory-card')].map(c => ({
              animal: c.dataset.animal,
              matched: c.classList.contains('is-matched')
            }))"""
        )
        pending = {}
        pair = None
        for i, card in enumerate(ids):
            if card["matched"]:
                continue
            if card["animal"] in pending:
                pair = (pending[card["animal"]], i)
                break
            pending[card["animal"]] = i
        if not pair:
            page.wait_for_timeout(500)
            continue
        cards = page.locator(".memory-card")
        cards.nth(pair[0]).click(force=True)
        page.wait_for_timeout(120)
        cards.nth(pair[1]).click(force=True)
        page.wait_for_function(
            "() => !window.Bichinhos.cards.isBoardLocked() || !!document.querySelector('[data-testid=victory]')",
            timeout=15000,
        )
        page.wait_for_timeout(200)
    if page.locator("[data-testid='victory']").count() == 0:
        raise AssertionError("memory solver did not reach victory")


def run_viewport(browser, width, height, label, shots=False):
    probe = Probe()
    context = browser.new_context(
        viewport={"width": width, "height": height},
        device_scale_factor=2 if width < 500 else 1,
        is_mobile=width < 500,
        has_touch=width < 500,
        locale="pt-BR",
    )
    page = context.new_page()
    probe.attach(page)
    page.goto(f"{BASE}/joguinfantil2/", wait_until="networkidle")
    wait_ready(page)
    badge = page.locator("[data-testid='animal-count-badge']").inner_text()
    animals = load_animals()
    if str(len(animals)) not in badge:
        raise AssertionError(f"badge {badge!r} does not use catalog length {len(animals)}")
    assert_no_overflow(page, f"{label} home")
    if shots:
        page.screenshot(path=str(ARTIFACTS / f"{label}-start.png"), full_page=False)

    # asset HTTP 200
    for animal in animals:
        for key in ("photo", "sound", "audio"):
            url = f"{BASE}/joguinfantil2/{animal[key]}"
            res = page.request.get(url)
            if res.status != 200:
                raise AssertionError(f"{url} status {res.status}")
            if key != "photo" and len(res.body()) < 8000:
                raise AssertionError(f"{url} too small")

    start_game(page)
    ids1 = session_ids(page)
    if len(ids1) != 6:
        raise AssertionError(f"session 1 drew {ids1}")
    assert_no_overflow(page, f"{label} phase1")
    page.wait_for_function("() => window.Bichinhos.audio.blobCount() >= 50", timeout=20000)
    page.wait_for_function("() => window.Bichinhos.audio.getContextState() === 'running'", timeout=8000)
    page.wait_for_function("() => window.Bichinhos.audio.decodedCount() >= 50", timeout=20000)

    first_latency = page.locator(".animal-card").first
    page.evaluate("() => { window.__tapAt = performance.now(); }")
    first_latency.click()
    page.wait_for_function("() => window.Bichinhos.audio.getLastPlayAt() >= window.__tapAt")
    latency = page.evaluate("() => window.Bichinhos.audio.getLastPlayAt() - window.__tapAt")
    if latency >= 100:
        raise AssertionError(f"{label} tap-to-play latency {latency:.1f}ms")
    page.wait_for_function("() => !window.Bichinhos.audio.isSequenceBusy()", timeout=12000)
    page.wait_for_timeout(700)

    # anti-spam: 6 rapid taps on the same card
    first = page.locator(".animal-card").first
    page.evaluate(
        """() => {
          window.__seqEvents = [];
          window.Bichinhos.audio.on((event) => window.__seqEvents.push(event.type));
        }"""
    )
    before = page.evaluate("() => window.Bichinhos.audio.getTriggerCount()")
    for _ in range(6):
        first.click(force=True)
        page.wait_for_timeout(70)
    after = page.evaluate("() => window.Bichinhos.audio.getTriggerCount()")
    if after - before != 1:
        raise AssertionError(f"anti-spam failed: trigger delta {after - before}")
    channels = page.evaluate("() => window.Bichinhos.audio.getActiveChannels()")
    if channels > 1:
        raise AssertionError(f"overlapping channels during name/sound sequence: {channels}")
    page.wait_for_function(
        "() => (window.__seqEvents || []).includes('sound-start') || !window.Bichinhos.audio.isSequenceBusy()",
        timeout=8000,
    )
    events = page.evaluate("() => window.__seqEvents || []")
    if "sequence-start" not in events:
        raise AssertionError(f"card sequence did not start: {events}")
    if "sound-start" in events and events.index("sound-start") < events.index("sequence-start"):
        raise AssertionError(f"animal sound started before the name sequence: {events}")
    if "name-start" in events and "sound-start" in events and events.index("sound-start") < events.index("name-start"):
        raise AssertionError(f"animal sound started before name narration: {events}")
    overlap = page.evaluate(
        """() => window.Bichinhos.audio.isSpeaking() && window.Bichinhos.audio.getActiveChannels() > 0"""
    )
    if overlap:
        raise AssertionError("name narration overlapped the real animal sound")
    tapped_id = first.get_attribute("data-animal")
    still_locked = page.evaluate(
        """(id) => window.Bichinhos.audio.isSequenceBusy() && window.Bichinhos.audio.getActiveAnimalId() === id""",
        tapped_id,
    )
    if still_locked:
        before_lock = page.evaluate("() => window.Bichinhos.audio.getTriggerCount()")
        first.click(force=True)
        after_lock = page.evaluate("() => window.Bichinhos.audio.getTriggerCount()")
        if after_lock != before_lock:
            raise AssertionError("same-card tap restarted audio during the name+sound lock")
        overlap = page.evaluate(
            """() => window.Bichinhos.audio.isSpeaking() && window.Bichinhos.audio.getActiveChannels() > 0"""
        )
        if overlap:
            raise AssertionError("same-card mash overlapped narration and animal sound")

    # switch to a different card after the global debounce; previous sound must stop
    page.wait_for_timeout(320)
    second = page.locator(".animal-card").nth(1)
    before_switch = page.evaluate("() => window.Bichinhos.audio.getTriggerCount()")
    second.click(force=True)
    page.wait_for_timeout(120)
    after_switch = page.evaluate("() => window.Bichinhos.audio.getTriggerCount()")
    if after_switch - before_switch != 1:
        raise AssertionError("switching cards did not start a new sequence")
    channels = page.evaluate("() => window.Bichinhos.audio.getActiveChannels()")
    if channels > 1:
        raise AssertionError(f"overlapping channels after card switch: {channels}")
    active = page.evaluate("() => window.Bichinhos.audio.getActiveAnimalId()")
    second_id = second.get_attribute("data-animal")
    if active and active != second_id:
        raise AssertionError(f"active animal stayed {active} after switching to {second_id}")
    if shots:
        page.wait_for_timeout(200)
        page.screenshot(path=str(ARTIFACTS / f"{label}-phase1-playing.png"), full_page=False)

    # wait for sequence + cooldown, then a later tap should play again
    page.wait_for_function("() => !window.Bichinhos.audio.isSequenceBusy()", timeout=12000)
    page.wait_for_timeout(700)
    before2 = page.evaluate("() => window.Bichinhos.audio.getTriggerCount()")
    first.click(force=True)
    page.wait_for_timeout(150)
    after2 = page.evaluate("() => window.Bichinhos.audio.getTriggerCount()")
    if after2 - before2 != 1:
        raise AssertionError("card did not play again after cooldown")

    page.click("[data-testid='go-game']")
    page.wait_for_selector("[data-testid='phase2']", timeout=8000)
    assert_no_overflow(page, f"{label} phase2")
    if shots:
        # flip one card so a real photo is visible
        page.locator(".memory-card").first.click(force=True)
        page.wait_for_timeout(500)
        page.screenshot(path=str(ARTIFACTS / f"{label}-phase2.png"), full_page=False)

    solve_memory(page)
    page.wait_for_selector("[data-testid='victory']", timeout=20000)
    assert_no_overflow(page, f"{label} victory")
    if shots:
        page.screenshot(path=str(ARTIFACTS / f"{label}-victory.png"), full_page=False)

    page.click("[data-testid='play-again']", force=True)
    page.wait_for_selector("[data-testid='phase1']", timeout=8000)
    ids2 = session_ids(page)
    if ids2 == ids1:
        raise AssertionError(f"session 2 repeated session 1 animals: {ids2}")
    if set(ids2) == set(ids1):
        raise AssertionError(f"session 2 used the same animal set: {ids2}")

    if probe.page_errors:
        raise AssertionError(f"page errors: {probe.page_errors}")
    if probe.console:
        raise AssertionError(f"console errors: {probe.console}")
    if probe.not_found:
        raise AssertionError(f"404s: {probe.not_found}")
    context.close()
    return {"session1": ids1, "session2": ids2, "latency": latency}


def chaos(browser):
    probe = Probe()
    context = browser.new_context(
        viewport={"width": 390, "height": 844},
        is_mobile=True,
        has_touch=True,
        locale="pt-BR",
    )
    page = context.new_page()
    probe.attach(page)
    page.goto(f"{BASE}/joguinfantil2/", wait_until="networkidle")
    wait_ready(page)
    start_game(page)

    # mash the same photo 10 times
    card = page.locator(".animal-card").first
    before = page.evaluate("() => window.Bichinhos.audio.getTriggerCount()")
    for _ in range(10):
        card.click(force=True)
        page.wait_for_timeout(40)
    after = page.evaluate("() => window.Bichinhos.audio.getTriggerCount()")
    if after - before != 1:
        raise AssertionError(f"chaos same-card mash delta {after - before}")

    # random wild taps
    for i in range(55):
        page.mouse.click(20 + (i * 37) % 350, 80 + (i * 53) % 700)
        page.wait_for_timeout(30)

    # mute + swap + home mid chaos
    page.click("[data-testid='sound']")
    if page.locator("[data-testid='swap-animals']").count():
        page.click("[data-testid='swap-animals']")
    page.click("[data-testid='home']")
    page.wait_for_selector("[data-testid='play']")
    start_game(page)
    page.click("[data-testid='go-game']")
    page.wait_for_selector("[data-testid='phase2']")

    # hammer 4 memory cards in ~200ms
    cards = page.locator(".memory-card")
    for i in range(min(4, cards.count())):
        cards.nth(i).click(force=True)
        page.wait_for_timeout(45)
    page.wait_for_timeout(1100)
    stuck = page.evaluate(
        """() => {
          const flipped = [...document.querySelectorAll('.memory-card.is-flipped:not(.is-matched)')];
          return flipped.length;
        }"""
    )
    if stuck not in (0, 1, 2):
        raise AssertionError(f"unexpected flipped count {stuck}")
    # after mismatch pause, no unresolved pair should remain forever
    page.wait_for_timeout(1000)
    leftover = page.locator(".memory-card.is-flipped:not(.is-matched)").count()
    if leftover:
        raise AssertionError(f"stuck flipped cards: {leftover}")

    channels = page.evaluate("() => window.Bichinhos.audio.getActiveChannels()")
    if channels > 1:
        raise AssertionError(f"overlapping audio channels: {channels}")
    overlap = page.evaluate(
        """() => window.Bichinhos.audio.isSpeaking() && window.Bichinhos.audio.getActiveChannels() > 0"""
    )
    if overlap:
        raise AssertionError("chaos overlapped narration and animal sound")

    # finish somehow and mash victory if we can get there
    try:
        solve_memory(page)
        page.wait_for_selector("[data-testid='victory']", timeout=20000)
        for _ in range(8):
            page.mouse.click(200, 400)
            page.wait_for_timeout(40)
        page.click("[data-testid='play-again']", force=True)
        page.wait_for_selector("[data-testid='phase1']", timeout=8000)
    except Exception as exc:
        raise AssertionError(f"chaos playthrough failed: {exc}")

    state = page.evaluate("() => window.Bichinhos.app.getState()")
    if state["screen"] not in ("conhecer", "phase1") and "sessionIds" not in state:
        raise AssertionError(f"broken state after chaos: {state}")
    if probe.page_errors:
        raise AssertionError(f"chaos page errors: {probe.page_errors}")
    if probe.console:
        raise AssertionError(f"chaos console errors: {probe.console}")
    if probe.not_found:
        raise AssertionError(f"chaos 404s: {probe.not_found}")
    assert_no_overflow(page, "chaos")
    context.close()


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def log_message(self, format, *args):
        return


def start_server():
    httpd = socketserver.TCPServer(("127.0.0.1", 0), Handler)
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    return httpd, f"http://127.0.0.1:{httpd.server_address[1]}"


def decode_combined(page, animals):
    ids = [animal["id"] for animal in animals]
    decoded = page.evaluate(
        """async (ids) => {
          const AC = window.AudioContext || window.webkitAudioContext;
          const ctx = new AC();
          const out = [];
          for (const id of ids) {
            const res = await fetch('assets/audio/' + id + '.mp3');
            if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + id);
            const bytes = await res.arrayBuffer();
            const buffer = await ctx.decodeAudioData(bytes.slice(0));
            out.push({ id, duration: buffer.duration, length: buffer.length });
          }
          await ctx.close();
          return out;
        }""",
        ids,
    )
    if len(decoded) != len(animals):
        raise AssertionError(f"decoded {len(decoded)} of {len(animals)} combined clips")
    for item in decoded:
        if item["duration"] < 1.0 or item["length"] < 1000:
            raise AssertionError(f"bad decode {item}")


def main():
    global BASE
    animals = load_animals()
    if len(animals) != 50:
        raise SystemExit(f"expected 50 animals, got {len(animals)}")
    missing_audio = [animal["id"] for animal in animals if animal.get("audio") != f"assets/audio/{animal['id']}.mp3"]
    if missing_audio:
        raise SystemExit(f"catalog missing combined audio paths: {missing_audio}")

    httpd = None
    if not BASE:
        httpd, BASE = start_server()

    latencies = []
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            context = browser.new_context(viewport={"width": 390, "height": 844})
            page = context.new_page()
            page.goto(f"{BASE}/joguinfantil2/", wait_until="networkidle")
            decode_combined(page, animals)
            context.close()

            result_390 = run_viewport(browser, 390, 844, "iphone-390", shots=True)
            result_375 = run_viewport(browser, 375, 667, "iphone-375", shots=True)
            result_desktop = run_viewport(browser, 1280, 800, "desktop-1280", shots=False)
            latencies.extend([
                ("chromium-390", result_390["latency"]),
                ("chromium-375", result_375["latency"]),
                ("chromium-1280", result_desktop["latency"]),
            ])
            chaos(browser)
            browser.close()

            try:
                webkit = p.webkit.launch(headless=True)
            except Exception as exc:  # noqa: BLE001
                print(f"WebKit unavailable: {exc}")
                webkit = None
            if webkit:
                webkit_result = run_viewport(webkit, 390, 844, "webkit-390", shots=False)
                latencies.append(("webkit-390", webkit_result["latency"]))
                webkit.close()
    finally:
        if httpd:
            httpd.shutdown()

    summary = ", ".join(f"{name} {value:.1f}ms" for name, value in latencies)
    print(f"OK all viewport, anti-spam, randomization, instant playback, and chaos checks passed ({summary})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
