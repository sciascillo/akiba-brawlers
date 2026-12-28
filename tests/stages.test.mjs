// Regressione: un livello alla volta; ora solo Sensōji sbloccato (v1.2.3).
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { STAGES, isStageUnlocked, isStageHidden, visibleStageIndexes,
  unlockedStageIndexes, hasPlayableStage,
  resolveStageIdx, randomUnlockedStageIdx } from "../src/data.js";

const root = new URL("../", import.meta.url);
const read = p => readFileSync(new URL(p, root), "utf8");
let n = 0;
const check = (name, cond) => { assert.ok(cond, name); console.log("OK  " + name); n++; };

check("8 stage codificati: Old nascosta + Akihabara slot + Sensōji attivo + 5 bloccati", STAGES.length === 8);
check("Akihabara Old nascosta, bloccata, non giocabile, asset conservati",
  STAGES[0].id === "akihabara-old" && STAGES[0].name === "Akihabara Old" &&
  STAGES[0].hidden === true && STAGES[0].unlocked === false &&
  STAGES[0].playable === false && !!STAGES[0].file && !!STAGES[0].video);
check("nuova Akihabara slot visibile bloccato/in arrivo senza immagine",
  STAGES[1].id === "akihabara" && STAGES[1].name === "Akihabara" &&
  STAGES[1].hidden === false && STAGES[1].unlocked === false &&
  STAGES[1].comingSoon === true && STAGES[1].file === null && STAGES[1].video === null);
check("Sensōji attivo: unico sbloccato, video/poster nuovi, tint neutro",
  STAGES[2].id === "sensoji" && STAGES[2].unlocked === true &&
  STAGES[2].playable === true &&
  STAGES[2].file === "assets/stages/sensoji-3d-poster.jpg" &&
  STAGES[2].video === "assets/stages/sensoji-3d-loop.mp4" &&
  STAGES[2].tint === 0xffffff && STAGES[2].frameScale === 1.05 &&
  STAGES[2].focusX === 1 && hasPlayableStage() &&
  JSON.stringify(unlockedStageIndexes()) === "[2]" &&
  STAGES.filter(st => st.unlocked).map(st => st.id).join() === "sensoji");
check("StageSelect vede 7 stage e mai Akihabara Old",
  JSON.stringify(visibleStageIndexes()) === "[1,2,3,4,5,6,7]" && isStageHidden(0));
check("isStageUnlocked vero solo per Sensōji",
  STAGES.every((_, i) => isStageUnlocked(i) === (i === 2)) &&
  !isStageUnlocked(-1) && !isStageUnlocked(undefined));
check("resolveStageIdx mai Old/bloccati: sempre Sensōji",
  [0, 1, 2, 3, 4, 5, 6, 7, undefined, null, 99, "x", "akihabara",
   "akihabara-old", "sensoji"].every(i => resolveStageIdx(i) === 2));
check("randomUnlockedStageIdx sempre Sensōji (Arcade/random), mai Old",
  [0, .25, .5, .99, 1].every(r => randomUnlockedStageIdx(() => r) === 2));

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
check("menu senza messaggio nessuno-stage, Sensōji selezionabile",
  !menu.includes("nessuno stage giocabile al momento") &&
  menu.includes("hasPlayableStage()"));
check("niente petali Sensōji duplicati a codice (sono nel video)",
  !fight.includes("this.petals") && !fight.includes('st.id === "sensoji"'));

console.log(`\n${n} TEST STAGE SUPERATI`);
