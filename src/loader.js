// Caricamento a gruppi (v1.3.8-alpha): niente preload monolitico da ~30 MB.
//
// Prima Boot precaricava TUTTO: sheet+mirror di 5 personaggi (6,9 MB),
// atlas legacy (2,4 MB), annunci vecchi (4,7 MB), extra di stage
// bloccati (Odaiba da sola 3,7 MB), HUD, menu, ritratti, occhi e
// speciali di tutti. Al primo accesso il canvas restava vuoto circa un
// minuto. Ora ogni schermata carica solo ciò che le serve:
//   Boot        intro + menu principale + ritratti sciascillo/Bass
//   Select      titolo, pulsanti, ritratti e hero di tutti e 5
//   StageSelect card di tutti gli stage (extra/NPC solo in Fight)
//   Versus      ann-vs + asset del match scelto (sheet/HUD/speciali)
//   Fight       solo eventuali residui (dedup: di solito zero)
//   MatchEnd    occhi del vincitore + grafiche risultato
// Sheet mirror solo per il mirror match, stage bloccati mai in
// partita, legacy solo se una sheet manca davvero (loaderror).
import { W, H, CHARS, STAGES, resolveCharIdx, resolveStageIdx, visibleStageIndexes } from "./data.js?v=1.3.8-alpha";

// Fix cache v1.3.8-alpha: sheet/ritratti/hero/occhi/speciali caricati con
// query di versione. Senza, il browser riusava la sheet vecchia in cache
// tagliata con le coordinate JSON nuove (Bass rotto dopo v1.3.7).
// Da aggiornare a ogni bump insieme agli import ?v=.
export const ASSET_V = "?v=1.3.8-alpha";
const versioned = url => url + ASSET_V;

export const LOAD_WATCHDOG_MS = 8000;
export const BOOT_DEADLINE_MS = 7000;
export const SCENE_LOAD_DEADLINE_MS = 15000;

export const hasTex = (scene, key) =>
  !!scene.textures?.exists?.(key) && scene.textures.get(key).key !== "__MISSING";

/* ---------- Overlay DOM: visibile da subito, prima ancora di Phaser ---------- */
function loadingEls() {
  if (typeof document === "undefined" || !document.getElementById) return null;
  const root = document.getElementById("aba-loading");
  if (!root) return null;
  return {
    root,
    bar: document.getElementById("aba-loading-bar"),
    pct: document.getElementById("aba-loading-pct"),
    status: document.getElementById("aba-loading-status"),
    retry: document.getElementById("aba-loading-retry"),
  };
}

export function showLoading(label = "Caricamento…", pct = 0) {
  const els = loadingEls();
  if (!els) return;
  els.root.style.display = "flex";
  els.root.dataset.done = "";
  if (els.retry) els.retry.style.display = "none";
  updateLoading(pct, label);
}

export function updateLoading(pct, label) {
  const els = loadingEls();
  if (!els) return;
  const v = Math.max(0, Math.min(1, pct || 0));
  if (els.bar) els.bar.style.width = Math.round(v * 100) + "%";
  if (els.pct) els.pct.textContent = Math.round(v * 100) + "%";
  if (label && els.status) els.status.textContent = label;
}

export function hideLoading() {
  const els = loadingEls();
  if (!els) return;
  updateLoading(1);
  els.root.dataset.done = "1";
  els.root.style.display = "none";
}

function loadingSlow() {
  const els = loadingEls();
  if (!els || els.root.dataset.done === "1") return;
  if (els.status) els.status.textContent =
    "Caricamento lento: continuo con gli asset disponibili, oppure ricarica la pagina.";
  if (els.retry) els.retry.style.display = "inline-block";
}

/* ---------- Coda file con dedup ---------- */
function queuedKeys(scene) {
  const keys = new Set();
  for (const list of [scene.load?.list, scene.load?.inflight]) {
    if (!list) continue;
    try { for (const f of list) if (f?.key) keys.add(f.key); } catch (e) { /* stub */ }
  }
  return keys;
}

export function queueImage(scene, key, url) {
  if (hasTex(scene, key) || queuedKeys(scene).has(key)) return 0;
  scene.load.image(key, url);
  return 1;
}

export function queueJson(scene, key, url) {
  if (scene.cache?.json?.get?.(key) != null || queuedKeys(scene).has(key)) return 0;
  scene.load.json(key, url);
  return 1;
}

// Asset menu v1.2.2: pulsanti/scritte di Francesco ritagliati e
// migliorati, sfondi e hero art in WebP leggeri (tools/build_menu_v120.py).
const queueMenu = (scene, names) =>
  names.reduce((n, name) => n + queueImage(scene, "menu-" + name, `assets/menu/${name}.webp`), 0);
