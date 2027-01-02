"""Changed copies of a few real photos: another plate, a scratch, mud, glare, too dark, blurred, a warning light, other km.

The real photos never come into this repository: they arrive closed (stories/seal.py), with a recipe that says what is
changed where. Made during the run, and gone with it.

Recipe (recipe.json next to the photos): {"plates": {"round1/01": [[x,y] x4], ...}, "make": [{"to": "car-b/round2-scratch",
"set": "round2", "plate": "B-ST 102", "only": {"07": [["scratch", {...}]]}}, {"to": "car-b/close-straight", "from":
"car-b/round2-scratch/07", "do": [["crop", {...}]]}, ...]}. Points are parts of the width and height (0 to 1), a plate's
four corners start top left and go clockwise.

Run: python3 stories/photos.py <photos with recipe.json> <folder>
"""
import json, sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps


def font(size, bold=True, mono=False):
    for n in (['DejaVuSansMono-Bold.ttf'] if mono else []) + (['LiberationSansNarrow-Bold.ttf', 'LiberationSans-Bold.ttf', 'DejaVuSansCondensed-Bold.ttf', 'DejaVuSans-Bold.ttf'] if bold else ['LiberationSans-Regular.ttf', 'DejaVuSans.ttf']):
        try:
            return ImageFont.truetype(n, size)
        except OSError:
            continue
    return ImageFont.load_default(size)


def px(im, p):
    return [(x * im.width, y * im.height) for x, y in p]


def warp(layer, quad, size):
    """Puts a flat picture (RGBA) onto four corners of a picture of `size`."""
    w, h = layer.size
    A = []
    for (u, v), (x, y) in zip([(0, 0), (w, 0), (w, h), (0, h)], quad):
        A += [[x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]]
    c = np.linalg.solve(np.array(A, float), np.array([0, 0, w, 0, w, h, 0, h], float))
    return layer.transform(size, Image.PERSPECTIVE, tuple(c), Image.BICUBIC)


def grain(im, k=2.0, seed=1):
    a = np.asarray(im).astype(float)
    a += np.random.default_rng(seed).normal(0, k, a.shape[:2])[..., None]
    return Image.fromarray(np.clip(a, 0, 255).astype('uint8'))


def region(im, quad):
    m = Image.new('L', im.size, 0)
    ImageDraw.Draw(m).polygon([tuple(p) for p in quad], fill=255)
    return m


def plate(im, quad, text, muddy=False):
    """A German plate with `text` over the one in the picture, as light and as sharp as the old one."""
    q = px(im, quad)
    W, H = 1040, 220
    p = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(p)
    d.rounded_rectangle([0, 0, W - 1, H - 1], 18, fill=(20, 20, 20, 255))
    d.rounded_rectangle([6, 6, W - 7, H - 7], 14, fill=(244, 244, 240, 255))
    d.rounded_rectangle([6, 6, 92, H - 7], 14, fill=(24, 62, 148, 255))
    d.text((49, 168), 'D', font=font(58), fill='white', anchor='mm')
    for a in range(12):
        x, y = 49 + 26 * np.sin(a * np.pi / 6), 66 - 26 * np.cos(a * np.pi / 6)
        d.ellipse([x - 4, y - 4, x + 4, y + 4], fill=(240, 205, 60, 255))
    town, rest = text.split('-', 1)
    f = font(186)
    wide = d.textlength(town, font=f) + 92 + d.textlength(rest, font=f)
    x = 92 + (W - 92 - wide) / 2
    d.text((x, H / 2 + 4), town, font=f, fill=(18, 18, 18, 255), anchor='lm')
    x += d.textlength(town, font=f)
    d.ellipse([x + 20, 34, x + 72, 86], fill=(190, 190, 186, 255))
    d.ellipse([x + 20, 120, x + 72, 172], fill=(150, 170, 160, 255))
    d.text((x + 92, H / 2 + 4), rest, font=f, fill=(18, 18, 18, 255), anchor='lm')
    # Light: as the bright parts of the old plate.
    m = np.asarray(region(im, q)) > 0
    old = np.asarray(im.convert('RGB')).astype(float)[m]
    bright = np.percentile(old, 82, axis=0) if len(old) else np.array([235, 235, 232])
    dark = np.percentile(old, 4, axis=0) if len(old) else np.array([20, 20, 20])
    a = np.asarray(p).astype(float)
    a[..., :3] = dark * .8 + a[..., :3] / 244 * (bright - dark * .8)
    lay = warp(Image.fromarray(np.clip(a, 0, 255).astype('uint8'), 'RGBA'), q, im.size)
    size = max(abs(q[1][0] - q[0][0]), 1)
    lay = lay.filter(ImageFilter.GaussianBlur(max(.5, size / 620)))
    out = im.convert('RGBA')
    out.alpha_composite(lay)
    out = out.convert('RGB')
    b = box(q, im)
    out.paste(grain(out.crop(b), 2.2), b[:2], lay.split()[3].crop(b))
    return mud(out, quad, .96, seed=5, clumps=26) if muddy else out


