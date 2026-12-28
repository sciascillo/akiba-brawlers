#!/usr/bin/env python3
"""Ricostruisce le sheet complete dei personaggi di Akiba Brawlers Alpha.

Sorgenti (frame veri di Francesco, palette normale + mirror):
    assets/sprites.webp        + assets/atlas.json
    assets/sprites-mirror.webp + assets/atlas-mirror.json
    formato atlas: { "<id>_<indice>": [x, y, w, h, ax] }  (ax = ancora piedi)

Uscite (una sheet per personaggio e palette, frame con nomi semantici):
    assets/sheets/<id>.webp         + assets/sheets/<id>.json
    assets/sheets/<id>-mirror.webp  + assets/sheets/<id>-mirror.json
    formato atlas: { "<anim>_<i>": [x, y, w, h, ax] }

Ogni personaggio ha le stesse 31 animazioni (99 frame): idle/respiro,
walk avanti, walkback indietro (sequenza distinta, lean all'indietro),
jump salita/apice/discesa, crouch, land, dash, backdash, punch, punch2,
punch3, cpunch, cpunch2, kick, kick2, finisher, sweep, lowfinisher,
dashkick, retreatpunch, airpunch, airkick, throw, special, super
(distinta e amplificata), block, hurt, dizzy, ko (a terra per tutti:
negli atlas originali il frame ko di Bass/Zechs/Momo/Enigmimmo era
vuoto/trasparente), win, taunt.

Le pose base sono i frame veri; i frame mancanti/intermedi sono derivati
a codice con trasformazioni piccole (scala/lean/offset) ancorate ai piedi
(ancora ax, fondo frame = suolo): identità/colori invariati, niente frame
vuoti, hitbox di gioco invariate (la scala sprite in data.js non cambia).

Uso:  python3 tools/build_sheets.py [--contact-dir DIR]
Le contact sheet etichettate per la verifica visiva vanno in DIR
(default /tmp/akiba-sheets-contact).
"""
import argparse
import hashlib
import json
import math
import os
import sys

from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHEET_W = 2048
PAD = 2

# Pose base per personaggio: indici nei frame originali dell'atlas.
# (Verificate visivamente sulle contact sheet dei frame sorgente.)
POSES = {
    "sciascillo": dict(
        idle=[0, 1, 2, 3, 4, 6], walk=[8, 9, 10, 11], crouch=[12, 13],
        jump=[14], punch=[17, 15, 16], punchAlt=[22], cpunch=[18],
        kick=[19, 20, 21], kickAlt=[21], sweep=[19], special=[23, 24],
        block=[26], hurt=[27], ko=[28], win=[5], winJump=[25],
        taunt=[5], grab=[23]),
    "bass": dict(
        idle=[0, 1, 2, 3, 4, 5], walk=[8, 9, 10, 11, 12], crouch=[13, 14, 15],
        jump=[17, 18], punch=[19, 20], punchAlt=[20], cpunch=[21, 22],
        kick=[23, 24, 25, 26], kickAlt=[30], sweep=[29], special=[27, 28],
        block=[31], hurt=[32, 33], ko=[], win=[27], winJump=[17],
        taunt=[28], grab=[28]),
    "zechs": dict(
        idle=[0, 1, 2, 3, 4, 5], walk=[8, 9, 10, 11, 12, 13],
        crouch=[14, 15, 16], jump=[19, 20, 21], punch=[22, 23, 24],
        punchAlt=[24], cpunch=[25], kick=[27, 28, 29], kickAlt=[29],
        sweep=[26], special=[30, 31, 32], block=[33], hurt=[34, 35],
        ko=[], win=[30], winJump=[19], taunt=[31], grab=[30]),
    "momo": dict(
        idle=[0, 1, 2, 3, 4, 5], walk=[7, 8], crouch=[9, 10],
        jump=[11, 12], punch=[14, 15], punchAlt=[15], cpunch=[16],
        kick=[17, 18, 19], kickAlt=[19], sweep=[13], special=[20],
        block=[21, 22], hurt=[23, 24], ko=[], win=[20], winJump=[11],
        taunt=[20], grab=[21]),
    "enigmimmo": dict(
        idle=[0, 1, 2, 3, 4, 5], walk=[8, 9, 10, 11, 12], crouch=[13, 14, 15],
        jump=[17, 18], punch=[19, 20], punchAlt=[20], cpunch=[21, 22],
        kick=[23, 24, 25, 26], kickAlt=[30], sweep=[29], special=[27, 28],
        block=[31], hurt=[32, 33], ko=[], win=[27], winJump=[17],
        taunt=[28], grab=[28]),
}


