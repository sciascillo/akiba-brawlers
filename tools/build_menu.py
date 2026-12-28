#!/usr/bin/env python3
"""Genera gli asset menu di Akiba Brawlers Alpha (assets/menu/*.png).

Scelta documentata (richiesta Francesco: "ricordati di ricrearli tu
stessa"): pulsanti, badge, frecce, fiamme, fulmini e titoli sono
RICREATI a codice con PIL, ispirati allo sheet/concept forniti
(placche angolate metalliche, gradiente, bordo luminoso, fiamme e
fulmini stilizzati). Nessun ritaglio dallo sheet: testo sempre
nitido e leggibile, coerente tra menu/selezione/stage, asset a 2x
rispetto alla dimensione di visualizzazione in Phaser (1280x720).

Uso:
    python3 tools/build_menu.py              # genera assets/menu/
    python3 tools/build_menu.py --mockup /tmp  # + mockup menu/select 1280x720
"""
import math
import os
import sys

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets", "menu")
SS = 3  # supersampling interno, poi downscale: bordi puliti

FONT_BLACK_IT = "/usr/share/fonts/truetype/noto/NotoSans-CondensedBlackItalic.ttf"
FONT_BOLD_IT = "/usr/share/fonts/truetype/noto/NotoSans-BoldItalic.ttf"
FONT_BOLD = "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf"


def font(path, size):
    return ImageFont.truetype(path, int(size))


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def vgrad(w, h, stops):
    """Gradiente verticale da stops=[(pos0..1, (r,g,b)), ...]."""
    img = Image.new("RGB", (1, h))
    px = img.load()
    for y in range(h):
        t = y / max(1, h - 1)
        for (p0, c0), (p1, c1) in zip(stops, stops[1:]):
            if p0 <= t <= p1:
                c = lerp(c0, c1, (t - p0) / max(1e-6, p1 - p0))
                break
        else:
            c = stops[-1][1]
        px[0, y] = c
    return img.resize((w, h))


# Palette placche: sfondo metallico scuro, bordo luminoso, testo chiaro.
PALETTES = {
    "red":    dict(bg=[(0, (122, 16, 22)), (.45, (74, 8, 14)), (1, (38, 4, 8))],
                   border=(255, 150, 40), border2=(255, 214, 90),
                   text=[(0, (255, 255, 255)), (.55, (255, 224, 130)), (1, (255, 140, 40))],
                   accent=(255, 110, 30), glow=(255, 70, 20)),
    "blue":   dict(bg=[(0, (24, 62, 128)), (.45, (12, 34, 84)), (1, (6, 16, 44))],
                   border=(80, 190, 255), border2=(190, 235, 255),
                   text=[(0, (255, 255, 255)), (.55, (190, 230, 255)), (1, (90, 180, 255))],
                   accent=(90, 200, 255), glow=(40, 140, 255)),
    "cyan":   dict(bg=[(0, (10, 92, 120)), (.45, (6, 54, 84)), (1, (3, 28, 48))],
                   border=(60, 230, 255), border2=(200, 250, 255),
                   text=[(0, (255, 255, 255)), (.55, (180, 245, 255)), (1, (70, 210, 255))],
                   accent=(80, 235, 255), glow=(0, 200, 255)),
    "gold":   dict(bg=[(0, (128, 84, 10)), (.45, (84, 52, 6)), (1, (44, 26, 3))],
                   border=(255, 205, 60), border2=(255, 240, 170),
                   text=[(0, (255, 255, 255)), (.55, (255, 238, 170)), (1, (255, 190, 60))],
                   accent=(255, 200, 60), glow=(255, 180, 30)),
    "purple": dict(bg=[(0, (88, 26, 128)), (.45, (54, 14, 92)), (1, (28, 6, 52))],
                   border=(205, 110, 255), border2=(240, 205, 255),
                   text=[(0, (255, 255, 255)), (.55, (235, 205, 255)), (1, (195, 120, 255))],
                   accent=(210, 120, 255), glow=(170, 60, 255)),
    "steel":  dict(bg=[(0, (74, 88, 104)), (.45, (42, 52, 66)), (1, (20, 26, 36))],
                   border=(170, 195, 220), border2=(235, 245, 255),
                   text=[(0, (255, 255, 255)), (.55, (220, 235, 248)), (1, (160, 185, 210))],
                   accent=(180, 210, 235), glow=(140, 180, 220)),
    "darkred": dict(bg=[(0, (92, 18, 20)), (.45, (56, 10, 12)), (1, (30, 5, 6))],
                    border=(255, 90, 70), border2=(255, 180, 140),
                    text=[(0, (255, 240, 230)), (.55, (255, 190, 150)), (1, (255, 110, 80))],
                    accent=(255, 90, 60), glow=(230, 40, 30)),
    "green":  dict(bg=[(0, (16, 96, 58)), (.45, (9, 62, 38)), (1, (4, 34, 20))],
                   border=(90, 230, 150), border2=(205, 255, 225),
                   text=[(0, (255, 255, 255)), (.55, (205, 255, 225)), (1, (110, 235, 165))],
                   accent=(100, 240, 160), glow=(40, 220, 130)),
    "locked": dict(bg=[(0, (52, 54, 62)), (.45, (34, 36, 44)), (1, (18, 19, 26))],
                   border=(120, 128, 145), border2=(180, 188, 205),
                   text=[(0, (235, 238, 245)), (.55, (195, 202, 218)), (1, (150, 158, 178))],
                   accent=(150, 160, 180), glow=(90, 100, 125)),
}


