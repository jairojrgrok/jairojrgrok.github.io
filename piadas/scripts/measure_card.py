#!/usr/bin/env python3
"""Transcribe a card narration and measure pace, pitch and loudness.

The critic uses this when the audio cannot be heard directly.
"""
from __future__ import annotations

import json
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]


def decode(path: Path) -> np.ndarray:
    wav = Path(tempfile.mktemp(suffix=".wav"))
    subprocess.check_call(
        ["ffmpeg", "-y", "-i", str(path), "-ac", "1", "-ar", "16000", "-f", "wav", str(wav)],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    import wave

    with wave.open(str(wav), "rb") as handle:
        audio = np.frombuffer(handle.readframes(handle.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0
    wav.unlink(missing_ok=True)
    return audio


def pitch_hz(segment: np.ndarray, sr: int = 16000) -> float | None:
    if segment.size < sr // 10:
        return None
    segment = segment - np.mean(segment)
    corr = np.correlate(segment, segment, mode="full")[segment.size - 1 :]
    min_lag = int(sr / 400)
    max_lag = int(sr / 70)
    if max_lag >= corr.size:
        return None
    window = corr[min_lag:max_lag]
    if window.size == 0 or float(np.max(window)) <= 0:
        return None
    lag = int(np.argmax(window)) + min_lag
    return round(sr / lag, 1)


def main() -> None:
    if len(sys.argv) != 2:
        raise SystemExit("uso: python3 piadas/scripts/measure_card.py <id>")
    joke_id = sys.argv[1]
    catalog = json.loads((ROOT / "data" / "jokes.json").read_text(encoding="utf-8"))
    joke = next((item for item in catalog["jokes"] if item["id"] == joke_id), None)
    timed = Path("/tmp/piadas-stage2/timed") / f"{joke_id}.json"
    audio_path = ROOT / "assets" / "audio" / f"{joke_id}.mp3"
    if timed.is_file():
        joke = json.loads(timed.read_text(encoding="utf-8"))
    if joke is None or not audio_path.is_file():
        raise SystemExit(f"faltam dados ou áudio de {joke_id}")

    samples = decode(audio_path)
    from faster_whisper import WhisperModel

    model = WhisperModel("small", device="cpu", compute_type="int8")
    segments, _ = model.transcribe(samples, language="pt", beam_size=5)
    transcript = " ".join(segment.text.strip() for segment in segments).strip()

    lines = []
    for line in joke.get("lines") or []:
        start = float(line.get("start") or 0)
        end = float(line.get("end") or start)
        chunk = samples[int(start * 16000) : int(end * 16000)]
        rms = float(np.sqrt(np.mean(chunk ** 2))) if chunk.size else 0.0
        words = max(1, len(str(line.get("text") or "").split()))
        duration = max(0.01, end - start)
        lines.append({
            "speaker": line.get("speaker"),
            "text": line.get("text"),
            "start": start,
            "end": end,
            "seconds": round(duration, 2),
            "wordsPerSecond": round(words / duration, 2),
            "rms": round(rms, 4),
            "pitchHz": pitch_hz(chunk),
            "punch": bool(line.get("punch")),
        })

    report = {
        "id": joke_id,
        "transcript": transcript,
        "duration": round(samples.size / 16000, 2),
        "peak": round(float(np.max(np.abs(samples))), 3),
        "lines": lines,
    }
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
