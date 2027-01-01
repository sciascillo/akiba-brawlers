// Caricamento a gruppi v1.36: Boot leggero, lazy per schermata,
// mirror/bloccati/legacy solo quando servono, overlay con percentuale.
import assert from "node:assert";
import { readFileSync, statSync } from "node:fs";
import { queueBootAssets, queueSelectAssets, queueStageSelectAssets,
  queueVersusAssets, queueFightAssets, queueMatchEndAssets,
  beginSceneLoad, LOAD_WATCHDOG_MS, BOOT_DEADLINE_MS } from "../src/loader.js";

const root = new URL("../", import.meta.url);
const read = p => readFileSync(new URL(p, root), "utf8");
let n = 0;
const check = (name, cond) => { assert.ok(cond, name); console.log("OK  " + name); n++; };

/* Stub scena Phaser: registra la coda file senza scaricare nulla. */
function stubScene(existing = []) {
  const have = new Set(existing);
  const queued = [];
  const handlers = {};
  return {
    queued, handlers,
    textures: { exists: k => have.has(k), get: k => ({ key: have.has(k) ? k : "__MISSING" }) },
    cache: { json: { get: k => have.has(k) ? {} : null } },
    load: {
      list: new Set(), inflight: new Set(),
      image(key, url) { queued.push([key, url]); this.list.add({ key }); },
      json(key, url) { queued.push([key, url]); this.list.add({ key }); },
      on(name, f) { handlers[name] = f; },
      off(name) { delete handlers[name]; },
    },
  };
}
const keys = scene => scene.queued.map(([k]) => k);
const bytes = scene => scene.queued.reduce((sum, [, url]) => {
  try { return sum + statSync(new URL(url, root)).size; } catch { return sum; }
}, 0);

/* Boot: solo menu iniziale, peso crollato rispetto ai ~30 MB v1.1.0. */
{
  const s = stubScene();
  const count = queueBootAssets(s);
  const total = bytes(s);
  check("Boot accoda solo asset menu essenziale", count === s.queued.length && count === 16 && !keys(s).includes("intro"));
  check(`Boot essenziale <1,2 MB con 6 hero rotazione (misurati ${(total / 1048576).toFixed(2)} MB, prima ~2,4 MB)`,
    total > 400_000 && total < 1_200_000);
  check("Boot niente sheet/legacy/HUD/annunci/speciali/occhi",
    !keys(s).some(k => /^(sheet-|sprites|atlas|hud-|ann-|spec-|eyes-)/.test(k)));
  check("Boot niente stage/decorazioni che bloccano il menu, logo title incluso",
    !keys(s).some(k => k.startsWith("stage-")) && keys(s).includes("logo-brawlers") &&
    s.queued.some(([k, u]) => k === "logo-brawlers" && u === "assets/menu/logo-brawlers.webp") &&
    !keys(s).some(k => k.startsWith("stage-")));
  check("Boot hero tutti e 6 per rotazione title, niente ritratti",
    keys(s).filter(k => k.startsWith("hero-")).length === 6 && !keys(s).some(k => k.startsWith("portrait-")));
  check("Boot 7 bottoni centrali forniti/migliorati + sfondo menu WebP",
    keys(s).includes("menu-menu-bg") && keys(s).includes("menu-btn-main-arcade") &&
    keys(s).includes("menu-btn-main-versus-cpu") && keys(s).includes("menu-btn-main-exit") &&
    keys(s).filter(k => k.startsWith("menu-btn-main-")).length === 7);
}

/* Select: ritratti tutti (visibili), sheet di nessuno. */
{
  const s = stubScene();
  queueSelectAssets(s);
  check("Select ritratti tutti inclusi bloccati visibili",
    keys(s).filter(k => k.startsWith("portrait-")).length === 6);
  check("Select niente sheet personaggi bloccati", !keys(s).some(k => k.startsWith("sheet-")));
  check("Select hero tutti e 6 inclusi bloccati scuri",
    keys(s).filter(k => k.startsWith("hero-")).length === 6 &&
    keys(s).includes("menu-select-bg"));
}

