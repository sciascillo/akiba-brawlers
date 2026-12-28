// Regressione v1.0.9: Akihabara = video-sfondo 3D in loop approvato,
// niente animazioni Akihabara disegnate a codice, fallback poster,
// pausa/blur/visibility, destroy senza leak, menu non bloccato.
import assert from "node:assert";
import { readFileSync, existsSync, statSync } from "node:fs";
const root = new URL("../", import.meta.url);
const read = p => readFileSync(new URL(p, root), "utf8");
let n = 0;
const check = (name, cond) => { assert.ok(cond, name); console.log("OK  " + name); n++; };
const fight = read("src/scenes/FightScene.js");
const boot = read("src/scenes/BootScene.js");
const data = read("src/data.js");
const pkg = JSON.parse(read("package.json"));

check("file video presente in assets/stages", existsSync(new URL("assets/stages/akihabara-3d-loop.mp4", root)));
check("video ~2,3 MB", statSync(new URL("assets/stages/akihabara-3d-loop.mp4", root)).size > 2_000_000);
check("data dichiara video Akihabara", data.includes('video:"assets/stages/akihabara-3d-loop.mp4"'));
check("NESSUN preload video bloccante in Fight (bug VS v1.0.9)",
  !/^\s*preload\s*\(/m.test(fight) && !boot.includes("akihabara-3d-loop.mp4"));
check("video differito a fine create sopra poster, load.start esplicito",
  fight.includes("this.pendingStageVideo = st.id") &&
  fight.includes("setTimeout(() => {") &&
  fight.includes("this.startStageVideoAsync(bw, bh, imgY)") &&
  fight.includes('this.load.video("akihabara-3d-loop"') &&
  fight.includes("this.load.start()") &&
  fight.includes("filecomplete-video-akihabara-3d-loop"));
check("timeout 8s e loaderror: fallback poster, partita giocabile",
  fight.includes("this.time.delayedCall(8000") &&
  fight.includes('this.load.on("loaderror", onErr)') &&
  fight.includes("settled = true; cleanup();"));
check("video nascosto finche non playing, niente frame nero sul poster",
  fight.includes(".setVisible(false)") && fight.includes('vid.on("playing"'));
check("firma loader Phaser 3.60 (key,url,noAudio), cache-busting versione",
  fight.includes(`akihabara-3d-loop.mp4?v=${pkg.version}", true`) &&
  !fight.includes('"canplay", false, true'));
check("loop muto autoplay", fight.includes("vid.setMute(true)") && fight.includes("vid.play(true)"));
check("stessa area stage precedente bw=W*1.04 fondo H-bh-58",
  fight.includes("const bw = W * 1.04") && fight.includes("H - bh - 58") &&
  fight.includes("vid.setDisplaySize(bw, bh)"));
check("video sopra poster, sotto blend/HUD (depth 1)",
  fight.includes('.setOrigin(.5, .5).setDepth(1)'));
check("fallback poster se video manca/fallisce",
  fight.includes('this.cache.video.exists("akihabara-3d-loop")') &&
  fight.includes('vid.on("error", () => this.destroyStageVideo())'));
check("niente treno/maid/TV/glow Akihabara a codice",
  !fight.includes("drawTrain") && !fight.includes("extra.tv") &&
  !fight.includes("akibaGlows") && !fight.includes("trainMotion"));
check("pausa gioco ferma e riprende video",
  fight.includes("this.pauseStageVideo()") && fight.includes("this.resumeStageVideo()"));
check("blur e scheda nascosta gestiti",
  fight.includes('window.addEventListener("blur", this.onBlur)') &&
  fight.includes('document.addEventListener("visibilitychange", this.onVisibility)'));
check("destroy a shutdown e uscita menu, niente leak/doppioni",
  fight.includes("this.destroyStageVideo();\n      for (const k in touchState)") &&
  fight.includes("vid.stop()") && fight.includes("vid.destroy()"));
check("altri stage invariati (denden/kabukicho/odaiba presenti)",
  fight.includes('st.id === "denden"') && fight.includes('st.id === "kabukicho"') &&
  fight.includes('st.id === "odaiba"'));
console.log(`\n${n} TEST VIDEO-STAGE SUPERATI`);
