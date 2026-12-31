#!/usr/bin/env python3
"""Asset UI v2.3 puliti dagli elementi di Francesco.

Rimuove interni opachi/residui testuali che coprivano volti, hero e
etichette. Non ridisegna le grafiche: conserva bordi, fiamme e metallo.
"""
from PIL import Image, ImageDraw, ImageFilter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
V2 = ROOT / "assets" / "v2"

def load(name):
    return Image.open(V2 / f"{name}.png").convert("RGBA")

def save(img, name):
    img.save(V2 / f"{name}.png")
    print(name, img.size)

def clear_polygon(img, points):
    mask = Image.new("L", img.size, 0)
    ImageDraw.Draw(mask).polygon(points, fill=255)
    alpha = img.getchannel("A")
    alpha.paste(0, (0, 0), mask)
    img.putalpha(alpha)
    return img

def plate(name, out, center):
    img = load(name)
    w, h = img.size
    # Centro pulito in gradiente, bordi originali intatti: niente
    # rettangolo di copertura e niente residui PLA/ATA.
    overlay = Image.new("RGBA", img.size, (0, 0, 0, 0))
    px = overlay.load()
    x0, x1 = int(w * .09), int(w * .93)
    y0, y1 = int(h * .24), int(h * .78)
    for y in range(y0, y1):
        t = (y - y0) / max(1, y1 - y0)
        for x in range(x0, x1):
            edge = min(x - x0, x1 - x) / 34
            a = int(255 * max(0, min(1, edge)))
            shade = 1.18 - .48 * t
            px[x, y] = tuple(min(255, int(c * shade)) for c in center) + (a,)
    img.alpha_composite(overlay)
    save(img, out)

plate("placca-menu", "placca-menu-clean", (24, 31, 46))
plate("placca-selezionata", "placca-selezionata-clean", (150, 18, 28))

# Card: interno trasparente, il volto sta sotto e si vede intero.
for name, inset in [("card-normale", 17), ("card-p1", 18),
                    ("card-p2", 18), ("card-locked", 17), ("card-ready", 17)]:
    img = load(name); w, h = img.size
    img = clear_polygon(img, [(inset + 8, 18), (w - inset, 18),
                              (w - inset - 7, h - 24), (inset, h - 24)])
    save(img, name + "-clean")

# Cornice hero: interno trasparente, fullbody luminosa e intera.
img = load("cornice-hero")
img = clear_polygon(img, [(78, 38), (402, 38), (366, 428), (42, 428)])
save(img, "cornice-hero-clean")

# Combo: via il "2" incorporato tagliato a sinistra, resta HITS COUNTER.
img = load("combo-hits-clean").crop((42, 0, 216, 178))
save(img, "combo-hits-v23")

# Health: via linguette inferiori che lasciavano residui "II"/stelle;
# P2 è specchio esatto ricolorato blu di P1.
health = load("health-p1-clean")
alpha = health.getchannel("A")
ImageDraw.Draw(alpha).rectangle((0, 82, health.width, health.height), fill=0)
health.putalpha(alpha)
save(health, "health-p1-v23")
p2 = health.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
r, g, b, a = p2.split()
p2 = Image.merge("RGBA", (b, g, r, a))
save(p2, "health-p2-v23")

# Scheda: via icone inferiori che finivano dietro le card.
scheda = load("scheda")
save(scheda.crop((0, 0, scheda.width, int(scheda.height * .84))), "scheda-clean")
