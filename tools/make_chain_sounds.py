"""Makes the sounds of Astral Chains: python3 tools/make_chain_sounds.py  (needs numpy and ffmpeg)

These are chains of gravity: deep swells, thumps and hums, with only a trace of metal, cut from chain-links.ogg and
chain-release.ogg. Everything else is synthesized.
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


def carry(x):
    """Weight that small speakers can still play: less below hearing, more in the middle."""
    f = np.fft.rfftfreq(len(x), 1 / SR)
    return np.fft.irfft(np.fft.rfft(x) * np.interp(np.log(np.maximum(f, 20)), np.log([20, 45, 90, 180, 400, 1200, 4000, 12000]), [.15, .4, .8, 1.5, 2.8, 3.4, 3.0, 2.0]), len(x))


def save(name, y, peak=.86):
    y = np.stack([carry(y[:, 0]), carry(y[:, 1])], 1)
    n = int(.06 * SR); y[-n:] *= np.linspace(1, 0, n)[:, None] ** 1.5
    y = np.tanh(y / np.abs(y).max() * 1.5) / np.tanh(1.5) * peak
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-c:a", "libvorbis", "-q:a", "4", "-map_metadata", "-1", str(OUT / name)], input=y.astype("<f4").tobytes(), check=True)


def swell(s, lo, hi, power=3):
    t = T(s); return band(rng.normal(size=len(t)), lo, hi) * (t / s) ** power


def hum(freqs, s, bend=lambda t: 1.0, beat=.7):
    """A low chord whose voices drift against one another: the sound of something heavy hanging in space."""
    t = T(s); b = np.broadcast_to(bend(t), t.shape)
    return sum(np.sin(2 * np.pi * np.cumsum(f * d * b) / SR + rng.uniform(0, 6.28)) / (1 + i * .5) for i, f in enumerate(freqs) for d in (1, 1 + beat / f)) / len(freqs) ** .5


def edge(s, up=.02, down=.2):
    """In and out without a click."""
    t = T(s); return np.minimum(1, t / up) * np.minimum(1, (s - t) / down)


def whoosh(s, at, lo, hi, width=.12):
    """Something large going past at a given moment."""
    t = T(s); return band(rng.normal(size=len(t)), lo, hi) * np.exp(-((t - at) / width) ** 2)


links, loose = read("chain-links.ogg"), read("chain-release.ogg")
dull = band(links, 90, 1500)                                        # the metal, as if heard through a wall
snap = dull[int(.835 * SR):int(1.5 * SR)]

# space draws a breath, gives way, and the tears open one after another. HIT .38
cuts = [(.40 + .05 * i, .34 - .04 * i, (-.7, .6, -.3, .8)[i], glass(.25, 9, 1000, 4200)) for i in range(4)]
save("rift-open.ogg", space(mix(2.4, (0, .32, 0, swell(.38, 60, 900)), (0, .4, 0, hum([41, 62], .38, lambda t: 1 + 1.6 * (t / .38) ** 2) * (T(.38) / .38) ** 2),
                                (.38, 1.5, 0, thump(130, 30, 1.6, .5)), (.38, .75, 0, glass(.4, 18, 1100, 5200)), (.383, .6, .1, band(rng.normal(size=int(.6 * SR)), 70, 900) * np.exp(-T(.6) / .12)),
                                (.38, .5, 0, hum([55, 82.4, 110, 164.8], 1.7, lambda t: 1 - .10 * np.exp(-t * 3)) * np.exp(-T(1.7) / .6) * edge(1.7)), *cuts), .42, 1.7, 2600))

# gravity takes hold: three turns sweep round, each tighter, and close with a deep blow. HIT .875
save("chain-lock.ogg", space(mix(2.6, (0, .55, -.6, whoosh(.6, .20, 110, 1100)), (.18, .65, .6, whoosh(.6, .22, 130, 1500, .10)), (.42, .5, 0, whoosh(.455, .38, 150, 2100, .09)),
                                 (0, .3, 0, hum([49, 73.4, 98], .875, lambda t: 1 + .9 * (t / .875) ** 3) * (T(.875) / .875) ** 1.5), (0, .16, -.25, dull[:int(.875 * SR)]),
                                 (.875, 1.7, 0, thump(125, 33, 1.4, .36)), (.875, .30, 0, snap), (.875, .55, 0, hum([65.4, 98, 130.8, 196], 1.5, lambda t: 1 + .05 * np.exp(-t * 5)) * np.exp(-T(1.5) / .45) * edge(1.5, .004)),
                                 (.875, .16, .1, ring([392, 587, 784], .4, 1.4))), .30, 1.3, 2600))

# pulled to its limit: a hum that rises and shakes harder. HIT 0, and 1.42 s to the end of it
t = T(1.5); grow = np.clip(t / 1.35, 0, 1); beat = np.interp(t, [0, .2, .36, .58, .74, 1, 1.34, 1.46, 1.5], [.1, .7, .3, .85, .45, .9, 1, .6, 0])
shake = .62 + .38 * np.sin(2 * np.pi * np.cumsum(11 + 17 * grow) / SR)
groan = hum([55, 82.4, 110, 165], 1.5, lambda t: 1 + .62 * np.clip(t / 1.35, 0, 1) ** 1.6 + .02 * np.sin(2 * np.pi * 5 * t), 2.4)
save("chain-strain.ogg", space(mix(1.62, (0, 1.0, 0, groan * beat * shake), (0, .55, -.3, band(rng.normal(size=len(t)), 90, 700) * beat * shake), (0, .22, .4, band(rng.normal(size=len(t)), 700, 2400) * beat ** 2 * shake * grow),
                                   (0, .10, .1, np.resize(dull[:int(.8 * SR)], len(t)) * beat ** 1.5)), .18, .8, 2600), .7)

# dragged back: a rush, and a blow with weight behind it. HIT .06
save("chain-yank.ogg", space(mix(1.8, (0, .6, 0, swell(.06, 120, 2200, 2)), (.06, 1.8, 0, thump(150, 32, 1.3, .32)), (.06, .5, 0, band(rng.normal(size=int(.4 * SR)), 80, 1100) * np.exp(-T(.4) / .07)), (.05, .28, -.15, snap),
                                 (.06, .5, 0, hum([58.3, 87.3, 116.5], 1.3, lambda t: 1 + .25 * np.exp(-t * 7)) * np.exp(-T(1.3) / .35) * edge(1.3, .004))), .28, 1.1, 2400))

# one chain parting: a string of space let go, falling. HIT .03
w = T(.6); twang = np.sin(2 * np.pi * np.cumsum(110 + 520 * np.exp(-w * 13)) / SR) * np.exp(-w / .11)
save("chain-snap.ogg", space(mix(1.05, (.03, .9, 0, twang), (.03, .42, 0, glass(.10, 7, 1300, 5000)), (.03, 1.0, 0, thump(190, 52, .5, .12)), (.03, .4, .2, band(rng.normal(size=int(.3 * SR)), 200, 2400) * np.exp(-T(.3) / .045))), .24, .8, 3000), .74)

# the last one goes: everything held in is let out, and falls away. HIT .05
rain = [(.16 + rng.uniform(0, 1) ** 1.3 * 1.1, rng.uniform(.04, .11), rng.uniform(-.9, .9), ring(sorted(rng.uniform(700, 2600, 3)), .07, .3)) for _ in range(20)]
save("chain-burst.ogg", space(mix(2.8, (0, .5, 0, swell(.05, 150, 3000, 2)), (.05, 1.9, 0, thump(170, 27, 1.9, .5)), (.05, .40, 0, glass(.55, 22, 1100, 5200)), (.05, 1.6, 0, band(rng.normal(size=int(1.2 * SR)), 60, 1000) * np.exp(-T(1.2) / .22)),
                                  (.08, .16, .3, band(loose, 90, 1700)), (.05, 1.1, 0, hum([49, 73.4, 98, 147], 1.8, lambda t: 1.5 - .5 * np.clip(t / .8, 0, 1)) * np.exp(-T(1.8) / .5) * edge(1.8, .004)), *rain), .40, 1.7, 2800))

# a crack drawing shut: a rush inwards, and a soft, deep knock. HIT .34
save("rift-close.ogg", space(mix(1.6, (0, .5, -.3, swell(.34, 120, 1800, 3.2)), (0, .4, .3, swell(.34, 70, 800, 2.5)), (0, .3, 0, hum([55, 82.4], .34, lambda t: 1.8 - .8 * t / .34) * (T(.34) / .34) ** 2), (.34, 1.2, 0, thump(105, 36, .9, .22)),
                                 (.34, .20, .2, glass(.15, 6, 1500, 5000)), (.34, .18, 0, ring([392, 587, 880], .45, 1.0))), .36, 1.2, 2600), .62)
