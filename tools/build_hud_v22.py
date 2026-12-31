#!/usr/bin/env python3
"""Asset HUD v2.2 puliti e speculari, derivati dalle sheet di Francesco.

Niente etichette incorporate (P1/P2/STUN/GUARD/SUPER/MAX le scrive il
codice una sola volta, dritte): cosi' il lato P2 si puo' specchiare
senza testo rovesciato e senza rettangoli di copertura.
"""
import colorsys
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
V2 = ROOT / "assets" / "v2"


def load(name):
    return Image.open(V2 / f"{name}.png").convert("RGBA")


def save(img, name):
    img.save(V2 / f"{name}.png")
    print(name, img.size)


def recolor_red_to_blue(img, orange=False):
    """Rosso/arancio -> blu, oro e neutri invariati."""
    px = img.load()
    for y in range(img.height):
        for x in range(img.width):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
            if s > 0.25 and (h < (0.16 if orange else 0.09) or h > 0.93):
                h = 0.56 + h * 0.5
                r2, g2, b2 = colorsys.hsv_to_rgb(h, s, v)
                px[x, y] = (round(r2 * 255), round(g2 * 255), round(b2 * 255), a)
    return img


# Barre stun/guard senza scritte (barra-* delle sheet), specchiabili.
save(load("barra-stun"), "stun-clean")
save(load("barra-guard"), "guard-clean")

# Super: solo la barra infuocata, via SUPER/MAX incorporati.
super_bar = load("barra-super")
save(super_bar.crop((0, 34, super_bar.width, super_bar.height)), "super-clean")

# Health P2: specchio vero del frame P1 ricolorato blu (il vecchio
# health-p2-clean aveva un rettangolo blu pieno incorporato).
save(recolor_red_to_blue(load("health-p1-clean").transpose(Image.FLIP_LEFT_RIGHT), orange=True),
     "health-p2-v22")

# Volti a rombo senza etichetta P1/P2 incorporata; P2 specchio blu di P1
# (medaglia compresa), etichetta scritta dal codice una sola volta.
volto = load("volto-p1")
px = volto.load()
for y in range(46):
    for x in range(56):
        px[x, y] = (0, 0, 0, 0)
save(volto, "volto-p1-clean")
save(recolor_red_to_blue(volto.transpose(Image.FLIP_LEFT_RIGHT)), "volto-p2-clean")
