// Scene menu v1.3.11-alpha fedeli ai mockup approvati: sfondi ring/tornado e
// rosso-blu, pulsanti e scritte dalle sheet fornite da Francesco
// (ritagliati/migliorati in assets/menu/*.webp, tools/build_menu_v120.py),
// hero a figura intera dai ritratti veri in assets/hero/, selezione
// CHOOSE YOUR HERO con hero grandi dinamici P1/P2 e statistiche.
// Personaggi: roster completo sbloccato (mirror inclusi).
// Stage: solo i 4 reali con video-loop (v1.3.11-alpha), tutti giocabili.
import { W, H, CHARS, STAGES, DIFFICULTY, isStageUnlocked, resolveStageIdx, randomUnlockedStageIdx,
  visibleStageIndexes, hasPlayableStage, stageIdxForMode,
  isCharUnlocked, resolveCharIdx, arcadeOrderFor } from "../data.js?v=1.3.11-alpha";
import { wasPressed, pollPads, clearPressed } from "../input.js?v=1.3.11-alpha";
import { audioInit, playTrack, voice, stopVoices, sfx, toggleMute, audioState } from "../audio.js?v=1.3.11-alpha";
import { beginSceneLoad, queueSelectAssets, queueStageSelectAssets,
  queueVersusAssets, queueMatchEndAssets, registerStageCard,
  registerPortraitFrames, registerEyesFrame, hideLoading } from "../loader.js?v=1.3.11-alpha";

const FONT = "Arial Black, Arial, sans-serif";
const hasTex = (scene, key) => {
  try {
    if (!scene.textures?.exists?.(key)) return false;
    const tex = scene.textures.get(key);
    const src = tex?.getSourceImage?.();
    return !!tex && tex.key !== "__MISSING" &&
      (!src || (Number.isFinite(src.width) && src.width > 0 &&
        Number.isFinite(src.height) && src.height > 0));
  } catch (e) { console.warn("[ABA] texture non valida", key, e); return false; }
};
/** Esegue una parte decorativa senza mai uccidere la scena/menu. */
function safe(label, fn, fallback = null) {
  try { return fn(); } catch (e) {
    console.warn(`[ABA] fallback ${label}:`, e);
    return typeof fallback === "function" ? fallback() : fallback;
  }
}
const safeAudio = () => safe("audioInit", () => audioInit());

/** Immagine asset menu con dimensione di visualizzazione; null se manca. */
function menuImage(scene, x, y, key, w, h) {
  if (!hasTex(scene, key)) return null;
  return safe("immagine " + key, () => {
    const img = scene.add.image(x, y, key);
    if (!(img.width > 0) || !(img.height > 0)) { img.destroy?.(); return null; }
    img.setDisplaySize(w, h ?? w * img.height / img.width);
    return img;
  });
}

/** Immagine contenuta in un box senza deformare (pulsanti forniti, hero). */
function fitImage(scene, x, y, key, maxW, maxH) {
  if (!hasTex(scene, key)) return null;
  return safe("immagine " + key, () => {
    const img = scene.add.image(x, y, key);
    if (!(img.width > 0) || !(img.height > 0)) { img.destroy?.(); return null; }
    const k = Math.min(maxW / img.width, maxH / img.height);
    img.setDisplaySize(img.width * k, img.height * k);
    return img;
  });
}

/** Placchetta vuota + testo dinamico (opzioni, nomi, descrizioni). */
function plateText(scene, x, y, w, h, label, opts = {}) {
  const parts = [];
  let plate = menuImage(scene, x, y, opts.plate || "menu-plate-wide", w, h);
  if (!plate) plate = scene.add.rectangle(x, y, w, h, 0x14141c, .92)
    .setStrokeStyle(2, opts.stroke ?? 0x5a1a24);
  parts.push(plate);
  const text = scene.add.text(x, y, label, {
    fontFamily: opts.font || FONT, fontSize: (opts.fontSize || 20) + "px",
    fontStyle: "italic", color: opts.color || "#f2f4f8", align: "center",
    stroke: "#000000", strokeThickness: 3 }).setOrigin(.5);
  if (text.width > w - 70) text.setScale((w - 70) / text.width);
  parts.push(text);
  return { plate, text, parts };
}

/** Pulsante piccolo CONFIRM/BACK/START cliccabile, con fallback testuale. */
function smallButton(scene, x, y, key, label, action, w = 190, h = 44) {
  const img = fitImage(scene, x, y, key, w, h);
  const parts = [];
  let hit;
  if (img) { hit = img; parts.push(img); }
  else {
    hit = scene.add.rectangle(x, y, w, h, 0x14141c, .92).setStrokeStyle(2, 0xffb020);
    parts.push(hit, scene.add.text(x, y, label, { fontFamily: FONT, fontSize: "20px",
      color: "#ffffff" }).setOrigin(.5));
  }
  hit.setInteractive({ useHandCursor: true });
  hit.on("pointerover", () => parts.forEach(p => p.setScale(p.scaleX * 1.05, p.scaleY * 1.05)));
  hit.on("pointerout", () => parts.forEach(p => p.setScale(p.scaleX / 1.05, p.scaleY / 1.05)));
  hit.on("pointerdown", () => { audioInit(); action(); });
  return hit;
}

export function stageBg(scene, idx, alpha = 1) {
  const resolved = resolveStageIdx(idx ?? scene.registry.get("stageIdx"));
  const st = resolved >= 0 ? STAGES[resolved] : null;
  if (!st || !hasTex(scene, "stage-" + st.id)) {
    // Fallback immediato se lo sfondo non è arrivato entro la scadenza.
    scene.add.rectangle(W/4, H/2, W/2, H, 0x2a0d16, 1);
    scene.add.rectangle(3 * W/4, H/2, W/2, H, 0x0d1d3a, 1);
    return null;
  }
  const img = scene.add.image(W/2, H/2, "stage-" + st.id).setAlpha(alpha);
  const scale = Math.max((W + 90) / img.width, H / img.height);
  img.setScale(scale);
  // Lento zoom continuo (Ken Burns): sfondi menu vivi, mai statici.
  scene.tweens.add({ targets: img, scale: scale * 1.06, duration: 14000,
    ease: "Sine.easeInOut", yoyo: true, repeat: -1 });
  scene.add.rectangle(W/2, H/2, W, H, 0x05050c, .45);
  return img;
}

/** Sfondo poster concept: Akihabara scura, metà fuoco / metà elettrica,
 *  fiamme in basso e (su richiesta) fulmini in alto, ricreati a codice. */
export function posterBg(scene, idx, opts = {}) {
  const bgKey = opts.bg || "menu-menu-bg";
  if (hasTex(scene, bgKey)) {
    const img = scene.add.image(W/2, H/2, bgKey);
    img.setDisplaySize(W, H);
    scene.tweens.add({ targets: img, scale: img.scale * 1.035, duration: 16000,
      ease: "Sine.easeInOut", yoyo: true, repeat: -1 });
    scene.add.rectangle(W/2, H/2, W, H, 0x05050c, opts.shade ?? .18);
    return img;
  }
  const img = stageBg(scene, idx);
  scene.add.rectangle(W/4, H/2, W/2, H, 0x8f0a18, .16);
  scene.add.rectangle(3 * W/4, H/2, W/2, H, 0x0a2a8f, .16);
  scene.add.rectangle(W/2, H - 46, W, 92, 0x05050c, .38);
  for (const side of [0, 1]) {
    const flame = menuImage(scene, side ? W - 64 : 64, 652, "menu-flame", 128, 175);
    if (flame) {
      flame.setAlpha(.78).setFlipX(!!side);
      scene.tweens.add({ targets: flame, alpha: .55, scaleY: flame.scaleY * 1.07,
        duration: 620 + side * 180, ease: "Sine.easeInOut", yoyo: true, repeat: -1 });
    }
  }
  if (opts.bolts) for (const [x, key] of [[398, "menu-bolt-cyan"], [882, "menu-bolt-gold"]]) {
    const bolt = menuImage(scene, x, 104, key, 66, 116);
    if (bolt) {
      bolt.setAlpha(.9);
      scene.tweens.add({ targets: bolt, alpha: .45, duration: 480,
        ease: "Sine.easeInOut", yoyo: true, repeat: -1 });
    }
  }
  return img;
}

