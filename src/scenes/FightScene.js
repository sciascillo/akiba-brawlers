// Scena di combattimento Phaser: rendering stage/NPC/lottatori, HUD, effetti,
// pausa, touch. La logica pura sta in src/game/match.js.
import { W, H, GROUND, CHARS, STAGES, ATK, ANIM_ALIAS, resolveStageIdx, resolveCharIdx } from "../data.js?v=1.0.8";
import { Match } from "../game/match.js?v=1.0.8";
import { aiInput } from "../game/ai.js?v=1.0.8";
import { P1, P2, humanInput, emptyInput, wasPressed, pollPads, clearPressed, touchState } from "../input.js?v=1.0.8";
import { audioInit, sfx, pauseBgm, resumeBgm, stopVoices, toggleMute } from "../audio.js?v=1.0.8";
import { smoothstep, pingpongIndex, breath, trainMotion, bowAmount, lerpColor, rgbToHex } from "../game/anim.js?v=1.0.8";
// Respiro idle per personaggio: [rate, ampiezza scala, bob px]
const BREATH = { sciascillo:[2.0,.020,2.0], bass:[2.6,.016,1.6], zechs:[1.7,.024,2.4],
  momo:[2.9,.018,1.8], enigmimmo:[1.5,.013,1.2] };

const FONT = "Arial Black, Arial, sans-serif";
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const MAID_PICKS = [3, 10, 17, 24, 5, 12, 19, 26, 8, 15, 22, 1, 9, 16, 23, 6];

export class FightScene extends Phaser.Scene {
  constructor() { super("Fight"); }

  create() {
    this.mode = this.registry.get("mode");
    this.difficulty = this.registry.get("difficulty");
    this.chosen = this.registry.get("chosen").map(resolveCharIdx); // mai bloccati in partita
    this.registry.set("chosen", this.chosen);
    // Mai uno stage bloccato in partita, qualunque modalità (VS, 2P,
    // allenamento, CPU vs CPU, Arcade): fallback al primo sbloccato.
    this.stageIdx = resolveStageIdx(this.registry.get("stageIdx"));
    this.registry.set("stageIdx", this.stageIdx);
    this.stage = STAGES[this.stageIdx];
    this.paused = false;
    this.showHitbox = false;
    this.timeMs = 0;
    this.akibaIdx = 0; this.akibaNext = 0;
    this.cutin = null;

    this.buildStage();
    this.fighterViews = [this.makeFighterView(0), this.makeFighterView(1)];
    this.projLayer = this.add.container(0, 0).setDepth(30);
    this.fxLayer = this.add.container(0, 0).setDepth(40);
    this.buildHud();
    this.buildTouch();

    this.match = new Match({
      mode: this.mode, difficulty: this.difficulty, chosen: this.chosen,
      hooks: {
        sparks: (x, y, color, n, power) => this.sparks(x, y, color, n, power),
        ring: (x, y, color, r) => this.ring(x, y, color, r),
        floater: (x, y, text, color, size) => this.floater(x, y, text, color, size),
        rgbSplit: f => { this.afterimage(f, 0xff2233, .5, -9); this.afterimage(f, 0x33ddff, .5, 9); },
        afterimage: (f, tint, alpha) => this.afterimage(f, tint, alpha, 0),
        cutin: (f, isSuper) => this.showCutin(f, isSuper),
        clearCutin: () => this.clearCutin(),
        announce: txt => this.announce(txt),
        projectileSpawn: (p, f) => this.spawnProjectileView(p, f),
        projectileDestroy: p => { if (p.sprite) { p.sprite.destroy(); p.sprite = null; } },
        clearProjectiles: () => this.projLayer.removeAll(true),
      },
    });
    for (const k in touchState) touchState[k] = false; // niente tasti incollati tra scene
    this.match.startRound();
    this.input.on("pointerdown", () => audioInit());
    this.onBlur = () => { if (!this.paused && this.match.phase === "fight") this.setPaused(true); };
    window.addEventListener("blur", this.onBlur);
    this.events.once("shutdown", () => {
      window.removeEventListener("blur", this.onBlur);
      for (const k in touchState) touchState[k] = false;
    });
  }

