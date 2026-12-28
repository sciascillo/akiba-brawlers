#!/usr/bin/env python3
"""Mockup composito locale HUD 1280x720 senza browser.

Uso: python3 tools/mockup_hud.py [output.png]
Compone stage Akihabara, cornici/riempimenti, ritratti a rombo, timer,
medaglie/stelle, stun/guard, super e annuncio FIGHT! con le stesse
coordinate di FightScene.buildHud/drawHud.
"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
W, H = 1280, 720
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("/tmp/hud-v1015-mockup.png")

def font(size):
    for p in ["/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
              "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"]:
        if Path(p).exists():
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()

bg = Image.open(ROOT / "assets/stages/akihabara.jpg").convert("RGB")
s = max(W / bg.width, H / bg.height)
bg = bg.resize((round(bg.width * s), round(bg.height * s)), Image.LANCZOS)
canvas = Image.new("RGB", (W, H))
canvas.paste(bg, ((W - bg.width) // 2, (H - bg.height) // 2))
# Velo HUD alto/basso
veil = Image.new("RGBA", (W, H), (0, 0, 0, 0))
vd = ImageDraw.Draw(veil)
for y in range(168):
    vd.line([(0, y), (W, y)], fill=(5, 5, 15, int(158 * (1 - y / 168))))
for y in range(132):
    vd.line([(0, H - 132 + y), (W, H - 132 + y)], fill=(5, 5, 15, int(148 * y / 132)))
canvas.paste(veil, (0, 0), veil)
d = ImageDraw.Draw(canvas, "RGBA")

def paste(name, cx, cy, w, h, flip=False, alpha=255, tint=None):
    im = Image.open(ROOT / f"assets/hud/{name}.png").convert("RGBA")
    im = im.resize((w, h), Image.LANCZOS)
    if flip:
        im = im.transpose(Image.FLIP_LEFT_RIGHT)
    if tint:
        solid = Image.new("RGBA", im.size, tint + (255,))
        solid.putalpha(im.getchannel("A"))
        im = solid
    if alpha < 255:
        a = im.getchannel("A").point(lambda v: v * alpha // 255)
        im.putalpha(a)
    canvas.paste(im, (round(cx - w / 2), round(cy - h / 2)), im)

def portrait(path, cx, cy, flip, accent):
    im = Image.open(ROOT / path).convert("RGBA")
    hh = round(im.width / (76 / 64))
    im = im.crop((0, 24, im.width, 24 + hh)).resize((82, 70), Image.LANCZOS)
    if flip:
        im = im.transpose(Image.FLIP_LEFT_RIGHT)
    pts = [(-44, 0), (-22, -34), (24, -34), (44, 0), (22, 34), (-24, 34)]
    if flip:
        pts = [(-x, y) for x, y in pts]
    mask = Image.new("L", (82, 70), 0)
    ImageDraw.Draw(mask).polygon([(x + 41, y + 35) for x, y in pts], fill=255)
    canvas.paste(im, (cx - 41, cy - 35), mask)
    d.polygon([(cx + x, cy + y) for x, y in pts], outline=accent + (255,), width=3)

# Vita: P1 78% (ghost 88%), P2 46% (ghost 58%)
for i, (frac, ghost) in enumerate([(0.78, 0.88), (0.46, 0.58)]):
    cx = 272 if i == 0 else W - 272
    paste(f"health-p{i+1}", cx + 3, 64, 532, 99, tint=(0, 0, 0), alpha=122)
    paste(f"health-p{i+1}", cx, 59, 532, 99)
    bx, bw, by, bh = (120 if i == 0 else W - 533), 413, 54, 18
    d.rectangle([bx, by, bx + bw, by + bh], fill=(7, 7, 15, 245))
    gw, hw = bw * ghost, bw * frac
    gx = bx if i == 0 else bx + bw - gw
    hx = bx if i == 0 else bx + bw - hw
    d.rectangle([gx, by, gx + gw, by + bh], fill=(255, 210, 63, 158))
    col = (57, 211, 83, 255) if frac > .5 else (255, 176, 32, 255)
    d.rectangle([hx, by, hx + hw, by + bh], fill=col)
    d.rectangle([hx, by, hx + hw, by + 5], fill=(255, 255, 255, 87))
    for k in range(1, 10):
        x = bx + bw * k / 10
        d.line([(x, by), (x, by + bh)], fill=(0, 0, 0, 97), width=2)
    px = 120 if i == 0 else W - 252
    d.rounded_rectangle([px, 14, px + 132, 40], 5, fill=(8, 16, 30, 245))
    d.rectangle([px, 37, px + 132, 40], fill=(215, 221, 232, 255) if i == 0 else (255, 34, 51, 255))
portrait("assets/portraits/sciascillo-v8.png", 72, 61, False, (215, 221, 232))
portrait("assets/portraits/bass-v5.png", W - 72, 61, True, (255, 34, 51))
for i, name in enumerate(["sciascillo", "Bass"]):
    x = 128 if i == 0 else W - 128
    d.text((x, 27), name, font=font(22), anchor="lm" if i == 0 else "rm", fill="white",
           stroke_width=4, stroke_fill="black")
# Timer
paste("timer-frame", W // 2 + 3, 65, 164, 102, tint=(0, 0, 0), alpha=122)
paste("timer-frame", W // 2, 60, 164, 102)
d.rounded_rectangle([W//2 - 42, 34, W//2 + 42, 86], 9, fill=(7, 7, 15, 247),
                    outline=(255, 122, 0, 191), width=2)
d.text((W // 2, 60), "60", font=font(48), anchor="mm", fill="white",
       stroke_width=5, stroke_fill="black")
# Round icons + stun/guard
paste("medal", 438, 132, 44, 46)
paste("medal", 484, 132, 44, 46, alpha=77)
paste("star", W - 438, 132, 44, 46, alpha=77)
paste("star", W - 484, 132, 44, 46, alpha=77)
for i in (0, 1):
    for name, cx, frac, col in [("stun-bar", 176, .35, (255, 210, 31, 255)),
                                ("guard-bar", 292, .7, (41, 182, 255, 255))]:
        x = cx if i == 0 else W - cx
        paste(name, x, 136, 116, 22, flip=i == 1)
        bx = 128 if name == "stun-bar" else 244
        if i == 1:
            bx = W - bx - 96
        d.rectangle([bx, 129, bx + 96, 143], fill=(7, 7, 15, 230))
        fw = 96 * frac
        fx = bx if i == 0 else bx + 96 - fw
        d.rectangle([fx, 129, fx + fw, 143], fill=col)
    d.text(((176 if i == 0 else W - 176), 116), "STUN", font=font(11),
           anchor="mm", fill="#ffd21f", stroke_width=3, stroke_fill="black")
    d.text(((292 if i == 0 else W - 292), 116), "GUARD", font=font(11),
           anchor="mm", fill="#54d8ff", stroke_width=3, stroke_fill="black")
# Super: P1 65%, P2 MAX
for i, frac in enumerate([0.65, 1.0]):
    cx = 520 if i == 0 else W - 520
    if frac >= 1:
        paste("super-max", cx, 684, 254, 58)
        label, col = "P2 SUPER MAX!", "#ffb020"
    else:
        paste("super-bar", cx, 684, 238, 48, flip=i == 1)
        bx, bw = (420 if i == 0 else W - 610), 190
        d.rectangle([bx, 677, bx + bw, 691], fill=(7, 7, 15, 235))
        ew = bw * frac
        ex = bx if i == 0 else bx + bw - ew
        d.rectangle([ex, 677, ex + ew, 691], fill=(41, 182, 255, 255))
        d.rectangle([ex, 677, ex + ew, 681], fill=(255, 255, 255, 87))
        label, col = "P1 SUPER", "#9fdcff"
    d.text((cx, 650), label, font=font(15), anchor="mm", fill=col,
           stroke_width=3, stroke_fill="black")
# Annuncio
fight = Image.open(ROOT / "assets/hud/fight.png").convert("RGBA")
scale = min(680 / fight.width, 300 / fight.height)
fw, fh = round(fight.width * scale), round(fight.height * scale)
paste("fight", W // 2 + 5, 302, fw, fh, tint=(0, 0, 0), alpha=133)
paste("fight", W // 2, 296, fw, fh)

canvas.save(OUT)
print(OUT, canvas.size)
