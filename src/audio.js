// Audio: musiche e voci di Francesco (HTMLAudio) + effetti sintetizzati Web Audio.
let AC = null, master = null, noiseBuf = null;
export const audioState = { muted: false };

const bgm = typeof Audio !== "undefined" ? new Audio("assets/musica.mp3") : null;
let currentTrack = "assets/musica.mp3";
if (bgm) { bgm.loop = true; bgm.preload = "metadata"; bgm.volume = .18; }

export function playTrack(src) {
  if (!bgm) return;
  if (currentTrack !== src) { currentTrack = src; bgm.src = src; }
  if (!audioState.muted && bgm.paused) bgm.play().catch(() => {});
}
export function pauseBgm() { if (bgm && !bgm.paused) bgm.pause(); }
export function resumeBgm() { if (bgm && !audioState.muted && bgm.paused) bgm.play().catch(() => {}); }

const VOICES = {};
["round1","round2","round3","fight","ko","tempo","versus","titolo","scegli-eroe","scegli-livello","arcade"].forEach(n => {
  if (typeof Audio !== "undefined") { const a = new Audio(`assets/voci/${n}.mp3`); a.preload = "metadata"; VOICES[n] = a; }
});
export function voice(n) {
  const a = VOICES[n];
  if (!a || audioState.muted) return;
  try { a.currentTime = 0; a.play().catch(() => {}); } catch (e) {}
}

export function audioInit() {
  resumeBgm();
  if (AC) { if (AC.state === "suspended") AC.resume(); return; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    master = AC.createGain(); master.gain.value = audioState.muted ? 0 : .5;
    const comp = AC.createDynamicsCompressor();
    master.connect(comp); comp.connect(AC.destination);
  } catch (e) {}
}
export function toggleMute() {
  audioState.muted = !audioState.muted;
  if (bgm) bgm.muted = audioState.muted;
  if (master) master.gain.value = audioState.muted ? 0 : .5;
  if (!audioState.muted) resumeBgm();
  return audioState.muted;
}

function tone(f, dur, type = "sine", vol = .2, slide = 0) {
  if (!AC || audioState.muted) return;
  const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime;
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f + slide), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur);
}
function noise(dur, vol = .2, freq = 900) {
  if (!AC || audioState.muted) return;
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
export const sfx = {
  swing: () => noise(.12, .12, 1400),
  swingHeavy: () => noise(.18, .16, 800),
  hit: () => { noise(.12, .3, 1100); tone(140, .12, "triangle", .3, -70); },
  kick: () => { noise(.17, .36, 900); tone(105, .2, "triangle", .4, -58); },
  sweep: () => { noise(.2, .3, 650); tone(88, .24, "triangle", .34, -45); },
  block: () => { tone(320, .08, "square", .12, -80); noise(.06, .12, 2400); },
  parry: () => { tone(880, .22, "sine", .25, 660); tone(1320, .3, "sine", .15, 440); },
  special: () => { tone(520, .3, "sawtooth", .1, 640); noise(.28, .1, 2200); },
  super: () => { tone(220, .6, "sawtooth", .16, 880); noise(.5, .14, 1600); },
  jump: () => tone(300, .14, "sine", .08, 240),
  ko: () => { noise(.65, .42, 700); tone(68, .75, "triangle", .42, -34); },
  select: () => tone(880, .07, "square", .07, 180),
  confirm: () => { tone(660, .09, "square", .09); setTimeout(() => tone(990, .15, "square", .1), 80); },
  back: () => tone(440, .09, "square", .08, -160),
};