  /* ---------- Stage ---------- */
  buildStage() {
    this.cameras.main.setBackgroundColor(0x0d0d14);
    const st = this.stage;
    // Akihabara: base = akihabara.jpg (ponte vuoto). I layer treno si
    // accendono solo durante il passaggio: a ponte vuoto non resta nessun
    // rettangolo crop di un'altra immagine in alto a destra.
    // Niente tint sullo stage: il principale lo mostra coi colori veri.
    const sky = this.add.graphics().setDepth(0);
    sky.fillGradientStyle(0x14101f, 0x14101f, 0x0b0b12, 0x0b0b12, 1).fillRect(0, 0, W, H);
    const img = this.add.image(0, 0, "stage-" + st.id)
      .setOrigin(0, 0).setDepth(0);
    const bw = W * 1.04, bh = bw * img.height / img.width;
    img.setDisplaySize(bw, bh);
    img.setPosition((W - bw) / 2, H - bh - 58);
    this.stageImg = img; this.stageBox = { x: img.x, y: img.y, w: bw, h: bh };
    // Raccordi morbidi cielo/pavimento + vignetta HUD, come il principale:
    // niente banda piatta sotto lo stage né taglio netto in alto.
    const blend = this.add.graphics().setDepth(2);
    blend.fillGradientStyle(0x100c1c, 0x100c1c, 0x100c1c, 0x100c1c, .9, .9, 0, 0)
      .fillRect(0, img.y, W, 90);
    blend.fillGradientStyle(0x0a0810, 0x0a0810, 0x0a0810, 0x0a0810, 0, 0, .92, .92)
      .fillRect(0, H - 58, W, 58);
    const shade = this.add.graphics().setDepth(7); // sopra stage/NPC, sotto lottatori/HUD/floater
    shade.fillGradientStyle(0x040414, 0x040414, 0x040414, 0x040414, .62, .62, 0, 0)
      .fillRect(0, 0, W, 190);
    this.stageFx = this.add.container(0, 0).setDepth(5);
    this.npcLayer = this.add.container(0, 0).setDepth(6);
    this.maids = []; this.npcs = []; this.lights = []; this.petals = []; this.lanterns = [];
    this.extra = {};

    const lightCols = {
      dotonbori:[0x00e5ff,0xffdc00,0xff0096,0x78ffb4],
      denden:[0x00e5ff,0xff0096,0xffc800,0x78ffb4], kabukicho:[0xff1e3c,0xff00aa,0x00c8ff,0xffb400] };
    if (lightCols[st.id]) {
      for (let i = 0; i < 16; i++) {
        const seed = i * 137.5 + st.id.length * 31;
        const g = this.add.image(110 + ((seed * 73) % 1000) / 1000 * (W - 220), 120 + ((seed * 41) % 380), "dot")
          .setTint(lightCols[st.id][i % 4]).setBlendMode(Phaser.BlendModes.ADD).setAlpha(.14);
        g.setScale(.65 + (i % 5) * .34); // dot=128px: diametro 84..262 come principale
        this.stageFx.add(g);
        this.lights.push({ g, seed, base: g.scaleX });
      }
    }
    const makeMaid = (i, x, groundY, hgt, dir, depth = 1) => {
      const pick = MAID_PICKS[i % MAID_PICKS.length];
      const shadow = this.add.image(0, 4, "shadow").setAlpha(.5);
      shadow.setDisplaySize(hgt * .5, 12);
      const spr = this.add.image(0, 0, "maids", "maid-" + pick).setOrigin(.5, 1);
      spr.setDisplaySize(hgt * spr.width / spr.height, hgt);
      const root = this.add.container(x, groundY, [shadow, spr]);
      this.npcLayer.add(root);
      return { root, spr, x, groundY, hgt, dir, phase: i * 1.37, depth, baseW: spr.displayWidth };
    };
    if (st.id === "akihabara") {
      // --- Akihabara rifatta da zero (un livello alla volta) ---
      // TV: due layer per schermo + bagliore, stato indipendente per
      // schermo: cambiano sempre, dissolvenza lenta e casuale.
      this.extra.tv = [0, 1].map(i => {
        const layers = [0, 1].map(() => {
          const s = this.add.image(0, 0, "akiba0", "tv" + i).setOrigin(0, 0).setVisible(false);
          this.stageFx.add(s); return s;
        });
        const glow = this.add.image(0, 0, "dot").setBlendMode(Phaser.BlendModes.ADD).setAlpha(.12);
        this.stageFx.add(glow);
        return { layers, glow, from: i, to: (i + 1) % 3, fade: 0,
          next: .6 + i * 1.7, hold: 1.4 + i };
      });
      // Treno vero: disegnato e mosso continuo sul ponte, ritagliato dalla
      // maschera del ponte così entra/esce dietro gli edifici, niente patch.
      this.extra.trainG = this.add.graphics();
      this.stageFx.add(this.extra.trainG);
      const { x: bx, y: by, w: bw, h: bh } = this.stageBox;
      const maskG = this.make.graphics({ x: 0, y: 0 }, false);
      maskG.fillStyle(0xffffff, 1).fillRect(
        bx + 895 * bw / 1493, by + 30 * bh / 640, 520 * bw / 1493, 185 * bh / 640);
      this.extra.trainG.setMask(maskG.createGeometryMask());
      // Bagliori posizionati sulle insegne vere + riflessi sulla strada.
      this.extra.akibaGlows = [];
      const GLOWS = [ // [x,y sorgente, colore, raggio, riflesso?]
        [255,105,0xffc27a,55,0],[520,340,0xff2233,120,1],[690,340,0x54d8ff,110,1],
        [905,215,0xff5ba8,80,0],[945,352,0xffb020,70,1],[1080,78,0x3dffb0,95,0],
        [1412,255,0xff2233,85,1],[1425,405,0x54d8ff,90,1],[1305,308,0xffc27a,55,1],
        [685,160,0x9fd8ff,130,0],[685,280,0xffb7d1,120,0],[120,345,0xffd21f,80,1]];
      for (const [gx, gy, col, r, refl] of GLOWS) {
        const g = this.add.image(0, 0, "dot").setTint(col)
          .setBlendMode(Phaser.BlendModes.ADD).setAlpha(.12);
        this.stageFx.add(g);
        let rf = null;
        if (refl) {
          rf = this.add.image(0, 0, "dot").setTint(col)
            .setBlendMode(Phaser.BlendModes.ADD).setAlpha(.07);
          this.stageFx.add(rf);
        }
        this.extra.akibaGlows.push({ g, rf, gx, gy, r, seed: gx * .37 + gy });
      }
      // Maid sui marciapiedi in profondità: vicine più grandi e basse,
      // lontane più piccole e alte, come la prospettiva della strada.
      const spots = [[74,594,152],[166,580,134],[258,566,116],
                     [W-74,594,152],[W-166,580,134],[W-258,566,116]];
      spots.forEach((sp, i) => {
        this.maids.push(makeMaid(i, sp[0], sp[1], sp[2], i < 3 ? 1 : -1, 1 - (i % 3) * .22));
      });
    }
    if (st.id === "denden") {
      const torre = this.add.image(0, 0, "torre").setOrigin(0, 0);
      this.stageFx.add(torre); this.extra.torre = torre;
      this.extra.torreGlows = [];
      for (let i = 0; i < 9; i++) {
        const g = this.add.image(0, 0, "dot").setBlendMode(Phaser.BlendModes.ADD).setAlpha(.2).setScale(.55);
        this.stageFx.add(g); this.extra.torreGlows.push(g);
      }
      for (let side = 0; side < 2; side++) for (let i = 0; i < 5; i++) {
        const d = i / 4, edgeX = side === 0 ? 46 : W - 46, farX = side === 0 ? 512 : W - 512;
        this.maids.push(makeMaid(6 + side * 5 + i, edgeX + (farX - edgeX) * d, GROUND + 34 - d * 158, 238 - d * 178, side === 0 ? 1 : -1, 1 - d * .6));
      }
    }
    if (st.id === "kabukicho") {
      const spots = [[320,575,260],[400,580,270],[475,585,280],[805,585,280],[880,580,270],[960,575,260]];
      spots.forEach((sp, i) => {
        const spr = this.add.image(sp[0], sp[1], "npc", `npc-${i}-0`).setOrigin(.5, 1);
        spr.setDisplaySize(sp[2] * 160 / 280, sp[2]);
        if (i >= 3) spr.setFlipX(true);
        this.npcLayer.add(spr);
        this.npcs.push({ spr, i, h: sp[2], x: sp[0], y: sp[1] });
      });
      this.extra.kiryu = this.add.image(622, 470, "kiryu", "kiryu-0").setOrigin(.5, 1).setDisplaySize(34, 40);
      this.extra.majima = this.add.image(659, 470, "majima", "majima-0").setOrigin(.5, 1).setDisplaySize(34, 40);
      this.npcLayer.add([this.extra.kiryu, this.extra.majima]);
    }
    if (st.id === "odaiba") {
      // Secondo layer stage per crossfade continuo tra i frame Gundam.
      this.extra.odaibaTop = this.add.image(0, 0, "odaiba-sheet", "od-0").setOrigin(0, 0).setDepth(0).setAlpha(0);
      this.extra.flashes = this.add.graphics(); this.stageFx.add(this.extra.flashes);
      this.extra.crowd = this.add.image(W/2, 0, "odaiba-crowd").setOrigin(.5, 1).setAlpha(0);
      this.stageFx.add(this.extra.crowd);
    }
    if (st.id === "sensoji") {
      for (let i = 0; i < 46; i++) {
        const s = this.add.image(0, 0, "dot").setTint(i % 3 === 0 ? 0xffd7e6 : i % 3 === 1 ? 0xffb7d1 : 0xfff0f5).setAlpha(.6);
        s.setScale(.07 + (i % 4) * .025);
        this.stageFx.add(s);
        this.petals.push({ s, seed: i * 97.31 });
      }
    }
    if (st.id === "mitaka") {
      [[282,345,120],[755,314,130],[1027,412,95],[555,386,55],[470,372,42]].forEach((l, i) => {
        const g = this.add.image(l[0], l[1], "dot").setTint(0xffaa3c).setBlendMode(Phaser.BlendModes.ADD).setAlpha(.3);
        g.setScale(l[2] * 2 / 128); // diametro = 2*raggio, come principale
        const core = this.add.image(l[0], l[1], "dot").setTint(0xffe6b4).setBlendMode(Phaser.BlendModes.ADD).setAlpha(.7).setScale(.22);
        const refl = this.add.image(l[0], 640 + (l[1] - 300) * .22, "dot").setTint(0xff8c32)
          .setBlendMode(Phaser.BlendModes.ADD).setAlpha(.12);
        refl.setDisplaySize(l[2] * 1.8, l[2] * .48);
        this.stageFx.add([refl, g, core]);
        this.lanterns.push({ g, core, refl, i, base: g.scaleX });
      });
    }
    if (st.rain) {
      this.rainG = this.add.graphics().setDepth(7);
    }
  }

