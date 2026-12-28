// Regressione v1.0.7: solo Akihabara sbloccata, un livello alla volta.
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { STAGES, isStageUnlocked, isStageHidden, visibleStageIndexes,
  unlockedStageIndexes, hasPlayableStage,
  resolveStageIdx, randomUnlockedStageIdx } from "../src/data.js";

const root = new URL("../", import.meta.url);
const read = p => readFileSync(new URL(p, root), "utf8");
let n = 0;
const check = (name, cond) => { assert.ok(cond, name); console.log("OK  " + name); n++; };

check("8 stage codificati: Old nascosta + nuova Akihabara slot + 6 bloccati", STAGES.length === 8);
check("Akihabara Old nascosta, bloccata, non giocabile, asset conservati",
  STAGES[0].id === "akihabara-old" && STAGES[0].name === "Akihabara Old" &&
  STAGES[0].hidden === true && STAGES[0].unlocked === false &&
  STAGES[0].playable === false && !!STAGES[0].file && !!STAGES[0].video);
check("nuova Akihabara slot visibile bloccato/in arrivo senza immagine",
  STAGES[1].id === "akihabara" && STAGES[1].name === "Akihabara" &&
  STAGES[1].hidden === false && STAGES[1].unlocked === false &&
  STAGES[1].comingSoon === true && STAGES[1].file === null && STAGES[1].video === null);
check("nessuno stage giocabile al momento",
  STAGES.every(st => st.unlocked === false) && !hasPlayableStage() &&
  JSON.stringify(unlockedStageIndexes()) === "[]");
check("StageSelect vede 7 stage e mai Akihabara Old",
  JSON.stringify(visibleStageIndexes()) === "[1,2,3,4,5,6,7]" && isStageHidden(0));
check("isStageUnlocked sempre false ora",
  STAGES.every((_, i) => !isStageUnlocked(i)) && !isStageUnlocked(-1) && !isStageUnlocked(undefined));
check("resolveStageIdx mai Old: sempre -1 senza stage giocabili",
  [0, 1, 2, 3, 4, 5, 6, 7, undefined, null, 99, "x", "akihabara", "akihabara-old"]
    .every(i => resolveStageIdx(i) === -1));
check("randomUnlockedStageIdx -1, mai Old/Arcade",
  [0, .25, .5, .99, 1].every(r => randomUnlockedStageIdx(() => r) === -1));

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
check("Versus risolve stage bloccato/nascosto senza fallback Old", menu.includes("resolveStageIdx(this.registry.get(\"stageIdx\"))"));
check("FightScene mai stage bloccato in partita",
  fight.includes("resolveStageIdx(this.registry.get(\"stageIdx\"))"));

console.log(`\n${n} TEST STAGE SUPERATI`);
