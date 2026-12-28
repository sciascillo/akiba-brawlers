// Scene menu stile console: Intro, Title, Select, StageSelect, Versus, MatchEnd.
import { W, H, CHARS, STAGES, DIFFICULTY, isStageUnlocked, resolveStageIdx, randomUnlockedStageIdx,
  isCharUnlocked, resolveCharIdx, arcadeOrderFor } from "../data.js?v=1.0.17";
import { wasPressed, pollPads, clearPressed } from "../input.js?v=1.0.17";
import { audioInit, playTrack, voice, stopVoices, sfx, toggleMute, audioState } from "../audio.js?v=1.0.17";

const FONT = "Arial Black, Arial, sans-serif";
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
  const t = scene.add.text(x, y, "AKIBA BRAWLERS\nALPHA", {
    fontFamily: FONT, fontSize: "64px", fontStyle: "italic", align: "center",
    color: "#ffffff", stroke: "#8f0a18", strokeThickness: 10 }).setOrigin(.5);
  scene.add.text(x, y + 92, "v1.0.17 — PHASER", { fontFamily: FONT, fontSize: "22px", color: "#ffb020" }).setOrigin(.5);
  return t;
}

/** Lista menu navigabile tastiera/gamepad/mouse/touch. */
export class MenuList {
  constructor(scene, items, x, y, w = 760, rowH = 76) {
    this.scene = scene; this.items = items; this.cursor = 0; this.rows = [];
    items.forEach((it, i) => {
      const cy = y + i * rowH;
      const bg = scene.add.rectangle(x, cy, w, rowH - 6, 0x14141c, .88)
        .setStrokeStyle(2, 0x5a1a24).setInteractive({ useHandCursor: true });
      const label = scene.add.text(x, cy - (it.desc ? 17 : 0), it.label, {
        fontFamily: FONT, fontSize: "26px", color: "#f2f4f8" }).setOrigin(.5);
      const desc = it.desc ? scene.add.text(x, cy + 18, it.desc, {
        fontFamily: "Arial, sans-serif", fontSize: "15px", color: "#9fb0c3" }).setOrigin(.5) : null;
      bg.on("pointerover", () => { this.cursor = i; this.refresh(); });
      bg.on("pointerdown", () => { audioInit(); this.cursor = i; this.confirm(); });
      this.rows.push({ bg, label, desc });
    });
    this.refresh();
  }
  refresh() {
    this.rows.forEach((r, i) => {
      const on = i === this.cursor;
      r.bg.setFillStyle(on ? 0x3a0d16 : 0x14141c, .92).setStrokeStyle(on ? 3 : 2, on ? 0xff2233 : 0x5a1a24);
      r.label.setColor(on ? "#ffffff" : "#c9d2e0");
      // Cursore pulsante fluido sulla riga attiva.
      this.scene.tweens.killTweensOf(r.label);
      r.label.setScale(1);
      if (on) this.scene.tweens.add({ targets: r.label, scale: 1.06, duration: 620,
        ease: "Sine.easeInOut", yoyo: true, repeat: -1 });
    });
  }
  confirm() { if (this.confirmed) return; this.confirmed = true; stopVoices(); sfx.confirm(); this.items[this.cursor].action(); }
  update() {
    pollPads();
    const up = wasPressed("ArrowUp") || wasPressed("KeyW");
    const down = wasPressed("ArrowDown") || wasPressed("KeyS");
    if (up || down) {
      this.cursor = (this.cursor + (down ? 1 : -1) + this.items.length) % this.items.length;
      sfx.select(); this.refresh();
    }
    if (wasPressed("KeyM")) { audioInit(); toggleMute(); }
    if (wasPressed("Enter") || wasPressed("Space")) { audioInit(); this.confirm(); }
    clearPressed();
  }
}

