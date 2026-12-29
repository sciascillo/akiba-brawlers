// Regressione blocco VS v1.0.9/v1.0.10: esegue davvero create/update di
// Versus e Fight con uno stub Phaser, inclusa fault injection su asset e
// video. Il VS deve avanzare sempre e Fight deve partire anche se il
// video esplode: poster + partita giocabile, mai freeze sull'ultimo frame.
import assert from "node:assert";
let n = 0;
const check = (name, cond) => { assert.ok(cond, name); console.log("OK  " + name); n++; };

const windowHandlers = {};
globalThis.window = {
  addEventListener(name, f) { windowHandlers[name] = f; },
  removeEventListener(name, f) { if (windowHandlers[name] === f) delete windowHandlers[name]; },
  matchMedia: () => ({ matches: false }),
  AudioContext: class {
    constructor() { this.state = "running"; this.destination = {}; }
    createGain() { return { gain: { value: 0 }, connect() {} }; }
    createDynamicsCompressor() { return { connect() {} }; }
    resume() {}
  },
};
let failPlayVideo = false, failCreateVideo = false;
class FakeVideo {
  constructor() { this.style = {}; this.handlers = {}; this.paused = true; this.attrs = {}; }
  setAttribute(k, v) { this.attrs[k] = v; }
  removeAttribute(k) { delete this.attrs[k]; if (k === "src") this.src = ""; }
  addEventListener(n, f) { this.handlers[n] = f; }
  removeEventListener(n) { delete this.handlers[n]; }
  load() {}
  play() {
    if (failPlayVideo) return Promise.reject(new Error("autoplay bloccato"));
    this.paused = false; this.handlers.playing?.(); return Promise.resolve();
  }
  pause() { this.paused = true; }
  remove() { this.removed = true; }
}
globalThis.document = {
  hidden: false, addEventListener() {}, removeEventListener() {},
  createElement: () => { if (failCreateVideo) throw new Error("createElement video esploso"); return new FakeVideo(); },
};
Object.defineProperty(globalThis, "navigator", { value: { getGamepads: () => [] } });
globalThis.Audio = class {
  constructor(src) { this.src = src || ""; this.paused = true; this.volume = 0; }
  play() { this.paused = false; return Promise.resolve(); }
  pause() { this.paused = true; }
  load() {} removeAttribute() { this.src = ""; }
};

class Obj {
  constructor(kind = "obj", x = 0, y = 0, key = "", frame = "") {
    Object.assign(this, { kind, x, y, key, frame: { name: frame }, texture: { key },
      width: 400, height: 300, displayWidth: 400, displayHeight: 300,
      scale: 1, scaleX: 1, scaleY: 1, alpha: 1, visible: true, list: [],
      originX: .5, rotation: 0, handlers: {} });
  }
  setOrigin(x) { this.originX = x; return this; }
  setDepth() { return this; } setAlpha(a) { this.alpha = a; return this; }
  setVisible(v) { this.visible = v; return this; }
  setScale(x, y = x) { this.scale = x; this.scaleX = x; this.scaleY = y; return this; }
  setDisplaySize(w, h) { this.displayWidth = w; this.displayHeight = h; return this; }
  setPosition(x, y) { this.x = x; this.y = y; return this; }
  setRotation(r) { this.rotation = r; return this; }
  setFlipX() { return this; } setTint() { return this; } clearTint() { return this; } setBlendMode() { return this; }
  setAngle(a) { this.angle = a; return this; } setTintFill() { return this; }
  setStrokeStyle() { return this; } setFillStyle() { return this; }
  setInteractive() { return this; } setText(t) { this.text = t; return this; }
  setColor() { return this; }
  setTexture(k, f = "") { this.texture = { key: k }; this.frame = { name: f }; return this; }
  setFrame(f) { this.frame = { name: f }; return this; }
  setMute() { return this; }
  on(name, f) { this.handlers[name] = f; return this; }
  play() { this.playing = true; this.handlers.playing?.(); return this; }
  pause() { this.playing = false; this.paused = true; return this; }
  resume() { this.playing = true; this.paused = false; return this; }
  stop() { this.playing = false; return this; }
  destroy() { this.destroyed = true; }
  isPlaying() { return !!this.playing; } isPaused() { return !!this.paused; }
  add(x) { this.list.push(...[].concat(x)); return this; }
  removeAll() { this.list = []; return this; }
  clear() { return this; } fillStyle() { return this; } lineStyle() { return this; }
  fillRect() { return this; } strokeRect() { return this; }
  fillGradientStyle() { return this; } fillCircle() { return this; }
  strokeCircle() { return this; } fillRoundedRect() { return this; }
  strokeRoundedRect() { return this; } beginPath() { return this; }
  arc() { return this; } strokePath() { return this; }
  fillPoints() { return this; } lineBetween() { return this; }
}