def plate_points(w, h, inset=0):
    """Placchetta angolata: punte a freccia ai lati, come concept/sheet."""
    x0, y0, x1, y1 = inset, inset, w - inset, h - inset
    cut = h * 0.34
    return [(x0 + cut, y0), (x1 - cut, y0), (x1, h / 2), (x1 - cut, y1),
            (x0 + cut, y1), (x0, h / 2)]


def bolt_points(cx, cy, w, h):
    """Fulmine stilizzato centrato in (cx, cy)."""
    pts = [(.18, -.5), (-.34, .08), (-.02, .08), (-.20, .5),
           (.36, -.10), (.02, -.10)]
    return [(cx + px * w, cy + py * h) for px, py in pts]


def flame_points(cx, base, w, h, lean=0.18):
    """Fiamma stilizzata: base in (cx, base), punta in alto inclinata."""
    pts = []
    n = 26
    for i in range(n + 1):  # lato sinistro salendo
        t = i / n
        x = cx - (w / 2) * math.sin(math.pi * (1 - t) * 0.92) * (1 - t * .55) \
            + lean * w * t * t + math.sin(t * 9.0) * w * .045 * t
        pts.append((x, base - h * t))
    for i in range(n, -1, -1):  # lato destro scendendo
        t = i / n
        x = cx + (w / 2) * math.sin(math.pi * (1 - t) * 0.92) * (1 - t * .55) \
            + lean * w * t * t + math.sin(t * 7.0 + 1.3) * w * .05 * t
        pts.append((x, base - h * t))
    return pts


def draw_flame(img, cx, base, w, h, alpha=255):
    d = ImageDraw.Draw(img, "RGBA")
    layers = [((225, 30, 10), 1.0), ((255, 105, 15), .74),
              ((255, 185, 35), .5), ((255, 242, 190), .27)]
    for color, k in layers:
        d.polygon(flame_points(cx, base, w * k, h * (0.55 + 0.45 * k)),
                  fill=color + (alpha,))


def draw_bolt(img, cx, cy, w, h, color=(140, 225, 255), alpha=255):
    d = ImageDraw.Draw(img, "RGBA")
    d.polygon(bolt_points(cx, cy, w * 1.22, h * 1.1), fill=(255, 255, 255, alpha))
    d.polygon(bolt_points(cx, cy, w, h), fill=color + (alpha,))


def glow_layer(size, draw_fn, color, blur, alpha=190):
    layer = Image.new("RGBA", size, (0, 0, 0, 0))
    draw_fn(ImageDraw.Draw(layer))
    layer = layer.filter(ImageFilter.GaussianBlur(blur))
    solid = Image.new("RGBA", size, color + (0,))
    solid.putalpha(layer.getchannel("A").point(lambda a: int(a * alpha / 255)))
    return solid


