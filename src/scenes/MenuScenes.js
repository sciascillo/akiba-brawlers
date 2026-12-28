// Scene menu stile console, ridisegnate sul concept di Francesco:
// logo centrale, placche verticali fuoco/fulmini (asset ricreati a
// codice in assets/menu/, vedi tools/build_menu.py), lottatori ai lati,
// selezione CHOOSE YOUR HERO con grandi ritratti P1/P2 e statistiche.
// Personaggi: solo sciascillo/Bass/Zechs sbloccati, Momo/Enigmimmo
// bloccati; stage: solo Akihabara sbloccata.
import { W, H, CHARS, STAGES, DIFFICULTY, isStageUnlocked, resolveStageIdx, randomUnlockedStageIdx,
  isCharUnlocked, resolveCharIdx, arcadeOrderFor } from "../data.js?v=1.1.1";
import { wasPressed, pollPads, clearPressed } from "../input.js?v=1.1.1";
import { audioInit, playTrack, voice, stopVoices, sfx, toggleMute, audioState } from "../audio.js?v=1.1.1";
import { beginSceneLoad, queueSelectAssets, queueStageSelectAssets,
  queueVersusAssets, queueMatchEndAssets, registerStageCard,
  registerPortraitFrames, registerEyesFrame, hideLoading } from "../loader.js?v=1.1.1";

const FONT = "Arial Black, Arial, sans-serif";
const hasTex = (scene, key) =>
  scene.textures.exists(key) && scene.textures.get(key).key !== "__MISSING";

/** Immagine asset menu con dimensione di visualizzazione; null se manca. */
function menuImage(scene, x, y, key, w, h) {
  if (!hasTex(scene, key)) return null;
  const img = scene.add.image(x, y, key);
  img.setDisplaySize(w, h ?? w * img.height / img.width);
  return img;
}

/** Placchetta vuota + testo dinamico (opzioni, nomi, descrizioni). */
function plateText(scene, x, y, w, h, label, opts = {}) {
  const parts = [];
  const plate = menuImage(scene, x, y, opts.plate || "menu-plate-wide", w, h);
  if (plate) parts.push(plate);
  else parts.push(scene.add.rectangle(x, y, w, h, 0x14141c, .92)
    .setStrokeStyle(2, opts.stroke ?? 0x5a1a24));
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
  const img = menuImage(scene, x, y, key, w, h);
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
  const st = STAGES[resolveStageIdx(idx ?? scene.registry.get("stageIdx"))];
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
  if (scene.textures.exists("logo-alpha") && scene.textures.get("logo-alpha").key !== "__MISSING") {
    const img = scene.add.image(x, y, "logo-alpha");
    const base = Math.min(width / img.width, 196 / img.height); // mai sopra il menu
    img.setScale(base);
    // Logo che respira: scala/bob sottili e continui.
    scene.tweens.add({ targets: img, scale: base * 1.018, y: y - 4,
      duration: 2100, ease: "Sine.easeInOut", yoyo: true, repeat: -1 });
    return img;
  }
  // Placeholder finché il logo Alpha vero non viene reinserito in pubblicazione.
  const t = scene.add.text(x, y - 18, "AKIBA BRAWLERS", {
    fontFamily: FONT, fontSize: "58px", fontStyle: "italic", align: "center",
    color: "#ffffff", stroke: "#8f0a18", strokeThickness: 10 }).setOrigin(.5);
  scene.add.text(x, y + 34, "ALPHA", { fontFamily: FONT, fontSize: "42px",
    fontStyle: "italic", color: "#ffb020", stroke: "#3a0d16", strokeThickness: 7 }).setOrigin(.5);
  scene.add.text(x, y + 72, "v1.1.1 — PHASER", { fontFamily: FONT, fontSize: "17px", color: "#ffb020" }).setOrigin(.5);
  return t;
}

/** Lista menu a placche: tastiera/gamepad/mouse/touch, voci bloccate
 *  non confermabili (shake + callback), bagliore e frecce sulla voce attiva. */