  // Treno Akihabara disegnato e animato davvero: 4 vagoni con finestre
  // illuminate e passeggeri, porte, carrelli con ruote che girano,
  // pantografo con scintille, faro/bagliore, vibrazione e scie di velocità.
  // Coordinate sorgente stage; la maschera del ponte lo nasconde dietro
  // gli edifici in entrata/uscita.
  drawTrain(t, bx, by, sx, sy) {
    const g = this.extra.trainG; if (!g) return;
    g.clear();
    const m = trainMotion(t);
    if (!m.visible) return;
    const X = v => bx + v * sx, Y = v => by + v * sy;
    const top = 92, hgt = 84, deck = top + hgt;
    const vib = Math.sin(t * 31) * 1.1;
    const wagons = 4, ww = 152, gap = 9, total = wagons * ww + (wagons - 1) * gap;
    // Ombra sul ponte e scie di velocità dietro la coda.
    g.fillStyle(0x000000, .35).fillEllipse(X(m.x + total / 2), Y(deck + 7), total * sx, 13 * sy);
    g.lineStyle(2, 0xcfe8ff, .28);
    for (let i = 0; i < 7; i++) {
      const yy = top + 12 + i * 11, tail = m.dir < 0 ? m.x + total : m.x;
      const len = 46 + ((i * 37) % 55);
      g.lineBetween(X(tail), Y(yy), X(tail - m.dir * len), Y(yy));
    }
    for (let w = 0; w < wagons; w++) {
      const wx = m.x + w * (ww + gap), wy = top + vib * (w % 2 ? .6 : 1);
      const head = m.dir < 0 ? w === 0 : w === wagons - 1;
      // Carrozzeria argento con fascia verde Yamanote.
      g.fillGradientStyle(0xe8edf2, 0xe8edf2, 0x9aa5b1, 0x9aa5b1, 1)
        .fillRoundedRect(X(wx), Y(wy), ww * sx, hgt * sy, 9);
      g.fillStyle(0x6fbf3f, 1).fillRect(X(wx + 3), Y(wy + 47), (ww - 6) * sx, 13 * sy);
      g.fillStyle(0x39424e, 1).fillRect(X(wx + 3), Y(wy + hgt - 9), (ww - 6) * sx, 9 * sy);
      g.fillStyle(0xc7cfd8, 1).fillRoundedRect(X(wx + 12), Y(wy - 7), (ww - 24) * sx, 9 * sy, 4);
      // Finestre illuminate con passeggeri.
      for (let i = 0; i < 5; i++) {
        const fx = wx + 12 + i * 28;
        const lit = .82 + .18 * Math.sin(t * 3 + w * 7 + i * 2.3);
        g.fillStyle(0xffe9b0, lit).fillRoundedRect(X(fx), Y(wy + 14), 21 * sx, 26 * sy, 3);
        g.lineStyle(1, 0x39424e, .8).strokeRoundedRect(X(fx), Y(wy + 14), 21 * sx, 26 * sy, 3);
        if ((w * 5 + i) % 3 !== 0) {
          g.fillStyle(0x4a3a32, .9).fillCircle(X(fx + 10), Y(wy + 29), 5.5 * sx);
          g.fillRect(X(fx + 4), Y(wy + 34), 13 * sx, 6 * sy);
        }
      }
      // Porte.
      for (const dx of [38, 104]) {
        g.fillStyle(0xb9c2cc, 1).fillRect(X(wx + dx), Y(wy + 12), 20 * sx, 58 * sy);
        g.lineStyle(1, 0x39424e, .9).strokeRect(X(wx + dx), Y(wy + 12), 20 * sx, 58 * sy);
        g.fillStyle(0xffe9b0, .9).fillRect(X(wx + dx + 3), Y(wy + 16), 14 * sx, 20 * sy);
        g.lineBetween(X(wx + dx + 10), Y(wy + 12), X(wx + dx + 10), Y(wy + 70));
      }
      // Carrelli e ruote che girano col moto.
      for (const dx of [24, ww - 24]) {
        g.fillStyle(0x232830, 1).fillRect(X(wx + dx - 17), Y(deck - 3), 34 * sx, 10 * sy);
        for (const ox of [-10, 10]) {
          const cx = X(wx + dx + ox), cy = Y(deck + 6), r = 7 * sx;
          g.fillStyle(0x14181e, 1).fillCircle(cx, cy, r);
          const a = t * 9 * -m.dir + ox;
          g.lineStyle(2, 0x8a95a3, .9).lineBetween(cx - Math.cos(a) * r, cy - Math.sin(a) * r,
            cx + Math.cos(a) * r, cy + Math.sin(a) * r);
        }
      }
      if (w === 1) { // pantografo + scintille occasionali
        const px = wx + ww / 2;
        g.lineStyle(3, 0x39424e, 1);
        g.lineBetween(X(px - 20), Y(wy - 6), X(px), Y(wy - 26));
        g.lineBetween(X(px + 20), Y(wy - 6), X(px), Y(wy - 26));
        g.lineBetween(X(px - 16), Y(wy - 28), X(px + 16), Y(wy - 28));
        if (Math.sin(t * 23) > .86) {
          g.fillStyle(0xbfe8ff, .95).fillCircle(X(px), Y(wy - 29), 4);
          g.lineStyle(1, 0xffffff, .8);
          g.lineBetween(X(px - 9), Y(wy - 34), X(px + 8), Y(wy - 24));
        }
      }
      if (head) { // muso: parabrezza, faro e bagliore nella direzione di marcia
        const hx = m.dir < 0 ? wx : wx + ww;
        g.fillStyle(0x2c3540, 1).fillRoundedRect(
          X(m.dir < 0 ? wx + 2 : wx + ww - 24), Y(wy + 12), 22 * sx, 30 * sy, 4);
        g.fillStyle(0xfff3c0, 1).fillCircle(X(hx + m.dir * 2), Y(wy + 56), 6 * sx);
        g.fillStyle(0xff5544, 1).fillCircle(X(hx + m.dir * 2), Y(wy + 68), 4 * sx);
      }
    }
    // Bagliore faro davanti al muso.
    const nose = m.dir < 0 ? m.x : m.x + total;
    g.fillStyle(0xfff0b8, .16).fillEllipse(X(nose + m.dir * 42), Y(top + 56), 96 * sx, 42 * sy);
  }