/* StageSelect: poster card dei 4 stage reali, niente extra/video. */
{
  const s = stubScene();
  queueStageSelectAssets(s);
  check("StageSelect poster dei 4 stage reali",
    keys(s).filter(k => k.startsWith("stage-")).sort().join() ===
      "stage-akihabara,stage-odaiba,stage-sensoji,stage-training-room" &&
    s.queued.some(([k, u]) => k === "stage-akihabara" && u === "assets/stages/akihabara-new-poster.jpg") &&
    s.queued.some(([k, u]) => k === "stage-sensoji" && u === "assets/stages/sensoji-3d-poster.jpg") &&
    s.queued.some(([k, u]) => k === "stage-odaiba" && u === "assets/stages/odaiba-crowd-poster.jpg") &&
    s.queued.some(([k, u]) => k === "stage-training-room" && u === "assets/stages/training-room-poster.jpg"));
  check("StageSelect niente extra/NPC/video",
    !keys(s).some(k => ["torre", "npc", "kiryu", "majima", "odaiba-sheet", "odaiba-crowd", "maids"].includes(k)) &&
    !s.queued.some(([, u]) => u.endsWith(".mp4")));
}

/* Versus/Fight sciascillo vs Bass su Akihabara. */
{
  // Ritratti/poster/placche già in cache da Boot/Select/StageSelect.
  const s = stubScene(["portrait-sciascillo", "portrait-bass", "stage-akihabara",
    "menu-btn-start", "menu-plate-main", "menu-plate-wide", "menu-flame"]);
  queueVersusAssets(s, [0, 1], 0);
  const ks = keys(s);
  check("Versus prepara sheet soli lottatori scelti",
    ks.includes("sheet-sciascillo") && ks.includes("sheet-bass") &&
    !ks.some(k => /sheet-(zechs|momo|enigmimmo)/.test(k)));
  check("niente mirror se personaggi diversi", !ks.some(k => k.includes("-mirror")));
  check("niente legacy se sheet presenti", !ks.some(k => k.startsWith("sprites") || k.startsWith("atlas")));
  check("speciali solo dei scelti (cartucce+Emil, niente Zaku/carro/lettera)",
    ks.includes("spec-cart-0") && ks.includes("spec-emil") &&
    !ks.includes("spec-zaku") && !ks.includes("spec-renault-ft") && !ks.includes("spec-lettera"));
  check("Versus Akihabara, poster già in cache (dedup)",
    !ks.includes("stage-akihabara"));
  check("HUD fight senza ready/you-win/player", ks.includes("hud-health-p1") &&
    !ks.includes("hud-ready") && !ks.includes("hud-you-win") && !ks.includes("hud-player1"));
  check("annunci vecchi solo ann-vs", ks.filter(k => k.startsWith("ann-")).join() === "ann-vs");
  const total = bytes(s);
  check(`Versus+Fight sciascillo/Bass ~8,0 MB con fx+fg parallax (misurati ${(total / 1048576).toFixed(2)} MB)`,
    total > 7_500_000 && total < 8_700_000);
  // Dedup: secondo giro (Fight dopo Versus) zero file.
  const again = queueFightAssets(s, [0, 1], 0);
  check("Fight dopo Versus: dedup, zero attese", again === 0);
}

/* Mirror match: mirror solo lì. */
{
  const s = stubScene();
  queueFightAssets(s, [2, 2], 0);
  check("mirror match carica sheet mirror Zechs",
    keys(s).includes("sheet-zechs") && keys(s).includes("sheet-zechs-mirror") &&
    keys(s).includes("spec-zaku"));
}

/* Momo vs Enigmimmo: sheet + speciali carro/lettera accodati. */
{
  const s = stubScene();
  queueFightAssets(s, [3, 4], 1);
  const ks = keys(s);
  check("Fight Momo/Enigmimmo: sheet, carro e lettera caricati",
    ks.includes("sheet-momo") && ks.includes("sheet-enigmimmo") &&
    ks.includes("spec-renault-ft") && ks.includes("spec-lettera") &&
    ks.includes("portrait-momo") && ks.includes("portrait-enigmimmo"));
  const s2 = stubScene();
  queueFightAssets(s2, [3, 3], 1);
  check("mirror Momo carica sheet mirror",
    keys(s2).includes("sheet-momo") && keys(s2).includes("sheet-momo-mirror"));
  const s3 = stubScene();
  queueMatchEndAssets(s3, [3, 4], 1);
  check("MatchEnd occhi vincitore Enigmimmo",
    keys(s3).filter(k => k.startsWith("eyes-")).join() === "eyes-enigmimmo");
}

/* Akihabara in Fight: poster accodato, niente extra. */
{
  const s = stubScene();
  queueFightAssets(s, [0, 1], 0);
  check("Fight Akihabara: poster accodato, niente extra mancanti",
    keys(s).includes("stage-akihabara") &&
    !keys(s).includes("odaiba-sheet"));
}
/* Odaiba in Fight: poster crowd accodato. */
{
  const s = stubScene();
  queueFightAssets(s, [0, 1], 2);
  check("Fight Odaiba: poster crowd accodato",
    keys(s).includes("stage-odaiba") &&
    s.queued.some(([k, u]) => k === "stage-odaiba" && u === "assets/stages/odaiba-crowd-poster.jpg"));
}

