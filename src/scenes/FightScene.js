// Scena di combattimento Phaser: rendering stage/NPC/lottatori, HUD, effetti,
// pausa, touch. La logica pura sta in src/game/match.js.
import { W, H, GROUND, CHARS, STAGES, ATK, ANIM_ALIAS } from "../data.js";
import { Match } from "../game/match.js";
import { aiInput } from "../game/ai.js";
import { P1, P2, humanInput, emptyInput, wasPressed, pollPads, clearPressed, touchState } from "../input.js";
import { audioInit, playTrack, sfx, pauseBgm, resumeBgm, toggleMute } from "../audio.js";

const FONT = "Arial Black, Arial, sans-serif";
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const MAID_PICKS = [3, 10, 17, 24, 5, 12, 19, 26, 8, 15, 22, 1, 9, 16, 23, 6];

export class FightScene extends Phaser.Scene {
  constructor() { super("Fight"); }

  create() {
    this.mode = this.registry.get("mode");
    this.difficulty = this.registry.get("difficulty");
    this.chosen = this.registry.get("chosen");
    this.stageIdx = this.registry.get("stageIdx");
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
    this.match.startRound();
    this.input.on("pointerdown", () => audioInit());
    this.onBlur = () => { if (!this.paused && this.match.phase === "fight") this.setPaused(true); };
    window.addEventListener("blur", this.onBlur);
    this.events.once("shutdown", () => window.removeEventListener("blur", this.onBlur));
  }

