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
const loader = read("src/loader.js");
const data = read("src/data.js");
const pkg = JSON.parse(read("package.json"));

check("file video presente in assets/stages", existsSync(new URL("assets/stages/akihabara-3d-loop.mp4", root)));
check("video ~2,3 MB", statSync(new URL("assets/stages/akihabara-3d-loop.mp4", root)).size > 2_000_000);
check("data conserva video Akihabara Old nascosta", data.includes('video:"assets/stages/akihabara-3d-loop.mp4"'));
check("NESSUN preload video bloccante (bug VS v1.0.9): Fight precarica solo immagini/JSON",
  !fight.includes("load.video") && !boot.includes("akihabara-3d-loop.mp4") &&
  !loader.includes("akihabara-3d-loop.mp4"));
check("video DOM differito a fine create, niente Phaser Video/rVFC bloccante",
  fight.includes("this.pendingStageVideo = st.video") &&
  fight.includes("setTimeout(() => {") &&
  fight.includes("this.startStageVideoAsync(bw, bh, imgY, src)") &&
  fight.includes('document.createElement("video")') &&
  !fight.includes("this.load.video") && !fight.includes("this.add.video") &&
  !fight.includes("probe.requestVideoFrameCallback"));
check("timeout/error: fallback poster, partita giocabile",
  fight.includes("20000") && fight.includes('vid.addEventListener("error", onError)') &&
  fight.includes("this.destroyStageVideo()"));
check("poster finche non playing, poi poster/cielo nascosti",
  fight.includes('vid.style.opacity = "0"') &&
  fight.includes('vid.addEventListener("playing", onPlaying)') &&
  fight.includes("this.stageImg?.setVisible(false)") &&
  fight.includes("this.stageSky?.setVisible(false)"));
check("src video da stage.video con cache-busting versione",
  fight.includes(`(src || this.stage?.video || "") + "?v=${pkg.version}"`));
check("loop muto autoplay playsInline",
  fight.includes("vid.muted = true") && fight.includes("vid.loop = true") &&
  fight.includes("vid.playsInline = true") && fight.includes("vid.autoplay = true"));
check("stage cover tutto canvas, niente barra nera sotto, sync FIT/fullscreen",
  fight.includes("Math.max(W / img.width, H / img.height)") &&
  fight.includes("img.setPosition((W - bw) / 2, (H - bh) / 2)") &&
  !fight.includes("H - bh - 58") &&
  fight.includes("syncStageVideoPosition") &&
  fight.includes('document.addEventListener("fullscreenchange", sync)') &&
  fight.includes('window.addEventListener("resize", sync)'));
check("canvas trasparente, video DOM dietro canvas",
  read("src/main.js").includes("transparent: true") &&
  read("index.html").includes(".stage-video{position:absolute;z-index:1") &&
  read("index.html").includes("#game canvas{position:relative;z-index:2"));
check("fallback poster se video fallisce, ripristino a destroy",
  fight.includes("this.stageImg?.setVisible(true)") &&
  fight.includes("vid.remove?.()"));
check("niente treno/maid/TV/glow Akihabara a codice",
  !fight.includes("drawTrain") && !fight.includes("extra.tv") &&
  !fight.includes("akibaGlows") && !fight.includes("trainMotion"));
check("pausa gioco ferma e riprende video",
  fight.includes("this.pauseStageVideo()") && fight.includes("this.resumeStageVideo()"));
check("blur e scheda nascosta gestiti",
  fight.includes('window.addEventListener("blur", this.onBlur)') &&
  fight.includes('document.addEventListener("visibilitychange", this.onVisibility)'));
check("destroy a shutdown e uscita menu, niente leak/doppioni",
  fight.includes("this.destroyStageVideo();\n      this.clearSpecialBanner();\n      for (const k in touchState)") &&
  fight.includes('querySelectorAll?.(".stage-video")') &&
  fight.includes("vid.remove?.()"));
check("altri stage invariati (denden/kabukicho/odaiba presenti)",
  fight.includes('st.id === "denden"') && fight.includes('st.id === "kabukicho"') &&
  fight.includes('st.id === "odaiba"'));
console.log(`\n${n} TEST VIDEO-STAGE SUPERATI`);
