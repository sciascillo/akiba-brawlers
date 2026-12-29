// Regressione cleanup: solo 4 stage nuovi, vecchi sfondi rimossi.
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

check("4 stage codificati: solo nuovi Akihabara + Sensōji + Odaiba + Training Room",
  STAGES.length === 4 && STAGES.map(st=>st.id).join() === "akihabara,sensoji,odaiba,training-room");
check("nuova Akihabara attiva: video/poster Francesco, tint neutro, niente comingSoon",
  STAGES[0].id === "akihabara" && STAGES[0].name === "Akihabara" &&
  STAGES[0].hidden === false && STAGES[0].unlocked === true &&
  STAGES[0].playable === true && !STAGES[0].comingSoon &&
  STAGES[0].file === "assets/stages/akihabara-new-poster.jpg" &&
  STAGES[0].video === "assets/stages/akihabara-new-loop.mp4" &&
  STAGES[0].tint === 0xffffff);
check("Sensōji attivo: video/poster, tint neutro",
  STAGES[1].id === "sensoji" && STAGES[1].unlocked === true &&
  STAGES[1].playable === true &&
  STAGES[1].file === "assets/stages/sensoji-3d-poster.jpg" &&
  STAGES[1].video === "assets/stages/sensoji-3d-loop.mp4" &&
  STAGES[1].tint === 0xffffff && STAGES[1].frameScale === 1.05 &&
  STAGES[1].focusX === 1 && hasPlayableStage());
check("Odaiba attiva: video/poster Ivanelle, tint neutro, focus centrato",
  STAGES[2].id === "odaiba" && STAGES[2].unlocked === true &&
  STAGES[2].playable === true && !STAGES[2].hidden &&
  STAGES[2].file === "assets/stages/odaiba-crowd-poster.jpg" &&
  STAGES[2].video === "assets/stages/odaiba-crowd-loop.mp4" &&
  STAGES[2].focusX === .5 && STAGES[2].tint === 0xffffff);
check("Training Room attiva e selezionabile: video/poster Francesco, tint neutro",
  STAGES[3].id === "training-room" && STAGES[3].name === "Training Room" &&
  STAGES[3].unlocked === true && STAGES[3].playable === true && !STAGES[3].hidden &&
  STAGES[3].file === "assets/stages/training-room-poster.jpg" &&
  STAGES[3].video === "assets/stages/training-room-loop.mp4" &&
  STAGES[3].tint === 0xffffff && trainingStageIdx() === 3 &&
  JSON.stringify(unlockedStageIndexes()) === "[0,1,2,3]" &&
  STAGES.filter(st => st.unlocked).map(st => st.id).join() === "akihabara,sensoji,odaiba,training-room");
check("StageSelect vede solo i 4 stage nuovi",
  JSON.stringify(visibleStageIndexes()) === "[0,1,2,3]" && !isStageHidden(0));
check("isStageUnlocked vero solo per Akihabara, Sensōji, Odaiba e Training Room",
  STAGES.every((_, i) => isStageUnlocked(i) === (i >= 0 && i <= 3)) &&
  !isStageUnlocked(-1) && !isStageUnlocked(undefined));
check("resolveStageIdx: id rimossi/invalidi -> Akihabara, id nuovi validi",
  [undefined, null, 99, "x", "akihabara-old", "dotonbori", "kabukicho", "denden", "mitaka"].every(i => resolveStageIdx(i) === 0) &&
  resolveStageIdx(0) === 0 && resolveStageIdx(1) === 1 && resolveStageIdx(2) === 2 && resolveStageIdx(3) === 3 &&
  resolveStageIdx("akihabara") === 0 && resolveStageIdx("sensoji") === 1 &&
  resolveStageIdx("odaiba") === 2 && resolveStageIdx("training-room") === 3);
check("randomUnlockedStageIdx solo i 4 stage nuovi",
  [0, .2, .24].every(r => randomUnlockedStageIdx(() => r) === 0) &&
  [.26, .4, .49].every(r => randomUnlockedStageIdx(() => r) === 1) &&
  [.51, .65, .74].every(r => randomUnlockedStageIdx(() => r) === 2) &&
  [.76, .9, .99, 1].every(r => randomUnlockedStageIdx(() => r) === 3));
check("Training forza Training Room, altre modalità rispettano la scelta",
  [0, 1, 2, 3, 8, undefined, "sensoji"].every(i => stageIdxForMode("training", i) === 3) &&
  stageIdxForMode("cpu", 3) === 3 && stageIdxForMode("cpu", 2) === 2 &&
  stageIdxForMode("cpu", 1) === 1 &&
  stageIdxForMode("arcade", 99) === 0 && stageIdxForMode("2p", 3) === 3);

const menu = read("src/scenes/MenuScenes.js");
const fight = read("src/scenes/FightScene.js");
check("StageSelect mostra BLOCCATO con lucchetto",
  menu.includes("BLOCCATO • IN ARRIVO") && menu.includes("🔒"));
check("StageSelect conferma impossibile su bloccato",
  menu.includes("if (!isStageUnlocked(this.cursor)) { this.denied(); return; }"));
check("feedback denied presente", menu.includes("denied()") && menu.includes("lockMsg"));
check("niente stage casuale tra tutti (Arcade/menu)",
  !menu.includes("Math.random() * STAGES.length") &&
  (menu.match(/randomUnlockedStageIdx\(\)/g) || []).length >= 1);
check("Versus risolve stage rimosso/invalido in sicurezza", menu.includes("stageIdxForMode(this.registry.get(\"mode\")"));
check("FightScene mai stage bloccato in partita",
  fight.includes("stageIdxForMode(this.mode, this.registry.get(\"stageIdx\"))"));
check("menu senza messaggio nessuno-stage, Akihabara/Sensōji/Odaiba/Training selezionabili",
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
