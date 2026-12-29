// Scene menu rebuild stile Marvel vs Capcom 3 reinterpretato (nessun
// asset Marvel/Capcom): title drammatico comic su città notturna neon,
// selezione modalità con banda rossa e voci italic condensato a sinistra
// su artwork dei personaggi, Hero Select con copertina comic a sinistra,
// griglia ritratti al centro su globo/griglia ciano e pannello modalità
// a destra. Grafica generata a codice (Phaser Graphics), hero/ritratti
// esistenti come placeholder in attesa delle nuove skin.
// Personaggi: roster completo sbloccato (tutti e 5, mirror inclusi);
// Akihabara Old nascosta/irraggiungibile, nuova Akihabara attiva.
import { W, H, CHARS, STAGES, DIFFICULTY, isStageUnlocked, resolveStageIdx, randomUnlockedStageIdx,
  visibleStageIndexes, hasPlayableStage, stageIdxForMode,
  isCharUnlocked, resolveCharIdx, arcadeOrderFor } from "../data.js?v=1.3.0-alpha";
import { wasPressed, pollPads, clearPressed } from "../input.js?v=1.3.0-alpha";
import { audioInit, playTrack, voice, stopVoices, sfx, toggleMute, audioState } from "../audio.js?v=1.3.0-alpha";
import { beginSceneLoad, queueSelectAssets, queueStageSelectAssets,
  queueVersusAssets, queueMatchEndAssets, registerStageCard,
  registerPortraitFrames, registerEyesFrame, hideLoading } from "../loader.js?v=1.3.0-alpha";

const FONT = "Arial Black, Arial, sans-serif";
// Lettering condensato italic stile MvC3 (font di sistema, nessun asset).
const FONT_COND = "'Arial Narrow', Impact, 'Arial Black', Arial, sans-serif";
const RED = 0xd90429, CYAN = 0x19d3ff;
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

/** Graphics decorativa isolata: se manca/esplode, la scena resta usabile. */
function gfx(scene, label, fn) {
  return safe(label, () => {
    if (!scene.add.graphics) return null;
    const g = scene.add.graphics();
    fn(g);
    return g;
  });
}

/** Sfondo comic: città notturna viola/ciano, skyline, mezzitoni, speed line. */
export function comicCityBg(scene, opts = {}) {
  safe("bg comic base", () => {
    scene.cameras.main.setBackgroundColor(0x070418);
    scene.add.rectangle(W/2, H/2, W, H, 0x0b0626, 1);
    scene.add.rectangle(W/4, H/2, W/2, H, 0x2a0a3a, .55);
    scene.add.rectangle(3 * W/4, H/2, W/2, H, 0x04263d, .55);
  });
  gfx(scene, "bg comic dettagli", g => {
    // Alone neon centrale dietro i personaggi.
    g.fillStyle(0x3b0f63, .5); g.fillCircle(W/2, 330, 330);
    g.fillStyle(0x0a4d6e, .35); g.fillCircle(W/2, 330, 240);
    // Speed line diagonali.
    g.lineStyle(3, 0x19d3ff, .16);
    for (let i = 0; i < 14; i++) {
      const y = 40 + i * 48, x = (i * 173) % W;
      g.lineBetween(x, y, x + 190, y - 52);
    }
    g.lineStyle(2, 0xff2a4d, .14);
    for (let i = 0; i < 9; i++) {
      const y = 90 + i * 68, x = (i * 271) % W;
      g.lineBetween(x, y, x + 150, y - 40);
    }
    // Mezzitoni (halftone) negli angoli alti.
    g.fillStyle(0xffffff, .13);
    for (let r = 0; r < 6; r++) for (let c = 0; c < 12; c++) {
      g.fillCircle(26 + c * 26 + (r % 2) * 13, 24 + r * 22, 3.2 - r * .35);
      g.fillCircle(W - 26 - c * 26 - (r % 2) * 13, 24 + r * 22, 3.2 - r * .35);
    }
    // Skyline Akihabara stilizzata con finestre neon.
    let x = -10;
    for (let i = 0; x < W + 20; i++) {
      const bw = 54 + ((i * 67) % 70), bh = 120 + ((i * 113) % 190);
      g.fillStyle(0x05030f, .92); g.fillRect(x, H - bh, bw, bh);
      g.fillStyle(i % 2 ? 0x19d3ff : 0xff2a4d, .75);
      for (let wy = H - bh + 16; wy < H - 26; wy += 26)
        for (let wx = x + 9; wx < x + bw - 12; wx += 19)
          if (((wx * 7 + wy * 13) % 5) < 2) g.fillRect(wx, wy, 7, 10);
      x += bw + 6;
    }
    g.fillStyle(0x05030f, .55); g.fillRect(0, H - 64, W, 64);
  });
  if (opts.shade) safe("bg comic shade", () =>
    scene.add.rectangle(W/2, H/2, W, H, 0x05050c, opts.shade));
}

