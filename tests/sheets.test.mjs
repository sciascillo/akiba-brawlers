// Sheet complete per personaggio + anti-lampeggiamento + niente READY.
// Verifica: 31 animazioni dedicate per tutti (walkback/super/dizzy/ko/combo),
// atlas generati coerenti con data.js, fallback legacy, facing con isteresi.
import assert from "node:assert";
import { readFileSync, existsSync, statSync } from "node:fs";
import { CHARS, ATK, ANIM_SEQUENCES, ANIM_ALIAS } from "../src/data.js";
import { Match, FACING_HYSTERESIS_PX } from "../src/game/match.js";
import { emptyInput } from "../src/input.js";

const root = new URL("../", import.meta.url);
const read = p => readFileSync(new URL(p, root), "utf8");
let n = 0;
const check = (name, cond) => { assert.ok(cond, name); console.log("OK  " + name); n++; };

const REQUIRED = ["idle","walk","walkback","jump","crouch","land","dash","backdash",
  "punch","punch2","punch3","cpunch","cpunch2","kick","kick2","finisher","sweep",
  "lowfinisher","dashkick","retreatpunch","airpunch","airkick","throw","special",
  "super","block","hurt","dizzy","ko","win","taunt"];
check("31 animazioni richieste presenti", REQUIRED.length === 31 &&
  REQUIRED.every(a => Array.isArray(ANIM_SEQUENCES[a]) && ANIM_SEQUENCES[a].length >= 1));
check("ogni attacco ATK ha sequenza dedicata (niente alias)",
  Object.keys(ATK).every(k => ANIM_SEQUENCES[k]) && Object.keys(ANIM_ALIAS).length === 0);
check("walkback distinta da walk, super distinta da special, win distinta da taunt",
  ANIM_SEQUENCES.walkback.join() !== ANIM_SEQUENCES.walk.join() &&
  ANIM_SEQUENCES.super.join() !== ANIM_SEQUENCES.special.join() &&
  ANIM_SEQUENCES.win.join() !== ANIM_SEQUENCES.taunt.join());
check("combo con sequenze proprie",
  ["punch2","punch3","cpunch2","kick2","finisher","lowfinisher","dashkick",
   "retreatpunch","airpunch","airkick","throw"].every(a =>
    ANIM_SEQUENCES[a].length >= 3 && ANIM_SEQUENCES[a][0].startsWith(a + "_")));
check("jump salita/apice/discesa, ko caduta 3 tempi, dizzy oscillazione",
  ANIM_SEQUENCES.jump.length === 5 && ANIM_SEQUENCES.ko.length === 5 &&
  ANIM_SEQUENCES.dizzy.length === 6);
const totalFrames = Object.values(ANIM_SEQUENCES).reduce((s, a) => s + a.length, 0);
check("180 frame per personaggio", totalFrames === 180);

for (const c of CHARS) {
  check(`${c.id}: anim semantiche + fallback legacy`, c.anim === ANIM_SEQUENCES &&
    c.animLegacy && Array.isArray(c.animLegacy.idle));
  for (const suffix of ["", "-mirror"]) {
    const webp = new URL(`assets/sheets/${c.id}${suffix}.webp`, root);
    const atlas = JSON.parse(read(`assets/sheets/${c.id}${suffix}.json`));
    check(`${c.id}${suffix}: sheet webp presente e non vuota`,
      existsSync(webp) && statSync(webp).size > 100000 &&
      readFileSync(webp).subarray(0, 4).toString() === "RIFF");
    check(`${c.id}${suffix}: atlas con tutti i 180 frame semantici`,
      Object.keys(atlas).length === totalFrames &&
      Object.values(ANIM_SEQUENCES).flat().every(name => Array.isArray(atlas[name])));
    check(`${c.id}${suffix}: frame validi (dimensioni, ancora piedi ax, bounds)`,
      Object.values(atlas).every(([x, y, w, h, ax]) =>
        x >= 0 && y >= 0 && w >= 40 && h >= 40 && w <= 280 && h <= 220 &&
        ax >= 0 && ax <= w && x + w <= 2048 && y + h <= 4096));
    // KO a terra: frame finale largo e basso per tutti (prima era vuoto
    // per Bass/Zechs/Momo/Enigmimmo e si ruotava hurt).
    const ko = atlas.ko_4;
    check(`${c.id}${suffix}: ko_4 a terra (largo, basso)`, ko[2] > ko[3] * 1.2 && ko[3] < 130);
    check(`${c.id}${suffix}: super amplificata rispetto a special`,
      Math.max(...ANIM_SEQUENCES.super.map(n => atlas[n][3])) > Math.max(...ANIM_SEQUENCES.special.map(n => atlas[n][3])));
  }
}