def P(pose, idx=0, **tf):
    """Specifica frame: posa base (indice ciclico, -1 = ultima) + transform.
    tf: dx/dy offset px, sx/sy scala, rot gradi (positivo = lean in avanti,
    personaggio rivolto a destra), lift = px di vuoto sotto i piedi."""
    return (pose, idx, tf)


# Sequenze uniformi per tutti i personaggi: nome -> frame dedicati.
# I conteggi devono coincidere con ANIM_SEQUENCES in src/data.js
# (tests/sheets.test.mjs verifica nomi/conteggi contro gli atlas generati).
SEQUENCES = {
    "idle": [P("idle", i) for i in range(6)],
    # Camminata in avanti: lean in avanti, bob alternato.
    "walk": [P("walk", i, rot=(2, 3, 4, 3, 2, 4)[i], dy=(0, -3, -1, -4, 0, -2)[i],
               sy=(0.99, 1.01, 1.0, 1.02, 0.98, 1.01)[i],
               sx=(1.01, 0.99, 1.0, 0.98, 1.02, 0.99)[i])
             for i in range(6)],
    # Camminata indietro DISTINTA: sequenza inversa, lean all'indietro,
    # passo più raccolto (sx<1) e spostato indietro.
    "walkback": [P("walk", -1 - i, rot=(-4, -5, -6, -5, -4, -6)[i],
                   dx=(-2, -3, -4, -3, -2, -4)[i], dy=(0, -2, -1, -3, 0, -2)[i],
                   sx=(0.98, 0.97, 0.96, 0.97, 0.99, 0.96)[i],
                   sy=(0.98, 1.0, 0.99, 1.01, 0.97, 1.0)[i])
                 for i in range(6)],
    # Salto: salita allungata / apice / discesa inclinata in avanti.
    "jump": [P("jump", 0, sy=1.05, sx=0.96, rot=-3, lift=2),
             P("jump", 1),
             P("jump", -1, sy=0.97, sx=1.03, rot=5)],
    "crouch": [P("crouch", 0, sy=0.98), P("crouch", 1), P("crouch", -1, sy=0.95, sx=1.02)],
    "land": [P("crouch", 0, sy=0.90, sx=1.08)],
    "dash": [P("walk", 0, rot=11, sx=1.09, sy=0.96, lift=3),
             P("walk", 1, rot=13, sx=1.11, sy=0.95, lift=5)],
    "backdash": [P("walk", 0, rot=-11, sx=1.07, sy=0.97, lift=3),
                 P("idle", 0, rot=-13, sx=1.05, sy=0.98, lift=5)],
    "punch": [P("punch", 0, rot=-2), P("punch", 1, sx=1.04, rot=3, dx=3),
              P("punch", -1, sx=0.99, rot=1, dx=-1)],
    # Combo: ogni anello ha sequenza propria (pose in ordine diverso e/o
    # intermedi con stretch/lean/offset), non un alias del colpo base.
    "punch2": [P("punch", -1, rot=-4, dx=-3), P("punch", 0, sx=1.05, rot=4, dx=4),
               P("punchAlt", 0, sx=1.08, rot=6, dx=6)],
    "punch3": [P("punch", 0, sy=0.93, sx=1.04, rot=-3),
               P("punch", 1, sx=1.06, rot=4, dx=4),
               P("punchAlt", 0, sx=1.12, rot=8, dx=8),
               P("punchAlt", 0, sx=1.03, rot=3, dx=2)],
    "cpunch": [P("crouch", 0, sy=0.95, rot=-2), P("cpunch", 0, sx=1.05, rot=4, dx=3),
               P("cpunch", -1, sx=0.99, rot=1)],
    "cpunch2": [P("cpunch", -1, rot=-3, dx=-3), P("cpunch", 0, sx=1.09, rot=6, dx=5),
                P("crouch", 0, sy=0.92, sx=1.03)],
    "kick": [P("kick", 0, rot=-2), P("kick", 1, sx=1.03, rot=3, dx=2),
             P("kick", 2, sx=1.05, rot=5, dx=4), P("kick", -1, sx=0.99, rot=1)],
    "kick2": [P("kick", -1, rot=-3, dx=-2), P("kickAlt", 0, sx=1.07, rot=5, dx=5),
              P("kick", 0, sx=0.98, rot=-1)],
    "finisher": [P("crouch", 0, sy=0.92, sx=1.05),
                 P("kickAlt", 0, sx=1.10, sy=1.04, rot=7, dx=6),
                 P("kickAlt", 0, sx=1.13, sy=1.05, rot=9, dx=8)],
    "sweep": [P("crouch", 0, sy=0.92, sx=1.04, rot=2), P("sweep", 0, sx=1.08, rot=4, dx=4),
              P("sweep", 0, sx=1.02, rot=-2)],
    "lowfinisher": [P("sweep", 0, sy=0.94, rot=-3),
                    P("sweep", 0, sx=1.14, rot=7, dx=7),
                    P("cpunch", 0, sx=1.05, rot=3, dx=3)],
    "dashkick": [P("walk", 0, rot=10, sx=1.08, lift=4),
                 P("kickAlt", 0, rot=12, sx=1.10, lift=6),
                 P("kick", 0, rot=6)],
    "retreatpunch": [P("punch", 0, rot=-6, dx=-5),
                     P("punch", -1, rot=-4, sx=1.05, dx=-3),
                     P("idle", 0, rot=-5, dx=-6)],
    "airpunch": [P("jump", 1, rot=-2), P("punch", -1, rot=6, sx=1.06, lift=3),
                 P("punch", 0, rot=3)],
    "airkick": [P("jump", 1, rot=-4, sy=1.02, lift=2), P("kickAlt", 0, rot=8, sx=1.07, lift=3),
                P("kick", 0, rot=4)],
    "throw": [P("grab", 0, rot=6, sx=1.04, dx=6),
              P("grab", 0, rot=-6, sx=0.98, dx=-4),
              P("kickAlt", 0, rot=10, sx=1.08, dx=8)],
    "special": [P("special", 0, sy=0.95, rot=-2),
                P("special", -1, sx=1.05, rot=4, dx=3),
                P("special", -1, sx=1.01, rot=1)],
    # Super distinta dalla speciale: carica raccolta + posa amplificata.
    "super": [P("crouch", 0, sy=0.89, sx=1.07),
              P("special", 0, sx=1.08, sy=1.06, rot=-4),
              P("special", -1, sx=1.14, sy=1.10, rot=7, dx=7),
              P("special", -1, sx=1.18, sy=1.12, rot=9, dx=10)],
    "block": [P("block", 0, rot=-3, sy=0.98),
              P("block", -1, rot=-6, sx=1.03, sy=0.95, dx=-3)],
    "hurt": [P("hurt", 0, rot=-7, dx=-4), P("hurt", -1, rot=-3, dx=-2)],
    # Stordito: oscillazione laterale (le stelline le disegna FightScene).
    "dizzy": [P("hurt", 0, rot=-8, dx=-3), P("hurt", -1, rot=5, sy=0.97),
              P("hurt", 0, rot=8, dx=3), P("hurt", -1, rot=-5, sy=0.97)],
    # KO a terra per tutti: caduta all'indietro in 3 tempi. L'ultimo frame
    # usa il ko vero se esiste (sciascillo), altrimenti hurt ruotato a terra.
    "ko": [P("hurt", -1, rot=-52, sx=0.97),
           P("hurt", -1, rot=-76, sx=0.95, sy=0.96),
           P("koFinal", 0)],
    "win": [P("win", 0), P("win", 0, sy=1.03, lift=9),
            P("winJump", 0, lift=14)],
    "taunt": [P("taunt", 0, rot=-2, dx=-2),
              P("taunt", 0, rot=4, sx=1.04, dx=4),
              P("taunt", 0, rot=-4, lift=3)],
}

