#!/usr/bin/env python3
"""Playwright checks for the Hora da Piada page."""
from __future__ import annotations

import http.server
import json
import shutil
import socketserver
import sys
import threading
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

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
CATALOG_PATH = PAGE / "data" / "jokes.json"
SAO_PAULO = ZoneInfo("America/Sao_Paulo")
FIXED_NOW = datetime(2026, 12, 31, 12, 0, 0, tzinfo=SAO_PAULO)
FIXED_NOW_MS = int(FIXED_NOW.timestamp() * 1000)
CLOCK_SCRIPT = f"""
(() => {{
  const fixed = {FIXED_NOW_MS};
  const RealDate = Date;
  class FakeDate extends RealDate {{
    constructor(...args) {{
      if (args.length === 0) super(fixed);
      else super(...args);
    }}
    static now() {{ return fixed; }}
  }}
  window.Date = FakeDate;
}})();
"""


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def log_message(self, format, *args):
        return

    def end_headers(self):
        self.send_header("Accept-Ranges", "bytes")
        super().end_headers()

    def send_head(self):
        path = Path(self.translate_path(self.path))
        range_header = self.headers.get("Range")
        if not path.is_file() or not range_header or not range_header.startswith("bytes="):
            return super().send_head()
        size = path.stat().st_size
        spec = range_header.split("=", 1)[1].split(",")[0].strip()
        start_text, _, end_text = spec.partition("-")
        try:
            if start_text == "":
                length = int(end_text)
                start = max(size - length, 0)
                end = size - 1
            else:
                start = int(start_text)
                end = int(end_text) if end_text else size - 1
        except ValueError:
            return super().send_head()
        if start >= size or start < 0 or end < start:
            self.send_response(416)
            self.send_header("Content-Range", f"bytes */{size}")
            self.send_header("Content-Length", "0")
            self.end_headers()
            return None
        end = min(end, size - 1)
        handle = path.open("rb")
        handle.seek(start)
        self.send_response(206)
        self.send_header("Content-Type", self.guess_type(str(path)))
        self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.send_header("Content-Length", str(end - start + 1))
        self.end_headers()
        self._range_remaining = end - start + 1
        return handle

    def copyfile(self, source, outputfile):
        remaining = getattr(self, "_range_remaining", None)
        if remaining is None:
            return super().copyfile(source, outputfile)
        try:
            while remaining > 0:
                chunk = source.read(min(64 * 1024, remaining))
                if not chunk:
                    break
                outputfile.write(chunk)
                remaining -= len(chunk)
        finally:
            self._range_remaining = None


def load_catalog():
    return json.loads(CATALOG_PATH.read_text(encoding="utf-8"))


def added_time(joke):
    raw = joke.get("addedAt") if joke else None
    if raw in (None, ""):
        return None
    try:
        return datetime.fromisoformat(str(raw).replace("Z", "+00:00")).timestamp()
    except ValueError:
        return None


def display_jokes(catalog):
    jokes = list(catalog.get("jokes") or [])
    indexed = list(enumerate(jokes))

    def key(item):
        index, joke = item
        stamp = added_time(joke)
        dated = stamp is not None
        return (0 if dated else 1, -(stamp or 0), index)

    indexed.sort(key=key)
    return [joke for _, joke in indexed]


def joke_is_new(joke, catalog, now=FIXED_NOW):
    if joke.get("new") is True:
        return True
    if joke.get("new") is False:
        return False
    stamp = added_time(joke)
    if stamp is None:
        return False
    days = catalog.get("newForDays", 7)
    try:
        days = float(days)
    except (TypeError, ValueError):
        days = 7
    if days < 0:
        days = 7
    age = now.timestamp() - stamp
    return age < days * 24 * 60 * 60


def iso_days_ago(days, hours=0):
    stamp = FIXED_NOW - timedelta(days=days, hours=hours)
    return stamp.isoformat(timespec="seconds")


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
    if page.evaluate("() => window.Piadas.app.getScreen()") != "home":
        page.click("[data-testid='back']")
        page.wait_for_selector("[data-testid='home']:not([hidden])")
    page.click(f"[data-testid='card-{joke_id}']")
    page.wait_for_selector("[data-testid='player']:not([hidden])", timeout=8000)
    page.wait_for_function(
        """(id) => window.Piadas && window.Piadas.audio.getCurrentId() === id""",
        arg=joke_id,
        timeout=8000,
    )
    page.wait_for_function(
        """() => {
          const a = window.Piadas.audio.getPlayer();
          return a.duration && isFinite(a.duration) && a.duration > 1;
        }""",
        timeout=8000,
    )


def contrast_ok(page, selector):
    return page.evaluate(
        """(selector) => {
          function lin(c) {
            c = c / 255;
            return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
          }
          function parse(color) {
            const m = color.match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/);
            if (!m) return null;
            const rgb = [Number(m[1]), Number(m[2]), Number(m[3])];
            const L = 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
            return L;
          }
          const el = document.querySelector(selector);
          const style = getComputedStyle(el);
          const bg = parse(style.backgroundColor);
          const fg = parse(style.color);
          if (bg == null || fg == null) return { ok: false, reason: style.backgroundColor + " / " + style.color };
          const lighter = Math.max(bg, fg);
          const darker = Math.min(bg, fg);
          const ratio = (lighter + 0.05) / (darker + 0.05);
          return { ok: ratio >= 4.5, ratio, bg: style.backgroundColor, fg: style.color };
        }""",
        selector,
    )


