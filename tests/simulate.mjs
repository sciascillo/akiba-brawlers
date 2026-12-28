// Simulazione headless della logica Match (niente Phaser, niente DOM).
import assert from "node:assert";
import { Match } from "../src/game/match.js";
import { aiInput } from "../src/game/ai.js";
import { emptyInput } from "../src/input.js";

let n = 0;
const check = (name, cond) => { assert.ok(cond, name); console.log("OK  " + name); n++; };
const DT = 1 / 60;
function run(match, seconds, inputFn) {
  let result = null;
  for (let t = 0; t < seconds; t += DT) {
    result = match.step(DT, inputFn(match, t)) || result;
    for (const f of match.fighters)
      assert.ok(Number.isFinite(f.x) && Number.isFinite(f.y) && Number.isFinite(f.hp), "NaN in fighter");
  }
  return result;
}
const idle = () => [emptyInput(), emptyInput()];
function fresh(mode = "cpu", chosen = [0, 1]) {
  const m = new Match({ mode, difficulty: "normale", chosen, hooks: {} });
  m.startRound();
  run(m, 1.2, idle); // intro -> fight
  assert.equal(m.phase, "fight");
  return m;
}
function press(inp, action) { const o = { ...emptyInput(), ...inp }; o[action + "P"] = true; return o; }

// Avvio e pugno a segno
{
  const m = fresh();
  m.fighters[0].x = 500; m.fighters[1].x = 640;
  const hp0 = m.fighters[1].hp;
  run(m, .1, () => [press({}, "punch"), emptyInput()]);
  run(m, .6, idle);
  check("pugno colpisce", m.fighters[1].hp < hp0);
}
// Combo bufferizzata F-F-G
{
  const m = fresh();
  m.fighters[0].x = 500; m.fighters[1].x = 630;
  const hp0 = m.fighters[1].hp;
  let t = 0;
  run(m, 1.6, () => {
    t += DT;
    const inp = emptyInput();
    if (Math.abs(t - DT) < 1e-9) inp.punchP = true;
    if (Math.abs(t - .22) < DT / 2) inp.punchP = true;
    if (Math.abs(t - .45) < DT / 2) inp.kickP = true;
    inp.right = true;
    return [inp, emptyInput()];
  });
  const dmg = hp0 - m.fighters[1].hp;
  check(`combo F-F-G bufferizzata (${dmg} danni)`, dmg >= 15);
}
// Avanti+calcio = calcio normale, dash+calcio = dashkick
{
  const m = fresh();
  m.fighters[0].x = 400; m.fighters[1].x = 900;
  run(m, .05, () => [{ ...emptyInput(), right: true, kickP: true }, emptyInput()]);
  check("avanti+calcio normale", m.fighters[0].attack === "kick");
  const m2 = fresh();
  m2.fighters[0].x = 400; m2.fighters[1].x = 900;
  run(m2, .05, () => [{ ...emptyInput(), right: true, dashP: true }, emptyInput()]);
  run(m2, .05, () => [press({}, "kick"), emptyInput()]);
  check("dash+calcio = dashkick", m2.fighters[0].attack === "dashkick");
}
// Presa e presa spezzata
{
  const m = fresh();
  m.fighters[0].x = 500; m.fighters[1].x = 620;
  const hp0 = m.fighters[1].hp;
  run(m, .1, () => [press({}, "throw"), emptyInput()]);
  run(m, .8, idle);
  check("presa colpisce", m.fighters[1].hp < hp0);
  const m2 = fresh();
  m2.fighters[0].x = 500; m2.fighters[1].x = 620;
  const hp1 = m2.fighters[1].hp;
  run(m2, .1, () => [press({}, "throw"), press({}, "throw")]);
  run(m2, .8, idle);
  check("presa spezzata col tempismo", m2.fighters[1].hp === hp1);
}
// Parata tenuta: solo chip, niente KO
{
  const m = fresh();
  m.fighters[0].x = 500; m.fighters[1].x = 640;
  m.fighters[1].hp = 3;
  run(m, .1, () => [press({}, "kick"), { ...emptyInput(), left: false, right: true }]);
  run(m, .8, () => [emptyInput(), { ...emptyInput(), right: true }]);
  check("chip in parata non uccide", m.fighters[1].hp >= 1 && m.phase === "fight");
}
// Super sciascillo ~32 danni
{
  const m = fresh("cpu", [0, 1]);
  m.fighters[0].x = 300; m.fighters[1].x = 760;
  m.fighters[0].energy = 100; m.fighters[1].hp = 96;
  run(m, .1, () => [press({}, "super"), emptyInput()]);
  run(m, 2.2, idle);
  const dmg = 96 - m.fighters[1].hp;
  check(`super sciascillo bilanciata (${dmg} danni)`, dmg >= 20 && dmg <= 40);
}
// Speciale Momo: carro 1 colpo
{
  const m = fresh("cpu", [3, 1]);
  m.fighters[0].x = 300; m.fighters[1].x = 820;
  m.fighters[0].energy = 100;
  run(m, .1, () => [press({}, "special"), emptyInput()]);
  run(m, 3, idle);
  check("speciale Momo colpisce", m.fighters[1].hp < 96);
}
// Allenamento: niente KO
{
  const m = fresh("training", [0, 1]);
  m.fighters[0].x = 500; m.fighters[1].x = 630;
  m.fighters[1].hp = 2;
  run(m, .1, () => [press({}, "kick"), emptyInput()]);
  run(m, 1, idle);
  check("allenamento senza KO", m.phase === "fight" && m.fighters[1].hp >= 1);
}
// CPU Normale contro parata tenuta: nessun KO in 20 s
{
  const m = fresh("cpu", [0, 1]);
  run(m, 20, (mm) => [{ ...emptyInput(), left: true },
    aiInput(mm.fighters[1], mm.fighters[0], DT, "normale", mm.projectiles)]);
  check(`CPU Normale vs parata tenuta (hp ${Math.round(m.fighters[0].hp)})`,
    m.fighters[0].hp > 0 && m.phase === "fight");
}
// CPU vs CPU 45 s senza NaN e con progresso
{
  const m = fresh("cpucpu", [2, 4]);
  run(m, 45, (mm) => [
    aiInput(mm.fighters[0], mm.fighters[1], DT, "normale", mm.projectiles),
    aiInput(mm.fighters[1], mm.fighters[0], DT, "normale", mm.projectiles)]);
  check("CPU vs CPU 45s stabile", m.fighters.every(f => Number.isFinite(f.hp)));
}

console.log(`\n${n} TEST SIMULAZIONE SUPERATI`);
