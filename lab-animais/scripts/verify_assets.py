#!/usr/bin/env python3
"""Verify the 10 lab photos and combined MP3s."""
from __future__ import annotations

import json
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "data" / "animals.json"


def decode(path: Path) -> tuple[np.ndarray, int]:
    wav = Path(tempfile.mktemp(suffix=".wav"))
    subprocess.check_call(
        ["ffmpeg", "-y", "-i", str(path), "-ac", "1", "-ar", "44100", "-f", "wav", str(wav)],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    with wave.open(str(wav), "rb") as handle:
        sr = handle.getframerate()
        audio = np.frombuffer(handle.readframes(handle.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0
    wav.unlink(missing_ok=True)
    return audio, sr


def lead_ms(audio: np.ndarray, sr: int) -> float:
    win = max(1, int(sr * 0.012))
    env = np.convolve(np.abs(audio), np.ones(win) / win, mode="same")
    peak = float(np.max(env) + 1e-9)
    thresh = max(0.012, peak * 0.06)
    idx = np.where(env >= thresh)[0]
    if idx.size == 0:
        return 9999.0
    return 1000.0 * float(idx[0]) / sr


def main() -> int:
    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    animals = catalog["animals"]
    errors: list[str] = []
    if len(animals) != 10:
        errors.append(f"expected 10 animals, found {len(animals)}")

    for animal in animals:
        photo = ROOT / animal["photo"]
        audio = ROOT / animal["audio"]
        if not photo.is_file() or photo.stat().st_size < 4000:
            errors.append(f"{animal['id']}: missing or tiny photo")
        if not audio.is_file() or audio.stat().st_size < 8000:
            errors.append(f"{animal['id']}: missing or tiny mp3")
            continue
        header = audio.read_bytes()[:3]
        if header != b"ID3" and header[:2] != b"\xff\xfb" and header[:2] != b"\xff\xf3" and header[:2] != b"\xff\xf2":
            # Accept common MPEG frame syncs as well as ID3.
            raw = audio.read_bytes()[:4]
            if not (raw[:3] == b"ID3" or raw[0] == 0xFF):
                errors.append(f"{animal['id']}: not a valid mp3 header")
        samples, sr = decode(audio)
        duration = samples.size / sr
        rms = 20 * np.log10(float(np.sqrt(np.mean(samples ** 2) + 1e-12)))
        peak = 20 * np.log10(float(np.max(np.abs(samples)) + 1e-12))
        lead = lead_ms(samples, sr)
        print(
            f"{animal['id']:10} dur={duration:.2f}s lead={lead:.0f}ms "
            f"rms={rms:.1f}dB peak={peak:.1f}dB {audio.stat().st_size}B"
        )
        if duration < 1.2 or duration > 3.4:
            errors.append(f"{animal['id']}: duration {duration:.2f}s out of range")
        if lead > 50:
            errors.append(f"{animal['id']}: leading silence {lead:.0f}ms")
        if rms < -32:
            errors.append(f"{animal['id']}: too quiet ({rms:.1f} dB)")
        if peak > -0.3:
            errors.append(f"{animal['id']}: clipping risk ({peak:.1f} dB)")

    if errors:
        print("FAIL")
        for item in errors:
            print(" -", item)
        return 1
    print("OK: 10 photos and 10 combined MP3s verified")
    return 0


if __name__ == "__main__":
    sys.exit(main())
