"""Generate the seamless 4096 x 4096 PBR textures with no input images.

From the project directory run: python3 tools/generate_maps.py
Dependencies: numpy >= 1.22, Pillow >= 9.1
"""

from pathlib import Path
from math import cos, sin, tau

import numpy as np
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parents[1] / 'public' / 'maps'
OUT.mkdir(exist_ok=True, parents=True)
RNG = np.random.default_rng(8675309)
N = 4096


def resize(a, n):
    """Cubic reconstruction with a wrapped filter footprint at the tile seam."""
    h, w = a.shape
    margin = max(3, 3 * (h // n))
    padded = Image.fromarray(np.pad(a, margin, mode='wrap'))
    box = (margin, margin, margin + w, margin + h)
    return np.asarray(padded.resize((n, n), Image.Resampling.BICUBIC, box))


def noise(w, h=None):
    values = RNG.standard_normal((h or w, w), dtype=np.float32)
    return resize(values, N) * 1.19


def saturate(t):
    return np.clip(t, 0.0, 1.0)


def ramp(a, b, x):
    t = saturate((x - a) / (b - a))
    return t * t * (3 - 2 * t)


class Warp:
    """Precompute a periodic, bilinear sampling grid for domain distortion."""

    def __init__(self, x, y):
        self.u, self.v = np.meshgrid(*([np.arange(N, dtype=np.float32)] * 2))
        self.u += x
        self.v += y
        x, y = np.floor(self.u), np.floor(self.v)
        self.u -= x
        self.v -= y
        self.indices = (y.astype('i') % N) * (N + 1) + (x.astype('i') % N)

    def __call__(self, a):
        samples = np.pad(a, ((0, 1), (0, 1)), mode='wrap').ravel()
        i = self.indices
        lo = samples[i] * (1 - self.u) + samples[i + 1] * self.u
        hi = samples[i + N + 1] * (1 - self.u) + samples[i + N + 2] * self.u
        return lo + self.v * (hi - lo)


def warp_field():
    return (noise(6) * 84 + noise(26) * 23 + noise(67) * 9
            + noise(158) * 3 + noise(410) * 1.4)


def grains(count, fiber):
    """Draw inclusions with a curved, tapered spine. Wrap across all edges."""
    canvas = Image.new('L', (N, N))
    draw = ImageDraw.Draw(canvas)
    for _ in range(count):
        x, y = RNG.uniform(0, N, 2)
        angle = RNG.uniform(0, tau)
        half = RNG.uniform(4, 41) if fiber else 3 + RNG.random() ** 5 * 24
        width = RNG.uniform(.65, .96) if not fiber else RNG.uniform(.07, .25)
        bend = RNG.uniform(-.4, .4)
        strength = int(RNG.uniform(98, 255))
        offsets = [(0, 0)]
        if x < 55 or x > N - 55:
            offsets.append((N if x < 55 else -N, 0))
        if y < 55 or y > N - 55:
            offsets += [(ox, N if y < 55 else -N) for ox, _ in offsets]
        pts = []
        for i in range(20):
            t = i * tau / 20
            a = half * cos(t)
            b = half * (width * sin(t) + bend * cos(t) ** 2)
            pts.append((round(x + a * cos(angle) - b * sin(angle)),
                        round(y + a * sin(angle) + b * cos(angle))))
        for ox, oy in offsets:
            draw.polygon([(px + ox, py + oy) for px, py in pts], strength)
    return np.asarray(canvas).astype('f') / 255


def write(name, texture, quality):
    pixels = np.rint(255 * saturate(texture)).astype(np.uint8)
    target = OUT / f'{name}.jpg'
    Image.fromarray(pixels).save(target, quality=quality, subsampling=0, optimize=True)
    print(f'{target.name}: {target.stat().st_size / 1e6:.2f} MB')


def bake():
    # Broad lumpy folds give way to lengthwise creases and torn ridges.
    distort = Warp(warp_field(), warp_field())
    body = distort(.65 * noise(7) + .48 * noise(21) + .24 * noise(55))
    crumple = distort(.56 * noise(37, 65) + .30 * noise(90) + .18 * noise(226))
    striae = distort(noise(26, 139) * .69 + noise(104, 305) * .26)
    fold = distort(.86 * noise(13, 24) + .20 * noise(48) + .06 * noise(127))
    fold += .025 * noise(252) + .01 * noise(683)
    cracks = np.exp(-np.abs(fold) * 15) * ramp(-.43, 1.24, noise(14) + .35 * body)
    del distort, fold

    # Embedded organic crumbs, fine fibres and collapsed pores.
    micro = Warp(noise(112) * 3.4 + noise(620) * .93,
                 noise(112) * 3.4 + noise(620) * .93)
    pores = micro(grains(6800, False)) * ramp(-1.8, .57, crumple * .85 + body * .32 + striae * .25)
    rim = resize(resize(pores, N // 5), N)
    pits = resize(resize(pores, N // 3), N)
    sprinkles = micro(grains(385, True))
    fiber = resize(resize(sprinkles, N // 2), N)
    del micro, pores, sprinkles

    sand = noise(702) * .62 + noise(1614) * .36 + noise(3163) * .17
    flecks = ramp(.85, 2.25, sand + .26 * crumple)
    grain = noise(236) * .65 + noise(419) * .32 + .18 * sand
    moisture = ramp(-1.7, 1.52, noise(12) + .43 * crumple + .44 * grain)
    relief = (body * .091 + crumple * .073 + striae * .034
              - cracks * .27 - pits * .36 + rim * .17 + fiber * .088
              + grain * .032 + sand * .011 + flecks * .021)
    height = .5 + relief - relief.mean()
    write('height', height, 91)

    # Positive differences between local and smoothed height approximate
    # cavity occlusion at three physical scales.
    cavity = np.zeros_like(height)
    for divisor, weight in ((6, 1.5), (26, 1.1), (128, .86)):
        smoothed = resize(resize(height, N // divisor), N)
        cavity += weight * np.maximum(0, smoothed - height)
    ao = np.exp(-cavity * 1.38)
    roughness = (.59 - .265 * moisture + .088 * cracks + .076 * pits
                 + .047 * grain + .029 * sand + .035 * striae)
    metalness = .003 + .012 * flecks + .014 * fiber
    write('orm', np.stack((ao, np.clip(roughness, .22, .84), metalness), -1), 77)

    pigment = .59 * noise(9) + .38 * noise(19) + .23 * noise(96) + .16 * grain
    tone = (8 * body + 8 * pigment + 5 * crumple + 3 * striae + 3 * grain
            + 5 * sand + 9 * flecks - 10 * moisture
            - 28 * cracks - 28 * pits + 52 * fiber)
    red = 113 + tone + 3 * pigment
    green = 61 + .74 * tone + 2 * pigment + 9 * fiber
    blue = 24 + .44 * tone - 2 * pigment + 5 * fiber
    write('albedo', np.stack((red, green, blue), -1) / 255, 81)


if __name__ == '__main__':
    bake()
