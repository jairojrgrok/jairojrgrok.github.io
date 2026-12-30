#!/usr/bin/env python3
"""Build multi-voice joke narrations with comic pauses and a rimshot."""
from __future__ import annotations

import asyncio
import json
import subprocess
import tempfile
import wave
from pathlib import Path

import edge_tts
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "data" / "jokes.json"
OUT = ROOT / "assets" / "audio"
REPORT = ROOT / "scripts" / "build-report.json"

SR = 44100
BITRATE = "64k"

VOICES = {
    "narrator": {"voice": "pt-BR-FranciscaNeural", "rate": "-6%", "pitch": "+1Hz"},
    "moca": {"voice": "pt-BR-FranciscaNeural", "rate": "-2%", "pitch": "+8Hz"},
    "papagaio": {"voice": "pt-BR-FranciscaNeural", "rate": "+10%", "pitch": "+16Hz"},
    "crianca": {"voice": "pt-BR-FranciscaNeural", "rate": "+4%", "pitch": "+12Hz"},
    "antonio": {"voice": "pt-BR-AntonioNeural", "rate": "-4%", "pitch": "+0Hz"},
    "pedro": {"voice": "pt-BR-AntonioNeural", "rate": "-12%", "pitch": "-8Hz"},
    "garcom": {"voice": "pt-BR-AntonioNeural", "rate": "-2%", "pitch": "-3Hz"},
    "urso": {"voice": "pt-BR-AntonioNeural", "rate": "-10%", "pitch": "-10Hz"},
    "cavalo": {"voice": "pt-BR-AntonioNeural", "rate": "-14%", "pitch": "-6Hz"},
    "pc": {"voice": "pt-BR-AntonioNeural", "rate": "+2%", "pitch": "+6Hz"},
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
    run([
        "ffmpeg", "-y", "-i", str(src),
        "-ac", "1", "-ar", str(SR),
        "-codec:a", "libmp3lame", "-b:a", BITRATE,
        "-write_xing", "0",
        str(dest),
    ])


def rimshot() -> np.ndarray:
    """Original ba-dum-tss: two drum hits and a short cymbal, no third-party sample."""
    t = np.arange(int(SR * 1.15), dtype=np.float32) / SR
    out = np.zeros_like(t)

    def hit(start: float, freq: float, dur: float, amp: float, noise: float) -> None:
        i0 = int(start * SR)
        n = int(dur * SR)
        tt = np.arange(n, dtype=np.float32) / SR
        env = np.exp(-tt * (18 if noise < 0.4 else 9))
        tone = np.sin(2 * np.pi * freq * tt) * (1.0 - noise)
        nz = np.random.default_rng(int(start * 1000) + 7).standard_normal(n).astype(np.float32) * noise
        chunk = (tone + nz) * env * amp
        out[i0:i0 + n] += chunk[: max(0, min(n, out.size - i0))]

    hit(0.00, 140, 0.16, 0.55, 0.25)
    hit(0.18, 120, 0.16, 0.5, 0.28)
    # cymbal
    i0 = int(0.38 * SR)
    n = int(0.7 * SR)
    tt = np.arange(n, dtype=np.float32) / SR
    rng = np.random.default_rng(99)
    cym = rng.standard_normal(n).astype(np.float32)
    cym = np.convolve(cym, np.array([0.2, 0.6, 0.2], dtype=np.float32), mode="same")
    env = np.exp(-tt * 4.2)
    out[i0:i0 + n] += cym * env * 0.22
    peak = float(np.max(np.abs(out)) + 1e-9)
    return fade(out / peak * 0.55, SR, 8)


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
    preset = VOICES[line["voice"]]
    spoken = line.get("speak") or line["text"]
    raw = Path(tempfile.mktemp(suffix=".mp3"))
    await synthesize(spoken, preset, raw)
    audio, sr = decode(raw)
    raw.unlink(missing_ok=True)
    if sr != SR:
        raise RuntimeError("unexpected sample rate")
    return fade(trim_silence(audio, sr), sr, 10)


async def build_joke(joke: dict, laugh: np.ndarray, sting: np.ndarray) -> dict:
    pieces: list[np.ndarray] = [silence(0.12)]
    cursor = 0.12
    timed = []
    punch_at = None
    for line in joke["lines"]:
        pause_before = float(line.get("pauseBefore") or 0)
        if pause_before:
            pieces.append(silence(pause_before))
            cursor += pause_before
        audio = await speak_line(line)
        start = cursor
        pieces.append(audio)
        cursor += audio.size / SR
        end = cursor
        pause_after = float(line.get("pauseAfter") or 0.22)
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
        if line.get("speak"):
            item["speak"] = line["speak"]
        if line.get("pauseAfter") is not None:
            item["pauseAfter"] = line["pauseAfter"]
        if item["punch"] and punch_at is None:
            punch_at = item["start"]
        timed.append(item)
        print(f"  {joke['id']:12} {start:6.2f}-{end:6.2f} {line['speaker']}: {line['text'][:48]}")

    pieces.append(silence(0.18))
    cursor += 0.18
    laugh_at = cursor
    pieces.append(laugh * 0.72)
    cursor += laugh.size / SR
    pieces.append(silence(0.08))
    cursor += 0.08
    pieces.append(sting)
    cursor += sting.size / SR
    pieces.append(silence(0.16))

    combined = np.concatenate(pieces)
    peak = float(np.max(np.abs(combined)) + 1e-9)
    if peak > 0.95:
        combined = combined * (0.95 / peak)

    wav = Path(tempfile.mktemp(suffix=".wav"))
    dest = OUT / f"{joke['id']}.mp3"
    write_wav(wav, combined)
    encode_mp3(wav, dest)
    wav.unlink(missing_ok=True)

    joke["lines"] = timed
    joke["punchAt"] = round(punch_at if punch_at is not None else timed[-1]["start"], 3)
    joke["duration"] = round(combined.size / SR, 3)
    joke["laughAt"] = round(laugh_at, 3)
    return {
        "id": joke["id"],
        "duration": joke["duration"],
        "punchAt": joke["punchAt"],
        "bytes": dest.stat().st_size,
        "lines": len(timed),
    }


async def main() -> None:
    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    OUT.mkdir(parents=True, exist_ok=True)
    laugh_path = Path(tempfile.mktemp(suffix=".mp3"))
    await synthesize("Há há!", VOICES["narrator"], laugh_path)
    laugh, _ = decode(laugh_path)
    laugh_path.unlink(missing_ok=True)
    laugh = fade(trim_silence(laugh, SR, pad_ms=10), SR, 8)
    sting = rimshot()

    report = []
    for joke in catalog["jokes"]:
        print("building", joke["id"])
        report.append(await build_joke(joke, laugh, sting))

    CATALOG.write_text(json.dumps(catalog, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    REPORT.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print("built", len(report), "narrations")


if __name__ == "__main__":
    asyncio.run(main())