export function logoOrText(scene, x, y, width) {
  if (hasTex(scene, "logo-brawlers")) {
    // Logo trasparente animato in-engine: slam d'ingresso con overshoot,
    // scossa d'impatto, bagliore rosso, lampi di luce e pulsazione idle.
    // Solo il logo, nessuna frase aggiunta.
    const base = Math.min(width / 880, 214 / 434); // mai sopra il menu
    const glow = scene.add.image(x, y, "logo-brawlers")
      .setTint(0xff1a1a).setAlpha(0).setScale(base * 1.035).setDepth(29);
    const img = scene.add.image(x, y, "logo-brawlers")
      .setAlpha(0).setScale(base * 2.05).setAngle(-4).setDepth(30);
    const flash = scene.add.image(x, y, "logo-brawlers")
      .setTintFill(0xffffff).setAlpha(0).setScale(base).setDepth(31);
    scene.tweens.add({ targets: img, alpha: 1, scale: base, angle: 0,
      duration: 420, ease: "Back.easeOut",
      onComplete: () => scene.cameras?.main?.shake?.(140, 0.004) });
    scene.tweens.add({ targets: glow, alpha: .5, delay: 300, duration: 160,
      ease: "Sine.easeOut",
      onComplete: () => scene.tweens.add({ targets: glow, alpha: .14,
        duration: 1400, ease: "Sine.easeInOut", yoyo: true, repeat: -1 }) });
    for (const delay of [680, 2050])
      scene.tweens.add({ targets: flash, alpha: .32, delay, duration: 110,
        ease: "Sine.easeInOut", yoyo: true });
    // Pulsazione idle dopo lo slam: scala/bob sottili e continui.
    scene.tweens.add({ targets: [img, flash], scale: base * 1.018, y: y - 4,
      delay: 480, duration: 2100, ease: "Sine.easeInOut", yoyo: true, repeat: -1 });
    scene.tweens.add({ targets: glow, y: y - 4, delay: 480, duration: 2100,
      ease: "Sine.easeInOut", yoyo: true, repeat: -1 });
    return img;
  }
  // Titolo ricreato come nel mockup approvato (niente attesa logo).
  const lines = [["AKIBA", -58, "#ff6a1f", 62], ["BRAWLERS", 0, "#ffd9d9", 58],
    ["ALPHA", 54, "#4fc3ff", 52]];
  let first = null;
  for (const [txt, dy, color, size] of lines) {
    const t = scene.add.text(x, y + dy, txt, {
      fontFamily: FONT, fontSize: size + "px", fontStyle: "italic", align: "center",
      color, stroke: "#160510", strokeThickness: 10 }).setOrigin(.5);
    if (!first) first = t;
    scene.tweens.add({ targets: t, y: y + dy - 3, duration: 2100,
      ease: "Sine.easeInOut", yoyo: true, repeat: -1 });
  }
  return first;
}

/** Lista menu a placche: tastiera/gamepad/mouse/touch, voci bloccate
 *  non confermabili (shake + callback), bagliore e frecce sulla voce attiva. */
export class MenuList {
  constructor(scene, items, x, y, w = 760, rowH = 76, opts = {}) {
    this.scene = scene; this.items = items; this.cursor = 0; this.rows = [];
    this.opts = opts; this.confirmed = false; this.lastCursor = -1;
    items.forEach((it, i) => {
      const cols = opts.columns || 1;
      const cx = cols > 1 ? x + (i % cols - (cols - 1) / 2) * (opts.colW || w) : x;
      const cy = y + Math.floor(i / cols) * rowH, ph = rowH - 2;
      const glow = menuImage(scene, cx, cy, "menu-btn-glow", w + 58, rowH + 24) ||
        scene.add.rectangle(cx, cy, w + 34, rowH + 10, 0xffb020, .22)
          .setStrokeStyle(2, 0xffd21f, .85);
      if (glow) {
        glow.setAlpha(0);
        scene.tweens.add({ targets: glow, alpha: .38, duration: 560,
          ease: "Sine.easeInOut", yoyo: true, repeat: -1 });
      }
      let plate = it.asset ? fitImage(scene, cx, cy, it.asset, w, Math.max(ph, rowH + 18)) : null;
      let label = null, desc = null;
      if (!plate) {
        plate = menuImage(scene, cx, cy, "menu-plate-main", w, ph) ||
          scene.add.rectangle(cx, cy, w, ph, 0x14141c, .92).setStrokeStyle(2, 0x5a1a24);
        label = scene.add.text(cx, cy - (it.desc && rowH >= 64 ? 13 : 0), it.label, {
          fontFamily: FONT, fontSize: Math.min(30, rowH * .44) + "px", fontStyle: "italic",
          color: "#f2f4f8", stroke: "#000", strokeThickness: 4 }).setOrigin(.5);
        if (label.width > w - 90) label.setScale((w - 90) / label.width);
        if (it.desc && rowH >= 64) desc = scene.add.text(cx, cy + 19, it.desc, {
          fontFamily: "Arial, sans-serif", fontSize: "15px", color: "#9fb0c3" }).setOrigin(.5);
      }
      if (it.locked && plate.setTint) plate.setTint(0xa8b0c2).setAlpha(.84);
      const badge = it.locked
        ? fitImage(scene, cx + w / 2 - 6, cy - rowH / 2 + 4, "menu-badge-locked", 104, 30) ||
          scene.add.text(cx + w / 2 - 6, cy - rowH / 2 + 4, "LOCKED", {
            fontFamily: FONT, fontSize: "13px", color: "#ffd21f",
            backgroundColor: "#14141c", padding: { x: 7, y: 3 },
            stroke: "#000", strokeThickness: 3 }).setOrigin(.5) : null;
      const arrowL = fitImage(scene, cx - w / 2 - 30, cy, "menu-arrow-right", 46, 38) ||
        scene.add.text(cx - w / 2 - 30, cy, "▶", { fontFamily: FONT,
          fontSize: "28px", color: "#ffd21f", stroke: "#000", strokeThickness: 4 }).setOrigin(.5);
      const arrowR = fitImage(scene, cx + w / 2 + 30, cy, "menu-arrow-left", 46, 38) ||
        scene.add.text(cx + w / 2 + 30, cy, "◀", { fontFamily: FONT,
          fontSize: "28px", color: "#ffd21f", stroke: "#000", strokeThickness: 4 }).setOrigin(.5);
      for (const a of [arrowL, arrowR]) if (a) {
        a.setVisible(false);
        scene.tweens.add({ targets: a, x: a.x + (a === arrowL ? 7 : -7), duration: 430,
          ease: "Sine.easeInOut", yoyo: true, repeat: -1 });
      }
      const parts = [glow, plate, label, desc, badge].filter(Boolean);
      parts.forEach(p => { p.baseScaleX = p.scaleX; p.baseScaleY = p.scaleY; });
      plate.setInteractive({ useHandCursor: true });
      plate.on("pointerover", () => this.setCursor(i));
      plate.on("pointerdown", () => { audioInit(); this.setCursor(i); this.confirm(); });
      this.rows.push({ bg: plate, plate, label, desc, glow, badge, arrowL, arrowR,
        parts, shaking: false, cy });
    });
    this.refresh();
  }
  setCursor(i) {
    if (i === this.cursor) return;
    this.cursor = i; this.refresh();
  }
  refresh() {
    this.rows.forEach((r, i) => {
      const on = i === this.cursor, k = on ? 1.045 : 1;
      r.parts.forEach(p => p.setScale(p.baseScaleX * k, p.baseScaleY * k));
      if (r.glow) r.glow.setVisible(on);
      if (r.arrowL) r.arrowL.setVisible(on);
      if (r.arrowR) r.arrowR.setVisible(on);
      if (r.label) r.label.setColor(on ? "#ffffff" : "#c9d2e0");
      if (r.plate.setStrokeStyle && !r.plate.texture)
        r.plate.setStrokeStyle(on ? 3 : 2, on ? 0xffd21f : 0x5a1a24);
    });
    if (this.cursor !== this.lastCursor) {
      this.lastCursor = this.cursor;
      this.opts.onCursor?.(this.items[this.cursor], this.cursor);
    }
  }
  confirm() {
    if (this.confirmed) return;
    const it = this.items[this.cursor];
    if (it.locked) { // voce bloccata: feedback, mai conferma
      sfx.back();
      const row = this.rows[this.cursor];
      if (row && !row.shaking) {
        row.shaking = true;
        const targets = row.parts.filter(p => p !== row.glow);
        this.scene.tweens.add({ targets, x: "+=8", duration: 45, yoyo: true, repeat: 3,
          onComplete: () => { row.shaking = false; } });
      }
      this.opts.onDenied?.(it);
      return;
    }
    this.confirmed = true; safe("audio conferma menu", () => { stopVoices(); sfx.confirm(); }); it.action();
  }
  update() {
    pollPads();
    const cols = this.opts.columns || 1;
    const up = wasPressed("ArrowUp") || wasPressed("KeyW");
    const down = wasPressed("ArrowDown") || wasPressed("KeyS");
    const left = cols > 1 && (wasPressed("ArrowLeft") || wasPressed("KeyA"));
    const right = cols > 1 && (wasPressed("ArrowRight") || wasPressed("KeyD"));
    if (up || down || left || right) {
      const delta = down ? cols : up ? -cols : right ? 1 : -1;
      this.cursor = (this.cursor + delta + this.items.length) % this.items.length;
      sfx.select(); this.refresh();
    }
    if (wasPressed("KeyM")) { audioInit(); toggleMute(); this.opts.onMute?.(); }
    if (wasPressed("Enter") || wasPressed("Space")) { audioInit(); this.confirm(); }
    clearPressed();
  }
}