def run_viewport(browser, name, viewport, catalog, user_agent=None):
    jokes = display_jokes(catalog)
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
    if cards.count() != len(jokes):
        raise AssertionError(f"{name}: expected {len(jokes)} cards, got {cards.count()}")
    titles = page.locator("[data-testid='grid'] .card strong").all_text_contents()
    expected_titles = [joke["title"] for joke in jokes]
    if titles != expected_titles:
        raise AssertionError(f"{name}: titles mismatch {titles}")
    lead = page.locator("[data-testid='lead']").inner_text()
    if "15" in lead or "17" in lead or "30" in lead:
        raise AssertionError(f"{name}: lead still hardcodes a count: {lead}")
    lazy = page.locator("[data-testid='grid'] img").first.get_attribute("loading")
    if lazy != "lazy":
        raise AssertionError(f"{name}: card images should lazy-load")
    rated = page.locator("[data-testid='grid'] .quality:not([hidden])")
    expected_rated = sum(1 for joke in jokes if joke.get("quality") and joke["quality"].get("stars") is not None)
    if rated.count() != expected_rated:
        raise AssertionError(f"{name}: expected {expected_rated} audio ratings, got {rated.count()}")
    if expected_rated:
        label = rated.first.get_attribute("aria-label") or ""
        if "Qualidade do áudio" not in label:
            raise AssertionError(f"{name}: rating is not accessible: {label}")
    page_text = page.locator("body").inner_text()
    for joke in jokes:
        note = ((joke.get("quality") or {}).get("note") or "").strip()
        if note and note in page_text:
            raise AssertionError(f"{name}: quality note leaked onto the page for {joke['id']}")
    assert_no_overflow(page, name + " home")
    if name.endswith("desktop"):
        page.screenshot(path=str(ARTIFACTS / "piadas_home_desktop.png"), full_page=False)
    if name.endswith("iphone"):
        page.screenshot(path=str(ARTIFACTS / "piadas_home_iphone.png"), full_page=False)

    auto = page.locator("[data-testid='auto-advance']")
    first = jokes[0]
    open_card(page, first["id"])
    if auto.get_attribute("aria-pressed") != "true":
        raise AssertionError(f"{name}: auto-advance should default on")
    page.click("[data-testid='pause']")
    page.wait_for_function("() => window.Piadas.audio.isPaused()", timeout=3000)
    shown_title = page.locator("[data-testid='joke-title']").inner_text()
    if shown_title != first["title"]:
        raise AssertionError(f"{name}: title {shown_title} != {first['title']}")
    speakers = page.locator("[data-testid='transcript'] .line:not([hidden]) .who").all_text_contents()
    setup_speakers = [line["speaker"] for line in first["lines"] if not line.get("punch")]
    if speakers != setup_speakers:
        raise AssertionError(f"{name}: speaker names missing or wrong: {speakers}")
    visible = page.locator("[data-testid='transcript'] .line:not([hidden]) .txt").all_text_contents()
    setup = [line["text"] for line in first["lines"] if not line.get("punch")]
    if visible != setup:
        raise AssertionError(f"{name}: setup text mismatch for {first['id']}: {visible}")
    if not page.locator("[data-testid='punch-wait']").is_visible():
        raise AssertionError(f"{name}: punchline revealed too early for {first['id']}")

    paints = page.evaluate(
        """() => {
          const lines = [...document.querySelectorAll("[data-testid='transcript'] .line:not([hidden])")];
          return lines.map((el) => ({
            speaker: el.dataset.speaker,
            bg: getComputedStyle(el).backgroundColor
          }));
        }"""
    )
    by_speaker = {}
    for item in paints:
        by_speaker.setdefault(item["speaker"], item["bg"])
    if len(by_speaker) < 2:
        raise AssertionError(f"{name}: need at least two speakers to show colours")
    if len(set(by_speaker.values())) < 2:
        raise AssertionError(f"{name}: speakers share the same background: {by_speaker}")
    narrator = catalog.get("narrator")
    narrator_bg = by_speaker.get(narrator)
    if not narrator_bg:
        raise AssertionError(f"{name}: narrator line missing")

    idle = contrast_ok(page, "[data-testid='transcript'] .line:not([hidden])")
    if not idle["ok"]:
        raise AssertionError(f"{name}: caption contrast below AA: {idle}")

    page.evaluate(
        """(start) => {
          const a = window.Piadas.audio.getPlayer();
          a.currentTime = start + 0.05;
          a.dispatchEvent(new Event('timeupdate'));
        }""",
        first["lines"][0]["start"],
    )
    page.wait_for_selector("[data-testid='transcript'] .line.now", timeout=3000)
    active = contrast_ok(page, "[data-testid='transcript'] .line.now")
    if not active["ok"]:
        raise AssertionError(f"{name}: highlighted caption contrast below AA: {active}")

    later = first["lines"][min(3, len(first["lines"]) - 2)]
    before_scroll = page.locator("[data-testid='transcript']").evaluate("el => el.scrollTop")
    page.evaluate(
        """(start) => {
          const a = window.Piadas.audio.getPlayer();
          a.currentTime = start + 0.05;
          a.dispatchEvent(new Event('timeupdate'));
        }""",
        later["start"],
    )
    page.wait_for_timeout(350)
    after_scroll = page.locator("[data-testid='transcript']").evaluate("el => el.scrollTop")
    box = page.locator("[data-testid='transcript']").evaluate(
        "el => ({ scroll: el.scrollHeight, client: el.clientHeight })"
    )
    if box["scroll"] > box["client"] + 8 and after_scroll < before_scroll:
        raise AssertionError(f"{name}: caption box did not move with the narration")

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
    if playing["paused"] or playing["channels"] != 1 or playing["currentId"] != first["id"]:
        raise AssertionError(f"{name}: narration not playing for {first['id']}: {playing}")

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
    controls_box = page.locator("[data-testid='pause']").bounding_box()
    viewport = page.viewport_size
    if not controls_box or controls_box["y"] + controls_box["height"] > viewport["height"] + 1:
        raise AssertionError(f"{name}: pause control is below the fold: {controls_box} {viewport}")
    if name.endswith("desktop"):
        page.screenshot(path=str(ARTIFACTS / "piadas_joke_desktop.png"), full_page=False)
    if name.endswith("iphone"):
        page.screenshot(path=str(ARTIFACTS / "piadas_joke_iphone.png"), full_page=False)

    page.click("[data-testid='replay']")
    page.wait_for_function("() => window.Piadas.app.isPunchRevealed() === false", timeout=3000)
    page.click("[data-testid='auto-advance']")
    if page.locator("[data-testid='auto-advance']").get_attribute("aria-pressed") != "false":
        raise AssertionError(f"{name}: auto-advance toggle did not turn off")
    stored = page.evaluate("() => localStorage.getItem('piadas-auto-advance')")
    if stored != "0":
        raise AssertionError(f"{name}: auto-advance preference was not saved")
    page.click("[data-testid='auto-advance']")

    if len(jokes) > 1:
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

    if first.get("quality"):
        player_quality = page.locator("[data-testid='player-quality']")
        if player_quality.is_hidden() or "Qualidade do áudio" not in (player_quality.inner_text() or ""):
            raise AssertionError(f"{name}: player is missing the audio rating")

    page.click("[data-testid='back']")
    page.wait_for_selector("[data-testid='home']:not([hidden])")

    for joke in jokes:
        open_card(page, joke["id"])
        page.click("[data-testid='pause']")
        visible = page.locator("[data-testid='transcript'] .line:not([hidden]) .txt").all_text_contents()
        setup = [line["text"] for line in joke["lines"] if not line.get("punch")]
        if visible != setup:
            raise AssertionError(f"{name}: setup text mismatch for {joke['id']}: {visible}")
        if not page.locator("[data-testid='punch-wait']").is_visible():
            raise AssertionError(f"{name}: punchline revealed too early for {joke['id']}")
        page.click("[data-testid='pause']")
        page.evaluate("() => { window.Piadas.audio.getPlayer().playbackRate = 8; }")
        page.wait_for_function(
            """() => {
              const a = window.Piadas.audio.getPlayer();
              a.playbackRate = 8;
              return a.ended || (a.duration && a.currentTime >= a.duration - 0.25);
            }""",
            timeout=20000,
        )
        channels = page.evaluate("() => window.Piadas.audio.getActiveChannels()")
        if channels > 1:
            raise AssertionError(f"{name}: overlapping audio on {joke['id']}")
        page.click("[data-testid='back']")
        page.wait_for_selector("[data-testid='home']:not([hidden])")
        print(f"{name}: played {joke['id']}", flush=True)

    open_card(page, jokes[0]["id"])
    for index, joke in enumerate(jokes):
        page.wait_for_function(
            """(id) => window.Piadas.audio.getCurrentId() === id""",
            arg=joke["id"],
            timeout=8000,
        )
        page.evaluate("() => { window.Piadas.audio.getPlayer().playbackRate = 8; }")
        page.wait_for_function(
            """() => {
              const a = window.Piadas.audio.getPlayer();
              a.playbackRate = 8;
              return a.ended || (a.duration && a.currentTime >= a.duration - 0.3);
            }""",
            timeout=20000,
        )
        if index < len(jokes) - 1:
            page.wait_for_function(
                """(id) => window.Piadas.audio.getCurrentId() === id""",
                arg=jokes[index + 1]["id"],
                timeout=6000,
            )
        else:
            page.wait_for_timeout(2200)
            if page.evaluate("() => window.Piadas.audio.getCurrentId()") != joke["id"]:
                raise AssertionError(f"{name}: auto-advance should stop on the last joke")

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

    page.goto(BASE + "/piadas/#/piada-que-saiu", wait_until="networkidle")
    wait_ready(page)
    if page.evaluate("() => window.Piadas.app.getScreen()") != "home":
        raise AssertionError(f"{name}: old joke link should fall back home")
    if errors:
        raise AssertionError(f"{name}: console/page errors after unknown hash: {errors}")

    page.locator(f"[data-testid='card-{first['id']}']").focus()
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