  /* ---------- Stage ---------- */
  buildStage() {
    this.cameras.main.setBackgroundColor(0x0d0d14);
    const st = this.stage;
    const img = this.add.image(0, 0, "stage-" + st.id).setOrigin(0, 0).setDepth(0).setTint(st.tint);
    const bw = W * 1.04, bh = bw * img.height / img.width;
    img.setDisplaySize(bw, bh);
    img.setPosition((W - bw) / 2, H - bh - 58);
    this.stageImg = img; this.stageBox = { x: img.x, y: img.y, w: bw, h: bh };
    this.add.rectangle(W/2, H - 29, W, 58, 0x08050f, .85).setDepth(1);
    this.stageFx = this.add.container(0, 0).setDepth(5);
    this.npcLayer = this.add.container(0, 0).setDepth(6);
    this.maids = []; this.npcs = []; this.lights = []; this.petals = []; this.lanterns = [];
    this.extra = {};

    const lightCols = {
      akihabara:[0x00e5ff,0xff0080,0xff3c3c,0xffc800], dotonbori:[0x00e5ff,0xffdc00,0xff0096,0x78ffb4],
      denden:[0x00e5ff,0xff0096,0xffc800,0x78ffb4], kabukicho:[0xff1e3c,0xff00aa,0x00c8ff,0xffb400] };
    if (lightCols[st.id]) {
      for (let i = 0; i < 16; i++) {
        const seed = i * 137.5 + st.id.length * 31;
        const g = this.add.image(110 + ((seed * 73) % 1000) / 1000 * (W - 220), 120 + ((seed * 41) % 380), "dot")
          .setTint(lightCols[st.id][i % 4]).setBlendMode(Phaser.BlendModes.ADD).setAlpha(.14);
        g.setScale(2.2 + (i % 5) * 1.1);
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
      this.extra.tv = [0, 1].map(i => { const s = this.add.image(0, 0, "akiba0", "tv" + i).setOrigin(0, 0).setVisible(false); this.stageFx.add(s); return s; });
      this.extra.train = [0, 1].map(() => { const s = this.add.image(0, 0, "akiba0", "train").setOrigin(0, 0).setVisible(false); this.stageFx.add(s); return s; });
      for (let i = 0; i < 6; i++) {
        const left = i < 3, slot = i % 3;
        this.maids.push(makeMaid(i, left ? 74 + slot * 92 : W - 74 - slot * 92, GROUND - 58, 128, left ? 1 : -1));
      }
    }
    if (st.id === "denden") {
      const torre = this.add.image(0, 0, "torre").setOrigin(0, 0);
      this.stageFx.add(torre); this.extra.torre = torre;
      this.extra.torreGlows = [];
      for (let i = 0; i < 9; i++) {
        const g = this.add.image(0, 0, "dot").setBlendMode(Phaser.BlendModes.ADD).setAlpha(.2).setScale(1.8);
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
      this.extra.crowd = this.add.image(W/2, 0, "odaiba-crowd").setOrigin(.5, 1).setAlpha(0);
      this.stageFx.add(this.extra.crowd);
      this.extra.flashes = this.add.graphics(); this.stageFx.add(this.extra.flashes);
    }
    if (st.id === "sensoji") {
      for (let i = 0; i < 46; i++) {
        const s = this.add.image(0, 0, "dot").setTint(i % 3 === 0 ? 0xffd7e6 : i % 3 === 1 ? 0xffb7d1 : 0xfff0f5).setAlpha(.6);
        s.setScale(.09 + (i % 4) * .035);
        this.stageFx.add(s);
        this.petals.push({ s, seed: i * 97.31 });
      }
    }
    if (st.id === "mitaka") {
      [[282,345,120],[755,314,130],[1027,412,95],[555,386,55],[470,372,42]].forEach((l, i) => {
        const g = this.add.image(l[0], l[1], "dot").setTint(0xffaa3c).setBlendMode(Phaser.BlendModes.ADD).setAlpha(.3);
        g.setScale(l[2] / 42);
        const core = this.add.image(l[0], l[1], "dot").setTint(0xffe6b4).setBlendMode(Phaser.BlendModes.ADD).setAlpha(.7).setScale(.5);
        this.stageFx.add([g, core]);
        this.lanterns.push({ g, core, i, base: g.scaleX });
      });
    }
    if (st.rain) {
      this.rainG = this.add.graphics().setDepth(35);
    }
  }

  updateStageFx(dt) {
    const t = this.match.time, st = this.stage;
    const excite = this.match.maidExcite > 0 ? Math.abs(Math.sin(t * 11)) * 16 : 0;
    for (const m of this.maids) {
      const walk = Math.sin(t * .5 + m.phase) * 18 * m.depth;
      const dir = Math.cos(t * .5 + m.phase) >= 0 ? 1 : -1;
      const bob = Math.abs(Math.sin(t * 5 + m.phase)) * 4 + excite * (.6 + .4 * Math.sin(m.phase));
      m.root.setPosition(m.x + walk, m.groundY - bob);
      m.root.setRotation(Math.sin(t * 2.4 + m.phase) * .04);
      const breathe = 1 + Math.sin(t * 2.2 + m.phase) * .018;
      m.spr.setDisplaySize(m.baseW * (2 - breathe) * .5 + m.baseW * .5, m.hgt * breathe);
      m.spr.setFlipX(m.dir * dir < 0);
    }
    for (const l of this.lights) {
      const flick = Math.sin(t * 13 + l.seed * 9) > .93 ? .25 : 1;
      const pulse = (.55 + .45 * Math.sin(t * 2 + l.seed)) * flick;
      l.g.setAlpha(.16 * pulse);
      l.g.setScale(l.base * (.9 + .25 * pulse));
    }
    const { x: bx, y: by, w: bw, h: bh } = this.stageBox;
    if (st.id === "akihabara" && this.extra.tv) {
      if (t > this.akibaNext) {
        let n; do { n = Math.floor(Math.random() * 3); } while (n === this.akibaIdx);
        this.akibaIdx = n; this.akibaNext = t + 3 + Math.random() * 3;
      }
      const sx = bw / 1493, sy = bh / 640;
      this.extra.tv.forEach((s, i) => {
        const r = [[608,108,155,104],[608,228,155,104]][i];
        s.setTexture("akiba" + this.akibaIdx, "tv" + i).setVisible(true);
        s.setPosition(bx + r[0] * sx, by + r[1] * sy).setDisplaySize(r[2] * sx, r[3] * sy);
      });
      const ph = (t % 6) / 2, i0 = Math.floor(ph) % 3, i1 = (i0 + 1) % 3, a = ph - Math.floor(ph);
      [[i0, 1], [i1, a]].forEach(([fi, al], k) => {
        const s = this.extra.train[k];
        s.setTexture("akiba" + fi, "train").setVisible(true);
        s.setPosition(bx + 930 * sx, by + 55 * sy).setDisplaySize(563 * sx, 165 * sy).setAlpha(al);
      });
    }
    if (st.id === "denden" && this.extra.torre) {
      const [lx, ly, lw, lh] = [565, 50, 218, 533], sx = bw / 1344, sy = bh / 756;
      const torre = this.extra.torre;
      torre.setPosition(bx + lx * sx, by + ly * sy).setDisplaySize(lw * sx, lh * sy);
      torre.setTint(Phaser.Display.Color.HSVToRGB(((t * 16) % 360) / 360, .55, 1).color);
      this.extra.torreGlows.forEach((g, i) => {
        g.setPosition(bx + (lx + lw / 2) * sx + Math.sin(i * 2.4) * lw * sx * .05, by + (ly + lh * (.06 + i * .105)) * sy);
        g.setTint([0xff3c6e,0x00e5ff,0xffc800,0x78ffb4][Math.floor(t * 2 + i) % 4]);
        g.setAlpha(.14 + .1 * Math.sin(t * 3 + i));
      });
    }
    if (st.id === "kabukicho") {
      const fr = Math.floor(t * 6);
      if (this.extra.kiryu) {
        this.extra.kiryu.setFrame("kiryu-" + (fr % 17)).setDisplaySize(34, 40);
        this.extra.kiryu.y = 470 - Math.abs(Math.sin(t * 6)) * 3;
      }
      if (this.extra.majima) {
        this.extra.majima.setFrame("majima-" + ((fr + 8) % 24)).setDisplaySize(34, 40);
        this.extra.majima.y = 470 - Math.abs(Math.cos(t * 6)) * 3;
      }
      for (const n of this.npcs) {
        const pose = Math.floor(t * 1.2 + n.i) % 3;
        n.spr.setFrame(`npc-${n.i}-${pose}`).setDisplaySize(n.h * 160 / 280, n.h);
        if (n.i >= 3) n.spr.setFlipX(true);
        n.spr.setPosition(n.x, n.y - Math.abs(Math.sin(t * 3 + n.i * 1.4)) * (3 + excite));
      }
    }
    if (st.id === "odaiba" && this.extra.crowd) {
      const cyc = t % 27; let idx = 0, crowdA = 0, flash = 0;
      if (cyc < 3) idx = 0;
      else if (cyc < 11) { idx = Math.min(48, Math.floor((cyc - 3) / 8 * 49)); crowdA = (cyc - 3) / 8; flash = 1; }
      else if (cyc < 19) { idx = 48; crowdA = 1; flash = 1; }
      else if (cyc < 24) { idx = Math.max(0, 48 - Math.floor((cyc - 19) / 5 * 49)); crowdA = 1 - (cyc - 19) / 5; }
      this.stageImg.setTexture("odaiba-sheet", "od-" + idx);
      this.stageImg.setDisplaySize(bw, bh).setPosition(bx, by);
      const cw = bw * .62, crowd = this.extra.crowd;
      crowd.setDisplaySize(cw, cw * crowd.height / crowd.width);
      crowd.setPosition(W/2, by + bh * .88).setAlpha(crowdA);
      const g = this.extra.flashes; g.clear();
      if (flash) for (let i = 0; i < 16; i++) {
        const seed = Math.floor(t * 7) * 31 + i * 97;
        if ((seed * 2654435761 >>> 0) % 100 < 34) {
          const x = W * .22 + (seed * 73) % (W * .56), y = by + bh * .88 - 15 - ((seed * 41) % 90), r = 7 + ((seed * 13) % 12);
          g.lineStyle(2, 0xffffff, .9);
          g.lineBetween(x - r * 1.6, y, x + r * 1.6, y);
          g.lineBetween(x, y - r * 1.6, x, y + r * 1.6);
          g.fillStyle(0xffffff, 1).fillCircle(x, y, 2.5);
        }
      }
    }
    for (const p of this.petals) {
      const fall = 26 + (p.seed % 5) * 9;
      p.s.y = ((p.seed * 13 + t * fall) % (H + 60)) - 30;
      p.s.x = ((p.seed * 71) % (W + 80)) - 40 + Math.sin(t * .9 + p.seed) * 30;
      p.s.setAlpha(.4 + .3 * Math.sin(t * 1.7 + p.seed * 3));
    }
    for (const l of this.lanterns) {
      const flick = .82 + .18 * Math.sin(t * 7 + l.i * 2.7) * Math.sin(t * 3.1 + l.i);
      const pulse = (.72 + .28 * Math.sin(t * 1.8 + l.i * 1.9)) * flick;
      l.g.setAlpha(.34 * pulse).setScale(l.base * (.9 + .3 * pulse));
      l.core.setAlpha(.65 * pulse);
    }
    if (this.rainG) {
      const g = this.rainG; g.clear();
      if (this.match.phase === "fight") {
        g.lineStyle(2, 0xbfe0ff, .35);
        const n = Math.floor(90 * st.rain);
        for (let i = 0; i < n; i++) {
          const x = (i * 173 + t * 420) % (W + 80) - 40, y = (i * 97 + t * 980) % H;
          g.lineBetween(x, y, x - 7, y + 22);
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
    if (f.crouch && f.y >= GROUND - 1) return A.crouch[0];
    if (f.blockPose || f.blockT > 0) return A.block[0];
    if (f.tauntT > 0) return A.taunt[0];
    if (f.y < GROUND - 1) return A.jump.length === 1 ? A.jump[0] : (f.vy < 0 ? A.jump[0] : A.jump[A.jump.length - 1]);
    if (f.state === "walk" || f.state === "walkback") {
      const n = A.walk.length;
      return A.walk[((Math.floor(f.walkPhase) % n) + n) % n];
    }
    return A.idle[Math.floor(t * 5 + f.side * 2) % A.idle.length];
  }
  drawFighter(f, view) {
    const mirror = f.side === 1 && this.match.fighters[0] && this.match.fighters[0].charIdx === f.charIdx;
    const frame = this.frameFor(f);
    const atlas = this.cache.json.get(mirror ? "atlas-mirror" : "atlas");
    const fr = atlas[`${f.c.id}_${frame}`] || atlas[`${f.c.id}_0`];
    const [x, y, w, h, ax] = fr;
    const grounded = f.y >= GROUND - 1;
    let sx = 1, sy = 1, lean = 0, bobY = 0;
    const t = this.match.time;
    if (f.ko) { lean = f.c.id === "sciascillo" ? f.facing * -.12 : f.facing * -1.22; bobY = f.c.id === "sciascillo" ? 0 : -6; }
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
    } else if (f.crouch) { sy = .97; sx = 1.02; }
    else { const br = Math.sin(t * 2.4 + f.side * 2.1); sy = 1 + br * .018; sx = 1 - br * .011; bobY = br * 1.6; }
    if (f.landT > 0) { const k = f.landT / .16; sy *= 1 - .13 * k; sx *= 1 + .11 * k; }
    if (f.dashT > 0) { lean = f.facing * .14; sx *= 1.08; sy *= .94; }
    for (const spr of [view.sprite, view.glow]) {
      spr.setTexture(mirror ? "sprites-mirror" : "sprites", (mirror ? "fm-" : "f-") + `${f.c.id}_${frame}`);
      spr.setOrigin(ax / w, 1);
      spr.setPosition(0, bobY);
      spr.setScale(f.facing * f.c.scale * sx, f.c.scale * sy);
      spr.setRotation(lean);
    }
    view.sprite.setTint(f.flash > 0 ? 0xffcccc : 0xffffff);
    view.sprite.setAlpha(f.flash > 0 ? .75 : 1);
    const charging = f.attack === "special" || f.attack === "super" || f.dashT > 0;
    view.glow.setTint(f.c.accent);
    view.glow.alpha += ((charging ? .4 : 0) - view.glow.alpha) * .25;
    view.glow.setVisible(view.glow.alpha > .02);
    view.root.setPosition(f.x, f.y);
    view.shadow.setAlpha(clamp(.55 - (GROUND - f.y) / 900, .14, .55));
    const shScale = clamp(1 - (GROUND - f.y) / 1100, .45, 1);
    view.shadow.setDisplaySize(192 * shScale, 30);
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
        const a = t * 4 + i * 2.1;
        g.fillStar(Math.cos(a) * 52, -352 + Math.sin(a) * 10, 5, 13, 6);
      }
    }
  }

  /* ---------- Effetti ---------- */
  sparks(x, y, color, n = 16, power = 520) {
    for (let i = 0; i < n; i++) {
      const s = this.add.image(x, y, "dot").setTint(color).setBlendMode(Phaser.BlendModes.ADD).setDepth(45);
      s.setScale(Phaser.Math.FloatBetween(.12, .4));
      const a = Math.random() * Math.PI * 2, sp = Phaser.Math.FloatBetween(90, power);
      this.tweens.add({
        targets: s, x: x + Math.cos(a) * sp * .35, y: y + (Math.sin(a) * sp - 80) * .35 + 60,
        alpha: 0, duration: Phaser.Math.Between(180, 500), ease: "Quad.easeOut",
        onComplete: () => s.destroy(),
      });
    }
  }
  ring(x, y, color, maxR = 120) {
    const g = this.add.graphics().setDepth(45).setBlendMode(Phaser.BlendModes.ADD);
    const state = { r: 14, alpha: .85 };
    this.tweens.add({
      targets: state, r: 14 + maxR, alpha: 0, duration: 380, ease: "Quad.easeOut",
      onUpdate: () => { g.clear().lineStyle(6, color, state.alpha).strokeCircle(x, y, state.r); },
      onComplete: () => g.destroy(),
    });
  }
  floater(x, y, text, color = "#ffffff", size = 30) {
    const t = this.add.text(x, y, text, { fontFamily: FONT, fontSize: size + "px", fontStyle: "italic",
      color, stroke: "#000000", strokeThickness: 5 }).setOrigin(.5).setDepth(50);
    this.tweens.add({ targets: t, y: y - 55, alpha: 0, duration: 1050, ease: "Quad.easeOut",
      onComplete: () => t.destroy() });
  }
  afterimage(f, tint, alpha, dx) {
    const view = this.fighterViews[f.side];
    const s = this.add.image(f.x + dx, f.y, view.sprite.texture.key, view.sprite.frame.name)
      .setOrigin(view.sprite.originX, 1).setScale(view.sprite.scaleX, view.sprite.scaleY)
      .setRotation(view.sprite.rotation).setTint(tint).setAlpha(alpha)
      .setBlendMode(Phaser.BlendModes.ADD).setDepth(19);
    this.tweens.add({ targets: s, alpha: 0, duration: 320, onComplete: () => s.destroy() });
  }
  showCutin(f, isSuper) {
    this.clearCutin();
    const band = this.add.container(0, 0).setDepth(60);
    const bg = this.add.graphics();
    bg.fillStyle(0x0a0a10, 1).fillRect(-40, 250, W + 80, 172);
    bg.fillStyle(0xe1061b, 1).fillRect(-40, 250, W + 80, 6).fillRect(-40, 416, W + 80, 6);
    const eyes = this.add.image(W/2, 336, "eyes-" + f.c.id);
    eyes.setDisplaySize(W + 80, 160); // niente mask: non seguirebbe lo slide del container
    const label = this.add.text(W/2, 452,
      `${f.c.name.toUpperCase()} — ${(isSuper ? f.c.super : f.c.special).toUpperCase()}`,
      { fontFamily: FONT, fontSize: "32px", fontStyle: "italic", color: "#ffffff",
        stroke: "#8f0a18", strokeThickness: 6 }).setOrigin(.5);
    band.add([bg, eyes, label]);
    const dir = f.side === 0 ? 1 : -1;
    band.x = dir * W * .55; band.alpha = 0;
    this.tweens.add({ targets: band, x: 0, alpha: 1, duration: 140, ease: "Quad.easeOut" });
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
      spr.setDisplaySize(p.size * spr.width / spr.height, p.size);
      if (p.vx < 0) spr.setFlipX(true);
    } else {
      spr = this.add.image(p.x, p.y, "dot").setTint(0xffb020).setBlendMode(Phaser.BlendModes.ADD);
      spr.setScale(1.1);
    }
    const glow = this.add.image(p.x, p.y, "dot").setTint(f.c.accent)
      .setBlendMode(Phaser.BlendModes.ADD).setAlpha(.22);
    glow.setScale(p.size / 90);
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
    }
  }