const queueHero = (scene, idx) => {
  // Hero di tutti i personaggi (roster completo sbloccato).
  const c = CHARS[idx] || CHARS[0];
  return queueImage(scene, "hero-" + c.id, versioned(`assets/hero/${c.id}.webp`));
};

/* ---------- Gruppi asset per schermata ---------- */
// Menu principale essenziale (v1.3.8-alpha): sfondo, 9 bottoni centrali
// forniti/migliorati e hero ai lati. Decorazioni, placche secondarie,
// poster stage NON bloccano più il primo menu: fallback a codice
// o caricamento nella schermata che li usa davvero.
export const BOOT_MENU = ["menu-bg", "btn-main-arcade", "btn-main-versus-cpu",
  "btn-main-training", "btn-main-2-giocatori", "btn-main-cpu-vs-cpu",
  "btn-main-online", "btn-main-challenges", "btn-main-options",
  "btn-main-exit", "btn-start"];

export function queueBootAssets(scene) {
  let n = 0;
  // Intro WebP leggera (49 KB invece di 385 KB PNG).
  n += queueImage(scene, "intro", "assets/intro-aislop-v2.webp");
  // Logo AKIBA BRAWLERS trasparente (WebP alpha 880px, ~196 KB): la
  // title screen lo anima in Phaser (slam/bagliore/pulsazione), niente
  // GIF/WebM pesanti e niente problemi di alpha video su Safari.
  n += queueImage(scene, "logo-brawlers", "assets/menu/logo-brawlers.webp");
  n += queueMenu(scene, BOOT_MENU);
  // Hero a figura intera ai lati del menu principale (sciascillo/Bass).
  for (const ci of [0, 1]) n += queueHero(scene, ci);
  return n;
}

export function queueSelectAssets(scene) {
  let n = queueMenu(scene, ["select-bg", "title-choose-hero", "btn-back",
    "btn-confirm", "btn-cancel", "badge-in-arrivo", "plate-wide",
    "plate-small", "btn-glow", "label-player1", "label-player2",
    "arrow-left", "arrow-right"]);
  // Ritratti + hero di tutti e 5 (griglia e pannelli selezione).
  for (const c of CHARS) n += queueImage(scene, "portrait-" + c.id, versioned(c.portrait));
  for (let i = 0; i < CHARS.length; i++) n += queueHero(scene, i);
  return n;
}

export function queueStageSelectAssets(scene) {
  let n = queueMenu(scene, ["select-bg", "title-choose-stage", "btn-back",
    "btn-confirm", "badge-in-arrivo", "plate-wide", "plate-small", "btn-glow"]);
  // Card degli stage VISIBILI con poster (bloccati inclusi, si vedono
  // scuri). Akihabara Old nascosta: mai accodata. Extra/NPC/video no.
  for (const i of visibleStageIndexes()) {
    const st = STAGES[i];
    if (st.file) n += queueImage(scene, "stage-" + st.id, st.file);
  }
  return n;
}

export const FIGHT_HUD = ["health-p1", "health-p2", "timer-frame", "medal", "star",
  "fight", "ko", "double-ko", "perfect", "round1", "round2", "round3",
  "final-round", "super-bar", "super-max", "combo3", "combo10", "counter",
  "stun-bar", "guard-bar"];

const SPECIALS = {
  sciascillo: ["cart-0", "cart-1", "cart-2", "cart-3", "cart-4", "cart-5"],
  bass: ["emil"], zechs: ["zaku"], momo: ["renault-ft"], enigmimmo: ["lettera"], ciel: ["nobu"],
};

export function queueSheet(scene, charIdx, mirror = false) {
  const c = CHARS[resolveCharIdx(charIdx)];
  const suffix = mirror ? "-mirror" : "";
  return queueImage(scene, "sheet-" + c.id + suffix, versioned(`assets/sheets/${c.id}${suffix}.webp`)) +
    queueJson(scene, "sheet-" + c.id + suffix + "-atlas", versioned(`assets/sheets/${c.id}${suffix}.json`));
}

/** Legacy SOLO come fallback se una sheet manca: mai in preload normale. */
export function queueLegacy(scene, mirror = false) {
  const suffix = mirror ? "-mirror" : "";
  return queueImage(scene, "sprites" + suffix, `assets/sprites${suffix}.webp`) +
    queueJson(scene, "atlas" + suffix, `assets/atlas${suffix}.json`);
}