def active_line_state(page):
    return page.evaluate(
        """() => {
          const box = document.querySelector("[data-testid='transcript']");
          const now = box && box.querySelector(".line.now");
          const audio = window.Piadas.audio.getPlayer();
          if (!box || !now) {
            return {
              active: false,
              id: window.Piadas.audio.getCurrentId(),
              t: audio.currentTime || 0,
              ended: !!audio.ended
            };
          }
          const br = box.getBoundingClientRect();
          const r = now.getBoundingClientRect();
          return {
            active: true,
            index: Number(now.dataset.index),
            inside: r.top >= br.top - 1 && r.bottom <= br.bottom + 1,
            text: (now.querySelector(".txt") || {}).textContent || "",
            id: window.Piadas.audio.getCurrentId(),
            t: audio.currentTime || 0,
            ended: !!audio.ended,
            scrollTop: box.scrollTop
          };
        }"""
    )


def wait_active_line_inside(page, index, label):
    try:
        page.wait_for_function(
            """(index) => {
              const box = document.querySelector("[data-testid='transcript']");
              const now = box && box.querySelector(".line.now");
              if (!now || Number(now.dataset.index) !== index) return false;
              const br = box.getBoundingClientRect();
              const r = now.getBoundingClientRect();
              return r.top >= br.top - 1 && r.bottom <= br.bottom + 1;
            }""",
            arg=index,
            timeout=1200,
        )
    except Exception as exc:  # noqa: BLE001
        state = active_line_state(page)
        raise AssertionError(f"{label}: active line {index} left the caption box: {state}") from exc


