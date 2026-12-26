#!/usr/bin/env python3
"""Build combined name+sound MP3s for all 50 Bichinhos da Memória 2 animals."""
from __future__ import annotations

import asyncio
import json
import shutil
import subprocess
import tempfile
import wave
from pathlib import Path

import edge_tts
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
REPO = ROOT.parent
CATALOG = ROOT / "data" / "animals.json"
SOUNDS = ROOT / "assets" / "sounds"
OUT = ROOT / "assets" / "audio"
LAB_AUDIO = REPO / "lab-animais" / "assets" / "audio"
REPORT = ROOT / "scripts" / "build-report.json"

VOICE = "pt-BR-FranciscaNeural"
RATE = "-8%"
PITCH = "+2Hz"
GAP_MS = 120
SR = 44100
BITRATE = "64k"
LAB_IDS = {
    "cachorro", "gato", "vaca", "leao", "galo",
    "elefante", "lobo", "coruja", "golfinho", "sapo",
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


def trim_silence(audio: np.ndarray, sr: int, pad_ms: int = 12, rel: float = 0.06) -> np.ndarray:
    if audio.size == 0:
        return audio
    env = envelope(audio, sr)
    peak = float(np.max(env) + 1e-9)
    thresh = max(0.012, peak * rel)
    idx = np.where(env >= thresh)[0]
    if idx.size == 0:
        return audio
    pad = int(sr * pad_ms / 1000)
    start = max(0, int(idx[0]) - pad)
    end = min(audio.size, int(idx[-1]) + pad)
    return audio[start:end]


def cap_from_start(audio: np.ndarray, sr: int, max_s: float = 2.2) -> np.ndarray:
    max_n = int(max_s * sr)
    if audio.size <= max_n:
        return audio
    return audio[:max_n]


def fade(audio: np.ndarray, sr: int, ms: int = 18) -> np.ndarray:
    n = min(int(sr * ms / 1000), max(1, audio.size // 4))
    if n <= 1:
        return audio
    out = audio.copy()
    ramp = np.linspace(0.0, 1.0, n, dtype=np.float32)
    out[:n] *= ramp
    out[-n:] *= ramp[::-1]
    return out


def write_wav(path: Path, audio: np.ndarray, sr: int) -> None:
    pcm = (np.clip(audio, -1.0, 1.0) * 32767.0).astype(np.int16)
    with wave.open(str(path), "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(sr)
        handle.writeframes(pcm.tobytes())


def encode_mp3(src: Path, dest: Path) -> None:
    run([
        "ffmpeg", "-y", "-i", str(src),
        "-ac", "1", "-ar", str(SR),
        "-codec:a", "libmp3lame", "-b:a", BITRATE,
        "-write_xing", "0",
        str(dest),
    ])


def tighten_lead(path: Path, max_lead_ms: float = 32.0) -> None:
    """Re-trim encoder delay so decoded leading silence stays <= 35 ms."""
    for _ in range(4):
        info = metrics(path)
        if info["lead_ms"] <= max_lead_ms:
            return
        audio, sr = decode(path)
        trimmed = trim_silence(audio, sr, pad_ms=6, rel=0.05)
        wav = Path(tempfile.mktemp(suffix=".wav"))
        write_wav(wav, fade(trimmed, sr, 8), sr)
        encode_mp3(wav, path)
        wav.unlink(missing_ok=True)


def loudnorm_mp3(wav_path: Path, mp3_path: Path) -> None:
    probe = subprocess.check_output(
        [
            "ffmpeg", "-i", str(wav_path),
            "-af", "loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json",
            "-f", "null", "-",
        ],
        stderr=subprocess.STDOUT,
        text=True,
    )
    stats = json.loads(probe[probe.rfind("{") : probe.rfind("}") + 1])
    filt = (
        "loudnorm=I=-16:TP=-1.5:LRA=11:"
        f"measured_I={stats['input_i']}:"
        f"measured_TP={stats['input_tp']}:"
        f"measured_LRA={stats['input_lra']}:"
        f"measured_thresh={stats['input_thresh']}:"
        f"offset={stats['target_offset']}:"
        "linear=true"
    )
    tmp = Path(tempfile.mktemp(suffix=".mp3"))
    run([
        "ffmpeg", "-y", "-i", str(wav_path),
        "-af", filt,
        "-ac", "1", "-ar", str(SR),
        "-codec:a", "libmp3lame", "-b:a", BITRATE,
        "-write_xing", "0",
        str(tmp),
    ])
    shutil.move(str(tmp), str(mp3_path))


def metrics(path: Path) -> dict:
    audio, sr = decode(path)
    env = envelope(audio, sr)
    peak_env = float(np.max(env) + 1e-9)
    thresh = max(0.012, peak_env * 0.06)
    idx = np.where(env >= thresh)[0]
    lead = float(idx[0] / sr) if idx.size else 9.0
    rms = float(np.sqrt(np.mean(audio ** 2) + 1e-12))
    peak = float(np.max(np.abs(audio)) + 1e-12)
    probe = subprocess.check_output(
        [
            "ffprobe", "-v", "error",
            "-select_streams", "a:0",
            "-show_entries", "stream=sample_rate,channels,bit_rate",
            "-of", "json", str(path),
        ],
        text=True,
    )
    stream = json.loads(probe)["streams"][0]
    return {
        "duration": round(audio.size / sr, 3),
        "lead_ms": round(lead * 1000, 1),
        "rms_db": round(20 * np.log10(rms), 1),
        "peak_db": round(20 * np.log10(peak), 1),
        "bytes": path.stat().st_size,
        "sample_rate": int(stream.get("sample_rate") or 0),
        "channels": int(stream.get("channels") or 0),
    }


async def synthesize(text: str, dest: Path) -> None:
    last_error = None
    for attempt in range(4):
        try:
            communicate = edge_tts.Communicate(text, VOICE, rate=RATE, pitch=PITCH)
            await communicate.save(str(dest))
            if dest.is_file() and dest.stat().st_size > 1000:
                return
        except Exception as exc:  # noqa: BLE001
            last_error = exc
            await asyncio.sleep(1.2 * (attempt + 1))
    raise RuntimeError(f"edge-tts failed for {text!r}: {last_error}")


async def build_one(animal_id: str, name: str) -> dict:
    dest = OUT / f"{animal_id}.mp3"
    lab_src = LAB_AUDIO / f"{animal_id}.mp3"
    if animal_id in LAB_IDS and lab_src.is_file():
        audio, sr = decode(lab_src)
        audio = fade(trim_silence(audio, sr, pad_ms=6, rel=0.05), sr, 8)
        wav = Path(tempfile.mktemp(suffix=".wav"))
        write_wav(wav, audio, sr)
        encode_mp3(wav, dest)
        wav.unlink(missing_ok=True)
        tighten_lead(dest)
        info = metrics(dest)
        info.update({
            "id": animal_id,
            "name": name,
            "source": f"lab-animais/assets/audio/{animal_id}.mp3",
            "action": "reused validated lab clip and re-encoded 44.1kHz mono 64k",
        })
        return info

    raw_voice = Path(tempfile.mktemp(suffix=".mp3"))
    await synthesize(name, raw_voice)
    voice, sr = decode(raw_voice)
    raw_voice.unlink(missing_ok=True)
    voice = fade(trim_silence(voice, sr, pad_ms=6, rel=0.04), sr, 8)

    sound_src = SOUNDS / f"{animal_id}.mp3"
    sound, sr = decode(sound_src)
    sound = trim_silence(sound, sr, pad_ms=8, rel=0.07)
    sound = cap_from_start(sound, sr, 2.2)
    sound = fade(sound, sr, 20)

    gap = np.zeros(int(sr * GAP_MS / 1000), dtype=np.float32)
    combined = np.concatenate([voice, gap, sound])
    wav = Path(tempfile.mktemp(suffix=".wav"))
    write_wav(wav, combined, sr)
    loudnorm_mp3(wav, dest)
    wav.unlink(missing_ok=True)
    tighten_lead(dest)
    info = metrics(dest)
    info.update({
        "id": animal_id,
        "name": name,
        "voice": VOICE,
        "sound_source": f"assets/sounds/{animal_id}.mp3",
        "sound_action": "trimmed and normalized",
    })
    return info


async def main() -> None:
    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    animals = catalog["animals"]
    OUT.mkdir(parents=True, exist_ok=True)
    report = []
    for animal in animals:
        info = await build_one(animal["id"], animal["name"])
        report.append(info)
        print(
            f"{animal['id']:12} dur={info['duration']:.2f}s lead={info['lead_ms']:.0f}ms "
            f"rms={info['rms_db']:.1f} peak={info['peak_db']:.1f} {info['bytes']}B"
        )
    REPORT.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    bad = [
        item for item in report
        if item["lead_ms"] > 35.5 or item["bytes"] < 8000 or item["duration"] < 1.2
        or item["peak_db"] > -0.2 or item["sample_rate"] != 44100 or item["channels"] != 1
    ]
    if bad:
        raise SystemExit(f"audio outliers: {bad}")
    print(f"built {len(report)} combined clips")


if __name__ == "__main__":
    asyncio.run(main())