  /* ---------- HUD ---------- */
  buildHud() {
    this.hud = this.add.graphics().setDepth(55);
    this.nameTexts = [0, 1].map(i => this.add.text(i === 0 ? 24 : W - 24, 14, CHARS[this.chosen[i]].name, {
      fontFamily: FONT, fontSize: "24px", color: "#ffffff", stroke: "#000", strokeThickness: 4,
    }).setOrigin(i === 0 ? 0 : 1, 0).setDepth(56));
    this.timerText = this.add.text(W/2, 10, "60", { fontFamily: FONT, fontSize: "44px", color: "#fff",
      stroke: "#000", strokeThickness: 6 }).setOrigin(.5, 0).setDepth(56);
    this.comboTexts = [0, 1].map(i => this.add.text(i === 0 ? 50 : W - 50, 180, "", {
      fontFamily: FONT, fontSize: "40px", fontStyle: "italic", color: "#ff4657",
      stroke: "#5a0a12", strokeThickness: 5 }).setOrigin(i === 0 ? 0 : 1, .5).setDepth(56));
    this.announceImg = this.add.image(W/2, H * .30, "ann-round1").setDepth(58).setVisible(false);
    this.announceText = this.add.text(W/2, H * .30, "", { fontFamily: FONT, fontSize: "72px",
      fontStyle: "italic", color: "#fff", stroke: "#8f0a18", strokeThickness: 8 }).setOrigin(.5).setDepth(58);
    this.trainingText = this.add.text(14, H - 86, "", { fontFamily: "Arial", fontSize: "17px", color: "#fff",
      backgroundColor: "rgba(0,0,0,.72)", padding: { x: 10, y: 8 } }).setDepth(56).setVisible(this.mode === "training");
    this.hitboxG = this.add.graphics().setDepth(38);
    this.pauseText = this.add.text(W/2, H/2, "PAUSA", { fontFamily: FONT, fontSize: "64px",
      fontStyle: "italic", color: "#fff", stroke: "#8f0a18", strokeThickness: 8 })
      .setOrigin(.5).setDepth(70).setVisible(false);
  }
  announce(txt) {
    const key = { "ROUND 1":"round1", "ROUND 2":"round2", "ROUND 3":"round3",
      "FIGHT!":"fight", "K.O.!":"ko", "TEMPO!":"tempo" }[txt];
    if (key) {
      this.announceImg.setTexture("ann-" + key).setVisible(true);
      this.announceImg.setScale(Math.min(470 / this.announceImg.width, 185 / this.announceImg.height));
      this.announceImg.setAlpha(1);
      this.tweens.killTweensOf(this.announceImg);
      this.announceImg.setScale(this.announceImg.scale * 1.8);
      this.tweens.add({ targets: this.announceImg,
        scale: Math.min(470 / this.announceImg.width, 185 / this.announceImg.height),
        duration: 320, ease: "Back.easeOut" });
      this.announceText.setText("");
      this.tweens.add({ targets: this.announceImg, alpha: 0, delay: txt === "FIGHT!" ? 550 : 1100,
        duration: 300, onComplete: () => this.announceImg.setVisible(false) });
    } else {
      this.announceImg.setVisible(false);
      this.announceText.setText(txt);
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
      g.fillStyle(0x000000, .8).fillRect(x + w * .25, 74, 2, 12).fillRect(x + w * .5, 74, 2, 12);
      this.comboTexts[i].setText(this.match.combo[i] >= 2 ? this.match.combo[i] + " COLPI!" : "");
    });
    // punti round
    for (let i = 0; i < 2; i++) for (let k = 0; k < 2; k++) {
      const x = i === 0 ? 36 + k * 30 : W - 36 - k * 30;
      g.fillStyle(k < this.match.wins[i] ? 0xffd21f : 0x333340, 1).fillCircle(x, 104, 9);
    }
    this.timerText.setText(this.mode === "training" ? "∞" : String(Math.max(0, Math.ceil(this.match.timer))));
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
      const c = this.add.circle(x, y, 42, 0x101018, .55).setStrokeStyle(2, 0xff4657, .8)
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
    this.pauseText.setVisible(on);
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
    if (wasPressed("KeyQ")) { clearPressed(); resumeBgm(); this.scene.start("Title"); return; }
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
    this.match.fighters.forEach((f, i) => this.drawFighter(f, this.fighterViews[i]));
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
