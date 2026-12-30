#!/usr/bin/env python3
"""Build joke narrations from JSON: voices, pauses, effects and caption times."""
from __future__ import annotations

import argparse
import asyncio
import json
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

import edge_tts
import numpy as np

from sfx import EFFECTS, render, rimshot

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "data" / "jokes.json"
OUT = ROOT / "assets" / "audio"
REPORT = ROOT / "scripts" / "build-report.json"

SR = 44100
BITRATE = "64k"

VOICES = {
    "narrator": {"voice": "pt-BR-FranciscaNeural", "rate": "-6%", "pitch": "+1Hz"},
    "moca": {"voice": "pt-BR-FranciscaNeural", "rate": "-2%", "pitch": "+8Hz"},
    "antonio": {"voice": "pt-BR-AntonioNeural", "rate": "-4%", "pitch": "+0Hz"},
    "pedro": {"voice": "pt-BR-AntonioNeural", "rate": "-12%", "pitch": "-8Hz"},
    "genio": {"voice": "pt-BR-AntonioNeural", "rate": "-8%", "pitch": "-4Hz"},
    "padre": {"voice": "pt-BR-AntonioNeural", "rate": "-10%", "pitch": "-6Hz"},
    "medico": {"voice": "pt-BR-AntonioNeural", "rate": "-3%", "pitch": "-2Hz"},
    "ladrao": {"voice": "pt-BR-AntonioNeural", "rate": "+2%", "pitch": "-3Hz"},
    "filho": {"voice": "pt-BR-AntonioNeural", "rate": "+4%", "pitch": "+4Hz"},
    "papagaio": {"voice": "pt-BR-FranciscaNeural", "rate": "+10%", "pitch": "+16Hz"},
    "cao": {"voice": "pt-BR-AntonioNeural", "rate": "-8%", "pitch": "-10Hz"},
    "assistente": {"voice": "pt-BR-FranciscaNeural", "rate": "+2%", "pitch": "+6Hz"},
    "doutora": {"voice": "pt-BR-FranciscaNeural", "rate": "-3%", "pitch": "+4Hz"},
}