  updateStageFx(dt) {
    const t = this.match.time, st = this.stage;
    const excite = this.match.maidExcite > 0 ? Math.abs(Math.sin(t * 11)) * 16 : 0;
    for (const m of this.maids) {
      // Maid da zero: piccola ronda sul marciapiede, passo con bob e lean,
      // respiro, inchino periodico, voltata morbida agli estremi.
      const patrol = Math.sin(t * .42 + m.phase);
      const vel = Math.cos(t * .42 + m.phase);
      const moving = Math.min(1, Math.abs(vel) * 1.8);
      const bow = bowAmount(t, m.phase * 2.3) * (1 - moving * .75);
      const bob = Math.abs(Math.sin(t * 5.2 + m.phase)) * 4.5 * moving
        + excite * (.6 + .4 * Math.sin(m.phase));
      m.root.setPosition(m.x + patrol * 26 * m.depth, m.groundY);
      m.spr.setPosition(0, -bob + bow * 5);
      m.spr.setRotation(Math.sin(t * 2.4 + m.phase) * .03
        + vel * .045 * moving + bow * .16 * m.dir);
      const br = breath(t, 2.2, m.phase);
      const turn = .30 + .70 * Math.min(1, Math.abs(vel) * 2.4);
      m.spr.setDisplaySize(
        m.baseW * turn * (1 - br * .010 + bow * .05),
        m.hgt * (1 + br * .018) * (1 - bow * .13));
      m.spr.setFlipX(m.dir * (vel >= 0 ? 1 : -1) < 0);
      m.root.list[0].setAlpha(.42 - bob * .012); // ombra reagisce al saltello
    }
    for (const l of this.lights) {
      // Sfarfallio neon continuo (niente gradino on/off per-frame).
      const flick = .82 + .18 * Math.sin(t * 13 + l.seed * 9) * Math.sin(t * 5.7 + l.seed);
      const pulse = (.55 + .45 * Math.sin(t * 2 + l.seed)) * flick;
      l.g.setAlpha(.13 * pulse);
      l.g.setScale(l.base * (.9 + .25 * pulse));
    }
    const { x: bx, y: by, w: bw, h: bh } = this.stageBox;
    if (st.id === "akihabara" && this.extra.tv) {
      const sx = bw / 1493, sy = bh / 640;
      // TV sempre in cambiamento: ogni schermo ha il suo ciclo casuale,
      // dissolvenza lenta 1,5s, pausa breve 1,1-2,6s, mai fermi a lungo.
      const TVCOL = [0x9fd8ff, 0xffb7d1, 0xffe6a3];
      this.extra.tv.forEach((tv, i) => {
        if (t >= tv.next && tv.fade >= 1) {
          tv.from = tv.to;
          let n; do { n = Math.floor(Math.random() * 3); } while (n === tv.to);
          tv.to = n; tv.fade = 0;
          tv.hold = 1.1 + Math.random() * 1.5;
        }
        if (tv.fade < 1) {
          tv.fade = Math.min(1, tv.fade + dt / 1.5);
          if (tv.fade >= 1) tv.next = t + tv.hold;
        }
        const a = smoothstep(tv.fade);
        const r = [[608,108,155,104],[608,228,155,104]][i];
        [[tv.from, 1], [tv.to, a]].forEach(([fi, al], k) => {
          const img = tv.layers[k];
          img.setTexture("akiba" + fi, "tv" + i).setVisible(al > 0);
          img.setPosition(bx + r[0] * sx, by + r[1] * sy)
            .setDisplaySize(r[2] * sx, r[3] * sy).setAlpha(al);
        });
        // Bagliore schermo che segue il colore dell'immagine in arrivo.
        const flick = .9 + .1 * Math.sin(t * 17 + i * 5);
        tv.glow.setPosition(bx + (r[0] + r[2] / 2) * sx, by + (r[1] + r[3] / 2) * sy)
          .setDisplaySize(r[2] * sx * 1.9, r[3] * sy * 1.9)
          .setTint(TVCOL[tv.to]).setAlpha((.10 + .05 * a) * flick);
      });
      this.drawTrain(t, bx, by, sx, sy);
      // Bagliori insegne: pulsazione fluida per sorgente + riflesso strada.
      for (const gl of this.extra.akibaGlows) {
        const pulse = .72 + .28 * Math.sin(t * 1.9 + gl.seed)
          * Math.sin(t * .63 + gl.seed * 2.1);
        const flick = .9 + .1 * Math.sin(t * 11 + gl.seed * 7);
        gl.g.setPosition(bx + gl.gx * sx, by + gl.gy * sy)
          .setDisplaySize(gl.r * 2 * sx * (0.92 + .16 * pulse), gl.r * 2 * sy * (0.92 + .16 * pulse))
          .setAlpha(.13 * pulse * flick);
        if (gl.rf) gl.rf.setPosition(bx + gl.gx * sx, 636 + (gl.gy % 90) * .35)
          .setDisplaySize(gl.r * 1.7 * sx, 26)
          .setAlpha(.075 * pulse * flick);
      }
    }
    if (st.id === "denden" && this.extra.torre) {
      const [lx, ly, lw, lh] = [565, 50, 218, 533], sx = bw / 1344, sy = bh / 756;
      const torre = this.extra.torre;
      torre.setPosition(bx + lx * sx, by + ly * sy).setDisplaySize(lw * sx, lh * sy);
      torre.setTint(Phaser.Display.Color.HSVToRGB(((t * 16) % 360) / 360, .55, 1).color);
      const LED = [[255,60,110],[0,229,255],[255,200,0],[120,255,180]];
      this.extra.torreGlows.forEach((g, i) => {
        g.setPosition(bx + (lx + lw / 2) * sx + Math.sin(i * 2.4) * lw * sx * .05, by + (ly + lh * (.06 + i * .105)) * sy);
        // LED che sfumano da un colore all'altro, niente salto secco.
        const ph = (t * .7 + i * .37) % LED.length, i0 = Math.floor(ph);
        g.setTint(rgbToHex(lerpColor(LED[i0], LED[(i0 + 1) % LED.length], smoothstep(ph - i0))));
        g.setAlpha(.14 + .1 * Math.sin(t * 3 + i));
        g.setScale(.55 * (1 + .18 * Math.sin(t * 2.4 + i * 1.3)));
      });
    }
    if (st.id === "kabukicho") {
      // Kiryu/Majima litigano in fondo: frame in ping-pong fluido,
      // saltello e respiro continui (proporzioni approvate intatte).
      const fr = t * 7;
      if (this.extra.kiryu) {
        const br = breath(t, 3.1, 0);
        this.extra.kiryu.setFrame("kiryu-" + pingpongIndex(fr, 17))
          .setDisplaySize(34 * (1 - br * .015), 40 * (1 + br * .02));
        this.extra.kiryu.y = 470 - Math.abs(Math.sin(t * 6)) * 3;
        this.extra.kiryu.setRotation(Math.sin(t * 3.4) * .05);
      }
      if (this.extra.majima) {
        const br = breath(t, 3.6, 2);
        this.extra.majima.setFrame("majima-" + pingpongIndex(fr + 8, 24))
          .setDisplaySize(34 * (1 - br * .015), 40 * (1 + br * .02));
        this.extra.majima.y = 470 - Math.abs(Math.cos(t * 6)) * 3;
        this.extra.majima.setRotation(Math.sin(t * 3.9 + 1) * .05);
      }
      for (const n of this.npcs) {
        const pose = pingpongIndex(t * .9 + n.i, 3);
        const br = breath(t, 2.3, n.i * 1.4);
        n.spr.setFrame(`npc-${n.i}-${pose}`)
          .setDisplaySize(n.h * 160 / 280 * (1 - br * .008), n.h * (1 + br * .014));
        if (n.i >= 3) n.spr.setFlipX(true);
        n.spr.setPosition(n.x, n.y - Math.abs(Math.sin(t * 3 + n.i * 1.4)) * (3 + excite));
        n.spr.setRotation(Math.sin(t * 2.1 + n.i) * .02);
      }
    }
    if (st.id === "odaiba" && this.extra.crowd) {
      // Gundam: posizione continua 0..48 con crossfade tra frame
      // adiacenti (trasformazione/illuminazione fluida, niente scatti 6fps).
      const cyc = t % 27; let pos = 0, crowdA = 0, flash = 0;
      if (cyc < 3) pos = 0;
      else if (cyc < 11) { pos = smoothstep((cyc - 3) / 8) * 48; crowdA = smoothstep((cyc - 3) / 8); flash = 1; }
      else if (cyc < 19) { pos = 48; crowdA = 1; flash = 1; }
      else if (cyc < 24) { pos = (1 - smoothstep((cyc - 19) / 5)) * 48; crowdA = 1 - smoothstep((cyc - 19) / 5); }
      const i0 = Math.min(48, Math.floor(pos)), frac = pos - i0;
      this.stageImg.setTexture("odaiba-sheet", "od-" + i0);
      this.stageImg.setDisplaySize(bw, bh).setPosition(bx, by);
      const top = this.extra.odaibaTop;
      if (i0 < 48) top.setTexture("odaiba-sheet", "od-" + (i0 + 1)).setDisplaySize(bw, bh).setPosition(bx, by)
        .setAlpha(frac > .01 && frac < .99 ? frac : 0);
      else top.setAlpha(0);
      const cw = bw * .62, crowd = this.extra.crowd;
      crowd.setDisplaySize(cw, cw * crowd.height / crowd.width);
      crowd.setPosition(W/2, by + bh * .88).setAlpha(crowdA);
      const g = this.extra.flashes; g.clear();
      if (flash) for (let i = 0; i < 16; i++) {
        // Flash fotografici con inviluppo morbido (nascono/svaniscono).
        const slot = Math.floor(t * 7), seed = slot * 31 + i * 97;
        if ((seed * 2654435761 >>> 0) % 100 < 34) {
          const env = Math.sin(Math.PI * ((t * 7) - slot));
          const x = W * .22 + (seed * 73) % (W * .56), y = by + bh * .88 - 15 - ((seed * 41) % 90);
          const r = (7 + ((seed * 13) % 12)) * (.5 + .5 * env);
          g.lineStyle(2, 0xffffff, .9 * env);
          g.lineBetween(x - r * 1.6, y, x + r * 1.6, y);
          g.lineBetween(x, y - r * 1.6, x, y + r * 1.6);
          g.fillStyle(0xffffff, env).fillCircle(x, y, 2.5);
        }
      }
    }
    for (const p of this.petals) {
      // Petali: caduta + deriva + rotazione + flutter di scala continui.
      const fall = 26 + (p.seed % 5) * 9;
      p.s.y = ((p.seed * 13 + t * fall) % (H + 60)) - 30;
      p.s.x = ((p.seed * 71) % (W + 80)) - 40
        + Math.sin(t * .9 + p.seed) * 30 + Math.sin(t * 2.3 + p.seed * 2) * 8;
      p.s.setRotation(t * (.7 + (p.seed % 3) * .35) + p.seed);
      const fl = .75 + .25 * Math.sin(t * 3.1 + p.seed * 4);
      p.s.setScale((.07 + (p.seed % 4) * .025) * fl, (.07 + (p.seed % 4) * .025) / fl);
      p.s.setAlpha(.4 + .3 * Math.sin(t * 1.7 + p.seed * 3));
    }
    for (const l of this.lanterns) {
      const flick = .82 + .18 * Math.sin(t * 7 + l.i * 2.7) * Math.sin(t * 3.1 + l.i);
      const pulse = (.72 + .28 * Math.sin(t * 1.8 + l.i * 1.9)) * flick;
      l.g.setAlpha(.34 * pulse).setScale(l.base * (.9 + .3 * pulse));
      l.core.setAlpha(.65 * pulse).setScale(.22 * (.85 + .3 * pulse));
      if (l.refl) l.refl.setAlpha(.14 * pulse);
    }
    if (this.rainG) {
      const g = this.rainG; g.clear();
      {
        g.lineStyle(2, 0xbfe0ff, .22);
        const n = Math.floor(90 * st.rain);
        for (let i = 0; i < n; i++) {
          const x = (i * 173 + t * 420) % (W + 80) - 40, y = (i * 97 + t * 980) % H;
          g.lineBetween(x, y, x + 9, y + 22);
        }
      }
    }
  }