def text_gradient(size, text, fnt, stops, stroke_w, stroke_color=(12, 6, 8)):
    """Testo con gradiente verticale, contorno scuro e ombra: leggibile."""
    w, h = size
    mask = Image.new("L", size, 0)
    ImageDraw.Draw(mask).text((w / 2, h / 2), text, font=fnt, fill=255,
                              anchor="mm", stroke_width=0)
    bbox = mask.getbbox()
    grad = vgrad(w, h, stops).convert("RGBA")
    grad.putalpha(mask)
    out = Image.new("RGBA", size, (0, 0, 0, 0))
    d = ImageDraw.Draw(out)
    off = max(2, stroke_w // 2)
    d.text((w / 2 + off, h / 2 + off + 2), text, font=fnt, anchor="mm",
           fill=(0, 0, 0, 200), stroke_width=stroke_w, stroke_fill=(0, 0, 0, 200))
    d.text((w / 2, h / 2), text, font=fnt, anchor="mm",
           fill=stroke_color + (255,), stroke_width=stroke_w,
           stroke_fill=stroke_color + (255,))
    out.alpha_composite(grad)
    # Luce in alto sulle lettere.
    if bbox:
        sheen = Image.new("RGBA", size, (0, 0, 0, 0))
        ImageDraw.Draw(sheen).rectangle([0, bbox[1], w, bbox[1] + (bbox[3] - bbox[1]) * .38],
                                        fill=(255, 255, 255, 46))
        sheen.putalpha(Image.composite(sheen.getchannel("A"),
                                       Image.new("L", size, 0), mask))
        out.alpha_composite(sheen)
    return out


def fit_font(text, max_w, max_h, path=FONT_BLACK_IT):
    size = int(max_h)
    while size > 10:
        f = font(path, size)
        box = ImageDraw.Draw(Image.new("RGB", (8, 8))).textbbox((0, 0), text, font=f)
        if box[2] - box[0] <= max_w and box[3] - box[1] <= max_h * 1.18:
            return f
        size -= 4
    return font(path, 12)


def make_plate(w, h, palette, text=None, decor=True, text_ratio=.8):
    """Placchetta metallica angolata (dimensione finale w x h, alpha)."""
    pal = PALETTES[palette]
    W, H = w * SS, h * SS
    pad_x, pad_y = int(w * .030) * SS, int(h * .075) * SS
    pw, ph = W - 2 * pad_x, H - 2 * pad_y
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))

    # Bagliore esterno colorato.
    pts = [(x + pad_x, y + pad_y) for x, y in plate_points(pw, ph)]
    img.alpha_composite(glow_layer((W, H), lambda d: d.polygon(pts, fill=(255, 255, 255, 255)),
                                   pal["glow"], blur=10 * SS, alpha=150))
    d = ImageDraw.Draw(img, "RGBA")
    # Bordo luminoso (gradiente) + corpo metallico.
    border_img = vgrad(pw, ph, [(0, pal["border2"]), (.5, pal["border"]),
                                 (1, lerp(pal["border"], (0, 0, 0), .45))]).convert("RGBA")
    mask = Image.new("L", (pw, ph), 0)
    ImageDraw.Draw(mask).polygon(plate_points(pw, ph), fill=255)
    border_img.putalpha(mask)
    img.alpha_composite(border_img, (pad_x, pad_y))

    inset = max(5, int(h * .055)) * SS
    iw, ih = pw - 2 * inset, ph - 2 * inset
    body = vgrad(iw, ih, pal["bg"]).convert("RGBA")
    # Overlay su layer separato: putalpha(mask) sotto renderebbe opache
    # le righe semitrasparenti disegnate direttamente sul corpo.
    overlay = Image.new("RGBA", (iw, ih), (0, 0, 0, 0))
    bd = ImageDraw.Draw(overlay, "RGBA")
    for x in range(-ih, iw, 34 * SS):
        bd.line([(x, ih), (x + ih, 0)], fill=(255, 255, 255, 16), width=6 * SS)
    bd.polygon([(0, 0), (iw, 0), (iw * .72, ih * .42), (iw * .18, ih * .42)],
               fill=(255, 255, 255, 28))
    bd.rectangle([0, ih * .78, iw, ih], fill=(0, 0, 0, 60))
    bd.line([(0, 2 * SS), (iw, 2 * SS)], fill=(255, 255, 255, 80), width=2 * SS)
    body.alpha_composite(overlay)
    mask2 = Image.new("L", (iw, ih), 0)
    ImageDraw.Draw(mask2).polygon(plate_points(iw, ih), fill=255)
    body.putalpha(mask2)
    img.alpha_composite(body, (pad_x + inset, pad_y + inset))
    d = ImageDraw.Draw(img, "RGBA")
    inner = [(x + pad_x + inset, y + pad_y + inset) for x, y in plate_points(iw, ih)]
    d.line(inner + [inner[0]], fill=pal["border2"] + (170,), width=2 * SS)
    # Rivetti alle punte.
    for cx in (pad_x + ph * .30, pad_x + pw - ph * .30):
        r = ph * .055
        d.ellipse([cx - r, H / 2 - r, cx + r, H / 2 + r],
                  fill=(28, 30, 38, 255), outline=pal["border2"] + (255,), width=2 * SS)
    if decor:
        draw_flame(img, pad_x + ph * .52, H / 2 + ph * .30, ph * .34, ph * .62, alpha=215)
        draw_bolt(img, pad_x + pw - ph * .52, H / 2, ph * .34, ph * .66,
                  color=pal["accent"], alpha=225)
    if text:
        f = fit_font(text, pw * text_ratio, ph * .80)
        stroke = max(3, int(ph * .055))
        img.alpha_composite(text_gradient((W, H), text, f, pal["text"], stroke))
    return img.resize((w, h), Image.LANCZOS)