export function queueFightAssets(scene, chosen, stageIdx) {
  const picks = (chosen || [0, 1]).map(resolveCharIdx);
  const resolvedStage = resolveStageIdx(stageIdx);
  const st = resolvedStage >= 0 ? STAGES[resolvedStage] : null;
  let n = 0;
  // Sheet dei soli lottatori scelti; mirror solo nel mirror match.
  n += queueSheet(scene, picks[0], false);
  n += queueSheet(scene, picks[1], picks[0] === picks[1]);
  for (const name of FIGHT_HUD) n += queueImage(scene, "hud-" + name, `assets/hud/${name}.png`);
  for (const ci of new Set(picks)) {
    n += queueImage(scene, "portrait-" + CHARS[ci].id, versioned(CHARS[ci].portrait));
    for (const id of SPECIALS[CHARS[ci].id] || [])
      n += queueImage(scene, "spec-" + id, versioned(`assets/specials/${id}.png`));
  }
  if (st?.file) n += queueImage(scene, "stage-" + st.id, st.file);
  // Extra solo dello stage scelto (mai bloccati/nascosti; Akihabara/Sensōji usano
  // solo poster+video, in particolare mai extra di Akihabara Old).
  if (st?.id === "denden") {
    n += queueImage(scene, "torre", "assets/stages/den-den-town-torre.png");
    n += queueImage(scene, "maids", "assets/maids-v2.png");
  } else if (st?.id === "kabukicho") {
    n += queueImage(scene, "npc", "assets/stages/kabukicho-npc.png");
    n += queueImage(scene, "kiryu", "assets/stages/kabukicho-kiryu.png");
    n += queueImage(scene, "majima", "assets/stages/kabukicho-majima.png");
  } else if (st?.id === "odaiba") {
    n += queueImage(scene, "odaiba-sheet", "assets/stages/odaiba-sheet.jpg");
    n += queueImage(scene, "odaiba-crowd", "assets/stages/odaiba-folla.png");
  }
  return n;
}

export function queueVersusAssets(scene, chosen, stageIdx) {
  const picks = (chosen || [0, 1]).map(resolveCharIdx);
  let n = queueImage(scene, "ann-vs", "assets/annunci/vs.png");
  n += queueMenu(scene, ["btn-start", "plate-main", "plate-wide", "flame"]);
  for (const ci of new Set(picks)) {
    n += queueImage(scene, "portrait-" + CHARS[ci].id, versioned(CHARS[ci].portrait));
    n += queueHero(scene, ci);
  }
  const resolvedStage = resolveStageIdx(stageIdx);
  const st = resolvedStage >= 0 ? STAGES[resolvedStage] : null;
  if (st?.file) n += queueImage(scene, "stage-" + st.id, st.file);
  // Prepara il match durante il Versus: Fight parte senza attese.
  n += queueFightAssets(scene, picks, stageIdx);
  return n;
}

export function queueMatchEndAssets(scene, chosen, winnerSide = 0) {
  const picks = (chosen || [0, 1]).map(resolveCharIdx);
  const winner = CHARS[picks[winnerSide] ?? picks[0]];
  let n = queueImage(scene, "eyes-" + winner.id, versioned(winner.eyes));
  for (const name of ["you-win", "you-lose", "player1", "player2"])
    n += queueImage(scene, "hud-" + name, `assets/hud/${name}.png`);
  n += queueMenu(scene, ["plate-main", "btn-glow", "arrow-right", "arrow-left",
    "flame", "label-you-win", "label-you-lose", "label-player1", "label-player2"]);
  return n;
}

/**
 * Avvia il caricamento di una scena: overlay DOM con percentuale vera,
 * watchdog anti-blocco e fallback legacy se una sheet fallisce.
 * Da chiamare in preload() passando la funzione che accoda i file.
 */