let failAnnVs = false, failMenuAssets = false;
class Scene {
  constructor(key) {
    this.key = key;
    this.registryData = new Map([["mode", "training"], ["difficulty", "normale"],
      ["chosen", [0, 1]], ["stageIdx", 0], ["arcade", null]]);
    this.registry = { get: k => this.registryData.get(k),
      set: (k, v) => this.registryData.set(k, v) };
    this.cameras = { main: { setBackgroundColor() {}, shake() {}, flash() {} } };
    this.add = {
      image: (x, y, k, f) => {
        if (failAnnVs && k === "ann-vs") throw new Error("ann-vs esploso");
        if (failMenuAssets && (k === "intro" || k.startsWith("menu-") || k.startsWith("hero-")))
          throw new Error("asset menu esploso " + k);
        return new Obj("image", x, y, k, f);
      },
      text: (x, y, t) => { const o = new Obj("text", x, y); o.text = t; o.width = 200; return o; },
      rectangle: (x, y) => new Obj("rect", x, y),
      container: (x, y, list = []) => { const o = new Obj("container", x, y); o.list = list; return o; },
      graphics: () => new Obj("graphics"),
      circle: (x, y) => new Obj("circle", x, y),
    };
    this.tweens = { add: () => ({}), killTweensOf() {}, pauseAll() {}, resumeAll() {} };
    this.timers = [];
    this.time = { delayedCall: (ms, f) => {
      const t = { ms, f, remove() {} }; this.timers.push(t); return t;
    } };
    this.input = { on: (name, f) => { this.pointerDown = f; } };
    this.events = { once: (name, f) => { this.shutdown = f; } };
    this.textures = { exists: () => true,
      get: k => ({ key: k, has: () => true, getSourceImage: () => ({ width: 800, height: 600 }) }) };
    this.cache = { json: { get: () => ({}) } };
    this.loadHandlers = {};
    this.load = { on() {}, off() {} };
    this.scale = { toggleFullscreen() {}, on() {}, off() {} };
    this.domChildren = [];
    const parent = { children: this.domChildren,
      appendChild: el => { this.domChildren.push(el); },
      querySelectorAll: () => this.domChildren.filter(el => el.className === "stage-video"),
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }) };
    this.game = { canvas: { parentElement: parent,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }) } };
    this.scene = { start: k => { this.started = k; } };
  }
}
globalThis.Phaser = { Scene, BlendModes: { ADD: 1 },
  Math: { FloatBetween: a => a, Between: a => a },
  Display: { Color: { HSVToRGB: () => ({ color: 0 }) } } };

const menu = await import("../src/scenes/MenuScenes.js");
const fightMod = await import("../src/scenes/FightScene.js");
const data = await import("../src/data.js?v=1.3.7-alpha");
const tick = () => new Promise(r => setTimeout(r, 10));

// 0) Intro -> Title robusta: input DOM, watchdog reale/update, asset esplosi.
{
  const intro = new menu.IntroScene();
  intro.create();
  check("Intro arma watchdog reale e listener DOM", !!intro.introWatchdog &&
    !!windowHandlers.keydown && !!windowHandlers.pointerdown);
  windowHandlers.keydown({ code: "Enter" });
  check("Intro Invio DOM -> Title, listener rimossi", intro.started === "Title" &&
    !windowHandlers.keydown && !windowHandlers.pointerdown);
}
{
  const intro = new menu.IntroScene();
  intro.create();
  windowHandlers.pointerdown();
  check("Intro pointer/touch DOM -> Title", intro.started === "Title");
}
{
  failMenuAssets = true;
  const intro = new menu.IntroScene();
  intro.create(); // intro/START esplodono: fallback testo + watchdog
  check("Intro asset esplosi: watchdog resta armato", !!intro.introWatchdog && !intro.started);
  intro.introStartedAt = Date.now() - 4000;
  intro.update();
  check("Intro asset esplosi + clock fermo: update/watchdog -> Title", intro.started === "Title");
  const title = new menu.TitleScene();
  title.create(); // sfondo/hero/bottoni esplodono: menu testuale essenziale
  failMenuAssets = false;
  check("Title asset esplosi: menu 9 voci comunque presente", title.menu.rows.length === 9);
  title.menu.setCursor(2); title.menu.confirm();
  check("Title fallback TRAINING confermabile -> Select", title.started === "Select");
}
{
  const title = new menu.TitleScene();
  title.create();
  check("Title normale: menu centrale 9 voci, nessun messaggio nessuno-stage",
    title.menu.rows.length === 9 && !title.lockMsg.text.includes("nessuno stage"));
}
// Training con stage forzato su Akihabara Old (registry=0):
// Versus/Fight forzano la Training Room, mai la Old nascosta.
{
  const versus = new menu.VersusScene();
  versus.create();
  check("Versus Training: Training Room automatica, niente noStage",
    !versus.noStage && versus.registry.get("stageIdx") === 8);
  versus.goFight();
  check("Versus Training skip -> Fight", versus.started === "Fight");
  const fight = new fightMod.FightScene();
  fight.create();
  check("Fight Training: match su Training Room, mai Old",
    !fight.noStage && !!fight.match && fight.stage?.id === "training-room" &&
    !!fight.trainingMovesText && fight.trainingMovesText.visible);
  fight.update(0, 16);
  check("Fight Training Room update sicuro", !!fight.match);
}
// Non-Training con Old forzata: fallback nuova Akihabara.
{
  const versus = new menu.VersusScene();
  versus.registry.set("mode", "cpu"); versus.registry.set("stageIdx", 0);
  versus.create();
  check("Versus CPU con Old forzata: risolve nuova Akihabara",
    !versus.noStage && versus.registry.get("stageIdx") === 1);
}
check("data condivisa: Akihabara, Sensōji e Training Room sbloccati",
  data.STAGES.filter(st => st.unlocked).map(st => st.id).join() === "akihabara,sensoji,training-room");

