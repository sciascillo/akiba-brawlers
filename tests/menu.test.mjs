// Regressione blocco StageSelect (v1.0.7): niente riferimenti inesistenti,
// niente maschere geometriche sulle card, cache-busting moduli, reset scene.
import assert from "node:assert";
import { readFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = p => readFileSync(new URL(p, root), "utf8");
let n = 0;
const check = (name, cond) => { assert.ok(cond, name); console.log("OK  " + name); n++; };

const menu = read("src/scenes/MenuScenes.js");
const boot = read("src/scenes/BootScene.js");
const loader = read("src/loader.js");
const index = read("index.html");
const pkg = JSON.parse(read("package.json"));
const v = pkg.version;

check("niente scene.make inesistente in MenuScenes", !menu.includes("scene.make"));
check("niente maschere geometriche sulle card stage",
  !menu.includes("createGeometryMask") && !menu.includes("setMask"));
check("card stage usa frame card", menu.includes('"stage-" + st.id, "card"'));
check("frame card stage registrato lazy (loader)",
  loader.includes('tex.add("card"') && menu.includes("registerStageCard"));
check("leaving resettato in Intro e Versus (scene riusate)",
  (menu.match(/this\.leaving = false/g) || []).length >= 2);
check("guardia doppia conferma Select/StageSelect",
  (menu.match(/if \(this\.confirmed\) return/g) || []).length >= 2 &&
  (menu.match(/this\.confirmed = false/g) || []).length >= 2);

// Cache-busting: index e tutti gli import relativi con la stessa versione,
// così il browser non tiene moduli vecchi dopo una pubblicazione.
check("index carica main.js e phaser con ?v=" + v,
  index.includes(`src/main.js?v=${v}`) && index.includes(`lib/phaser.min.js?v=${v}`));
check("versione in pagina allineata", index.includes("v" + v));
for (const f of ["src/main.js", "src/input.js", "src/combat.js", "src/game/ai.js",
  "src/game/match.js", "src/loader.js", "src/scenes/BootScene.js", "src/scenes/MenuScenes.js",
  "src/scenes/FightScene.js"]) {
  const imports = [...read(f).matchAll(/from "(\.[^"]+)"/g)].map(m => m[1]);
  check(`import con cache-busting in ${f}`,
    imports.length > 0 && imports.every(i => i.endsWith(`.js?v=${v}`)));
}

// --- Concept menu/selezione: asset pulsanti ricreati a codice ---
const buildMenu = read("tools/build_menu.py");
check("pulsanti ricreati a codice, niente ritagli dallo sheet",
  buildMenu.includes("RICREATI a codice") && !buildMenu.includes("media_library") &&
  !buildMenu.includes("image-f5056996"));
check("niente personaggi/nomi Street Fighter nel menu",
  !/Ryu|Chun-Li|Ken Masters|Guile|Blanka/.test(menu));
const MENU_ASSETS = {
  "btn-arcade-mode":[880,112], "btn-versus-cpu":[880,112], "btn-2-giocatori":[880,112],
  "btn-training":[880,112], "btn-cpu-vs-cpu":[880,112], "btn-online-battle":[880,112],
  "btn-challenges":[880,112], "btn-options":[880,112], "btn-exit":[880,112],
  "btn-start":[440,104], "btn-select":[440,104], "btn-confirm":[440,104],
  "btn-cancel":[440,104], "btn-back":[440,104], "btn-next":[440,104],
  "btn-previous":[440,104], "plate-main":[880,112], "plate-main-red":[880,112],
  "plate-small":[440,104], "plate-wide":[1120,128], "btn-glow":[960,176],
  "arrow-right":[176,132], "arrow-left":[176,132], "arrow-up":[132,176],
  "arrow-down":[132,176], "badge-new":[300,104], "badge-locked":[380,104],
  "badge-in-arrivo":[420,104], "flame":[380,520], "bolt-cyan":[320,560],
  "bolt-gold":[320,560], "title-choose-hero":[1440,250], "title-choose-stage":[1440,250],
};
for (const [name, [w, h]] of Object.entries(MENU_ASSETS)) {
  const buf = readFileSync(new URL(`assets/menu/${name}.png`, root));
  check(`asset menu ${name} PNG ${w}x${h}`,
    buf.subarray(1, 4).toString() === "PNG" &&
    buf.readUInt32BE(16) === w && buf.readUInt32BE(20) === h && buf.length > 4000);
  // Asset menu usati: accodati lazy dal loader; quelli mai usati nelle
  // scene (select/cancel/next/previous/badge-new...) non si scaricano.
  const used = loader.includes(`"${name}"`) || menu.includes(`"menu-${name}"`);
  const unused = ["btn-select","btn-cancel","btn-next","btn-previous",
    "plate-main-red","arrow-up","arrow-down","badge-new"].includes(name);
  check(`menu-${name} ${unused ? "inutilizzato, mai scaricato" : "accodato lazy"}`,
    unused ? !used : used);
}
check("Boot leggero: niente sprite/atlas/HUD/sheet in preload iniziale",
  boot.includes("queueBootAssets") && !boot.includes("assets/sprites") &&
  !boot.includes("assets/hud") && !boot.includes("assets/sheets"));
for (const label of ["ARCADE MODE", "VERSUS CPU", "2 GIOCATORI", "TRAINING",
  "CPU VS CPU", "ONLINE BATTLE", "CHALLENGES", "OPTIONS", "EXIT",
  "CHOOSE YOUR HERO", "VITA", "POTENZA", "VELOCITA'", "SALTO",
  "menu-btn-confirm", "menu-btn-back", "menu-badge-locked", "menu-badge-in-arrivo"])
  check(`menu contiene ${label}`, menu.includes(label));
check("online/challenges bloccati nel menu principale",
  (menu.match(/locked:true/g) || []).length >= 2 && menu.includes("IN ARRIVO"));
check("selezione: pannelli P1/P2, griglia e passo avversario",
  menu.includes("sidePanel(182") && menu.includes("sidePanel(1098") &&
  menu.includes('this.scene.start("Select", { step: 1 })'));
check("voce scegli-eroe solo step0", menu.includes('if (this.step === 0) voice("scegli-eroe")'));
check("Versus: timer/watchdog/skip intatti",
  menu.includes("this.time.delayedCall(2600, go)") &&
  menu.includes("setTimeout(go, 3400)") && menu.includes("> 3200"));
check("MatchEnd: occhi vincitore sopra VINCE",
  menu.indexOf('"eyes-" + w.id, "end"') < menu.indexOf("VINCE!"));

// --- Smoke runtime scene menu con stub Phaser ---
globalThis.window = { addEventListener() {}, removeEventListener() {} };
globalThis.document = { hidden: false, addEventListener() {} };
Object.defineProperty(globalThis, "navigator", { value: { getGamepads: () => [] } });
class Obj {
  constructor(kind, x = 0, y = 0, key = "", text = "", style = {}) {
    const size = parseInt(style.fontSize) || 16;
    Object.assign(this, { kind, x, y, key, text, handlers: {},
      texture: { key }, width: kind === "text" ? text.length * size * .55 : 600,
      height: kind === "text" ? size : 680, scale: 1, scaleX: 1, scaleY: 1,
      alpha: 1, visible: true });
    if (key.startsWith("stage-")) { this.width = 1493; this.height = 640; }
    if (key.startsWith("menu-")) { this.width = 880; this.height = 112; }
  }
  setOrigin() { return this; } setDepth() { return this; }
  setAlpha(a) { this.alpha = a; return this; }
  setVisible(v) { this.visible = v; return this; }
  setScale(x, y = x) { this.scale = x; this.scaleX = x; this.scaleY = y; return this; }
  setDisplaySize(w, h) { this.displayWidth = w; this.displayHeight = h; return this; }
  setFlipX() { return this; } setTint() { return this; } clearTint() { return this; }
  setStrokeStyle() { return this; } setFillStyle() { return this; }
  setInteractive() { return this; } setColor() { return this; }
  setText(t) { this.text = t; this.width = t.length * 10; return this; }
  setTexture(k) { this.key = k; this.texture = { key: k }; return this; }
  on(name, f) { this.handlers[name] = f; return this; }
}
class SceneStub {
  constructor(key) {
    this.key = key;
    this.registryData = new Map([["mode", "cpu"], ["difficulty", "normale"],
      ["chosen", [0, 2]], ["stageIdx", 0], ["arcade", null], ["winner", 0]]);
    this.registry = { get: k => this.registryData.get(k),
      set: (k, v) => this.registryData.set(k, v) };
    this.cameras = { main: { setBackgroundColor() {} } };
    this.add = {
      image: (x, y, k) => new Obj("image", x, y, k),
      text: (x, y, t, s) => new Obj("text", x, y, "", t, s),
      rectangle: (x, y) => new Obj("rect", x, y),
    };
    this.tweens = { add: () => ({}), killTweensOf() {} };
    this.time = { delayedCall: () => ({}) };
    this.input = { on() {} };
    this.events = { once() {} };
    this.textures = { exists: k => k !== "logo-alpha",
      get: k => ({ key: k === "logo-alpha" ? "__MISSING" : k, has: () => true,
        add() {}, getSourceImage: () => ({ width: 600, height: 680 }) }) };
    this.scale = { toggleFullscreen() { this.full = true; } };
    this.scene = { start: (k, data) => { this.started = k; this.startedData = data; } };
  }
}
globalThis.Phaser = { Scene: SceneStub };
const scenes = await import("../src/scenes/MenuScenes.js");

check("TITLE_MODES: 9 voci concept in ordine",
  scenes.TITLE_MODES.map(m => m.label).join("|") ===
  "ARCADE MODE|VERSUS CPU|2 GIOCATORI|TRAINING|CPU VS CPU|ONLINE BATTLE|CHALLENGES|OPTIONS|EXIT");
check("TITLE_MODES: solo online/challenges bloccate",
  scenes.TITLE_MODES.filter(m => m.locked).map(m => m.mode).join() === "online,challenges");

const title = new scenes.TitleScene(); title.create();
check("Title crea menu 9 placche + descrizione", title.menu.rows.length === 9 &&
  title.descText.text.includes("mirror"));
title.menu.setCursor(5); title.menu.confirm();
check("ONLINE BATTLE bloccata non confermabile",
  !title.started && !title.menu.confirmed && title.lockMsg.text.includes("IN ARRIVO"));
title.menu.setCursor(7); title.menu.confirm();
check("OPTIONS apre pannello e menu resta riusabile",
  title.optionsOpen && !title.menu.confirmed);
title.optCursor = 1; title.confirmOption(); title.closeOptions();
check("OPTIONS chiudibile (audio/difficoltà/schermo intero presenti)",
  !title.optionsOpen && title.optRows.length === 4);
title.menu.setCursor(8); title.menu.confirm();
check("EXIT torna all'intro", title.started === "Intro");

const sel = new scenes.SelectScene(); sel.init({ step: 0 }); sel.create();
check("Select step0: 5 card, Momo/Enigmimmo bloccate",
  sel.cards.length === 5 && sel.cards.map(c => c.locked).join() === "false,false,false,true,true");
sel.cursor = 3; sel.refresh(); sel.confirm();
check("Momo bloccata non confermabile in selezione",
  !sel.started && !sel.confirmed && sel.lockMsg.text.includes("bloccato"));
sel.cursor = 1; sel.refresh(); sel.confirm();
check("Select step0 conferma -> passo avversario",
  sel.started === "Select" && sel.startedData.step === 1 &&
  sel.registry.get("chosen")[0] === 1);
const sel2 = new scenes.SelectScene(); sel2.init({ step: 1 });
sel2.registry.set("chosen", [1, 2]); sel2.create(); sel2.confirm();
check("Select step1 conferma -> StageSelect", sel2.started === "StageSelect");

const stage = new scenes.StageSelectScene(); stage.create();
check("StageSelect: 7 card, solo Akihabara sbloccata",
  stage.cards.length === 7 &&
  stage.cards.map(c => c.locked).join() === "false,true,true,true,true,true,true");
stage.cursor = 1; stage.refresh(); stage.confirm();
check("Stage bloccato non confermabile", !stage.started && !stage.confirmed);
stage.cursor = 0; stage.refresh(); stage.confirm();
check("Akihabara conferma -> Versus", stage.started === "Versus");

const versus = new scenes.VersusScene(); versus.create();
check("Versus crea con watchdog armato", !!versus.versusWatchdog);
versus.goFight();
check("Versus skip -> Fight", versus.started === "Fight");
const end = new scenes.MatchEndScene(); end.create();
check("MatchEnd crea menu placche", end.menu.rows.length >= 3);

console.log(`\n${n} TEST MENU SUPERATI`);