/** Banda rossa superiore stile MvC3 con titolo modalità a sinistra. */
export function redModeBand(scene, title, sub = "") {
  gfx(scene, "banda rossa", g => {
    g.fillStyle(RED, 1);
    g.beginPath(); g.moveTo(0, 0); g.lineTo(W, 0); g.lineTo(W, 58);
    g.lineTo(430, 84); g.lineTo(0, 84); g.closePath(); g.fillPath();
    g.fillStyle(0xffffff, .9); g.fillRect(0, 84, 430, 4);
    g.fillStyle(0x000000, .28); g.fillRect(0, 88, W, 10);
  });
  safe("testo banda rossa", () => {
    scene.add.text(44, 42, title, { fontFamily: FONT_COND, fontSize: "52px",
      fontStyle: "italic bold", color: "#ffffff", stroke: "#5c0010",
      strokeThickness: 5 }).setOrigin(0, .5);
    if (sub) scene.add.text(W - 40, 34, sub, { fontFamily: FONT_COND,
      fontSize: "26px", fontStyle: "italic bold", color: "#ffd7de",
      stroke: "#5c0010", strokeThickness: 4 }).setOrigin(1, .5);
  });
}

/** Barra nera inferiore con descrizione + Confirm/Back (stile MvC3). */
export function bottomInfoBar(scene, y = H - 40, h = 80) {
  gfx(scene, "barra inferiore", g => {
    g.fillStyle(0x000000, .92); g.fillRect(0, y - h/2, W, h);
    g.fillStyle(RED, 1); g.fillRect(0, y - h/2, W, 4);
  });
}

