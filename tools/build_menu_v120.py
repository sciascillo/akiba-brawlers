#!/usr/bin/env python3
"""Asset menu/selezione v1.2.0 dai materiali forniti da Francesco.

- Pulsanti e scritte ritagliati dalle sheet image-f5056996.png (bottoni)
  e image-e6e40b12.png (PLAYER 1/2), alpha pulita e migliorati
  (upscale Lanczos, colore/contrasto/nitidezza, alone bianco ridotto).
- Hero art a figura intera generata dai ritratti veri (contact sheet su
  magenta in tools/mockup-assets/), chroma-key + despill, WebP alpha.
- Sfondi menu/selezione generati senza personaggi/testo, WebP leggeri.
Nessun personaggio/nome esterno.
"""
from PIL import Image, ImageEnhance, ImageFilter
import os
import numpy as np
from scipy import ndimage

HOME = os.path.expanduser("~")
ROOT = f"{HOME}/workspace/akiba-brawlers-alpha-phaser"
MEDIA = f"{HOME}/workspace/user/media_library/image"
MENU = f"{ROOT}/assets/menu"
HERO = f"{ROOT}/assets/hero"
os.makedirs(MENU, exist_ok=True)
os.makedirs(HERO, exist_ok=True)

def enhance(im, scale=2):
    im = im.convert("RGBA")
    if scale != 1:
        im = im.resize((im.width * scale, im.height * scale), Image.LANCZOS)
    rgb, a = im.convert("RGB"), im.split()[3]
    rgb = ImageEnhance.Color(rgb).enhance(1.10)
    rgb = ImageEnhance.Contrast(rgb).enhance(1.07)
    rgb = ImageEnhance.Brightness(rgb).enhance(1.015)
    rgb = ImageEnhance.Sharpness(rgb).enhance(1.35)
    out = rgb.convert("RGBA")
    # Alpha rifinita: via il rumore quasi trasparente/alone.
    a = a.point(lambda v: 0 if v < 18 else min(255, int((v - 18) * 255 / 220)))
    out.putalpha(a)
    return out

def crop_trim(sheet, box, pad=6):
    part = sheet.crop(box)
    # Via i frammenti degli elementi vicini: resta solo il gruppo principale.
    arr = np.array(part)
    alpha = arr[:, :, 3] > 20
    lab, n = ndimage.label(ndimage.binary_dilation(alpha, iterations=4))
    if n > 1:
        areas = ndimage.sum(alpha, lab, range(1, n + 1))
        keep = np.isin(lab, [i + 1 for i, a in enumerate(areas) if a >= max(250, areas.max() * .04)])
        arr[~keep, 3] = 0
        part = Image.fromarray(arr, "RGBA")
    bbox = part.split()[3].getbbox()
    if not bbox:
        raise ValueError(f"ritaglio vuoto {box}")
    x0, y0, x1, y1 = bbox
    x0 = max(0, x0 - pad); y0 = max(0, y0 - pad)
    x1 = min(part.width, x1 + pad); y1 = min(part.height, y1 + pad)
    return part.crop((x0, y0, x1, y1))

def save_webp(im, path, quality=86):
    im.save(path, "WEBP", quality=quality, method=6)
    print(os.path.relpath(path, ROOT), im.size, os.path.getsize(path))

# --- Pulsanti dalla sheet di Francesco (1344x756, alpha) ---
buttons = Image.open(f"{MEDIA}/image-f5056996.png").convert("RGBA")
# Box larghi per cella; il trim alpha isola ogni scritta senza vicini.
cells = {
    "btn-arcade-mode":   (34, 27, 454, 236),
    "btn-versus-mode":   (458, 19, 883, 238),
    "btn-training":      (887, 28, 1311, 224),
    "btn-online-battle": (35, 211, 456, 416),
    "btn-challenges":    (454, 223, 887, 389),
    "btn-gallery":       (886, 216, 1309, 398),
    "btn-options":       (34, 402, 446, 561),
    "btn-exit-game":     (460, 387, 885, 562),
    "fx-flame-fist":     (910, 394, 1045, 559),
    "fx-flame-ring":     (1045, 394, 1142, 559),
    "btn-start":         (30, 562, 257, 662),
    "btn-select":        (240, 562, 466, 661),
    "btn-back":          (459, 570, 666, 653),
    "arrow-left":        (670, 565, 774, 660),
    "arrow-right":       (774, 565, 878, 660),
    "arrow-up":          (872, 561, 966, 666),
    "arrow-down":        (952, 561, 1047, 665),
    "badge-new":         (1033, 562, 1179, 658),
    "badge-live":        (1170, 562, 1316, 657),
    "btn-confirm":       (29, 643, 256, 743),
    "btn-cancel":        (240, 643, 466, 743),
    "btn-next":          (461, 651, 658, 735),
    "btn-previous":      (649, 651, 869, 735),
    "badge-event":       (1011, 643, 1162, 743),
    "badge-ranked":      (1162, 640, 1319, 741),
}
for name, box in cells.items():
    save_webp(enhance(crop_trim(buttons, box)), f"{MENU}/{name}.webp")

