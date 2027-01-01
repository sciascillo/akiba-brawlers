// Scena di combattimento Phaser: rendering stage/NPC/lottatori, HUD, effetti,
// pausa, touch. La logica pura sta in src/game/match.js.
import { W, H, GROUND, CHARS, STAGES, ATK, stageIdxForMode, resolveCharIdx } from "../data.js?v=1.36.8";
import { Match } from "../game/match.js?v=1.36.8";
import { aiInput } from "../game/ai.js?v=1.36.8";
import { P1, P2, humanInput, emptyInput, invertInput, wasPressed, pollPads, clearPressed, touchState } from "../input.js?v=1.36.8";
import { audioInit, pauseBgm, resumeBgm, stopVoices, toggleMute } from "../audio.js?v=1.36.8";
import { pingpongIndex, breath } from "../game/anim.js?v=1.36.8";
import { beginSceneLoad, queueFightAssets, registerSheetFrames,
  registerPortraitFrames,
  ensureGeneratedTextures, hideLoading } from "../loader.js?v=1.36.8";
// Respiro idle per personaggio: [rate, ampiezza scala, bob px]
const BREATH = { sciascillo:[2.0,.020,2.0], bass:[2.6,.016,1.6], zechs:[1.7,.024,2.4],
  momo:[2.9,.018,1.8], enigmimmo:[1.5,.013,1.2], ciel:[2.4,.017,1.7] };

