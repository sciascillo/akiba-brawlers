#!/usr/bin/env python3
"""Screenshot/mockup finali v1.2.0 con gli asset veri integrati."""
from PIL import Image, ImageDraw, ImageFont
import os
HOME=os.path.expanduser('~'); ROOT=f'{HOME}/workspace/akiba-brawlers-alpha-phaser'
OUT=f'{HOME}/workspace/your_files'; W,H=1280,720
FONT='/usr/share/fonts/truetype/noto/NotoSansDisplay-CondensedBlackItalic.ttf'
FONT2='/usr/share/fonts/truetype/noto/NotoSans-ExtraCondensedExtraBoldItalic.ttf'
def font(s,f=FONT): return ImageFont.truetype(f,s)
def fit(base,path,cx,cy,mw,mh,flip=False,alpha=255,tint=None):
    im=Image.open(path).convert('RGBA')
    k=min(mw/im.width,mh/im.height); im=im.resize((round(im.width*k),round(im.height*k)),Image.LANCZOS)
    if flip: im=im.transpose(Image.FLIP_LEFT_RIGHT)
    if tint:
        gray=im.convert('L'); im=Image.merge('RGBA',(gray,gray,gray,im.split()[3]))
    if alpha<255: im.putalpha(im.split()[3].point(lambda v:v*alpha//255))
    base.alpha_composite(im,(round(cx-im.width/2),round(cy-im.height/2)))
    return im
def text(base,txt,x,y,size,fill=(255,255,255),anchor='mm',stroke=4):
    ImageDraw.Draw(base).text((x,y),txt,font=font(size,FONT2),fill=fill+(255,),anchor=anchor,
        stroke_width=stroke,stroke_fill=(0,0,0,255))
def footer(base,items):
    d=ImageDraw.Draw(base); d.rectangle([0,H-32,W,H],fill=(5,5,12,240))
    d.line([(0,H-32),(W,H-32)],fill=(255,120,40,255),width=2); x=26
    for key,label,col in items:
        d.ellipse([x,H-26,x+20,H-6],fill=col+(255,),outline=(255,255,255,255),width=2)
        d.text((x+10,H-16),key,font=font(13,FONT2),fill=(255,255,255,255),anchor='mm')
        d.text((x+27,H-16),label,font=font(16,FONT2),fill=(245,245,255,255),anchor='lm')
        x+=27+int(d.textlength(label,font=font(16,FONT2)))+40

# MENU
im=Image.open(f'{ROOT}/assets/menu/menu-bg.webp').convert('RGBA').resize((W,H))
fit(im,f'{ROOT}/assets/hero/sciascillo.webp',150,408,300,540)
fit(im,f'{ROOT}/assets/hero/bass.webp',1130,408,300,540,flip=True)
fit(im,f'{ROOT}/assets/menu/fx-flame-fist.webp',392,150,86,86)
fit(im,f'{ROOT}/assets/menu/badge-live.webp',1128,30,92,34)
text(im,'PLAYER 1: PRESS START',1018,30,17)
text(im,'AKIBA',640,42,64,(255,150,50),stroke=7)
text(im,'BRAWLERS',640,96,58,(255,235,235),stroke=7)
text(im,'ALPHA',640,148,54,(90,205,255),stroke=7)
items=['btn-arcade-mode','btn-versus-mode','btn-training','btn-online-battle',
       'btn-challenges','btn-gallery','btn-options','btn-exit-game']
for i,name in enumerate(items):
    cx=640+(i%2-.5)*348; cy=238+(i//2)*104
    if i==0: fit(im,f'{ROOT}/assets/menu/btn-glow.webp',cx,cy,388,128,alpha=95)
    locked=i in (3,4,5)
    fit(im,f'{ROOT}/assets/menu/{name}.webp',cx,cy,330,122,alpha=175 if locked else 255,tint=locked)
    if locked: fit(im,f'{ROOT}/assets/menu/badge-locked.webp',cx+159,cy-48,104,30)
    if i==0:
        fit(im,f'{ROOT}/assets/menu/arrow-right.webp',cx-195,cy,46,38)
        fit(im,f'{ROOT}/assets/menu/arrow-left.webp',cx+195,cy,46,38)
text(im,'Scala gli avversari sbloccati, finale mirror',640,632,19,(220,232,245),stroke=3)
text(im,'Difficoltà: ◀ Normale ▶   •   M audio ON   •   F schermo intero',640,672,17,(255,176,32),stroke=3)
footer(im,[('A','SELECT',(40,180,80)),('B','BACK',(210,50,50)),('Y','OPTIONS',(230,190,40)),('X','ONLINE',(40,130,230))])
im.convert('RGB').save(f'{OUT}/akiba-alpha-v120-menu.png')

# SELECT
im=Image.open(f'{ROOT}/assets/menu/select-bg.webp').convert('RGBA').resize((W,H))
fit(im,f'{ROOT}/assets/menu/title-choose-hero.webp',640,84,640,128)
text(im,'PLAYER 1 — Scegli il tuo lottatore',640,168,19,(255,225,170),stroke=3)
chars=[('sciascillo','SCIASCILLO','sciascillo-v8',False,[.93,.93,.75,.78]),
       ('bass','BASS','bass-v5',False,[.80,.77,.90,.91]),
       ('zechs','ZECHS','zechs-v5',False,[.88,.87,.83]),
       ('momo','MOMO','momo-v7',True,[.87,.84,.85]),
       ('enigmimmo','ENIGMIMMO','enigmimmo-v7',True,[.83,.80,.88])]
for side,(cid,name,port,locked,vals) in enumerate([chars[0],chars[1]]):
    cx=178 if side==0 else 1102; col=(255,60,70) if side==0 else (90,190,255)
    fit(im,f'{ROOT}/assets/menu/label-player{side+1}.webp',cx,42,230,52)
    text(im,'PLAYER 1' if side==0 else 'PLAYER 2 / CPU',cx,76,17,col,stroke=3)
    fit(im,f'{ROOT}/assets/hero/{cid}.webp',cx,356,350,540,flip=bool(side))
    text(im,name,cx,576,38,stroke=6)
    d=ImageDraw.Draw(im); d.rectangle([cx-156,598,cx+156,702],fill=(8,10,20,225),outline=col+(255,),width=2)
    for j,(lab,v) in enumerate(zip(['VITA','POTENZA',"VELOCITA'",'SALTO'],vals)):
        y=618+j*20; d.text((cx-146,y),lab,font=font(12,FONT2),fill=(201,210,224,255),anchor='lm')
        d.rectangle([cx-38,y-5,cx+138,y+5],fill=(30,34,46,255),outline=(120,134,156,255))
        d.rectangle([cx-36,y-4,cx-36+172*v,y+4],fill=(255,190,50,255))
for i,(cid,name,port,locked,vals) in enumerate(chars):
    x=640+(i-2)*126; y=330; d=ImageDraw.Draw(im)
    if i<2: fit(im,f'{ROOT}/assets/menu/btn-glow.webp',x,y,150,176)
    d.rectangle([x-58,y-73,x+58,y+73],fill=(13,13,24,240),
        outline=(255,210,31,255) if i==0 else (90,190,255,255) if i==1 else (90,26,36,255),width=4 if i<2 else 2)
    p=Image.open(f'{ROOT}/assets/portraits/{port}.png').convert('RGBA').crop((70,20,530,500)).resize((104,94))
    if locked:
        g=p.convert('L'); p=Image.merge('RGBA',(g,g,g,p.split()[3]))
        p.putalpha(p.split()[3].point(lambda v:v//2))
    im.alpha_composite(p,(x-52,y-65))
    if locked: fit(im,f'{ROOT}/assets/menu/badge-in-arrivo.webp',x,y-18,110,30)
    text(im,name,x,y+42,16,(138,148,166) if locked else (255,255,255),stroke=3)
    text(im,'BLOCCATO' if locked else ['Guardia pesante','Passo leggero','Pugni rossi'][i],x,y+62,11,(174,189,210),stroke=2)
    if i<2: text(im,'P1' if i==0 else 'P2',x-42,y-88,20,(255,91,106) if i==0 else (126,200,255))
text(im,'Speciale: Restauro del retrogame  •  Super: Referto chiuso',640,478,19,(220,232,245),stroke=3)
text(im,'Occhiali, guanti e mani serie.',640,506,18,(220,232,245),stroke=3)
fit(im,f'{ROOT}/assets/menu/btn-back.webp',452,640,210,58)
fit(im,f'{ROOT}/assets/menu/btn-select.webp',640,640,150,48)
fit(im,f'{ROOT}/assets/menu/btn-confirm.webp',828,640,230,58)
footer(im,[('A','CONFIRM',(40,180,80)),('B','BACK',(210,50,50)),('X','RANDOM',(40,130,230)),('Y','COLOR',(230,190,40))])
im.convert('RGB').save(f'{OUT}/akiba-alpha-v120-select.png')
print('ok')