EXPECTED_FRAMES = sum(len(v) for v in SEQUENCES.values())


def load_source(mirror):
    img = Image.open(os.path.join(
        ROOT, "assets", "sprites-mirror.webp" if mirror else "sprites.webp")
    ).convert("RGBA")
    with open(os.path.join(
            ROOT, "assets", "atlas-mirror.json" if mirror else "atlas.json")) as fh:
        atlas = json.load(fh)
    return img, atlas


def base_frame(img, atlas, char_id, index):
    x, y, w, h, ax = atlas[f"{char_id}_{index}"]
    frame = img.crop((x, y, x + w, y + h))
    if frame.getchannel("A").getbbox() is None:
        raise ValueError(f"frame sorgente vuoto: {char_id}_{index}")
    return frame, float(ax)


def derive(frame, ax, tf):
    """Applica scala/rotazione ancorate ai piedi (ax, fondo) + offset.

    Ritorna (immagine ritagliata sul bbox alpha, ax nel nuovo frame).
    Il fondo del bbox resta il suolo: in gioco l'origine e' (ax/w, 1),
    quindi i piedi non si spostano; `lift` aggiunge vuoto sotto i piedi
    per i frame in aria/salto di vittoria.
    """
    dx = tf.get("dx", 0)
    sx = tf.get("sx", 1.0)
    sy = tf.get("sy", 1.0)
    rot = tf.get("rot", 0)
    lift = tf.get("lift", 0) - min(0, tf.get("dy", 0))  # dy<0 solleva
    w, h = frame.size
    # Tela con margine: ancora piedi in (ax+margin, h+margin).
    margin = 90
    canvas = Image.new("RGBA", (w + 2 * margin, h + 2 * margin), (0, 0, 0, 0))
    canvas.alpha_composite(frame, (margin, margin))
    anchor = (margin + ax, margin + h)
    if sx != 1.0 or sy != 1.0:
        nw, nh = max(1, round(canvas.width * sx)), max(1, round(canvas.height * sy))
        scaled = canvas.resize((nw, nh), Image.LANCZOS)
        # Riporta l'ancora nella posizione originale.
        canvas = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
        canvas.alpha_composite(scaled, (round(anchor[0] - anchor[0] * sx),
                                        round(anchor[1] - anchor[1] * sy)))
    if rot:
        # PIL ruota in senso antiorario: lean in avanti (destra) = -rot.
        canvas = canvas.rotate(-rot, resample=Image.BICUBIC, center=anchor)
    if dx:
        shifted = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
        shifted.alpha_composite(canvas, (dx, 0))
        canvas = shifted
    bbox = canvas.getchannel("A").getbbox()
    if bbox is None:
        raise ValueError("frame derivato vuoto")
    out = canvas.crop(bbox)
    new_ax = anchor[0] + dx - bbox[0]
    if lift:
        lifted = Image.new("RGBA", (out.width, out.height + lift), (0, 0, 0, 0))
        lifted.alpha_composite(out, (0, 0))
        out = lifted
    return out, round(new_ax, 1)