export class IntroScene extends Phaser.Scene {
  constructor() { super("Intro"); }
  create() {
    hideLoading();
    this.leaving = false;
    this.introStartedAt = Date.now();
    // Transizione armata PRIMA di immagini/tween/audio: watchdog reale,
    // listener DOM tastiera/pointer indipendenti da update/input Phaser.
    // Se Clock/tween/RAF restano fermi (bug v1.2.1: splash -> blu vuoto
    // con solo START), il menu arriva comunque entro pochi secondi.
    const cleanup = () => {
      if (this.introWatchdog) { clearTimeout(this.introWatchdog); this.introWatchdog = null; }
      if (typeof window !== "undefined" && window.removeEventListener) {
        if (this.introKeyHandler) window.removeEventListener("keydown", this.introKeyHandler);
        if (this.introPointerHandler) window.removeEventListener("pointerdown", this.introPointerHandler);
      }
      this.introKeyHandler = null; this.introPointerHandler = null;
    };
    this.cleanupIntro = cleanup;
    const go = () => {
      if (this.leaving) return;
      this.leaving = true;
      cleanup();
      console.info("[ABA] Intro -> Title");
      try { this.scene.start("Title"); }
      catch (e) {
        console.warn("[ABA] Intro -> Title fallita, riprovo:", e);
        this.leaving = false;
        this.introWatchdog = setTimeout(go, 250);
      }
    };
    this.goTitle = go;
    this.introWatchdog = setTimeout(go, 3600);
    this.introKeyHandler = e => {
      if (["Enter", "Space", "Escape"].includes(e?.code)) { safeAudio(); go(); }
    };
    this.introPointerHandler = () => { safeAudio(); go(); };
    if (typeof window !== "undefined" && window.addEventListener) {
      window.addEventListener("keydown", this.introKeyHandler);
      window.addEventListener("pointerdown", this.introPointerHandler);
    }
    safe("shutdown Intro", () => this.events.once("shutdown", cleanup));
    safe("input Intro", () => this.input.on("pointerdown", () => { safeAudio(); go(); }));
    safe("timer Intro", () => this.time.delayedCall(3600, go));
    // Grafica splash: qualsiasi eccezione asset lascia START + watchdog.
    safe("splash Intro", () => {
      this.cameras.main.setBackgroundColor(0x0d0630);
      const img = hasTex(this, "intro") ? this.add.image(W/2, H/2, "intro")
        : this.add.text(W/2, H/2, "AKIBA BRAWLERS ALPHA", { fontFamily: FONT,
            fontSize: "54px", fontStyle: "italic", color: "#ffffff",
            stroke: "#8f0a18", strokeThickness: 9 }).setOrigin(.5);
      if (img.width > 0 && img.height > 0)
        img.setScale(Math.min(W / img.width, H / img.height));
      img.setAlpha(0);
      this.tweens.add({ targets: img, alpha: 1, duration: 650, ease: "Sine.easeInOut",
        yoyo: true, hold: 2200, onComplete: go });
    }, () => safe("splash fallback", () => {
      this.cameras.main.setBackgroundColor(0x0d0630);
      this.add.text(W/2, H/2, "AKIBA BRAWLERS ALPHA", { fontFamily: FONT,
        fontSize: "54px", fontStyle: "italic", color: "#ffffff",
        stroke: "#8f0a18", strokeThickness: 9 }).setOrigin(.5);
    }));
    const start = fitImage(this, W/2, 652, "menu-btn-start", 250, 64) ||
      safe("START fallback", () => {
        const bg = this.add.rectangle(W/2, 652, 250, 64, 0x8f0a18, .95)
          .setStrokeStyle(3, 0xffd21f);
        this.add.text(W/2, 652, "START", { fontFamily: FONT, fontSize: "34px",
          fontStyle: "italic", color: "#ffffff", stroke: "#000", strokeThickness: 4 }).setOrigin(.5);
        return bg;
      });
    if (start) {
      safe("START interattivo", () => {
        start.setInteractive({ useHandCursor: true });
        start.on("pointerdown", () => { safeAudio(); go(); });
        this.tweens.add({ targets: start, alpha: .45, duration: 620,
          ease: "Sine.easeInOut", yoyo: true, repeat: -1 });
      });
    }
    this.add.text(W/2, 700, "Premi START / Invio o tocca per il menu",
      { fontFamily: "Arial, sans-serif", fontSize: "16px", color: "#c9d2e0" }).setOrigin(.5);
  }
  update() {
    if (!this.leaving && this.introStartedAt && Date.now() - this.introStartedAt > 3600) {
      this.goTitle(); return;
    }
    safe("pollPads Intro", () => pollPads());
    if (wasPressed("KeyM")) { safeAudio(); safe("mute Intro", () => toggleMute()); }
    if (wasPressed("Enter") || wasPressed("Space") || wasPressed("Escape")) { safeAudio(); this.goTitle(); }
    clearPressed();
  }
}

// Menu principale mockup approvato: una colonna centrale verticale,
// bottoni forniti/migliorati, ONLINE/CHALLENGES bloccate IN ARRIVO.
export const TITLE_MODES = [
  { mode:"arcade", label:"ARCADE MODE", asset:"menu-btn-main-arcade",
    desc:"Scala tutti e 4 gli avversari, finale mirror" },
  { mode:"cpu", label:"VERSUS CPU", asset:"menu-btn-main-versus-cpu",
    desc:"Una sfida singola contro il computer" },
  { mode:"training", label:"TRAINING", asset:"menu-btn-main-training",
    desc:"Allenamento: mosse/combo a schermo, avversario fermo, ultra 100%" },
  { mode:"2p", label:"2 GIOCATORI", asset:"menu-btn-main-2-giocatori",
    desc:"Due lottatori sulla stessa tastiera" },
  { mode:"cpucpu", label:"CPU VS CPU", asset:"menu-btn-main-cpu-vs-cpu",
    desc:"Guarda le CPU picchiarsi da sole" },
  { mode:"online", label:"ONLINE BATTLE", asset:"menu-btn-main-online", locked:true,
    desc:"ONLINE BATTLE — bloccato, IN ARRIVO più avanti" },
  { mode:"challenges", label:"CHALLENGES", asset:"menu-btn-main-challenges", locked:true,
    desc:"CHALLENGES — bloccato, IN ARRIVO più avanti" },
  { mode:"options", label:"OPTIONS", asset:"menu-btn-main-options",
    desc:"Difficoltà, audio e schermo intero" },
  { mode:"exit", label:"EXIT GAME", asset:"menu-btn-main-exit",
    desc:"Torna alla schermata introduttiva" },
];

export const VERSUS_MODES = [
  { mode:"cpu", label:"VERSUS CPU", desc:"Una sfida singola contro il computer" },
  { mode:"2p", label:"2 GIOCATORI", desc:"Due lottatori sulla stessa tastiera" },
  { mode:"cpucpu", label:"CPU VS CPU", desc:"Guarda le CPU picchiarsi da sole" },
];

