"""Makes the sounds of Astral Chains: python3 tools/make_chain_sounds.py  (needs numpy and ffmpeg)

The metal is cut from chain-links.ogg and chain-release.ogg. Glass, creaks, thumps and echoes are synthesized.
Each clip has one instant that must meet the picture, given here as HIT and in scripts/nova/fx.mjs as `hits`.
"""
import subprocess
from pathlib import Path
import numpy as np

SR = 48000
OUT = Path(__file__).resolve().parents[1] / "assets/nova/sounds"
rng = np.random.default_rng(77)
T = lambda s: np.arange(int(s * SR)) / SR


def read(name):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(OUT / name), "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, "<f4").astype(float)


def band(x, lo, hi):
    f = np.fft.rfftfreq(len(x), 1 / SR)
    return np.fft.irfft(np.fft.rfft(x) / np.sqrt(1 + (lo / np.maximum(f, 1)) ** 6) / np.sqrt(1 + (f / hi) ** 6), len(x))


def pitch(x, k):
    """Slower and lower for k under 1."""
    return np.interp(np.arange(0, len(x) - 1, k), np.arange(len(x)), x)


def ring(freqs, decay, s, spread=.0):
    t = T(s)
    return sum(rng.uniform(.4, 1) * np.sin(2 * np.pi * f * t + rng.uniform(0, 6.28)) * np.exp(-t / (decay * rng.uniform(.5, 1.2) * (freqs[0] / f) ** .4)) for f in freqs) / len(freqs) ** .5


def thump(f0, f1, s, decay):
    t = T(s)
    return np.sin(2 * np.pi * np.cumsum(f1 + (f0 - f1) * np.exp(-t * 26)) / SR) * np.exp(-t / decay) * np.minimum(1, t / .002)


def glass(s=.5, n=26, lo=1800, hi=9000):
    """A sheet giving way: one sharp crack, then splinters."""
    x = np.zeros(int((s + .4) * SR)); t = T(.03)
    x[:len(t)] += band(rng.normal(size=len(t)), 900, 14000) * np.exp(-t / .006) * 1.3
    for i in range(n):
        at = rng.uniform(0, 1) ** 2.2 * s
        p = ring(sorted(rng.uniform(lo, hi, 4)), rng.uniform(.012, .05), .3) * rng.uniform(.12, .5) * (1 - .6 * at / s)
        k = int(at * SR); x[k:k + len(p)] += p[:len(x) - k]
    return x


def mix(length, *parts):
    """parts: (seconds, gain, pan from -1 to 1, sound)"""
    y = np.zeros((int(length * SR), 2))
    for at, g, pan, x in parts:
        k = int(round(at * SR)); n = min(len(x), len(y) - k)
        if n > 0:
            y[k:k + n, 0] += x[:n] * g * np.cos((pan + 1) * np.pi / 4) * 1.414
            y[k:k + n, 1] += x[:n] * g * np.sin((pan + 1) * np.pi / 4) * 1.414
    return y


def space(y, wet=.22, s=1.1, tone=3800):
    """A wide, dark echo."""
    n = int(s * SR); out = y.copy()
    for c in (0, 1):
        ir = band(rng.normal(size=n), 160, tone) * np.exp(-np.arange(n) / SR / (s / 4.5)) * np.minimum(1, np.arange(n) / (.012 * SR))
        ir /= np.sqrt((ir ** 2).sum()); m = 1 << int(np.ceil(np.log2(len(y) + n)))
        out[:, c] += wet * np.fft.irfft(np.fft.rfft(y[:, c], m) * np.fft.rfft(ir, m), m)[:len(y)]
    return out


def save(name, y, peak=.93):
    n = int(.06 * SR); y[-n:] *= np.linspace(1, 0, n)[:, None] ** 1.5
    y = np.tanh(y / np.abs(y).max() * 1.5) / np.tanh(1.5) * peak
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-c:a", "libvorbis", "-q:a", "4", "-map_metadata", "-1", str(OUT / name)], input=y.astype("<f4").tobytes(), check=True)


def swell(s, lo, hi, power=3):
    t = T(s); return band(rng.normal(size=len(t)), lo, hi) * (t / s) ** power


links, loose = read("chain-links.ogg"), read("chain-release.ogg")
rattle, snap = links[:int(.80 * SR)], links[int(.835 * SR):int(1.5 * SR)]

# space draws a breath, shatters, and seven cracks tear open after it. HIT .38
cuts = [(.38 + .28 + .045 * i, .62 - .03 * i, (-.7, .6, -.3, .8, -.8, .35, 0)[i], glass(.3, 12, 1400, 7000)) for i in range(7)]
save("rift-open.ogg", space(mix(2.3, (0, .55, 0, swell(.38, 250, 2600)), (.0, .5, 0, swell(.38, 40, 160, 2) * 2), (.38, 1.9, 0, glass(.6, 40)), (.38, .8, 0, thump(150, 38, 1.1, .32)),
                                (.383, .5, .1, band(rng.normal(size=int(.4 * SR)), 200, 1800) * np.exp(-T(.4) / .07)), *cuts, (.62, .35, 0, thump(90, 34, 1.0, .3))), .34, 1.5))