const boot = read("src/scenes/BootScene.js");
const loader = read("src/loader.js");
const fight = read("src/scenes/FightScene.js");
const matchSrc = read("src/game/match.js");
check("sheet+atlas lazy per lottatori scelti, mirror solo mirror match",
  loader.includes('queueImage(scene, "sheet-" + c.id + suffix') &&
  loader.includes("picks[0] === picks[1]") && !boot.includes("assets/sheets"));
check("frame semantici registrati, fallback legacy solo su errore sheet",
  loader.includes('tex.add(name, 0, x, y, w, h)') &&
  loader.includes('file.key.startsWith("sheet-")') && loader.includes("queueLegacy"));
check("Fight usa sheet con fallback legacy se manca",
  fight.includes("sheetFor(f, mirror)") && fight.includes("legacyFrameFor(f)") &&
  fight.includes('"__MISSING"'));
check("frameFor: walkback/super/dizzy/ko/win/taunt/dash dedicati",
  ["A.walkback[", "A.dizzy[", "A.ko[", "A.win[", "A.taunt[", "A.backdash",
   "A.jump[0]", "A.jump[4]", "A.land["].every(s => fight.includes(s)));
check("niente rotazione hurt per KO nelle nuove sheet",
  fight.includes("if (!sheet && f.c.id !== \"sciascillo\")"));
check("depth lottatori fissa per lato (niente z-order oscillante)",
  fight.includes("setDepth(20 + side)") && !fight.includes("view.root.setDepth"));
check("glow con isteresi di visibilita'",
  fight.includes("glowTarget > 0 || view.glow.alpha > .02"));
check("build_sheets.py riproducibile presente",
  existsSync(new URL("tools/build_sheets.py", root)) &&
  read("tools/build_sheets.py").includes("SEQUENCES"));
check("build_sheets stabilizza le ancore (centroide costante, v1.3.2-alpha)",
  read("tools/build_sheets.py").includes("stabilize_anchors") &&
  read("tools/build_sheets.py").includes("STABILIZE_ANIMS"));
// Ancore stabilizzate negli atlas: ax Zechs walk/walkback corretti
// (prima escursione centroide 14-17px sheet: "si gira" indietreggiando).
{
  const zechs = JSON.parse(read("assets/sheets/zechs.json"));
  const axOk = anim => ANIM_SEQUENCES[anim].every(nm => {
    const f = zechs[nm]; return f[4] >= 0 && f[4] <= f[2]; });
  check("Zechs walk ax stabilizzati", axOk("walk"));
  check("Zechs walkback ax stabilizzati", axOk("walkback"));
  const momo = JSON.parse(read("assets/sheets/momo.json"));
  check("Momo walkback ax stabilizzati (niente alternanza centroide)",
    ANIM_SEQUENCES.walkback.every(nm => momo[nm][4] >= 40 && momo[nm][4] <= momo[nm][2]));
}

/* Niente READY: intro ROUND -> FIGHT! diretto, audio coerente. */
check("niente READY in match/fight/boot",
  !matchSrc.includes('"READY"') && !fight.includes("hud-ready") &&
  !loader.includes('"ready"') && !fight.includes('"READY"'));
{
  const announced = [];
  const m = new Match({ mode: "cpu", difficulty: "normale", chosen: [0, 1],
    hooks: { announce: txt => announced.push(txt) } });
  m.startRound();
  for (let t = 0; t < 1.2; t += 1 / 60) m.step(1 / 60, [emptyInput(), emptyInput()]);
  check("intro annuncia ROUND 1 poi FIGHT! (mai READY)",
    announced.join("|") === "ROUND 1|FIGHT!" && m.phase === "fight");
}