export class MenuList {
  constructor(scene, items, x, y, w = 760, rowH = 76, opts = {}) {
    this.scene = scene; this.items = items; this.cursor = 0; this.rows = [];
    this.opts = opts; this.confirmed = false; this.lastCursor = -1;
    items.forEach((it, i) => {
      const cy = y + i * rowH, ph = rowH - 2;
      const glow = menuImage(scene, x, cy, "menu-btn-glow", w + 58, rowH + 24);
      if (glow) {
        glow.setAlpha(0);
        scene.tweens.add({ targets: glow, alpha: .95, duration: 560,
          ease: "Sine.easeInOut", yoyo: true, repeat: -1 });
      }
      let plate = it.asset ? menuImage(scene, x, cy, it.asset, w, ph) : null;
      let label = null, desc = null;
      if (!plate) {
        plate = menuImage(scene, x, cy, "menu-plate-main", w, ph) ||
          scene.add.rectangle(x, cy, w, ph, 0x14141c, .92).setStrokeStyle(2, 0x5a1a24);
        label = scene.add.text(x, cy - (it.desc && rowH >= 64 ? 13 : 0), it.label, {
          fontFamily: FONT, fontSize: Math.min(30, rowH * .44) + "px", fontStyle: "italic",
          color: "#f2f4f8", stroke: "#000", strokeThickness: 4 }).setOrigin(.5);
        if (label.width > w - 90) label.setScale((w - 90) / label.width);
        if (it.desc && rowH >= 64) desc = scene.add.text(x, cy + 19, it.desc, {
          fontFamily: "Arial, sans-serif", fontSize: "15px", color: "#9fb0c3" }).setOrigin(.5);
      }
      if (it.locked && plate.setTint) plate.setTint(0xa8b0c2).setAlpha(.84);
      const badge = it.locked
        ? menuImage(scene, x + w / 2 - 28, cy, "menu-badge-locked", 132, 36) : null;
      const arrowL = menuImage(scene, x - w / 2 - 34, cy, "menu-arrow-right", 42, 32);
      const arrowR = menuImage(scene, x + w / 2 + (it.locked ? 74 : 34), cy,
        "menu-arrow-left", 42, 32);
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
    this.confirmed = true; stopVoices(); sfx.confirm(); it.action();
  }
  update() {
    pollPads();
    const up = wasPressed("ArrowUp") || wasPressed("KeyW");
    const down = wasPressed("ArrowDown") || wasPressed("KeyS");
    if (up || down) {
      this.cursor = (this.cursor + (down ? 1 : -1) + this.items.length) % this.items.length;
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
    this.leaving = false; // scene Phaser riusate: reset a ogni ingresso
    this.cameras.main.setBackgroundColor(0x0d0630);
    const img = this.add.image(W/2, H/2, "intro");
    img.setScale(Math.min(W / img.width, H / img.height));
    img.setAlpha(0);
    const go = () => { if (this.leaving) return; this.leaving = true; this.scene.start("Title"); };
    this.goTitle = go;
    this.tweens.add({ targets: img, alpha: 1, duration: 650, ease: "Sine.easeInOut", yoyo: true, hold: 2200, onComplete: go });
    const start = menuImage(this, W/2, 652, "menu-btn-start", 230, 54);
    if (start) this.tweens.add({ targets: start, alpha: .45, duration: 620,
      ease: "Sine.easeInOut", yoyo: true, repeat: -1 });
    this.input.on("pointerdown", () => { audioInit(); go(); });
    this.time.delayedCall(3600, go);
  }
  update() {
    pollPads();
    if (wasPressed("KeyM")) { audioInit(); toggleMute(); }
    if (wasPressed("Enter") || wasPressed("Space") || wasPressed("Escape")) { audioInit(); this.goTitle(); }
    clearPressed();
  }
}

// Voci menu principale stile concept: modalità esistenti + bloccate
// ONLINE BATTLE / CHALLENGES (IN ARRIVO) + OPTIONS + EXIT.
export const TITLE_MODES = [
  { mode:"arcade", label:"ARCADE MODE", asset:"menu-btn-arcade-mode",
    desc:"Scala gli avversari sbloccati, finale mirror" },
  { mode:"cpu", label:"VERSUS CPU", asset:"menu-btn-versus-cpu",
    desc:"Una sfida singola contro il computer" },
  { mode:"2p", label:"2 GIOCATORI", asset:"menu-btn-2-giocatori",
    desc:"Due lottatori sulla stessa tastiera" },
  { mode:"training", label:"TRAINING", asset:"menu-btn-training",
    desc:"Allenamento: vita ed energia infinite, hitbox e frame data" },
  { mode:"cpucpu", label:"CPU VS CPU", asset:"menu-btn-cpu-vs-cpu",
    desc:"Guarda le CPU picchiarsi da sole" },
  { mode:"online", label:"ONLINE BATTLE", asset:"menu-btn-online-battle", locked:true,
    desc:"ONLINE BATTLE — bloccato, IN ARRIVO più avanti" },
  { mode:"challenges", label:"CHALLENGES", asset:"menu-btn-challenges", locked:true,
    desc:"CHALLENGES — bloccato, IN ARRIVO più avanti" },
  { mode:"options", label:"OPTIONS", asset:"menu-btn-options",
    desc:"Difficoltà, audio e schermo intero" },
  { mode:"exit", label:"EXIT", asset:"menu-btn-exit",
    desc:"Torna alla schermata introduttiva" },
];

export class TitleScene extends Phaser.Scene {
  constructor() { super("Title"); }
  create() {
    posterBg(this, randomUnlockedStageIdx(), { bolts: true }); // solo stage sbloccati
    playTrack("assets/musica.mp3");
    this.optionsOpen = false;
    // Lottatori ai lati come nel concept: sciascillo (fuoco) e Bass (elettrico).
    for (const [cx, ci, color] of [[172, 0, 0xff3c46], [1108, 1, 0x5abeff]]) {
      const c = CHARS[ci];
      this.add.rectangle(cx, 394, 264, 396, 0x0a0a14, .92).setStrokeStyle(3, color);
      const img = this.add.image(cx, 370, "portrait-" + c.id);
      img.setDisplaySize(248, 281);
      if (ci === 1) img.setFlipX(true);
      plateText(this, cx, 552, 248, 50, c.name,
        { plate: "menu-plate-small", fontSize: 25 });
    }
    logoOrText(this, W/2, 86, 560);
    const descPlate = plateText(this, W/2, 604, 620, 46, "",
      { font: "Arial, sans-serif", fontSize: 19, color: "#dce8f5" });
    this.descText = descPlate.text;
    this.lockMsg = this.add.text(W/2, 566, "",
      { fontFamily: FONT, fontSize: "19px", color: "#ff5b6a", stroke: "#000", strokeThickness: 4 })
      .setOrigin(.5).setAlpha(0).setDepth(20);
    this.menu = new MenuList(this, TITLE_MODES.map(m => ({
      label: m.label, desc: m.desc, asset: m.asset, locked: !!m.locked,
      action: () => {
        if (m.mode === "options") { this.menu.confirmed = false; this.openOptions(); return; }
        if (m.mode === "exit") { stopVoices(); this.scene.start("Intro"); return; }
        this.registry.set("mode", m.mode);
        this.registry.set("arcade", null);
        if (m.mode === "arcade") voice("arcade");
        this.scene.start("Select", { step: 0 });
      },
    })), W/2, 210, 452, 44, {
      onCursor: it => this.descText.setText(it.desc || ""),
      onDenied: it => {
        this.lockMsg.setText(`🔒 ${it.label}: bloccato, IN ARRIVO più avanti.`);
        this.tweens.killTweensOf(this.lockMsg);
        this.lockMsg.setAlpha(1);
        this.tweens.add({ targets: this.lockMsg, alpha: 0, delay: 1500, duration: 450 });
      },
      onMute: () => this.refreshFooter(),
    });
    this.diffText = this.add.text(W/2, 652, "",
      { fontFamily: "Arial, sans-serif", fontSize: "18px", color: "#ffb020" }).setOrigin(.5)
      .setInteractive({ useHandCursor: true });
    this.diffText.on("pointerdown", () => { // touch: tap = prossima difficoltà
      audioInit(); this.cycleDifficulty(1);
    });
    this.add.text(W/2, 686, "○/Invio conferma  •  ↑↓ scegli  •  ◀▶ difficoltà  •  M audio  •  F schermo intero",
      { fontFamily: "Arial, sans-serif", fontSize: "16px", color: "#9fb0c3" }).setOrigin(.5);
    this.refreshFooter();
    this.buildOptions();
    this.input.on("pointerdown", () => audioInit());
  }
  refreshFooter() {
    const diff = this.registry.get("difficulty");
    this.diffText.setText(
      `Difficoltà: ◀ ${DIFFICULTY[diff].label} ▶   •   M audio ${audioState.muted ? "OFF" : "ON"}   •   F schermo intero`);
  }
  cycleDifficulty(dir) {
    const keys = Object.keys(DIFFICULTY);
    const i = (keys.indexOf(this.registry.get("difficulty")) + dir + keys.length) % keys.length;
    this.registry.set("difficulty", keys[i]); sfx.select(); this.refreshFooter();
  }
  buildOptions() {
    // Pannello OPTIONS: difficoltà / audio / schermo intero / BACK.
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
    const title = menuImage(this, W/2, 206, "menu-btn-options", 320, 46);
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
    pollPads(); // prima di leggere le frecce: il pad non deve perdere l'edge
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
    if (wasPressed("ArrowLeft") || wasPressed("KeyA")) this.cycleDifficulty(-1);
    if (wasPressed("ArrowRight") || wasPressed("KeyD")) this.cycleDifficulty(1);
    if (wasPressed("KeyF")) this.scale.toggleFullscreen();
    if (wasPressed("Escape")) { stopVoices(); sfx.back(); this.scene.start("Intro"); clearPressed(); return; }
    this.menu.update();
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
    this.add.rectangle(cx, 400, 316, 496, 0x0a0a14, .94).setStrokeStyle(3, color);
    const head = this.add.text(cx, 176, "", { fontFamily: FONT, fontSize: "23px",
      fontStyle: "italic", color: "#" + color.toString(16).padStart(6, "0") }).setOrigin(.5);
    const img = this.add.image(cx, 352, "portrait-" + CHARS[0].id);
    img.setDisplaySize(275, 312);
    const question = this.add.text(cx, 352, "?", { fontFamily: FONT, fontSize: "150px",
      color: "#3d465c", stroke: "#000", strokeThickness: 8 }).setOrigin(.5).setVisible(false);
    const badge = menuImage(this, cx, 352, "menu-badge-in-arrivo", 230, 57);
    if (badge) badge.setVisible(false);
    const name = this.add.text(cx, 528, "", { fontFamily: FONT, fontSize: "33px",
      fontStyle: "italic", color: "#ffffff", stroke: "#8f0a18", strokeThickness: 5 }).setOrigin(.5);
    const fills = [], labels = [];
    STATS.forEach(([lab], j) => {
      const y = 560 + j * 23;
      labels.push(this.add.text(cx - 148, y, lab, { fontFamily: "Arial, sans-serif",
        fontSize: "13px", color: "#c9d2e0" }).setOrigin(0, .5));
      this.add.rectangle(cx - 52, y, 184, 13, 0x1e222e, 1)
        .setStrokeStyle(1, 0x78869c).setOrigin(0, .5);
      const fill = this.add.rectangle(cx - 50, y, 180, 9, 0xffbe32, 1).setOrigin(0, .5);
      fills.push(fill);
    });
    return { cx, head, img, question, badge, name, fills, labels };
  }
  setPanel(panel, idx, headLabel, placeholder = "") {
    panel.head.setText(headLabel);
    if (idx === null || idx === undefined) {
      panel.img.setVisible(false); panel.question.setVisible(true);
      if (panel.badge) panel.badge.setVisible(false);
      panel.name.setText("IN ATTESA").setColor("#8a94a6");
      panel.fills.forEach(f => f.setDisplaySize(0, 9));
      panel.labels.forEach((l, j) => l.setText(STATS[j][0]).setColor("#6d7688"));
      return;
    }
    const c = CHARS[idx], locked = !isCharUnlocked(idx);
    panel.question.setVisible(false);
    panel.img.setVisible(true).setTexture("portrait-" + c.id);
    panel.img.setDisplaySize(275, 312);
    panel.img.setFlipX(panel.cx > W/2);
    if (locked) panel.img.setTint(0x55555f).setAlpha(.55);
    else panel.img.clearTint().setAlpha(1);
    if (panel.badge) panel.badge.setVisible(locked);
    panel.name.setText(c.name).setColor(locked ? "#8a94a6" : "#ffffff");
    panel.name.setScale(panel.name.width > 300 ? 300 / panel.name.width : 1);
    STATS.forEach(([lab, frac, val], j) => {
      panel.labels[j].setText(`${lab} ${val(c)}`).setColor(locked ? "#6d7688" : "#c9d2e0");
      panel.fills[j].setDisplaySize(Math.max(0, Math.min(1, frac(c))) * 180, 9)
        .setFillStyle(locked ? 0x5a6274 : 0xffbe32, 1);
    });
  }
  create() {
    hideLoading();
    CHARS.forEach((c, i) => registerPortraitFrames(this, i));
    posterBg(this, this.registry.get("stageIdx"));
    playTrack("assets/musica-selezione.mp3");
    if (this.step === 0) voice("scegli-eroe"); // niente annuncio ripetuto al passo 2
    const mode = this.registry.get("mode");
    const who = mode === "cpucpu" ? (this.step === 0 ? "CPU 1 — Scegli il lottatore" : "CPU 2 — Scegli il lottatore") :
      mode === "arcade" ? "PLAYER 1 — Scegli il tuo lottatore" :
      this.step === 0 ? "PLAYER 1 — Scegli il tuo lottatore" :
      mode === "2p" ? "PLAYER 2 — Scegli il lottatore" : "CPU — Scegli l'avversario";
    const title = menuImage(this, W/2, 62, "menu-title-choose-hero", 660, 115);
    if (!title) this.add.text(W/2, 62, "CHOOSE YOUR HERO", { fontFamily: FONT,
      fontSize: "52px", fontStyle: "italic", color: "#fff",
      stroke: "#8f0a18", strokeThickness: 8 }).setOrigin(.5);
    plateText(this, W/2, 130, 470, 40, who, { fontSize: 19 });
    this.leftPanel = this.sidePanel(182, 0xff3c46);
    this.rightPanel = this.sidePanel(1098, 0x5abeff);
    this.confirmed = false;
    this.cursor = resolveCharIdx(this.registry.get("chosen")[mode === "arcade" ? 0 : this.step]);
    this.cards = [];
    CHARS.forEach((c, i) => {
      const locked = !isCharUnlocked(i);
      const row = i < 3 ? 0 : 1, col = i < 3 ? i : i - 3;
      const x = row === 0 ? 640 + (col - 1) * 178 : 640 + (col - .5) * 178;
      const y = row === 0 ? 262 : 472;
      // Frame thumb 148x132 ritagliato dal ritratto (solo frame texture,
      // asset sprite/atlas intatti): facce piene nella griglia centrale.
      const tex = this.textures.get("portrait-" + c.id);
      if (tex.key !== "__MISSING" && !tex.has("menu-thumb")) {
        const s = tex.getSourceImage(), ratio = 148 / 132;
        const ch = Math.min(s.height, s.width / ratio);
        tex.add("menu-thumb", 0, 0, Math.min(30, s.height - ch), s.width, ch);
      }
      const glow = menuImage(this, x, y, "menu-btn-glow", 196, 224);
      if (glow) glow.setAlpha(.85).setVisible(false);
      const bg = this.add.rectangle(x, y, 164, 196, 0x0d0d18, .94)
        .setStrokeStyle(2, locked ? 0x33333f : 0x5a1a24)
        .setInteractive({ useHandCursor: true });
      const parts = [bg];
      parts.push(this.add.rectangle(x, y - 94, 164, 7, locked ? 0x33333f : c.accent));
      const img = this.add.image(x, y - 22, "portrait-" + c.id, "menu-thumb");
      img.setDisplaySize(148, 132);
      parts.push(img);
      if (locked) {
        img.setTint(0x4a4a58).setAlpha(.5);
        parts.push(this.add.rectangle(x, y - 22, 148, 132, 0x05050c, .42));
        const badge = menuImage(this, x, y - 22, "menu-badge-in-arrivo", 152, 38);
        if (badge) parts.push(badge);
        else parts.push(this.add.text(x, y - 22, "🔒 BLOCCATO • IN ARRIVO",
          { fontFamily: FONT, fontSize: "15px", color: "#ffffff" }).setOrigin(.5));
      }
      const nameT = this.add.text(x, y + 66, c.name,
        { fontFamily: FONT, fontSize: "20px", fontStyle: "italic",
          color: locked ? "#8a94a6" : "#fff" }).setOrigin(.5);
      if (nameT.width > 156) nameT.setScale(156 / nameT.width);
      parts.push(nameT);
      parts.push(this.add.text(x, y + 88, locked ? "BLOCCATO • IN ARRIVO" : c.title,
        { fontFamily: "Arial", fontSize: "13px", color: locked ? "#6d7688" : "#aebdd2" }).setOrigin(.5));
      const tag = this.add.text(x - 64, y - 112, "", { fontFamily: FONT, fontSize: "21px",
        color: "#ff5b6a", stroke: "#000", strokeThickness: 4 }).setOrigin(.5).setVisible(false);
      bg.on("pointerover", () => { if (this.cursor !== i) { this.cursor = i; this.refresh(); } });
      bg.on("pointerdown", () => { audioInit(); this.cursor = i; this.refresh(); this.confirm(); });
      this.cards.push({ bg, glow, tag, parts, locked, shaking: false, x, y });
    });
    const info = plateText(this, W/2, 600, 560, 62, "",
      { font: "Arial, sans-serif", fontSize: 18, color: "#dce8f5" });
    this.infoText = info.text;
    this.lockMsg = this.add.text(W/2, 646, "",
      { fontFamily: FONT, fontSize: "19px", color: "#ff5b6a", stroke: "#000", strokeThickness: 4 })
      .setOrigin(.5).setAlpha(0).setDepth(20);
    smallButton(this, 452, 684, "menu-btn-back", "BACK", () => this.back());
    smallButton(this, 828, 684, "menu-btn-confirm", "CONFIRM", () => this.confirm());
    this.add.text(W/2, 684, "○ conferma • ✕ indietro",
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
      : `🔒 ${c.name}: BLOCCATO • IN ARRIVO\nUn personaggio alla volta: per ora sciascillo, Bass e Zechs.`);
    this.infoText.setScale(1);
    if (this.infoText.width > 500) this.infoText.setScale(500 / this.infoText.width);
  }
  denied() {
    sfx.back();
    const card = this.cards[this.cursor];
    this.lockMsg.setText(`🔒 ${CHARS[this.cursor].name}: bloccato, arriva più avanti. Per ora sciascillo, Bass e Zechs.`);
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
      this.scene.start("StageSelect");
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
    if (wasPressed("ArrowDown") || wasPressed("KeyS")) c = c < 3 ? Math.min(4, c + 3) : c;
    if (wasPressed("ArrowUp") || wasPressed("KeyW")) c = c >= 3 ? c - 3 : c;
    if (c !== this.cursor) { this.cursor = c; sfx.select(); this.refresh(); }
    if (wasPressed("KeyM")) { audioInit(); toggleMute(); }
    if (wasPressed("Enter") || wasPressed("Space")) { audioInit(); this.confirm(); }
    if (wasPressed("Escape")) this.back();
    clearPressed();
  }
}

export class StageSelectScene extends Phaser.Scene {
  constructor() { super("StageSelect"); }
  preload() {
    beginSceneLoad(this, "Caricamento stage…", () => queueStageSelectAssets(this));
  }
  create() {
    hideLoading();
    STAGES.forEach((st, i) => registerStageCard(this, i));
    posterBg(this, this.registry.get("stageIdx"));
    voice("scegli-livello");
    const chosen = this.registry.get("chosen");
    const title = menuImage(this, W/2, 56, "menu-title-choose-stage", 620, 108);
    if (!title) this.add.text(W/2, 56, "CHOOSE YOUR STAGE", { fontFamily: FONT,
      fontSize: "48px", fontStyle: "italic", color: "#fff",
      stroke: "#8f0a18", strokeThickness: 8 }).setOrigin(.5);
    plateText(this, W/2, 124, 520, 40,
      `${CHARS[chosen[0]].name} VS ${CHARS[chosen[1]].name}`,
      { fontSize: 20, color: "#ffb020" });
    this.confirmed = false;
    this.cursor = resolveStageIdx(this.registry.get("stageIdx")); this.cards = [];
    STAGES.forEach((st, i) => {
      const locked = !isStageUnlocked(i);
      const col = i % 4, row = Math.floor(i / 4);
      const x = row === 0 ? 175 + col * 310 : 330 + col * 310;
      const y = 258 + row * 216;
      const glow = menuImage(this, x, y, "menu-btn-glow", 330, 220);
      if (glow) glow.setAlpha(.85).setVisible(false);
      const bg = this.add.rectangle(x, y, 292, 196, 0x0d0d18, .94)
        .setStrokeStyle(2, locked ? 0x33333f : 0x5a1a24)
        .setInteractive({ useHandCursor: true });
      // Frame "card" ritagliato in BootScene: niente maschere geometriche
      // (fragili e causa di blocco scena), immagine già in proporzione card.
      const img = this.add.image(x, y - 34, "stage-" + st.id, "card");
      img.setDisplaySize(268, 136);
      const parts = [bg, img];
      if (locked) {
        // Livello in arrivo: card scura, lucchetto ed etichetta, non confermabile.
        img.setTint(0x4a4a58).setAlpha(.5);
        parts.push(this.add.rectangle(x, y - 34, 268, 136, 0x05050c, .45));
        const badge = menuImage(this, x, y - 34, "menu-badge-in-arrivo", 190, 47);
        if (badge) parts.push(badge);
        else parts.push(this.add.text(x, y - 34, "🔒 BLOCCATO • IN ARRIVO",
          { fontFamily: FONT, fontSize: "16px", color: "#ffffff" }).setOrigin(.5));
      }
      const namePlate = plateText(this, x, y + 52, 252, 38, st.name,
        { plate: "menu-plate-small", fontSize: 20,
          color: locked ? "#8a94a6" : "#ffffff" });
      parts.push(...namePlate.parts);
      parts.push(this.add.text(x, y + 84, locked ? "BLOCCATO • IN ARRIVO" : st.sub,
        { fontFamily: "Arial", fontSize: "14px", color: locked ? "#6d7688" : "#aebdd2" }).setOrigin(.5));
      bg.on("pointerover", () => { if (this.cursor !== i) { this.cursor = i; this.refresh(); } });
      bg.on("pointerdown", () => { audioInit(); this.cursor = i; this.refresh(); this.confirm(); });
      this.cards.push({ bg, glow, parts, locked, shaking: false });
    });
    this.lockMsg = this.add.text(W/2, 606, "",
      { fontFamily: FONT, fontSize: "19px", color: "#ff5b6a", stroke: "#000", strokeThickness: 4 })
      .setOrigin(.5).setAlpha(0).setDepth(20);
    smallButton(this, 452, 676, "menu-btn-back", "BACK", () => this.back());
    smallButton(this, 828, 676, "menu-btn-confirm", "CONFIRM", () => this.confirm());
    this.add.text(W/2, 676, "Solo Akihabara per ora • ○ conferma • ✕ indietro",
      { fontFamily: "Arial, sans-serif", fontSize: "15px", color: "#9fb0c3" }).setOrigin(.5);
    this.refresh();
  }
  refresh() {
    this.cards.forEach((card, i) => {
      const on = i === this.cursor;
      card.bg.setStrokeStyle(on ? 5 : 2,
        on ? (card.locked ? 0xff5b6a : 0xffd21f) : (card.locked ? 0x33333f : 0x5a1a24));
      if (card.glow) card.glow.setVisible(on);
    });
  }
  denied() {
    // Feedback chiaro sul livello bloccato: suono, messaggio e card che trema.
    sfx.back();
    const card = this.cards[this.cursor];
    this.lockMsg.setText(`🔒 ${STAGES[this.cursor].name}: bloccato, arriva più avanti. Per ora Akihabara.`);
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
    pollPads();
    let c = this.cursor;
    if (wasPressed("ArrowLeft") || wasPressed("KeyA")) c = (c + STAGES.length - 1) % STAGES.length;
    if (wasPressed("ArrowRight") || wasPressed("KeyD")) c = (c + 1) % STAGES.length;
    if (wasPressed("ArrowUp") || wasPressed("KeyW")) c = c >= 4 ? c - 4 : c;
    if (wasPressed("ArrowDown") || wasPressed("KeyS")) c = c + 4 < STAGES.length ? c + 4 : c;
    if (c !== this.cursor) { this.cursor = c; sfx.select(); this.refresh(); }
    if (wasPressed("KeyM")) { audioInit(); toggleMute(); }
    if (wasPressed("Enter") || wasPressed("Space")) { audioInit(); this.confirm(); }
    if (wasPressed("Escape")) this.back();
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
      console.info("[ABA] Versus -> Fight");
      this.scene.start("Fight");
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
    const stageIdx = resolveStageIdx(this.registry.get("stageIdx"));
    this.registry.set("stageIdx", stageIdx);
    const st = STAGES[stageIdx];
    posterBg(this);
    voice("versus");
    const themeChar = chosen[Math.random() < .5 ? 0 : 1];
    playTrack(CHARS[themeChar].theme);
    plateText(this, W/2, 58, 620, 52, `${st.name}  ${st.sub}`, { fontSize: 28 });
    chosen.forEach((ci, side) => {
      const c = CHARS[ci], x = side === 0 ? 330 : 950;
      this.add.rectangle(x, 368, 400, 500, 0x0d0d18, .94).setStrokeStyle(3, c.accent);
      const img = this.add.image(x, 322, "portrait-" + c.id);
      img.setScale(Math.min(360 / img.width, 400 / img.height));
      if (side === 1) img.setFlipX(true); // P2 guarda verso il centro
      plateText(this, x, 552, 360, 50, c.name,
        { plate: "menu-plate-main", fontSize: 30 });
      this.add.text(x, 600, `“${c.quote}”`, { fontFamily: "Arial", fontSize: "17px", color: "#c9d2e0",
        wordWrap: { width: 370 }, align: "center" }).setOrigin(.5);
    });
    const vs = this.add.image(W/2, 368, "ann-vs");
    vs.setScale(Math.min(420 / vs.width, 300 / vs.height));
    this.tweens.add({ targets: vs, scale: vs.scale * 1.12, duration: 220, yoyo: true, repeat: 3 });
    const start = menuImage(this, W/2, 672, "menu-btn-start", 210, 50);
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
    posterBg(this);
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
      ? "hud-player" + (winnerSide + 1)
      : winnerSide === 0 ? "hud-you-win" : "hud-you-lose";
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
        this.registry.set("stageIdx", randomUnlockedStageIdx()); // Arcade: niente stage bloccati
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
