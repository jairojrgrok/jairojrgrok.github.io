#!/usr/bin/env python3
"""Verify photos, source sounds, and combined instant-play MP3s for all catalog animals."""
from __future__ import annotations

import json
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "data" / "animals.json"


def mean_volume(path: Path) -> float:
    out = subprocess.check_output(
        ["ffmpeg", "-i", str(path), "-af", "volumedetect", "-f", "null", "-"],
        stderr=subprocess.STDOUT,
        text=True,
    )
    for line in out.splitlines():
        if "mean_volume:" in line:
            return float(line.split("mean_volume:")[1].split("dB")[0].strip())
    raise RuntimeError(f"no mean_volume for {path}")


def probe_stream(path: Path) -> dict:
    raw = subprocess.check_output(
        [
            "ffprobe", "-v", "error",
            "-select_streams", "a:0",
            "-show_entries", "stream=codec_name,sample_rate,channels,bit_rate:format=duration",
            "-of", "json", str(path),
        ],
        text=True,
    )
    data = json.loads(raw)
    stream = (data.get("streams") or [{}])[0]
    fmt = data.get("format") or {}
    return {
        "codec": stream.get("codec_name"),
        "sample_rate": int(stream.get("sample_rate") or 0),
        "channels": int(stream.get("channels") or 0),
        "duration": float(fmt.get("duration") or 0),
    }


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


def check_mp3(path: Path, errors: list[str], label: str, combined: bool) -> None:
    if not path.is_file():
        errors.append(f"missing {label} {path}")
        return
    if path.stat().st_size < 8000:
        errors.append(f"{label} too small {path} ({path.stat().st_size}B)")
        return
    header = path.read_bytes()[:4]
    if not (header[:3] == b"ID3" or header[0] == 0xFF):
        errors.append(f"{label} not a valid mp3 header {path}")
    try:
        info = probe_stream(path)
        if info["codec"] != "mp3":
            errors.append(f"{label} codec {info['codec']} {path}")
        vol = mean_volume(path)
        if vol <= -45:
            errors.append(f"silent {label} {path} mean_volume={vol}")
        if combined:
            if info["sample_rate"] != 44100:
                errors.append(f"{label} sample_rate {info['sample_rate']} {path}")
            if info["channels"] != 1:
                errors.append(f"{label} channels {info['channels']} {path}")
            samples, sr = decode(path)
            duration = samples.size / sr
            rms = 20 * np.log10(float(np.sqrt(np.mean(samples ** 2) + 1e-12)))
            peak = 20 * np.log10(float(np.max(np.abs(samples)) + 1e-12))
            lead = lead_ms(samples, sr)
            print(
                f"{path.stem:12} dur={duration:.2f}s lead={lead:.0f}ms "
                f"rms={rms:.1f}dB peak={peak:.1f}dB {path.stat().st_size}B"
            )
            if duration < 1.2 or duration > 4.2:
                errors.append(f"{label} duration {duration:.2f}s out of range {path}")
            if lead > 40:
                errors.append(f"{label} leading silence {lead:.0f}ms {path}")
            if rms < -32:
                errors.append(f"{label} too quiet ({rms:.1f} dB) {path}")
            if peak > -0.3:
                errors.append(f"{label} clipping risk ({peak:.1f} dB) {path}")
            if vol < -28:
                errors.append(f"{label} loudness too low mean_volume={vol} {path}")
    except Exception as exc:  # noqa: BLE001
        errors.append(f"bad {label} {path}: {exc}")


def main() -> int:
    data = json.loads(CATALOG.read_text(encoding="utf-8"))
    animals = data.get("animals") or []
    errors = []
    if len(animals) != 50:
        errors.append(f"expected 50 animals, found {len(animals)}")
    ids = set()
    for animal in animals:
        aid = animal.get("id")
        if not aid or aid in ids:
            errors.append(f"duplicate or missing id: {aid}")
        ids.add(aid)
        photo = ROOT / animal["photo"]
        sound = ROOT / animal["sound"]
        audio_rel = animal.get("audio") or f"assets/audio/{aid}.mp3"
        audio = ROOT / audio_rel
        if animal.get("audio") != f"assets/audio/{aid}.mp3":
            errors.append(f"{aid}: expected audio assets/audio/{aid}.mp3, got {animal.get('audio')}")
        if not photo.is_file():
            errors.append(f"missing photo {photo}")
        else:
            if photo.stat().st_size <= 3000:
                errors.append(f"photo too small {photo}")
            try:
                with Image.open(photo) as im:
                    im.verify()
                with Image.open(photo) as im:
                    if im.size[0] < 200 or im.size[1] < 200:
                        errors.append(f"photo dimensions too small {photo} {im.size}")
            except Exception as exc:  # noqa: BLE001
                errors.append(f"corrupt photo {photo}: {exc}")
        check_mp3(sound, errors, f"{aid} sound", combined=False)
        check_mp3(audio, errors, f"{aid} audio", combined=True)
    audio_files = sorted((ROOT / "assets" / "audio").glob("*.mp3"))
    if len(audio_files) != 50:
        errors.append(f"expected 50 combined mp3s, found {len(audio_files)}")
    if errors:
        print("FAIL")
        for err in errors:
            print(" -", err)
        return 1
    print(f"OK {len(animals)} animals, photos, source sounds, and combined MP3s verified")
    return 0


if __name__ == "__main__":
    sys.exit(main())