  /* ---------- Lottatori ---------- */
  makeFighterView(side) {
    const shadow = this.add.image(0, 14, "shadow").setAlpha(.55);
    shadow.setDisplaySize(192, 30);
    const glow = this.add.image(0, 0, "sprites").setBlendMode(Phaser.BlendModes.ADD).setAlpha(0).setVisible(false);
    const sprite = this.add.image(0, 0, "sprites");
    const shield = this.add.graphics();
    const root = this.add.container(side === 0 ? 340 : 940, GROUND, [shadow, glow, sprite, shield]).setDepth(20 + side);
    return { root, sprite, glow, shadow, shield };
  }
  frameFor(f) {
    const A = f.c.anim, t = this.match.time;
    if (f.ko) return f.c.id === "sciascillo" ? A.ko[0] : A.hurt[A.hurt.length - 1];
    if (f.winPose) return A.win[0];
    if (f.hurtT > 0) return A.hurt[Math.floor(t * 9) % A.hurt.length];
    if (f.attack) {
      const frames = A[ANIM_ALIAS[f.attack] || f.attack] || A.punch;
      const a = ATK[f.attack];
      let idx = clamp(Math.floor(f.attackT / a.dur * frames.length), 0, frames.length - 1);
      if (["punch2","cpunch2","retreatpunch"].includes(f.attack)) idx = frames.length - 1 - idx;
      return frames[idx];
    }
    if (f.y < GROUND - 1) return A.jump.length === 1 ? A.jump[0] : (f.vy < 0 ? A.jump[0] : A.jump[A.jump.length - 1]);
    if (f.blockPose || f.blockT > 0) return A.block[0];
    if (f.crouch && f.y >= GROUND - 1)
      return A.crouch[pingpongIndex(t * 2.2 + f.side, A.crouch.length)];
    if (f.tauntT > 0) return A.taunt[0];
    if (f.state === "walk" || f.state === "walkback")
      return A.walk[pingpongIndex(f.walkPhase, A.walk.length)];
    // Idle ping-pong lento: niente salto dall'ultimo frame al primo.
    const rate = (BREATH[f.c.id] || [2.2])[0];
    return A.idle[pingpongIndex(t * rate * 1.15 + f.side * 2, A.idle.length)];
  }
  drawFighter(f, view, dt = 1/60) {
    const mirror = f.side === 1 && this.match.fighters[0] && this.match.fighters[0].charIdx === f.charIdx;
    const frame = this.frameFor(f);
    const atlas = this.cache.json.get(mirror ? "atlas-mirror" : "atlas") || {};
    const fr = atlas[`${f.c.id}_${frame}`] || atlas[`${f.c.id}_0`] || [0, 0, 100, 160, 50];
    const [x, y, w, h, ax] = fr;
    const grounded = f.y >= GROUND - 1;
    let sx = 1, sy = 1, lean = 0, bobY = 0;
    const t = this.match.time;
    if (f.ko) { lean = f.c.id === "sciascillo" ? f.facing * -.12 : f.facing * -1.22; bobY = f.c.id === "sciascillo" ? 0 : -18; }
    else if (f.hurtT > 0) { lean = f.facing * -.07; sx = 1.05; sy = .96; }
    else if (f.attack) {
      const a = ATK[f.attack], k = clamp(f.attackT / a.dur, 0, 1);
      lean = f.facing * Math.sin(k * Math.PI) * .06;
      sx = 1 + Math.sin(k * Math.PI) * .04; sy = 1 - Math.sin(k * Math.PI) * .03;
    } else if (!grounded) {
      const st = clamp(Math.abs(f.vy) / 1600, 0, .14);
      sy = 1 + st; sx = 1 - st * .6; lean = f.facing * clamp(f.vx / 5200, -.08, .08);
    } else if (f.state === "walk" || f.state === "walkback") {
      bobY = -Math.abs(Math.sin(f.walkPhase * 2)) * 5;
      lean = (f.state === "walk" ? f.facing : -f.facing) * .055;
      sy = 1 + Math.sin(f.walkPhase * 4) * .016; sx = 1 - Math.sin(f.walkPhase * 4) * .012;
    } else if (f.crouch) {
      const [rate, amp] = BREATH[f.c.id] || [2.2, .018];
      const br = breath(t, rate * .8, f.side * 2.1);
      sy = .97 * (1 + br * amp * .6); sx = 1.02 * (1 - br * amp * .35); bobY = br * .8;
    } else if (f.blockPose || f.blockT > 0) {
      const [rate, amp] = BREATH[f.c.id] || [2.2, .018];
      const br = breath(t, rate * 1.3, f.side * 2.1); // respiro trattenuto in guardia
      sy = 1 + br * amp * .5; sx = 1 - br * amp * .3; bobY = br * .7;
    } else {
      // Respiro idle vero: espansione torace + bob sottile, piedi fermi
      // (origine ai piedi, scala dal basso: hitbox/piedi non si spostano).
      const [rate, amp, bob] = BREATH[f.c.id] || [2.2, .018, 1.6];
      const br = breath(t, rate, f.side * 2.1);
      sy = 1 + br * amp; sx = 1 - br * amp * .55; bobY = -Math.abs(br) * bob * .5;
      lean = Math.sin(t * rate * .5 + f.side) * .008;
    }
    if (f.landT > 0) { const k = f.landT / .16; sy *= 1 - .13 * k; sx *= 1 + .11 * k; }
    if (f.dashT > 0) { lean = f.facing * .14; sx *= 1.08; sy *= .94; }
    for (const spr of [view.sprite, view.glow]) {
      spr.setTexture(mirror ? "sprites-mirror" : "sprites", (mirror ? "fm-" : "f-") + `${f.c.id}_${frame}`);
      spr.setOrigin(ax / w, 1);
      spr.setPosition(0, bobY);
      spr.setScale(f.facing * f.c.scale * sx, f.c.scale * sy);
      spr.setRotation(lean);
    }
    view.sprite.setTint(0xffffff); view.sprite.setAlpha(1);
    const charging = f.attack === "special" || f.attack === "super" || f.dashT > 0;
    // Flash colpo = overlay bianco (come principale), carica = alone accent
    // leggermente più grande: mai doppia sprite identica che lava i colori.
    view.glow.setTint(f.flash > 0 ? 0xffffff : f.c.accent);
    view.glow.setScale(view.sprite.scaleX * 1.07, view.sprite.scaleY * 1.05);
    const glowTarget = f.flash > 0 ? .65 : charging ? .26 : 0;
    view.glow.alpha += (glowTarget - view.glow.alpha) * Math.min(1, dt * 14);
    view.glow.setVisible(view.glow.alpha > .02);
    view.root.setPosition(f.x, f.y);
    // Ombra solo in aria (a terra la sprite ha già la sua) e ancorata al
    // suolo, non incollata sotto il lottatore che salta.
    const air = GROUND - f.y;
    view.shadow.setVisible(air > 10);
    view.shadow.setPosition(0, air + 14);
    view.shadow.setAlpha(clamp(.4 - air / 1100, .1, .4));
    const shScale = clamp(1 - air / 700, .4, 1);
    view.shadow.setDisplaySize(172 * shScale, 28);
    const g = view.shield; g.clear();
    if ((f.blockPose || f.blockT > 0) && !f.ko) {
      g.lineStyle(6, f.blockT > 0 ? 0x7cfc98 : 0x54d8ff, .9);
      g.beginPath();
      g.arc(f.facing * 30, -190, 104, f.facing > 0 ? -.95 : Math.PI - .95, f.facing > 0 ? .95 : Math.PI + .95, false);
      g.strokePath();
    }
    if (f.dizzyT > 0 && !f.ko) {
      g.fillStyle(0xffd21f, 1);
      for (let i = 0; i < 3; i++) {
        const a = t * 4 + i * 2.1, cx = Math.cos(a) * 52, cy = -352 + Math.sin(a) * 10;
        const pts = [];
        for (let k = 0; k < 10; k++) {
          const r = k % 2 ? 6 : 13, aa = -Math.PI / 2 + k * Math.PI / 5 + t * 2;
          pts.push({ x: cx + Math.cos(aa) * r, y: cy + Math.sin(aa) * r });
        }
        g.fillPoints(pts, true); // fillStar non esiste in Phaser 3.60: crashava
      }
    }
  }