def watch_joke_lines(page, joke, label):
    seen = set()
    deadline = page.evaluate("() => performance.now()") + max(20000, int((joke.get("duration") or 30) * 1000) + 8000)
    while True:
        state = active_line_state(page)
        if state.get("id") != joke["id"]:
            break
        if state.get("active") and state["index"] not in seen:
            seen.add(state["index"])
            wait_active_line_inside(page, state["index"], label)
            print(f"{label}: line {state['index']} visible", flush=True)
        if state.get("ended") or (joke.get("duration") and state.get("t", 0) >= joke["duration"] - 0.2):
            break
        if page.evaluate("() => performance.now()") > deadline:
            raise AssertionError(f"{label}: joke did not finish: {state} seen={sorted(seen)}")
        page.wait_for_timeout(80)
    expected = set(range(len(joke["lines"])))
    if seen != expected:
        raise AssertionError(f"{label}: highlight missed lines {sorted(expected - seen)}; saw {sorted(seen)}")
    return seen


def run_webkit_caption_follow(browser, catalog):
    jokes = display_jokes(catalog)
    if len(jokes) < 2:
        raise AssertionError("caption follow test needs two jokes")
    context = browser.new_context(
        viewport={"width": 390, "height": 844},
        user_agent=IPHONE_UA,
        is_mobile=True,
        has_touch=True,
    )
    page = context.new_page()
    errors = []
    missing = []
    attach(page, errors, missing)
    page.goto(BASE + "/piadas/", wait_until="networkidle")
    wait_ready(page)
    if page.locator("[data-testid='auto-advance']").get_attribute("aria-pressed") != "true":
        open_card(page, jokes[0]["id"])
        if page.locator("[data-testid='auto-advance']").get_attribute("aria-pressed") != "true":
            raise AssertionError("caption follow: auto-advance should be on")
        page.click("[data-testid='back']")
        wait_ready(page)
    open_card(page, jokes[0]["id"])
    page.evaluate("() => { window.__narrationEl = window.Piadas.audio.getPlayer(); }")
    page.wait_for_function(
        """(id) => {
          const joke = window.Piadas.app.getJokes().find((item) => item.id === id);
          return window.Piadas.audio.isClipReady(joke);
        }""",
        arg=jokes[1]["id"],
        timeout=15000,
    )
    watch_joke_lines(page, jokes[0], "webkit-iphone-follow " + jokes[0]["id"])
    if not page.evaluate(
        """(id) => {
          const joke = window.Piadas.app.getJokes().find((item) => item.id === id);
          return window.Piadas.audio.isClipReady(joke);
        }""",
        jokes[1]["id"],
    ):
        raise AssertionError("caption follow: next joke audio was not ready before the first ended")
    page.wait_for_function(
        """(id) => window.Piadas.audio.getCurrentId() === id""",
        arg=jokes[1]["id"],
        timeout=6000,
    )
    same_player = page.evaluate("() => window.Piadas.audio.getPlayer() === window.__narrationEl")
    if not same_player:
        raise AssertionError("caption follow: auto-advance did not reuse the unlocked audio element")
    print(f"webkit-iphone-follow: auto-advanced to {jokes[1]['id']}", flush=True)
    watch_joke_lines(page, jokes[1], "webkit-iphone-follow " + jokes[1]["id"])

    page.click("[data-testid='back']")
    wait_ready(page)
    open_card(page, jokes[0]["id"])
    page.wait_for_function(
        """() => {
          const now = document.querySelector("[data-testid='transcript'] .line.now");
          return now && Number(now.dataset.index) >= 4;
        }""",
        timeout=25000,
    )
    page.locator("[data-testid='transcript']").dispatch_event("touchstart")
    page.evaluate(
        """() => {
          const box = document.querySelector("[data-testid='transcript']");
          box.scrollTop = 0;
        }"""
    )
    if not page.evaluate("() => window.Piadas.app.isHoldingScroll()"):
        raise AssertionError("caption follow: touch did not pause following")
    page.wait_for_function("() => window.Piadas.app.isHoldingScroll() === false", timeout=5000)
    page.wait_for_function(
        """() => {
          const box = document.querySelector("[data-testid='transcript']");
          const now = box && box.querySelector(".line.now");
          if (!now) return false;
          const br = box.getBoundingClientRect();
          const r = now.getBoundingClientRect();
          return r.top >= br.top - 1 && r.bottom <= br.bottom + 1;
        }""",
        timeout=2000,
    )

    page.evaluate(
        """() => {
          const audio = window.Piadas.audio.getPlayer();
          audio.play = () => Promise.reject(new DOMException("blocked", "NotAllowedError"));
        }"""
    )
    page.click("[data-testid='replay']")
    page.wait_for_selector("[data-testid='continue']:not([hidden])", timeout=4000)
    label = page.locator("[data-testid='continue']").inner_text()
    if label.strip() != "Toque para continuar":
        raise AssertionError(f"caption follow: continue button text was {label!r}")
    if errors:
        raise AssertionError(f"caption follow console errors: {errors}")
    if missing:
        raise AssertionError(f"caption follow missing assets: {missing}")
    context.close()
    print("ok webkit-iphone-follow")


