// Regressione video-stage: stage con video in loop senza audio,
// solo i 4 stage reali (v1.3.11), fallback poster,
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

check("video+poster Sensōji presenti", existsSync(new URL("assets/stages/sensoji-3d-loop.mp4", root)) &&
  existsSync(new URL("assets/stages/sensoji-3d-poster.jpg", root)) &&
  statSync(new URL("assets/stages/sensoji-3d-loop.mp4", root)).size > 7_000_000);
check("video+poster nuova Akihabara presenti",
  existsSync(new URL("assets/stages/akihabara-new-loop.mp4", root)) &&
  existsSync(new URL("assets/stages/akihabara-new-poster.jpg", root)) &&
  statSync(new URL("assets/stages/akihabara-new-loop.mp4", root)).size > 2_000_000);
check("data Akihabara sbloccata con video/poster e tint neutro",
  data.includes('id:"akihabara", unlocked:true, hidden:false, playable:true') &&
  data.includes('file:"assets/stages/akihabara-new-poster.jpg"') &&
  data.includes('video:"assets/stages/akihabara-new-loop.mp4"') &&
  !data.includes("comingSoon:true"));
{ // MP4 Akihabara: solo traccia video, niente audio.
  const buf = readFileSync(new URL("assets/stages/akihabara-new-loop.mp4", root));
  check("MP4 nuova Akihabara senza traccia audio (niente mp4a/soun, sì avc1)",
    buf.includes(Buffer.from("avc1")) && !buf.includes(Buffer.from("mp4a")) &&
    !buf.includes(Buffer.from("soun")));
}
check("data Sensōji sbloccato con video/poster e tint neutro",
  data.includes('id:"sensoji", unlocked:true, hidden:false, playable:true') &&
  data.includes('file:"assets/stages/sensoji-3d-poster.jpg"') &&
  data.includes('video:"assets/stages/sensoji-3d-loop.mp4"') &&
  data.includes("frameScale:1.18") && data.includes("tint:0xffffff"));
{ // MP4 Sensōji: solo traccia video, niente audio (richiesta Francesco).
  const buf = readFileSync(new URL("assets/stages/sensoji-3d-loop.mp4", root));
  check("MP4 Sensōji senza traccia audio (niente mp4a/soun, sì avc1)",
    buf.includes(Buffer.from("avc1")) && !buf.includes(Buffer.from("mp4a")) &&
    !buf.includes(Buffer.from("soun")));
}
check("video+poster Training Room presenti",
  existsSync(new URL("assets/stages/training-room-loop.mp4", root)) &&
  existsSync(new URL("assets/stages/training-room-poster.jpg", root)) &&
  statSync(new URL("assets/stages/training-room-loop.mp4", root)).size > 3_000_000);
check("data Training Room sbloccata/selezionabile con video/poster e tint neutro",
  data.includes('id:"training-room", unlocked:true, hidden:false, playable:true') &&
  data.includes('file:"assets/stages/training-room-poster.jpg"') &&
  data.includes('video:"assets/stages/training-room-loop.mp4"'));
{ // MP4 Training Room: solo video, niente audio (come Sensōji).
  const buf = readFileSync(new URL("assets/stages/training-room-loop.mp4", root));
  check("MP4 Training Room senza traccia audio (niente mp4a/soun, sì avc1)",
    buf.includes(Buffer.from("avc1")) && !buf.includes(Buffer.from("mp4a")) &&
    !buf.includes(Buffer.from("soun")));
}
check("NESSUN preload video bloccante (bug VS v1.0.9): Fight precarica solo immagini/JSON",
  !fight.includes("load.video") && !boot.includes("akihabara-3d-loop.mp4") &&
  !loader.includes("akihabara-3d-loop.mp4") &&
  !boot.includes("akihabara-new-loop.mp4") && !loader.includes("akihabara-new-loop.mp4") &&
  !boot.includes("sensoji-3d-loop.mp4") && !loader.includes("sensoji-3d-loop.mp4") &&
  !boot.includes("training-room-loop.mp4") && !loader.includes("training-room-loop.mp4") &&
  !boot.includes("odaiba-crowd-loop.mp4") && !loader.includes("odaiba-crowd-loop.mp4"));
check("video DOM differito a fine create, niente Phaser Video/rVFC bloccante",
  fight.includes("this.pendingStageVideo = st.video") &&
  fight.includes("setTimeout(() => {") &&
  fight.includes("this.startStageVideoAsync(bw, bh, imgX, imgY, src)") &&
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
check("stage cover default + framing Sensōji col bambino visibile, sync FIT/fullscreen",
  fight.includes("Math.max(W / img.width, H / img.height)") &&
  fight.includes("(W / img.width) * st.frameScale") &&
  fight.includes("img.setPosition((W - bw) * (st.focusX ?? .5), (H - bh) / 2 + (st.stageY ?? 0))") &&
  fight.includes("st.stageZoom ?? 1") &&
  fight.includes("box.imgX ?? (W - box.bw) / 2") &&
  loader.includes("(src.width - cw) * (st.focusX ?? .5)") &&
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
check("niente petali Sensōji a codice (duplicati del video)",
  !fight.includes("this.petals") && !fight.includes('st.id === "sensoji"'));
check("video+poster Odaiba crowd presenti",
  existsSync(new URL("assets/stages/odaiba-crowd-loop.mp4", root)) &&
  existsSync(new URL("assets/stages/odaiba-crowd-poster.jpg", root)) &&
  statSync(new URL("assets/stages/odaiba-crowd-loop.mp4", root)).size > 1_500_000);
check("data Odaiba sbloccata con video/poster crowd e tint neutro",
  data.includes('id:"odaiba", unlocked:true, hidden:false, playable:true') &&
  data.includes('file:"assets/stages/odaiba-crowd-poster.jpg"') &&
  data.includes('video:"assets/stages/odaiba-crowd-loop.mp4"'));
{ // MP4 Odaiba: solo video, niente audio.
  const buf = readFileSync(new URL("assets/stages/odaiba-crowd-loop.mp4", root));
  check("MP4 Odaiba senza traccia audio (niente mp4a/soun, sì avc1)",
    buf.includes(Buffer.from("avc1")) && !buf.includes(Buffer.from("mp4a")) &&
    !buf.includes(Buffer.from("soun")));
}
check("asset stage eliminati assenti dal tree",
  ["dotonbori-ponte.jpg", "kabukicho-gate.jpg", "den-den-town.jpg", "mitaka.jpg",
   "odaiba-loop.mp4", "odaiba-poster.jpg"]
    .every(f => !existsSync(new URL("assets/stages/" + f, root))));
check("niente FX/NPC morti di stage rimossi (solo video-loop)",
  !/dotonbori|kabukicho|denden|mitaka|akihabara-old|odaiba-sheet|odaiba-crowd"|registerStageExtras|updateStageFx/
    .test(fight + loader + data));
console.log(`\n${n} TEST VIDEO-STAGE SUPERATI`);
