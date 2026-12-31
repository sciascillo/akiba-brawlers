#!/usr/bin/env python3
"""Isola gli elementi UI v2 dalle sheet di Francesco (trasparenti).
Ogni elemento: ritaglio preciso, pulizia alpha, trim. Nomi/numeri dei
concept (RYUJI/KAZUMA/99/12) coperti con patch del colore del pannello,
il testo vero va sopra a codice col font Akiba Brawlers.
Output: assets/v2/*.png + contact sheet di verifica su scacchiera."""
from PIL import Image, ImageDraw, ImageFont
import os

SRC = os.path.expanduser("~/workspace/user/media_library/image/")
OUT = os.path.join(os.path.dirname(__file__), "..", "assets", "v2")
os.makedirs(OUT, exist_ok=True)

S1 = "immagine-d1ad52c0.png"  # elementi base
S2 = "immagine-e6c9aebf.png"  # HUD & combat
S3 = "immagine-3ab23ec1.png"  # menu & navigazione
S4 = "immagine-29e59734.png"  # selezione & statistiche

# nome -> (sheet, box, patch) patch=[(x0,y0,x1,y1,colore)] coordinate relative
E = {
 # sheet 1
 "placca-menu": (S1,(30,40,412,154),[(88,30,296,86,(34,40,52,255))]),
 "placca-selezionata": (S1,(414,25,808,167),[(108,44,292,100,(146,48,6,255))]),
 "bottoncino": (S1,(820,61,1046,133),[(42,20,188,56,(14,70,136,255))]),
 "badge": (S1,(1061,61,1248,133),[(38,20,152,56,(16,104,54,255))]),
 "barra-vita": (S1,(29,208,629,268),[]),
 "barra-super": (S1,(650,185,1249,272),[]),
 "barra-stun": (S1,(29,317,629,376),[]),
 "barra-guard": (S1,(650,317,1250,376),[]),
 "cornice-ritratto": (S1,(35,423,313,622),[]),
 "timer": (S1,(363,421,569,630),[(62,78,144,150,(52,26,12,255))]),
 "volto-p1": (S1,(611,424,804,620),[]),
 "volto-p2": (S1,(818,424,1012,620),[]),
 "freccia-dx": (S1,(1054,567,1147,637),[]),
 "freccia-sx": (S1,(1163,567,1255,638),[]),
 "round1": (S1,(33,674,270,758),[]),
 "fight": (S1,(277,652,533,789),[]),
 "ko": (S1,(544,675,772,776),[]),
 "you-win": (S1,(787,667,1042,758),[]),
 "stella": (S1,(1065,683,1139,754),[]),
 "medaglia": (S1,(1169,683,1245,758),[]),
 # sheet 2
 "health-p1": (S2,(38,66,584,184),[(104,76,190,102,(110,14,20,255))]),
 "health-p2": (S2,(696,66,1241,184),[(315,66,488,112,(12,48,104,255))]),
 "combo-hits": (S2,(61,205,427,383),[(18,42,150,150,(10,10,18,0))]),
 "round2": (S2,(472,223,854,352),[]),
 "round3": (S2,(856,223,1239,352),[]),
 "final-round": (S2,(35,395,461,531),[]),
 "time-over": (S2,(475,382,839,530),[]),
 "double-ko": (S2,(845,376,1242,516),[]),
 "stun-piccola": (S2,(52,567,330,632),[]),
 "guard-piccola": (S2,(356,567,628,632),[]),
 "danger": (S2,(671,548,929,647),[]),
 "perfect": (S2,(521,665,644,774),[]),
 "super-max": (S2,(659,665,968,773),[]),
 "climax-burst": (S2,(984,660,1239,773),[]),
 "stella-oro": (S2,(53,669,310,765),[]),
 "stelle-blu": (S2,(341,677,499,753),[]),
 # sheet 3
 "btn-arcade": (S3,(35,82,381,168),[]),
 "btn-versus": (S3,(35,170,381,254),[]),
 "btn-2giocatori": (S3,(43,266,374,339),[]),
 "btn-cpucpu": (S3,(43,352,374,424),[]),
 "btn-training": (S3,(42,437,374,510),[]),
 "btn-options": (S3,(43,522,374,595),[]),
 "btn-gallery": (S3,(43,608,374,680),[]),
 "btn-exit": (S3,(43,694,374,766),[]),
 "press-start": (S3,(408,92,769,178),[]),
 "insert-coin": (S3,(436,203,738,264),[]),
 "btn-select": (S3,(414,305,593,386),[]),
 "btn-back": (S3,(596,305,766,381),[]),
 "titolo-selezione": (S3,(770,96,1244,197),[]),
 "titolo-stage": (S3,(803,212,1214,306),[]),
 "titolo-controlli": (S3,(805,336,1211,435),[]),
 "frecce-rosse": (S3,(425,427,625,523),[]),
 "frecce-blu": (S3,(426,552,624,648),[]),
 "slider": (S3,(798,472,1059,517),[]),
 "difficolta": (S3,(776,600,1246,682),[]),
 "tag-p1": (S3,(412,685,571,760),[]),
 "tag-p2": (S3,(585,685,745,760),[]),
 # sheet 4
 "cornice-hero": (S4,(33,80,471,548),[]),
 "card-normale": (S4,(492,82,636,301),[(20,20,124,152,(0,0,0,0))]),
 "card-p1": (S4,(642,82,790,301),[(22,24,126,156,(0,0,0,0))]),
 "card-p2": (S4,(796,82,944,301),[(22,24,126,156,(0,0,0,0))]),
 "card-locked": (S4,(950,82,1098,301),[]),
 "card-ready": (S4,(1104,82,1251,301),[]),
 "scheda": (S4,(490,314,950,674),[]),
 "cornice-stage": (S4,(953,332,1247,582),[]),
 "placca-nome": (S4,(31,528,448,652),[(42,34,368,108,(146,16,22,255))]),
 "hint-frecce": (S4,(832,623,1061,668),[]),
 "hint-invio": (S4,(832,672,1061,717),[]),
 "hint-esc": (S4,(832,721,1061,766),[]),
 "vs": (S4,(1069,588,1238,765),[]),
 "striscia-stage": (S4,(33,713,409,770),[(86,12,330,46,(20,28,42,255))]),
 "striscia-modalita": (S4,(415,713,792,769),[(86,12,340,46,(20,28,42,255))]),
}