export function beginSceneLoad(scene, label, queueFn, onProgress, opts = {}) {
  showLoading(label, 0);
  const started = Date.now();
  let queued = 0;
  try { queued = queueFn() || 0; } catch (e) { console.warn("[ABA load] coda asset:", e); }
  console.info(`[ABA load] ${label} file=${queued}`);
  if (!queued) { hideLoading(); return 0; }

  let done = false, lastProgress = 0;
  const deadlineMs = opts.deadlineMs ?? SCENE_LOAD_DEADLINE_MS;
  const cleanup = () => {
    clearTimeout(watchdog); clearTimeout(deadline); clearInterval(ticker);
    scene.load.off?.("progress", progress);
    scene.load.off?.("loaderror", loaderror);
    scene.load.off?.("complete", complete);
  };
  const progress = v => {
    lastProgress = Math.max(lastProgress, v || 0);
    updateLoading(lastProgress, label); onProgress?.(lastProgress);
  };
  const loaderror = file => {
    if (!file?.key) return;
    console.warn(`[ABA load] errore ${file.key} ${file.src || ""} dopo ${Date.now() - started}ms`);
    // Sheet/atlas mancante -> fallback legacy mirato, accodato subito:
    // il loader lo processa prima del complete, la partita non si blocca.
    if (file.key.startsWith("sheet-")) {
      try { queueLegacy(scene, file.key.includes("-mirror")); } catch (e) { /* fallback testuale */ }
    }
  };
  const complete = () => {
    if (done) return;
    done = true; cleanup();
    console.info(`[ABA load] ${label} completato in ${Date.now() - started}ms`);
    updateLoading(1, label);
    hideLoading();
  };
  const watchdog = setTimeout(() => { if (!done) loadingSlow(); }, LOAD_WATCHDOG_MS);
  // Scadenza dura: il menu (e ogni schermata con onDeadline) parte con
  // fallback immediato invece di restare su canvas blu vuoto.
  const deadline = setTimeout(() => {
    if (done) return;
    done = true; cleanup();
    console.warn(`[ABA load] scadenza ${deadlineMs}ms ${label} progress=${Math.round(lastProgress * 100)}%: fallback immediato`);
    if (opts.onDeadline) {
      try { opts.onDeadline(); } catch (e) { console.warn("[ABA load] fallback:", e); }
    } else loadingSlow();
  }, deadlineMs);
  // Overlay sempre vivo anche se progress non arriva: percentuale nota
  // + secondi trascorsi, mai schermata muta.
  const ticker = setInterval(() => {
    if (done) return;
    const secs = Math.floor((Date.now() - started) / 1000);
    if (secs >= 2) updateLoading(lastProgress, `${label} ${secs}s`);
  }, 1000);
  try {
    scene.load.on("progress", progress);
    scene.load.on("loaderror", loaderror);
    scene.load.on("complete", complete);
  } catch (e) {
    // Loader già fermo/rotto: scadenza/fallback restano armati sopra.
    console.warn("[ABA load] listener loader:", e);
  }
  return queued;
}

/* ---------- Registrazione frame (dopo il load, in create) ---------- */
export function registerSheetFrames(scene, charIdx, mirror = false) {
  const c = CHARS[resolveCharIdx(charIdx)];
  const suffix = mirror ? "-mirror" : "";
  const texKey = "sheet-" + c.id + suffix;
  if (!hasTex(scene, texKey)) return false;
  const tex = scene.textures.get(texKey);
  const atlas = scene.cache.json.get(texKey + "-atlas") || {};
  for (const name in atlas) {
    const [x, y, w, h] = atlas[name];
    if (!tex.has(name)) tex.add(name, 0, x, y, w, h);
  }
  return !!atlas.idle_0;
}

export function registerLegacyFrames(scene, mirror = false) {
  const texKey = mirror ? "sprites-mirror" : "sprites";
  if (!hasTex(scene, texKey)) return false;
  const tex = scene.textures.get(texKey);
  const atlas = scene.cache.json.get(mirror ? "atlas-mirror" : "atlas") || {};
  const prefix = mirror ? "fm-" : "f-";
  for (const name in atlas) {
    const [x, y, w, h] = atlas[name];
    if (!tex.has(prefix + name)) tex.add(prefix + name, 0, x, y, w, h);
  }
  return true;
}

export function registerStageCard(scene, stageIdx) {
  const st = STAGES[stageIdx];
  if (!st || st.hidden || !st.file || !hasTex(scene, "stage-" + st.id)) return;
  const tex = scene.textures.get("stage-" + st.id);
  if (tex.has("card")) return;
  const src = tex.getSourceImage();
  if (!src?.width) return;
  const target = 276 / 140;
  let cw = src.width, ch = src.width / target;
  if (ch > src.height) { ch = src.height; cw = src.height * target; }
  // focusX (Sensōji=1) tiene visibile il bambino matsuri a destra.
  tex.add("card", 0, (src.width - cw) * (st.focusX ?? .5),
    (src.height - ch) * (st.focusY ?? .5), cw, ch);
}