export class IntroScene extends Phaser.Scene {
  constructor() { super("Intro"); }
  create() {
    this.leaving = false; // scene Phaser riusate: reset a ogni ingresso
    this.cameras.main.setBackgroundColor(0x0d0630);
    const img = this.add.image(W/2, H/2, "intro");
    img.setScale(Math.min(W / img.width, H / img.height));
    img.setAlpha(0);
    const go = () => { if (this.leaving) return; this.leaving = true; this.scene.start("Title"); };
    this.goTitle = go;
    this.tweens.add({ targets: img, alpha: 1, duration: 650, ease: "Sine.easeInOut", yoyo: true, hold: 2200, onComplete: go });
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

const MODES = [
  { mode:"arcade", label:"ARCADE", desc:"Scala 5 avversari, finale mirror" },
  { mode:"cpu", label:"VS CPU", desc:"Una sfida singola contro il computer" },
  { mode:"2p", label:"2 GIOCATORI", desc:"Due lottatori sulla stessa tastiera" },
  { mode:"training", label:"ALLENAMENTO", desc:"Vita ed energia infinite, hitbox e frame data" },
  { mode:"cpucpu", label:"CPU VS CPU", desc:"Guarda le CPU picchiarsi da sole" },
];

export class TitleScene extends Phaser.Scene {
  constructor() { super("Title"); }
  create() {
    stageBg(this, randomUnlockedStageIdx()); // sfondo menu: solo stage sbloccati
    playTrack("assets/musica.mp3");
    logoOrText(this, W/2, 118, 560);
    this.menu = new MenuList(this, MODES.map(m => ({
      label: m.label, desc: m.desc,
      action: () => {
        this.registry.set("mode", m.mode);
        this.registry.set("arcade", null);
        if (m.mode === "arcade") voice("arcade");
        this.scene.start("Select", { step: 0 });
      },
    })), W/2, 292, 720, 76);
    const diff = this.registry.get("difficulty");
    this.diffText = this.add.text(W/2, 668,
      `Difficoltà: ◀ ${DIFFICULTY[diff].label} ▶   •   M audio ${audioState.muted ? "OFF" : "ON"}   •   F schermo intero`,
      { fontFamily: "Arial, sans-serif", fontSize: "19px", color: "#ffb020" }).setOrigin(.5)
      .setInteractive({ useHandCursor: true });
    this.diffText.on("pointerdown", () => { // touch: tap = prossima difficoltà
      const keys = Object.keys(DIFFICULTY);
      const i = (keys.indexOf(this.registry.get("difficulty")) + 1) % keys.length;
      this.registry.set("difficulty", keys[i]); sfx.select();
      this.diffText.setText(`Difficoltà: ◀ ${DIFFICULTY[keys[i]].label} ▶   •   M audio ${audioState.muted ? "OFF" : "ON"}   •   F schermo intero`);
    });
    this.input.on("pointerdown", () => audioInit());
  }
  update() {
    pollPads(); // prima di leggere le frecce: il pad non deve perdere l'edge
    const keys = Object.keys(DIFFICULTY);
    let i = keys.indexOf(this.registry.get("difficulty"));
    if (wasPressed("ArrowLeft") || wasPressed("KeyA")) i = (i + keys.length - 1) % keys.length;
    if (wasPressed("ArrowRight") || wasPressed("KeyD")) i = (i + 1) % keys.length;
    if (keys[i] !== this.registry.get("difficulty")) {
      this.registry.set("difficulty", keys[i]); sfx.select();
      this.diffText.setText(`Difficoltà: ◀ ${DIFFICULTY[keys[i]].label} ▶   •   M audio ${audioState.muted ? "OFF" : "ON"}   •   F schermo intero`);
    }
    if (wasPressed("KeyM")) { audioInit(); toggleMute();
      this.diffText.setText(`Difficoltà: ◀ ${DIFFICULTY[this.registry.get("difficulty")].label} ▶   •   M audio ${audioState.muted ? "OFF" : "ON"}   •   F schermo intero`); }
    if (wasPressed("KeyF")) this.scale.toggleFullscreen();
    this.menu.update();
  }
}

export class SelectScene extends Phaser.Scene {
  constructor() { super("Select"); }
  init(data) { this.step = data.step || 0; }
  create() {
    stageBg(this, this.registry.get("stageIdx"));
    playTrack("assets/musica-selezione.mp3");
    if (this.step === 0) voice("scegli-eroe"); // niente annuncio ripetuto al passo 2
    const mode = this.registry.get("mode");
    const who = mode === "cpucpu" ? (this.step === 0 ? "Scegli la CPU 1" : "Scegli la CPU 2") :
      mode === "arcade" || this.step === 0 ? "Scegli il tuo lottatore" :
      mode === "2p" ? "Giocatore 2: scegli il lottatore" : "Scegli l'avversario";
    this.add.text(W/2, 56, who, { fontFamily: FONT, fontSize: "38px", color: "#fff",
      stroke: "#8f0a18", strokeThickness: 6 }).setOrigin(.5);
    this.confirmed = false; this.cursor = resolveCharIdx(this.registry.get("chosen")[mode === "arcade" ? 0 : this.step]); this.cards = [];
    CHARS.forEach((c, i) => {
      const locked = !isCharUnlocked(i);
      const x = 150 + i * 245, y = 360;
      const bg = this.add.rectangle(x, y, 228, 470, 0x10101c, .9)
        .setStrokeStyle(2, 0x5a1a24).setInteractive({ useHandCursor: !locked });
      const parts = [bg];
      parts.push(this.add.rectangle(x, y - 232, 228, 8, locked ? 0x33333f : c.accent));
      const img = this.add.image(x, y - 60, "portrait-" + c.id, "card");
      img.setDisplaySize(210, 300); // frame cover: card piene, niente bande vuote
      parts.push(img);
      if (locked) {
        // Personaggio in arrivo: card scura, lucchetto ed etichetta.
        img.setTint(0x4a4a58).setAlpha(.5);
        parts.push(this.add.rectangle(x, y - 60, 210, 300, 0x05050c, .45));
        parts.push(this.add.text(x, y - 96, "🔒", { fontSize: "52px" }).setOrigin(.5));
        parts.push(this.add.rectangle(x, y - 28, 196, 36, 0x8f0a18, .95).setStrokeStyle(2, 0xffd21f));
        parts.push(this.add.text(x, y - 28, "BLOCCATO • IN ARRIVO",
          { fontFamily: FONT, fontSize: "16px", color: "#ffffff" }).setOrigin(.5));
      }
      const nameT = this.add.text(x, y + 118, c.name,
        { fontFamily: FONT, fontSize: "24px", color: locked ? "#8a94a6" : "#fff" }).setOrigin(.5);
      if (nameT.width > 208) nameT.setScale(208 / nameT.width);
      parts.push(nameT);
      if (this.step === 1 && this.registry.get("chosen")[0] === i)
        parts.push(this.add.text(x - 92, y - 208, mode === "cpucpu" ? "CPU1" : "P1",
          { fontFamily: FONT, fontSize: "18px", color: "#ff5b6a", stroke: "#000", strokeThickness: 4 }).setOrigin(.5));
      parts.push(this.add.text(x, y + 150, locked ? "Un personaggio alla volta" : c.title,
        { fontFamily: "Arial", fontSize: "16px", color: locked ? "#6d7688" : "#aebdd2" }).setOrigin(.5));
      const specT = this.add.text(x, y + 186, `Speciale: ${c.special}\nSuper: ${c.super}`,
        { fontFamily: "Arial", fontSize: "15px", color: locked ? "#6d7688" : "#c9d2e0", align: "center" }).setOrigin(.5);
      if (specT.width > 208) specT.setScale(208 / specT.width);
      parts.push(specT);
      parts.push(this.add.text(x, y + 222, `VITA ${c.maxHp} • POT ${Math.round(c.power*100)} • VEL ${Math.round(c.speed*100)}`,
        { fontFamily: "Arial", fontSize: "14px", color: locked ? "#6d7688" : "#ffd21f" }).setOrigin(.5));
      bg.on("pointerover", () => { this.cursor = i; this.refresh(); });
      bg.on("pointerdown", () => { audioInit(); this.cursor = i; this.refresh(); this.confirm(); });
      this.cards.push({ bg, parts, locked, shaking: false });
    });
    this.lockMsg = this.add.text(W/2, 632, "",
      { fontFamily: FONT, fontSize: "20px", color: "#ff5b6a", stroke: "#000", strokeThickness: 4 })
      .setOrigin(.5).setAlpha(0);
    this.add.text(W/2, 676, "Per ora sciascillo, Bass e Zechs • gli altri arrivano uno alla volta • ✕/Esc indietro",
      { fontFamily: "Arial", fontSize: "18px", color: "#9fb0c3" }).setOrigin(.5);
    this.refresh();
  }
  refresh() {
    this.cards.forEach((card, i) => {
      const on = i === this.cursor;
      card.bg.setStrokeStyle(on ? 4 : 2,
        on ? (card.locked ? 0xff5b6a : 0xffd21f) : (card.locked ? 0x33333f : 0x5a1a24));
    });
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
  update() {
    pollPads();
    if (wasPressed("ArrowLeft") || wasPressed("KeyA")) { this.cursor = (this.cursor + CHARS.length - 1) % CHARS.length; sfx.select(); this.refresh(); }
    if (wasPressed("ArrowRight") || wasPressed("KeyD")) { this.cursor = (this.cursor + 1) % CHARS.length; sfx.select(); this.refresh(); }
    if (wasPressed("KeyM")) { audioInit(); toggleMute(); }
    if (wasPressed("Enter") || wasPressed("Space")) { audioInit(); this.confirm(); }
    if (wasPressed("Escape")) { stopVoices(); sfx.back(); this.scene.start(this.step === 1 ? "Select" : "Title", { step: 0 }); }
    clearPressed();
  }
}

export class StageSelectScene extends Phaser.Scene {
  constructor() { super("StageSelect"); }
  create() {
    stageBg(this, this.registry.get("stageIdx"));
    voice("scegli-livello");
    const chosen = this.registry.get("chosen");
    this.add.text(W/2, 52, "Scegli lo stage", { fontFamily: FONT, fontSize: "38px", color: "#fff",
      stroke: "#8f0a18", strokeThickness: 6 }).setOrigin(.5);
    this.add.text(W/2, 98, `${CHARS[chosen[0]].name} VS ${CHARS[chosen[1]].name}`,
      { fontFamily: "Arial", fontSize: "20px", color: "#ffb020" }).setOrigin(.5);
    this.confirmed = false;
    this.cursor = resolveStageIdx(this.registry.get("stageIdx")); this.cards = [];
    STAGES.forEach((st, i) => {
      const locked = !isStageUnlocked(i);
      const col = i % 4, row = Math.floor(i / 4);
      const x = 175 + col * 310 + (row === 1 ? 155 : 0), y = 270 + row * 250; // seconda riga centrata
      const bg = this.add.rectangle(x, y, 292, 228, 0x10101c, .9)
        .setStrokeStyle(2, 0x5a1a24).setInteractive({ useHandCursor: !locked });
      // Frame "card" ritagliato in BootScene: niente maschere geometriche
      // (fragili e causa di blocco scena), immagine già in proporzione card.
      const img = this.add.image(x, y - 28, "stage-" + st.id, "card");
      img.setDisplaySize(276, 140);
      const parts = [bg, img];
      if (locked) {
        // Livello in arrivo: card scura, lucchetto ed etichetta, non confermabile.
        img.setTint(0x4a4a58).setAlpha(.5);
        parts.push(this.add.rectangle(x, y - 28, 276, 140, 0x05050c, .45));
        parts.push(this.add.text(x, y - 52, "🔒", { fontSize: "44px" }).setOrigin(.5));
        parts.push(this.add.rectangle(x, y - 2, 196, 34, 0x8f0a18, .95).setStrokeStyle(2, 0xffd21f));
        parts.push(this.add.text(x, y - 2, "BLOCCATO • IN ARRIVO",
          { fontFamily: FONT, fontSize: "16px", color: "#ffffff" }).setOrigin(.5));
      }
      const nameT = this.add.text(x, y + 62, st.name,
        { fontFamily: FONT, fontSize: "21px", color: locked ? "#8a94a6" : "#fff" }).setOrigin(.5);
      const subT = this.add.text(x, y + 92, locked ? "Un livello alla volta" : st.sub,
        { fontFamily: "Arial", fontSize: "15px", color: locked ? "#6d7688" : "#aebdd2" }).setOrigin(.5);
      parts.push(nameT, subT);
      bg.on("pointerover", () => { this.cursor = i; this.refresh(); });
      bg.on("pointerdown", () => { audioInit(); this.cursor = i; this.refresh(); this.confirm(); });
      this.cards.push({ bg, parts, locked, shaking: false });
    });
    this.lockMsg = this.add.text(W/2, 648, "",
      { fontFamily: FONT, fontSize: "20px", color: "#ff5b6a", stroke: "#000", strokeThickness: 4 })
      .setOrigin(.5).setAlpha(0);
    this.add.text(W/2, 684, "Per ora solo Akihabara • gli altri livelli arrivano uno alla volta • ✕/Esc indietro",
      { fontFamily: "Arial", fontSize: "18px", color: "#9fb0c3" }).setOrigin(.5);
    this.refresh();
  }
  refresh() {
    this.cards.forEach((card, i) => {
      const on = i === this.cursor;
      card.bg.setStrokeStyle(on ? 4 : 2,
        on ? (card.locked ? 0xff5b6a : 0xffd21f) : (card.locked ? 0x33333f : 0x5a1a24));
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
    if (wasPressed("Escape")) { stopVoices(); sfx.back(); this.scene.start("Select", { step: 0 }); }
    clearPressed();
  }
}

export class VersusScene extends Phaser.Scene {
  constructor() { super("Versus"); }
  create() {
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
    stageBg(this);
    voice("versus");
    const themeChar = chosen[Math.random() < .5 ? 0 : 1];
    playTrack(CHARS[themeChar].theme);
    this.add.text(W/2, 64, `${st.name}  ${st.sub}`, { fontFamily: FONT, fontSize: "34px", color: "#fff",
      stroke: "#8f0a18", strokeThickness: 6 }).setOrigin(.5);
    chosen.forEach((ci, side) => {
      const c = CHARS[ci], x = side === 0 ? 330 : 950;
      this.add.rectangle(x, 370, 400, 500, 0x10101c, .92).setStrokeStyle(3, c.accent);
      const img = this.add.image(x, 330, "portrait-" + c.id);
      img.setScale(Math.min(360 / img.width, 400 / img.height));
      if (side === 1) img.setFlipX(true); // P2 guarda verso il centro
      this.add.text(x, 560, c.name, { fontFamily: FONT, fontSize: "34px", color: "#fff" }).setOrigin(.5);
      this.add.text(x, 600, `“${c.quote}”`, { fontFamily: "Arial", fontSize: "17px", color: "#c9d2e0",
        wordWrap: { width: 370 }, align: "center" }).setOrigin(.5);
    });
    const vs = this.add.image(W/2, 370, "ann-vs");
    vs.setScale(Math.min(420 / vs.width, 300 / vs.height));
    this.tweens.add({ targets: vs, scale: vs.scale * 1.12, duration: 220, yoyo: true, repeat: 3 });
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
  create() {
    stageBg(this);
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