# chains pour out, whip round and lock. HIT .875
save("chain-lock.ogg", space(mix(2.5, (0, .8, -.25, links), (.05, .42, .5, pitch(links, .94)[:int(1.2 * SR)]), (.25, .30, -.6, pitch(rattle, 1.18)), (.875, 1.0, 0, thump(120, 46, .9, .2)),
                                 (.875, .55, .1, ring([196, 311, 523, 830, 1322, 2110], .34, 1.4)), (.70, .30, 0, swell(.175, 400, 3000, 2))), .2, 1.0))

# iron under load: it sticks and slips, faster as it nears its limit. HIT 0, and 1.42 s to the end of it
t = T(1.5); grow = np.clip(t / 1.35, 0, 1); beat = np.interp(t, [0, .2, .36, .58, .74, 1, 1.34, 1.46, 1.5], [.1, .7, .3, .85, .45, .9, 1, .6, 0])
phase = np.cumsum(16 + 46 * grow ** 2 + 6 * np.sin(2 * np.pi * 2.3 * t)) / SR
slips = (np.diff(np.floor(phase), prepend=0) > 0) * rng.uniform(.5, 1, len(t))
creak = lambda f, d: np.fft.irfft(np.fft.rfft(slips, 1 << 18) * np.fft.rfft(ring(f, d, .4), 1 << 18), 1 << 18)[:len(t)]
groan = np.sin(2 * np.pi * np.cumsum(58 + 34 * grow) / SR + 1.5 * np.sin(2 * np.pi * 29 * t))
bed = np.resize(pitch(rattle, .8), len(t))
save("chain-strain.ogg", space(mix(1.62, (0, 1.0, -.2, creak([410, 655, 1130, 1790, 2900], .05) * beat), (0, .7, .35, creak([290, 505, 930, 2300], .07) * beat), (0, .42, 0, groan * beat), (0, .55, .1, bed * beat ** 1.5)), .14, .7), .8)

# yanked back, and the chains bite. HIT .06
save("chain-yank.ogg", space(mix(1.5, (0, .5, 0, swell(.06, 500, 6000, 2)), (.035, 1.0, -.15, snap), (.06, .6, .35, pitch(snap, .82)), (.06, 1.15, 0, thump(140, 44, .8, .2)), (.06, .5, 0, ring([164, 262, 440, 698, 1108], .3, 1.0))), .2, .8))

# one chain parting: a bright crack and a string let go. HIT .03
w = T(.5); twang = np.sin(2 * np.pi * np.cumsum(520 + 900 * np.exp(-w * 16)) / SR) * np.exp(-w / .07)
save("chain-snap.ogg", space(mix(.95, (.03, 1.0, 0, glass(.12, 10, 2400, 8000)), (.03, .7, -.2, pitch(snap, 1.35)), (.03, .45, .2, twang), (.03, .6, 0, thump(210, 80, .3, .07)), (.03, .5, .2, ring([880, 1410, 2230, 3560], .12, .6))), .16, .6), .85)

# the last one goes and everything bursts: the links fly, and rain down. HIT .05
rain = [(.18 + rng.uniform(0, 1) ** 1.4 * 1.15, rng.uniform(.10, .3), rng.uniform(-.9, .9), ring(sorted(rng.uniform(900, 5200, 4)), .05, .3)) for _ in range(38)]
save("chain-burst.ogg", space(mix(2.6, (0, .5, 0, swell(.05, 300, 5000, 2)), (.05, 1.3, 0, thump(170, 32, 1.4, .36)), (.05, .9, 0, glass(.7, 40, 1500, 8000)), (.04, .8, -.3, pitch(loose, .9)), (.08, .6, .45, loose), (.05, .45, 0, band(rng.normal(size=int(.6 * SR)), 120, 1500) * np.exp(-T(.6) / .12)), *rain), .32, 1.5))

# a crack drawing shut: a rush inwards, and a soft knock. HIT .34
save("rift-close.ogg", space(mix(1.5, (0, .8, -.3, swell(.34, 300, 3400, 3.5)), (0, .6, .3, swell(.34, 180, 1500, 2.5)), (.34, .7, 0, thump(110, 42, .7, .16)), (.34, .55, .2, glass(.18, 10, 2600, 9000)), (.34, .22, 0, ring([523, 784, 1175, 1760], .4, 1.0))), .34, 1.1), .72)