def run_extra_card(browser, catalog):
    source = catalog["jokes"][0]
    extra_id = "cartao-extra"
    image = PAGE / "assets" / "images" / f"{extra_id}.webp"
    audio = PAGE / "assets" / "audio" / f"{extra_id}.mp3"
    backup = CATALOG_PATH.read_text(encoding="utf-8")
    shutil.copyfile(PAGE / source["image"], image)
    shutil.copyfile(PAGE / source["audio"], audio)
    extra = json.loads(json.dumps(source))
    extra["id"] = extra_id
    extra["title"] = "Cartão extra"
    extra["blurb"] = "Entrou só pelo JSON e pelos arquivos."
    extra["image"] = f"assets/images/{extra_id}.webp"
    extra["audio"] = f"assets/audio/{extra_id}.mp3"
    extra["imageAlt"] = source.get("imageAlt") or extra["title"]
    try:
        data = json.loads(backup)
        data["jokes"].append(extra)
        CATALOG_PATH.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        context = browser.new_context(viewport={"width": 390, "height": 844})
        page = context.new_page()
        errors = []
        missing = []
        attach(page, errors, missing)
        page.goto(BASE + "/piadas/", wait_until="networkidle")
        wait_ready(page)
        cards = page.locator("[data-testid='grid'] .card")
        expected = len(catalog["jokes"]) + 1
        if cards.count() != expected:
            raise AssertionError(f"extra card: expected {expected} cards, got {cards.count()}")
        open_card(page, extra_id)
        counter = page.locator("[data-testid='counter']").inner_text()
        if counter != f"{expected} de {expected}":
            raise AssertionError(f"extra card counter mismatch: {counter}")
        page.click("[data-testid='pause']")
        visible = page.locator("[data-testid='transcript'] .line:not([hidden]) .txt").all_text_contents()
        setup = [line["text"] for line in extra["lines"] if not line.get("punch")]
        if visible != setup:
            raise AssertionError(f"extra card captions mismatch: {visible}")
        page.click("[data-testid='back']")
        wait_ready(page)

        open_card(page, source["id"])
        page.evaluate(
            """() => {
              const a = window.Piadas.audio.getPlayer();
              a.pause();
              if (a.onended) a.onended();
            }"""
        )
        page.wait_for_function("() => window.Piadas.app.hasPendingAdvance()", timeout=3000)
        page.click("[data-testid='pause']")
        page.wait_for_function("() => !window.Piadas.app.hasPendingAdvance()", timeout=3000)
        page.wait_for_timeout(2200)
        if page.evaluate("() => window.Piadas.audio.getCurrentId()") != source["id"]:
            raise AssertionError("pause did not cancel auto-advance")

        page.click("[data-testid='back']")
        wait_ready(page)
        open_card(page, display_jokes(catalog)[-1]["id"])
        page.evaluate(
            """() => {
              const a = window.Piadas.audio.getPlayer();
              a.pause();
              if (a.onended) a.onended();
            }"""
        )
        page.wait_for_function(
            """(id) => window.Piadas.audio.getCurrentId() === id""",
            arg=extra_id,
            timeout=5000,
        )
        page.evaluate(
            """() => {
              const a = window.Piadas.audio.getPlayer();
              a.pause();
              if (a.onended) a.onended();
            }"""
        )
        page.wait_for_timeout(2200)
        if page.evaluate("() => window.Piadas.audio.getCurrentId()") != extra_id:
            raise AssertionError("auto-advance should stop on the last card")
        if errors:
            raise AssertionError(f"extra card console errors: {errors}")
        if missing:
            raise AssertionError(f"extra card missing assets: {missing}")
        context.close()
        print("ok extra-card")
    finally:
        CATALOG_PATH.write_text(backup, encoding="utf-8")
        image.unlink(missing_ok=True)
        audio.unlink(missing_ok=True)


