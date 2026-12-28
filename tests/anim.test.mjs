// Test helper animazione puri.
import assert from "node:assert";
import { smoothstep, pingpongIndex, breath, trainCrossfade, TRAIN_CYCLE, trainMotion, TRAIN_PASS, bowAmount, lerpColor } from "../src/game/anim.js";
let n = 0;
const check = (name, cond) => { assert.ok(cond, name); console.log("OK  " + name); n++; };

check("smoothstep estremi e centro", smoothstep(0) === 0 && smoothstep(1) === 1 && Math.abs(smoothstep(.5) - .5) < 1e-9);
check("smoothstep monotona", [0,.2,.4,.6,.8,1].every((v,i,a)=>i===0||smoothstep(v)>smoothstep(a[i-1])));
check("pingpong senza salto finale", [0,1,2,3,4,5,6].map(p=>pingpongIndex(p,4)).join() === "0,1,2,3,2,1,0");
check("pingpong n=1", pingpongIndex(7,1) === 0);
check("respiro limitato e continuo", Math.abs(breath(1.3)) <= 1 && Math.abs(breath(2.001)-breath(2)) < .01);
// Treno: pausa vuoto, entra, pieno, esce, torna vuoto; alpha sempre 0..1.
check("treno pausa ponte vuoto", trainCrossfade(1).from === -1 && trainCrossfade(1).to === -1);
check("treno entra in dissolvenza", trainCrossfade(3.2 + .75).from === -1 && trainCrossfade(3.2 + .75).to === 0
  && Math.abs(trainCrossfade(3.2 + .75).alpha - .5) < .01);
check("treno pieno", trainCrossfade(3.2 + 1.5 + 1.5 + .3).from === 1);
check("treno esce verso vuoto", trainCrossfade(TRAIN_CYCLE - .75).from === 2 && trainCrossfade(TRAIN_CYCLE - .75).to === -1);
let okAlpha = true, prev = null, maxJump = 0;
for (let t = 0; t < TRAIN_CYCLE; t += 1/60) {
  const s = trainCrossfade(t);
  if (s.alpha < 0 || s.alpha > 1) okAlpha = false;
  if (prev && s.from === prev.from && s.to === prev.to) maxJump = Math.max(maxJump, Math.abs(s.alpha - prev.alpha));
  prev = s;
}
check("treno alpha 0..1 e senza scatti per frame", okAlpha && maxJump < .03);
check("treno vero si muove continuo", (() => {
  let prev = null, maxJump = 0, moved = 0;
  for (let t = 0; t < TRAIN_PASS; t += 1/60) {
    const m = trainMotion(t);
    if (!m.visible) return false;
    if (prev !== null) { maxJump = Math.max(maxJump, Math.abs(m.x - prev)); moved += Math.abs(m.x - prev); }
    prev = m.x;
  }
  return moved > 1000 && maxJump < 8;
})());
check("treno pausa e direzione alternata",
  !trainMotion(TRAIN_PASS + 1).visible && trainMotion(0).dir === -1
  && trainMotion(TRAIN_PASS + 6.5).dir === 1);
check("inchino maid morbido", bowAmount(0) === 0 && bowAmount(1.5) === 1 && bowAmount(4) === 0);
check("lerpColor", lerpColor([0,0,0],[255,100,50],.5).join() === "128,50,25");
console.log(`\n${n} TEST ANIMAZIONE SUPERATI`);