def clean(im):
    a = im.split()[3].point(lambda v: 0 if v < 14 else v)
    im.putalpha(a)
    bbox = a.getbbox()
    return im.crop(bbox) if bbox else im

results = {}
for name, (sheet, box, patches) in E.items():
    im = Image.open(SRC + sheet).convert("RGBA").crop(box)
    d = ImageDraw.Draw(im)
    for (x0, y0, x1, y1, col) in patches:
        if col[3] == 0:  # cancella (numero combo): trasparente
            px = im.load()
            for yy in range(y0, min(y1, im.height)):
                for xx in range(x0, min(x1, im.width)): px[xx, yy] = (0,0,0,0)
        else:
            d.rounded_rectangle([x0, y0, x1, y1], radius=8, fill=col)
    im = clean(im)
    im.save(os.path.join(OUT, name + ".png"))
    results[name] = im
    print(name, im.size)

# contact sheet su scacchiera con etichette
cols, cw, ch = 6, 300, 210
rows = (len(results) + cols - 1) // cols
sheet = Image.new("RGB", (cols * cw, rows * ch), (40, 40, 48))
d = ImageDraw.Draw(sheet)
for yy in range(0, sheet.height, 20):
    for xx in range(0, sheet.width, 20):
        if (xx // 20 + yy // 20) % 2:
            d.rectangle([xx, yy, xx + 20, yy + 20], fill=(70, 70, 82))
try:
    font = ImageFont.truetype("/tmp/fontx/AkibaBrawlers-Regular.ttf", 20)
except Exception:
    font = ImageFont.load_default()
for i, (name, im) in enumerate(results.items()):
    x, y = (i % cols) * cw, (i // cols) * ch
    t = im.copy(); t.thumbnail((cw - 16, ch - 44))
    sheet.paste(t, (x + (cw - t.width) // 2, y + 6), t)
    d.text((x + 8, y + ch - 32), f"{name} {im.width}x{im.height}", fill=(255, 230, 120), font=font)
out = os.path.expanduser("~/workspace/your_files/v2-elementi-verifica.png")
sheet.save(out)
print("contact", out, len(results), "elementi")