// 1) Versus normale: timer 2,6s registrato, transizione a Fight.
{
  const versus = new menu.VersusScene();
  versus.create();
  check("Versus registra timer 2600ms", versus.timers.some(t => t.ms === 2600));
  check("Versus ha watchdog reale", !!versus.versusWatchdog);
  versus.timers.find(t => t.ms === 2600).f();
  check("timer Versus avvia Fight", versus.started === "Fight" && versus.leaving);
  versus.update(); // dopo leaving: nessun errore, nessuna doppia partenza
  check("update Versus dopo leaving è sicuro", versus.started === "Fight");
}

// 2) Fault injection: ann-vs esplode in create DOPO l'armamento timer.
//    Prima del fix timer/goFight non esistevano: VS bloccato per sempre.
{
  failAnnVs = true;
  const versus = new menu.VersusScene();
  assert.throws(() => versus.create(), /ann-vs/);
  failAnnVs = false;
  check("eccezione asset VS: timer già armato", versus.timers.some(t => t.ms === 2600));
  check("eccezione asset VS: goFight già definito", typeof versus.goFight === "function");
  versus.goFight();
  check("eccezione asset VS: skip avvia Fight comunque", versus.started === "Fight");
}

// 3) Fight normale: create completa, video agganciato differito, update ok.
{
  const fight = new fightMod.FightScene();
  fight.create();
  check("Fight create crea match prima del video", !!fight.match && fight.match.phase === "intro");
  check("video non avviato dentro create", !fight.stageVideo);
  await tick();
  check("video DOM differito muto loop playsInline",
    !!fight.stageVideo && fight.stageVideo.muted && fight.stageVideo.loop &&
    fight.stageVideo.playsInline && fight.stageVideo.src.includes("training-room-loop.mp4?v=1.3.7-alpha"));
  check("video DOM playing: opaco, poster/cielo nascosti",
    fight.stageVideo.style.opacity === "1" && !fight.stageImg.visible && !fight.stageSky.visible);
  check("video DOM posizionato su area stage", !!fight.stageVideo.style.width && !!fight.stageVideo.style.left);
  fight.update(0, 16);
  check("Fight update dopo video OK", !!fight.match);
}

// 4) Fault injection: createElement video esplode -> poster, partita viva.
{
  failCreateVideo = true;
  const fight = new fightMod.FightScene();
  fight.create();
  await tick();
  failCreateVideo = false;
  check("createElement video esploso: match vivo, niente video", !!fight.match && !fight.stageVideo);
  fight.update(0, 16);
  check("createElement video esploso: update Fight OK", !!fight.match);
}

// 5) Autoplay rifiutato: niente crash, poster resta, retry possibile.
{
  failPlayVideo = true;
  const fight = new fightMod.FightScene();
  fight.create();
  await tick();
  failPlayVideo = false;
  check("autoplay rifiutato: match vivo, poster visibile",
    !!fight.match && !!fight.stageVideo && fight.stageImg.visible);
  fight.playStageVideo();
  check("retry dopo interazione: video playing, poster nascosto",
    fight.stageVideo.style.opacity === "1" && !fight.stageImg.visible);
  fight.update(0, 16);
  check("autoplay rifiutato: update Fight OK", !!fight.match);
  fight.destroyStageVideo();
  check("destroy DOM: elemento rimosso, poster ripristinato",
    !fight.stageVideo && fight.stageImg.visible && fight.stageSky.visible);
}

// 6) Nessuna dipendenza da requestVideoFrameCallback (bug poster v1.0.11):
//    FakeVideo non lo definisce e il video parte comunque.
{
  const fight = new fightMod.FightScene();
  fight.create();
  await tick();
  check("senza rVFC: video DOM parte comunque",
    !!fight.stageVideo && fight.stageVideo.style.opacity === "1");
  fight.update(0, 16);
  check("senza rVFC: update Fight OK", !!fight.match);
}

console.log(`\n${n} TEST TRANSIZIONE SUPERATI`);
process.exit(0); // watchdog Versus pendenti non devono tenere vivo il test
