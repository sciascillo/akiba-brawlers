#!/usr/bin/env python3
"""Estrae le grafiche HUD di Francesco dallo sheet fornito.

Uso: python3 tools/extract_hud.py [sheet.png]
Default sheet: ~/workspace/user/media_library/image/image-e6e40b12.png
Lo sheet ha già canale alpha; se un futuro sheet fosse su bianco, il
bianco collegato al bordo viene reso trasparente (flood fill) e gli
aloni chiari semi-trasparenti vengono decontaminati.
"""
import sys
from pathlib import Path
from PIL import Image, ImageEnhance, ImageFilter
import numpy as np
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "hud"
sheet = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / "workspace/user/media_library/image/image-e6e40b12.png"

# nome -> (x1, y1, x2, y2) sullo sheet 1344x756
BOXES = {
    "health-p1": (24, 49, 565, 150),
    "health-p2": (779, 49, 1320, 150),
    "timer-frame": (606, 167, 742, 252),
    "medal": (479, 184, 530, 242),
    "star": (758, 187, 810, 236),
    "ready": (378, 325, 547, 401),
    "fight": (540, 293, 806, 430),
    "ko": (812, 304, 955, 424),
    "double-ko": (976, 311, 1120, 422),
    "perfect": (1135, 330, 1322, 401),
    "you-win": (36, 368, 184, 427),
    "you-lose": (199, 369, 355, 426),
    "player1": (38, 310, 180, 356),
    "player2": (206, 310, 355, 356),
    "round1": (36, 438, 157, 479),
    "round2": (179, 438, 306, 479),
    "round3": (329, 438, 455, 479),
    "final-round": (474, 434, 662, 484),
    "super-bar": (107, 534, 320, 576),
    "super-max": (362, 521, 648, 583),
    "combo3": (1101, 539, 1203, 593),
    "combo10": (1223, 529, 1319, 591),
    "counter": (1097, 609, 1203, 649),
    "stun-bar": (737, 710, 833, 728),
    "guard-bar": (898, 710, 993, 728),
}
# Rettangoli da cancellare dentro un ritaglio: punte degli elementi
# vicini che si sovrappongono (READY/FIGHT/K.O. si toccano).
ERASE = {
    "fight": [(0, 22, 22, 120)],      # punta READY a sinistra
    "ready": [(164, 30, 169, 76)],     # punta FIGHT a destra
    "health-p1": [(528, 0, 541, 34)],  # ala KO in alto a destra
    "health-p2": [(0, 0, 14, 34)],     # ala KO in alto a sinistra
}

def clean_white_bg(im: Image.Image) -> Image.Image:
    a = np.array(im).astype(np.int16)
    if (a[:, :, 3] < 250).mean() > 0.05:
        return im  # alpha già presente: niente flood fill
    near_white = (a[:, :, :3].min(axis=2) > 242)
    lab, _ = ndimage.label(near_white)
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    bg = np.isin(lab, list(border))
    out = np.array(im)
    out[bg, 3] = 0
    return Image.fromarray(out)

def decontaminate(im: Image.Image) -> Image.Image:
    """Toglie alone bianco dai pixel semi-trasparenti chiari."""
    a = np.array(im).astype(np.float32)
    alpha = a[:, :, 3] / 255.0
    fringe = (alpha > 0.03) & (alpha < 0.92) & (a[:, :, :3].min(axis=2) > 205)
    a[fringe, 3] *= 0.22
    # Alpha quasi invisibile = rumore di bordo: via, senza mangiare
    # le punte morbide delle fiamme (restano sopra soglia).
    a[a[:, :, 3] < 18, 3] = 0
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))

# Annunci/icone: contorno scuro + ombra morbida cotti nell'asset, così
# restano leggibili sopra stage chiari e video in movimento. Barre e
# cornici allineate al pixel NON ricevono padding: il riempimento
# dinamico in FightScene deve restare preciso.
OUTLINE = {"ready", "fight", "ko", "double-ko", "perfect", "you-win",
           "you-lose", "player1", "player2", "round1", "round2", "round3",
           "final-round", "combo3", "combo10", "counter", "medal", "star"}

def enhance(name: str, im: Image.Image) -> Image.Image:
    """Upscale 2x pulito + colore/contrasto/nitidezza, stessa identità.

    Nessuna deformazione: proporzioni intatte, solo più risoluzione
    per il rendering a 1280x720 (e fullscreen), bordi alpha rifiniti.
    """
    im = im.resize((im.width * 2, im.height * 2), Image.LANCZOS)
    rgb, alpha = im.convert("RGB"), im.getchannel("A")
    rgb = ImageEnhance.Color(rgb).enhance(1.10)
    rgb = ImageEnhance.Contrast(rgb).enhance(1.07)
    rgb = ImageEnhance.Brightness(rgb).enhance(1.015)
    rgb = ImageEnhance.Sharpness(rgb).enhance(1.35)
    # Alpha leggermente più decisa sui bordi semi-trasparenti.
    a = np.array(alpha).astype(np.float32)
    alpha = Image.fromarray(np.clip(a * 1.12, 0, 255).astype(np.uint8))
    im = rgb.convert("RGBA")
    im.putalpha(alpha)
    im = decontaminate(im)
    if name in OUTLINE:
        pad = 12
        grown = im.getchannel("A").filter(ImageFilter.MaxFilter(7))
        shadow = Image.new("RGBA", im.size, (10, 4, 14, 0))
        shadow.putalpha(grown.point(lambda v: int(v * 0.72)))
        shadow = shadow.filter(ImageFilter.GaussianBlur(2.2))
        canvas = Image.new("RGBA", (im.width + pad * 2, im.height + pad * 2), (0, 0, 0, 0))
        canvas.alpha_composite(shadow, (pad + 3, pad + 5))
        canvas.alpha_composite(im, (pad, pad))
        im = canvas
    return im

def main():
    im = clean_white_bg(Image.open(sheet).convert("RGBA"))
    OUT.mkdir(parents=True, exist_ok=True)
    for name, box in BOXES.items():
        crop = im.crop(box)
        if name in ERASE:
            arr = np.array(crop)
            for x1, y1, x2, y2 in ERASE[name]:
                arr[y1:y2, x1:x2, 3] = 0
            crop = Image.fromarray(arr)
        crop = decontaminate(crop)
        bbox = crop.getchannel("A").getbbox()
        if bbox:
            pad = 2
            bbox = (max(0, bbox[0] - pad), max(0, bbox[1] - pad),
                    min(crop.width, bbox[2] + pad), min(crop.height, bbox[3] + pad))
            crop = crop.crop(bbox)
        crop = enhance(name, crop)
        crop.save(OUT / f"{name}.png", optimize=True)
        print(f"{name}.png {crop.width}x{crop.height}")

if __name__ == "__main__":
    main()
