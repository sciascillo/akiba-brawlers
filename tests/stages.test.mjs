// Regressione v1.0.7: solo Akihabara sbloccata, un livello alla volta.
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { STAGES, isStageUnlocked, unlockedStageIndexes,
  resolveStageIdx, randomUnlockedStageIdx } from "../src/data.js";

const root = new URL("../", import.meta.url);
const read = p => readFileSync(new URL(p, root), "utf8");
let n = 0;
const check = (name, cond) => { assert.ok(cond, name); console.log("OK  " + name); n++; };

check("7 stage presenti", STAGES.length === 7);
check("solo Akihabara sbloccata",
  STAGES[0].id === "akihabara" && STAGES[0].unlocked === true &&
  STAGES.slice(1).every(st => st.unlocked === false));
check("isStageUnlocked", isStageUnlocked(0) && !isStageUnlocked(1) &&
  !isStageUnlocked(6) && !isStageUnlocked(-1) && !isStageUnlocked(undefined));
check("unlockedStageIndexes = [0]",
  JSON.stringify(unlockedStageIndexes()) === "[0]");
check("resolveStageIdx tiene Akihabara", resolveStageIdx(0) === 0);
check("resolveStageIdx blocca gli altri stage",
  [1, 2, 3, 4, 5, 6].every(i => resolveStageIdx(i) === 0));
check("resolveStageIdx input invalido -> Akihabara",
  resolveStageIdx(undefined) === 0 && resolveStageIdx(null) === 0 &&
  resolveStageIdx(99) === 0 && resolveStageIdx("x") === 0);
check("randomUnlockedStageIdx sempre Akihabara",
  [0, .25, .5, .99, 1].every(r => randomUnlockedStageIdx(() => r) === 0));

const menu = read("src/scenes/MenuScenes.js");
const fight = read("src/scenes/FightScene.js");
check("StageSelect mostra BLOCCATO con lucchetto",
  menu.includes("BLOCCATO • IN ARRIVO") && menu.includes("🔒"));
check("StageSelect conferma impossibile su bloccato",
  menu.includes("if (!isStageUnlocked(this.cursor)) { this.denied(); return; }"));
check("feedback denied presente", menu.includes("denied()") && menu.includes("lockMsg"));
check("niente stage casuale tra tutti (Arcade/menu)",
  !menu.includes("Math.random() * STAGES.length") &&
  (menu.match(/randomUnlockedStageIdx\(\)/g) || []).length >= 2);
check("Versus risolve stage bloccato", menu.includes("resolveStageIdx(this.registry.get(\"stageIdx\"))"));
check("FightScene mai stage bloccato in partita",
  fight.includes("resolveStageIdx(this.registry.get(\"stageIdx\"))"));

console.log(`\n${n} TEST STAGE SUPERATI`);
