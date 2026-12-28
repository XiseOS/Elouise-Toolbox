"""Makes the sounds of Astral Chains, the Space Laser and Healing Bubble: python3 tools/make_chain_sounds.py  (needs numpy and ffmpeg)

Soft, deep and starry. Space itself cracks like thick ice where it opens and shuts, low and never shrill. The pieces in tools/chain-sources were made with ElevenLabs
sound effects; old-open is the first sound of the cracks, which is played here far slower. One chord runs through all of them: it opens low, settles when the chains lock, sinks when an escape
fails and rises when it succeeds.
Each clip has one instant that must meet the picture, given here as HIT and in scripts/nova/fx.mjs as `hits`.
"""
import re
import subprocess
from pathlib import Path
import numpy as np

SR = 48000
HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "assets/nova/sounds"
rng = np.random.default_rng(7)


def read(name):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(HERE / "chain-sources" / f"{name}.mp3"), "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, "<f4").astype(float)
    x -= x.mean(); n = int(.2 * SR); x[-n:] *= np.linspace(1, 0, n) ** 2      # no piece ends with a click
    return x / np.abs(x).max()


def band(x, lo, hi):
    n = len(x) + SR // 2                                                    # silence after it, or its start would sound again at its end
    f = np.fft.rfftfreq(n, 1 / SR)
    return np.fft.irfft(np.fft.rfft(x, n) / np.sqrt(1 + (lo / np.maximum(f, 1)) ** 6) / np.sqrt(1 + (f / hi) ** 6), n)[:len(x)]


def pitch(x, k):
    """Slower and lower for k under 1."""
    return np.interp(np.arange(0, len(x) - 1, k), np.arange(len(x)), x)


def warm(x, k=.55):
    """Deep notes with enough above them to be heard on small speakers."""
    return x + k * band(np.tanh(x * 5) + .5 * np.abs(np.tanh(x * 4)), 130, 700)


def knock(f0, f1, decay, s=.6):
    """A soft, round knock that marks the instant."""
    t = np.arange(int(s * SR)) / SR
    x = np.sin(2 * np.pi * np.cumsum(f1 + (f0 - f1) * np.exp(-t * 30)) / SR) * np.exp(-t / decay) * np.minimum(1, t / .006)
    return x + .25 * band(np.tanh(3 * x), 150, 600)


def shape(x, points):
    """points: (seconds, level)"""
    at, level = zip(*points)
    return x * np.interp(np.arange(len(x)) / SR, at, level)


def chord(k, length, rise, fall, start=.5):
    """The starry chord at a pitch, swelling for `rise` and dying away over `fall`."""
    x = pitch(shimmer, k); x = np.tile(x, 1 + int(length * SR / len(x)))[int(start * SR):][:int(length * SR)]
    t = np.arange(len(x)) / SR
    return x * np.minimum(1, t / rise) ** 1.5 * np.exp(-np.maximum(0, t - rise) / fall)


def mix(length, *parts):
    """parts: (seconds, gain, pan from -1 to 1, sound). Before zero the start of a sound is left out."""
    y = np.zeros((int(length * SR), 2))
    for at, g, pan, x in parts:
        k = int(round(at * SR))
        if k < 0:
            x, k = x[-k:].copy(), 0
            m = int(.03 * SR); x[:m] *= np.linspace(0, 1, m)
        n = min(len(x), len(y) - k)
        if n > 0:
            y[k:k + n, 0] += x[:n] * g * np.cos((pan + 1) * np.pi / 4) * 1.414
            y[k:k + n, 1] += x[:n] * g * np.sin((pan + 1) * np.pi / 4) * 1.414
    return y


def space(y, wet=.3, s=1.4, tone=2200):
    """A wide, dark echo."""
    n = int(s * SR); out = y.copy(); m = 1 << int(np.ceil(np.log2(len(y) + n)))
    for c in (0, 1):
        ir = band(rng.normal(size=n), 220, tone) * np.exp(-np.arange(n) / SR / (s / 4.5)) * np.minimum(1, np.arange(n) / (.02 * SR))
        ir /= np.sqrt((ir ** 2).sum())
        out[:, c] += wet * np.fft.irfft(np.fft.rfft(y[:, c], m) * np.fft.rfft(ir, m), m)[:len(y)]
    return out


