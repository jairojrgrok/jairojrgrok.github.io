#!/usr/bin/env python3
"""Original synthesized sound effects. No third-party samples."""
from __future__ import annotations

import numpy as np

SR = 44100


def _fade(audio: np.ndarray, ms: int = 12) -> np.ndarray:
    n = min(int(SR * ms / 1000), max(1, audio.size // 4))
    if n <= 1:
        return audio
    out = audio.copy()
    ramp = np.linspace(0.0, 1.0, n, dtype=np.float32)
    out[:n] *= ramp
    out[-n:] *= ramp[::-1]
    return out


def _norm(audio: np.ndarray, peak: float = 0.7) -> np.ndarray:
    mag = float(np.max(np.abs(audio)) + 1e-9)
    return _fade(audio / mag * peak, 10)


def chime() -> np.ndarray:
    t = np.arange(int(SR * 0.55), dtype=np.float32) / SR
    tone = (
        np.sin(2 * np.pi * 880 * t) * np.exp(-t * 6)
        + 0.45 * np.sin(2 * np.pi * 1320 * t) * np.exp(-t * 8)
    )
    return _norm(tone.astype(np.float32), 0.55)


def lamp() -> np.ndarray:
    rng = np.random.default_rng(11)
    n = int(SR * 0.7)
    t = np.arange(n, dtype=np.float32) / SR
    noise = rng.standard_normal(n).astype(np.float32)
    noise = np.convolve(noise, np.ones(18, dtype=np.float32) / 18, mode="same")
    rub = noise * (0.35 + 0.65 * np.sin(2 * np.pi * 7 * t) ** 2) * np.exp(-t * 1.4)
    return _norm(rub, 0.42)


def magic() -> np.ndarray:
    t = np.arange(int(SR * 0.9), dtype=np.float32) / SR
    sparkle = np.zeros_like(t)
    for i, freq in enumerate((740, 988, 1175, 1480, 1760)):
        start = 0.06 * i
        local = np.clip(t - start, 0, None)
        sparkle += np.sin(2 * np.pi * freq * local) * np.exp(-local * 7) * (t >= start)
    return _norm(sparkle.astype(np.float32), 0.5)


def waves() -> np.ndarray:
    rng = np.random.default_rng(21)
    n = int(SR * 1.6)
    t = np.arange(n, dtype=np.float32) / SR
    noise = rng.standard_normal(n).astype(np.float32)
    kernel = np.exp(-np.linspace(0, 4, 80)).astype(np.float32)
    kernel /= kernel.sum()
    wash = np.convolve(noise, kernel, mode="same")
    swell = 0.45 + 0.55 * np.sin(2 * np.pi * 0.55 * t) ** 2
    return _norm(wash * swell, 0.38)


def storm() -> np.ndarray:
    rng = np.random.default_rng(33)
    n = int(SR * 1.4)
    t = np.arange(n, dtype=np.float32) / SR
    rumble = rng.standard_normal(n).astype(np.float32)
    rumble = np.convolve(rumble, np.ones(60, dtype=np.float32) / 60, mode="same")
    thunder = np.sin(2 * np.pi * 48 * t) * np.exp(-t * 1.8)
    crack = rng.standard_normal(n).astype(np.float32) * np.exp(-((t - 0.18) ** 2) / 0.002)
    return _norm(rumble * 0.7 + thunder * 0.8 + crack * 0.35, 0.48)


def door() -> np.ndarray:
    t = np.arange(int(SR * 0.85), dtype=np.float32) / SR
    creak = np.sin(2 * np.pi * (180 + 90 * t) * t) * np.exp(-t * 2.2)
    grit = np.sin(2 * np.pi * 420 * t) * 0.25 * np.exp(-t * 3)
    return _norm((creak + grit).astype(np.float32), 0.4)


def quack() -> np.ndarray:
    t = np.arange(int(SR * 0.28), dtype=np.float32) / SR
    freq = 280 - 70 * t
    body = np.sin(2 * np.pi * freq * t) * np.exp(-t * 9)
    buzz = np.sin(2 * np.pi * freq * 2.1 * t) * 0.35 * np.exp(-t * 11)
    one = (body + buzz).astype(np.float32)
    gap = np.zeros(int(SR * 0.08), dtype=np.float32)
    return _norm(np.concatenate([one, gap, one * 0.85]), 0.46)


def knock() -> np.ndarray:
    t = np.arange(int(SR * 0.12), dtype=np.float32) / SR
    hit = np.sin(2 * np.pi * 140 * t) * np.exp(-t * 28)
    one = hit.astype(np.float32)
    gap = np.zeros(int(SR * 0.1), dtype=np.float32)
    return _norm(np.concatenate([one, gap, one, gap, one * 0.9]), 0.5)


def clap() -> np.ndarray:
    rng = np.random.default_rng(21)
    n = int(SR * 0.22)
    t = np.arange(n, dtype=np.float32) / SR
    noise = rng.standard_normal(n).astype(np.float32)
    noise = np.convolve(noise, np.array([0.15, 0.7, 0.15], dtype=np.float32), mode="same")
    body = np.sin(2 * np.pi * 190 * t) * 0.35
    return _norm(((noise * 0.8 + body) * np.exp(-t * 16)).astype(np.float32), 0.5)


def snap() -> np.ndarray:
    n = int(SR * 0.09)
    t = np.arange(n, dtype=np.float32) / SR
    click = np.sin(2 * np.pi * 1800 * t) * np.exp(-t * 55)
    return _norm(click.astype(np.float32), 0.42)


def _engine(freq: float, seconds: float, wobble: float, seed: int) -> np.ndarray:
    n = int(SR * seconds)
    t = np.arange(n, dtype=np.float32) / SR
    tone = np.sin(2 * np.pi * freq * t + wobble * np.sin(2 * np.pi * 7 * t))
    tone += 0.35 * np.sin(2 * np.pi * freq * 2 * t)
    rng = np.random.default_rng(seed)
    grit = rng.standard_normal(n).astype(np.float32) * 0.08
    env = np.minimum(1.0, t * 8) * np.exp(-t * 1.4)
    return _norm(((tone + grit) * env).astype(np.float32), 0.46)


def fusca() -> np.ndarray:
    return _engine(78, 0.85, 1.8, 31)


def ferrari() -> np.ndarray:
    return _engine(146, 0.7, 0.4, 37)


def scooter() -> np.ndarray:
    return _engine(210, 0.55, 2.4, 41)


def sanfona() -> np.ndarray:
    n = int(SR * 1.15)
    t = np.arange(n, dtype=np.float32) / SR
    bellows = 0.55 + 0.45 * np.sin(2 * np.pi * 5.5 * t)
    chord = (
        np.sin(2 * np.pi * 196 * t)
        + 0.7 * np.sin(2 * np.pi * 247 * t)
        + 0.55 * np.sin(2 * np.pi * 294 * t)
        + 0.25 * np.sin(2 * np.pi * 392 * t)
    )
    env = np.minimum(1.0, t * 10) * np.exp(-t * 1.1)
    return _norm((chord * bellows * env).astype(np.float32), 0.42)


def ding() -> np.ndarray:
    t = np.arange(int(SR * 0.7), dtype=np.float32) / SR
    tone = np.sin(2 * np.pi * 988 * t) * np.exp(-t * 4.5)
    tone += 0.35 * np.sin(2 * np.pi * 1480 * t) * np.exp(-t * 6)
    return _norm(tone.astype(np.float32), 0.48)


def parrot() -> np.ndarray:
    t = np.arange(int(SR * 0.32), dtype=np.float32) / SR
    freq = 920 + 280 * np.sin(2 * np.pi * 18 * t)
    body = np.sin(2 * np.pi * freq * t) * np.exp(-t * 7)
    rasp = np.sin(2 * np.pi * freq * 1.7 * t) * 0.4 * np.exp(-t * 9)
    one = (body + rasp).astype(np.float32)
    gap = np.zeros(int(SR * 0.07), dtype=np.float32)
    return _norm(np.concatenate([one, gap, one * 0.8]), 0.44)


def rooster() -> np.ndarray:
    n = int(SR * 0.85)
    t = np.arange(n, dtype=np.float32) / SR
    freq = 420 + 180 * np.minimum(t / 0.25, 1.0) - 90 * np.clip((t - 0.45) / 0.3, 0, 1)
    body = np.sin(2 * np.pi * freq * t)
    buzz = 0.3 * np.sin(2 * np.pi * freq * 2 * t)
    env = np.minimum(1.0, t * 14) * np.exp(-np.clip(t - 0.35, 0, None) * 4)
    return _norm(((body + buzz) * env).astype(np.float32), 0.42)


def farm() -> np.ndarray:
    rng = np.random.default_rng(53)
    n = int(SR * 1.3)
    t = np.arange(n, dtype=np.float32) / SR
    noise = rng.standard_normal(n).astype(np.float32)
    noise = np.convolve(noise, np.ones(40, dtype=np.float32) / 40, mode="same")
    chirp = np.sin(2 * np.pi * (1800 + 400 * np.sin(2 * np.pi * 9 * t)) * t) * (np.sin(2 * np.pi * 3 * t) > 0.6)
    env = np.minimum(1.0, t * 6) * np.exp(-t * 0.8)
    return _norm(((noise * 0.35 + chirp * 0.25) * env).astype(np.float32), 0.32)


def airplane() -> np.ndarray:
    rng = np.random.default_rng(61)
    n = int(SR * 1.4)
    t = np.arange(n, dtype=np.float32) / SR
    noise = rng.standard_normal(n).astype(np.float32)
    noise = np.convolve(noise, np.ones(24, dtype=np.float32) / 24, mode="same")
    drone = np.sin(2 * np.pi * (90 + 40 * t) * t)
    env = np.minimum(1.0, t * 3) * np.exp(-t * 0.9)
    return _norm(((noise * 0.7 + drone * 0.35) * env).astype(np.float32), 0.4)


def rimshot() -> np.ndarray:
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
    i0 = int(0.38 * SR)
    n = int(0.7 * SR)
    tt = np.arange(n, dtype=np.float32) / SR
    rng = np.random.default_rng(99)
    cym = rng.standard_normal(n).astype(np.float32)
    cym = np.convolve(cym, np.array([0.2, 0.6, 0.2], dtype=np.float32), mode="same")
    out[i0:i0 + n] += cym * np.exp(-tt * 4.2) * 0.22
    return _norm(out, 0.55)


EFFECTS = {
    "chime": chime,
    "lamp": lamp,
    "magic": magic,
    "waves": waves,
    "storm": storm,
    "door": door,
    "quack": quack,
    "knock": knock,
    "clap": clap,
    "snap": snap,
    "fusca": fusca,
    "ferrari": ferrari,
    "scooter": scooter,
    "sanfona": sanfona,
    "ding": ding,
    "parrot": parrot,
    "rooster": rooster,
    "farm": farm,
    "airplane": airplane,
}


def render(effect_id: str) -> np.ndarray:
    if effect_id not in EFFECTS:
        known = ", ".join(sorted(EFFECTS))
        raise KeyError(f"efeito desconhecido '{effect_id}'. Use um destes: {known}")
    return EFFECTS[effect_id]()
