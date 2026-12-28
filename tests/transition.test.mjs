// Regressione blocco VS v1.0.9/v1.0.10: esegue davvero create/update di
// Versus e Fight con uno stub Phaser, inclusa fault injection su asset e
// video. Il VS deve avanzare sempre e Fight deve partire anche se il
// video esplode: poster + partita giocabile, mai freeze sull'ultimo frame.
import assert from "node:assert";
let n = 0;
const check = (name, cond) => { assert.ok(cond, name); console.log("OK  " + name); n++; };

globalThis.window = {
  addEventListener() {}, removeEventListener() {},
  matchMedia: () => ({ matches: false }),
  AudioContext: class {
    constructor() { this.state = "running"; this.destination = {}; }
    createGain() { return { gain: { value: 0 }, connect() {} }; }
    createDynamicsCompressor() { return { connect() {} }; }
    resume() {}
  },
};
let probeHasRvfc = true;
globalThis.document = {
  hidden: false, addEventListener() {}, removeEventListener() {},
  createElement: () => probeHasRvfc ? { requestVideoFrameCallback() {} } : {},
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
  setFlipX() { return this; } setTint() { return this; } setBlendMode() { return this; }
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

let failAnnVs = false, failLoadVideo = false, failAddVideo = false;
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
        return new Obj("image", x, y, k, f);
      },
      text: (x, y, t) => { const o = new Obj("text", x, y); o.text = t; o.width = 200; return o; },
      rectangle: (x, y) => new Obj("rect", x, y),
      container: (x, y, list = []) => { const o = new Obj("container", x, y); o.list = list; return o; },
      graphics: () => new Obj("graphics"),
      circle: (x, y) => new Obj("circle", x, y),
      video: (x, y, k) => {
        if (failAddVideo) throw new Error("add.video esploso");
        return new Obj("video", x, y, k);
      },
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
    this.cache = { json: { get: () => ({}) }, video: { exists: () => this.videoCached } };
    this.loadHandlers = {};
    this.load = {
      on: (name, f) => { this.loadHandlers[name] = f; },
      off() {},
      video: (...args) => {
        this.videoArgs = args;
        if (failLoadVideo) throw new Error("load.video esploso");
      },
      // Phaser 3.60 processa il VideoFile in modo sincrono: filecomplete
      // dentro load.start(), cioè dentro create() se chiamato lì.
      start: () => { this.videoCached = true;
        this.loadHandlers["filecomplete-video-akihabara-3d-loop"]?.(); },
    };
    this.scale = { toggleFullscreen() {} };
    this.scene = { start: k => { this.started = k; } };
  }
}
globalThis.Phaser = { Scene, BlendModes: { ADD: 1 },
  Math: { FloatBetween: a => a, Between: a => a },
  Display: { Color: { HSVToRGB: () => ({ color: 0 }) } } };

const menu = await import("../src/scenes/MenuScenes.js");
const fightMod = await import("../src/scenes/FightScene.js");
const tick = () => new Promise(r => setTimeout(r, 10));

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
  check("video non avviato dentro create", !fight.videoArgs && !fight.stageVideo);
  await tick();
  check("video caricato differito con firma 3.60 (key,url,noAudio)",
    fight.videoArgs?.length === 3 && fight.videoArgs[2] === true);
  check("video agganciato e visibile a playing", !!fight.stageVideo && fight.stageVideo.visible);
  fight.update(0, 16);
  check("Fight update dopo video OK", !!fight.match);
}

// 4) Fault injection: load.video esplode -> poster, partita giocabile.
{
  failLoadVideo = true;
  const fight = new fightMod.FightScene();
  fight.create();
  await tick();
  failLoadVideo = false;
  check("load.video esploso: match vivo, niente video", !!fight.match && !fight.stageVideo);
  fight.update(0, 16);
  check("load.video esploso: update Fight OK", !!fight.match);
}

// 5) Fault injection: add.video esplode in attach -> poster, partita viva.
{
  failAddVideo = true;
  const fight = new fightMod.FightScene();
  fight.create();
  await tick();
  failAddVideo = false;
  check("add.video esploso: match vivo, niente video", !!fight.match && !fight.stageVideo);
  fight.update(0, 16);
  check("add.video esploso: update Fight OK", !!fight.match);
}

// 6) Browser senza requestVideoFrameCallback: niente Phaser Video.
{
  probeHasRvfc = false;
  const fight = new fightMod.FightScene();
  fight.create();
  await tick();
  probeHasRvfc = true;
  check("senza rVFC: poster, nessun load video", !!fight.match && !fight.videoArgs && !fight.stageVideo);
  fight.update(0, 16);
  check("senza rVFC: update Fight OK", !!fight.match);
}

console.log(`\n${n} TEST TRANSIZIONE SUPERATI`);
process.exit(0); // watchdog Versus pendenti non devono tenere vivo il test