# Animazioni non d'attacco: il centroide deve restare ancorato, altrimenti
# il corpo lurchia frame a frame (Zechs walk/walkback: centroide-ax con
# escursione 14-17px sheet, ~26px in gioco: "si gira" indietreggiando;
# Momo 11-13px, KO sciascillo 57px). Gli attacchi NON si stabilizzano:
# li' l'estensione in avanti e' voluta.
STABILIZE_ANIMS = {"idle", "walk", "walkback", "crouch", "dash",
                   "backdash", "block", "hurt", "jump", "ko"}


def _centroid_x(im):
    alpha = im.getchannel("A")
    w, h = im.size
    px = alpha.load()
    total = count = 0
    for yy in range(h):
        for xx in range(w):
            if px[xx, yy] > 16:
                total += xx
                count += 1
    return total / max(1, count)


def stabilize_anchors(frames):
    """Sposta ax (solo metadato atlas, pixel intatti) cosi' che
    centroide-ax sia costante (= mediana) dentro ogni animazione
    stabilizzata: niente salti laterali del corpo tra frame."""
    by_anim = {}
    for i, (name, im, ax) in enumerate(frames):
        anim = name.rsplit("_", 1)[0]
        if anim in STABILIZE_ANIMS:
            by_anim.setdefault(anim, []).append(i)
    out = list(frames)
    for anim, idxs in by_anim.items():
        offsets = [_centroid_x(frames[i][1]) - frames[i][2] for i in idxs]
        median = sorted(offsets)[len(offsets) // 2]
        for i, off in zip(idxs, offsets):
            name, im, ax = frames[i]
            new_ax = round((ax + (off - median)) * 2) / 2
            new_ax = max(0.0, min(float(im.width), new_ax))
            out[i] = (name, im, new_ax)
    return out


def build_char(img, atlas, char_id):
    poses = POSES[char_id]
    frames = []  # (nome, immagine, ax)
    for anim, specs in SEQUENCES.items():
        for i, (pose, idx, tf) in enumerate(specs):
            if pose == "koFinal":
                if poses["ko"]:
                    src, ax = base_frame(img, atlas, char_id, poses["ko"][0])
                    out, new_ax = derive(src, ax, {})
                else:
                    src, ax = base_frame(img, atlas, char_id, poses["hurt"][-1])
                    out, new_ax = derive(src, ax, dict(rot=-86, sx=0.94, sy=0.92))
            else:
                indexes = poses[pose]
                src, ax = base_frame(img, atlas, char_id, indexes[idx % len(indexes)])
                out, new_ax = derive(src, ax, tf)
            frames.append((f"{anim}_{i}", out, new_ax))
    return stabilize_anchors(frames)


def pack(frames):
    """Shelf packing larghezza 2048, frame alti prima (meno spreco/VRAM).
    L'ordine leggibile per animazione sta nelle contact sheet."""
    x = y = PAD
    shelf_h = 0
    placed = {}
    for name, im, ax in sorted(frames, key=lambda f: (-f[1].height, f[0])):
        if x + im.width + PAD > SHEET_W:
            x = PAD
            y += shelf_h + PAD
            shelf_h = 0
        placed[name] = [x, y, im.width, im.height, ax]
        x += im.width + PAD
        shelf_h = max(shelf_h, im.height)
    sheet = Image.new("RGBA", (SHEET_W, y + shelf_h + PAD), (0, 0, 0, 0))
    for name, im, _ax in frames:
        px, py = placed[name][0], placed[name][1]
        sheet.alpha_composite(im, (px, py))
    return sheet, placed


def validate(char_id, frames, sheet, atlas):
    assert len(frames) == EXPECTED_FRAMES, (char_id, len(frames))
    hashes = {}
    for name, im, ax in frames:
        bbox = im.getchannel("A").getbbox()
        assert bbox is not None, f"{char_id} {name}: frame vuoto"
        nz = sum(im.getchannel("A").histogram()[17:])
        assert nz > 800, f"{char_id} {name}: quasi vuoto ({nz}px)"
        # Piedi al suolo: vuoto sotto il bbox solo per lift dichiarato (<=14).
        bottom_gap = im.height - bbox[3]
        assert bottom_gap <= 14, f"{char_id} {name}: piedi sospesi {bottom_gap}px"
        assert 0 <= ax <= im.width, f"{char_id} {name}: ax {ax} fuori frame"
        assert im.width <= 280 and im.height <= 220, f"{char_id} {name}: {im.size}"
        digest = hashlib.md5(im.tobytes()).hexdigest()
        hashes.setdefault(digest, []).append(name)
        x, y, w, h, _ = atlas[name]
        assert x + w <= sheet.width and y + h <= sheet.height, name
    dupes = [v for v in hashes.values() if len(v) > 1]
    return dupes


def contact_sheet(char_id, frames, path):
    """Contact sheet etichettata: una riga per animazione, piedi allineati."""
    label_w, cell_h, scale = 150, 150, 0.72
    rows = []
    by_anim = {}
    for name, im, ax in frames:
        by_anim.setdefault(name.rsplit("_", 1)[0], []).append((name, im, ax))
    width = label_w
    for anim in SEQUENCES:
        row_w = label_w + sum(int(im.width * scale) + 8 for _n, im, _a in by_anim[anim])
        width = max(width, row_w)
        rows.append(anim)
    sheet = Image.new("RGB", (width, cell_h * len(rows) + 34), (32, 32, 42))
    draw = ImageDraw.Draw(sheet)
    draw.text((10, 8), f"{char_id} — {len(frames)} frame, {len(rows)} animazioni",
              fill=(255, 255, 120))
    for r, anim in enumerate(rows):
        cy = 34 + r * cell_h
        draw.text((10, cy + 8), anim, fill=(255, 210, 60))
        draw.line([(label_w, cy + cell_h - 18), (width, cy + cell_h - 18)],
                  fill=(255, 80, 80))
        cx = label_w
        for name, im, ax in by_anim[anim]:
            thumb = im.resize((max(1, int(im.width * scale)),
                               max(1, int(im.height * scale))), Image.LANCZOS)
            sheet.paste(thumb, (cx, cy + cell_h - 18 - thumb.height), thumb)
            # Segno ancora piedi.
            draw.line([(cx + ax * scale, cy + cell_h - 18),
                       (cx + ax * scale, cy + cell_h - 8)], fill=(80, 255, 120))
            draw.text((cx + 2, cy + 4), name.rsplit("_", 1)[1], fill=(180, 220, 255))
            cx += thumb.width + 8
    sheet.save(path)
    return path


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--contact-dir", default="/tmp/akiba-sheets-contact")
    args = ap.parse_args()
    os.makedirs(os.path.join(ROOT, "assets", "sheets"), exist_ok=True)
    os.makedirs(args.contact_dir, exist_ok=True)
    print(f"animazioni={len(SEQUENCES)} frame/personaggio={EXPECTED_FRAMES}")
    for mirror in (False, True):
        img, atlas = load_source(mirror)
        suffix = "-mirror" if mirror else ""
        for char_id in POSES:
            frames = build_char(img, atlas, char_id)
            sheet, placed = pack(frames)
            dupes = validate(char_id, frames, sheet, placed)
            webp = os.path.join(ROOT, "assets", "sheets", f"{char_id}{suffix}.webp")
            js = os.path.join(ROOT, "assets", "sheets", f"{char_id}{suffix}.json")
            sheet.save(webp, quality=85, method=4)  # method=6: 20x piu' lento, -1% peso
            with open(js, "w") as fh:
                json.dump(placed, fh, separators=(",", ":"), sort_keys=True)
                fh.write("\n")
            contact = contact_sheet(
                char_id + suffix, frames,
                os.path.join(args.contact_dir, f"contact-{char_id}{suffix}.png"))
            # Riapri la webp salvata: ogni frame dell'atlas deve essere pieno.
            reopened = Image.open(webp).convert("RGBA")
            assert reopened.size == sheet.size
            for name, (x, y, w, h, _ax) in placed.items():
                crop = reopened.crop((x, y, x + w, y + h))
                nz = sum(crop.getchannel("A").histogram()[17:])
                assert nz > 800, f"{webp} {name}: vuoto dopo salvataggio"
            print(f"{char_id}{suffix}: sheet {sheet.width}x{sheet.height} "
                  f"{os.path.getsize(webp) // 1024}KB atlas {os.path.getsize(js) // 1024}KB "
                  f"frame={len(frames)} duplicati={dupes or 'nessuno'} contact={contact}")
    print("OK sheet complete generate e validate")


if __name__ == "__main__":
    sys.exit(main())