export class TitleScene extends Phaser.Scene {
  constructor() { super("Title"); }
  create() {
    hideLoading();
    if (!DIFFICULTY[this.registry.get("difficulty")]) this.registry.set("difficulty", "normale");
    if (!this.registry.get("mode")) this.registry.set("mode", "cpu");
    this.registry.set("stageIdx", resolveStageIdx(this.registry.get("stageIdx")));
    this.optionsOpen = false;
    this.optParts = []; this.optRows = [];
    // Decorazioni isolate: sfondo/hero/logo/audio mancanti o eccezioni
    // non devono mai impedire la comparsa del menu essenziale.
    safe("sfondo Title", () => posterBg(this, randomUnlockedStageIdx(),
      { bg: "menu-menu-bg", shade: .08 }), () => {
        this.cameras.main.setBackgroundColor(0x0d0630);
        this.add.rectangle(W/4, H/2, W/2, H, 0x2a0d16, 1);
        this.add.rectangle(3 * W/4, H/2, W/2, H, 0x0d1d3a, 1);
      });
    safe("musica Title", () => playTrack("assets/musica.mp3"));
    for (const [cx, ci] of [[185, 0], [1095, 1]]) {
      safe("hero Title " + ci, () => {
        const c = CHARS[ci];
        const hero = fitImage(this, cx, 430, "hero-" + c.id, 340, 560);
        if (hero) {
          if (ci === 1) hero.setFlipX(true);
          this.tweens.add({ targets: hero, y: 422, duration: 1900 + ci * 260,
            ease: "Sine.easeInOut", yoyo: true, repeat: -1 });
        }
      });
    }
    safe("tag Title", () => {
      this.add.rectangle(1095, 30, 300, 38, 0x05050c, .88).setStrokeStyle(2, 0x3a4a63);
      this.add.text(1095, 30, "PLAYER 1: PRESS START", { fontFamily: FONT,
        fontSize: "16px", color: "#ffffff" }).setOrigin(.5);
    });
    safe("logo Title", () => logoOrText(this, W/2, 108, 440));
    this.descText = safe("descrizione Title", () =>
      plateText(this, W/2, 652, 760, 36, "",
        { font: "Arial, sans-serif", fontSize: 18, color: "#dce8f5" }).text) ||
      this.add.text(W/2, 652, "", { fontFamily: "Arial, sans-serif",
        fontSize: "18px", color: "#dce8f5" }).setOrigin(.5);
    this.lockMsg = this.add.text(W/2, 620, "",
      { fontFamily: FONT, fontSize: "19px", color: "#ff5b6a", stroke: "#000", strokeThickness: 4 })
      .setOrigin(.5).setAlpha(0).setDepth(20);
    if (!hasPlayableStage()) {
      this.lockMsg.setText("Nessuno stage giocabile al momento.")
        .setAlpha(1);
    }
    const titleItems = TITLE_MODES.map(m => ({
      label: m.label, desc: m.desc, asset: m.asset, locked: !!m.locked,
      action: () => {
        if (m.mode === "options") { this.menu.confirmed = false; this.openOptions(); return; }
        if (m.mode === "exit") { stopVoices(); this.scene.start("Intro"); return; }
        this.registry.set("mode", m.mode);
        this.registry.set("arcade", null);
        if (m.mode === "arcade") voice("arcade");
        this.scene.start("Select", { step: 0 });
      },
    }));
    this.menu = safe("menu Title", () => new MenuList(this, titleItems, W/2, 252, 440, 43, { columns: 1,
      onCursor: it => this.descText.setText(it.desc || ""),
      onDenied: it => {
        this.lockMsg.setText(`🔒 ${it.label}: bloccato, IN ARRIVO più avanti.`);
        this.tweens.killTweensOf(this.lockMsg);
        this.lockMsg.setAlpha(1);
        this.tweens.add({ targets: this.lockMsg, alpha: 0, delay: 1500, duration: 450 });
      },
      onMute: () => this.refreshFooter(),
    })) || this.buildFallbackMenu(titleItems);
    safe("footer Title", () => {
    this.add.rectangle(W/2, 698, W, 44, 0x05050c, .92);
    this.diffText = this.add.text(24, 698, "",
      { fontFamily: "Arial, sans-serif", fontSize: "16px", color: "#ffb020" })
      .setOrigin(0, .5).setInteractive({ useHandCursor: true });
    this.diffText.on("pointerdown", () => { audioInit(); this.cycleDifficulty(1); });
    this.add.text(1256, 698, "○/Invio conferma  •  frecce scegli  •  M audio  •  F schermo intero",
      { fontFamily: "Arial, sans-serif", fontSize: "16px", color: "#9fb0c3" }).setOrigin(1, .5);
    this.refreshFooter();
    });
    safe("opzioni Title", () => this.buildOptions());
    safe("input Title", () => this.input.on("pointerdown", () => safeAudio()));
  }
  /** Menu testuale essenziale se MenuList/asset esplodono: sempre usabile. */
  buildFallbackMenu(items) {
    const menu = { items, cursor: 0, confirmed: false, rows: [],
      setCursor: i => { menu.cursor = i; menu.refresh(); },
      refresh: () => menu.rows.forEach((r, i) => {
        r.text.setColor(i === menu.cursor ? "#ffd21f" : "#ffffff");
        if (i === menu.cursor) this.descText?.setText(items[i].desc || "");
      }),
      confirm: () => {
        if (menu.confirmed) return;
        const it = items[menu.cursor];
        if (it.locked) {
          this.lockMsg?.setText(`🔒 ${it.label}: bloccato, IN ARRIVO più avanti.`).setAlpha(1);
          return;
        }
        menu.confirmed = true; safe("conferma fallback", () => { stopVoices(); sfx.confirm(); });
        it.action();
      },
      update: () => {
        safe("pollPads fallback", () => pollPads());
        if (wasPressed("ArrowUp") || wasPressed("KeyW"))
          menu.setCursor((menu.cursor + items.length - 1) % items.length);
        if (wasPressed("ArrowDown") || wasPressed("KeyS"))
          menu.setCursor((menu.cursor + 1) % items.length);
        if (wasPressed("KeyM")) { safeAudio(); safe("mute fallback", () => toggleMute()); this.refreshFooter(); }
        if (wasPressed("Enter") || wasPressed("Space")) { safeAudio(); menu.confirm(); }
        clearPressed();
      },
    };
    items.forEach((it, i) => {
      const y = 252 + i * 43;
      const bg = this.add.rectangle(W/2, y, 440, 40, 0x14141c, .94)
        .setStrokeStyle(2, it.locked ? 0x55555f : 0xffb020)
        .setInteractive({ useHandCursor: true });
      const text = this.add.text(W/2, y, it.label, { fontFamily: FONT,
        fontSize: "24px", fontStyle: "italic", color: "#ffffff",
        stroke: "#000", strokeThickness: 4 }).setOrigin(.5);
      bg.on("pointerover", () => menu.setCursor(i));
      bg.on("pointerdown", () => { safeAudio(); menu.setCursor(i); menu.confirm(); });
      menu.rows.push({ bg, plate: bg, text, label: text, cy: y });
    });
    menu.refresh();
    return menu;
  }
  refreshFooter() {
    if (!this.diffText) return;
    const diff = DIFFICULTY[this.registry.get("difficulty")]
      ? this.registry.get("difficulty") : "normale";
    this.registry.set("difficulty", diff);
    this.diffText.setText(
      `Difficoltà: Q ◀ ${DIFFICULTY[diff].label} ▶ E   •   M audio ${audioState.muted ? "OFF" : "ON"}`);
  }
  cycleDifficulty(dir) {
    const keys = Object.keys(DIFFICULTY);
    const i = (keys.indexOf(this.registry.get("difficulty")) + dir + keys.length) % keys.length;
    this.registry.set("difficulty", keys[i]); sfx.select(); this.refreshFooter();
  }
  buildOptions() {
    this.optCursor = 0;
    this.optRowsData = [
      { label: () => `DIFFICOLTA': ◀ ${DIFFICULTY[this.registry.get("difficulty")].label} ▶`,
        adjust: d => this.cycleDifficulty(d), action: () => this.cycleDifficulty(1) },
      { label: () => `AUDIO: ${audioState.muted ? "OFF" : "ON"}`,
        adjust: () => { toggleMute(); this.refreshFooter(); },
        action: () => { toggleMute(); this.refreshFooter(); } },
      { label: () => "SCHERMO INTERO", action: () => this.scale.toggleFullscreen() },
      { label: () => "BACK", action: () => this.closeOptions() },
    ];
    const shade = this.add.rectangle(W/2, H/2, W, H, 0x05050c, .74)
      .setDepth(50).setInteractive();
    shade.on("pointerdown", () => this.closeOptions());
    const panel = this.add.rectangle(W/2, 368, 580, 424, 0x0d0d18, .97)
      .setStrokeStyle(3, 0xffb020).setDepth(51).setInteractive();
    const title = fitImage(this, W/2, 206, "menu-btn-main-options", 340, 62);
    const titleParts = title ? [title.setDepth(52)]
      : plateText(this, W/2, 206, 320, 46, "OPTIONS", { fontSize: 26 }).parts
          .map(p => p.setDepth(52));
    this.optParts = [shade, panel, ...titleParts];
    this.optRows = this.optRowsData.map((row, i) => {
      const y = 282 + i * 62;
      const glow = menuImage(this, W/2, y, "menu-btn-glow", 500, 74);
      if (glow) glow.setDepth(52).setAlpha(.9);
      const { plate, text, parts } = plateText(this, W/2, y, 452, 52, row.label(),
        { plate: "menu-plate-main", fontSize: 24 });
      parts.forEach(p => p.setDepth(53));
      plate.setInteractive({ useHandCursor: true });
      plate.on("pointerover", () => { this.optCursor = i; this.refreshOptions(); });
      plate.on("pointerdown", () => { audioInit(); this.optCursor = i; this.confirmOption(); });
      this.optParts.push(glow, ...parts);
      return { glow, plate, text, parts: parts.filter(Boolean) };
    });
    const hint = this.add.text(W/2, 548, "◀▶ cambia  •  ○/Invio conferma  •  ✕/Esc indietro",
      { fontFamily: "Arial, sans-serif", fontSize: "16px", color: "#9fb0c3" })
      .setOrigin(.5).setDepth(53);
    this.optParts.push(hint);
    this.optParts.filter(Boolean).forEach(p => p.setVisible(false));
  }
  refreshOptions() {
    this.optRows.forEach((r, i) => {
      const on = i === this.optCursor;
      if (r.glow) r.glow.setVisible(on);
      r.text.setText(this.optRowsData[i].label());
      r.text.setColor(on ? "#ffffff" : "#c9d2e0");
      const k = on ? 1.04 : 1;
      r.parts.forEach(p => {
        if (p.baseScaleX === undefined) { p.baseScaleX = p.scaleX; p.baseScaleY = p.scaleY; }
        p.setScale(p.baseScaleX * k, p.baseScaleY * k);
      });
    });
  }
  openOptions() {
    if (!this.optRows?.length) safe("opzioni Title retry", () => this.buildOptions());
    if (!this.optRows?.length) {
      this.lockMsg?.setText("OPTIONS non disponibili, menu comunque attivo.").setAlpha(1);
      return;
    }
    this.optionsOpen = true; this.optCursor = 0;
    this.optParts.filter(Boolean).forEach(p => p.setVisible(true));
    this.refreshOptions(); sfx.select();
  }
  closeOptions() {
    if (!this.optionsOpen) return;
    this.optionsOpen = false;
    this.optParts.filter(Boolean).forEach(p => p.setVisible(false));
    sfx.back();
  }
  confirmOption() {
    sfx.confirm();
    this.optRowsData[this.optCursor].action();
    if (this.optionsOpen) this.refreshOptions();
  }
  update() {
    safe("pollPads Title", () => pollPads());
    if (this.optionsOpen) {
      if (wasPressed("ArrowUp") || wasPressed("KeyW")) {
        this.optCursor = (this.optCursor + this.optRows.length - 1) % this.optRows.length;
        sfx.select(); this.refreshOptions();
      }
      if (wasPressed("ArrowDown") || wasPressed("KeyS")) {
        this.optCursor = (this.optCursor + 1) % this.optRows.length;
        sfx.select(); this.refreshOptions();
      }
      const adj = this.optRowsData[this.optCursor].adjust;
      if (adj && (wasPressed("ArrowLeft") || wasPressed("KeyA"))) { adj(-1); this.refreshOptions(); }
      if (adj && (wasPressed("ArrowRight") || wasPressed("KeyD"))) { adj(1); this.refreshOptions(); }
      if (wasPressed("KeyM")) { audioInit(); toggleMute(); this.refreshFooter(); this.refreshOptions(); }
      if (wasPressed("Enter") || wasPressed("Space")) { audioInit(); this.confirmOption(); }
      if (wasPressed("Escape")) this.closeOptions();
      clearPressed();
      return;
    }
    if (wasPressed("KeyQ")) this.cycleDifficulty(-1);
    if (wasPressed("KeyE")) this.cycleDifficulty(1);
    if (wasPressed("KeyF")) this.scale.toggleFullscreen();
    if (wasPressed("Escape")) { safe("uscita Title", () => { stopVoices(); sfx.back(); }); this.scene.start("Intro"); clearPressed(); return; }
    if (this.menu) this.menu.update(); else clearPressed();
  }
}

