"""Print-guide diagrams: real renders of the splint composited into simple, clean scenes.
Numbered yellow markers point at the parts; the guide's text explains each number."""
import os, sys, math
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "generator")); sys.path.insert(0, os.path.join(ROOT, "tools"))
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from openmallet import original_fit, build_parts
from openmallet.geometry import SplintModel
from render_plate import render, TEAL, SLATE

OUT = os.path.join(ROOT, "web", "assets", "img", "guide")
S = 2                      # supersample
W, H = 1200 * S, 760 * S
INK = (23, 37, 44); CAL = (242, 194, 48); CALD = (154, 122, 18)
GLASS = (214, 232, 236); GLASS_EDGE = (138, 152, 158); TOWEL = (236, 232, 222); FOIL = (200, 207, 211)
FONT_B = "/usr/share/fonts/opentype/inter/Inter-Bold.otf"
font = lambda px: ImageFont.truetype(FONT_B, px * S)

p = original_fit()
parts = build_parts(p, step=0.13, which="preview")
splint = parts[0]; guard = parts[1]
sp = SplintModel(p)


def canvas():
    g = np.linspace(0, 1, H)[:, None, None]
    top, bot = np.array((247, 250, 249)), np.array((233, 239, 238))
    return Image.fromarray((top * (1 - g) + bot * g).repeat(W, axis=1).astype(np.uint8)).convert("RGBA")


def cutout(part, yaw, pitch, h_px, color=TEAL, **kw):
    img = render([(part["verts"], part["faces"])], None, yaw=yaw, pitch=pitch, plate=False, transparent=True,
                 colors=[color], size=(900, 900), margin=0.98, **kw)
    if isinstance(img, tuple):
        img, pos = img
    else:
        pos = {}
    bb = img.getbbox(); img = img.crop(bb)
    k = h_px / img.height
    img = img.resize((int(img.width * k), int(img.height * k)), Image.LANCZOS)
    pos = {n: ((x - bb[0]) * k, (y - bb[1]) * k) for n, (x, y) in pos.items()}
    return img, pos


def marker(d, x, y, n, tx=None, ty=None):
    r = 22 * S
    if tx is not None:
        d.line([(x, y), (tx, ty)], fill=CALD, width=3 * S)
        d.ellipse([tx - 6 * S, ty - 6 * S, tx + 6 * S, ty + 6 * S], fill=CALD)
    d.ellipse([x - r, y - r, x + r, y + r], fill=CAL, outline=INK, width=2 * S)
    f = font(22)
    w = d.textlength(str(n), font=f)
    d.text((x - w / 2, y - 14 * S), str(n), font=f, fill=INK)


def pill(d, x, y, text, size=30):
    f = font(size)
    w = d.textlength(text, font=f)
    d.rounded_rectangle([x, y, x + w + 44 * S, y + size * 1.9 * S], radius=size * S, fill=CAL)
    d.text((x + 22 * S, y + size * 0.36 * S), text, font=f, fill=INK)


def shadow(base, box, blur=18, alpha=90):
    sh = Image.new("L", base.size, 0)
    ImageDraw.Draw(sh).ellipse(box, fill=alpha)
    sh = sh.filter(ImageFilter.GaussianBlur(blur * S))
    base.paste((0, 0, 0, 255), mask=sh)


