"""물때·바다 날씨 아이콘 — 하늘→바다 그라데이션, 해, 흰 물결 두 줄. 사용: python make_icon.py"""
import os
from PIL import Image, ImageDraw
HERE = os.path.dirname(os.path.abspath(__file__))
def lerp(a, b, t): return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))
def draw(S, maskable):
    top, bot = (56, 189, 248), (3, 105, 161)
    g = Image.new('RGB', (1, 64))
    for y in range(64): g.putpixel((0, y), lerp(top, bot, y / 63))
    im = g.resize((S, S), Image.BICUBIC).convert('RGBA')
    d = ImageDraw.Draw(im)
    k = 0.72 if maskable else 1.0
    u = S * k / 100; o = (S - S * k) / 2
    X = lambda v: o + v * u
    d.ellipse([X(56), X(14), X(84), X(42)], fill=(253, 186, 116))
    import math
    for base, w in ((60, 7), (76, 7)):
        pts = [(X(8 + i), X(base + 5 * math.sin(i / 84 * 2 * math.pi * 2))) for i in range(0, 85)]
        d.line(pts, fill=(255, 255, 255), width=max(2, int(w * u)), joint='curve')
    return im
for name, S, m in [('icon-192.png', 192, False), ('icon-512.png', 512, False), ('icon-maskable-512.png', 512, True)]:
    draw(S, m).save(os.path.join(HERE, name))
print('ok')