  /* ---------- Effetti ---------- */
  sparks(x, y, color, n = 16, power = 520) {
    for (let i = 0; i < n; i++) {
      const s = this.add.image(x, y, "dot").setTint(color).setBlendMode(Phaser.BlendModes.ADD).setDepth(45);
      s.setScale(Phaser.Math.FloatBetween(.04, .12));
      const a = Math.random() * Math.PI * 2, sp = Phaser.Math.FloatBetween(90, power);
      this.tweens.add({
        targets: s, x: x + Math.cos(a) * sp * .35, y: y + (Math.sin(a) * sp - 80) * .35 + 60,
        alpha: 0, scaleX: 0, scaleY: 0,
        duration: Phaser.Math.Between(220, 540), ease: "Cubic.easeOut",
        onComplete: () => s.destroy(),
      });
    }
  }
  ring(x, y, color, maxR = 120) {
    const g = this.add.graphics().setDepth(45).setBlendMode(Phaser.BlendModes.ADD);
    const state = { r: 14, alpha: .85 };
    this.tweens.add({
      targets: state, r: 14 + maxR, alpha: 0, duration: 380, ease: "Cubic.easeOut",
      onUpdate: () => { g.clear().lineStyle(6, color, state.alpha).strokeCircle(x, y, state.r); },
      onComplete: () => g.destroy(),
    });
  }
  floater(x, y, text, color = "#ffffff", size = 30) {
    x = clamp(x, 110, W - 110); y = Math.max(96, y);
    const t = this.add.text(x, y, text, { fontFamily: FONT, fontSize: size + "px", fontStyle: "italic",
      color, stroke: "#000000", strokeThickness: 5 }).setOrigin(.5).setDepth(50);
    t.setScale(.6);
    this.tweens.add({ targets: t, scale: 1, duration: 160, ease: "Back.easeOut" });
    this.tweens.add({ targets: t, y: y - 55, alpha: 0, duration: 1050, ease: "Sine.easeOut",
      onComplete: () => t.destroy() });
  }
  afterimage(f, tint, alpha, dx) {
    const view = this.fighterViews[f.side];
    const s = this.add.image(f.x + dx, f.y, view.sprite.texture.key, view.sprite.frame.name)
      .setOrigin(view.sprite.originX, 1).setScale(view.sprite.scaleX, view.sprite.scaleY)
      .setRotation(view.sprite.rotation).setTint(tint).setAlpha(alpha)
      .setBlendMode(Phaser.BlendModes.ADD).setDepth(19);
    this.tweens.add({ targets: s, alpha: 0, x: s.x - f.facing * 14,
      duration: 340, ease: "Quad.easeOut", onComplete: () => s.destroy() });
  }
  showCutin(f, isSuper) {
    this.clearCutin();
    const band = this.add.container(0, 0).setDepth(60);
    const bg = this.add.graphics();
    bg.fillStyle(0x0a0a10, 1).fillRect(-40, 230, W + 80, 212);
    bg.fillStyle(0xe1061b, 1).fillRect(-40, 230, W + 80, 6).fillRect(-40, 436, W + 80, 6);
    const eyes = this.add.image(W/2, 336, "eyes-" + f.c.id, "band");
    eyes.setDisplaySize(W + 140, 196); // frame cover: niente occhi schiacciati
    const label = this.add.text(W/2, 472,
      `${f.c.name.toUpperCase()} — ${(isSuper ? f.c.super : f.c.special).toUpperCase()}`,
      { fontFamily: FONT, fontSize: "32px", fontStyle: "italic", color: "#ffffff",
        stroke: "#8f0a18", strokeThickness: 6 }).setOrigin(.5);
    band.add([bg, eyes, label]);
    const dir = f.side === 0 ? 1 : -1;
    band.x = dir * W * .55; band.alpha = 0;
    this.tweens.add({ targets: band, x: 0, alpha: 1, duration: 150, ease: "Cubic.easeOut" });
    // Pan lento degli occhi + pop del nome: cut-in vivo, non statico.
    this.tweens.add({ targets: eyes, x: W/2 - dir * 26, duration: isSuper ? 830 : 610, ease: "Sine.easeInOut" });
    label.setScale(.7);
    this.tweens.add({ targets: label, scale: 1, duration: 200, delay: 60, ease: "Back.easeOut" });
    this.tweens.add({ targets: band, x: -dir * W * .55, alpha: 0, delay: isSuper ? 650 : 430,
      duration: 180, ease: "Quad.easeIn",
      onComplete: () => { band.destroy(); if (this.cutin === band) this.cutin = null; } });
    this.cutin = band;
  }
  clearCutin() {
    if (this.cutin) { this.tweens.killTweensOf(this.cutin); this.cutin.destroy(); this.cutin = null; }
  }

