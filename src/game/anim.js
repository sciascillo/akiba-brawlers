// Helper di animazione puri (niente Phaser): easing, ping-pong, ciclo treno.
// Solo presentazione: non toccano gameplay/bilanciamento.
export const clamp01 = v => Math.max(0, Math.min(1, v));
// Smoothstep: partenza/arrivo morbidi, niente scatti agli estremi.
export const smoothstep = v => { const x = clamp01(v); return x * x * (3 - 2 * x); };
export const easeInOut = smoothstep;
export const lerp = (a, b, t) => a + (b - a) * t;
// Indice ping-pong continuo: 0,1,..,n-1,n-2,..,1,0 senza salto finale.
export function pingpongIndex(phase, n) {
  if (n <= 1) return 0;
  const period = 2 * (n - 1);
  let p = phase % period; if (p < 0) p += period;
  return Math.round(p <= n - 1 ? p : period - p);
}
// Respiro idle: sinusoide lenta; rate/amp diversi per personaggio.
export function breath(t, rate = 2.2, phase = 0) {
  return Math.sin(t * rate + phase) * .5 + Math.sin(t * rate * .5 + phase * 1.7) * .5;
}
// Ciclo treno Akihabara: stati -1=ponte vuoto, 0=entra, 1=pieno, 2=esce.
// Pausa sul ponte vuoto, poi dissolvenze smoothstep tra i frame veri:
// il treno attraversa e sparisce, mai un frame bloccato sullo sfondo.
export const TRAIN_CYCLE = 3.2 + 1.5 + 1.5 + .7 + 1.5 + 1.5; // 9.9s
const TRAIN_SEGS = [
  // [durata, da, a]  (da===a = hold)
  [3.2, -1, -1], [1.5, -1, 0], [1.5, 0, 1], [.7, 1, 1], [1.5, 1, 2], [1.5, 2, -1],
];
export function trainCrossfade(t) {
  let x = t % TRAIN_CYCLE; if (x < 0) x += TRAIN_CYCLE;
  for (const [dur, from, to] of TRAIN_SEGS) {
    if (x < dur) return { from, to, alpha: from === to ? 0 : smoothstep(x / dur) };
    x -= dur;
  }
  return { from: -1, to: -1, alpha: 0 };
}
// Interpolazione colore RGB (array [r,g,b]) per LED/insegne fluide.
export function lerpColor(c1, c2, t) {
  return c1.map((v, i) => Math.round(lerp(v, c2[i], clamp01(t))));
}
export const rgbToHex = ([r, g, b]) => (r << 16) | (g << 8) | b;

// Treno Akihabara vero: movimento continuo sul ponte, direzione alternata
// a ogni passaggio, pausa tra un passaggio e l'altro. Coordinate in px
// sorgente stage (1493x640): ponte visibile circa x 900..1400, treno
// lungo 640. x = bordo sinistro del treno.
export const TRAIN_PASS = 5.6, TRAIN_PAUSE = 6.5;
export const TRAIN_CYCLE2 = TRAIN_PASS + TRAIN_PAUSE;
export function trainMotion(t) {
  const cycle = Math.floor(t / TRAIN_CYCLE2);
  const x = t - cycle * TRAIN_CYCLE2;
  const dir = cycle % 2 === 0 ? -1 : 1; // primo passaggio: da destra a sinistra
  if (x >= TRAIN_PASS) return { visible: false, dir, x: 0, speed: 0, progress: 1 };
  const p = x / TRAIN_PASS;
  // Velocità quasi costante con attacco/freno morbidi agli estremi.
  const eased = p + Math.sin(p * Math.PI * 2) * .018;
  const from = dir < 0 ? 1420 : 260;   // fuori dal ponte, dietro gli edifici
  const to = dir < 0 ? 260 : 1420;
  return { visible: true, dir, progress: p,
    x: from + (to - from) * eased,
    speed: Math.abs(to - from) / TRAIN_PASS };
}
// Inchino maid: 0..1, entra/esce morbido una volta per ciclo.
export function bowAmount(t, phase = 0, cycle = 7.5) {
  const x = ((t + phase) % cycle + cycle) % cycle;
  if (x < 1.1) return smoothstep(x / 1.1);
  if (x < 2.0) return 1;
  if (x < 3.1) return 1 - smoothstep((x - 2.0) / 1.1);
  return 0;
}