/** Sfondo Hero Select: globo/griglia ciano su spazio scuro. */
export function globeGridBg(scene) {
  safe("bg globo base", () => {
    scene.cameras.main.setBackgroundColor(0x02061a);
    scene.add.rectangle(W/2, H/2, W, H, 0x030a24, 1);
  });
  gfx(scene, "bg globo dettagli", g => {
    const cx = 672, cy = 330, R = 330;
    g.fillStyle(0x062a4d, .55); g.fillCircle(cx, cy, R);
    g.lineStyle(2, CYAN, .5); g.strokeCircle(cx, cy, R);
    // Meridiani/paralleli del globo.
    for (const k of [.25, .5, .75, .92]) {
      g.lineStyle(1.5, CYAN, .34);
      g.strokeEllipse(cx, cy, R * 2 * k, R * 2);
      g.strokeEllipse(cx, cy, R * 2, R * 2 * k);
    }
    g.lineBetween(cx - R, cy, cx + R, cy);
    g.lineBetween(cx, cy - R, cx, cy + R);
    // Griglia prospettica in basso.
    g.lineStyle(1.5, CYAN, .3);
    for (let i = 0; i <= 10; i++) {
      const y = 588 + i * i * 1.35;
      g.lineBetween(0, y, W, y);
    }
    for (let i = -8; i <= 8; i++)
      g.lineBetween(cx + i * 46, 588, cx + i * 150, H);
    // Stelle/puntini.
    g.fillStyle(0xffffff, .5);
    for (let i = 0; i < 70; i++)
      g.fillCircle((i * 197) % W, (i * 89) % 560, i % 5 === 0 ? 2 : 1.1);
  });
}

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
  if (hasTex(scene, "logo-alpha")) {
    const img = scene.add.image(x, y, "logo-alpha");
    const base = Math.min(width / img.width, 196 / img.height); // mai sopra il menu
    img.setScale(base);
    // Logo che respira: scala/bob sottili e continui.
    scene.tweens.add({ targets: img, scale: base * 1.018, y: y - 4,
      duration: 2100, ease: "Sine.easeInOut", yoyo: true, repeat: -1 });
    return img;
  }
  // Logo testuale comic: lettering condensato italic, ombra rossa offset,
  // contorno nero spesso (stile MvC3 reinterpretato, nessun asset esterno).
  const k = Math.max(.6, Math.min(1.6, width / 560));
  const lines = [["AKIBA", -86, "#ffffff", 104], ["BRAWLERS", 6, "#ffd21f", 96],
    ["ALPHA", 88, "#19d3ff", 76]];
  let first = null;
  for (const [txt, dy, color, size] of lines) {
    const shadow = scene.add.text(x + 7 * k, y + dy * k + 7 * k, txt, {
      fontFamily: FONT_COND, fontSize: size * k + "px", fontStyle: "italic bold",
      align: "center", color: "#d90429" }).setOrigin(.5).setAlpha(.9);
    const t = scene.add.text(x, y + dy * k, txt, {
      fontFamily: FONT_COND, fontSize: size * k + "px", fontStyle: "italic bold",
      align: "center", color, stroke: "#0a0218", strokeThickness: 12 * k }).setOrigin(.5);
    if (t.width > width) { const s = width / t.width; t.setScale(s); shadow.setScale(s); }
    if (!first) first = t;
    scene.tweens.add({ targets: [t, shadow], y: "-=" + 4 * k, duration: 2100,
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
      if (opts.variant === "mvc") {
        // Voce testuale MvC3: bianco italic condensato, barra rossa e
        // slash sulla voce attiva, area cliccabile invisibile a tutta riga.
        const hit = scene.add.rectangle(cx, cy, w, rowH, 0x000000, .01)
          .setInteractive({ useHandCursor: true });
        const bar = scene.add.rectangle(cx - w/2 + 6, cy, w - 40, rowH - 8, RED, .92)
          .setOrigin(0, .5).setVisible(false);
        const slash = scene.add.text(cx - w/2 + 16, cy, "▶", {
          fontFamily: FONT_COND, fontSize: "26px", fontStyle: "italic bold",
          color: "#ffffff", stroke: "#000", strokeThickness: 3 })
          .setOrigin(.5).setVisible(false);
        const label = scene.add.text(cx - w/2 + 46, cy, it.label, {
          fontFamily: FONT_COND, fontSize: Math.min(38, rowH * .86) + "px",
          fontStyle: "italic bold", color: it.locked ? "#7d8798" : "#ffffff",
          stroke: "#000000", strokeThickness: 5 }).setOrigin(0, .5);
        if (label.width > w - 150) label.setScale((w - 150) / label.width);
        const badge = it.locked ? scene.add.text(cx + w/2 - 14, cy, "🔒 IN ARRIVO", {
          fontFamily: FONT_COND, fontSize: "17px", fontStyle: "italic bold",
          color: "#ffd21f", stroke: "#000", strokeThickness: 3 }).setOrigin(1, .5) : null;
        const parts = [hit, bar, slash, label, badge].filter(Boolean);
        parts.forEach(p => { p.baseScaleX = p.scaleX; p.baseScaleY = p.scaleY; });
        hit.on("pointerover", () => this.setCursor(i));
        hit.on("pointerdown", () => { audioInit(); this.setCursor(i); this.confirm(); });
        this.rows.push({ bg: hit, plate: hit, label, desc: null, glow: null,
          badge, arrowL: null, arrowR: null, bar, slash, parts,
          shaking: false, cy });
        return;
      }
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
      if (r.bar) r.bar.setVisible(on);
      if (r.slash) r.slash.setVisible(on);
      if (r.label) r.label.setColor(on ? "#ffffff"
        : this.items[i].locked ? "#7d8798" : "#d7dee9");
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
    // Title screen drammatico comic: città neon, hero ai lati in posa
    // eroica, logo grande centrato. Qualsiasi eccezione asset lascia
    // comunque START + watchdog (transizione già armata sopra).
    safe("title Intro", () => {
      comicCityBg(this);
      for (const [cx, ci] of [[212, 0], [1068, 1]]) {
        const c = CHARS[ci];
        const hero = fitImage(this, cx, 428, "hero-" + c.id, 400, 600);
        if (hero) {
          if (ci === 1) hero.setFlipX(true);
          hero.setAlpha(0);
          this.tweens.add({ targets: hero, alpha: 1, y: 418, duration: 700,
            ease: "Sine.easeOut" });
          this.tweens.add({ targets: hero, y: 410, duration: 2000 + ci * 300,
            delay: 700, ease: "Sine.easeInOut", yoyo: true, repeat: -1 });
        }
      }
      logoOrText(this, W/2, 300, 640);
      this.add.text(W/2, 486, "IL PICCHIADURO DI AKIHABARA", {
        fontFamily: FONT_COND, fontSize: "30px", fontStyle: "italic bold",
        color: "#ffffff", stroke: "#000", strokeThickness: 5 }).setOrigin(.5);
      gfx(this, "title slash", g => {
        g.fillStyle(RED, 1); g.fillRect(W/2 - 230, 516, 460, 6);
        g.fillStyle(CYAN, 1); g.fillRect(W/2 - 230, 526, 460, 3);
      });
    }, () => safe("title fallback", () => {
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
  { mode:"gallery", label:"GALLERY", locked:true,
    desc:"GALLERY — bloccata, IN ARRIVO più avanti" },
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
    // Selezione modalità MvC3: artwork sciascillo vs Bass a tutto schermo
    // a destra, voci a sinistra, banda rossa in alto, barra nera in basso.
    safe("sfondo Title", () => comicCityBg(this), () => {
      this.cameras.main.setBackgroundColor(0x0d0630);
      this.add.rectangle(W/4, H/2, W/2, H, 0x2a0d16, 1);
      this.add.rectangle(3 * W/4, H/2, W/2, H, 0x0d1d3a, 1);
    });
    safe("musica Title", () => playTrack("assets/musica.mp3"));
    for (const [cx, ci] of [[852, 0], [1132, 1]]) {
      safe("hero Title " + ci, () => {
        const c = CHARS[ci];
        const hero = fitImage(this, cx, 420, "hero-" + c.id, 380, 580);
        if (hero) {
          if (ci === 1) hero.setFlipX(true);
          this.tweens.add({ targets: hero, y: 410, duration: 1900 + ci * 260,
            ease: "Sine.easeInOut", yoyo: true, repeat: -1 });
        }
      });
    }
    safe("velo voci Title", () => {
      this.add.rectangle(300, 372, 600, 556, 0x03020c, .52);
      gfx(this, "slash voci Title", g => {
        g.fillStyle(RED, .85);
        g.beginPath(); g.moveTo(596, 96); g.lineTo(626, 96);
        g.lineTo(560, 648); g.lineTo(530, 648); g.closePath(); g.fillPath();
      });
    });
    safe("banda Title", () => redModeBand(this, "OFFLINE MODE", "AKIBA BRAWLERS ALPHA"));
    bottomInfoBar(this, H - 42, 84);
    this.descText = safe("descrizione Title", () =>
      this.add.text(44, H - 58, "", { fontFamily: FONT_COND, fontSize: "25px",
        fontStyle: "italic bold", color: "#ffffff", stroke: "#000",
        strokeThickness: 3 }).setOrigin(0, .5)) ||
      this.add.text(44, H - 58, "", { fontFamily: "Arial, sans-serif",
        fontSize: "18px", color: "#dce8f5" }).setOrigin(0, .5);
    this.lockMsg = this.add.text(300, 612, "",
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
    this.menu = safe("menu Title", () => new MenuList(this, titleItems, 300, 148, 520, 46, { columns: 1, variant: "mvc",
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
    // Seconda riga della barra nera: difficoltà/audio a sinistra,
    // Confirm/Back a destra come nel riferimento.
    this.diffText = this.add.text(44, H - 22, "",
      { fontFamily: "Arial, sans-serif", fontSize: "15px", color: "#ffb020" })
      .setOrigin(0, .5).setInteractive({ useHandCursor: true });
    this.diffText.on("pointerdown", () => { audioInit(); this.cycleDifficulty(1); });
    this.add.text(1236, H - 22, "○ CONFIRM   ✕ BACK   •   frecce scegli  •  M audio  •  F schermo intero",
      { fontFamily: FONT_COND, fontSize: "19px", fontStyle: "italic bold",
        color: "#c9d2e0" }).setOrigin(1, .5);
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
      const y = 148 + i * 46;
      const bg = this.add.rectangle(300, y, 520, 42, 0x14141c, .94)
        .setStrokeStyle(2, it.locked ? 0x55555f : 0xd90429)
        .setInteractive({ useHandCursor: true });
      const text = this.add.text(86, y, it.label, { fontFamily: FONT_COND,
        fontSize: "32px", fontStyle: "italic bold", color: "#ffffff",
        stroke: "#000", strokeThickness: 4 }).setOrigin(0, .5);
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
  /** Pannello sinistro "copertina comic": personaggio grande, nome in
   *  lettering comic, titolo/descrizione e statistiche in basso. */
  sidePanel(cx, color) {
    this.add.rectangle(cx, 350, 372, 620, 0x0a0f24, .96)
      .setStrokeStyle(5, 0xffffff);
    this.add.rectangle(cx, 350, 356, 604, 0x101a3d, .9)
      .setStrokeStyle(2, color);
    const stripe = this.add.rectangle(cx, 58, 356, 34, RED, 1);
    this.add.text(cx - 168, 58, "AKIBA COMICS", { fontFamily: FONT_COND,
      fontSize: "22px", fontStyle: "italic bold", color: "#ffffff" }).setOrigin(0, .5);
    this.add.text(cx + 168, 58, "#1", { fontFamily: FONT_COND, fontSize: "22px",
      fontStyle: "italic bold", color: "#ffd21f" }).setOrigin(1, .5);
    const head = this.add.text(cx, 94, "", { fontFamily: FONT_COND, fontSize: "24px",
      fontStyle: "italic bold",
      color: "#" + color.toString(16).padStart(6, "0"),
      stroke: "#000", strokeThickness: 3 }).setOrigin(.5);
    // Hero a figura intera (placeholder finché arrivano le nuove skin).
    const img = fitImage(this, cx, 292, "hero-" + CHARS[0].id, 330, 372) ||
      this.add.image(cx, 292, "portrait-" + CHARS[0].id);
    const question = this.add.text(cx, 292, "?", { fontFamily: FONT, fontSize: "150px",
      color: "#3d465c", stroke: "#000", strokeThickness: 8 }).setOrigin(.5).setVisible(false);
    const badge = fitImage(this, cx, 292, "menu-badge-in-arrivo", 230, 57);
    if (badge) badge.setVisible(false);
    const name = this.add.text(cx, 494, "", { fontFamily: FONT_COND, fontSize: "58px",
      fontStyle: "italic bold", color: "#ffffff", stroke: "#d90429",
      strokeThickness: 8 }).setOrigin(.5);
    const title = this.add.text(cx, 532, "", { fontFamily: FONT_COND, fontSize: "25px",
      fontStyle: "italic bold", color: "#19d3ff", stroke: "#000",
      strokeThickness: 4 }).setOrigin(.5);
    const desc = this.add.text(cx, 560, "", { fontFamily: "Arial, sans-serif",
      fontSize: "15px", color: "#dce8f5", align: "center",
      wordWrap: { width: 330 } }).setOrigin(.5);
    const fills = [], labels = [];
    STATS.forEach(([lab], j) => {
      const y = 592 + j * 19;
      labels.push(this.add.text(cx - 164, y, lab, { fontFamily: "Arial, sans-serif",
        fontSize: "12px", color: "#c9d2e0" }).setOrigin(0, .5));
      this.add.rectangle(cx - 52, y, 196, 11, 0x1e222e, 1)
        .setStrokeStyle(1, 0x78869c).setOrigin(0, .5);
      const fill = this.add.rectangle(cx - 50, y, 192, 8, 0xffbe32, 1).setOrigin(0, .5);
      fills.push(fill);
    });
    return { cx, head, stripe, img, question, badge, name, title, desc, fills, labels };
  }
  setPanel(panel, idx, headLabel, placeholder = "") {
    panel.head.setText(headLabel);
    if (idx === null || idx === undefined) {
      panel.img.setVisible(false); panel.question.setVisible(true);
      if (panel.badge) panel.badge.setVisible(false);
      panel.name.setText("IN ATTESA").setColor("#8a94a6");
      panel.title.setText(""); panel.desc.setText(placeholder);
      panel.fills.forEach(f => f.setDisplaySize(0, 8));
      panel.labels.forEach((l, j) => l.setText(STATS[j][0]).setColor("#6d7688"));
      return;
    }
    const c = CHARS[idx], locked = !isCharUnlocked(idx);
    panel.question.setVisible(false);
    const heroKey = "hero-" + c.id;
    panel.img.setVisible(true).setTexture(hasTex(this, heroKey) ? heroKey : "portrait-" + c.id);
    const k = Math.min(330 / panel.img.width, 372 / panel.img.height);
    panel.img.setDisplaySize(panel.img.width * k, panel.img.height * k);
    panel.img.setFlipX(false);
    if (locked) panel.img.setTint(0x55555f).setAlpha(.55);
    else panel.img.clearTint().setAlpha(1);
    if (panel.badge) panel.badge.setVisible(locked);
    if (panel.stripe.setFillStyle) panel.stripe.setFillStyle(locked ? 0x33333f : RED, 1);
    panel.name.setText(c.name.toUpperCase()).setColor(locked ? "#8a94a6" : "#ffffff");
    panel.name.setScale(panel.name.width > 340 ? 340 / panel.name.width : 1);
    panel.title.setText(c.title.toUpperCase());
    panel.desc.setText(locked ? "BLOCCATO • IN ARRIVO" : c.desc);
    STATS.forEach(([lab, frac, val], j) => {
      panel.labels[j].setText(`${lab} ${val(c)}`).setColor(locked ? "#6d7688" : "#c9d2e0");
      panel.fills[j].setDisplaySize(Math.max(0, Math.min(1, frac(c))) * 192, 8)
        .setFillStyle(locked ? 0x5a6274 : 0xffbe32, 1);
    });
  }
  /** Pannello destro scuro: modalità, turno di scelta, info mosse. */
  infoPanel(cx, modeLabel, who) {
    this.add.rectangle(cx, 350, 336, 620, 0x05070f, .94)
      .setStrokeStyle(3, 0x2a3a5c);
    this.add.rectangle(cx, 74, 336, 66, RED, 1);
    const modeText = this.add.text(cx, 74, modeLabel, { fontFamily: FONT_COND,
      fontSize: "36px", fontStyle: "italic bold", color: "#ffffff",
      stroke: "#5c0010", strokeThickness: 4 }).setOrigin(.5);
    if (modeText.width > 316) modeText.setScale(316 / modeText.width);
    const whoText = this.add.text(cx, 136, who, { fontFamily: FONT_COND,
      fontSize: "24px", fontStyle: "italic bold", color: "#19d3ff",
      align: "center", wordWrap: { width: 300 } }).setOrigin(.5);
    const versusText = this.add.text(cx, 196, "", { fontFamily: FONT_COND,
      fontSize: "26px", fontStyle: "italic bold", color: "#ffd21f",
      align: "center", wordWrap: { width: 300 } }).setOrigin(.5);
    const infoText = this.add.text(cx, 330, "", { fontFamily: "Arial, sans-serif",
      fontSize: "18px", color: "#dce8f5", align: "center",
      wordWrap: { width: 296 }, lineSpacing: 8 }).setOrigin(.5);
    return { cx, modeText, whoText, versusText, infoText };
  }
  create() {
    hideLoading();
    CHARS.forEach((c, i) => registerPortraitFrames(this, i));
    globeGridBg(this);
    playTrack("assets/musica-selezione.mp3");
    if (this.step === 0) voice("scegli-eroe"); // niente annuncio ripetuto al passo 2
    const mode = this.registry.get("mode");
    const who = mode === "cpucpu" ? (this.step === 0 ? "CPU 1 — Scegli il lottatore" : "CPU 2 — Scegli il lottatore") :
      mode === "arcade" ? "PLAYER 1 — Scegli il tuo lottatore" :
      this.step === 0 ? "PLAYER 1 — Scegli il tuo lottatore" :
      mode === "2p" ? "PLAYER 2 — Scegli il lottatore" : "CPU — Scegli l'avversario";
    // TIME infinito in alto al centro, come nel riferimento.
    this.add.text(672, 34, "TIME  ∞", { fontFamily: FONT_COND, fontSize: "30px",
      fontStyle: "italic bold", color: "#ffffff", stroke: "#000",
      strokeThickness: 4 }).setOrigin(.5);
    this.add.text(672, 72, "CHOOSE YOUR HERO", { fontFamily: FONT_COND,
      fontSize: "34px", fontStyle: "italic bold", color: "#19d3ff",
      stroke: "#000", strokeThickness: 5 }).setOrigin(.5);
    const MODE_LABELS = { arcade: "ARCADE MODE", cpu: "VERSUS CPU",
      training: "TRAINING", "2p": "2 GIOCATORI", cpucpu: "CPU VS CPU" };
    this.leftPanel = this.sidePanel(214, 0xff3c46);
    this.rightPanel = this.infoPanel(1096, MODE_LABELS[mode] || "VERSUS", who);
    this.confirmed = false;
    this.cursor = resolveCharIdx(this.registry.get("chosen")[mode === "arcade" ? 0 : this.step]);
    this.cards = [];
    CHARS.forEach((c, i) => {
      const locked = !isCharUnlocked(i);
      const x = 508 + (i % 4) * 112;
      const y = 252 + Math.floor(i / 4) * 176;
      // Frame thumb 148x132 ritagliato dal ritratto (solo frame texture,
      // asset sprite/atlas intatti): facce piene nella griglia centrale.
      const tex = this.textures.get("portrait-" + c.id);
      if (tex.key !== "__MISSING" && !tex.has("menu-thumb")) {
        const s = tex.getSourceImage(), ratio = 148 / 132;
        const ch = Math.min(s.height, s.width / ratio);
        tex.add("menu-thumb", 0, 0, Math.min(30, s.height - ch), s.width, ch);
      }
      const glow = menuImage(this, x, y, "menu-btn-glow", 132, 172);
      if (glow) glow.setAlpha(.85).setVisible(false);
      const bg = this.add.rectangle(x, y, 104, 152, 0x0d1428, .95)
        .setStrokeStyle(2, locked ? 0x33333f : 0x5a1a24)
        .setInteractive({ useHandCursor: true });
      const parts = [bg];
      parts.push(this.add.rectangle(x, y - 73, 104, 6, locked ? 0x33333f : c.accent));
      const img = this.add.image(x, y - 24, "portrait-" + c.id, "menu-thumb");
      img.setDisplaySize(94, 84);
      parts.push(img);
      if (locked) {
        if (img.setTint) img.setTint(0x4a4a58);
        img.setAlpha(.5);
        parts.push(this.add.rectangle(x, y - 24, 94, 84, 0x05050c, .42));
        const badge = fitImage(this, x, y - 24, "menu-badge-in-arrivo", 100, 28);
        if (badge) parts.push(badge);
        else parts.push(this.add.text(x, y - 24, "🔒 BLOCCATO",
          { fontFamily: FONT, fontSize: "15px", color: "#ffffff" }).setOrigin(.5));
      }
      const nameT = this.add.text(x, y + 36, c.name,
        { fontFamily: FONT, fontSize: "16px", fontStyle: "italic",
          color: locked ? "#8a94a6" : "#fff" }).setOrigin(.5);
      if (nameT.width > 98) nameT.setScale(98 / nameT.width);
      parts.push(nameT);
      parts.push(this.add.text(x, y + 58, locked ? "BLOCCATO" : c.title,
        { fontFamily: "Arial", fontSize: "11px", color: locked ? "#6d7688" : "#aebdd2" }).setOrigin(.5));
      const tag = this.add.text(x - 34, y - 90, "", { fontFamily: FONT_COND, fontSize: "22px", fontStyle: "italic bold",
        color: "#ff5b6a", stroke: "#000", strokeThickness: 4 }).setOrigin(.5).setVisible(false);
      bg.on("pointerover", () => { if (this.cursor !== i) { this.cursor = i; this.refresh(); } });
      bg.on("pointerdown", () => { audioInit(); this.cursor = i; this.refresh(); this.confirm(); });
      this.cards.push({ bg, glow, tag, parts, locked, shaking: false, x, y });
    });
    this.infoText = this.rightPanel.infoText;
    // Slot bloccati a completare la griglia 4x2 (silhouette in arrivo).
    this.lockedSlots = [];
    for (let slot = CHARS.length; slot < 8; slot++) {
      const x = 508 + (slot % 4) * 112, y = 252 + Math.floor(slot / 4) * 176;
      const bg = this.add.rectangle(x, y, 104, 152, 0x05070f, .88)
        .setStrokeStyle(2, 0x2a3a5c).setInteractive({ useHandCursor: true });
      this.add.text(x, y - 24, "?", { fontFamily: FONT_COND, fontSize: "64px",
        fontStyle: "italic bold", color: "#33415e", stroke: "#000",
        strokeThickness: 5 }).setOrigin(.5);
      this.add.text(x, y + 40, "IN ARRIVO", { fontFamily: FONT_COND,
        fontSize: "16px", fontStyle: "italic bold", color: "#6d7688" }).setOrigin(.5);
      bg.on("pointerdown", () => { audioInit(); this.lockedSlotDenied(); });
      this.lockedSlots.push(bg);
    }
    this.lockMsg = this.add.text(672, 556, "",
      { fontFamily: FONT, fontSize: "19px", color: "#ff5b6a", stroke: "#000", strokeThickness: 4 })
      .setOrigin(.5).setAlpha(0).setDepth(20);
    smallButton(this, 1006, 606, "menu-btn-back", "BACK", () => this.back(), 158, 52);
    smallButton(this, 1178, 606, "menu-btn-confirm", "CONFIRM", () => this.confirm(), 168, 52);
    // Banda inferiore HERO SELECT.
    bottomInfoBar(this, H - 26, 52);
    this.add.text(44, H - 26, "HERO SELECT", { fontFamily: FONT_COND,
      fontSize: "40px", fontStyle: "italic bold", color: "#ffffff",
      stroke: "#d90429", strokeThickness: 5 }).setOrigin(0, .5);
    this.add.text(1236, H - 26, "○ CONFIRM   ✕ BACK   •   frecce scegli",
      { fontFamily: FONT_COND, fontSize: "20px", fontStyle: "italic bold",
        color: "#c9d2e0" }).setOrigin(1, .5);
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
    const leftHead = mode === "cpucpu"
      ? (this.step === 0 ? "CPU 1" : "CPU 2")
      : this.step === 0 ? "PLAYER 1"
      : mode === "2p" ? "PLAYER 2" : mode === "arcade" ? "PLAYER 1" : "CPU";
    // Copertina sinistra: sempre il personaggio sotto il cursore.
    this.setPanel(this.leftPanel, this.cursor, leftHead);
    const c = CHARS[this.cursor];
    const chosen0 = resolveCharIdx(this.registry.get("chosen")[0]);
    this.rightPanel.versusText.setText(this.step === 1
      ? `${CHARS[chosen0].name.toUpperCase()}  VS  ${c.name.toUpperCase()}`
      : mode === "arcade" ? "SCALA TUTTI GLI AVVERSARI" : "VS");
    this.infoText.setText(isCharUnlocked(this.cursor)
      ? `SPECIALE\n${c.special}\n\nSUPER\n${c.super}\n\n“${c.quote}”`
      : `🔒 ${c.name}: BLOCCATO • IN ARRIVO`);
  }
  lockedSlotDenied() {
    sfx.back();
    this.lockMsg.setText("🔒 Slot bloccato: nuovi lottatori in arrivo.");
    this.tweens.killTweensOf(this.lockMsg);
    this.lockMsg.setAlpha(1);
    this.tweens.add({ targets: this.lockMsg, alpha: 0, delay: 1600, duration: 500 });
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
    if (wasPressed("ArrowDown") || wasPressed("KeyS")) c = c + 4 < CHARS.length ? c + 4 : c;
    if (wasPressed("ArrowUp") || wasPressed("KeyW")) c = c - 4 >= 0 ? c - 4 : c;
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
    this.confirmed = false;
    this.visibleStages = visibleStageIndexes(); // Akihabara Old nascosta: mai una card
    const resolved = resolveStageIdx(this.registry.get("stageIdx"));
    this.cursorPos = resolved >= 0 ? this.visibleStages.indexOf(resolved) : 0;
    this.cursor = this.visibleStages[this.cursorPos] ?? -1;
    this.cards = [];
    this.visibleStages.forEach((i, pos) => {
      const st = STAGES[i];
      const locked = !isStageUnlocked(i);
      const col = pos % 4, row = Math.floor(pos / 4);
      const rowCount = Math.min(4, this.visibleStages.length - row * 4);
      const x = W/2 + (col - (rowCount - 1) / 2) * 310;
      const y = 258 + row * 216;
      const glow = menuImage(this, x, y, "menu-btn-glow", 330, 220);
      if (glow) glow.setAlpha(.85).setVisible(false);
      const bg = this.add.rectangle(x, y, 292, 196, 0x0d0d18, .94)
        .setStrokeStyle(2, locked ? 0x33333f : 0x5a1a24)
        .setInteractive({ useHandCursor: true });
      // Frame "card" ritagliato in BootScene: niente maschere geometriche
      // (fragili e causa di blocco scena), immagine già in proporzione card.
      const hasCard = !!st.file && hasTex(this, "stage-" + st.id);
      const img = hasCard ? this.add.image(x, y - 34, "stage-" + st.id, "card")
        : this.add.rectangle(x, y - 34, 268, 136, st.comingSoon ? 0x1b1030 : 0x14141c, 1)
            .setStrokeStyle(2, st.comingSoon ? 0x4fc3ff : 0x33333f);
      if (hasCard) img.setDisplaySize(268, 136);
      const parts = [bg, img];
      if (!hasCard) parts.push(this.add.text(x, y - 52, st.comingSoon ? "NUOVA\nAKIHABARA" : st.name,
        { fontFamily: FONT, fontSize: "25px", fontStyle: "italic", align: "center",
          color: "#dce8f5", stroke: "#000", strokeThickness: 4 }).setOrigin(.5));
      if (locked) {
        // Livello in arrivo: card scura, lucchetto ed etichetta, non confermabile.
        if (img.setTint) img.setTint(0x4a4a58);
        img.setAlpha(.5);
        parts.push(this.add.rectangle(x, y - 34, 268, 136, 0x05050c, .45));
        const badge = fitImage(this, x, y - 34, "menu-badge-in-arrivo", 190, 47);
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
      bg.on("pointerover", () => { if (this.cursorPos !== pos) {
        this.cursorPos = pos; this.cursor = i; this.refresh(); } });
      bg.on("pointerdown", () => { safeAudio(); this.cursorPos = pos; this.cursor = i;
        this.refresh(); this.confirm(); });
      this.cards.push({ bg, glow, parts, locked, shaking: false, stageIdx: i, pos });
    });
    this.lockMsg = this.add.text(W/2, 606, "",
      { fontFamily: FONT, fontSize: "19px", color: "#ff5b6a", stroke: "#000", strokeThickness: 4 })
      .setOrigin(.5).setAlpha(0).setDepth(20);
    smallButton(this, 452, 676, "menu-btn-back", "BACK", () => this.back(), 210, 56);
    smallButton(this, 828, 676, "menu-btn-confirm", "CONFIRM", () => this.confirm(), 230, 56);
    this.add.text(W/2, 676, hasPlayableStage()
      ? "○ conferma • ✕ indietro"
      : "Nessuno stage giocabile al momento",
      { fontFamily: "Arial, sans-serif", fontSize: "15px", color: "#9fb0c3" }).setOrigin(.5);
    this.refresh();
  }
  refresh() {
    this.cards.forEach((card, pos) => {
      const on = pos === this.cursorPos;
      card.bg.setStrokeStyle(on ? 5 : 2,
        on ? (card.locked ? 0xff5b6a : 0xffd21f) : (card.locked ? 0x33333f : 0x5a1a24));
      if (card.glow) card.glow.setVisible(on);
    });
  }
  denied() {
    // Feedback chiaro sul livello bloccato: suono, messaggio e card che trema.
    sfx.back();
    const card = this.cards[this.cursorPos];
    this.lockMsg.setText(hasPlayableStage()
      ? `🔒 ${STAGES[this.cursor].name}: bloccato, in arrivo più avanti.`
      : `🔒 ${STAGES[this.cursor].name}: bloccato, in arrivo più avanti.`);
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
    let c = this.cursorPos;
    const total = this.visibleStages.length;
    if (wasPressed("ArrowLeft") || wasPressed("KeyA")) c = (c + total - 1) % total;
    if (wasPressed("ArrowRight") || wasPressed("KeyD")) c = (c + 1) % total;
    if (wasPressed("ArrowUp") || wasPressed("KeyW")) c = c >= 4 ? c - 4 : c;
    if (wasPressed("ArrowDown") || wasPressed("KeyS")) c = c + 4 < total ? c + 4 : c;
    if (c !== this.cursorPos) {
      this.cursorPos = c; this.cursor = this.visibleStages[c];
      safe("sfx StageSelect", () => sfx.select()); this.refresh();
    }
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
      // Akihabara Old resta nascosta e irraggiungibile, mai fallback.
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