def box(q, im):
    xs, ys = [p[0] for p in q], [p[1] for p in q]
    return (max(0, int(min(xs))), max(0, int(min(ys))), min(im.width, int(max(xs)) + 1), min(im.height, int(max(ys)) + 1))


def scratch(im, points, width=.0016, strength=.8, light=True, seed=3):
    """A scratch along `points`: a bright (down to the primer) or dark line that wavers and breaks, with a fine edge."""
    g = np.random.default_rng(seed)
    p = np.array(px(im, points))
    t = np.linspace(0, len(p) - 1, 260)
    line = np.stack([np.interp(t, range(len(p)), p[:, k]) for k in (0, 1)], 1)
    line += np.cumsum(g.normal(0, .35, line.shape), 0) * (im.width / 4000)
    S, w = 3, max(1.1, width * im.width)
    b = box([tuple(x) for x in line], im)
    pad = int(w * 8 + 8)
    b = (max(0, b[0] - pad), max(0, b[1] - pad), min(im.width, b[2] + pad), min(im.height, b[3] + pad))
    m = Image.new('L', ((b[2] - b[0]) * S, (b[3] - b[1]) * S), 0)
    d = ImageDraw.Draw(m)
    for shift, k in ((0, 1), (w * 1.9, .45), (-w * 1.5, .28)):
        for i in range(len(line) - 1):
            if g.random() < (.05 if k == 1 else .38):
                continue
            a, c = (line[i] + shift * .7 - b[:2]) * S, (line[i + 1] + shift * .7 - b[:2]) * S
            d.line([tuple(a), tuple(c)], fill=int(255 * k * g.uniform(.72, 1)), width=max(1, int(w * S * (1 if k == 1 else .5) * g.uniform(.6, 1.15))))
    m = m.resize((b[2] - b[0], b[3] - b[1]), Image.LANCZOS).filter(ImageFilter.GaussianBlur(.6))
    part = im.crop(b).convert('RGB')
    a, k = np.asarray(part).astype(float), np.asarray(m).astype(float)[..., None] / 255 * strength
    near = a.reshape(-1, 3).mean(0)
    col = np.clip(near * .35 + 165, 0, 236) if light else near * .22
    edge = np.asarray(m.filter(ImageFilter.GaussianBlur(w * 1.1))).astype(float)[..., None] / 255 * .35
    a = a * (1 - edge * .5)
    a = a * (1 - k) + col * k
    out = im.convert('RGB')
    out.paste(grain(Image.fromarray(np.clip(a, 0, 255).astype('uint8')), 1.6), b[:2])
    return out


