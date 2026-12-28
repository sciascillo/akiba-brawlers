// Audio: musiche e voci di Francesco (HTMLAudio) + effetti sintetizzati Web Audio.
//
// Regole anti-accavallamento (segnalazione Francesco, v1.0.9):
// - UNA sola musica alla volta: due "deck" HTMLAudio usati solo per il
//   crossfade tra una traccia e l'altra; a fade finito il deck vecchio
//   viene fermato e svuotato. Stessa traccia = nessun riavvio.
// - Voci annunciatore in CODA: mai due voci insieme (prima ogni clip aveva
//   il suo Audio e partivano sovrapposte: arcade + scegli-eroe, round +
//   fight, conferma + versus...). Duplicati in coda/in riproduzione ignorati.
// - SFX deduplicati per nome con intervallo minimo: cursore/conferma/denied
//   e colpi multipli nello stesso istante non si sommano.
// - Pausa/blur/scheda nascosta sospendono musica E voce; un tasto qualsiasi
//   NON riaccende la musica mentre il gioco è in pausa (audioInit non chiama
//   più resumeBgm a ogni keydown).
let AC = null, master = null, noiseBuf = null;
export const audioState = { muted: false, track: null, voice: null, suspended: false };

const BGM_VOLUME = .16;
const hasAudio = typeof Audio !== "undefined";
const decks = hasAudio ? [new Audio(), new Audio()] : [];
let activeDeck = 0;
let currentTrack = null;      // traccia desiderata (anche se in pausa/muto)
let gameSuspended = false;    // pausa di gioco (menu pausa / blur in fight)
let hiddenSuspended = false;  // scheda nascosta
let fadeTimer = null, fadeToken = 0;
for (const d of decks) { d.loop = true; d.preload = "metadata"; d.volume = 0; }

const canPlay = () => hasAudio && !audioState.muted && !gameSuspended && !hiddenSuspended;
function tryPlay(el) { try { if (el && el.paused) el.play()?.catch?.(() => {}); } catch (e) { /* audio mai bloccante */ } }

function fadeDeck(el, to, ms, token, onDone) {
  if (!el) return;
  const from = el.volume, t0 = Date.now();
  const step = () => {
    if (token !== fadeToken) return; // un fade più nuovo ha preso il posto
    const k = ms <= 0 ? 1 : Math.min(1, (Date.now() - t0) / ms);
    el.volume = Math.max(0, Math.min(1, from + (to - from) * k));
    if (k < 1) fadeTimer = setTimeout(step, 40);
    else if (onDone) onDone();
  };
  step();
}

export function playTrack(src) {
  if (!hasAudio || !src) return;
  if (src === currentTrack) { // stessa musica: mai riavviarla da capo
    if (canPlay()) tryPlay(decks[activeDeck]);
    return;
  }
  currentTrack = src;
  audioState.track = src;
  const token = ++fadeToken;
  if (fadeTimer) { clearTimeout(fadeTimer); fadeTimer = null; }
  const oldDeck = decks[activeDeck];
  activeDeck = 1 - activeDeck;
  const newDeck = decks[activeDeck];
  // I temi/musiche vivono nella root del repo (tema-*.mp3, musica*.mp3)
  // ma i percorsi storici puntano ad assets/: se il primo URL 404,
  // riprova senza prefisso invece di restare in silenzio.
  newDeck.onerror = () => {
    if (currentTrack === src && src.startsWith("assets/") &&
        !newDeck.dataset?.retried) {
      if (newDeck.dataset) newDeck.dataset.retried = "1";
      newDeck.src = src.slice("assets/".length);
      if (canPlay()) tryPlay(newDeck);
    }
  };
  if (newDeck.dataset) delete newDeck.dataset.retried;
  newDeck.src = src;
  newDeck.volume = 0;
  if (canPlay()) {
    tryPlay(newDeck);
    fadeDeck(newDeck, BGM_VOLUME, 650, token);
    fadeDeck(oldDeck, 0, 450, token, () => { oldDeck.pause(); oldDeck.removeAttribute("src"); oldDeck.load(); });
  } else {
    // In pausa/muto/scheda nascosta: prepara la traccia senza farla partire.
    oldDeck.pause(); oldDeck.removeAttribute("src"); oldDeck.load(); oldDeck.volume = 0;
    newDeck.volume = BGM_VOLUME;
  }
}