def make_temp_joke(source, joke_id, title, **extra):
    joke = json.loads(json.dumps(source))
    joke["id"] = joke_id
    joke["title"] = title
    joke["blurb"] = "Cartão temporário de teste."
    joke["image"] = f"assets/images/{joke_id}.webp"
    joke["audio"] = f"assets/audio/{joke_id}.mp3"
    joke["imageAlt"] = source.get("imageAlt") or title
    joke.pop("addedAt", None)
    joke.pop("new", None)
    joke.update(extra)
    return joke


def install_temp_jokes(catalog, extras):
    created = []
    source = catalog["jokes"][0]
    for extra in extras:
        image = PAGE / extra["image"]
        audio = PAGE / extra["audio"]
        shutil.copyfile(PAGE / source["image"], image)
        shutil.copyfile(PAGE / source["audio"], audio)
        created.extend([image, audio])
    data = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    data["jokes"].extend(extras)
    CATALOG_PATH.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return created


def cleanup_temp_jokes(backup, created, extra_ids):
    CATALOG_PATH.write_text(backup, encoding="utf-8")
    for path in created:
        path.unlink(missing_ok=True)
    leftover = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    leftover_ids = {joke["id"] for joke in leftover.get("jokes") or []}
    leaked = leftover_ids.intersection(extra_ids)
    if leaked:
        raise SystemExit(f"temporary jokes left in the catalog: {sorted(leaked)}")


def assert_badge(page, joke, catalog, where, name):
    want = joke_is_new(joke, catalog)
    if where == "home":
        badge = page.locator(f"[data-testid='card-{joke['id']}'] .new-badge")
        quality = page.locator(f"[data-testid='card-{joke['id']}'] .quality")
    else:
        badge = page.locator("[data-testid='player-new-badge']")
        quality = page.locator("[data-testid='player-quality']")
    visible = badge.count() > 0 and badge.first.is_visible()
    if want and not visible:
        raise AssertionError(f"{name}: expected Nova piada badge on {where} for {joke['id']}")
    if not want and visible:
        raise AssertionError(f"{name}: unexpected Nova piada badge on {where} for {joke['id']}")
    if want:
        text = badge.first.inner_text().strip()
        if text != "Nova piada":
            raise AssertionError(f"{name}: badge text was {text!r}")
        contrast = contrast_ok(page, f"[data-testid='{badge.first.get_attribute('data-testid')}']")
        if not contrast["ok"]:
            raise AssertionError(f"{name}: badge contrast below AA on {where}: {contrast}")
        box = badge.first.bounding_box()
        viewport = page.viewport_size
        if not box or box["x"] < -1 or box["x"] + box["width"] > viewport["width"] + 1:
            raise AssertionError(f"{name}: badge overflowed {where}: {box} {viewport}")
        if joke.get("quality") and quality.count() and not quality.first.is_hidden():
            qbox = quality.first.bounding_box()
            if qbox and box and not (box["y"] + box["height"] <= qbox["y"] + 1 or qbox["y"] + qbox["height"] <= box["y"] + 1 or box["x"] + box["width"] <= qbox["x"] + 1 or qbox["x"] + qbox["width"] <= box["x"] + 1):
                raise AssertionError(f"{name}: badge overlaps the star rating on {where}")