def save(name, y, loud, top=4200):
    """loud: how loud it is heard to be, in LUFS."""
    y = np.stack([band(y[:, c], 38, top) for c in (0, 1)], 1)
    n = int(.25 * SR); y[-n:] *= np.linspace(1, 0, n)[:, None] ** 1.5
    y = y / np.abs(y).max() * .8
    raw = lambda z, *a: subprocess.run(["ffmpeg", "-hide_banner", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", *a], input=z.astype("<f4").tobytes(), capture_output=True, check=True)
    pad = np.concatenate([y, np.zeros((SR, 2))])
    for _ in range(3):
        pad[:len(y)] = y
        now = float(re.findall(r"I:\s+(-?[\d.]+) LUFS", raw(pad, "-af", "ebur128", "-f", "null", "-").stderr.decode())[-1])
        y = np.tanh(y * 10 ** ((loud - now) / 20) / .9) * .9
    raw(y, "-c:a", "libvorbis", "-q:a", "5", "-map_metadata", "-1", str(OUT / name))


shimmer = read("shimmer3")
opening, burst, closing = warm(read("open2")), warm(read("burst1")), warm(read("close1"), .3)
swirl, sweep, spiral = read("wrap1"), read("wrap2"), read("wrap3")
hold, bite, clasp = warm(read("lock1")), warm(read("lock2")), warm(read("lock3"))
strain, cord = warm(read("strain2"), 1.3), band(read("snap3"), 60, 1600)

def calm(x, hold=.25, ease=.035):
    """Takes the peaks down to the level of what is around them, so that nothing stabs."""
    n = int(ease * SR); w = np.hanning(n); w /= w.sum()
    level = np.sqrt(np.convolve(x ** 2, w, "same")) + 1e-6; top = hold * level.max()
    return np.tanh(x * np.minimum(1, (top / level) ** .6) / (2.2 * top)) * 2.2 * top


# space cracks: the first sound of the cracks, a third lower, its peaks smoothed, over a wide deep bloom. HIT .38
first, shut, split = read("old-open"), read("old-close"), read("crack-open")[int(.345 * SR):]
low = lambda x, k, hi: band(pitch(x, k), 60, hi)
at = lambda k, hit, now: now - hit / k                                       # when to start a sound played at k so that its crack lands on the instant
save("rift-open.ogg", space(mix(2.8, (at(.66, .38, .38), 2.1, -.12, calm(low(first, .66, 2700))), (at(.5, .38, .38), 1.1, .2, calm(low(first, .5, 2000))),
                                     (.38, .35, 0, calm(low(split, .6, 1800))), (-.27, .35, 0, opening), (.05, .30, -.3, chord(.5, 2.6, .45, .8)), (.38, .22, .35, chord(.75, 2.3, .12, .7))), .55, 2.2, 2600), -18.5, 3600)

# the bands go round, closer each time, and lock. HIT .875
lock = space(mix(2.6, (-.24, .45, -.7, spiral), (-.02, .50, .7, swirl), (.23, .40, -.3, pitch(sweep, 1.15)), (.868, 1.25, 0, knock(170, 62, .13)), (.855, .6, 0, clasp), (.835, .4, 0, hold), (.86, .42, 0, chord(.75, 1.7, .03, .5)), (.86, .22, 0, chord(.375, 1.7, .05, .7))))
save("chain-lock.ogg", lock, -17)
save("chain-links.ogg", lock, -18)

# the weight of a blow, under the burst and under the lock: air drawn in, then a deep round thud that rolls away. HIT .30
t_ = np.arange(int(1.5 * SR)) / SR
roll = band(np.random.default_rng(7).standard_normal(len(t_)), 38, 150) * np.minimum(1, t_ / .01) * np.exp(-t_ / .32)
save("chain-boom.ogg", space(mix(1.9, (-.17, .22, 0, pitch(sweep, .8)), (.294, 1.3, 0, warm(knock(150, 40, .30, 1.4), .7)), (.294, .55, 0, knock(320, 95, .05)), (.30, .75, .1, roll / np.abs(roll).max()), (.31, .16, -.2, chord(.375, 1.4, .02, .4))), .28, 1.4, 900), -15, 2600)

# it pulls: a low throb that climbs, never a scrape. HIT 0, and 1.42 s to the end of it
climb = np.interp(np.cumsum(np.interp(np.linspace(0, 1, int(1.55 * SR)), [0, 1], [.85, 1.25])), np.arange(len(strain)), strain, right=0)
save("chain-strain.ogg", space(mix(1.75, (0, 1.0, 0, shape(climb, [(0, .3), (.3, .8), (1.3, 1), (1.45, 0)])), (0, .16, 0, shape(chord(.56, 1.5, 1.3, .08), [(0, 1), (1.5, 1)])), (.35, .34, .5, sweep), (.1, .3, -.5, pitch(swirl, .9))), .18, .8), -21)

# held: everything draws tight again and the chord sinks. HIT .06
save("chain-yank.ogg", space(mix(1.9, (.053, 1.25, 0, knock(180, 58, .14)), (.045, .55, 0, bite), (-.50, .5, -.2, sweep), (.06, .42, 0, chord(.5625, 1.4, .02, .35)), (.06, .22, 0, chord(.375, 1.6, .04, .5)))), -17)

# one band lets go: a soft plucked note. HIT .03
save("chain-snap.ogg", space(mix(1.0, (.03, .8, 0, cord), (.03, .5, .15, chord(1.0, .8, .008, .12)), (.03, .22, -.2, chord(1.5, .6, .008, .08))), .25, .8), -22)

# free: a warm wave outward, and the chord rises. HIT .05
save("chain-burst.ogg", space(mix(3.0, (.043, .8, 0, knock(150, 50, .2)), (-.01, .9, 0, burst), (-.48, .6, -.4, sweep), (-.30, .4, .5, pitch(sweep, .75)), (.05, .30, 0, chord(.75, 2.5, .05, .6)), (.17, .28, -.3, chord(1.0, 2.4, .08, .6)), (.30, .22, .35, chord(1.125, 2.4, .10, .6)))), -17)

# space knits: the first closing sound, lower and smoothed: a rush inward, and it cracks shut. HIT .34
save("rift-close.ogg", space(mix(1.9, (at(.7, .34, .34), 1.5, 0, calm(low(shut, .7, 2600))), (at(.6, .38, .34), .8, .15, shape(calm(low(first, .6, 2200)), [(0, .3), (.63, 1), (1.0, .35), (1.5, 0)])),
                                      (-.665, .4, 0, closing), (.28, .20, -.2, chord(.5, 1.5, .08, .4))), .5, 1.8, 2600), -21, 3600)

# Nova lifts them: a gentle sigh. HIT .13
save("chain-release.ogg", space(mix(1.7, (-.46, .6, -.2, sweep), (-.2, .35, .4, pitch(swirl, .85)), (.05, .34, 0, chord(.75, 1.5, .08, .4)), (.16, .22, .2, chord(1.0, 1.4, .08, .4)))), -20)

# Space Laser. It swells the whole way: a pulse at .95, a harder one at 1.75 that cracks space, a long strain, one breath of silence, and it bursts. HIT 2.80; the ground splits with it, lurches 1.21 s later and is sealed by 8.4
FIRE = 2.8
swell, roar, thump = read("laser-swell"), warm(read("laser-burst"), .9), read("laser-pulse")[int(.12 * SR):]
rumble = calm(low(read("laser-hum"), .7, 1500))
grow = lambda x: shape(x, [(0, .05), (.6, .14), (.95, .20), (1.4, .28), (1.75, .36), (2.2, .52), (FIRE - .21, 1), (FIRE - .12, .06), (FIRE - .02, .02), (FIRE + .03, 0)])
flutter = lambda x: x * (1 + .45 * np.clip((np.arange(len(x)) / SR - 1.9) / .9, 0, 1) * np.sin(2 * np.pi * np.cumsum(np.interp(np.arange(len(x)) / SR, [1.9, FIRE], [9, 19])) / SR))      # it shakes, faster and faster
seals = [(at(k, .34, FIRE + when), g, pan, calm(low(shut, k, 2200))) for when, g, pan, k in ((2.7, .30, -.5, .62), (3.35, .34, .4, .7), (3.95, .30, -.2, .58), (4.5, .26, .55, .74), (5.0, .20, 0, .6))]
hush = lambda x: x * np.interp(np.arange(len(x)) / SR, [FIRE - .20, FIRE - .11, FIRE - .015, FIRE - .005], [1, .06, .06, 1]).reshape((-1,) + (1,) * (x.ndim - 1))      # the echo holds its breath as well
save("laser.ogg", hush(space(mix(8.5, (0, .60, 0, flutter(grow(warm(np.pad(pitch(swell, .78)[int(.2 * SR):], (0, SR)), 1.6)))), (0, .32, .1, flutter(grow(np.pad(rumble[int(.25 * SR):], (0, SR))))), (0, .34, -.3, grow(chord(.5, 3, 2.6, .3))), (1.65, .3, .4, grow(np.pad(pitch(sweep, .7), (0, SR)))),
                            (.83, .42, 0, warm(thump, .5)), (.95, .30, 0, knock(120, 46, .16)), (1.63, .80, 0, warm(pitch(thump, .85), .8)), (1.75, .6, 0, knock(105, 40, .2)), (at(.66, .38, 1.76), .95, .1, calm(low(first, .66, 2600))),
                            (FIRE - .01, 1.9, 0, roar), (FIRE - .005, 1.9, 0, knock(130, 34, .32, 1.2)), (at(.55, .38, FIRE + .03), 1.3, -.25, calm(low(first, .55, 2400))), (at(.72, .38, FIRE + .10), .9, .3, calm(low(first, .72, 2600))), (FIRE + .06, .4, 0, calm(low(split, .5, 1600))), (FIRE + .05, .35, .4, sweep), (FIRE + .15, .4, -.4, pitch(sweep, .7)),
                            (FIRE + 1.21, .85, 0, knock(110, 36, .26, 1.0)), (at(.6, .38, FIRE + 1.22), 1.0, .2, calm(low(first, .6, 2500))), (at(.45, .38, FIRE + 1.26), .7, -.3, calm(low(first, .45, 1900))),
                            (FIRE + 1.1, .16, 0, chord(.375, 4.0, .6, 1.3)), *seals), .32, 1.8, 2400)), -16.5, 3800)

# Healing Bubble. Worked up, and spat into a rift at .56; another opens at .76, it drips from there, lets go at 1.60 and lands with a wet slap. HIT 2.00, the second glob .12 behind
def plip(f, s=.16):
    """One drop falling into something soft."""
    t = np.arange(int(s * SR)) / SR
    return np.sin(2 * np.pi * np.cumsum(f * (1 + 1.1 * (t / .05).clip(0, 1) ** 2)) / SR) * np.minimum(1, t / .004) * np.exp(-t / .035)


LAND = 2.0
spit, splat, glow = calm(read("glob-spit")), calm(low(read("glob-splat")[int(.21 * SR):], 1, 5200)), read("glob-glow")[int(.42 * SR):]
rise = shape(chord(1.0, .5, .30, .12), [(0, 1), (.4, 1), (.5, 0)])
save("glob.ogg", space(mix(4.0, (-.19, .60, 0, shape(spit, [(0, 1), (.86, 1), (.98, 0)])), (.52, .14, -.1, shape(pitch(sweep, 1.1), [(0, 1), (.25, .6), (.4, 0)])), (.60, .20, -.1, knock(210, 90, .07)),
                           (.66, .20, .1, rise), (.80, .22, .1, knock(90, 170, .09)), (.92, .26, .1, shape(pitch(spit, .72), [(0, 0), (.2, .8), (.6, .5), (.8, 0)])),
                           (1.40, .13, -.1, plip(420)), (1.60, .12, .2, plip(500)), (1.75, .12, 0, plip(370)), (1.62, .12, .1, shape(pitch(sweep, .8), [(0, 1), (.3, .6), (.42, 0)])),
                           (LAND - .01, 1.0, .05, splat), (LAND + .11, .50, -.25, pitch(splat, .86)), (LAND - .005, .30, 0, knock(120, 58, .10)),
                           (LAND + .10, .55, 0, glow), (LAND + .45, .30, .3, pitch(glow, 1.5)), (LAND + .15, .16, 0, chord(.75, 1.7, .35, .7)),
                           (LAND + .52, .08, -.2, plip(460)), (LAND + .78, .07, .2, plip(400)), (LAND + 1.0, .05, 0, plip(520))), .20, 1.2, 4200), -19, 6500)

# somebody is asked to come along: a soft bloom, two warm notes, and small paws landing. HIT .30, the paws at .90
save("invite.ogg", space(mix(2.6, (-.16, .30, -.2, pitch(sweep, 1.0)), (.27, .42, 0, chord(.75, 1.9, .05, .6)), (.62, .30, .25, chord(1.0, 1.6, .05, .5)), (.90, .22, -.25, plip(430)), (.985, .16, -.2, plip(520)), (1.62, .14, .3, plip(480)), (.90, .20, -.2, knock(150, 70, .05))), .34, 1.6, 2600), -21, 4200)