/** Sospende musica e voce (pausa di gioco). Riprende solo con resumeBgm. */
export function pauseBgm() {
  gameSuspended = true;
  audioState.suspended = true;
  fadeToken++; if (fadeTimer) { clearTimeout(fadeTimer); fadeTimer = null; }
  for (const d of decks) d.pause();
  if (currentVoiceEl && !currentVoiceEl.paused) currentVoiceEl.pause();
}
export function resumeBgm() {
  gameSuspended = false;
  audioState.suspended = hiddenSuspended;
  if (!canPlay()) return;
  const deck = decks[activeDeck];
  if (currentTrack && deck.src) { deck.volume = BGM_VOLUME; tryPlay(deck); }
  if (currentVoiceEl && currentVoiceEl.paused && !currentVoiceEl.ended) tryPlay(currentVoiceEl);
  else playNextVoice();
}

// Scheda nascosta/visibile: sospendi e riprendi senza toccare la pausa di gioco.
if (typeof document !== "undefined" && document.addEventListener) {
  document.addEventListener("visibilitychange", () => {
    hiddenSuspended = !!document.hidden;
    audioState.suspended = gameSuspended || hiddenSuspended;
    if (hiddenSuspended) {
      for (const d of decks) d.pause();
      if (currentVoiceEl && !currentVoiceEl.paused) currentVoiceEl.pause();
    } else if (!gameSuspended) resumeBgm();
  });
}

/* ---------- Voci annunciatore: una alla volta, in coda ---------- */
const VOICES = {};
const VOICE_NAMES = ["round1","round2","round3","fight","ko","tempo","versus","titolo","scegli-eroe","scegli-livello","arcade"];
// Voci create lazy alla prima richiesta: niente 11 richieste metadata
// in competizione col caricamento iniziale (v1.2.2).
function voiceEl(n) {
  if (!hasAudio || !VOICE_NAMES.includes(n)) return null;
  if (!VOICES[n]) { const a = new Audio(`assets/voci/${n}.mp3`); a.preload = "auto"; a.volume = .9; VOICES[n] = a; }
  return VOICES[n];
}
let currentVoiceName = null, currentVoiceEl = null;
const voiceQueue = [];
let voiceTimer = null;

function playNextVoice() {
  if (currentVoiceEl || !voiceQueue.length || !canPlay()) return;
  const n = voiceQueue.shift();
  const a = voiceEl(n);
  if (!a) { playNextVoice(); return; }
  currentVoiceName = n; currentVoiceEl = a;
  audioState.voice = n;
  a.onended = () => {
    if (currentVoiceEl === a) { currentVoiceEl = null; currentVoiceName = null; audioState.voice = null; }
    playNextVoice();
  };
  try { a.currentTime = 0; } catch (e) {}
  a.play().catch(() => {
    if (currentVoiceEl === a) { currentVoiceEl = null; currentVoiceName = null; audioState.voice = null; }
    playNextVoice();
  });
}

export function voice(n) {
  if (!VOICE_NAMES.includes(n) || audioState.muted) return;
  // Niente doppioni: stessa clip già in riproduzione o già in coda.
  if (n === currentVoiceName || voiceQueue.includes(n)) return;
  if (voiceQueue.length >= 2) voiceQueue.shift(); // coda corta: via la più vecchia
  voiceQueue.push(n);
  // Piccolo ritardo: la voce non parte sopra il click di conferma del menu.
  if (voiceTimer) clearTimeout(voiceTimer);
  voiceTimer = setTimeout(() => { voiceTimer = null; playNextVoice(); }, 140);
}

/** Ferma voce corrente e coda (uscita al menu, cambio contesto). */
export function stopVoices() {
  voiceQueue.length = 0;
  if (voiceTimer) { clearTimeout(voiceTimer); voiceTimer = null; }
  if (currentVoiceEl) {
    currentVoiceEl.onended = null;
    currentVoiceEl.pause();
    try { currentVoiceEl.currentTime = 0; } catch (e) {}
    currentVoiceEl = null; currentVoiceName = null; audioState.voice = null;
  }
}