def run_new_jokes(browser, name, viewport, catalog, user_agent=None):
    source = catalog["jokes"][0]
    extras = [
        make_temp_joke(source, "nova-recente", "Piada recente", addedAt=iso_days_ago(1)),
        make_temp_joke(source, "nova-antiga", "Piada antiga", addedAt=iso_days_ago(10)),
        make_temp_joke(source, "nova-empate-a", "Empate A", addedAt=iso_days_ago(2)),
        make_temp_joke(source, "nova-empate-b", "Empate B", addedAt=iso_days_ago(2)),
        make_temp_joke(source, "forcar-nova", "Forçar nova", new=True),
        make_temp_joke(source, "esconder-nova", "Esconder nova", addedAt=iso_days_ago(0, hours=1), new=False),
    ]
    extra_ids = [joke["id"] for joke in extras]
    backup = CATALOG_PATH.read_text(encoding="utf-8")
    created = []
    try:
        created = install_temp_jokes(catalog, extras)
        live = load_catalog()
        shown = display_jokes(live)
        expected_ids = [joke["id"] for joke in shown]
        undated_ids = [joke["id"] for joke in catalog["jokes"] if not joke.get("addedAt")]
        shown_undated = [joke_id for joke_id in expected_ids if joke_id in undated_ids or joke_id == "forcar-nova"]
        if shown_undated != undated_ids + ["forcar-nova"]:
            raise AssertionError(f"{name}: undated jokes lost file order: {shown_undated}")
        if expected_ids[:5] != ["esconder-nova", "nova-recente", "nova-empate-a", "nova-empate-b", "nova-antiga"]:
            raise AssertionError(f"{name}: dated jokes are not newest first: {expected_ids[:6]}")

        context_kwargs = {"viewport": viewport}
        if user_agent:
            context_kwargs["user_agent"] = user_agent
            context_kwargs["is_mobile"] = True
            context_kwargs["has_touch"] = True
        context = browser.new_context(**context_kwargs)
        page = context.new_page()
        page.add_init_script(CLOCK_SCRIPT)
        errors = []
        missing = []
        attach(page, errors, missing)
        page.goto(BASE + "/piadas/", wait_until="networkidle")
        wait_ready(page)
        clock = page.evaluate("() => Date.now()")
        if clock != FIXED_NOW_MS:
            raise AssertionError(f"{name}: fixed clock was {clock}, expected {FIXED_NOW_MS}")

        cards = page.locator("[data-testid='grid'] .card")
        if cards.count() != len(shown):
            raise AssertionError(f"{name}: expected {len(shown)} cards, got {cards.count()}")
        got_ids = page.locator("[data-testid='grid'] .card").evaluate_all("els => els.map(el => el.dataset.id)")
        if got_ids != expected_ids:
            raise AssertionError(f"{name}: home order {got_ids} != {expected_ids}")
        titles = page.locator("[data-testid='grid'] .card strong").all_text_contents()
        if titles != [joke["title"] for joke in shown]:
            raise AssertionError(f"{name}: home titles {titles}")

        for joke in shown:
            assert_badge(page, joke, live, "home", name)
        first = shown[0]
        if first["id"] != "esconder-nova":
            raise AssertionError(f"{name}: newest joke should lead the grid")
        recent = next(joke for joke in shown if joke["id"] == "nova-recente")
        if page.locator("[data-testid='card-nova-recente'] .quality").count() == 0:
            raise AssertionError(f"{name}: new card lost the star rating")
        assert_no_overflow(page, name + " new home")
        if name.endswith("iphone"):
            page.screenshot(path=str(ARTIFACTS / "piadas_nova_badge_iphone.png"), full_page=False)

        open_card(page, first["id"])
        counter = page.locator("[data-testid='counter']").inner_text()
        if counter != f"1 de {len(shown)}":
            raise AssertionError(f"{name}: counter {counter}")
        assert_badge(page, first, live, "player", name)
        page.click("[data-testid='pause']")
        page.click("[data-testid='next']")
        page.wait_for_function(
            """(id) => window.Piadas.audio.getCurrentId() === id""",
            arg=shown[1]["id"],
            timeout=5000,
        )
        if page.locator("[data-testid='counter']").inner_text() != f"2 de {len(shown)}":
            raise AssertionError(f"{name}: next did not follow the shown order")
        assert_badge(page, shown[1], live, "player", name)
        page.click("[data-testid='prev']")
        page.wait_for_function(
            """(id) => window.Piadas.audio.getCurrentId() === id""",
            arg=shown[0]["id"],
            timeout=5000,
        )

        page.evaluate(
            """() => {
              const a = window.Piadas.audio.getPlayer();
              a.pause();
              if (a.onended) a.onended();
            }"""
        )
        page.wait_for_function("() => window.Piadas.app.hasPendingAdvance()", timeout=3000)
        page.wait_for_function(
            """(id) => window.Piadas.audio.getCurrentId() === id""",
            arg=shown[1]["id"],
            timeout=6000,
        )
        if page.evaluate("() => window.Piadas.app.getCurrentIndex()") != 1:
            raise AssertionError(f"{name}: auto-advance did not follow the shown order")

        page.click("[data-testid='back']")
        wait_ready(page)
        open_card(page, "nova-antiga")
        assert_badge(page, next(joke for joke in shown if joke["id"] == "nova-antiga"), live, "player", name)
        page.click("[data-testid='back']")
        wait_ready(page)
        open_card(page, "forcar-nova")
        assert_badge(page, next(joke for joke in shown if joke["id"] == "forcar-nova"), live, "player", name)
        page.click("[data-testid='back']")
        wait_ready(page)
        open_card(page, recent["id"])
        assert_badge(page, recent, live, "player", name)
        if name.endswith("iphone"):
            page.screenshot(path=str(ARTIFACTS / "piadas_nova_badge_player_iphone.png"), full_page=False)

        if errors:
            raise AssertionError(f"{name}: console/page errors: {errors}")
        if missing:
            raise AssertionError(f"{name}: missing assets: {missing}")
        context.close()
        print(f"ok {name}")
    finally:
        cleanup_temp_jokes(backup, created, extra_ids)