export function registerPortraitFrames(scene, charIdx) {
  const c = CHARS[resolveCharIdx(charIdx)];
  if (!hasTex(scene, "portrait-" + c.id)) return;
  const por = scene.textures.get("portrait-" + c.id);
  const s = por.getSourceImage();
  if (!s?.width) return;
  if (!por.has("card")) {
    const cw = Math.min(s.width, s.height * (210 / 300));
    por.add("card", 0, (s.width - cw) / 2, 0, cw, s.height);
  }
  if (!por.has("hud")) {
    const hh = Math.min(s.height, s.width / (76 / 64));
    por.add("hud", 0, 0, Math.min(24, s.height - hh), s.width, hh);
  }
  if (!por.has("menu-thumb")) {
    const ch = Math.min(s.height, s.width / (148 / 132));
    por.add("menu-thumb", 0, 0, Math.min(30, s.height - ch), s.width, ch);
  }
}

export function registerEyesFrame(scene, charIdx) {
  const c = CHARS[resolveCharIdx(charIdx)];
  if (!hasTex(scene, "eyes-" + c.id)) return;
  const eyes = scene.textures.get("eyes-" + c.id);
  if (eyes.has("end")) return;
  const s = eyes.getSourceImage();
  if (!s?.width) return;
  const ch = Math.min(s.height, s.width / (W / 168));
  eyes.add("end", 0, 0, (s.height - ch) / 2, s.width, ch);
}

const MAID_RECTS = [[7,0,139,232],[167,0,128,232],[331,0,111,232],[489,0,111,232],
  [645,0,120,232],[774,0,150,232],[932,0,145,232],[0,232,154,232],[154,232,154,232],
  [308,232,154,232],[462,232,154,232],[616,232,137,232],[799,232,102,232],
  [951,232,106,232],[7,464,139,232],[154,464,154,232],[308,464,146,232],
  [463,464,153,232],[616,464,154,232],[775,464,140,232],[933,464,143,232],
  [21,696,111,232],[163,696,133,232],[330,696,113,232],[490,696,104,232],
  [621,696,148,232],[770,696,149,232],[929,696,149,232]];

export function registerStageExtras(scene, stageIdx) {
  const resolved = resolveStageIdx(stageIdx);
  const st = resolved >= 0 ? STAGES[resolved] : null;
  if (!st) return;
  if (st.id === "denden" && hasTex(scene, "maids")) {
    const tex = scene.textures.get("maids");
    MAID_RECTS.forEach((r, i) => {
      if (!tex.has("maid-" + i)) tex.add("maid-" + i, 0, r[0], r[1], r[2], r[3]);
    });
  }
  if (st.id === "kabukicho") {
    if (hasTex(scene, "npc")) {
      const tex = scene.textures.get("npc");
      for (let i = 0; i < 6; i++) for (let pose = 0; pose < 3; pose++)
        if (!tex.has(`npc-${i}-${pose}`)) tex.add(`npc-${i}-${pose}`, 0, i * 160, pose * 280, 160, 280);
    }
    for (const [key, count] of [["kiryu", 17], ["majima", 24]]) {
      if (!hasTex(scene, key)) continue;
      const tex = scene.textures.get(key);
      for (let i = 0; i < count; i++)
        if (!tex.has(key + "-" + i)) tex.add(key + "-" + i, 0, i * 84, 0, 84, 100);
    }
  }
  if (st.id === "odaiba" && hasTex(scene, "odaiba-sheet")) {
    const tex = scene.textures.get("odaiba-sheet");
    const src = tex.getSourceImage();
    if (src?.width) {
      const fw = src.width / 7, fh = src.height / 7;
      for (let i = 0; i < 49; i++)
        if (!tex.has("od-" + i)) tex.add("od-" + i, 0, (i % 7) * fw, Math.floor(i / 7) * fh, fw, fh);
    }
  }
}

/** Texture generate dot/shadow: zero download, create una volta. */
export function ensureGeneratedTextures(scene) {
  if (!scene.textures.exists("dot")) {
    const cv = scene.textures.createCanvas("dot", 128, 128);
    const cx = cv.getContext();
    const g = cx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(.4, "rgba(255,255,255,.55)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    cx.fillStyle = g; cx.fillRect(0, 0, 128, 128);
    cv.refresh();
  }
  if (!scene.textures.exists("shadow")) {
    const cv = scene.textures.createCanvas("shadow", 192, 32);
    const cx = cv.getContext();
    const g = cx.createRadialGradient(96, 16, 4, 96, 16, 94);
    g.addColorStop(0, "rgba(0,0,0,.85)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    cx.fillStyle = g;
    cx.save(); cx.translate(96, 16); cx.scale(1, 32 / 192); cx.translate(-96, -16);
    cx.beginPath(); cx.arc(96, 16, 94, 0, Math.PI * 2); cx.fill(); cx.restore();
    cv.refresh();
  }
}

export { W, H };