def run(cmd: list[str]) -> None:
    subprocess.check_call(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def decode(path: Path) -> tuple[np.ndarray, int]:
    wav = Path(tempfile.mktemp(suffix=".wav"))
    run(["ffmpeg", "-y", "-i", str(path), "-ac", "1", "-ar", str(SR), "-f", "wav", str(wav)])
    with wave.open(str(wav), "rb") as handle:
        sr = handle.getframerate()
        audio = np.frombuffer(handle.readframes(handle.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0
    wav.unlink(missing_ok=True)
    return audio, sr


def envelope(audio: np.ndarray, sr: int, win_ms: int = 12) -> np.ndarray:
    win = max(1, int(sr * win_ms / 1000))
    kernel = np.ones(win, dtype=np.float32) / win
    return np.convolve(np.abs(audio), kernel, mode="same")


def trim_silence(audio: np.ndarray, sr: int, pad_ms: int = 18, rel: float = 0.045) -> np.ndarray:
    if audio.size == 0:
        return audio
    env = envelope(audio, sr)
    peak = float(np.max(env) + 1e-9)
    thresh = max(0.01, peak * rel)
    idx = np.where(env >= thresh)[0]
    if idx.size == 0:
        return audio
    pad = int(sr * pad_ms / 1000)
    start = max(0, int(idx[0]) - pad)
    end = min(audio.size, int(idx[-1]) + pad)
    return audio[start:end]


def fade(audio: np.ndarray, sr: int, ms: int = 12) -> np.ndarray:
    n = min(int(sr * ms / 1000), max(1, audio.size // 4))
    if n <= 1:
        return audio
    out = audio.copy()
    ramp = np.linspace(0.0, 1.0, n, dtype=np.float32)
    out[:n] *= ramp
    out[-n:] *= ramp[::-1]
    return out


def silence(seconds: float) -> np.ndarray:
    return np.zeros(max(0, int(SR * seconds)), dtype=np.float32)


def write_wav(path: Path, audio: np.ndarray) -> None:
    pcm = (np.clip(audio, -1.0, 1.0) * 32767.0).astype(np.int16)
    with wave.open(str(path), "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(SR)
        handle.writeframes(pcm.tobytes())


def encode_mp3(src: Path, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    run([
        "ffmpeg", "-y", "-i", str(src),
        "-ac", "1", "-ar", str(SR),
        "-codec:a", "libmp3lame", "-b:a", BITRATE,
        "-write_xing", "0",
        str(dest),
    ])


def resolve_voice(line: dict) -> dict:
    name = str(line.get("voice") or "narrator")
    if name in VOICES:
        preset = dict(VOICES[name])
    elif "Neural" in name:
        preset = {"voice": name, "rate": "-4%", "pitch": "+0Hz"}
    else:
        known = ", ".join(sorted(VOICES))
        raise SystemExit(f"voz desconhecida '{name}'. Use um apelido ({known}) ou um nome neural.")
    if line.get("rate"):
        preset["rate"] = str(line["rate"])
    if line.get("pitch"):
        preset["pitch"] = str(line["pitch"])
    return preset


def mix_at(base: np.ndarray, extra: np.ndarray, start: int, gain: float) -> np.ndarray:
    if extra.size == 0:
        return base
    end = start + extra.size
    if end > base.size:
        base = np.concatenate([base, np.zeros(end - base.size, dtype=np.float32)])
    base[start:end] += extra * gain
    return base


async def synthesize(text: str, preset: dict, dest: Path) -> None:
    last_error = None
    for attempt in range(5):
        try:
            communicate = edge_tts.Communicate(
                text, preset["voice"], rate=preset["rate"], pitch=preset["pitch"]
            )
            await communicate.save(str(dest))
            if dest.is_file() and dest.stat().st_size > 800:
                return
        except Exception as exc:  # noqa: BLE001
            last_error = exc
            await asyncio.sleep(1.1 * (attempt + 1))
    raise RuntimeError(f"edge-tts failed for {text!r}: {last_error}")


async def speak_line(line: dict) -> np.ndarray:
    preset = resolve_voice(line)
    spoken = line.get("speak") or line["text"]
    raw = Path(tempfile.mktemp(suffix=".mp3"))
    await synthesize(spoken, preset, raw)
    audio, sr = decode(raw)
    raw.unlink(missing_ok=True)
    if sr != SR:
        raise RuntimeError("unexpected sample rate")
    volume = float(line.get("volume") or 1)
    return fade(trim_silence(audio, sr), sr, 10) * volume


def line_effects(line: dict) -> list[dict]:
    raw = line.get("sfx") or []
    if isinstance(raw, dict):
        raw = [raw]
    cleaned = []
    for item in raw:
        effect_id = item.get("id")
        if effect_id not in EFFECTS:
            known = ", ".join(sorted(EFFECTS))
            raise SystemExit(f"efeito desconhecido '{effect_id}'. Use um destes: {known}")
        when = item.get("when") or "before"
        if when not in {"before", "during", "after"}:
            raise SystemExit(f"sfx.when inválido: {when}")
        gain = float(item.get("gain") if item.get("gain") is not None else 0.14)
        cleaned.append({"id": effect_id, "when": when, "gain": gain})
    return cleaned


def keep_fields(line: dict, timed: dict) -> dict:
    for key in ("speak", "rate", "pitch", "volume", "pauseBefore", "pauseAfter", "sfx"):
        if line.get(key) not in (None, "", []):
            timed[key] = line[key]
    return timed


async def build_joke(joke: dict) -> dict:
    pieces: list[np.ndarray] = [silence(0.12)]
    cursor = 0.12
    timed = []
    punch_at = None
    pending_during: list[tuple[int, np.ndarray, float]] = []

    for line in joke["lines"]:
        effects = line_effects(line)
        pause_before = float(line.get("pauseBefore") or 0)
        if pause_before:
            pieces.append(silence(pause_before))
            cursor += pause_before

        for effect in effects:
            if effect["when"] != "before":
                continue
            clip = render(effect["id"])
            pieces.append(clip * effect["gain"])
            cursor += clip.size / SR
            pieces.append(silence(0.06))
            cursor += 0.06

        audio = await speak_line(line)
        start = cursor
        speech_index = len(pieces)
        pieces.append(audio)
        cursor += audio.size / SR
        end = cursor

        for effect in effects:
            if effect["when"] == "during":
                pending_during.append((int(start * SR), render(effect["id"]), effect["gain"]))
            elif effect["when"] == "after":
                clip = render(effect["id"])
                pieces.append(silence(0.05))
                cursor += 0.05
                pieces.append(clip * effect["gain"])
                cursor += clip.size / SR

        pause_after = float(line.get("pauseAfter") if line.get("pauseAfter") is not None else 0.22)
        pieces.append(silence(pause_after))
        cursor += pause_after

        item = {
            "speaker": line["speaker"],
            "voice": line["voice"],
            "text": line["text"],
            "start": round(start, 3),
            "end": round(end, 3),
            "punch": bool(line.get("punch")),
        }
        keep_fields(line, item)
        if item["punch"] and punch_at is None:
            punch_at = item["start"]
        timed.append(item)
        print(f"  {joke['id']:12} {start:6.2f}-{end:6.2f} {line['speaker']}: {line['text'][:48]}")
        del speech_index

    pieces.append(silence(0.22))
    cursor += 0.22
    sting = rimshot()
    pieces.append(sting * 0.72)
    cursor += sting.size / SR
    pieces.append(silence(0.16))

    combined = np.concatenate(pieces)
    for start, clip, gain in pending_during:
        combined = mix_at(combined, clip, start, gain)

    peak = float(np.max(np.abs(combined)) + 1e-9)
    if peak > 0.95:
        combined = combined * (0.95 / peak)

    wav = Path(tempfile.mktemp(suffix=".wav"))
    dest = OUT / f"{joke['id']}.mp3"
    write_wav(wav, combined)
    encode_mp3(wav, dest)
    wav.unlink(missing_ok=True)

    joke["lines"] = timed
    joke["audio"] = f"assets/audio/{joke['id']}.mp3"
    joke["image"] = joke.get("image") or f"assets/images/{joke['id']}.webp"
    joke["punchAt"] = round(punch_at if punch_at is not None else timed[-1]["start"], 3)
    joke["duration"] = round(combined.size / SR, 3)
    return {
        "id": joke["id"],
        "duration": joke["duration"],
        "punchAt": joke["punchAt"],
        "bytes": dest.stat().st_size,
        "lines": len(timed),
    }


def joke_needs_build(joke: dict, force: bool) -> bool:
    dest = OUT / f"{joke['id']}.mp3"
    if force or not dest.is_file():
        return True
    lines = joke.get("lines") or []
    if not lines or joke.get("punchAt") is None or joke.get("duration") is None:
        return True
    return any(line.get("start") is None or line.get("end") is None for line in lines)


async def build_ids(ids: list[str] | None, force: bool) -> list[dict]:
    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    OUT.mkdir(parents=True, exist_ok=True)
    report = []
    wanted = set(ids or [])
    for joke in catalog["jokes"]:
        if wanted and joke["id"] not in wanted:
            continue
        if not joke_needs_build(joke, force or bool(wanted)):
            print("skip", joke["id"])
            continue
        print("building", joke["id"])
        report.append(await build_joke(joke))
    CATALOG.write_text(json.dumps(catalog, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    REPORT.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print("built", len(report), "narrations")
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description="Gera narrações a partir de data/jokes.json")
    parser.add_argument("ids", nargs="*", help="ids para reconstruir; vazio = só o que falta")
    parser.add_argument("--force", action="store_true", help="reconstrói mesmo se o MP3 já existe")
    args = parser.parse_args()
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    asyncio.run(build_ids(args.ids, args.force))


if __name__ == "__main__":
    main()