const FONT = "AkibaBrawlers, Bangers, 'Archivo Black', sans-serif";
const FONT_UI = "AkibaBrawlers, Rajdhani, sans-serif";
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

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
    // Mai uno stage invalido in partita: risolve sul primo dei 4
    // stage reali. In Training lo stage è sempre la Training Room.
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
        { fontFamily: FONT_UI, fontSize: "24px", align: "center",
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
    // Frame sheet/legacy/ritratti del match scelto.
    registerSheetFrames(this, this.chosen[0], false);
    registerSheetFrames(this, this.chosen[1], this.chosen[0] === this.chosen[1]);
    this.chosen.forEach(ci => registerPortraitFrames(this, ci));
    this.paused = false;
    this.showHitbox = false;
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
        impact: (x, y, color, heavy) => this.impact(x, y, color, heavy),
        parryFx: (x, y) => this.parryFx(x, y),
        shockwave: (x, y, color, big) => this.shockwave(x, y, color, big),
        floater: (x, y, text, color, size) => this.floater(x, y, text, color, size),
        rgbSplit: f => { this.afterimage(f, 0xff2233, .5, -9); this.afterimage(f, 0x33ddff, .5, 9); },
        afterimage: (f, tint, alpha) => this.afterimage(f, tint, alpha, 0),
        specialBanner: (f, isSuper) => this.showSpecialBanner(f, isSuper),
        clearSpecialBanner: () => this.clearSpecialBanner(),
        announce: txt => this.announce(txt),
        counter: side => this.showCounter(side),
        projectileSpawn: (p, f) => this.spawnProjectileView(p, f),
        projectileDestroy: p => { if (p.sprite) { p.sprite.destroy(); p.sprite = null; } if (p.shadowSprite) { p.shadowSprite.destroy(); p.shadowSprite = null; } },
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
    // Stage video (i 4 stage reali): loop approvato da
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
    const cover = st.frameScale
      ? (W / img.width) * st.frameScale
      : Math.max(W / img.width, H / img.height);
    const zoom = st.stageZoom ?? 1; // zoom extra stage (Odaiba alzato)
    const bw = img.width * cover * 1.06 * zoom, bh = img.height * cover * 1.06 * zoom; // margine parallax
    img.setDisplaySize(bw, bh);
    img.setPosition((W - bw) * (st.focusX ?? .5), (H - bh) / 2 + (st.stageY ?? 0));
    this.stageImg = img; this.stageBox = { x: img.x, y: img.y, w: bw, h: bh };
    this.stageBaseX = img.x; this.parallaxX = 0;
    this.groundOffset = (st.groundY ?? GROUND) - GROUND;
    this.stageFg = this.textures.exists("stage-fg-" + st.id)
      ? this.add.image(-32, st.stageY ?? 0, "stage-fg-" + st.id).setOrigin(0, 0).setDepth(18).setAlpha(.9)
      : null;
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
    const shadow = this.add.image(0, 2, "shadow").setAlpha(.62);
    shadow.setDisplaySize(190, 34);
    const charId = CHARS[this.chosen[side]].id;
    const mirror = side === 1 && this.chosen[0] === this.chosen[1];
    const texKey = "sheet-" + charId + (mirror ? "-mirror" : "");
    const hasSheet = this.textures.exists(texKey) &&
      this.textures.get(texKey).key !== "__MISSING" &&
      this.textures.get(texKey).has("idle_0");
    const glow = this.add.image(0, 0, hasSheet ? texKey : "dot",
      hasSheet ? "idle_0" : undefined)
      .setBlendMode(Phaser.BlendModes.ADD).setAlpha(0).setVisible(false);
    const sprite = this.add.image(0, 0, hasSheet ? texKey : "dot",
      hasSheet ? "idle_0" : undefined);
    const shield = this.add.graphics();
    const barrierKey = "fx-barrier-" + charId;
    const shieldImg = this.textures.exists(barrierKey)
      ? this.add.image(0, -190, barrierKey).setVisible(false)
      : null;
    // Depth fissa per lato (mai riordinata per x): quando i lottatori si
    // incrociano/sovrappongono l'ordine di disegno non si inverte a
    // frame alterni, niente lampeggiamento da z-order.
    const root = this.add.container(side === 0 ? 340 : 940, GROUND, shieldImg ? [shadow, glow, sprite, shieldImg, shield] : [shadow, glow, sprite, shield]).setDepth(20 + side);
    return { root, sprite, glow, shadow, shield, shieldImg };
  }
  // Frame semantico dalle nuove sheet: ogni stato/attacco/combo ha la sua
  // sequenza dedicata (walkback, super, dizzy, ko a terra, combo...).
  frameFor(f) {
    const A = f.c.anim, t = this.match.time;
    if (f.ko) {
      // Caduta in 3 tempi dall'inizio del roundEnd, poi resta a terra.
      const k = this.match.phase === "roundEnd" ? this.match.phaseT : 9;
      return A.ko[k < .16 ? 0 : k < .34 ? 1 : 2];
    }
    if (f.winPose) return A.win[pingpongIndex(t * 2.4 + f.side, A.win.length)];
    if (f.dizzyT > 0) return A.dizzy[pingpongIndex(t * 4.5 + f.side, A.dizzy.length)];
    if (f.hurtT > 0) return A.hurt[f.hurtT > .12 ? 0 : 1]; // rinculo->recupero, niente alternanza 9fps
    if (f.attack) {
      const frames = A[f.attack] || A.punch;
      const a = ATK[f.attack];
      const idx = clamp(Math.floor(f.attackT / a.dur * frames.length), 0, frames.length - 1);
      return frames[idx];
    }
    if (f.dashT > 0) {
      const frames = f.vx * f.facing < 0 ? A.backdash : A.dash;
      return frames[f.dashT > .09 ? 0 : 1];
    }
    if (f.y < GROUND - 1)
      return f.vy < -180 ? A.jump[0] : f.vy > 180 ? A.jump[2] : A.jump[1]; // salita/apice/discesa
    if (f.landT > .05) return A.land[0];
    if (f.blockPose || f.blockT > 0) return A.block[f.blockT > 0 ? 1 : 0];
    if (f.crouch && f.y >= GROUND - 1)
      return A.crouch[pingpongIndex(t * 2.2 + f.side, A.crouch.length)];
    if (f.tauntT > 0)
      return A.taunt[pingpongIndex((0.9 - f.tauntT) * 4, A.taunt.length)];
    if (f.state === "walk") return A.walk[pingpongIndex(f.walkPhase, A.walk.length)];
    if (f.state === "walkback")
      return A.walkback[pingpongIndex(f.walkPhase, A.walkback.length)];
    // Idle ping-pong lento: niente salto dall'ultimo frame al primo.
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
      // Sheet mancante: placeholder trasparente, niente atlas legacy rotto.
      texKey = "dot"; frameName = undefined; fr = [0, 0, 100, 160, 50];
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
      bobY = 0; // suole ancorate: niente bob che solleva i piedi
      // Il lean principale e' gia' nei frame walk/walkback delle sheet.
      lean = (f.state === "walk" ? f.facing : -f.facing) * .03;
      sy = 1 + Math.sin(f.walkPhase * 4) * .016; sx = 1 - Math.sin(f.walkPhase * 4) * .012;
    } else if (f.crouch) {
      const [rate, amp] = BREATH[f.c.id] || [2.2, .018];
      const br = breath(t, rate * .8, f.side * 2.1);
      sy = .97 * (1 + br * amp * .6); sx = 1.02 * (1 - br * amp * .35); bobY = Math.max(0, br * .8);
    } else if (f.blockPose || f.blockT > 0) {
      const [rate, amp] = BREATH[f.c.id] || [2.2, .018];
      const br = breath(t, rate * 1.3, f.side * 2.1); // respiro trattenuto in guardia
      sy = 1 + br * amp * .5; sx = 1 - br * amp * .3; bobY = Math.max(0, br * .7);
    } else {
      // Respiro idle vero: espansione torace + bob sottile, piedi fermi
      // (origine ai piedi, scala dal basso: hitbox/piedi non si spostano).
      const [rate, amp, bob] = BREATH[f.c.id] || [2.2, .018, 1.6];
      const br = breath(t, rate, f.side * 2.1);
      sy = 1 + br * amp; sx = 1 - br * amp * .55; bobY = 0; // respiro in scala dal basso, piedi fermi sul suolo
      lean = Math.sin(t * rate * .5 + f.side) * .008;
    }
    if (f.landT > 0) { const k = f.landT / .16; sy *= 1 - .06 * k; sx *= 1 + .05 * k; }
    if (f.dashT > 0 && !sheet) { lean = f.facing * .14; sx *= 1.08; sy *= .94; }
    // Contatto suolo: le sheet sono tagliate sulle suole (origin y=1),
    // ma lean/bob sollevavano un piede. A terra compensiamo la rotazione
    // e vietiamo bob negativi: suole appoggiate, senza affondare.
    const contactLift = grounded && sheet
      ? Math.abs(Math.sin(lean)) * Math.max(ax, w - ax) * f.c.scale : 0;
    const footY = grounded ? Math.max(0, bobY) + contactLift : bobY;
    for (const spr of [view.sprite, view.glow]) {
      spr.setTexture(texKey, frameName);
      spr.setOrigin(ax / w, 1);
      spr.setPosition(0, footY);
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
    view.root.setPosition(f.x, f.y + (this.groundOffset || 0));
    // Ombra solo in aria (a terra la sprite ha già la sua) e ancorata al
    // suolo, non incollata sotto il lottatore che salta.
    const air = Math.max(0, GROUND - f.y);
    view.shadow.setVisible(true); // ombra a terra sempre: niente piedi galleggianti
    // Centro ombra sulle suole (ground stage), non 14px sotto: in salto
    // resta ancorata al suolo e si restringe/sbiadisce con l'altezza.
    const contactX = (w / 2 - ax) * f.c.scale * f.facing;
    view.shadow.setPosition(contactX, air + 2);
    view.shadow.setAlpha(air > 10 ? clamp(.58 - air / 900, .18, .58) : .62);
    const shScale = clamp(1 - air / 650, .42, 1);
    const stanceW = clamp(w * f.c.scale * 1.18, 150, f.ko ? 260 : 225);
    view.shadow.setDisplaySize(stanceW * shScale, 34 * shScale);
    const g = view.shield; g.clear();
    if (view.shieldImg) {
      const on = (f.blockPose || f.blockT > 0) && !f.ko;
      view.shieldImg.setVisible(on);
      if (on) {
        const CFG = { sciascillo:[82,178,292,.82], bass:[84,196,300,.9], zechs:[82,76,263,1], momo:[84,96,263,1], enigmimmo:[76,112,282,.78], ciel:[62,82,263,.95] };
        const [off,bw,bh,baseAlpha] = CFG[f.c.id] || [82,160,290,.9];
        const parry = f.parryUsed && f.blockT > .18;
        const pop = (f.blockT > 0 ? 1 + f.blockT * .55 : 1) * (1 + Math.sin(t * 9 + f.side) * .018);
        view.shieldImg.setPosition(f.facing * off, -188);
        view.shieldImg.setDisplaySize(bw * pop, bh * pop);
        view.shieldImg.setFlipX(f.facing < 0);
        view.shieldImg.setTint(parry ? 0xb8ffd0 : 0xffffff);
        view.shieldImg.setAlpha(parry ? 1 : f.blockT > 0 ? Math.min(1, baseAlpha + .15) : baseAlpha);
      }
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
      s.setScale(Phaser.Math.FloatBetween(.16, .3), .035); s.setRotation(Math.random() * Math.PI * 2);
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
      onUpdate: () => { g.clear().lineStyle(7, color, state.alpha).strokeCircle(x, y, state.r).lineStyle(3, 0xffffff, state.alpha * .8).strokeCircle(x, y, state.r * .78); },
      onComplete: () => g.destroy(),
    });
  }
  impact(x, y, color, heavy) {
    if (this.textures.exists("fx-hit-spark")) {
      const s = this.add.image(x, y, "fx-hit-spark").setTint(color)
        .setBlendMode(Phaser.BlendModes.ADD).setDepth(46)
        .setRotation(Math.random() * Math.PI).setScale(heavy ? .16 : .1);
      this.tweens.add({ targets: s, scaleX: heavy ? .62 : .4, scaleY: heavy ? .62 : .4,
        alpha: 0, duration: heavy ? 200 : 150, ease: "Cubic.easeOut",
        onComplete: () => s.destroy() });
    }
    if (heavy && this.textures.exists("fx-slash")) {
      const s = this.add.image(x, y, "fx-slash").setTint(color)
        .setBlendMode(Phaser.BlendModes.ADD).setDepth(45).setScale(.3);
      this.tweens.add({ targets: s, scaleX: .85, scaleY: .85, alpha: 0,
        duration: 220, ease: "Cubic.easeOut", onComplete: () => s.destroy() });
    }
  }
  parryFx(x, y) {
    if (!this.textures.exists("fx-parry-flash")) return;
    const s = this.add.image(x, y, "fx-parry-flash")
      .setBlendMode(Phaser.BlendModes.ADD).setDepth(47).setScale(.18);
    this.tweens.add({ targets: s, scaleX: .75, scaleY: .75, alpha: 0, rotation: .5,
      duration: 300, ease: "Cubic.easeOut", onComplete: () => s.destroy() });
  }
  shockwave(x, y, color, big) {
    if (!this.textures.exists("fx-shockwave")) return;
    const s = this.add.image(x, y + (this.groundOffset || 0), "fx-shockwave").setTint(color)
      .setBlendMode(Phaser.BlendModes.ADD).setDepth(18).setScale(.25);
    this.tweens.add({ targets: s, scaleX: big ? 1.5 : .9, scaleY: big ? 1.5 : .9,
      alpha: 0, duration: big ? 480 : 340, ease: "Cubic.easeOut",
      onComplete: () => s.destroy() });
  }
  dust(x, y, color) {
    if (!this.textures.exists("fx-dust-puff")) return;
    const s = this.add.image(x, y + (this.groundOffset || 0), "fx-dust-puff").setTint(color)
      .setDepth(17).setAlpha(.75).setScale(.35);
    this.tweens.add({ targets: s, scaleX: .95, scaleY: .95, alpha: 0, y: s.y - 18,
      duration: 420, ease: "Sine.easeOut", onComplete: () => s.destroy() });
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
      const dispH = Math.min(p.size, p.kind === "colonia" ? 470 : 350); spr.setDisplaySize(dispH * spr.width / spr.height, dispH);
      if (p.kind === "colonia" && p.vx < 0) spr.setFlipX(true); // frame caduta down-right
      else if (p.vx < 0 && !p.spin) spr.setFlipX(true);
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
    cont.setVisible(p.delay <= 0 && !(p.warn > 0));
    if (p.kind === "colonia" && p.targetX != null) {
      // Ombra/avviso a terra dove cadrà la colonia: cresce e si scurisce.
      const sh = this.add.image(p.targetX, GROUND + (this.groundOffset || 0) - 6, "dot")
        .setTint(0x000000).setAlpha(.35);
      sh.setScale(2.2, .38); this.projLayer.add(sh); p.shadowSprite = sh;
    }
  }
  syncProjectiles(dt = 1/60) {
    for (const p of this.match.projectiles) {
      if (!p.sprite) continue;
      p.sprite.setVisible(p.delay <= 0 && !(p.warn > 0));
      if (p.kind === "colonia" && p.shadowSprite) {
        const k = Math.max(0, Math.min(1, (p.y + 300) / (GROUND + 130)));
        p.shadowSprite.setAlpha(.3 + .45 * k); p.shadowSprite.setScale(2.2 + 2.6 * k, .38 + .3 * k);
      }
      p.spriteImg.setPosition(p.x, p.y);
      p.spriteGlow.setPosition(p.x, p.y);
      if (p.spin) p.spriteImg.rotation += p.spin * dt;
      if (p.kind === "colonia") {
        // Colonia animata: 4 frame di rientro realistico (plasma/fumo/detriti
        // crescenti) scelti dall'avanzamento della caduta, rotazione lenta
        // del corpo, scala crescente in avvicinamento, vibrazione termica.
        const prog = Math.max(0, Math.min(1, (p.y + 300) / (GROUND + 130)));
        const fr = Math.min(3, Math.floor(prog * 4)), key = "spec-colonia-" + fr;
        if (this.hudTex(key) && p.spriteImg.texture.key !== key) {
          p.spriteImg.setTexture(key);
          if (p.vx < 0) p.spriteImg.setFlipX(true);
        }
        const dispH = 330 + 170 * prog; // 330 -> 500px avvicinandosi
        p.spriteImg.setDisplaySize(dispH, dispH);
        const dir = p.vx < 0 ? -1 : 1;
        p.spriteImg.setRotation(dir * (-.10 + .28 * prog) + Math.sin(p.t * 31) * .012);
        p.spriteImg.setPosition(p.x + Math.sin(p.t * 47) * 2.2 * prog, p.y);
      }
      if (p.kind === "nobu") { // Nobu animato: ciclo corsa 6 frame
        const fr = Math.floor(p.t * 12) % 6, key = "spec-nobu-" + fr;
        if (this.hudTex(key) && p.spriteImg.texture.key !== key) {
          p.spriteImg.setTexture(key);
          const dispH = Math.min(p.size, 350);
          p.spriteImg.setDisplaySize(dispH * p.spriteImg.width / p.spriteImg.height, dispH);
          if (p.vx < 0) p.spriteImg.setFlipX(true);
        }
      }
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
    // Stun/guard discreti ma leggibili sotto le barre vita (v1.36.5).
    this.stunImgs = [0, 1].map(i => this.hudImg(i === 0 ? 176 : W - 176, 136, "hud-stun-bar", 116, 22, 56));
    this.guardImgs = [0, 1].map(i => this.hudImg(i === 0 ? 292 : W - 292, 136, "hud-guard-bar", 116, 22, 56));
    for (const i of [0, 1]) {
      this.add.text(i === 0 ? 176 : W - 176, 116, "STUN", { fontFamily: FONT, fontSize: "14px",
        color: "#ffe45c", stroke: "#000", strokeThickness: 4 }).setOrigin(.5).setDepth(58);
      this.add.text(i === 0 ? 292 : W - 292, 116, "GUARD", { fontFamily: FONT, fontSize: "14px",
        color: "#7ee7ff", stroke: "#000", strokeThickness: 4 }).setOrigin(.5).setDepth(58);
    }
    // Super vera nello slot sottile subito sotto la vita (anteprima
    // approvata): niente super in basso, bagliore arancio quando è MAX.
    this.superGlows = [0, 1].map(i => {
      const img = this.hudImg(i === 0 ? 327 : W - 327, 91, "hud-super-max", 430, 34, 55);
      if (img) img.setTint(0xff7a00).setAlpha(0).setBlendMode(Phaser.BlendModes.ADD);
      return img;
    });
    this.superImgs = [0, 1].map(i => {
      const img = this.hudImg(i === 0 ? 327 : W - 327, 91, "hud-super-bar", 413, 26, 58);
      if (img && i === 1) img.setFlipX(true);
      return img;
    });
    // Riempimento SOPRA l'asset super (depth 58): l'asset è già pieno
    // di suo, quindi il livello energia va disegnato sopra l'interno,
    // altrimenti resta nascosto e la barra sembra sempre piena.
    this.superFill = this.add.graphics().setDepth(59);
    this.superLabels = [0, 1].map(i => this.hudText(i === 0 ? 245 : W - 245, 82,
      (i === 0 ? "P1" : "P2") + " SUPER", {
        fontFamily: FONT, fontSize: "15px", color: "#ffffff", stroke: "#000", strokeThickness: 4,
      }).setOrigin(.5).setDepth(60));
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
    this.trainingText = this.add.text(W/2 - 90, 164, "", { fontFamily: FONT_UI, fontSize: "19px", color: "#fff",
      backgroundColor: "rgba(0,0,0,.88)", padding: { x: 10, y: 8 }, align: "center" }).setOrigin(.5, 0).setDepth(58).setVisible(this.mode === "training");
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
      { fontFamily: FONT_UI, fontSize: "17px", color: "#fff", lineSpacing: 5,
        backgroundColor: "rgba(0,0,0,.88)", padding: { x: 10, y: 8 } })
      .setOrigin(0, 0).setDepth(58).setVisible(this.mode === "training");
    this.hitboxG = this.add.graphics().setDepth(38);
    this.pauseDim = this.add.rectangle(W/2, H/2, W, H, 0x050418, .66).setDepth(69).setVisible(false);
    this.pausePanel = this.add.rectangle(W/2, H/2, 560, 300, 0x070a16, .92)
      .setStrokeStyle(3, 0x00d8ff).setDepth(69).setVisible(false);
    this.pauseLogo = this.textures.exists("logo-brawlers")
      ? this.add.image(W/2, H/2 - 92, "logo-brawlers").setDepth(70).setVisible(false) : null;
    if (this.pauseLogo) this.pauseLogo.setScale(300 / this.pauseLogo.width);
    this.pauseText = this.add.text(W/2, H/2 + 52, "PAUSA", { fontFamily: FONT, fontSize: "64px",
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
    const sg = this.superFill; if (sg) sg.clear();
    this.match.fighters.forEach((f, i) => {
      f.dhp += (f.hp - f.dhp) * Math.min(1, dt * 5);
      if (Math.abs(f.hp - f.dhp) < .2) f.dhp = f.hp;
      const hpFrac = clamp(f.hp / f.c.maxHp, 0, 1);
      if (this.healthFrames[i]) {
        // Interno barra nella cornice 532x99: P1 x120..533, P2 x747..1160.
        const bx = i === 0 ? 120 : W - 533, bw = 413, by = 54, bh = 18;
        g.fillStyle(0x07070f, .96).fillRect(bx, by, bw, bh); // copre il verde stampato
        const hpW = bw * hpFrac;
        const hx0 = i === 0 ? bx : bx + bw - hpW;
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
        const hpW = w * hpFrac;
        g.fillStyle(0xff2233, 1).fillRect(i === 0 ? x : x + w - hpW, 50, hpW, 16);
      }
      // Super nello slot sotto vita: riempimento dinamico, MAX a energia piena.
      const enFrac = clamp(f.energy / 100, 0, 1);
      const simg = this.superImgs[i];
      if (simg) {
        const full = enFrac >= 1 && this.hudTex("hud-super-max");
        const want = full ? "hud-super-max" : "hud-super-bar";
        if (simg.texture.key !== want) {
          simg.setTexture(want);
          simg.setDisplaySize(full ? 413 : 413, full ? 30 : 26);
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
        if (!full && sg) {
          // Interno dell'asset 413x26 centrato x327: riempimento vero
          // proporzionale all'energia, P1 cresce da sinistra, P2 da destra.
          const bx = i === 0 ? 161 : W - 491, bw = 330;
          sg.fillStyle(0x07070f, .96).fillRect(bx, 87, bw, 9);
          const enW = bw * enFrac, ex = i === 0 ? bx : bx + bw - enW;
          sg.fillStyle(0x29b6ff, 1).fillRect(ex, 87, enW, 9);
          sg.fillStyle(0x0b5f9e, .9).fillRect(ex, 93, enW, 3);
          sg.fillStyle(0xffffff, .34).fillRect(ex, 87, enW, 3);
          if (enW > 3) sg.fillStyle(0xd8f6ff, .95)
            .fillRect(i === 0 ? bx + enW - 3 : bx + bw - enW, 87, 3, 9);
          sg.fillStyle(0x000000, .82);
          for (const frac of [.288, .536, .803])
            sg.fillRect(bx + bw * (i === 0 ? frac : 1 - frac), 87, 3, 9);
        }
        this.superLabels[i].x = i === 0 ? 245 : full ? W - 410 : W - 245;
        this.superLabels[i]
          .setText((i === 0 ? "P1" : "P2") + (full ? " SUPER MAX!" : " SUPER"))
          .setColor(full ? "#ffb020" : "#9fdcff");
      } else {
        const w = 413, x = i === 0 ? 120 : W - 120 - w;
        g.fillStyle(0x000000, .65).fillRect(x, 84, w, 14);
        g.lineStyle(1, 0xffffff, .6).strokeRect(x, 84, w, 14);
        const enW = w * enFrac;
        g.fillStyle(enFrac >= 1 ? 0xff7a00 : 0xffb020, 1)
          .fillRect(i === 0 ? x : x + w - enW, 85, enW, 12);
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
      const c = this.add.circle(x, y, 38, 0x05070f, .82).setStrokeStyle(2, 0xff4657, .8)
        .setDepth(65).setInteractive();
      const t = this.add.text(x, y, label, { fontFamily: FONT, fontSize: "15px", color: "#fff", stroke:"#000", strokeThickness:3 })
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
      vid.src = (src || this.stage?.video || "") + "?v=1.36.8";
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
    this.pauseText.setVisible(on); this.pauseDim.setVisible(on); this.pausePanel?.setVisible(on); this.pauseLogo?.setVisible(on);
    if (on) { pauseBgm(); this.tweens.pauseAll(); this.pauseStageVideo(); }
    else { resumeBgm(); this.tweens.resumeAll(); this.resumeStageVideo(); }
  }
  updateParallax(dt) {
    if (!this.match || !this.stageImg) return;
    const [a, b] = this.match.fighters;
    const mid = (a.x + b.x) / 2;
    const target = clamp((mid - W / 2) / (W / 2), -1, 1) * -24;
    this.parallaxX += (target - this.parallaxX) * Math.min(1, dt * 4);
    this.stageImg.x = this.stageBaseX + this.parallaxX;
    if (this.stageVideoBox) {
      this.stageVideoBox.imgX = this.stageBaseX + this.parallaxX;
      this.syncStageVideoPosition();
    }
    if (this.stageFg) this.stageFg.x = -32 - this.parallaxX * 1.6;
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