export function audioInit() {
  // Sblocca Web Audio al primo gesto. NON riaccende la musica da solo:
  // se il gioco è in pausa deve restare in pausa finché non si riprende.
  if (AC) { if (AC.state === "suspended" && !gameSuspended && !hiddenSuspended) AC.resume(); }
  else {
    try {
      AC = new (window.AudioContext || window.webkitAudioContext)();
      master = AC.createGain(); master.gain.value = audioState.muted ? 0 : .5;
      const comp = AC.createDynamicsCompressor();
      master.connect(comp); comp.connect(AC.destination);
    } catch (e) {}
  }
  if (canPlay() && currentTrack) tryPlay(decks[activeDeck]);
}

export function toggleMute() {
  audioState.muted = !audioState.muted;
  for (const d of decks) d.muted = audioState.muted;
  if (master) master.gain.value = audioState.muted ? 0 : .5;
  if (audioState.muted) stopVoices(); // niente voci che finiscono da mute
  else if (!gameSuspended && !hiddenSuspended) resumeBgm(); // in pausa resta in pausa
  return audioState.muted;
}

/* ---------- SFX sintetizzati, deduplicati per nome ---------- */
const lastSfxAt = {};
function sfxGate(name, minMs) {
  const now = typeof performance !== "undefined" ? performance.now() : Date.now();
  if (now - (lastSfxAt[name] || -1e9) < minMs) return false;
  lastSfxAt[name] = now;
  return true;
}
function toneUnsafe(f, dur, type = "sine", vol = .2, slide = 0, delay = 0) {
  if (!AC || audioState.muted || gameSuspended || hiddenSuspended) return;
  const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime + delay;
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f + slide), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur);
}
function noiseUnsafe(dur, vol = .2, freq = 900) {
  if (!AC || audioState.muted || gameSuspended || hiddenSuspended) return;
  if (!noiseBuf) {
    noiseBuf = AC.createBuffer(1, AC.sampleRate, AC.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const src = AC.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
  const f = AC.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = freq;
  const g = AC.createGain();
  g.gain.setValueAtTime(vol, AC.currentTime);
  g.gain.exponentialRampToValueAtTime(.001, AC.currentTime + dur);
  src.connect(f); f.connect(g); g.connect(master);
  src.start(); src.stop(AC.currentTime + dur);
}
function tone(...args) { try { toneUnsafe(...args); } catch (e) { /* SFX mai bloccanti */ } }
function noise(...args) { try { noiseUnsafe(...args); } catch (e) { /* SFX mai bloccanti */ } }
export const sfx = {
  swing: () => { if (sfxGate("swing", 60)) noise(.12, .12, 1400); },
  swingHeavy: () => { if (sfxGate("swingHeavy", 60)) noise(.18, .16, 800); },
  hit: () => { if (sfxGate("hit", 45)) { noise(.12, .3, 1100); tone(140, .12, "triangle", .3, -70); } },
  kick: () => { if (sfxGate("kick", 45)) { noise(.17, .36, 900); tone(105, .2, "triangle", .4, -58); } },
  sweep: () => { if (sfxGate("sweep", 45)) { noise(.2, .3, 650); tone(88, .24, "triangle", .34, -45); } },
  block: () => { if (sfxGate("block", 60)) { tone(320, .08, "square", .12, -80); noise(.06, .12, 2400); } },
  parry: () => { if (sfxGate("parry", 120)) { tone(880, .22, "sine", .25, 660); tone(1320, .3, "sine", .15, 440); } },
  special: () => { if (sfxGate("special", 120)) { tone(520, .3, "sawtooth", .1, 640); noise(.28, .1, 2200); } },
  super: () => { if (sfxGate("super", 200)) { tone(220, .6, "sawtooth", .16, 880); noise(.5, .14, 1600); } },
  jump: () => { if (sfxGate("jump", 80)) tone(300, .14, "sine", .08, 240); },
  ko: () => { if (sfxGate("ko", 400)) { noise(.65, .42, 700); tone(68, .75, "triangle", .42, -34); } },
  select: () => { if (sfxGate("select", 70)) tone(880, .07, "square", .07, 180); },
  // Seconda nota schedulata su Web Audio (niente setTimeout che spara
  // nella scena successiva) e gate lungo: una conferma = un suono.
  confirm: () => { if (sfxGate("confirm", 280)) { tone(660, .09, "square", .09); tone(990, .15, "square", .1, 0, .08); } },
  back: () => { if (sfxGate("back", 180)) tone(440, .09, "square", .08, -160); },
};