def make_arrow(direction, palette):
    w, h = 176, 132
    pal = PALETTES[palette]
    W, H = w * SS, h * SS
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    # Freccia a destra, poi ruotata/specchiata per le altre direzioni.
    pts = [(.06, .32), (.52, .32), (.52, .08), (.96, .5), (.52, .92),
           (.52, .68), (.06, .68)]
    pts = [(x * W, y * H) for x, y in pts]
    img.alpha_composite(glow_layer((W, H), lambda d: d.polygon(pts, fill=(255, 255, 255, 255)),
                                   pal["glow"], blur=9 * SS, alpha=170))
    body = vgrad(W, H, pal["bg"]).convert("RGBA")
    mask = Image.new("L", (W, H), 0)
    ImageDraw.Draw(mask).polygon(pts, fill=255)
    body.putalpha(mask)
    img.alpha_composite(body)
    d = ImageDraw.Draw(img, "RGBA")
    d.line(pts + [pts[0]], fill=pal["border"] + (255,), width=7 * SS)
    inner = [(x * .92 + W * .04, y * .84 + H * .08) for x, y in pts]
    d.line(inner + [inner[0]], fill=pal["border2"] + (200,), width=3 * SS)
    img = img.resize((w, h), Image.LANCZOS)
    if direction == "left":
        img = img.transpose(Image.FLIP_LEFT_RIGHT)
    elif direction == "up":
        img = img.rotate(90, expand=True, resample=Image.BICUBIC)
    elif direction == "down":
        img = img.rotate(-90, expand=True, resample=Image.BICUBIC)
    return img


def make_badge(text, palette, w=320, h=104, lock=False):
    img = make_plate(w, h, palette, text=None, decor=False)
    big = img.resize((w * SS, h * SS), Image.LANCZOS)
    pal = PALETTES[palette]
    if lock:
        d = ImageDraw.Draw(big, "RGBA")
        cx, cy, s = w * SS * .20, h * SS * .52, h * SS * .30
        d.arc([cx - s * .62, cy - s * 1.25, cx + s * .62, cy + s * .1],
              180, 360, fill=(240, 244, 252, 255), width=int(s * .34))
        d.rounded_rectangle([cx - s * .85, cy - s * .35, cx + s * .85, cy + s * .95],
                            radius=s * .22, fill=(240, 244, 252, 255),
                            outline=(20, 22, 30, 255), width=3 * SS)
        d.ellipse([cx - s * .20, cy + s * .02, cx + s * .20, cy + s * .42],
                  fill=(20, 22, 30, 255))
        d.rectangle([cx - s * .09, cy + s * .30, cx + s * .09, cy + s * .66],
                    fill=(20, 22, 30, 255))
        tx = w * SS * .62
    else:
        tx = w * SS / 2
    f = fit_font(text, w * SS * (.56 if lock else .78), h * SS * .62)
    layer = text_gradient((w * SS, h * SS), text, f, pal["text"],
                          max(3, int(h * SS * .05)))
    # Ricentra il testo (con lucchetto va a destra).
    big.alpha_composite(layer, (int(tx - w * SS / 2), 0))
    return big.resize((w, h), Image.LANCZOS)