def run_add_card_added_at():
    sys.path.insert(0, str(PAGE / "scripts"))
    import add_card  # noqa: E402

    backup = CATALOG_PATH.read_text(encoding="utf-8")
    try:
        stamp = add_card.now_added_at()
        parsed = datetime.fromisoformat(stamp)
        if parsed.tzinfo is None:
            raise AssertionError("addedAt must include a timezone")
        offset = parsed.utcoffset()
        expected = datetime.now(SAO_PAULO).utcoffset()
        if offset != expected:
            raise AssertionError(f"addedAt offset {offset} != America/Sao_Paulo {expected}")

        original = load_catalog()
        undated = next((joke for joke in original["jokes"] if not joke.get("addedAt")), None)
        if undated is None:
            raise AssertionError("catalog needs at least one undated joke to test updates")
        add_card.upsert({
            "id": undated["id"],
            "title": undated["title"],
            "blurb": undated["blurb"],
            "image": undated["image"],
            "imageAlt": undated["imageAlt"],
            "audio": undated["audio"],
            "lines": undated["lines"],
        })
        updated = next(joke for joke in load_catalog()["jokes"] if joke["id"] == undated["id"])
        if updated.get("addedAt"):
            raise AssertionError("updating an undated joke should not invent addedAt")
        if updated.get("quality") != undated.get("quality"):
            raise AssertionError("updating a joke should keep quality")

        add_card.upsert({
            "id": "tmp-added-at",
            "title": "Temporária",
            "blurb": "Só para o carimbo.",
            "image": undated["image"],
            "imageAlt": undated["imageAlt"],
            "audio": undated["audio"],
            "lines": undated["lines"],
        })
        created = next(joke for joke in load_catalog()["jokes"] if joke["id"] == "tmp-added-at")
        first_stamp = created.get("addedAt")
        if not first_stamp:
            raise AssertionError("new cards must receive addedAt")
        add_card.upsert({
            "id": "tmp-added-at",
            "title": "Temporária atualizada",
            "blurb": "Só para o carimbo.",
            "image": undated["image"],
            "imageAlt": undated["imageAlt"],
            "audio": undated["audio"],
            "lines": undated["lines"],
        })
        again = next(joke for joke in load_catalog()["jokes"] if joke["id"] == "tmp-added-at")
        if again.get("addedAt") != first_stamp:
            raise AssertionError("updating a card must keep the original addedAt")
        if load_catalog().get("newForDays") != original.get("newForDays"):
            raise AssertionError("upsert must keep newForDays")
        print("ok add-card-added-at")
    finally:
        CATALOG_PATH.write_text(backup, encoding="utf-8")
        leftover = load_catalog()
        if any(joke["id"] == "tmp-added-at" for joke in leftover.get("jokes") or []):
            raise SystemExit("temporary add_card joke was left in the catalog")


def main():
    catalog = load_catalog()
    jokes = catalog.get("jokes") or []
    if not jokes:
        raise SystemExit("catalog must have at least one card")
    undated = [joke["id"] for joke in jokes if added_time(joke) is None]
    shown_undated = [joke["id"] for joke in display_jokes(catalog) if added_time(joke) is None]
    if shown_undated != undated:
        raise SystemExit("undated jokes must keep file order after dated ones")
    run_add_card_added_at()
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
            webkit_browser = None
            for engine_name, engine in engines:
                if engine_name == "webkit":
                    webkit_browser = engine.launch()
                    run_webkit_caption_follow(webkit_browser, catalog)
                    webkit_browser.close()
                    webkit_browser = None
            for engine_name, engine in engines:
                browser = engine.launch()
                run_new_jokes(browser, f"{engine_name}-new-iphone", {"width": 390, "height": 844}, catalog, IPHONE_UA)
                run_new_jokes(browser, f"{engine_name}-new-desktop", {"width": 1280, "height": 800}, catalog)
                run_viewport(browser, f"{engine_name}-iphone", {"width": 390, "height": 844}, catalog, IPHONE_UA)
                run_viewport(browser, f"{engine_name}-desktop", {"width": 1280, "height": 800}, catalog)
                if engine_name == "chromium":
                    run_extra_card(browser, catalog)
                browser.close()
    finally:
        httpd.shutdown()
        leftover = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
        leftover_ids = {joke["id"] for joke in leftover.get("jokes") or []}
        leaked = leftover_ids.intersection({
            "cartao-extra", "nova-recente", "nova-antiga", "nova-empate-a",
            "nova-empate-b", "forcar-nova", "esconder-nova", "tmp-added-at",
        })
        if leaked:
            raise SystemExit(f"temporary test cards were left in the catalog: {sorted(leaked)}")
    print("all checks passed")


if __name__ == "__main__":
    main()