/* Training Room scelta: poster accodato, niente extra. */
{
  const s = stubScene();
  queueFightAssets(s, [0, 1], 3);
  check("Fight Training Room: poster accodato",
    keys(s).includes("stage-training-room") &&
    s.queued.some(([k, u]) => k === "stage-training-room" && u === "assets/stages/training-room-poster.jpg"));
}

/* MatchEnd: occhi solo vincitore. */
{
  const s = stubScene();
  queueMatchEndAssets(s, [0, 1], 1);
  check("MatchEnd occhi solo vincitore (Bass)",
    keys(s).filter(k => k.startsWith("eyes-")).join() === "eyes-bass");
}

/* beginSceneLoad: percentuale, complete, fallback legacy su errore sheet. */
{
  const s = stubScene();
  const seen = [];
  const queued = beginSceneLoad(s, "Test…", () => queueFightAssets(s, [0, 1], 0),
    v => seen.push(v));
  check("beginSceneLoad accoda e aggancia progress/loaderror/complete",
    queued > 0 && !!s.handlers.progress && !!s.handlers.loaderror && !!s.handlers.complete);
  s.handlers.progress(.5);
  check("progress percentuale inoltrata", seen.join() === "0.5");
  const before = keys(s).length;
  s.handlers.loaderror({ key: "sheet-bass", src: "assets/sheets/bass.webp" });
  check("errore sheet non accoda legacy",
    keys(s).length === before && !keys(s).includes("sprites"));
  s.handlers.complete();
  check("complete sgancia i listener", !s.handlers.progress && !s.handlers.complete);
  const empty = stubScene(keys(s));
  check("coda vuota: nessun caricamento, overlay nascosto",
    beginSceneLoad(empty, "Test…", () => queueFightAssets(empty, [0, 1], 0)) === 0);
  // Scadenza dura: fallback immediato, mai attesa infinita/blu vuoto.
  const slow = stubScene(); let fallback = false;
  beginSceneLoad(slow, "Lento…", () => queueBootAssets(slow), null,
    { deadlineMs: 5, onDeadline: () => { fallback = true; } });
  await new Promise(r => setTimeout(r, 25));
  check("scadenza caricamento chiama fallback immediato", fallback &&
    !slow.handlers.complete && BOOT_DEADLINE_MS === 7000);
}

/* Overlay DOM immediato + watchdog + timeout loader. */
{
  const index = read("index.html");
  const main = read("src/main.js");
  const loader = read("src/loader.js");
  check("overlay caricamento in pagina prima di Phaser",
    index.indexOf('id="aba-loading"') < index.indexOf("lib/phaser.min.js") &&
    index.includes('id="aba-loading-bar"') && index.includes('id="aba-loading-pct"') &&
    index.includes('id="aba-loading-retry"'));
  check("overlay sempre vivo: secondi, ricarica 8s, scadenza Boot 7s",
    index.includes("secs >= 8") && index.includes("location.reload()") &&
    LOAD_WATCHDOG_MS === 8000 && loader.includes("onDeadline") &&
    read("src/scenes/BootScene.js").includes('this.leaveBoot("Title")'));
  check("timeout per file e parallelismo moderato",
    main.includes("timeout: 8000") && main.includes("maxParallelDownloads: 6"));
  check("voci annunciatore lazy, niente metadata in competizione",
    read("src/audio.js").includes("function voiceEl") &&
    !read("src/audio.js").includes('a.preload = "metadata"; a.volume = .9'));
  check("versione 1.36.6 ovunque",
    JSON.parse(read("package.json")).version === "1.36.6" &&
    index.includes("v1.36") && !index.includes("v1.2.8") &&
    index.includes("lib/phaser.min.js?v=1.36.6") &&
    index.includes("src/main.js?v=1.36.6") && !index.includes("akiba-brawlers-alpha"));
  check("nome senza Alpha e og:image social v1.36.6",
    index.includes("<title>Akiba Brawlers — v1.36.6</title>") &&
    !index.includes("Akiba Brawlers Alpha") && !index.includes(">ALPHA<") &&
    index.includes("assets/menu/social-preview.png") &&
    read("README.md").includes("assets/menu/logo-animato.gif") &&
    read("README.md").includes("assets/menu/social-preview.png") &&
    !read("src/scenes/BootScene.js").includes("AKIBA BRAWLERS ALPHA") &&
    !read("src/scenes/MenuScenes.js").includes('"ALPHA"'));
}

console.log(`\n${n} TEST CARICAMENTO SUPERATI`);