/* Anti-lampeggiamento: facing con isteresi, niente oscillazione. */
function freshMatch() {
  const m = new Match({ mode: "2p", difficulty: "normale", chosen: [0, 1], hooks: {} });
  m.startRound();
  for (let t = 0; t < 1.2; t += 1 / 60) m.step(1 / 60, [emptyInput(), emptyInput()]);
  assert.equal(m.phase, "fight");
  return m;
}
{
  // Avversario che oscilla incrociando il lottatore entro l'isteresi:
  // il facing non deve mai flippare (prima flippava a ogni frame).
  const m = freshMatch();
  const [a, b] = m.fighters;
  let flips = 0, prev = a.facing;
  for (let i = 0; i < 240; i++) {
    a.x = 640; a.y = 628; a.vx = 0; a.vy = 0;
    b.x = 640 + (i % 2 ? -12 : 12); b.y = 628; b.vx = 0; b.vy = 0;
    m.step(1 / 60, [emptyInput(), emptyInput()]);
    if (a.facing !== prev) { flips++; prev = a.facing; }
  }
  check("facing stabile con avversario sovrapposto/incrociato", flips === 0 && a.facing === 1);
}
{
  // Oltre la soglia si gira una volta sola, poi resta stabile.
  const m = freshMatch();
  const [a, b] = m.fighters;
  a.x = 640; b.x = 640 - FACING_HYSTERESIS_PX - 60;
  let flips = 0, prev = a.facing;
  for (let i = 0; i < 120; i++) {
    a.x = 640; b.x = 640 - FACING_HYSTERESIS_PX - 60;
    m.step(1 / 60, [emptyInput(), emptyInput()]);
    if (a.facing !== prev) { flips++; prev = a.facing; }
  }
  check("facing gira una volta oltre la soglia di isteresi", flips === 1 && a.facing === -1);
}
{
  // Cross-up in aria: avversario passato dall'altro lato, niente flip
  // finche' non atterra; a terra gira una volta sola.
  const m = freshMatch();
  const [a, b] = m.fighters;
  for (let i = 0; i < 20; i++) {
    a.x = 760; a.y = 380; a.vy = -200; a.vx = 0; b.x = 500; b.y = 628;
    m.step(1 / 60, [emptyInput(), emptyInput()]);
  }
  check("niente flip facing in aria (cross-up)", a.facing === 1);
  let flips = 0, prev = a.facing;
  for (let i = 0; i < 30; i++) {
    a.x = 760; a.y = 628; a.vy = 0; b.x = 500;
    m.step(1 / 60, [emptyInput(), emptyInput()]);
    if (a.facing !== prev) { flips++; prev = a.facing; }
  }
  check("facing gira una volta dopo l'atterraggio", flips === 1 && a.facing === -1);
}
{
  // Avvicinamento reale camminando l'uno verso l'altro fino a contatto:
  // facing coerenti, nessuna oscillazione.
  const m = freshMatch();
  const [a, b] = m.fighters;
  a.x = 420; b.x = 860;
  const right = { ...emptyInput(), right: true };
  const left = { ...emptyInput(), left: true };
  let flips = 0, prev = [a.facing, b.facing];
  for (let i = 0; i < 240; i++) {
    m.step(1 / 60, [right, left]);
    if (a.facing !== prev[0] || b.facing !== prev[1]) flips++;
    prev = [a.facing, b.facing];
  }
  check("avvicinamento fino a contatto senza flip facing",
    flips === 0 && a.facing === 1 && b.facing === -1 && Math.abs(b.x - a.x) >= 100);
}

console.log(`\n${n} TEST SHEET/FLICKER/READY SUPERATI`);