def make_flame_asset():
    w, h = 380, 520
    img = Image.new("RGBA", (w * SS, h * SS), (0, 0, 0, 0))
    glow = Image.new("RGBA", img.size, (0, 0, 0, 0))
    draw_flame(glow, w * SS / 2, h * SS * .97, w * SS * .96, h * SS * .94)
    glow = glow.filter(ImageFilter.GaussianBlur(16 * SS))
    img.alpha_composite(glow)
    draw_flame(img, w * SS * .30, h * SS * .98, w * SS * .52, h * SS * .62)
    draw_flame(img, w * SS * .72, h * SS * .98, w * SS * .46, h * SS * .54)
    draw_flame(img, w * SS * .50, h * SS * .99, w * SS * .78, h * SS * .96)
    return img.resize((w, h), Image.LANCZOS)


def make_bolt_asset(color):
    w, h = 320, 560
    img = Image.new("RGBA", (w * SS, h * SS), (0, 0, 0, 0))
    glow = Image.new("RGBA", img.size, (0, 0, 0, 0))
    draw_bolt(glow, w * SS / 2, h * SS / 2, w * SS * .72, h * SS * .94, color=color)
    glow = glow.filter(ImageFilter.GaussianBlur(14 * SS))
    img.alpha_composite(glow)
    draw_bolt(img, w * SS / 2, h * SS / 2, w * SS * .66, h * SS * .92, color=color)
    return img.resize((w, h), Image.LANCZOS)


def make_title(words, w=1440, h=250):
    """Titolo stile concept: parole fuoco + parola elettrica, bolt/fiamme."""
    W, H = w * SS, h * SS
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw_flame(img, W * .055, H * .96, W * .085, H * .78, alpha=235)
    draw_bolt(img, W * .955, H * .48, W * .07, H * .86, color=(120, 220, 255))
    draw_bolt(img, W * .115, H * .30, W * .045, H * .5, color=(255, 205, 70))
    draw_flame(img, W * .90, H * .98, W * .07, H * .6, alpha=220)
    fire = [(0, (255, 255, 240)), (.45, (255, 205, 80)), (1, (240, 70, 20))]
    ice = [(0, (255, 255, 255)), (.5, (165, 225, 255)), (1, (45, 140, 255))]
    # Misura e centra le parole su una riga.
    probe = ImageDraw.Draw(Image.new("RGB", (8, 8)))
    size = int(H * .62)
    while size > 20:
        f = font(FONT_BLACK_IT, size)
        widths = [probe.textbbox((0, 0), t, font=f)[2] for t in words]
        if sum(widths) + size * .35 * (len(words) - 1) <= W * .84:
            break
        size -= 6
    total = sum(widths) + size * .35 * (len(words) - 1)
    x = (W - total) / 2
    for i, (word, ww) in enumerate(zip(words, widths)):
        stops = ice if i == len(words) - 1 else fire
        layer = text_gradient((int(ww + size * .5), H), word, f, stops,
                              max(4, int(size * .085)))
        img.alpha_composite(layer, (int(x - size * .25), 0))
        x += ww + size * .35
    return img.resize((w, h), Image.LANCZOS)


def make_glow():
    w, h = 960, 176
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    pts = [(x + 30, y + 28) for x, y in plate_points(w - 60, h - 56)]
    d.polygon(pts, fill=(255, 190, 60, 200))
    return img.filter(ImageFilter.GaussianBlur(26))


ASSETS = {}