  spawnProjectileView(p, f) {
    let spr;
    if (p.img) {
      spr = this.add.image(p.x, p.y, "spec-" + p.img);
      const dispH = Math.min(p.size, 350); spr.setDisplaySize(dispH * spr.width / spr.height, dispH);
      if (p.vx < 0 && !p.spin) spr.setFlipX(true);
    } else {
      spr = this.add.image(p.x, p.y, "dot").setTint(0xffb020).setBlendMode(Phaser.BlendModes.ADD);
      spr.setScale(.55);
    }
    const glow = this.add.image(p.x, p.y, "dot").setTint(f.c.accent)
      .setBlendMode(Phaser.BlendModes.ADD).setAlpha(.22);
    glow.setScale(Math.min(p.size, 350) / 360);
    const cont = this.add.container(0, 0, [glow, spr]);
    this.projLayer.add(cont);
    p.sprite = cont; p.spriteImg = spr; p.spriteGlow = glow;
    cont.setVisible(p.delay <= 0);
  }
  syncProjectiles(dt = 1/60) {
    for (const p of this.match.projectiles) {
      if (!p.sprite) continue;
      p.sprite.setVisible(p.delay <= 0);
      p.spriteImg.setPosition(p.x, p.y);
      p.spriteGlow.setPosition(p.x, p.y);
      if (p.spin) p.spriteImg.rotation += p.spin * dt;
      const pulse = 1 + Math.sin(this.match.time * 16 + p.x * .02) * .16;
      p.spriteGlow.setScale(Math.min(p.size, 350) / 360 * pulse);
      p.spriteGlow.setAlpha(.18 + .08 * Math.sin(this.match.time * 16 + p.x * .02));
    }
  }

  /* ---------- HUD ---------- */
  buildHud() {
    this.hud = this.add.graphics().setDepth(55);
    this.nameTexts = [0, 1].map(i => this.add.text(i === 0 ? 24 : W - 24, 14, CHARS[this.chosen[i]].name, {
      fontFamily: FONT, fontSize: "24px", color: "#ffffff", stroke: "#000", strokeThickness: 4,
    }).setOrigin(i === 0 ? 0 : 1, 0).setDepth(56));
    this.timerText = this.add.text(W/2, 48, "60", { fontFamily: FONT, fontSize: "44px", color: "#fff",
      stroke: "#000", strokeThickness: 6 }).setOrigin(.5, .5).setDepth(56);
    this.comboTexts = [0, 1].map(i => this.add.text(i === 0 ? 50 : W - 50, 180, "", {
      fontFamily: FONT, fontSize: "40px", fontStyle: "italic", color: "#ff4657",
      stroke: "#5a0a12", strokeThickness: 5 }).setOrigin(i === 0 ? 0 : 1, .5).setDepth(56));
    this.announceImg = this.add.image(W/2, 300, "ann-round1").setDepth(58).setVisible(false).setRotation(-.02);
    this.announceText = this.add.text(W/2, 300, "", { fontFamily: FONT, fontSize: "72px",
      fontStyle: "italic", color: "#fff", stroke: "#8f0a18", strokeThickness: 8 }).setOrigin(.5).setDepth(58);
    this.trainingText = this.add.text(W/2, 118, "", { fontFamily: "Arial", fontSize: "17px", color: "#fff",
      backgroundColor: "rgba(0,0,0,.72)", padding: { x: 10, y: 8 }, align: "center" }).setOrigin(.5, 0).setDepth(56).setVisible(this.mode === "training");
    this.hitboxG = this.add.graphics().setDepth(38);
    this.pauseDim = this.add.rectangle(W/2, H/2, W, H, 0x050418, .66).setDepth(69).setVisible(false);
    this.pauseText = this.add.text(W/2, H/2, "PAUSA", { fontFamily: FONT, fontSize: "64px",
      fontStyle: "italic", color: "#fff", stroke: "#8f0a18", strokeThickness: 8 })
      .setOrigin(.5).setDepth(70).setVisible(false);
  }
  announce(txt) {
    this.tweens.killTweensOf(this.announceText);
    this.announceText.setAlpha(1).setVisible(!!txt);
    const key = { "ROUND 1":"round1", "ROUND 2":"round2", "ROUND 3":"round3",
      "FIGHT!":"fight", "K.O.!":"ko", "TEMPO!":"tempo" }[txt];
    if (key) {
      this.announceImg.setTexture("ann-" + key).setVisible(true);
      const target = Math.min(720 / this.announceImg.width, 300 / this.announceImg.height);
      this.announceImg.setAlpha(1);
      this.tweens.killTweensOf(this.announceImg);
      this.announceImg.setScale(target * 1.35);
      this.tweens.add({ targets: this.announceImg, scale: target,
        duration: 320, ease: "Back.easeOut" });
      this.announceText.setText("");
      this.tweens.add({ targets: this.announceImg, alpha: 0, delay: txt === "FIGHT!" ? 550 : 1100,
        duration: 340, ease: "Sine.easeInOut", onComplete: () => this.announceImg.setVisible(false) });
    } else {
      this.announceImg.setVisible(false);
      this.announceText.setText(txt);
      if (txt) this.tweens.add({ targets: this.announceText, alpha: 0, delay: 1400,
        duration: 400, ease: "Sine.easeInOut", onComplete: () => this.announceText.setVisible(false) });
    }
  }
  drawHud(dt = 1/60) {
    const g = this.hud; g.clear();
    this.match.fighters.forEach((f, i) => {
      f.dhp += (f.hp - f.dhp) * Math.min(1, dt * 5);
      if (Math.abs(f.hp - f.dhp) < .2) f.dhp = f.hp;
      const w = 500, x = i === 0 ? 24 : W - 24 - w;
      g.fillStyle(0x000000, .65).fillRect(x, 48, w, 20);
      g.lineStyle(2, 0xffffff, .8).strokeRect(x, 48, w, 20);
      const ghostW = w * clamp(f.dhp / f.c.maxHp, 0, 1), hpW = w * clamp(f.hp / f.c.maxHp, 0, 1);
      g.fillStyle(0xffd23f, .55).fillRect(i === 0 ? x : x + w - ghostW, 50, ghostW, 16);
      g.fillStyle(0xff2233, 1).fillRect(i === 0 ? x : x + w - hpW, 50, hpW, 16);
      g.fillStyle(0x000000, .65).fillRect(x, 74, w, 12);
      g.lineStyle(1, 0xffffff, .6).strokeRect(x, 74, w, 12);
      const enW = w * clamp(f.energy / 100, 0, 1);
      g.fillStyle(0xffb020, 1).fillRect(i === 0 ? x : x + w - enW, 75, enW, 10);
      g.fillStyle(0x000000, .8).fillRect(x + w * (i === 0 ? .25 : .75), 74, 2, 12).fillRect(x + w * .5, 74, 2, 12);
      this.comboTexts[i].setText(this.match.combo[i] >= 2 ? this.match.combo[i] + " COLPI!" : "");
    });
    // punti round: vuoti = solo contorno chiaro, pieni = oro.
    // (Prima erano cerchi pieni quasi neri sotto le barre: sembravano macchie.)
    for (let i = 0; i < 2; i++) for (let k = 0; k < 2; k++) {
      const x = i === 0 ? 36 + k * 30 : W - 36 - k * 30;
      if (k < this.match.wins[i]) g.fillStyle(0xffd21f, 1).fillCircle(x, 104, 8);
      g.lineStyle(2, 0xd7dde8, .85).strokeCircle(x, 104, 8);
    }
    g.fillStyle(0x050514, .88).fillRoundedRect(W/2 - 48, 16, 96, 64, 12);
    g.lineStyle(3, 0xffffff, .9).strokeRoundedRect(W/2 - 48, 16, 96, 64, 12);
    this.timerText.setText(this.mode === "training" ? "∞" : String(Math.max(0, Math.ceil(this.match.timer))));
    this.timerText.setColor(this.mode !== "training" && this.match.timer <= 10 ? "#ff2233" : "#ffffff");
    if (this.mode === "training") {
      this.trainingText.setText(
        `ALLENAMENTO — B: hitbox ${this.showHitbox ? "ON" : "OFF"}\nUltima mossa: ${this.match.lastMove}\n` +
        `Combo: ${this.match.combo[0]} colpi • Energia infinita • Vita si rigenera`);
    }
    // hitbox allenamento
    const hg = this.hitboxG; hg.clear();
    if (this.showHitbox && this.mode === "training") {
      for (const f of this.match.fighters) {
        hg.lineStyle(2, 0x33ddff, .9).strokeRect(f.x - 56, f.y - (f.crouch ? 195 : 308), 112, f.crouch ? 195 : 308);
        if (f.attack && ATK[f.attack].range) {
          const a = ATK[f.attack];
          const active = f.attackT >= a.from && f.attackT <= a.to;
          const x = f.facing > 0 ? f.x + 20 : f.x - a.range;
          hg.fillStyle(active ? 0xff2233 : 0xffb020, active ? .28 : .12)
            .fillRect(x, f.y - a.hitY - 55, a.range - 20, 110);
          hg.lineStyle(2, active ? 0xff2233 : 0xffb020, .95)
            .strokeRect(x, f.y - a.hitY - 55, a.range - 20, 110);
        }
      }
    }
  }