// Statistiche selezione: barre VITA/POTENZA/VELOCITA'/SALTO dai dati reali.
const STATS = [
  ["VITA", c => c.maxHp / 120, c => c.maxHp],
  ["POTENZA", c => c.power / 1.25, c => Math.round(c.power * 100)],
  ["VELOCITA'", c => c.speed / 1.25, c => Math.round(c.speed * 100)],
  ["SALTO", c => c.jump / 1.2, c => Math.round(c.jump * 100)],
];

export class SelectScene extends Phaser.Scene {
  constructor() { super("Select"); }
  init(data) { this.step = data.step || 0; }
  preload() {
    beginSceneLoad(this, "Caricamento selezione…", () => queueSelectAssets(this));
  }
  sidePanel(cx, color) {
    const right = cx > W/2;
    // Tag PLAYER fornito dalla sheet HUD, sopra l'hero.
    const headImg = fitImage(this, cx, 42, right ? "menu-label-player2" : "menu-label-player1", 230, 52);
    const head = this.add.text(cx, 76, "", { fontFamily: FONT, fontSize: "17px",
      fontStyle: "italic", color: "#" + color.toString(16).padStart(6, "0"),
      stroke: "#000", strokeThickness: 3 }).setOrigin(.5);
    // Hero a figura intera ricreato dal ritratto vero (assets/hero/).
    const img = fitImage(this, cx, 356, "hero-" + CHARS[0].id, 350, 540) ||
      this.add.image(cx, 356, "portrait-" + CHARS[0].id);
    const question = this.add.text(cx, 340, "?", { fontFamily: FONT, fontSize: "150px",
      color: "#3d465c", stroke: "#000", strokeThickness: 8 }).setOrigin(.5).setVisible(false);
    const badge = fitImage(this, cx, 340, "menu-badge-in-arrivo", 230, 57);
    if (badge) badge.setVisible(false);
    const name = this.add.text(cx, 576, "", { fontFamily: FONT, fontSize: "38px",
      fontStyle: "italic", color: "#ffffff", stroke: "#8f0a18", strokeThickness: 6 }).setOrigin(.5);
    // Pannello statistiche sotto il nome, come nel mockup.
    this.add.rectangle(cx, 650, 312, 104, 0x080a14, .88).setStrokeStyle(2, color);
    const fills = [], labels = [];
    STATS.forEach(([lab], j) => {
      const y = 618 + j * 20;
      labels.push(this.add.text(cx - 146, y, lab, { fontFamily: "Arial, sans-serif",
        fontSize: "12px", color: "#c9d2e0" }).setOrigin(0, .5));
      this.add.rectangle(cx - 38, y, 176, 11, 0x1e222e, 1)
        .setStrokeStyle(1, 0x78869c).setOrigin(0, .5);
      const fill = this.add.rectangle(cx - 36, y, 172, 8, 0xffbe32, 1).setOrigin(0, .5);
      fills.push(fill);
    });
    return { cx, head, headImg, img, question, badge, name, fills, labels };
  }
  setPanel(panel, idx, headLabel, placeholder = "") {
    panel.head.setText(headLabel);
    if (idx === null || idx === undefined) {
      panel.img.setVisible(false); panel.question.setVisible(true);
      if (panel.badge) panel.badge.setVisible(false);
      panel.name.setText("IN ATTESA").setColor("#8a94a6");
      panel.fills.forEach(f => f.setDisplaySize(0, 8));
      panel.labels.forEach((l, j) => l.setText(STATS[j][0]).setColor("#6d7688"));
      return;
    }
    const c = CHARS[idx], locked = !isCharUnlocked(idx);
    panel.question.setVisible(false);
    const heroKey = "hero-" + c.id;
    panel.img.setVisible(true).setTexture(hasTex(this, heroKey) ? heroKey : "portrait-" + c.id);
    const k = Math.min(350 / panel.img.width, 540 / panel.img.height);
    panel.img.setDisplaySize(panel.img.width * k, panel.img.height * k);
    panel.img.setFlipX(panel.cx > W/2);
    if (locked) panel.img.setTint(0x55555f).setAlpha(.55);
    else panel.img.clearTint().setAlpha(1);
    if (panel.badge) panel.badge.setVisible(locked);
    panel.name.setText(c.name.toUpperCase()).setColor(locked ? "#8a94a6" : "#ffffff");
    panel.name.setScale(panel.name.width > 330 ? 330 / panel.name.width : 1);
    STATS.forEach(([lab, frac, val], j) => {
      panel.labels[j].setText(`${lab} ${val(c)}`).setColor(locked ? "#6d7688" : "#c9d2e0");
      panel.fills[j].setDisplaySize(Math.max(0, Math.min(1, frac(c))) * 172, 8)
        .setFillStyle(locked ? 0x5a6274 : 0xffbe32, 1);
    });
  }
  create() {
    hideLoading();
    CHARS.forEach((c, i) => registerPortraitFrames(this, i));
    posterBg(this, this.registry.get("stageIdx"), { bg: "menu-select-bg", shade: .10 });
    playTrack("assets/musica-selezione.mp3");
    if (this.step === 0) voice("scegli-eroe"); // niente annuncio ripetuto al passo 2
    const mode = this.registry.get("mode");
    const who = mode === "cpucpu" ? (this.step === 0 ? "CPU 1 — Scegli il lottatore" : "CPU 2 — Scegli il lottatore") :
      mode === "arcade" ? "PLAYER 1 — Scegli il tuo lottatore" :
      this.step === 0 ? "PLAYER 1 — Scegli il tuo lottatore" :
      mode === "2p" ? "PLAYER 2 — Scegli il lottatore" : "CPU — Scegli l'avversario";
    const title = fitImage(this, W/2, 84, "menu-title-choose-hero", 640, 128);
    if (!title) this.add.text(W/2, 62, "CHOOSE YOUR HERO", { fontFamily: FONT,
      fontSize: "52px", fontStyle: "italic", color: "#fff",
      stroke: "#8f0a18", strokeThickness: 8 }).setOrigin(.5);
    plateText(this, W/2, 168, 470, 38, who, { fontSize: 18 });
    this.leftPanel = this.sidePanel(178, 0xff3c46);
    this.rightPanel = this.sidePanel(1102, 0x5abeff);
    this.confirmed = false;
    this.cursor = resolveCharIdx(this.registry.get("chosen")[mode === "arcade" ? 0 : this.step]);
    this.cards = [];
    CHARS.forEach((c, i) => {
      const locked = !isCharUnlocked(i);
      const x = 640 + (i - (CHARS.length - 1) / 2) * 126;
      const y = 330;
      // Frame thumb 148x132 ritagliato dal ritratto (solo frame texture,
      // asset sprite/atlas intatti): facce piene nella griglia centrale.
      const tex = this.textures.get("portrait-" + c.id);
      if (tex.key !== "__MISSING" && !tex.has("menu-thumb")) {
        const s = tex.getSourceImage(), ratio = 148 / 132;
        const ch = Math.min(s.height, s.width / ratio);
        tex.add("menu-thumb", 0, 0, Math.min(30, s.height - ch), s.width, ch);
      }
      const glow = menuImage(this, x, y, "menu-btn-glow", 150, 176);
      if (glow) glow.setAlpha(.85).setVisible(false);
      const bg = this.add.rectangle(x, y, 116, 146, 0x0d0d18, .94)
        .setStrokeStyle(2, locked ? 0x33333f : 0x5a1a24)
        .setInteractive({ useHandCursor: true });
      const parts = [bg];
      parts.push(this.add.rectangle(x, y - 70, 116, 6, locked ? 0x33333f : c.accent));
      const img = this.add.image(x, y - 18, "portrait-" + c.id, "menu-thumb");
      img.setDisplaySize(104, 94);
      parts.push(img);
      if (locked) {
        if (img.setTint) img.setTint(0x4a4a58);
        img.setAlpha(.5);
        parts.push(this.add.rectangle(x, y - 18, 104, 94, 0x05050c, .42));
        const badge = fitImage(this, x, y - 18, "menu-badge-in-arrivo", 110, 30);
        if (badge) parts.push(badge);
        else parts.push(this.add.text(x, y - 18, "🔒 BLOCCATO",
          { fontFamily: FONT, fontSize: "15px", color: "#ffffff" }).setOrigin(.5));
      }
      const nameT = this.add.text(x, y + 42, c.name,
        { fontFamily: FONT, fontSize: "16px", fontStyle: "italic",
          color: locked ? "#8a94a6" : "#fff" }).setOrigin(.5);
      if (nameT.width > 110) nameT.setScale(110 / nameT.width);
      parts.push(nameT);
      parts.push(this.add.text(x, y + 62, locked ? "BLOCCATO" : c.title,
        { fontFamily: "Arial", fontSize: "11px", color: locked ? "#6d7688" : "#aebdd2" }).setOrigin(.5));
      const tag = this.add.text(x - 42, y - 88, "", { fontFamily: FONT, fontSize: "20px",
        color: "#ff5b6a", stroke: "#000", strokeThickness: 4 }).setOrigin(.5).setVisible(false);
      bg.on("pointerover", () => { if (this.cursor !== i) { this.cursor = i; this.refresh(); } });
      bg.on("pointerdown", () => { audioInit(); this.cursor = i; this.refresh(); this.confirm(); });
      this.cards.push({ bg, glow, tag, parts, locked, shaking: false, x, y });
    });
    const info = plateText(this, W/2, 492, 560, 76, "",
      { font: "Arial, sans-serif", fontSize: 18, color: "#dce8f5" });
    this.infoText = info.text;
    this.lockMsg = this.add.text(W/2, 552, "",
      { fontFamily: FONT, fontSize: "19px", color: "#ff5b6a", stroke: "#000", strokeThickness: 4 })
      .setOrigin(.5).setAlpha(0).setDepth(20);
    smallButton(this, 452, 640, "menu-btn-back", "BACK", () => this.back(), 210, 58);
    smallButton(this, 828, 640, "menu-btn-confirm", "CONFIRM", () => this.confirm(), 230, 58);
    fitImage(this, 640, 640, "menu-btn-select", 150, 48);
    this.add.text(W/2, 692, "○ conferma • ✕ indietro",
      { fontFamily: "Arial, sans-serif", fontSize: "15px", color: "#9fb0c3" }).setOrigin(.5);
    this.refresh();
  }
  refresh() {
    const mode = this.registry.get("mode");
    const cursorColor = this.step === 1 ? 0x5abeff : 0xffd21f;
    const cursorTag = mode === "cpucpu" ? (this.step === 0 ? "CPU1" : "CPU2")
      : this.step === 0 ? "P1" : mode === "2p" ? "P2" : "CPU";
    this.cards.forEach((card, i) => {
      const on = i === this.cursor;
      card.bg.setStrokeStyle(on ? 5 : 2,
        on ? (card.locked ? 0xff5b6a : cursorColor) : (card.locked ? 0x33333f : 0x5a1a24));
      if (card.glow) card.glow.setVisible(on);
      const chosen0 = this.step === 1 && this.registry.get("chosen")[0] === i;
      card.tag.setVisible(on || chosen0)
        .setText(on ? cursorTag : (mode === "cpucpu" ? "CPU1" : "P1"))
        .setColor(on && this.step === 1 ? "#7ec8ff" : "#ff5b6a");
    });
    const leftHead = mode === "cpucpu" ? "CPU 1" : "PLAYER 1";
    const rightHead = mode === "2p" ? "PLAYER 2" : "PLAYER 2 / CPU";
    if (this.step === 0) {
      this.setPanel(this.leftPanel, this.cursor, leftHead);
      this.setPanel(this.rightPanel, null, mode === "arcade" ? "ARCADE" : rightHead);
    } else {
      this.setPanel(this.leftPanel, resolveCharIdx(this.registry.get("chosen")[0]), leftHead);
      this.setPanel(this.rightPanel, this.cursor, rightHead);
    }
    const c = CHARS[this.cursor];
    this.infoText.setText(isCharUnlocked(this.cursor)
      ? `Speciale: ${c.special}  •  Super: ${c.super}\n${c.desc}`
      : `🔒 ${c.name}: BLOCCATO • IN ARRIVO`);
    this.infoText.setScale(1);
    if (this.infoText.width > 500) this.infoText.setScale(500 / this.infoText.width);
  }
  denied() {
    sfx.back();
    const card = this.cards[this.cursor];
    this.lockMsg.setText(`🔒 ${CHARS[this.cursor].name}: bloccato, arriva più avanti.`);
    this.tweens.killTweensOf(this.lockMsg);
    this.lockMsg.setAlpha(1);
    this.tweens.add({ targets: this.lockMsg, alpha: 0, delay: 1600, duration: 500 });
    if (card && !card.shaking) {
      card.shaking = true;
      this.tweens.add({ targets: card.parts, x: "+=9", duration: 45, yoyo: true, repeat: 3,
        onComplete: () => { card.shaking = false; } });
    }
  }
  confirm() {
    if (this.confirmed) return;
    if (!isCharUnlocked(this.cursor)) { this.denied(); return; }
    this.confirmed = true;
    stopVoices();
    sfx.confirm();
    const mode = this.registry.get("mode"), i = this.cursor;
    const chosen = [...this.registry.get("chosen")];
    if (mode === "arcade") {
      chosen[0] = i;
      const order = arcadeOrderFor(i); // avversari sbloccati + finale mirror
      this.registry.set("arcade", { step: 0, order });
      chosen[1] = order[0];
      this.registry.set("chosen", chosen);
      this.scene.start("StageSelect");
    } else if (this.step === 0) {
      chosen[0] = i; this.registry.set("chosen", chosen);
      this.scene.start("Select", { step: 1 });
    } else {
      chosen[1] = i; this.registry.set("chosen", chosen);
      if (mode === "training") {
        // Training: niente scelta del livello, Training Room automatica.
        this.registry.set("stageIdx",
          stageIdxForMode(mode, this.registry.get("stageIdx")));
        this.scene.start("Versus");
      } else {
        this.scene.start("StageSelect");
      }
    }
  }
  back() {
    stopVoices(); sfx.back();
    this.scene.start(this.step === 1 ? "Select" : "Title", { step: 0 });
  }
  update() {
    pollPads();
    let c = this.cursor;
    if (wasPressed("ArrowLeft") || wasPressed("KeyA")) c = (c + CHARS.length - 1) % CHARS.length;
    if (wasPressed("ArrowRight") || wasPressed("KeyD")) c = (c + 1) % CHARS.length;
    if (wasPressed("ArrowDown") || wasPressed("KeyS")) c = (c + 1) % CHARS.length;
    if (wasPressed("ArrowUp") || wasPressed("KeyW")) c = (c + CHARS.length - 1) % CHARS.length;
    if (c !== this.cursor) { this.cursor = c; sfx.select(); this.refresh(); }
    if (wasPressed("KeyM")) { audioInit(); toggleMute(); }
    if (wasPressed("Enter") || wasPressed("Space")) { audioInit(); this.confirm(); }
    if (wasPressed("Escape")) this.back();
    clearPressed();
  }
}