def save(img, name):
    img.convert("RGB").resize((W // S, H // S), Image.LANCZOS).save(os.path.join(OUT, name), optimize=True)


# ------------------------------------------------------------------ 1. vapor chamber
def chamber():
    img = canvas(); d = ImageDraw.Draw(img, "RGBA")
    cx = 470 * S; floor = 660 * S
    d.rectangle([0, floor, W, H], fill=(221, 229, 228))
    jx0, jx1, jy0 = cx - 230 * S, cx + 230 * S, 150 * S
    # glass jar
    d.rounded_rectangle([jx0, jy0, jx1, floor], radius=46 * S, fill=GLASS + (150,), outline=GLASS_EDGE, width=6 * S)
    # paper towel lining (inside the walls and the floor), with damp acetone spots
    tw = 26 * S
    for x0 in (jx0 + 10 * S, jx1 - 10 * S - tw):
        d.rounded_rectangle([x0, jy0 + 40 * S, x0 + tw, floor - 14 * S], radius=10 * S, fill=TOWEL)
        for k in range(9):
            yy = jy0 + 80 * S + k * 48 * S
            d.ellipse([x0 + 7 * S, yy, x0 + 19 * S, yy + 12 * S], fill=(150, 196, 190, 160))
    d.rounded_rectangle([jx0 + 10 * S, floor - 34 * S, jx1 - 10 * S, floor - 12 * S], radius=8 * S, fill=TOWEL)
    # foil-wrapped stand
    st_top, st_h = floor - 200 * S, 178 * S
    d.polygon([(cx - 70 * S, floor - 22 * S), (cx - 52 * S, st_top), (cx + 52 * S, st_top), (cx + 70 * S, floor - 22 * S)], fill=FOIL)
    for k in range(5):
        yy = st_top + 24 * S + k * 30 * S
        d.line([(cx - 56 * S + k * 3 * S, yy), (cx + 56 * S - k * 3 * S, yy + 6 * S)], fill=(232, 237, 239), width=3 * S)
    d.rounded_rectangle([cx - 82 * S, st_top - 12 * S, cx + 82 * S, st_top + 2 * S], radius=4 * S, fill=(178, 188, 193))
    # the splint, standing on its knuckle end, with clear air around it
    part, _ = cutout(splint, yaw=0.9, pitch=0.18, h_px=250 * S)
    img.alpha_composite(part, (int(cx - part.width / 2), int(st_top - 12 * S - part.height + 6 * S)))
    d = ImageDraw.Draw(img, "RGBA")
    # vapor
    for x, y in ((jx0 + 70 * S, 330 * S), (jx1 - 80 * S, 300 * S), (jx0 + 75 * S, 470 * S), (jx1 - 85 * S, 450 * S)):
        d.arc([x, y, x + 26 * S, y + 50 * S], 270, 90, fill=(140, 190, 184), width=3 * S)
        d.arc([x, y + 46 * S, x + 26 * S, y + 96 * S], 90, 270, fill=(140, 190, 184), width=3 * S)
    # lid
    d.rounded_rectangle([jx0 - 18 * S, jy0 - 40 * S, jx1 + 18 * S, jy0 + 8 * S], radius=12 * S, fill=(68, 85, 92))
    d.rounded_rectangle([jx0 - 10 * S, jy0 - 32 * S, jx1 + 10 * S, jy0 - 22 * S], radius=5 * S, fill=(92, 110, 118))
    # glass highlight
    d.rounded_rectangle([jx0 + 46 * S, jy0 + 70 * S, jx0 + 54 * S, jy0 + 260 * S], radius=4 * S, fill=(255, 255, 255, 70))
    # markers: 1 lid, 2 glass, 3 towel, 4 splint, 5 stand
    mx = 860 * S
    marker(d, mx, 130 * S, 1, jx1 + 10 * S, jy0 - 16 * S)
    marker(d, mx, 250 * S, 2, jx1 + 2 * S, 250 * S)
    marker(d, mx, 370 * S, 3, jx1 - 23 * S, 372 * S)
    marker(d, mx, 490 * S, 4, cx + 62 * S, st_top - 150 * S)
    marker(d, mx, 600 * S, 5, cx + 62 * S, floor - 90 * S)
    save(img, "chamber.png")


# ------------------------------------------------------------------ 2. tape over the slot
def tape():
    img = canvas(); d = ImageDraw.Draw(img, "RGBA")
    # splint seen from the nail side so the slot faces us
    z0, z1, xm = sp.z_bottom, sp.z_ceil, sp.boss_top
    marks = {"a": (xm + 0.3, 0, z0 - 0.5), "b": (xm + 0.3, 0, z1 + 1.5)}
    shifted = dict(splint); v = splint["verts"].copy()
    part_img, pos = cutout({"verts": v, "faces": splint["faces"]}, yaw=-math.pi / 2 - 0.25, pitch=0.12,
                           h_px=520 * S, marks={"a": (xm + 0.3, 0, -z0 * 0 + 0.0 + (z0 - sp.z_bottom)),
                                                "b": (xm + 0.3, 0, z1 - sp.z_bottom + 1.2)})
    ox, oy = 150 * S, 150 * S
    shadow(img, [ox + 30 * S, oy + part_img.height - 20 * S, ox + part_img.width - 30 * S, oy + part_img.height + 30 * S])
    img.alpha_composite(part_img, (ox, oy))
    d = ImageDraw.Draw(img, "RGBA")
    (ax, ay), (bx, by) = pos["a"], pos["b"]
    ax += ox; bx += ox; ay += oy; by += oy
    # tape strip along the slot (slightly rotated for a hand-placed look)
    hw = 30 * S
    ang = math.atan2(by - ay, bx - ax) + math.radians(1.5)
    nx, ny = -math.sin(ang) * hw, math.cos(ang) * hw
    ex, ey = math.cos(ang) * 14 * S, math.sin(ang) * 14 * S
    poly = [(ax - ex + nx, ay - ey + ny), (bx + ex + nx, by + ey + ny), (bx + ex - nx, by + ey - ny), (ax - ex - nx, ay - ey - ny)]
    d.polygon(poly, fill=(242, 194, 48, 215))
    d.line([poly[1], poly[2]], fill=(200, 158, 30, 255), width=3 * S)
    marker(d, 640 * S, 200 * S, 1, (ax + bx) / 2 + 26 * S, (ay + by) / 2)
    # the guard, seen the same way, with tape along its rail
    from openmallet.geometry import GuardModel
    gm = GuardModel(p, splint=sp)
    xr = sp.boss_top + 2.05
    g_img, gpos = cutout(guard, yaw=-math.pi / 2 - 0.25, pitch=0.12, h_px=560 * S, color=SLATE,
                         marks={"r0": (xr, 0, gm.rail_bot - sp.z_bottom - 1.0), "r1": (xr, 0, gm.rail_top - sp.z_bottom - 3.5)})
    gx, gy = 780 * S, 110 * S
    img.alpha_composite(g_img, (gx, gy))
    d = ImageDraw.Draw(img, "RGBA")
    (ax, ay), (bx, by) = gpos["r0"], gpos["r1"]
    ax += gx; bx += gx; ay += gy; by += gy
    ang = math.atan2(by - ay, bx - ax) - math.radians(1.5)
    nx, ny = -math.sin(ang) * hw * 0.95, math.cos(ang) * hw * 0.95
    poly = [(ax + nx, ay + ny), (bx + nx, by + ny), (bx - nx, by - ny), (ax - nx, ay - ny)]
    d.polygon(poly, fill=(242, 194, 48, 215))
    marker(d, 690 * S, 640 * S, 2, (ax + bx) / 2 - 24 * S, (ay + by) / 2)
    save(img, "tape.png")


# ------------------------------------------------------------------ 3. air it out
def airout():
    img = canvas(); d = ImageDraw.Draw(img, "RGBA")
    floor = 600 * S
    # window
    wx0, wy0, wx1, wy1 = 720 * S, 90 * S, 1120 * S, 560 * S
    d.rounded_rectangle([wx0, wy0, wx1, wy1], radius=14 * S, fill=(214, 236, 241), outline=(138, 152, 158), width=8 * S)
    d.line([((wx0 + wx1) / 2, wy0), ((wx0 + wx1) / 2, wy1)], fill=(138, 152, 158), width=8 * S)
    d.polygon([((wx0 + wx1) / 2, wy0 + 6 * S), (wx1 - 30 * S, wy0 + 60 * S), (wx1 - 30 * S, wy1 - 60 * S), ((wx0 + wx1) / 2, wy1 - 6 * S)],
              fill=(236, 246, 248), outline=(138, 152, 158))
    for k in range(3):
        y = 250 * S + k * 70 * S
        for x in (560 * S, 640 * S):
            d.arc([x, y, x + 40 * S, y + 28 * S], 180, 360, fill=(140, 190, 184), width=4 * S)
            d.arc([x + 40 * S, y, x + 80 * S, y + 28 * S], 0, 180, fill=(140, 190, 184), width=4 * S)
    # wire rack
    rx0, rx1 = 120 * S, 560 * S
    for x in range(rx0, rx1 + 1, 22 * S):
        d.line([(x, floor - 8 * S), (x + 14 * S, floor - 8 * S)], fill=(150, 160, 165), width=4 * S)
    d.line([(rx0, floor), (rx1, floor)], fill=(130, 140, 146), width=8 * S)
    for x in (rx0 + 20 * S, rx1 - 20 * S):
        d.line([(x, floor), (x - 10 * S, floor + 90 * S)], fill=(130, 140, 146), width=7 * S)
    part, _ = cutout(splint, yaw=0.9, pitch=0.18, h_px=300 * S)
    px = int((rx0 + rx1) / 2 - part.width / 2)
    shadow(img, [px + 20 * S, floor - 30 * S, px + part.width - 20 * S, floor + 10 * S], blur=10, alpha=70)
    img.alpha_composite(part, (px, floor - part.height - 6 * S))
    d = ImageDraw.Draw(img, "RGBA")
    pill(d, 120 * S, 90 * S, "24 hours")
    save(img, "airout.png")


# ------------------------------------------------------------------ 4. before / after smoothing
def gloss():
    img = canvas(); d = ImageDraw.Draw(img, "RGBA")
    before, _ = cutout(splint, yaw=2.4, pitch=0.25, h_px=520 * S, layer_lines=0.22, gloss=0.08)
    after, _ = cutout(splint, yaw=2.4, pitch=0.25, h_px=520 * S, gloss=1.1)
    for img_, x in ((before, 140 * S), (after, 760 * S)):
        shadow(img, [x + 20 * S, 610 * S, x + img_.width - 20 * S, 660 * S], blur=14, alpha=80)
        img.alpha_composite(img_, (x, 110 * S))
    d = ImageDraw.Draw(img, "RGBA")
    # clock between them
    cx, cy, r = 600 * S, 360 * S, 70 * S
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(255, 255, 255), outline=INK, width=6 * S)
    d.pieslice([cx - r + 6 * S, cy - r + 6 * S, cx + r - 6 * S, cy + r - 6 * S], -90, -30, fill=CAL)
    d.line([(cx, cy), (cx, cy - r + 22 * S)], fill=INK, width=7 * S)
    d.line([(cx, cy), (cx + 36 * S, cy + 20 * S)], fill=INK, width=7 * S)
    d.ellipse([cx - 9 * S, cy - 9 * S, cx + 9 * S, cy + 9 * S], fill=INK)
    marker(d, 160 * S, 120 * S, 1); marker(d, 1040 * S, 120 * S, 2)
    save(img, "gloss.png")


if __name__ == "__main__":
    chamber(); tape(); airout(); gloss()
    print("done")