# --- Scritte PLAYER 1 / PLAYER 2 dalla sheet HUD di Francesco ---
hud = Image.open(f"{MEDIA}/image-e6e40b12.png").convert("RGBA")
# PLAYER 1/2 in alto a sinistra della sheet (riga annunci).
for name, box in {
    "label-player1": (26, 297, 192, 368),
    "label-player2": (194, 298, 367, 368),
    "label-you-win": (23, 356, 197, 440),
    "label-you-lose": (187, 357, 367, 438),
}.items():
    save_webp(enhance(crop_trim(hud, box)), f"{MENU}/{name}.webp")

# --- Titoli esistenti migliorati (stesso stile, più bagliore) ---
for name in ["title-choose-hero", "title-choose-stage"]:
    src = Image.open(f"{MENU}/{name}.png").convert("RGBA")
    im = enhance(src, scale=1)
    glow = Image.new("RGBA", im.size, (0, 0, 0, 0))
    glow.paste((255, 140, 40, 150), (0, 0), im.split()[3])
    out = glow.filter(ImageFilter.GaussianBlur(10))
    out.alpha_composite(im)
    save_webp(out, f"{MENU}/{name}.webp")

# Placche/glow/badge esistenti ricreati: WebP leggeri per i testi dinamici.
for name in ["plate-main", "plate-main-red", "plate-small", "plate-wide",
             "btn-glow", "badge-locked", "badge-in-arrivo", "flame",
             "bolt-cyan", "bolt-gold"]:
    save_webp(enhance(Image.open(f"{MENU}/{name}.png"), scale=1),
              f"{MENU}/{name}.webp", quality=82)

# --- Sfondi generati puliti (niente personaggi/testo cotti) ---
bg_src = {
    "menu-bg": "media-generation-create-a-16-9-fighting-game-ma-0-7c5448d0-193f-4694-8bf4-27540cebbabd.webp",
    "select-bg": "media-generation-create-a-16-9-fighting-game-ch-0-060c1276-df3b-48b3-b5c4-726a0aae81c3.webp",
}
for name, fn in bg_src.items():
    im = Image.open(f"{ROOT}/tools/mockup-assets/{fn}").convert("RGB").resize((1280, 720), Image.LANCZOS)
    im = ImageEnhance.Contrast(im).enhance(1.04)
    save_webp(im, f"{MENU}/{name}.webp", quality=80)

# --- Hero art: contact sheet magenta -> 5 WebP trasparenti ---
sheet = Image.open(
    f"{ROOT}/tools/mockup-assets/media-generation-create-one-wide-character-sele-0-1f2677d9-8100-4c0d-821e-da175f4e9e8c.webp"
).convert("RGB")
ids = ["sciascillo", "bass", "zechs", "momo", "enigmimmo"]
panel_w = sheet.width // 5
for i, cid in enumerate(ids):
    part = sheet.crop((i * panel_w, 0, (i + 1) * panel_w, sheet.height))
    px = part.load()
    alpha = Image.new("L", part.size, 0)
    ap = alpha.load()
    for y in range(part.height):
        for x in range(part.width):
            r, g, b = px[x, y]
            # Distanza dal magenta: alpha morbida ai bordi + despill.
            d = min(r, b) - g
            if d > 90 and r > 120 and b > 120:
                ap[x, y] = 0
            elif d > 35 and r > 90 and b > 90:
                ap[x, y] = int(255 * (1 - (d - 35) / 55))
                # Despilla il magenta residuo sul bordo.
                px[x, y] = (max(g, r - d // 2), g, max(g, b - d // 2))
            else:
                ap[x, y] = 255
    out = part.convert("RGBA")
    out.putalpha(alpha.filter(ImageFilter.GaussianBlur(0.6)))
    bbox = out.split()[3].getbbox()
    out = out.crop(bbox)
    # Altezza uniforme 880: in selezione scala pulita senza deformare.
    w = round(out.width * 880 / out.height)
    out = out.resize((w, 880), Image.LANCZOS)
    out = enhance(out, scale=1)
    save_webp(out, f"{HERO}/{cid}.webp", quality=88)

print("ok v1.2.0 asset menu/hero")