def build():
    os.makedirs(OUT, exist_ok=True)
    main = [  # pulsanti principali 880x112 (visualizzati ~440x42..56)
        ("btn-arcade-mode", "ARCADE MODE", "red"),
        ("btn-versus-cpu", "VERSUS CPU", "blue"),
        ("btn-2-giocatori", "2 GIOCATORI", "purple"),
        ("btn-training", "TRAINING", "gold"),
        ("btn-cpu-vs-cpu", "CPU VS CPU", "steel"),
        ("btn-online-battle", "ONLINE BATTLE", "cyan"),
        ("btn-challenges", "CHALLENGES", "purple"),
        ("btn-options", "OPTIONS", "steel"),
        ("btn-exit", "EXIT", "darkred"),
    ]
    for name, label, pal in main:
        ASSETS[name] = make_plate(880, 112, pal, label)
    small = [  # pulsanti piccoli 440x104 (visualizzati ~190x45)
        ("btn-start", "START", "red"), ("btn-select", "SELECT", "blue"),
        ("btn-confirm", "CONFIRM", "gold"), ("btn-cancel", "CANCEL", "darkred"),
        ("btn-back", "BACK", "steel"), ("btn-next", "NEXT", "gold"),
        ("btn-previous", "PREVIOUS", "steel"),
    ]
    for name, label, pal in small:
        ASSETS[name] = make_plate(440, 104, pal, label, text_ratio=.72)
    # Placche vuote per testi dinamici (opzioni, MatchEnd, nomi stage).
    ASSETS["plate-main"] = make_plate(880, 112, "steel", None)
    ASSETS["plate-main-red"] = make_plate(880, 112, "red", None)
    ASSETS["plate-small"] = make_plate(440, 104, "steel", None)
    ASSETS["plate-wide"] = make_plate(1120, 128, "steel", None, decor=False)
    ASSETS["btn-glow"] = make_glow()
    ASSETS["arrow-right"] = make_arrow("right", "red")
    ASSETS["arrow-left"] = make_arrow("left", "blue")
    ASSETS["arrow-up"] = make_arrow("up", "gold")
    ASSETS["arrow-down"] = make_arrow("down", "gold")
    ASSETS["badge-new"] = make_badge("NEW", "gold", 300, 104)
    ASSETS["badge-locked"] = make_badge("LOCKED", "locked", 380, 104, lock=True)
    ASSETS["badge-in-arrivo"] = make_badge("IN ARRIVO", "darkred", 420, 104, lock=True)
    ASSETS["flame"] = make_flame_asset()
    ASSETS["bolt-cyan"] = make_bolt_asset((120, 220, 255))
    ASSETS["bolt-gold"] = make_bolt_asset((255, 205, 70))
    ASSETS["title-choose-hero"] = make_title(["CHOOSE", "YOUR", "HERO"])
    ASSETS["title-choose-stage"] = make_title(["CHOOSE", "YOUR", "STAGE"])
    for name, img in ASSETS.items():
        path = os.path.join(OUT, name + ".png")
        img.save(path, optimize=True)
        print(f"{name}.png {img.width}x{img.height} {os.path.getsize(path)}B")
    return ASSETS


