// Regressione bug grafici v1.0.7: occhi non stirati, barra boot visibile,
// glow a scala principale, ombra ancorata al suolo, annunci che svaniscono.
import assert from "node:assert";
import { readFileSync } from "node:fs";
const root = new URL("../", import.meta.url);
const read = p => readFileSync(new URL(p, root), "utf8");
let n = 0;
const check = (name, cond) => { assert.ok(cond, name); console.log("OK  " + name); n++; };
const boot = read("src/scenes/BootScene.js");
const fight = read("src/scenes/FightScene.js");
const menu = read("src/scenes/MenuScenes.js");
const index = read("index.html");

check("barra caricamento sopra il fondo", boot.includes("bar.setDepth(2)"));
check("frame cover occhi band/end registrati", boot.includes('"band"') && boot.includes('"end"'));
check("frame cover ritratti card registrato", boot.includes('por.add("card"'));
check("cut-in usa frame band", fight.includes('"eyes-" + f.c.id, "band"'));
check("MatchEnd usa frame end", menu.includes('"eyes-" + w.id, "end"'));
check("niente tint stage", !fight.includes("setTint(st.tint)"));
check("glow luci a scala principale", fight.includes("g.setScale(.65 + (i % 5) * .34)"));
check("ombra solo in aria ancorata al suolo",
  fight.includes("view.shadow.setVisible(air > 10)") && fight.includes("view.shadow.setPosition(0, air + 14)"));
check("stelle stordimento senza fillStar (assente in Phaser 3.60)", fight.includes("fillPoints(pts, true)") && !fight.includes("g.fillStar"));
check("annuncio testo svanisce", fight.includes("targets: this.announceText, alpha: 0"));
check("titolo campione con fit", menu.includes("winT.width > 1180"));
check("logo con vincolo altezza", menu.includes("196 / img.height"));
check("canvas non forzato 100%x100%", !index.includes("#game canvas{width:100%;height:100%"));
check("niente treno/TV/glow Akihabara disegnati a codice (video-sfondo)", !fight.includes("drawTrain") && !fight.includes("extra.tv") && !fight.includes("akibaGlows"));
check("Akihabara usa video-sfondo 3D in loop", fight.includes("akihabara-3d-loop") && fight.includes("vid.loop = true") && fight.includes("playStageVideo"));
check("maid inchino e ronda", fight.includes("bowAmount(t, m.phase"));
check("fallback poster sotto il video", fight.includes("this.stageVideo = null") && fight.includes("destroyStageVideo"));
console.log(`\n${n} TEST GRAFICA SUPERATI`);
