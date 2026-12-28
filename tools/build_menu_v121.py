#!/usr/bin/env python3
"""Bottoni menu centrali v1.2.1.

Le scritte grandi fornite da Francesco (assets/menu/btn-*.webp, ritagli
dalla sua sheet) vengono migliorate e montate su placche larghe colorate
come nel mockup approvato: una colonna centrale, righe compatte, testo
leggibile. 2 GIOCATORI / CPU VS CPU riusano le placche già in repo.
Genera anche l'intro WebP leggera per il Boot essenziale.
"""
from pathlib import Path
from PIL import Image, ImageEnhance, ImageFilter, ImageOps

ROOT = Path(__file__).resolve().parents[1]
MENU = ROOT / "assets" / "menu"

# nome uscita -> (scritta fornita o placca esistente, colore placca)
BUTTONS = {
    "btn-main-arcade": ("btn-arcade-mode.webp", (198, 38, 24)),
    "btn-main-versus-cpu": ("btn-versus-mode.webp", (28, 84, 190)),
    "btn-main-training": ("btn-training.webp", (198, 132, 18)),
    "btn-main-2-giocatori": ("btn-2-giocatori.png", None),
    "btn-main-cpu-vs-cpu": ("btn-cpu-vs-cpu.png", None),
    "btn-main-online": ("btn-online-battle.webp", (18, 112, 138)),
    "btn-main-challenges": ("btn-challenges.webp", (138, 72, 34)),
    "btn-main-options": ("btn-options.webp", (92, 108, 124)),
    "btn-main-exit": ("btn-exit-game.webp", (178, 26, 38)),
}


def enhance(im: Image.Image) -> Image.Image:
    im = ImageEnhance.Color(im).enhance(1.08)
    im = ImageEnhance.Contrast(im).enhance(1.05)
    return im.filter(ImageFilter.UnsharpMask(radius=2, percent=85, threshold=2))


def recolor_plate(color) -> Image.Image:
    plate = Image.open(MENU / "plate-main.webp").convert("RGBA").resize((880, 84))
    gray = ImageOps.grayscale(plate)
    mid = tuple(min(255, c + 72) for c in color)
    tint = ImageOps.colorize(gray, black=(8, 8, 14), white=color, mid=mid).convert("RGBA")
    tint.putalpha(plate.getchannel("A"))
    return enhance(tint)


def build_button(source: str, color) -> Image.Image:
    canvas = Image.new("RGBA", (880, 128), (0, 0, 0, 0))
    if color is None:  # placca già completa con scritta
        plate = Image.open(MENU / source).convert("RGBA").resize((880, 112))
        canvas.alpha_composite(enhance(plate), (0, 8))
        return canvas
    canvas.alpha_composite(recolor_plate(color), (0, 22))
    art = Image.open(MENU / source).convert("RGBA")
    # Scritta fornita allargata alla placca: leggibile in colonna centrale.
    art = art.resize((520, 124), Image.LANCZOS)
    canvas.alpha_composite(enhance(art), ((880 - art.width) // 2, (128 - art.height) // 2))
    return canvas


def main() -> None:
    for out, (source, color) in BUTTONS.items():
        img = build_button(source, color)
        path = MENU / f"{out}.webp"
        img.save(path, "WEBP", quality=84, method=6)
        print(path.relative_to(ROOT), img.size, path.stat().st_size)
    intro = Image.open(ROOT / "assets" / "intro-aislop-v2.png").convert("RGB")
    intro_path = ROOT / "assets" / "intro-aislop-v2.webp"
    intro.save(intro_path, "WEBP", quality=82, method=6)
    print(intro_path.relative_to(ROOT), intro.size, intro_path.stat().st_size)


if __name__ == "__main__":
    main()
