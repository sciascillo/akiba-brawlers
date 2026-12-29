// Scena di combattimento Phaser: rendering stage/NPC/lottatori, HUD, effetti,
// pausa, touch. La logica pura sta in src/game/match.js.
import { W, H, GROUND, CHARS, STAGES, ATK, LEGACY_ANIM_ALIAS, stageIdxForMode, resolveCharIdx } from "../data.js?v=1.3.0-alpha";
import { Match } from "../game/match.js?v=1.3.0-alpha";
import { aiInput } from "../game/ai.js?v=1.3.0-alpha";
import { P1, P2, humanInput, emptyInput, invertInput, wasPressed, pollPads, clearPressed, touchState } from "../input.js?v=1.3.0-alpha";
import { audioInit, sfx, pauseBgm, resumeBgm, stopVoices, toggleMute } from "../audio.js?v=1.3.0-alpha";
import { smoothstep, pingpongIndex, breath, bowAmount, lerpColor, rgbToHex } from "../game/anim.js?v=1.3.0-alpha";
import { beginSceneLoad, queueFightAssets, registerSheetFrames,
  registerLegacyFrames, registerPortraitFrames, registerStageExtras,
  ensureGeneratedTextures, hideLoading } from "../loader.js?v=1.3.0-alpha";
// Respiro idle per personaggio: [rate, ampiezza scala, bob px]
const BREATH = { sciascillo:[2.0,.020,2.0], bass:[2.6,.016,1.6], zechs:[1.7,.024,2.4],
  momo:[2.9,.018,1.8], enigmimmo:[1.5,.013,1.2] };

const FONT = "Arial Black, Arial, sans-serif";
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// Loop sequenziale per clip animate vere (niente ping-pong avanti-indietro).
const loopIndex = (phase, n) => ((Math.floor(phase) % n) + n) % n;
const MAID_PICKS = [3, 10, 17, 24, 5, 12, 19, 26, 8, 15, 22, 1, 9, 16, 23, 6];

export class FightScene extends Phaser.Scene {
  constructor() { super("Fight"); }

  // Preload SOLO immagini/JSON del match scelto (di solito già caricati
  // in Versus: dedup, zero attese). Il video-sfondo resta fuori dal
  // preload: un "canplay" mai arrivato bloccava il VS (bug v1.0.9), si
  // carica asincrono da create() sopra il poster già visibile.
  preload() {
    beginSceneLoad(this, "Preparazione combattimento…", () =>
      queueFightAssets(this, this.registry.get("chosen"), this.registry.get("stageIdx")));
  }

  create() {
    hideLoading();
    ensureGeneratedTextures(this);
    this.mode = this.registry.get("mode");
    this.difficulty = this.registry.get("difficulty");
    this.chosen = this.registry.get("chosen").map(resolveCharIdx); // mai bloccati in partita
    this.registry.set("chosen", this.chosen);
    // Mai uno stage bloccato/nascosto in partita: bloccato/nascosto/
    // invalido risolve sul primo sbloccato. In Training lo stage è
    // sempre la Training Room. Akihabara Old non è mai un fallback.
    this.stageIdx = stageIdxForMode(this.mode, this.registry.get("stageIdx"));
    this.registry.set("stageIdx", this.stageIdx);
    this.stage = this.stageIdx >= 0 ? STAGES[this.stageIdx] : null;
    this.noStage = !this.stage;
    if (this.noStage) {
      this.match = null;
      this.cameras.main.setBackgroundColor(0x0d0630);
      this.add.rectangle(W/2, H/2, 900, 300, 0x080a14, .94).setStrokeStyle(3, 0xffb020);
      this.add.text(W/2, 292, "NESSUNO STAGE GIOCABILE", { fontFamily: FONT,
        fontSize: "42px", fontStyle: "italic", color: "#ffffff",
        stroke: "#8f0a18", strokeThickness: 7 }).setOrigin(.5);
      this.add.text(W/2, 366,
        "Nessuno stage giocabile al momento.\nPremi Invio o tocca per tornare al menu.",
        { fontFamily: "Arial, sans-serif", fontSize: "24px", align: "center",
          color: "#dce8f5" }).setOrigin(.5);
      const back = () => {
        if (this.leavingNoStage) return;
        this.leavingNoStage = true;
        if (this.noStageWatchdog) clearTimeout(this.noStageWatchdog);
        try { this.scene.start("Title"); } catch (e) { console.warn("[ABA] Fight senza stage -> Title:", e); }
      };
      this.goTitleNoStage = back;
      this.noStageWatchdog = setTimeout(back, 3400);
      try { this.input.on("pointerdown", back); } catch (e) { /* watchdog resta */ }
      try { this.events.once("shutdown", () => clearTimeout(this.noStageWatchdog)); } catch (e) {}
      return;
    }
    // Frame sheet/legacy/ritratti/extra dello stage scelto.
    registerSheetFrames(this, this.chosen[0], false);
    registerSheetFrames(this, this.chosen[1], this.chosen[0] === this.chosen[1]);
    registerLegacyFrames(this, false);
    registerLegacyFrames(this, true);
    this.chosen.forEach(ci => registerPortraitFrames(this, ci));
    registerStageExtras(this, this.stageIdx);
    this.paused = false;
    this.showHitbox = false;
    this.timeMs = 0;
    this.akibaIdx = 0; this.akibaNext = 0;
    this.specialBanner = null;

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
        specialBanner: (f, isSuper) => this.showSpecialBanner(f, isSuper),
        clearSpecialBanner: () => this.clearSpecialBanner(),
        announce: txt => this.announce(txt),
        counter: side => this.showCounter(side),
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
    this.onVisibility = () => {
      if (document.hidden) {
        this.pauseStageVideo();
        if (!this.paused && this.match.phase === "fight") this.setPaused(true);
      } else if (!this.paused) this.resumeStageVideo();
    };
    document.addEventListener("visibilitychange", this.onVisibility);
    this.events.once("shutdown", () => {
      window.removeEventListener("blur", this.onBlur);
      document.removeEventListener("visibilitychange", this.onVisibility);
      this.destroyStageVideo();
      this.clearSpecialBanner();
      for (const k in touchState) touchState[k] = false;
    });
    console.info("[ABA] Fight create OK, match avviato");
    // Video solo DOPO match/HUD/listener, fuori dal percorso critico:
    // qualsiasi errore qui lascia poster + partita giocabile.
    if (this.pendingStageVideo) {
      const { bw, bh, imgX, imgY, src } = this.pendingStageVideo;
      this.pendingStageVideo = null;
      setTimeout(() => {
        try { this.startStageVideoAsync(bw, bh, imgX, imgY, src); }
        catch (e) { console.warn("[ABA] video stage non avviato, resta poster:", e); }
      }, 0);
    }
  }

