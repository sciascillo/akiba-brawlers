#!/usr/bin/env python3
"""Screenshot locale menu v1.2.1: composito 1280x720 con gli stessi
asset e coordinate di TitleScene (hero ai lati, logo centrale, una
colonna verticale di 9 bottoni forniti/migliorati)."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT.parent / "your_files" / "akiba-alpha-menu-v121-screenshot.png"
FONT = "/usr/share/fonts/truetype/liberation/LiberationSans-BoldItalic.ttf"
SANS = "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf"
BUTTONS = ["arcade", "versus-cpu", "training", "2-giocatori", "cpu-vs-cpu",
           "online", "challenges", "options", "exit"]


def main() -> None:
    img = Image.open(ROOT / "assets/menu/menu-bg.webp").convert("RGBA").resize((1280, 720))
    shade = Image.new("RGBA", (1280, 720), (5, 5, 12, 20))
    img.alpha_composite(shade)
    for name, cx, flip in [("sciascillo", 185, False), ("bass", 1095, True)]:
        hero = Image.open(ROOT / f"assets/hero/{name}.webp").convert("RGBA")
        hero.thumbnail((340, 560), Image.LANCZOS)
        if flip:
            hero = hero.transpose(Image.FLIP_LEFT_RIGHT)
        img.alpha_composite(hero, (cx - hero.width // 2, 430 - hero.height // 2))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([945, 11, 1245, 49], 4, fill=(5, 5, 12, 225), outline=(58, 74, 99), width=2)
    d.text((1095, 30), "PLAYER 1: PRESS START", font=ImageFont.truetype(FONT, 16),
           anchor="mm", fill="white")
    for txt, y, color, size in [("AKIBA", 46, (255, 106, 31), 62),
                                ("BRAWLERS", 104, (255, 217, 217), 58),
                                ("ALPHA", 158, (79, 195, 255), 52)]:
        d.text((640, y), txt, font=ImageFont.truetype(FONT, size), anchor="mm",
               fill=color, stroke_width=8, stroke_fill=(22, 5, 16))
    for i, name in enumerate(BUTTONS):
        y = 252 + i * 43
        if i == 0:  # selezionato: bagliore
            glow = Image.new("RGBA", (1280, 720), (0, 0, 0, 0))
            ImageDraw.Draw(glow).rounded_rectangle(
                [640 - 237, y - 26, 640 + 237, y + 26], 12,
                fill=(255, 176, 32, 56), outline=(255, 210, 31, 220), width=2)
            img.alpha_composite(glow); d = ImageDraw.Draw(img)
        btn = Image.open(ROOT / f"assets/menu/btn-main-{name}.webp").convert("RGBA")
        btn = btn.resize((440, 64), Image.LANCZOS)
        img.alpha_composite(btn, (640 - 220, y - 32))
        if name in ("online", "challenges"):
            d.rounded_rectangle([640 + 168, y - 34, 640 + 246, y - 12], 5,
                                fill=(20, 20, 28), outline=(255, 210, 31), width=2)
            d.text((640 + 207, y - 23), "LOCKED", font=ImageFont.truetype(FONT, 13),
                   anchor="mm", fill=(255, 210, 31))
        if i == 0:
            d.text((640 - 250, y), "▶", font=ImageFont.truetype(FONT, 28),
                   anchor="mm", fill=(255, 210, 31), stroke_width=3, stroke_fill="black")
            d.text((640 + 250, y), "◀", font=ImageFont.truetype(FONT, 28),
                   anchor="mm", fill=(255, 210, 31), stroke_width=3, stroke_fill="black")
    d.rounded_rectangle([260, 634, 1020, 670], 8, fill=(20, 20, 28, 235),
                        outline=(90, 26, 36), width=2)
    d.text((640, 652), "Scala gli avversari sbloccati, finale mirror",
           font=ImageFont.truetype(SANS, 18), anchor="mm", fill=(220, 232, 245))
    d.rectangle([0, 676, 1280, 720], fill=(5, 5, 12, 235))
    d.text((24, 698), "Difficoltà: Q ◀ Normale ▶ E   •   M audio ON",
           font=ImageFont.truetype(SANS, 16), anchor="lm", fill=(255, 176, 32))
    d.text((1256, 698), "○/Invio conferma  •  frecce scegli  •  M audio  •  F schermo intero",
           font=ImageFont.truetype(SANS, 16), anchor="rm", fill=(159, 176, 195))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    img.convert("RGB").save(OUT)
    print(OUT, OUT.stat().st_size)


if __name__ == "__main__":
    main()