def noise(w, h, scale, g):
    """Soft random blotches about `scale` pixels wide, 0 to 1."""
    k = max(1, scale / 6)
    small = g.random((int(h / k) + 2, int(w / k) + 2))
    im = Image.fromarray((small * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(3)).resize((w, h), Image.BICUBIC)
    a = np.asarray(im).astype(float)
    return np.clip((a - a.mean()) / (a.std() * 5) + .5, 0, 1)


def mud(im, area, strength=.8, seed=2, clumps=9):
    """Dried mud and road dirt inside `area` (a polygon), thicker below."""
    g = np.random.default_rng(seed)
    q = px(im, area)
    b = box(q, im)
    w, h = b[2] - b[0], b[3] - b[1]
    soft = Image.new('L', (w + w // 4, h + w // 4), 0)
    soft.paste(region(im, q).crop(b), (w // 8, w // 8))
    soft = np.asarray(soft.filter(ImageFilter.GaussianBlur(max(1, w / 30))).crop((w // 8, w // 8, w // 8 + w, w // 8 + h))).astype(float) / 255
    inside = np.clip(soft * 1.6 - .6, 0, 1)
    n = .5 * noise(w, h, w / clumps, g) + .3 * noise(w, h, w / (clumps * 4), g) + .2 * noise(w, h, max(2, w / (clumps * 14)), g)
    down = np.linspace(.0, .22, h)[:, None]
    film = .32 * np.clip(down * 4, .15, 1) * (.6 + .8 * noise(w, h, w / 7, g))
    k = np.maximum(np.clip((n + down - .6) * 6, 0, 1), film) * inside * strength
    spots = np.zeros((h, w))
    sp = Image.fromarray(spots.astype('uint8'))
    d = ImageDraw.Draw(sp)
    for _ in range(int(clumps * 30)):
        x, y, r = g.uniform(0, w), h - abs(g.normal(0, h * .45)), g.exponential(w / 420) + .8
        d.ellipse([x - r, y - r * 1.25, x + r, y + r * 1.25], fill=int(g.uniform(120, 240)))
    k = np.maximum(k, np.asarray(sp).astype(float) / 255 * inside * strength)[..., None]
    a = np.asarray(im.crop(b).convert('RGB')).astype(float)
    lit = np.clip(a.mean(-1, keepdims=True) / 150, .45, 1.15)
    tone = np.array([112, 92, 68]) * (.82 + .36 * noise(w, h, max(2, w / 90), g)[..., None]) * lit
    out = im.convert('RGB')
    out.paste(grain(Image.fromarray(np.clip(a * (1 - k) + tone * k, 0, 255).astype('uint8')), 2), b[:2])
    return out


def dent(im, at, size=.02, strength=.5):
    """A small dent: a soft shadow with a bright lower edge."""
    cx, cy, r = at[0] * im.width, at[1] * im.height, size * im.width
    yy, xx = np.mgrid[0:im.height, 0:im.width]
    dd = ((xx - cx) / r) ** 2 + ((yy - cy) / (r * .7)) ** 2
    shape = np.exp(-dd * 1.6) * (yy - cy) / (r * .7)
    a = np.asarray(im.convert('RGB')).astype(float) * (1 + np.clip(shape, -1, 1) * strength)[..., None]
    return Image.fromarray(np.clip(a, 0, 255).astype('uint8'))


def glare(im, at=(.5, .4), size=.35, strength=1.0):
    yy, xx = np.mgrid[0:im.height, 0:im.width]
    r = np.hypot(xx - at[0] * im.width, yy - at[1] * im.height) / (size * im.width)
    k = np.clip(np.exp(-r ** 2 * 1.5) * 1.5 + .25 * np.exp(-r * .8), 0, 1)[..., None] * strength
    a = np.asarray(im.convert('RGB')).astype(float)
    return Image.fromarray(np.clip(a * (1 - k) + np.array([255, 250, 236]) * k, 0, 255).astype('uint8'))


def dark(im, k=.1):
    a = np.asarray(im.convert('RGB')).astype(float) * k
    return grain(Image.fromarray(np.clip(a, 0, 255).astype('uint8')), 4)


def blurred(im, k=.012):
    n = max(3, int(k * im.width))
    a = np.asarray(im.convert('RGB').filter(ImageFilter.GaussianBlur(n / 4))).astype(float)
    return Image.fromarray(np.mean([np.roll(a, (i // 3, i), (0, 1)) for i in range(0, n * 2, max(1, n // 6))], 0).astype('uint8'))


def crop(im, area, tilt=0):
    """A close-up of part of the picture; `tilt`: seen from a low angle."""
    b = (int(area[0] * im.width), int(area[1] * im.height), int(area[2] * im.width), int(area[3] * im.height))
    c = im.crop(b)
    k = max(1, 1600 / c.width)
    c = c.resize((int(c.width * k), int(c.height * k)), Image.LANCZOS)
    if tilt:
        w, h = c.size
        co = []
        for (x, y), (u, v) in zip([(0, 0), (w, 0), (w, h), (0, h)], [(w * tilt, 0), (w * (1 - tilt), h * tilt * .4), (w, h), (0, h * (1 - tilt * .3))]):
            co += [[x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]]
        s = np.linalg.solve(np.array(co, float), np.array([w * tilt, 0, w * (1 - tilt), h * tilt * .4, w, h, 0, h * (1 - tilt * .3)], float))
        c = c.transform((w, int(h * .8)), Image.PERSPECTIVE, tuple(s), Image.BICUBIC)
    return c


def digits(im, quad, text, like=None, colour=None, back=None, mono=False, size=.82, align='r'):
    """Writes `text` (a number on the dashboard) where another one stands. `back` and `colour`: as read from the picture
    when left out (its darkest and brightest parts there)."""
    q = px(im, quad)
    old = np.asarray(im.convert('RGB')).astype(float)[np.asarray(region(im, q)) > 0]
    lum = old.sum(1)
    back = np.array(back or old[lum <= np.percentile(lum, 45)].mean(0))
    colour = np.array(colour or old[lum >= np.percentile(lum, 97)].mean(0))
    w, h = float(np.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1])), float(np.hypot(q[3][0] - q[0][0], q[3][1] - q[0][1]))
    S = 4
    lay = Image.new('RGBA', (int(w * S), int(h * S)), (*back.astype(int), 255))
    d = ImageDraw.Draw(lay)
    f = font(int(h * S * size), bold=False, mono=mono)
    while d.textlength(text, font=f) > w * S * .98:
        f = f.font_variant(size=f.size - 2)
    x = {'r': w * S * .99, 'l': w * S * .01, 'm': w * S / 2}[align]
    d.text((x, h * S / 2), text, font=f, fill=(*colour.astype(int), 255), anchor={'r': 'rm', 'l': 'lm', 'm': 'mm'}[align])
    a = np.asarray(lay).copy()
    edge = np.ones(a.shape[:2])
    n = max(2, int(h * S * .06))
    for i in range(n):
        edge[i], edge[-1 - i] = np.minimum(edge[i], i / n), np.minimum(edge[-1 - i], i / n)
        edge[:, i], edge[:, -1 - i] = np.minimum(edge[:, i], i / n), np.minimum(edge[:, -1 - i], i / n)
    a[..., 3] = (edge * 255).astype('uint8')
    lay = warp(Image.fromarray(a, 'RGBA'), q, im.size).filter(ImageFilter.GaussianBlur(max(.5, h / 55)))
    out = im.convert('RGBA')
    out.alpha_composite(lay)
    out = out.convert('RGB')
    b = box(q, im)
    out.paste(grain(out.crop(b), 1.8), b[:2])
    return out


def light(im, at, what='oil', size=.03, turn=0):
    """A warning light on the dashboard, with its glow: oil (red can), engine (yellow), tyre (yellow)."""
    s = 480
    lay = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(lay)
    col = (255, 46, 32, 255) if what == 'oil' else (255, 176, 20, 255)
    w = 20
    if what == 'oil':
        d.polygon([(120, 230), (300, 230), (330, 262), (420, 206), (436, 222), (330, 330), (120, 330)], fill=col)
        d.rectangle([178, 176, 250, 196], fill=col); d.rectangle([204, 190, 224, 234], fill=col)
        d.line([(122, 246), (56, 214), (44, 246), (76, 268)], fill=col, width=w, joint='curve')
        d.ellipse([424, 262, 448, 298], fill=col); d.polygon([(436, 240), (425, 272), (447, 272)], fill=col)
    elif what == 'engine':
        d.polygon([(130, 200), (190, 200), (210, 176), (330, 176), (330, 210), (366, 210), (366, 244), (398, 244), (398, 216), (430, 216), (430, 322), (398, 322), (398, 296), (366, 296), (340, 342), (200, 342), (170, 312), (130, 312)], outline=col, width=w)
        d.line([(60, 200), (60, 312)], fill=col, width=w); d.line([(60, 256), (130, 256)], fill=col, width=w); d.rectangle([224, 136, 316, 156], fill=col); d.line([(270, 150), (270, 180)], fill=col, width=w)
    else:
        d.arc([90, 90, 390, 390], 130, 410, fill=col, width=w + 6); d.line([(140, 372), (340, 372)], fill=col, width=w); d.line([(240, 170), (240, 280)], fill=col, width=w + 8); d.ellipse([226, 306, 254, 334], fill=col)
    lay = lay.rotate(turn, Image.BICUBIC)
    n = max(8, int(size * im.width))
    lay = lay.resize((n, n), Image.LANCZOS)
    x, y = int(at[0] * im.width - n / 2), int(at[1] * im.height - n / 2)
    full = Image.new('RGBA', im.size, (0, 0, 0, 0))
    full.paste(lay, (x, y))
    glow = full.filter(ImageFilter.GaussianBlur(n * .16))
    a = np.asarray(im.convert('RGB')).astype(float)
    for layer, k in ((glow, .55), (full.filter(ImageFilter.GaussianBlur(max(.5, n / 90))), 1)):
        la = np.asarray(layer).astype(float)
        m = la[..., 3:] / 255 * k
        a = a * (1 - m) + (a * .15 + la[..., :3] * .92) * m
    return Image.fromarray(np.clip(a, 0, 255).astype('uint8'))


def copy_part(im, area, to, angle=0):
    """Copies a part of the picture over another (a dashboard's empty piece over a fuel bar)."""
    b = [int(v * (im.width if i % 2 == 0 else im.height)) for i, v in enumerate(area)]
    t = [int(v * (im.width if i % 2 == 0 else im.height)) for i, v in enumerate(to)]
    part = im.crop(b).resize((t[2] - t[0], t[3] - t[1]), Image.LANCZOS)
    m = Image.new('L', part.size, 0)
    e = max(1, min(part.size) // 10)
    ImageDraw.Draw(m).rectangle([e, e, part.width - e, part.height - e], fill=255)
    out = im.convert('RGB')
    out.paste(part, t[:2], m.filter(ImageFilter.GaussianBlur(e / 2)))
    return out


def turned(im, degrees=1.2, k=1.03, light=1.0):
    """The same view, held a little differently (so two rounds aren't the same picture)."""
    w, h = im.size
    im = im.rotate(degrees, Image.BICUBIC).resize((int(w * k), int(h * k)), Image.LANCZOS)
    x, y = (im.width - w) // 2, (im.height - h) // 2
    a = np.asarray(im.crop((x, y, x + w, y + h)).convert('RGB')).astype(float) * light
    return Image.fromarray(np.clip(a, 0, 255).astype('uint8'))


DO = {f.__name__: f for f in (plate, scratch, mud, dent, glare, dark, blurred, crop, digits, light, copy_part, turned)}


def read(path):
    return ImageOps.exif_transpose(Image.open(path)).convert('RGB')


def main(src, out):
    src, out = Path(src), Path(out)
    todo = json.loads((src / 'recipe.json').read_text())
    plates, told, n = todo.get('plates', {}), [], 0

    def find(name):
        for root in (out, src):
            p = [x for x in root.glob(f'{name}*') if x.suffix.lower() in ('.jpg', '.jpeg', '.png') and (x.stem == Path(name).name or x.stem.startswith(Path(name).name + '-'))]
            if p:
                return p[0]
        raise SystemExit(f'No photo called {name}.')

    def save(im, to):
        to.parent.mkdir(parents=True, exist_ok=True)
        im.save(to, quality=92)  # without the original's place, time and phone

    def apply(im, steps):
        for name, how in steps:
            im = DO[name](im, **how)
        return im

    for m in todo['make']:
        if 'set' in m:
            for p in sorted((src / m['set']).glob('*.jp*g')):
                k = p.stem[:2]
                im = read(p)
                steps = list(m.get('only', {}).get(k, []))
                im = apply(im, steps)
                for q in plates.get(f'{m["set"]}/{k}', []):
                    im = plate(im, q, m['plate'], muddy=m.get('muddy', False))
                im = apply(im, m.get('all', []))
                save(im, out / m['to'] / f'{p.stem}.jpg')
                n += 1
        else:
            im = read(find(m['from']))
            if m.get('plate'):
                for q in plates.get(m['from'], []):
                    im = plate(im, q, m['plate'])
            save(apply(im, m.get('do', [])), out / f'{m["to"]}.jpg')
            n += 1
        if m.get('say'):
            told.append(f'- `{m["to"]}`: {m["say"]}')
    (out / 'changes.md').write_text('\n'.join(told) + '\n')
    print(f'{n} photos made.')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