# ---------------- Mockup locali 1280x720 (controllo sovrapposizioni) -------
def _bg():
    bg = Image.open(os.path.join(ROOT, "assets/stages/akihabara.jpg")).convert("RGBA")
    scale = max(1280 / bg.width, 720 / bg.height)
    bg = bg.resize((int(bg.width * scale), int(bg.height * scale)), Image.LANCZOS)
    bg = bg.crop(((bg.width - 1280) // 2, (bg.height - 720) // 2,
                  (bg.width - 1280) // 2 + 1280, (bg.height - 720) // 2 + 720))
    bg.alpha_composite(Image.new("RGBA", (1280, 720), (5, 5, 14, 150)))
    red = Image.new("RGBA", (640, 720), (160, 20, 20, 42))
    blue = Image.new("RGBA", (640, 720), (20, 70, 200, 42))
    bg.alpha_composite(red, (0, 0)); bg.alpha_composite(blue, (640, 0))
    return bg


def _paste(img, asset, cx, cy, w, h=None):
    a = ASSETS[asset]
    h = h or int(w * a.height / a.width)
    img.alpha_composite(a.resize((w, h), Image.LANCZOS), (int(cx - w / 2), int(cy - h / 2)))


def _portrait(img, path, cx, cy, w, h, flip=False, dark=False):
    p = Image.open(os.path.join(ROOT, path)).convert("RGBA")
    scale = max(w / p.width, h / p.height)
    p = p.resize((int(p.width * scale), int(p.height * scale)), Image.LANCZOS)
    p = p.crop(((p.width - w) // 2, 0, (p.width - w) // 2 + w, h))
    if flip:
        p = p.transpose(Image.FLIP_LEFT_RIGHT)
    if dark:
        p.alpha_composite(Image.new("RGBA", (w, h), (5, 5, 14, 165)))
    img.alpha_composite(p, (int(cx - w / 2), int(cy - h / 2)))


def _text(img, xy, s, size, color=(255, 255, 255), anchor="mm", path=FONT_BOLD_IT):
    ImageDraw.Draw(img).text(xy, s, font=font(path, size), fill=color + (255,),
                             anchor=anchor, stroke_width=3, stroke_fill=(0, 0, 0, 220))


def mockups(outdir):
    os.makedirs(outdir, exist_ok=True)
    # --- Menu principale (stesse coordinate di TitleScene) ---
    img = _bg()
    _paste(img, "bolt-cyan", 398, 108, 76, 133)
    _paste(img, "bolt-gold", 882, 102, 68, 119)
    _paste(img, "flame", 64, 652, 128, 175)
    _paste(img, "flame", 1216, 652, 128, 175)
    for cx, path, name, col, flip in [
            (172, "assets/portraits/sciascillo-v8.png", "sciascillo", (255, 60, 70), False),
            (1108, "assets/portraits/bass-v5.png", "Bass", (90, 190, 255), True)]:
        d = ImageDraw.Draw(img, "RGBA")
        d.rectangle([cx - 132, 196, cx + 132, 592], fill=(10, 10, 20, 225),
                    outline=col + (255,), width=4)
        _portrait(img, path, cx, 368, 248, 281, flip=flip)
        _paste(img, "plate-small", cx, 552, 248, 52)
        _text(img, (cx, 552), name, 27)
    _text(img, (640, 62), "AKIBA BRAWLERS", 58, path=FONT_BLACK_IT)
    _text(img, (640, 118), "ALPHA", 44, color=(255, 176, 32), path=FONT_BLACK_IT)
    labels = ["btn-arcade-mode", "btn-versus-cpu", "btn-2-giocatori", "btn-training",
              "btn-cpu-vs-cpu", "btn-online-battle", "btn-challenges", "btn-options",
              "btn-exit"]
    for i, name in enumerate(labels):
        y = 210 + i * 44
        if i == 0:
            _paste(img, "btn-glow", 640, y, 500, 66)
            _paste(img, "arrow-right", 372, y, 42, 32)
            _paste(img, "arrow-left", 908, y, 42, 32)
        _paste(img, name, 640, y, 452, 44)
        if name in ("btn-online-battle", "btn-challenges"):
            _paste(img, "badge-locked", 838, y, 136, 37)
    _paste(img, "plate-wide", 640, 606, 600, 46)
    _text(img, (640, 606), "Scala gli avversari sbloccati, finale mirror", 19,
          color=(220, 232, 245), path=FONT_BOLD)
    _text(img, (640, 652), "Difficoltà: < Normale >  •  M audio ON  •  F schermo intero",
          18, color=(255, 200, 90), path=FONT_BOLD)
    _text(img, (640, 688), "Invio conferma  •  frecce scegli  •  OPTIONS per difficoltà e audio",
          16, color=(180, 195, 215), path=FONT_BOLD)
    img.convert("RGB").save(os.path.join(outdir, "mockup-menu.png"))

    # --- Selezione personaggio (stesse coordinate di SelectScene) ---
    img = _bg()
    _paste(img, "title-choose-hero", 640, 62, 660, 115)
    _paste(img, "plate-wide", 640, 130, 430, 40)
    _text(img, (640, 130), "PLAYER 1 — Scegli il tuo lottatore", 19, path=FONT_BOLD)
    chars = [("sciascillo", "assets/portraits/sciascillo-v8.png", False),
             ("Bass", "assets/portraits/bass-v5.png", False),
             ("Zechs", "assets/portraits/zechs-v5.png", False),
             ("Momo Gunplagirl", "assets/portraits/momo-v7.png", True),
             ("Enigmimmo", "assets/portraits/enigmimmo-v7.png", True)]
    for side, (cx, idx, head, col) in enumerate(
            [(182, 0, "PLAYER 1", (255, 60, 70)), (1098, 2, "PLAYER 2 / CPU", (90, 190, 255))]):
        d = ImageDraw.Draw(img, "RGBA")
        d.rectangle([cx - 158, 152, cx + 158, 648], fill=(10, 10, 20, 228),
                    outline=col + (255,), width=4)
        _text(img, (cx, 176), head, 24, color=col)
        _portrait(img, chars[idx][1], cx, 352, 275, 312, flip=bool(side))
        _text(img, (cx, 528), chars[idx][0], 34, path=FONT_BLACK_IT)
        for j, (lab, frac) in enumerate([("VITA", .93), ("POTENZA", .93),
                                         ("VELOCITA'", .74), ("SALTO", .78)]):
            y = 560 + j * 23
            _text(img, (cx - 148, y), lab, 15, anchor="lm", path=FONT_BOLD)
            d.rectangle([cx - 52, y - 7, cx + 132, y + 7], fill=(30, 34, 46, 255),
                        outline=(120, 135, 160, 255), width=2)
            d.rectangle([cx - 50, y - 5, cx - 50 + 180 * frac, y + 5],
                        fill=(255, 190, 50, 255))
    for i, (name, path, locked) in enumerate(chars):
        row, col_i = (0, i) if i < 3 else (1, i - 3)
        x = 640 + (col_i - 1) * 178 if row == 0 else 640 + (col_i - .5) * 178
        y = 262 if row == 0 else 472
        d = ImageDraw.Draw(img, "RGBA")
        d.rectangle([x - 82, y - 98, x + 82, y + 98], fill=(10, 10, 20, 230),
                    outline=((255, 210, 31) if i == 0 else (90, 100, 120)) + (255,),
                    width=5 if i == 0 else 3)
        _portrait(img, path, x, y - 22, 148, 132, dark=locked)
        if locked:
            _paste(img, "badge-in-arrivo", x, y - 22, 150, 38)
        _text(img, (x, y + 66), name, 19 if len(name) < 12 else 16)
        if i == 0:
            _text(img, (x - 62, y - 112), "P1", 22, color=(255, 90, 105))
    _paste(img, "plate-wide", 640, 600, 540, 62)
    _text(img, (640, 588), "Speciale: Restauro del retrogame", 18, path=FONT_BOLD)
    _text(img, (640, 614), "Super: Referto chiuso", 18, color=(255, 210, 90), path=FONT_BOLD)
    _paste(img, "btn-back", 452, 684, 190, 44)
    _paste(img, "btn-confirm", 828, 684, 190, 44)
    _text(img, (640, 684), "Invio / Esc", 15, color=(190, 205, 225),
          path=FONT_BOLD)
    img.convert("RGB").save(os.path.join(outdir, "mockup-select.png"))

    # --- Selezione stage (stesse coordinate di StageSelectScene) ---
    img = _bg()
    _paste(img, "title-choose-stage", 640, 56, 620, 108)
    _paste(img, "plate-wide", 640, 124, 520, 40)
    _text(img, (640, 124), "sciascillo VS Zechs", 20, color=(255, 176, 32), path=FONT_BOLD)
    stages = [("Akihabara", "assets/stages/akihabara.jpg", False),
              ("Tempio Sensoji", "assets/stages/sensoji-asakusa.jpg", True),
              ("Dotonbori Ponte", "assets/stages/dotonbori-ponte.jpg", True),
              ("Kabukicho Gate", "assets/stages/kabukicho-gate.jpg", True),
              ("Den Den Town", "assets/stages/den-den-town.jpg", True),
              ("Mitaka", "assets/stages/mitaka.jpg", True),
              ("Odaiba - Diver City", "assets/stages/odaiba-new-2.jpg", True)]
    for i, (name, path, locked) in enumerate(stages):
        row, col_i = divmod(i, 4)
        x = 175 + col_i * 310 if row == 0 else 330 + col_i * 310
        y = 258 + row * 216
        d = ImageDraw.Draw(img, "RGBA")
        d.rectangle([x - 146, y - 98, x + 146, y + 98], fill=(10, 10, 20, 235),
                    outline=((255, 210, 31) if i == 0 else (70, 80, 100)) + (255,),
                    width=5 if i == 0 else 3)
        _portrait(img, path, x, y - 34, 268, 136, dark=locked)
        if locked:
            _paste(img, "badge-in-arrivo", x, y - 34, 190, 47)
        _paste(img, "plate-small", x, y + 52, 252, 38)
        _text(img, (x, y + 52), name, 19 if len(name) < 16 else 16)
        _text(img, (x, y + 84), "BLOCCATO - IN ARRIVO" if locked else "AKIHABARA - TOKYO",
              13, color=(150, 160, 180), path=FONT_BOLD)
    _paste(img, "btn-back", 452, 676, 190, 44)
    _paste(img, "btn-confirm", 828, 676, 190, 44)
    _text(img, (640, 676), "Solo Akihabara per ora", 15, color=(190, 205, 225),
          path=FONT_BOLD)
    img.convert("RGB").save(os.path.join(outdir, "mockup-stage.png"))
    print("mockup:", os.path.join(outdir, "mockup-menu.png"),
          os.path.join(outdir, "mockup-select.png"),
          os.path.join(outdir, "mockup-stage.png"))


if __name__ == "__main__":
    build()
    if "--mockup" in sys.argv:
        i = sys.argv.index("--mockup")
        mockups(sys.argv[i + 1] if i + 1 < len(sys.argv) else "/tmp")