// StageSelect v1.3.11-alpha: 4 card grandi in fila (una per stage
// reale), centrate nel canvas 1280x720. Navigazione con wrap:
// sinistra/su = precedente, destra/giu' = successivo (tastiera
// frecce/WASD e gamepad D-pad/analogico via pollPads), mouse/touch
// su hover e click. La conferma ha priorita' sul movimento: il
// pulsante ○ del pad mappa anche su "su" (salto), senza priorita'
// confermerebbe lo stage sbagliato.
export const STAGE_SELECT_LAYOUT = { columns: 4, cardW: 292, cardH: 320,
  gapX: 308, centerY: 382, posterW: 268, posterH: 152 };
export function moveStageCursor(pos, delta, total) {
  if (!total) return 0;
  return ((pos + delta) % total + total) % total;
}

export class StageSelectScene extends Phaser.Scene {
  constructor() { super("StageSelect"); }
  preload() {
    beginSceneLoad(this, "Caricamento stage…", () => queueStageSelectAssets(this));
  }
  create() {
    hideLoading();
    visibleStageIndexes().forEach(i => registerStageCard(this, i));
    posterBg(this, this.registry.get("stageIdx"), { bg: "menu-select-bg", shade: .22 });
    voice("scegli-livello");
    const chosen = this.registry.get("chosen");
    const title = fitImage(this, W/2, 62, "menu-title-choose-stage", 620, 118);
    if (!title) this.add.text(W/2, 56, "CHOOSE YOUR STAGE", { fontFamily: FONT,
      fontSize: "48px", fontStyle: "italic", color: "#fff",
      stroke: "#8f0a18", strokeThickness: 8 }).setOrigin(.5);
    plateText(this, W/2, 124, 520, 40,
      `${CHARS[chosen[0]].name} VS ${CHARS[chosen[1]].name}`,
      { fontSize: 20, color: "#ffb020" });
    this.add.text(W/2, 170, "4 stage reali • sfondi animati in video-loop",
      { fontFamily: "Arial, sans-serif", fontSize: "16px", color: "#c9d2e0",
        stroke: "#000", strokeThickness: 3 }).setOrigin(.5);
    this.confirmed = false;
    this.visibleStages = visibleStageIndexes(); // i 4 stage reali
    const resolved = resolveStageIdx(this.registry.get("stageIdx"));
    this.cursorPos = resolved >= 0 ? this.visibleStages.indexOf(resolved) : 0;
    if (this.cursorPos < 0) this.cursorPos = 0;
    this.cursor = this.visibleStages[this.cursorPos] ?? -1;
    this.cards = [];
    const L = STAGE_SELECT_LAYOUT;
    this.visibleStages.forEach((i, pos) => {
      const st = STAGES[i];
      const locked = !isStageUnlocked(i);
      const x = W/2 + (pos - (this.visibleStages.length - 1) / 2) * L.gapX;
      const y = L.centerY;
      const glow = menuImage(this, x, y, "menu-btn-glow", L.cardW + 24, L.cardH + 24);
      if (glow) glow.setAlpha(.85).setVisible(false);
      const bg = this.add.rectangle(x, y, L.cardW, L.cardH, 0x0d0d18, .94)
        .setStrokeStyle(2, locked ? 0x33333f : 0x5a1a24)
        .setInteractive({ useHandCursor: true });
      // Frame "card" ritagliato in loader: niente maschere geometriche
      // (fragili e causa di blocco scena), immagine già in proporzione card.
      const hasCard = !!st.file && hasTex(this, "stage-" + st.id);
      const img = hasCard ? this.add.image(x, y - 72, "stage-" + st.id, "card")
        : this.add.rectangle(x, y - 72, L.posterW, L.posterH, 0x14141c, 1)
            .setStrokeStyle(2, 0x33333f);
      if (hasCard) img.setDisplaySize(L.posterW, L.posterH);
      const parts = [bg, img];
      if (!hasCard) parts.push(this.add.text(x, y - 72, st.name,
        { fontFamily: FONT, fontSize: "25px", fontStyle: "italic", align: "center",
          color: "#dce8f5", stroke: "#000", strokeThickness: 4 }).setOrigin(.5));
      const namePlate = plateText(this, x, y + 34, 272, 42, st.name,
        { plate: "menu-plate-small", fontSize: 21,
          color: locked ? "#8a94a6" : "#ffffff" });
      parts.push(...namePlate.parts);
      parts.push(this.add.text(x, y + 72, st.sub,
        { fontFamily: "Arial", fontSize: "14px", color: "#aebdd2" }).setOrigin(.5));
      parts.push(this.add.text(x, y + 112, st.desc,
        { fontFamily: "Arial, sans-serif", fontSize: "13px", color: "#8fa0b8",
          align: "center", wordWrap: { width: 258 } }).setOrigin(.5));
      bg.on("pointerover", () => { if (this.cursorPos !== pos) {
        this.cursorPos = pos; this.cursor = i; this.refresh(); } });
      bg.on("pointerdown", () => { safeAudio(); this.cursorPos = pos; this.cursor = i;
        this.refresh(); this.confirm(); });
      this.cards.push({ bg, glow, parts, locked, shaking: false, stageIdx: i, pos, x, y });
    });
    this.lockMsg = this.add.text(W/2, 576, "",
      { fontFamily: FONT, fontSize: "19px", color: "#ff5b6a", stroke: "#000", strokeThickness: 4 })
      .setOrigin(.5).setAlpha(0).setDepth(20);
    smallButton(this, 452, 640, "menu-btn-back", "BACK", () => this.back(), 210, 56);
    smallButton(this, 828, 640, "menu-btn-confirm", "CONFIRM", () => this.confirm(), 230, 56);
    this.add.text(W/2, 692, hasPlayableStage()
      ? "◀ ▶ scegli • ○ conferma • ✕ indietro"
      : "Nessuno stage giocabile al momento",
      { fontFamily: "Arial, sans-serif", fontSize: "15px", color: "#9fb0c3" }).setOrigin(.5);
    this.refresh();
  }
  refresh() {
    this.cards.forEach((card, pos) => {
      const on = pos === this.cursorPos;
      card.bg.setStrokeStyle(on ? 6 : 2,
        on ? (card.locked ? 0xff5b6a : 0xffd21f) : (card.locked ? 0x33333f : 0x5a1a24));
      if (card.glow) card.glow.setVisible(on);
    });
  }
  denied() {
    // Guardia di sicurezza (i 4 stage reali sono tutti sbloccati):
    // suono, messaggio e card che trema se uno stage fosse bloccato.
    sfx.back();
    const card = this.cards[this.cursorPos];
    this.lockMsg.setText(`🔒 ${STAGES[this.cursor].name}: bloccato, in arrivo più avanti.`);
    this.tweens.killTweensOf(this.lockMsg);
    this.lockMsg.setAlpha(1);
    this.tweens.add({ targets: this.lockMsg, alpha: 0, delay: 1600, duration: 500 });
    if (card && !card.shaking) {
      card.shaking = true;
      this.tweens.add({ targets: card.parts, x: "+=9", duration: 45, yoyo: true, repeat: 3,
        onComplete: () => { card.shaking = false; } });
    }
  }
  confirm() {
    if (this.confirmed) return;
    if (!isStageUnlocked(this.cursor)) { this.denied(); return; }
    this.confirmed = true;
    stopVoices();
    sfx.confirm();
    this.registry.set("stageIdx", this.cursor);
    this.scene.start("Versus");
  }
  back() { stopVoices(); sfx.back(); this.scene.start("Select", { step: 0 }); }
  update() {
    safe("pollPads StageSelect", () => pollPads());
    // Conferma prima del movimento (○ pad = conferma + "su").
    if (wasPressed("Enter") || wasPressed("Space")) {
      audioInit(); this.confirm(); clearPressed(); return;
    }
    if (wasPressed("Escape")) { this.back(); clearPressed(); return; }
    let delta = 0;
    if (wasPressed("ArrowLeft") || wasPressed("KeyA") ||
        wasPressed("ArrowUp") || wasPressed("KeyW")) delta -= 1;
    if (wasPressed("ArrowRight") || wasPressed("KeyD") ||
        wasPressed("ArrowDown") || wasPressed("KeyS")) delta += 1;
    if (delta) {
      this.cursorPos = moveStageCursor(this.cursorPos, delta, this.visibleStages.length);
      this.cursor = this.visibleStages[this.cursorPos];
      safe("sfx StageSelect", () => sfx.select()); this.refresh();
    }
    if (wasPressed("KeyM")) { audioInit(); toggleMute(); }
    clearPressed();
  }
}

