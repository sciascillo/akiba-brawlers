// Helper di animazione puri (niente Phaser): easing e ping-pong.
// Solo presentazione: non toccano gameplay/bilanciamento.
export const clamp01 = v => Math.max(0, Math.min(1, v));
// Smoothstep: partenza/arrivo morbidi, niente scatti agli estremi.
export const smoothstep = v => { const x = clamp01(v); return x * x * (3 - 2 * x); };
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
