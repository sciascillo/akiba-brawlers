// Regressione bug grafici: occhi solo vincitore, barra boot visibile,
// glow a scala principale, ombra ancorata al suolo, annunci che svaniscono.
import assert from "node:assert";
import { readFileSync } from "node:fs";
const root = new URL("../", import.meta.url);
const read = p => readFileSync(new URL(p, root), "utf8");
let n = 0;
const check = (name, cond) => { assert.ok(cond, name); console.log("OK  " + name); n++; };
const boot = read("src/scenes/BootScene.js");
const loader = read("src/loader.js");
const fight = read("src/scenes/FightScene.js");
const menu = read("src/scenes/MenuScenes.js");
const match = read("src/game/match.js");
const index = read("index.html");

check("barra caricamento sopra il fondo", boot.includes("bar.setDepth(2)"));
check("frame cover occhi solo end registrato", loader.includes('eyes.add("end"') && !loader.includes('"band"'));
check("frame cover ritratti card registrato", loader.includes('por.add("card"'));
check("niente occhi/cut-in in Fight speciale/super",
  !fight.includes('"eyes-"') && !/cutin/i.test(fight) && !/cutin/i.test(match));
check("speciale/super mostrano fascia col nome mossa",
  match.includes('this.fx("specialBanner", f, kind === "super")') &&
  fight.includes("showSpecialBanner(f, isSuper)") &&
  fight.includes("(isSuper ? f.c.super : f.c.special)"));
check("fascia speciale pulisce tween banner e figli",
  fight.includes("this.tweens.killTweensOf(banner)") &&
  fight.includes("for (const child of banner.list) this.tweens.killTweensOf(child)"));
check("MatchEnd occhi vincitore sopra VINCE",
  menu.includes('"eyes-" + w.id, "end"') &&
  menu.indexOf('"eyes-" + w.id, "end"') < menu.indexOf("VINCE!"));
check("niente tint stage", !fight.includes("setTint(st.tint)"));
check("niente glow/NPC a codice sugli stage video", !fight.includes("this.lights") && !fight.includes("this.maids") && !fight.includes("this.lanterns"));
check("ombra a terra sempre, ancorata al suolo",
  fight.includes("view.shadow.setVisible(true)") && fight.includes("view.shadow.setPosition(contactX, air + 2)") && fight.includes("contactLift") && fight.includes("setDepth(18)"));
check("suole ancorate: niente bob negativo a terra",
  fight.includes("const footY = grounded ? Math.max(0, bobY) + contactLift : bobY") &&
  !fight.includes("bobY = -Math.abs(Math.sin(f.walkPhase"));
check("stelle stordimento senza fillStar (assente in Phaser 3.60)", fight.includes("fillPoints(pts, true)") && !fight.includes("g.fillStar"));
check("annuncio testo svanisce", fight.includes("targets: this.announceText, alpha: 0"));
check("titolo campione con fit", menu.includes("winT.width > 1180"));
check("logo title animato con vincolo altezza", menu.includes("214 / 434") &&
  menu.includes('"logo-brawlers"') && menu.includes("Back.easeOut") &&
  loader.includes("assets/menu/logo-brawlers.webp"));
check("canvas non forzato 100%x100%", !index.includes("#game canvas{width:100%;height:100%"));
check("niente treno/TV/glow Akihabara disegnati a codice (video-sfondo)", !fight.includes("drawTrain") && !fight.includes("extra.tv") && !fight.includes("akibaGlows"));
check("Akihabara usa video-sfondo 3D in loop", fight.includes("st.video") && fight.includes("pendingStageVideo") && fight.includes("vid.loop = true") && fight.includes("playStageVideo"));
check("niente maid/NPC a codice (sono nel video-loop)", !fight.includes("bowAmount") && !fight.includes("makeMaid"));
check("fallback poster sotto il video", fight.includes("this.stageVideo = null") && fight.includes("destroyStageVideo"));
console.log(`\n${n} TEST GRAFICA SUPERATI`);