export class VersusScene extends Phaser.Scene {
  constructor() { super("Versus"); }
  preload() {
    // ann-vs + asset del match scelto: Fight parte senza attese.
    beginSceneLoad(this, "Preparazione combattimento…", () =>
      queueVersusAssets(this, this.registry.get("chosen"), this.registry.get("stageIdx")));
  }
  create() {
    hideLoading();
    (this.registry.get("chosen") || []).forEach(ci => registerPortraitFrames(this, ci));
    this.leaving = false; // scene Phaser riusate: senza reset la rivincita si blocca qui
    // Transizione armata PRIMA di audio/immagini/tween: anche se un asset
    // o l'audio lanciassero un'eccezione più sotto, il VS deve avanzare.
    // Doppio binario: timer Phaser + watchdog setTimeout reale (se il
    // Clock della scena restasse fermo) + skip click/Invio in update.
    this.versusStartedAt = Date.now();
    const go = () => {
      if (this.leaving) return;
      this.leaving = true;
      if (this.versusWatchdog) { clearTimeout(this.versusWatchdog); this.versusWatchdog = null; }
      const target = stageIdxForMode(this.registry.get("mode"),
        this.registry.get("stageIdx")) >= 0 ? "Fight" : "Title";
      console.info("[ABA] Versus -> " + target);
      try { this.scene.start(target); }
      catch (e) {
        console.warn("[ABA] Versus -> " + target + " fallita, riprovo Title:", e);
        this.leaving = false;
        this.versusWatchdog = setTimeout(go, 250);
      }
    };
    this.goFight = go;
    this.time.delayedCall(2600, go);
    this.versusWatchdog = setTimeout(go, 3400);
    this.events.once("shutdown", () => {
      if (this.versusWatchdog) { clearTimeout(this.versusWatchdog); this.versusWatchdog = null; }
    });
    this.input.on("pointerdown", () => { try { audioInit(); } catch (e) { console.warn("[ABA] audioInit VS:", e); } go(); });
    const chosen = this.registry.get("chosen").map(resolveCharIdx); // mai bloccati
    this.registry.set("chosen", chosen);
    // In Training lo stage è forzato alla Training Room anche se il
    // registry arrivasse con un'altra selezione (rivincita/cambio).
    const stageIdx = stageIdxForMode(this.registry.get("mode"),
      this.registry.get("stageIdx"));
    this.registry.set("stageIdx", stageIdx);
    const st = stageIdx >= 0 ? STAGES[stageIdx] : null;
    posterBg(this, stageIdx, { bg: "menu-menu-bg", shade: .28 });
    if (!st) {
      // Fallback senza stage giocabili: messaggio chiaro e ritorno al menu.
      this.noStage = true;
      this.add.rectangle(W/2, H/2, 900, 300, 0x080a14, .94).setStrokeStyle(3, 0xffb020);
      this.add.text(W/2, 292, "NESSUNO STAGE GIOCABILE", { fontFamily: FONT,
        fontSize: "42px", fontStyle: "italic", color: "#ffffff",
        stroke: "#8f0a18", strokeThickness: 7 }).setOrigin(.5);
      this.add.text(W/2, 366,
        "Nessuno stage giocabile al momento.\nPremi Invio o tocca per tornare al menu.",
        { fontFamily: "Arial, sans-serif", fontSize: "24px", align: "center",
          color: "#dce8f5" }).setOrigin(.5);
      return;
    }
    voice("versus");
    const themeChar = chosen[Math.random() < .5 ? 0 : 1];
    playTrack(CHARS[themeChar].theme);
    plateText(this, W/2, 58, 620, 52, `${st.name}  ${st.sub}`, { fontSize: 28 });
    chosen.forEach((ci, side) => {
      const c = CHARS[ci], x = side === 0 ? 330 : 950;
      this.add.rectangle(x, 368, 400, 500, 0x0d0d18, .72).setStrokeStyle(3, c.accent);
      const img = fitImage(this, x, 330, "hero-" + c.id, 380, 460) ||
        this.add.image(x, 322, "portrait-" + c.id);
      if (!hasTex(this, "hero-" + c.id)) img.setScale(Math.min(360 / img.width, 400 / img.height));
      if (side === 1) img.setFlipX(true); // P2 guarda verso il centro
      plateText(this, x, 552, 360, 50, c.name,
        { plate: "menu-plate-main", fontSize: 30 });
      this.add.text(x, 600, `“${c.quote}”`, { fontFamily: "Arial", fontSize: "17px", color: "#c9d2e0",
        wordWrap: { width: 370 }, align: "center" }).setOrigin(.5);
    });
    const vs = this.add.image(W/2, 368, "ann-vs");
    vs.setScale(Math.min(420 / vs.width, 300 / vs.height));
    this.tweens.add({ targets: vs, scale: vs.scale * 1.12, duration: 220, yoyo: true, repeat: 3 });
    const start = fitImage(this, W/2, 672, "menu-btn-start", 230, 58);
    if (start) this.tweens.add({ targets: start, alpha: .5, duration: 560,
      ease: "Sine.easeInOut", yoyo: true, repeat: -1 });
    this.add.text(W/2, 706, "○/Invio o tocco per saltare",
      { fontFamily: "Arial, sans-serif", fontSize: "14px", color: "#9fb0c3" }).setOrigin(.5);
  }
  update() {
    // Fallback temporale in update: se Clock/tween fossero fermi ma la
    // scena si aggiorna, dopo 3,2s reali si entra comunque in Fight.
    if (!this.leaving && this.versusStartedAt && Date.now() - this.versusStartedAt > 3200) this.goFight();
    try { pollPads(); } catch (e) { console.warn("[ABA] pollPads VS:", e); }
    if (wasPressed("KeyM")) { try { audioInit(); toggleMute(); } catch (e) { console.warn("[ABA] audio VS:", e); } }
    if (wasPressed("Enter") || wasPressed("Space")) { try { audioInit(); } catch (e) { console.warn("[ABA] audioInit VS:", e); } this.goFight(); }
    clearPressed();
  }
}