  /* ---------- Stage ---------- */
  buildStage() {
    const st = this.stage;
    // Canvas trasparente: il video DOM dello stage sta dietro il canvas,
    // lottatori/HUD Phaser restano sopra. Altri stage: fondo opaco.
    this.cameras.main.setBackgroundColor(st.video ? "rgba(0,0,0,0)" : 0x0d0d14);
    // Stage video (Akihabara/Sensōji/Training Room attivi): loop approvato da
    // Francesco sopra il poster/fallback della stessa inquadratura.
    // Gli elementi animati sono già nel video: niente duplicati a codice.
    // Niente tint sullo stage: colori veri.
    const sky = this.add.graphics().setDepth(0); this.stageSky = sky;
    sky.fillGradientStyle(0x14101f, 0x14101f, 0x0b0b12, 0x0b0b12, 1).fillRect(0, 0, W, H);
    const img = this.add.image(0, 0, "stage-" + st.id)
      .setOrigin(0, 0).setDepth(0);
    // Cover a tutto canvas di default. Sensōji usa frameScale/focusX:
    // quasi tutta la larghezza panoramica, allineata a destra, così il
    // bambino matsuri vicino alla lanterna resta visibile (col cover
    // centrato uscirebbe dal canvas) e il centro resta libero.
    // Parallax: overscan 8% così lo sfondo può scorrere senza scoprire bordi.
    const cover = (st.frameScale
      ? (W / img.width) * st.frameScale
      : Math.max(W / img.width, H / img.height)) * 1.08;
    const bw = img.width * cover, bh = img.height * cover;
    img.setDisplaySize(bw, bh);
    img.setPosition((W - bw) * (st.focusX ?? .5), (H - bh) / 2);
    this.stageImg = img; this.stageBox = { x: img.x, y: img.y, w: bw, h: bh };
    this.parallax = { x: 0, y: 0 };
    this.stageVideo = null;
    this.stageVideoToken = (this.stageVideoToken || 0) + 1;
    // NON avviare qui il video: in Phaser 3.60 load.start() processa il
    // VideoFile in modo sincrono ed emette filecomplete dentro create(),
    // prima di match/HUD. Un'eccezione in attach/play congelava il gioco
    // sull'ultimo frame VS. Lo agganciamo a fine create(), differito.
    this.pendingStageVideo = st.video ? { bw, bh, imgX: img.x, imgY: img.y, src: st.video } : null;
    // Raccordi morbidi cielo/pavimento + vignetta HUD, come il principale:
    // niente banda piatta sotto lo stage né taglio netto in alto.
    const blend = this.add.graphics().setDepth(2);
    blend.fillGradientStyle(0x100c1c, 0x100c1c, 0x100c1c, 0x100c1c, .9, .9, 0, 0)
      .fillRect(0, img.y, W, 90);
    const shade = this.add.graphics().setDepth(7); // sopra stage/NPC, sotto lottatori/HUD/floater
    shade.fillGradientStyle(0x040414, 0x040414, 0x040414, 0x040414, .62, .62, 0, 0)
      .fillRect(0, 0, W, 190);
    this.stageFx = this.add.container(0, 0).setDepth(5);
    this.npcLayer = this.add.container(0, 0).setDepth(6);
    this.maids = []; this.npcs = []; this.lights = []; this.lanterns = [];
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

  // Parallax stage: sfondo, FX e NPC scorrono a velocità diverse in base
  // al punto medio dei lottatori (e all'altezza del salto), con smoothing.
  updateParallax(dt) {
    const fs = this.match?.fighters;
    if (!fs?.length || !this.stageBox) return;
    const midX = (fs[0].x + fs[1].x) / 2;
    const airY = Math.max(0, GROUND - Math.min(fs[0].y, fs[1].y));
    const tx = clamp((midX - W / 2) / (W / 2), -1, 1);
    const ty = clamp(airY / 320, 0, 1);
    const k = 1 - Math.exp(-dt * 5);
    this.parallax.x += (tx - this.parallax.x) * k;
    this.parallax.y += (ty - this.parallax.y) * k;
    const px = this.parallax.x, py = this.parallax.y;
    if (this.stageImg) this.stageImg.setPosition(this.stageBox.x - px * 26, this.stageBox.y + py * 10);
    if (this.stageVideo && this.stageVideoBox) {
      this.stageVideoBox.imgX = this.stageBox.x - px * 26;
      this.stageVideoBox.imgY = this.stageBox.y + py * 10;
      this.syncStageVideoPosition();
    }
    if (this.stageFx) this.stageFx.x = -px * 12;
    if (this.npcLayer) { this.npcLayer.x = -px * 20; this.npcLayer.y = py * 4; }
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
  // Sheet per-personaggio se caricata, altrimenti null (fallback legacy).
  sheetFor(f, mirror) {
    const suffix = mirror ? "-mirror" : "";
    const texKey = "sheet-" + f.c.id + suffix;
    const atlas = this.cache.json.get(texKey + "-atlas") || {};
    if (!this.textures.exists(texKey) || this.textures.get(texKey).key === "__MISSING" ||
        !atlas.idle_0) return null;
    return { texKey, atlas };
  }
  makeFighterView(side) {
    const shadow = this.add.image(0, 14, "shadow").setAlpha(.55);
    shadow.setDisplaySize(192, 30);
    const charId = CHARS[this.chosen[side]].id;
    const mirror = side === 1 && this.chosen[0] === this.chosen[1];
    const texKey = "sheet-" + charId + (mirror ? "-mirror" : "");
    const hasSheet = this.textures.exists(texKey) &&
      this.textures.get(texKey).key !== "__MISSING" &&
      this.textures.get(texKey).has("idle_0");
    const glow = this.add.image(0, 0, hasSheet ? texKey : "sprites",
      hasSheet ? "idle_0" : undefined)
      .setBlendMode(Phaser.BlendModes.ADD).setAlpha(0).setVisible(false);
    const sprite = this.add.image(0, 0, hasSheet ? texKey : "sprites",
      hasSheet ? "idle_0" : undefined);
    const shield = this.add.graphics();
    // Depth fissa per lato (mai riordinata per x): quando i lottatori si
    // incrociano/sovrappongono l'ordine di disegno non si inverte a
    // frame alterni, niente lampeggiamento da z-order.
    const root = this.add.container(side === 0 ? 340 : 940, GROUND, [shadow, glow, sprite, shield]).setDepth(20 + side);
    return { root, sprite, glow, shadow, shield };
  }
  // Frame semantico dalle nuove sheet: ogni stato/attacco/combo ha la sua
  // sequenza dedicata (walkback, super, dizzy, ko a terra, combo...).
  frameFor(f) {
    const A = f.c.anim, t = this.match.time;
    if (f.ko) {
      // Caduta in 3 tempi dall'inizio del roundEnd, poi resta a terra.
      const k = this.match.phase === "roundEnd" ? this.match.phaseT : 9;
      return A.ko[clamp(Math.floor(k / .5 * A.ko.length), 0, A.ko.length - 1)];
    }
    if (f.winPose) return A.win[loopIndex(t * 6 + f.side * 3, A.win.length)];
    if (f.dizzyT > 0) return A.dizzy[loopIndex(t * 7 + f.side * 3, A.dizzy.length)];
    if (f.hurtT > 0) return A.hurt[clamp(Math.floor((.28 - f.hurtT) / .28 * A.hurt.length), 0, A.hurt.length - 1)];
    if (f.attack) {
      const frames = A[f.attack] || A.punch;
      const a = ATK[f.attack];
      const idx = clamp(Math.floor(f.attackT / a.dur * frames.length), 0, frames.length - 1);
      return frames[idx];
    }
    if (f.dashT > 0) {
      const frames = f.vx * f.facing < 0 ? A.backdash : A.dash;
      return frames[clamp(Math.floor((.18 - f.dashT) / .18 * frames.length), 0, frames.length - 1)];
    }
    if (f.y < GROUND - 1)
      return f.vy < -420 ? A.jump[0] : f.vy < -140 ? A.jump[1] : f.vy <= 140 ? A.jump[2] : f.vy <= 420 ? A.jump[3] : A.jump[4];
    if (f.landT > .05) return A.land[f.landT > .1 ? 0 : 1];
    if (f.blockPose || f.blockT > 0) return A.block[f.blockT > .08 ? 2 : f.blockT > 0 ? 1 : 0];
    if (f.crouch && f.y >= GROUND - 1)
      return A.crouch[loopIndex(t * 5 + f.side * 2, A.crouch.length)];
    if (f.tauntT > 0)
      return A.taunt[clamp(Math.floor((0.9 - f.tauntT) / 0.9 * A.taunt.length), 0, A.taunt.length - 1)];
    if (f.state === "walk") return A.walk[loopIndex(f.walkPhase, A.walk.length)];
    if (f.state === "walkback")
      return A.walkback[loopIndex(f.walkPhase, A.walkback.length)];
    // Idle ping-pong lento: niente salto dall'ultimo frame al primo.
    const rate = (BREATH[f.c.id] || [2.2])[0];
    return A.idle[loopIndex(t * rate * 4.5 + f.side * 6, A.idle.length)];
  }
  // Fallback atlas originale (indici numerici) se la sheet manca.
  legacyFrameFor(f) {
    const A = f.c.animLegacy, t = this.match.time;
    if (f.ko) return f.c.id === "sciascillo" ? A.ko[0] : A.hurt[A.hurt.length - 1];
    if (f.winPose) return A.win[0];
    if (f.hurtT > 0 || f.dizzyT > 0) return A.hurt[f.hurtT > .12 ? 0 : A.hurt.length - 1];
    if (f.attack) {
      const frames = A[LEGACY_ANIM_ALIAS[f.attack] || f.attack] || A.punch;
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
    if (f.state === "walk" || f.state === "walkback" || f.dashT > 0)
      return A.walk[pingpongIndex(f.walkPhase, A.walk.length)];
    const rate = (BREATH[f.c.id] || [2.2])[0];
    return A.idle[pingpongIndex(t * rate * 1.15 + f.side * 2, A.idle.length)];
  }
  drawFighter(f, view, dt = 1/60) {
    const mirror = f.side === 1 && this.match.fighters[0] && this.match.fighters[0].charIdx === f.charIdx;
    const sheet = this.sheetFor(f, mirror);
    let texKey, frameName, fr;
    if (sheet) {
      texKey = sheet.texKey;
      frameName = this.frameFor(f);
      fr = sheet.atlas[frameName] || sheet.atlas.idle_0;
      if (!sheet.atlas[frameName]) frameName = "idle_0";
    } else {
      // Fallback: atlas originale del principale.
      texKey = mirror ? "sprites-mirror" : "sprites";
      const atlas = this.cache.json.get(mirror ? "atlas-mirror" : "atlas") || {};
      const frame = this.legacyFrameFor(f);
      frameName = (mirror ? "fm-" : "f-") + `${f.c.id}_${frame}`;
      fr = atlas[`${f.c.id}_${frame}`] || atlas[`${f.c.id}_0`] || [0, 0, 100, 160, 50];
    }
    const [x, y, w, h, ax] = fr;
    const grounded = f.y >= GROUND - 1;
    let sx = 1, sy = 1, lean = 0, bobY = 0;
    const t = this.match.time;
    // KO: frame a terra dedicato per tutti, niente rotazione hurt.
    // (Solo il fallback legacy ruota ancora hurt per chi non aveva ko.)
    if (f.ko) {
      if (!sheet && f.c.id !== "sciascillo") { lean = f.facing * -1.22; bobY = -18; }
    }
    else if (f.winPose || f.tauntT > 0 || f.dizzyT > 0) { /* frame dedicati, niente respiro sopra */ }
    else if (f.hurtT > 0) { lean = f.facing * -.07; sx = 1.05; sy = .96; }
    else if (f.attack) {
      const a = ATK[f.attack], k = clamp(f.attackT / a.dur, 0, 1);
      lean = f.facing * Math.sin(k * Math.PI) * .06;
      sx = 1 + Math.sin(k * Math.PI) * .04; sy = 1 - Math.sin(k * Math.PI) * .03;
    } else if (!grounded) {
      const st = clamp(Math.abs(f.vy) / 1600, 0, .14);
      sy = 1 + st; sx = 1 - st * .6; lean = f.facing * clamp(f.vx / 5200, -.08, .08);
    } else if (f.state === "walk" || f.state === "walkback") {
      bobY = -Math.abs(Math.sin(f.walkPhase * 2)) * 4;
      // Il lean principale e' gia' nei frame walk/walkback delle sheet.
      lean = (f.state === "walk" ? f.facing : -f.facing) * .03;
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
    if (f.landT > 0) { const k = f.landT / .16; sy *= 1 - .06 * k; sx *= 1 + .05 * k; }
    if (f.dashT > 0 && !sheet) { lean = f.facing * .14; sx *= 1.08; sy *= .94; }
    for (const spr of [view.sprite, view.glow]) {
      spr.setTexture(texKey, frameName);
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
    // Alpha monotona verso il target + visibilita' con isteresi: il glow
    // ADD non poppa/oscilla quando i lottatori sono vicini.
    view.glow.alpha += (glowTarget - view.glow.alpha) * Math.min(1, dt * 14);
    view.glow.setVisible(glowTarget > 0 || view.glow.alpha > .02);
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
    if (f.confuseT > 0 && !f.ko) {
      // Lettera Minatoria attiva: spirale viola sopra la testa finche'
      // i comandi restano invertiti (3s), leggibile in partita.
      g.fillStyle(0xb44dff, 1);
      for (let i = 0; i < 3; i++) {
        const a = t * 5 + i * 2.1;
        g.fillCircle(Math.cos(a) * 46, -368 + Math.sin(a) * 12, 7);
      }
      g.lineStyle(3, 0xd18cff, .8);
      g.beginPath(); g.arc(0, -368, 46, t * 5, t * 5 + 4.2, false); g.strokePath();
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
  showSpecialBanner(f, isSuper) {
    this.clearSpecialBanner();
    // Regola Francesco: niente occhi durante speciale/super. Resta solo
    // una fascia sottile col nome della mossa, senza coprire l'azione.
    const banner = this.add.container(0, 0).setDepth(60);
    const bg = this.add.graphics();
    bg.fillStyle(0x0a0a10, .88).fillRect(-40, 440, W + 80, 64);
    bg.fillStyle(0xe1061b, 1).fillRect(-40, 440, W + 80, 5).fillRect(-40, 499, W + 80, 5);
    const label = this.add.text(W/2, 472,
      `${f.c.name.toUpperCase()} — ${(isSuper ? f.c.super : f.c.special).toUpperCase()}`,
      { fontFamily: FONT, fontSize: "32px", fontStyle: "italic", color: "#ffffff",
        stroke: "#8f0a18", strokeThickness: 6 }).setOrigin(.5);
    banner.add([bg, label]);
    const dir = f.side === 0 ? 1 : -1;
    banner.x = dir * W * .55; banner.alpha = 0;
    this.tweens.add({ targets: banner, x: 0, alpha: 1, duration: 150, ease: "Cubic.easeOut" });
    label.setScale(.7);
    this.tweens.add({ targets: label, scale: 1, duration: 200, delay: 60, ease: "Back.easeOut" });
    this.tweens.add({ targets: banner, x: -dir * W * .55, alpha: 0, delay: isSuper ? 650 : 430,
      duration: 180, ease: "Quad.easeIn",
      onComplete: () => {
        this.tweens.killTweensOf(label);
        banner.destroy();
        if (this.specialBanner === banner) this.specialBanner = null;
      } });
    this.specialBanner = banner;
  }
  clearSpecialBanner() {
    if (!this.specialBanner) return;
    const banner = this.specialBanner;
    this.specialBanner = null;
    this.tweens.killTweensOf(banner);
    for (const child of banner.list) this.tweens.killTweensOf(child);
    banner.destroy();
  }

  spawnProjectileView(p, f) {
    let spr;
    // Burst allo spawn per ogni speciale/super (carro e lettera inclusi),
    // alla pari di cartucce/Emil/Zaku: niente proiettili che poppano muti.
    if (p.delay <= 0 && p.kind !== "shell") {
      this.sparks(p.x, p.y, f.c.accent, p.kind === "tank" ? 20 : 12, 420);
      this.ring(p.x, p.y, f.c.accent, p.kind === "tank" ? 120 : 80);
    }
    if (p.kind === "shell") {
      // Colpo del Renault FT: tracciante allungato, non un puntino.
      spr = this.add.image(p.x, p.y, "dot").setTint(0xffc040)
        .setBlendMode(Phaser.BlendModes.ADD);
      spr.setScale(1.15, .22);
      spr.setRotation(Math.atan2(p.vy, p.vx));
    } else if (p.img && this.hudTex("spec-" + p.img)) {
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
      if (p.kind === "shell" && Math.random() < .75)
        this.sparks(p.x - Math.sign(p.vx) * 26, p.y, 0xffb020, 1, 60);
      if (p.kind === "tank" && Math.random() < .5)
        this.sparks(p.x - Math.sign(p.vx) * 120, GROUND - 6, 0x9a8a70, 1, 90);
      const pulse = 1 + Math.sin(this.match.time * 16 + p.x * .02) * .16;
      p.spriteGlow.setScale(Math.min(p.size, 350) / 360 * pulse);
      p.spriteGlow.setAlpha(.18 + .08 * Math.sin(this.match.time * 16 + p.x * .02));
    }
  }

  /* ---------- HUD ---------- */
  // Grafiche HUD di Francesco (assets/hud/): cornici vita, timer, super,
  // annunci. Ogni elemento ha fallback disegnato se la texture manca.
  hudTex(key) {
    return this.textures.exists(key) && this.textures.get(key).key !== "__MISSING";
  }
  hudImg(x, y, key, w, h, depth = 56) {
    if (!this.hudTex(key)) return null;
    const img = this.add.image(x, y, key).setDepth(depth);
    if (w) img.setDisplaySize(w, h || w * img.height / img.width);
    return img;
  }
  // Ombra/bagliore controllato: copia tinta sotto l'elemento, così le
  // grafiche di Francesco staccano dal video senza aloni bianchi.
  hudText(x, y, txt, style) {
    const t = this.add.text(x, y, txt, style);
    if (t.setShadow) t.setShadow(2, 2, "#000", 2, true, true);
    return t;
  }
  hudShadow(x, y, key, w, h, depth = 55, tint = 0x000000, alpha = .48) {
    const img = this.hudImg(x + 3, y + 5, key, w, h, depth);
    if (img) img.setTint(tint).setAlpha(alpha);
    return img;
  }
  buildHud() {
    // Velo scuro graduale solo dietro HUD alto/basso: leggibilità senza
    // barra nera e senza coprire il centro del video-stage.
    const veil = this.add.graphics().setDepth(54);
    veil.fillGradientStyle(0x05050f, 0x05050f, 0x05050f, 0x05050f, .62, .62, 0, 0)
      .fillRect(0, 0, W, 168);
    veil.fillGradientStyle(0x05050f, 0x05050f, 0x05050f, 0x05050f, 0, 0, .58, .58)
      .fillRect(0, H - 132, W, 132);
    this.hud = this.add.graphics().setDepth(57);
    this.prevWins = [0, 0]; this.prevCombo = [0, 0]; this.superFull = [false, false];
    // Cornici vita Player1/Player2 più presenti (532x99) con ombra.
    this.healthShadows = [0, 1].map(i =>
      this.hudShadow(i === 0 ? 272 : W - 272, 59, "hud-health-p" + (i + 1), 532, 99));
    this.healthFrames = [0, 1].map(i =>
      this.hudImg(i === 0 ? 272 : W - 272, 59, "hud-health-p" + (i + 1), 532, 99, 56));
    // Ritratto ritagliato a rombo/esagono dentro la cornice, con bordo.
    this.hudPortraits = [0, 1].map(i => {
      const key = "portrait-" + CHARS[this.chosen[i]].id;
      if (!this.hudTex(key)) return null;
      const cx = i === 0 ? 72 : W - 72, cy = 61;
      const tex = this.textures.get(key);
      const img = this.add.image(cx, cy, key, tex.has("hud") ? "hud" : undefined)
        .setDisplaySize(82, 70).setDepth(58);
      if (i === 1) img.setFlipX(true);
      const pts = [[-44, 0], [-22, -34], [24, -34], [44, 0], [22, 34], [-24, 34]]
        .map(([dx, dy]) => ({ x: cx + (i === 0 ? dx : -dx), y: cy + dy }));
      if (this.make && this.make.graphics) {
        const maskG = this.make.graphics({}, false);
        maskG.fillStyle(0xffffff, 1).fillPoints(pts, true);
        img.setMask(maskG.createGeometryMask());
      }
      const border = this.add.graphics().setDepth(59);
      for (const [width, color, alpha] of [[3, CHARS[this.chosen[i]].accent, .95], [1, 0xffffff, .75]]) {
        border.lineStyle(width, color, alpha);
        pts.forEach((p, k) => {
          const q = pts[(k + 1) % pts.length];
          border.lineBetween(p.x, p.y, q.x, q.y);
        });
      }
      return img;
    });
    // Nome reale centrato sulla piastra che copre PLAYER 1/2 stampato.
    this.nameTexts = [0, 1].map(i => {
      const t = this.hudText(i === 0 ? 176 : W - 176, 32,
        CHARS[this.chosen[i]].name, {
          fontFamily: FONT, fontSize: "22px", color: "#ffffff", stroke: "#000", strokeThickness: 5,
        }).setOrigin(.5, .5).setDepth(59);
      if (t.width > 154 && t.setFontSize)
        t.setFontSize(Math.max(16, Math.floor(22 * 154 / t.width)));
      return t;
    });
    // Timer centrale grande con cornice 99 dello sheet, numero dinamico.
    this.timerShadow = this.hudShadow(W/2, 60, "hud-timer-frame", 164, 102);
    this.timerFrame = this.hudImg(W/2, 60, "hud-timer-frame", 164, 102, 56);
    this.timerText = this.hudText(W/2, 60, "60", { fontFamily: FONT, fontSize: "48px", color: "#fff",
      stroke: "#000", strokeThickness: 7 }).setOrigin(.5, .5).setDepth(59);
    // Punti round: medaglie P1, stelle P2, visibili anche da spente.
    this.roundIcons = [0, 1].map(i => [0, 1].map(k => {
      const img = this.hudImg(i === 0 ? 438 + k * 46 : W - 438 - k * 46, 132,
        i === 0 ? "hud-medal" : "hud-star", 44, 46, 58);
      if (img) img.setAlpha(.30).setTint(0x8a93a3);
      return img;
    }));
    // Stun/guard discreti ma leggibili sotto le barre vita.
    this.stunImgs = [0, 1].map(i => this.hudImg(i === 0 ? 176 : W - 176, 136, "hud-stun-bar", 116, 22, 56));
    this.guardImgs = [0, 1].map(i => this.hudImg(i === 0 ? 292 : W - 292, 136, "hud-guard-bar", 116, 22, 56));
    for (const i of [0, 1]) {
      this.add.text(i === 0 ? 176 : W - 176, 116, "STUN", { fontFamily: FONT, fontSize: "11px",
        color: "#ffd21f", stroke: "#000", strokeThickness: 4 }).setOrigin(.5).setDepth(58);
      this.add.text(i === 0 ? 292 : W - 292, 116, "GUARD", { fontFamily: FONT, fontSize: "11px",
        color: "#54d8ff", stroke: "#000", strokeThickness: 4 }).setOrigin(.5).setDepth(58);
    }
    // Super per entrambi in basso, nella fascia centrale libera dai
    // pulsanti touch agli angoli; bagliore arancio quando è MAX.
    this.superGlows = [0, 1].map(i => {
      const img = this.hudImg(i === 0 ? 520 : W - 520, 684, "hud-super-max", 262, 62, 55);
      if (img) img.setTint(0xff7a00).setAlpha(0).setBlendMode(Phaser.BlendModes.ADD);
      return img;
    });
    this.superImgs = [0, 1].map(i => {
      const img = this.hudImg(i === 0 ? 520 : W - 520, 684, "hud-super-bar", 238, 48, 56);
      if (img && i === 1) img.setFlipX(true);
      return img;
    });
    this.superLabels = [0, 1].map(i => this.hudText(i === 0 ? 520 : W - 520, 650,
      (i === 0 ? "P1" : "P2") + " SUPER", {
        fontFamily: FONT, fontSize: "15px", color: "#9fdcff", stroke: "#000", strokeThickness: 4,
      }).setOrigin(.5).setDepth(58));
    this.comboTexts = [0, 1].map(i => this.hudText(i === 0 ? 48 : W - 48, 190, "", {
      fontFamily: FONT, fontSize: "44px", fontStyle: "italic", color: "#ff4657",
      stroke: "#5a0a12", strokeThickness: 6 }).setOrigin(i === 0 ? 0 : 1, .5).setDepth(59));
    this.comboBadges = [0, 1].map(i => {
      const img = this.hudImg(i === 0 ? 126 : W - 126, 250, "hud-combo3", 168, 92, 58);
      if (img) img.setVisible(false);
      return img;
    });
    this.counterImg = this.hudImg(W/2, 238, "hud-counter", 252, 98, 60);
    if (this.counterImg) this.counterImg.setVisible(false);
    this.announceShadow = this.add.image(W/2 + 5, 305, this.hudTex("hud-round1") ? "hud-round1" : "dot")
      .setDepth(59).setVisible(false).setRotation(-.02).setTint(0x000000).setAlpha(.52);
    this.announceImg = this.add.image(W/2, 300, this.hudTex("hud-round1") ? "hud-round1" : "dot").setDepth(60).setVisible(false).setRotation(-.02);
    this.announceText = this.hudText(W/2, 300, "", { fontFamily: FONT, fontSize: "72px",
      fontStyle: "italic", color: "#fff", stroke: "#8f0a18", strokeThickness: 8 }).setOrigin(.5).setDepth(60);
    this.trainingText = this.add.text(W/2 - 90, 164, "", { fontFamily: "Arial", fontSize: "17px", color: "#fff",
      backgroundColor: "rgba(0,0,0,.72)", padding: { x: 10, y: 8 }, align: "center" }).setOrigin(.5, 0).setDepth(58).setVisible(this.mode === "training");
    // Training: mosse e combo sempre a schermo (pannello destro, sopra
    // il manichino ma semitrasparente; combo/contatore restano a sinistra).
    const tc = CHARS[this.chosen[0]];
    this.trainingMovesText = this.add.text(W - 318, 158,
      `MOSSE — ${tc.name.toUpperCase()}\n` +
      "F pugno • G calcio\n" +
      "S+F basso • S+G spazzata\n" +
      "W salto • in aria F/G\n" +
      "J presa • Shift dash\n" +
      "Indietro = parata\n" +
      `H ${tc.special}\n` +
      `U ULTRA ${tc.super} 100%\n` +
      "Pad: □ pugno △ calcio R1/R2\n" +
      "COMBO\n" +
      "F→F→G • F→F→F\n" +
      "F→G • G→F\n" +
      "S+F→S+F→S+G\n" +
      "salto+G→F→G\n" +
      "dash+G • cancel H/U\n" +
      "B hitbox • Q menu",
      { fontFamily: "Arial", fontSize: "15px", color: "#fff", lineSpacing: 4,
        backgroundColor: "rgba(0,0,0,.68)", padding: { x: 10, y: 8 } })
      .setOrigin(0, 0).setDepth(58).setVisible(this.mode === "training");
    this.hitboxG = this.add.graphics().setDepth(38);
    this.pauseDim = this.add.rectangle(W/2, H/2, W, H, 0x050418, .66).setDepth(69).setVisible(false);
    this.pauseText = this.add.text(W/2, H/2, "PAUSA", { fontFamily: FONT, fontSize: "64px",
      fontStyle: "italic", color: "#fff", stroke: "#8f0a18", strokeThickness: 8 })
      .setOrigin(.5).setDepth(70).setVisible(false);
  }
  showCounter(side) {
    if (!this.counterImg) { this.floater(side === 0 ? 240 : W - 240, 238, "COUNTER!", "#ffb020", 34); return; }
    this.tweens.killTweensOf(this.counterImg);
    const base = 252 / this.counterImg.width;
    this.counterImg.setPosition(side === 0 ? 252 : W - 252, 306).setVisible(true).setAlpha(1);
    this.counterImg.setScale(base * 1.35);
    this.tweens.add({ targets: this.counterImg, scale: base, duration: 180, ease: "Back.easeOut" });
    this.tweens.add({ targets: this.counterImg, alpha: 0, delay: 650, duration: 280,
      onComplete: () => this.counterImg.setVisible(false) });
  }
  announce(txt) {
    this.tweens.killTweensOf(this.announceText);
    this.announceText.setAlpha(1).setVisible(!!txt);
    // Annunci grafici di Francesco; fallback ai vecchi annunci/testo.
    const hudKey = { "ROUND 1":"hud-round1", "ROUND 2":"hud-round2",
      "ROUND 3":"hud-round3", "FINAL ROUND":"hud-final-round", "FIGHT!":"hud-fight",
      "K.O.!":"hud-ko", "DOUBLE K.O.":"hud-double-ko", "PERFECT":"hud-perfect" }[txt];
    const oldKey = { "ROUND 1":"round1", "ROUND 2":"round2", "ROUND 3":"round3",
      "FIGHT!":"fight", "K.O.!":"ko", "TEMPO!":"tempo" }[txt];
    const key = hudKey && this.hudTex(hudKey) ? hudKey : oldKey ? "ann-" + oldKey : null;
    if (key && this.hudTex(key)) {
      this.announceImg.setTexture(key).setVisible(true);
      this.announceShadow.setTexture(key).setVisible(true);
      const big = txt === "FIGHT!" || txt === "K.O.!" || txt === "DOUBLE K.O.";
      const maxW = big ? 680 : txt === "PERFECT" ? 600 : 540;
      const target = Math.min(maxW / this.announceImg.width, 300 / this.announceImg.height);
      const cy = big ? 296 : 284;
      this.announceImg.setPosition(W/2, cy).setAlpha(1);
      this.announceShadow.setPosition(W/2 + 5, cy + 6).setAlpha(.52);
      this.tweens.killTweensOf(this.announceImg);
      this.tweens.killTweensOf(this.announceShadow);
      this.announceImg.setScale(target * 1.45);
      this.announceShadow.setScale(target * 1.45);
      this.tweens.add({ targets: [this.announceImg, this.announceShadow], scale: target,
        duration: 300, ease: "Back.easeOut" });
      this.announceText.setText("");
      // ROUND -> FIGHT! diretto, niente READY: hold ROUND sotto gli .8s
      // a cui Match annuncia FIGHT!.
      const hold = txt === "FIGHT!" ? 500 :
        txt.startsWith("ROUND") || txt === "FINAL ROUND" ? 700 : 1050;
      this.tweens.add({ targets: [this.announceImg, this.announceShadow], alpha: 0,
        scale: target * 1.06, delay: hold, duration: 280, ease: "Sine.easeInOut",
        onComplete: () => { this.announceImg.setVisible(false); this.announceShadow.setVisible(false); } });
    } else {
      this.announceImg.setVisible(false);
      this.announceShadow.setVisible(false);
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
      const hpFrac = clamp(f.hp / f.c.maxHp, 0, 1), ghostFrac = clamp(f.dhp / f.c.maxHp, 0, 1);
      if (this.healthFrames[i]) {
        // Interno barra nella cornice 532x99: P1 x120..533, P2 x747..1160.
        const bx = i === 0 ? 120 : W - 533, bw = 413, by = 54, bh = 18;
        g.fillStyle(0x07070f, .96).fillRect(bx, by, bw, bh); // copre il verde stampato
        const ghostW = bw * ghostFrac, hpW = bw * hpFrac;
        const gx0 = i === 0 ? bx : bx + bw - ghostW;
        const hx0 = i === 0 ? bx : bx + bw - hpW;
        g.fillStyle(0xffd23f, .62).fillRect(gx0, by, ghostW, bh);
        const hpCol = hpFrac > .5 ? 0x39d353 : hpFrac > .25 ? 0xffb020 : 0xff2233;
        const hpDark = hpFrac > .5 ? 0x159947 : hpFrac > .25 ? 0xd97706 : 0xb30d1e;
        g.fillStyle(hpCol, 1).fillRect(hx0, by, hpW, bh);
        g.fillStyle(hpDark, .85).fillRect(hx0, by + 12, hpW, 6);
        g.fillStyle(0xffffff, .34).fillRect(hx0, by, hpW, 5);
        if (hpW > 3) g.fillStyle(0xffffff, .9)
          .fillRect(i === 0 ? bx + hpW - 3 : bx + bw - hpW, by, 3, bh);
        g.fillStyle(0x000000, .38);
        for (let k = 1; k < 10; k++) g.fillRect(bx + bw * k / 10, by, 2, bh);
        // Vita bassa: cornice/nome pulsano, senza tween ricreati a frame.
        const low = hpFrac > 0 && hpFrac <= .25;
        const pulse = low && Math.sin(this.match.time * 10) > 0;
        this.healthFrames[i].setTint(pulse ? 0xffb3ba : 0xffffff);
        this.nameTexts[i].setColor(low ? "#ff4657" : "#ffffff");
        // Piastra trapezoidale a copertura totale di PLAYER 1/2 stampato
        // e della sua ombra (+3,+5): niente testo residuo ai bordi.
        const plate = (i === 0
          ? [[90, 13], [244, 13], [262, 52], [108, 52]]
          : [[W - 244, 13], [W - 90, 13], [W - 108, 52], [W - 262, 52]])
          .map(([x, y]) => ({ x, y }));
        const plateTop = i === 0 ? 0x12365f : 0x5f1220;
        g.fillGradientStyle(plateTop, plateTop, 0x050914, 0x050914, .98, .98, .98, .98)
          .fillPoints(plate, true);
        g.lineStyle(2, CHARS[this.chosen[i]].accent, .95);
        plate.forEach((p, k) => {
          const q = plate[(k + 1) % plate.length];
          g.lineBetween(p.x, p.y, q.x, q.y);
        });
        g.lineStyle(1, 0xffffff, .45)
          .lineBetween(plate[0].x + 8, 17, plate[1].x - 8, 17);
      } else {
        // Fallback senza asset: barre disegnate come v1.0.15.
        const w = 500, x = i === 0 ? 24 : W - 24 - w;
        g.fillStyle(0x000000, .65).fillRect(x, 48, w, 20);
        g.lineStyle(2, 0xffffff, .8).strokeRect(x, 48, w, 20);
        const ghostW = w * ghostFrac, hpW = w * hpFrac;
        g.fillStyle(0xffd23f, .55).fillRect(i === 0 ? x : x + w - ghostW, 50, ghostW, 16);
        g.fillStyle(0xff2233, 1).fillRect(i === 0 ? x : x + w - hpW, 50, hpW, 16);
      }
      // Super in basso: riempimento dinamico, grafica MAX a energia piena.
      const enFrac = clamp(f.energy / 100, 0, 1);
      const simg = this.superImgs[i];
      if (simg) {
        const full = enFrac >= 1 && this.hudTex("hud-super-max");
        const want = full ? "hud-super-max" : "hud-super-bar";
        if (simg.texture.key !== want) {
          simg.setTexture(want);
          simg.setDisplaySize(full ? 254 : 238, full ? 58 : 48);
          // MAX mai specchiato (testo illeggibile): flip solo barra base P2.
          simg.setFlipX(i === 1 && !full);
        }
        if (full && !this.superFull[i]) {
          this.tweens.add({ targets: simg, scaleX: simg.scaleX * 1.08, scaleY: simg.scaleY * 1.12,
            duration: 150, yoyo: true, ease: "Back.easeOut" });
        }
        this.superFull[i] = full;
        if (this.superGlows[i]) this.superGlows[i]
          .setAlpha(full ? .34 + .18 * Math.sin(this.match.time * 8) : 0);
        if (!full) {
          const bx = i === 0 ? 420 : W - 610, bw = 190;
          g.fillStyle(0x07070f, .92).fillRect(bx, 677, bw, 14);
          const enW = bw * enFrac, ex = i === 0 ? bx : bx + bw - enW;
          g.fillStyle(0x29b6ff, 1).fillRect(ex, 677, enW, 14);
          g.fillStyle(0x0b5f9e, .9).fillRect(ex, 686, enW, 5);
          g.fillStyle(0xffffff, .34).fillRect(ex, 677, enW, 4);
          if (enW > 3) g.fillStyle(0xd8f6ff, .95)
            .fillRect(i === 0 ? bx + enW - 3 : bx + bw - enW, 677, 3, 14);
          g.fillStyle(0x000000, .82);
          for (let k = 1; k < 4; k++) g.fillRect(bx + bw * k / 4, 677, 3, 14);
        }
        this.superLabels[i]
          .setText((i === 0 ? "P1" : "P2") + (full ? " SUPER MAX!" : " SUPER"))
          .setColor(full ? "#ffb020" : "#9fdcff");
      } else {
        const w = 238, x = i === 0 ? 401 : W - 401 - w;
        g.fillStyle(0x000000, .65).fillRect(x, 675, w, 16);
        g.lineStyle(1, 0xffffff, .6).strokeRect(x, 675, w, 16);
        const enW = w * enFrac;
        g.fillStyle(enFrac >= 1 ? 0xff7a00 : 0xffb020, 1)
          .fillRect(i === 0 ? x : x + w - enW, 676, enW, 14);
      }
      // Stun (accumulo verso stordimento) e guard (blockstun/parata).
      const stunFrac = clamp((f.dmgWindow || 0) / 42, 0, 1);
      const guardFrac = f.blocking || f.blockT > 0 ? 1 : clamp((f.blockStunT || 0) / .28, 0, 1);
      const sx = i === 0 ? 128 : W - 224, gx = i === 0 ? 244 : W - 340;
      g.fillStyle(0x07070f, .9).fillRect(sx, 129, 96, 14).fillRect(gx, 129, 96, 14);
      g.fillStyle(0xffd21f, 1).fillRect(i === 0 ? sx : sx + 96 - 96 * stunFrac, 129, 96 * stunFrac, 14);
      g.fillStyle(0xffffff, .28).fillRect(i === 0 ? sx : sx + 96 - 96 * stunFrac, 129, 96 * stunFrac, 4);
      g.fillStyle(0x29b6ff, 1).fillRect(i === 0 ? gx : gx + 96 - 96 * guardFrac, 129, 96 * guardFrac, 14);
      g.fillStyle(0xffffff, .28).fillRect(i === 0 ? gx : gx + 96 - 96 * guardFrac, 129, 96 * guardFrac, 4);
      // Combo: contatore dinamico + badge grafico 3/10 HIT, pop a ogni colpo.
      const combo = this.match.combo[i];
      this.comboTexts[i].setText(combo >= 2 ? combo + " COLPI!" : "");
      if (combo > this.prevCombo[i] && combo >= 2) {
        this.tweens.killTweensOf(this.comboTexts[i]);
        this.comboTexts[i].setScale(1.22);
        this.tweens.add({ targets: this.comboTexts[i], scale: 1, duration: 150, ease: "Back.easeOut" });
      }
      this.prevCombo[i] = combo;
      const badge = this.comboBadges[i];
      if (badge) {
        const want = combo >= 10 ? "hud-combo10" : "hud-combo3";
        if (badge.texture.key !== want && this.hudTex(want)) badge.setTexture(want).setDisplaySize(168, 92);
        badge.setVisible(combo >= 3);
      }
    });
    // Punti round: medaglie/stelle accese o spente; fallback cerchi oro.
    for (let i = 0; i < 2; i++) for (let k = 0; k < 2; k++) {
      const img = this.roundIcons[i][k], won = k < this.match.wins[i];
      if (img) {
        if (won) img.setAlpha(1).clearTint(); else img.setAlpha(.30).setTint(0x8a93a3);
        if (won && this.prevWins[i] <= k && this.match.wins[i] > this.prevWins[i]) {
          const baseX = 44 / img.width, baseY = 46 / img.height;
          img.setScale(baseX * 1.45, baseY * 1.45);
          this.tweens.add({ targets: img, scaleX: baseX, scaleY: baseY,
            duration: 320, ease: "Back.easeOut" });
        }
      } else {
        const x = i === 0 ? 438 + k * 46 : W - 438 - k * 46;
        if (won) g.fillStyle(0xffd21f, 1).fillCircle(x, 132, 11);
        g.lineStyle(2, 0xd7dde8, .85).strokeCircle(x, 132, 11);
      }
    }
    this.prevWins = [...this.match.wins];
    // Timer: cornice sheet con centro coperto, o riquadro fallback.
    if (this.timerFrame) {
      g.fillStyle(0x07070f, .97).fillRoundedRect(W/2 - 42, 34, 84, 52, 9);
      g.lineStyle(2, 0xff7a00, .75).strokeRoundedRect(W/2 - 42, 34, 84, 52, 9);
    } else {
      g.fillStyle(0x050514, .88).fillRoundedRect(W/2 - 52, 18, 104, 72, 12);
      g.lineStyle(3, 0xffffff, .9).strokeRoundedRect(W/2 - 52, 18, 104, 72, 12);
    }
    this.timerText.setText(this.mode === "training" ? "∞" : String(Math.max(0, Math.ceil(this.match.timer))));
    const lowTime = this.mode !== "training" && this.match.timer <= 10;
    this.timerText.setColor(lowTime ? "#ff2233" : "#ffffff");
    this.timerText.setScale(lowTime ? 1 + .07 * Math.sin(this.match.time * 10) : 1);
    if (this.mode === "training") {
      this.trainingText.setText(
        `ALLENAMENTO — avversario fermo • B: hitbox ${this.showHitbox ? "ON" : "OFF"}
Ultima mossa: ${this.match.lastMove}
` +
        `Combo: ${this.match.combo[0]} colpi • Ultra 100% • Vita ricarica a zero`);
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

  startStageVideoAsync(bw, bh, imgX, imgY, src) {
    // Niente Phaser Video: in Phaser 3.60 play()/stop() usano
    // requestVideoFrameCallback senza guardie e la guardia introdotta
    // per evitare freeze impediva proprio il load nei browser senza
    // rVFC (poster statico dal vivo). Usiamo un HTMLVideoElement DOM
    // dietro il canvas trasparente: autoplay muto standard, nessuna
    // dipendenza da rVFC, partita mai bloccata.
    const token = this.stageVideoToken;
    let vid;
    try {
      const canvas = this.game && this.game.canvas;
      const parent = canvas && canvas.parentElement;
      if (!parent || typeof document === "undefined" || !document.createElement) return;
      // Niente doppioni in rematch/rientro scena.
      parent.querySelectorAll?.(".stage-video").forEach(el => el.remove());
      vid = document.createElement("video");
      vid.className = "stage-video";
      vid.muted = true; vid.defaultMuted = true; vid.loop = true;
      vid.autoplay = true; vid.playsInline = true; vid.preload = "auto";
      vid.setAttribute("muted", ""); vid.setAttribute("playsinline", "");
      vid.setAttribute("aria-hidden", "true");
      vid.style.opacity = "0"; // poster finché non gioca davvero
      vid.src = (src || this.stage?.video || "") + "?v=1.3.0-alpha";
      this.stageVideo = vid;
      this.stageVideoBox = { bw, bh, imgX, imgY };
      const sync = () => this.syncStageVideoPosition();
      const onPlaying = () => {
        if (token !== this.stageVideoToken || this.stageVideo !== vid) return;
        sync();
        vid.style.opacity = "1";
        // Via poster e cielo opachi: si vede il video dietro il canvas.
        // Blend/shade/HUD/lottatori Phaser restano sopra.
        this.stageImg?.setVisible(false);
        this.stageSky?.setVisible(false);
        console.info("[ABA] video stage DOM in riproduzione");
      };
      const onError = () => {
        console.warn("[ABA] video stage DOM errore, resta poster");
        if (this.stageVideo === vid) this.destroyStageVideo();
      };
      const retry = () => { if (this.stageVideo === vid && !this.paused && !document.hidden) this.playStageVideo(); };
      vid.addEventListener("playing", onPlaying);
      vid.addEventListener("canplay", retry);
      vid.addEventListener("error", onError);
      window.addEventListener("resize", sync);
      document.addEventListener("fullscreenchange", sync);
      window.addEventListener("pointerdown", retry);
      window.addEventListener("keydown", retry);
      this.scale?.on?.("resize", sync);
      this.stageVideoCleanup = () => {
        vid.removeEventListener("playing", onPlaying);
        vid.removeEventListener("canplay", retry);
        vid.removeEventListener("error", onError);
        window.removeEventListener("resize", sync);
        document.removeEventListener("fullscreenchange", sync);
        window.removeEventListener("pointerdown", retry);
        window.removeEventListener("keydown", retry);
        this.scale?.off?.("resize", sync);
        if (this.stageVideoTimeout) { clearTimeout(this.stageVideoTimeout); this.stageVideoTimeout = null; }
      };
      parent.appendChild(vid);
      sync();
      // Timeout generoso: se non parte, poster e partita giocabile.
      // Non distruggere a 8s se sta ancora caricando su rete lenta:
      // a 20s senza playing si rinuncia per questo match.
      this.stageVideoTimeout = setTimeout(() => {
        if (token === this.stageVideoToken && this.stageVideo === vid && vid.paused) {
          console.warn("[ABA] video stage DOM timeout, resta poster");
          this.destroyStageVideo();
        }
      }, 20000);
      vid.load?.();
      if (!this.paused && !document.hidden) this.playStageVideo();
      console.info("[ABA] video stage DOM agganciato");
    } catch (e) {
      console.warn("[ABA] video stage DOM non avviato, resta poster:", e);
      this.destroyStageVideo();
    }
  }
  syncStageVideoPosition() {
    const vid = this.stageVideo, box = this.stageVideoBox;
    const canvas = this.game && this.game.canvas;
    const parent = canvas && canvas.parentElement;
    if (!vid || !box || !canvas || !parent || !canvas.getBoundingClientRect) return;
    try {
      const cr = canvas.getBoundingClientRect();
      const pr = parent.getBoundingClientRect();
      const sx = cr.width / W, sy = cr.height / H;
      vid.style.left = `${cr.left - pr.left + (box.imgX ?? (W - box.bw) / 2) * sx}px`;
      vid.style.top = `${cr.top - pr.top + box.imgY * sy}px`;
      vid.style.width = `${box.bw * sx}px`;
      vid.style.height = `${box.bh * sy}px`;
    } catch (e) { console.warn("[ABA] sync video stage:", e); }
  }
  playStageVideo() {
    try {
      const p = this.stageVideo?.play?.();
      if (p && p.catch) p.catch(e => console.warn("[ABA] autoplay video in attesa di interazione:", e?.name || e));
    } catch (e) { console.warn("[ABA] play video stage:", e); }
  }
  pauseStageVideo() {
    try { this.stageVideo?.pause?.(); }
    catch (e) { console.warn("[ABA] pausa video:", e); }
  }
  resumeStageVideo() {
    if (!this.stageVideo || document.hidden || this.paused) return;
    this.syncStageVideoPosition();
    this.playStageVideo();
  }
  destroyStageVideo() {
    this.stageVideoToken = (this.stageVideoToken || 0) + 1; // invalida attach tardivi
    this.pendingStageVideo = null;
    try { if (this.stageVideoCleanup) { this.stageVideoCleanup(); this.stageVideoCleanup = null; } }
    catch (e) { console.warn("[ABA] cleanup video:", e); this.stageVideoCleanup = null; }
    if (this.stageVideoTimeout) { clearTimeout(this.stageVideoTimeout); this.stageVideoTimeout = null; }
    // Ripristina poster/cielo per menu/rematch/fallback.
    try { this.stageImg?.setVisible(true); this.stageSky?.setVisible(true); } catch (e) {}
    if (!this.stageVideo) return;
    const vid = this.stageVideo; this.stageVideo = null; this.stageVideoBox = null;
    try { vid.pause?.(); } catch (e) {}
    try { vid.removeAttribute?.("src"); vid.load?.(); } catch (e) {}
    try { vid.remove?.(); } catch (e) { console.warn("[ABA] remove video:", e); }
  }
  setPaused(on) {
    this.paused = on;
    this.pauseText.setVisible(on); this.pauseDim.setVisible(on);
    if (on) { pauseBgm(); this.tweens.pauseAll(); this.pauseStageVideo(); }
    else { resumeBgm(); this.tweens.resumeAll(); this.resumeStageVideo(); }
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
    // Lettera Minatoria: comandi invertiti per umano e CPU.
    [inp0, inp1].forEach((inp, i) => {
      if (m.fighters[i].confuseT > 0) invertInput(inp);
    });
    return [inp0, inp1];
  }

  update(time, deltaMs) {
    if (this.noStage || !this.match) {
      try { pollPads(); } catch (e) { /* watchdog/menu resta */ }
      if (wasPressed("Enter") || wasPressed("Space") || wasPressed("Escape")) this.goTitleNoStage?.();
      clearPressed();
      return;
    }
    pollPads();
    if (wasPressed("KeyM")) { audioInit(); toggleMute(); }
    if (wasPressed("KeyF") && this.match.phase === "matchEnd") this.scale.toggleFullscreen();
    if (wasPressed("KeyQ")) { clearPressed(); stopVoices(); resumeBgm(); this.destroyStageVideo(); this.scene.start("Title"); return; }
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

    this.updateParallax(dt);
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
