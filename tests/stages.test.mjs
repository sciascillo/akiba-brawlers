// Regressione: Sensōji + Training Room sbloccati (v1.2.4).
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { STAGES, isStageUnlocked, isStageHidden, visibleStageIndexes,
  unlockedStageIndexes, hasPlayableStage,
  resolveStageIdx, randomUnlockedStageIdx,
  trainingStageIdx, stageIdxForMode } from "../src/data.js";

const root = new URL("../", import.meta.url);
const read = p => readFileSync(new URL(p, root), "utf8");
let n = 0;
const check = (name, cond) => { assert.ok(cond, name); console.log("OK  " + name); n++; };

check("9 stage codificati: Old nascosta + Akihabara slot + Sensōji + 5 bloccati + Training Room", STAGES.length === 9);
check("Akihabara Old nascosta, bloccata, non giocabile, asset conservati",
  STAGES[0].id === "akihabara-old" && STAGES[0].name === "Akihabara Old" &&
  STAGES[0].hidden === true && STAGES[0].unlocked === false &&
  STAGES[0].playable === false && !!STAGES[0].file && !!STAGES[0].video);
check("nuova Akihabara slot visibile bloccato/in arrivo senza immagine",
  STAGES[1].id === "akihabara" && STAGES[1].name === "Akihabara" &&
  STAGES[1].hidden === false && STAGES[1].unlocked === false &&
  STAGES[1].comingSoon === true && STAGES[1].file === null && STAGES[1].video === null);
check("Sensōji attivo: video/poster, tint neutro",
  STAGES[2].id === "sensoji" && STAGES[2].unlocked === true &&
  STAGES[2].playable === true &&
  STAGES[2].file === "assets/stages/sensoji-3d-poster.jpg" &&
  STAGES[2].video === "assets/stages/sensoji-3d-loop.mp4" &&
  STAGES[2].tint === 0xffffff && STAGES[2].frameScale === 1.05 &&
  STAGES[2].focusX === 1 && hasPlayableStage());
check("Training Room attiva e selezionabile: video/poster Francesco, tint neutro",
  STAGES[8].id === "training-room" && STAGES[8].name === "Training Room" &&
  STAGES[8].unlocked === true && STAGES[8].playable === true && !STAGES[8].hidden &&
  STAGES[8].file === "assets/stages/training-room-poster.jpg" &&
  STAGES[8].video === "assets/stages/training-room-loop.mp4" &&
  STAGES[8].tint === 0xffffff && trainingStageIdx() === 8 &&
  JSON.stringify(unlockedStageIndexes()) === "[2,8]" &&
  STAGES.filter(st => st.unlocked).map(st => st.id).join() === "sensoji,training-room");
check("StageSelect vede 8 stage (Training inclusa) e mai Akihabara Old",
  JSON.stringify(visibleStageIndexes()) === "[1,2,3,4,5,6,7,8]" && isStageHidden(0));
check("isStageUnlocked vero solo per Sensōji e Training Room",
  STAGES.every((_, i) => isStageUnlocked(i) === (i === 2 || i === 8)) &&
  !isStageUnlocked(-1) && !isStageUnlocked(undefined));
check("resolveStageIdx mai Old/bloccati: fallback Sensōji, Training valida",
  [0, 1, 3, 4, 5, 6, 7, undefined, null, 99, "x", "akihabara",
   "akihabara-old"].every(i => resolveStageIdx(i) === 2) &&
  resolveStageIdx(2) === 2 && resolveStageIdx(8) === 8 &&
  resolveStageIdx("sensoji") === 2 && resolveStageIdx("training-room") === 8);
check("randomUnlockedStageIdx solo Sensōji/Training Room, mai Old/bloccati",
  [0, .25, .49].every(r => randomUnlockedStageIdx(() => r) === 2) &&
  [.5, .75, .99, 1].every(r => randomUnlockedStageIdx(() => r) === 8));
check("Training forza Training Room, altre modalità rispettano la scelta",
  [0, 1, 2, 3, 8, undefined, "sensoji"].every(i => stageIdxForMode("training", i) === 8) &&
  stageIdxForMode("cpu", 8) === 8 && stageIdxForMode("cpu", 2) === 2 &&
  stageIdxForMode("arcade", 0) === 2 && stageIdxForMode("2p", 8) === 8);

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
check("Versus risolve stage bloccato/nascosto senza fallback Old", menu.includes("stageIdxForMode(this.registry.get(\"mode\")"));
check("FightScene mai stage bloccato in partita",
  fight.includes("stageIdxForMode(this.mode, this.registry.get(\"stageIdx\"))"));
check("menu senza messaggio nessuno-stage, Sensōji/Training selezionabili",
  !menu.includes("nessuno stage giocabile al momento") &&
  menu.includes("hasPlayableStage()"));
check("niente petali Sensōji duplicati a codice (sono nel video)",
  !fight.includes("this.petals") && !fight.includes('st.id === "sensoji"'));
check("Select Training salta StageSelect e va diretto a Versus",
  menu.includes('if (mode === "training")') &&
  menu.includes("stageIdxForMode(mode, this.registry.get(\"stageIdx\"))") &&
  menu.includes('this.scene.start("Versus")'));
check("Versus/Fight forzano Training Room in Training",
  menu.includes('stageIdxForMode(this.registry.get("mode")') &&
  fight.includes("stageIdxForMode(this.mode, this.registry.get(\"stageIdx\"))"));

console.log(`\n${n} TEST STAGE SUPERATI`);