export class MatchEndScene extends Phaser.Scene {
  constructor() { super("MatchEnd"); }
  preload() {
    beginSceneLoad(this, "Caricamento risultato…", () =>
      queueMatchEndAssets(this, this.registry.get("chosen"), this.registry.get("winner") ?? 0));
  }
  create() {
    hideLoading();
    registerEyesFrame(this, (this.registry.get("chosen") || [0, 1])[this.registry.get("winner") ?? 0]);
    posterBg(this, this.registry.get("stageIdx"), { bg: "menu-menu-bg", shade: .34 });
    const chosen = this.registry.get("chosen").map(resolveCharIdx);
    this.registry.set("chosen", chosen);
    const mode0 = this.registry.get("mode"), arcade0 = this.registry.get("arcade");
    const winnerSide = this.registry.get("winner") ?? 0;
    const w = CHARS[chosen[winnerSide]];
    const eyes = this.add.image(W/2, 84, "eyes-" + w.id, "end");
    eyes.setDisplaySize(W, 168); // frame cover: occhi non schiacciati
    this.add.rectangle(W/2, 172, W, 8, 0xe1061b);
    const arcadeWon = mode0 === "arcade" && winnerSide === 0 && arcade0 && arcade0.step >= arcade0.order.length - 1;
    // Grafica YOU WIN/YOU LOSE di Francesco (PLAYER 1/2 in 2P e CPU vs CPU).
    const resultKey = (mode0 === "2p" || mode0 === "cpucpu")
      ? "menu-label-player" + (winnerSide + 1)
      : winnerSide === 0 ? "menu-label-you-win" : "menu-label-you-lose";
    if (this.textures.exists(resultKey) && this.textures.get(resultKey).key !== "__MISSING") {
      const resultShadow = this.add.image(W/2 + 5, 228, resultKey)
        .setTint(0x000000).setAlpha(.52);
      resultShadow.setDisplaySize(348, 348 * resultShadow.height / resultShadow.width);
      const resultImg = this.add.image(W/2, 222, resultKey);
      resultImg.setDisplaySize(348, 348 * resultImg.height / resultImg.width);
      for (const img of [resultShadow, resultImg])
        img.setScale(img.scaleX * 1.28, img.scaleY * 1.28);
      this.tweens.add({ targets: [resultShadow, resultImg],
        scaleX: resultImg.scaleX / 1.28, scaleY: resultImg.scaleY / 1.28,
        duration: 340, ease: "Back.easeOut" });
    }
    const winT = this.add.text(W/2, 300, arcadeWon ? `${w.name} CAMPIONE DI AKIHABARA!` : `${w.name} VINCE!`, { fontFamily: FONT, fontSize: "58px", fontStyle: "italic",
      color: "#fff", stroke: "#8f0a18", strokeThickness: 8 }).setOrigin(.5);
    if (winT.width > 1180) winT.setScale(1180 / winT.width);
    this.add.text(W/2, 356, `“${w.quote}”`, { fontFamily: "Arial", fontSize: "22px", color: "#c9d2e0" }).setOrigin(.5);
    const mode = this.registry.get("mode"), arcade = this.registry.get("arcade");
    const items = [];
    if (mode === "arcade" && winnerSide === 0 && arcade && arcade.step < arcade.order.length - 1) {
      items.push({ label: "PROSSIMA TAPPA ARCADE →", action: () => {
        arcade.step++;
        const ch = [...chosen]; ch[1] = resolveCharIdx(arcade.order[arcade.step]);
        this.registry.set("chosen", ch);
        this.registry.set("arcade", arcade);
        this.registry.set("stageIdx", randomUnlockedStageIdx()); // Arcade: random tra i 4 stage reali
        this.scene.start("Versus");
      }});
    }
    items.push(
      { label: "RIVINCITA", action: () => this.scene.start("Versus") },
      { label: "CAMBIA LOTTATORI", action: () => this.scene.start("Select", { step: 0 }) },
      { label: "MENU PRINCIPALE", action: () => this.scene.start("Title") },
    );
    this.menu = new MenuList(this, items, W/2, 450, 640, 66);
  }
  update() { this.menu.update(); }
}