  /* ---------- Touch ---------- */
  buildTouch() {
    this.touchButtons = [];
    if (!window.matchMedia || !window.matchMedia("(pointer: coarse)").matches) return; // niente touch su desktop con touchscreen
    const mk = (x, y, label, code) => {
      const c = this.add.circle(x, y, 38, 0x101018, .55).setStrokeStyle(2, 0xff4657, .8)
        .setDepth(65).setInteractive();
      const t = this.add.text(x, y, label, { fontFamily: FONT, fontSize: "13px", color: "#fff" })
        .setOrigin(.5).setDepth(66);
      c.on("pointerdown", () => { audioInit(); touchState[code] = true; touchState[code + "P"] = true; c.setFillStyle(0xb30d1e, .85); });
      const off = () => { touchState[code] = false; c.setFillStyle(0x101018, .55); };
      c.on("pointerup", off); c.on("pointerout", off); c.on("pointercancel", off); c.on("pointerupoutside", off);
      this.touchButtons.push(c, t);
    };
    mk(70, H - 70, "◀", "KeyA"); mk(170, H - 70, "▶", "KeyD");
    mk(120, H - 165, "SALTO", "KeyW");
    mk(270, H - 70, "GIÙ", "KeyS");
    mk(W - 70, H - 70, "PUGNO", "KeyF"); mk(W - 170, H - 70, "CALCIO", "KeyG");
    mk(W - 70, H - 165, "SPEC.", "KeyH"); mk(W - 170, H - 165, "SUPER", "KeyU");
    mk(W - 270, H - 70, "PRESA", "KeyJ"); mk(W - 270, H - 165, "DASH", "ShiftLeft");
    mk(W - 370, H - 70, "PROV.", "KeyT");
  }

  setPaused(on) {
    this.paused = on;
    this.pauseText.setVisible(on); this.pauseDim.setVisible(on);
    if (on) { pauseBgm(); this.tweens.pauseAll(); }
    else { resumeBgm(); this.tweens.resumeAll(); }
  }
  getInputs(dt) {
    const m = this.match;
    let inp0, inp1;
    if (this.mode === "cpucpu") {
      inp0 = aiInput(m.fighters[0], m.fighters[1], dt, this.difficulty, m.projectiles);
      inp1 = aiInput(m.fighters[1], m.fighters[0], dt, this.difficulty, m.projectiles);
    } else if (this.mode === "training") {
      inp0 = humanInput(P1); inp1 = emptyInput();
    } else if (this.mode === "2p") {
      inp0 = humanInput(P1); inp1 = humanInput(P2);
    } else {
      inp0 = humanInput(P1);
      inp1 = aiInput(m.fighters[1], m.fighters[0], dt, this.difficulty, m.projectiles);
    }
    [inp0, inp1].forEach((inp, i) => {
      if (m.fighters[i].confuseT > 0) {
        const sw = (a, b) => { const v = inp[a]; inp[a] = inp[b]; inp[b] = v; };
        sw("left", "right"); sw("leftP", "rightP"); sw("jump", "crouch"); sw("jumpP", "crouchP");
        sw("punchP", "kickP"); sw("specialP", "superP");
      }
    });
    return [inp0, inp1];
  }

  update(time, deltaMs) {
    pollPads();
    if (wasPressed("KeyM")) { audioInit(); toggleMute(); }
    if (wasPressed("KeyF") && this.match.phase === "matchEnd") this.scale.toggleFullscreen();
    if (wasPressed("KeyQ")) { clearPressed(); stopVoices(); resumeBgm(); this.scene.start("Title"); return; }
    if (this.mode === "training" && wasPressed("KeyB")) this.showHitbox = !this.showHitbox;
    if (wasPressed("KeyP") && this.match.phase !== "matchEnd") this.setPaused(!this.paused);
    if (this.paused) {
      for (const k in touchState) if (k.endsWith("P")) touchState[k] = false;
      clearPressed(); return;
    }

    const dt = clamp(deltaMs / 1000, 0, .05);
    const result = this.match.step(dt, this.getInputs(dt));
    // pulisci i pressed touch dopo un frame
    for (const k in touchState) if (k.endsWith("P")) touchState[k] = false;
    clearPressed();

    this.updateStageFx(dt);
    this.match.fighters.forEach((f, i) => this.drawFighter(f, this.fighterViews[i], dt));
    this.syncProjectiles(dt);
    this.drawHud(dt);
    if (this.match.shake > (this.prevShake || 0)) this.cameras.main.shake(90, this.match.shake / 4000);
    this.prevShake = this.match.shake;
    if (this.match.flash > .45 && (this.prevFlash || 0) <= .45) this.cameras.main.flash(120, 255, 255, 255);
    this.prevFlash = this.match.flash;

    if (result === "matchEnd") {
      this.registry.set("winner", this.match.winner);
      this.time.delayedCall(900, () => this.scene.start("MatchEnd"));
    }
  }
}
