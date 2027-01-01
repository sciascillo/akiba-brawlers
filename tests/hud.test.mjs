// Regressioni grafiche HUD di Francesco v1.0.15: asset ritagliati,
// caricamento con fallback, annunci, super MAX, combo/counter.
import assert from "node:assert";
import { readFileSync, existsSync, statSync } from "node:fs";
const root = new URL("../", import.meta.url);
const read = p => readFileSync(new URL(p, root), "utf8");
let n = 0;
const check = (name, cond) => { assert.ok(cond, name); console.log("OK  " + name); n++; };

const boot = read("src/scenes/BootScene.js");
const loader = read("src/loader.js");
const fight = read("src/scenes/FightScene.js");
const menu = read("src/scenes/MenuScenes.js");
const match = read("src/game/match.js");
const extract = read("tools/extract_hud.py");

const assets = ["health-p1","health-p2","timer-frame","medal","star","fight","ko",
  "double-ko","perfect","you-win","you-lose","player1","player2","round1","round2","round3",
  "final-round","super-bar","super-max","stun-bar","guard-bar","combo3","combo10","counter"];
for (const a of assets) {
  const p = new URL(`assets/hud/${a}.png`, root);
  check(`asset hud/${a}.png presente e non vuoto`, existsSync(p) && statSync(p).size > 500);
  // PNG con alpha (color type 6) o palette+alpha: firma + IHDR
  const buf = readFileSync(p);
  check(`asset hud/${a}.png è PNG valido`, buf.subarray(1, 4).toString() === "PNG");
}
check("HUD caricato lazy in Fight/Versus, non in Boot", loader.includes('queueImage(scene, "hud-" + name') && !boot.includes("assets/hud"));
check("script estrazione riproducibile", extract.includes("BOXES") && extract.includes("flood"));
// v1.0.15: asset migliorati a 2x (dimensioni IHDR PNG big-endian).
const pngSize = a => { const b = readFileSync(new URL(`assets/hud/${a}.png`, root));
  return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
check("asset HUD upscale 2x nitidi", pngSize("health-p1")[0] >= 1000 &&
  pngSize("fight")[0] >= 500 && pngSize("timer-frame")[0] >= 260 &&
  pngSize("super-max")[0] >= 540);
check("estrazione con enhance/contorno annunci",
  extract.includes("def enhance") && extract.includes("OUTLINE") &&
  extract.includes("ImageEnhance.Sharpness") && extract.includes("MaxFilter"));
check("mockup HUD locale presente", existsSync(new URL("tools/mockup_hud.py", root)));
check("niente nomi Ryu/Ken/Chun-Li/Akuma negli asset HUD",
  !/ryu|ken|chun|akuma/i.test(assets.join(" ")) && !extract.includes('"ryu"'));
check("cornici vita dinamiche, niente ghost sostituita dalla super", fight.includes("hud-health-p") && !fight.includes("ghostFrac"));
check("vita cambia colore verde/giallo/rosso", fight.includes("0x39d353") && fight.includes("0xffb020") && fight.includes("0xff2233"));
check("ritratti reali nel rombo HUD", fight.includes('"portrait-" + CHARS[this.chosen[i]].id'));
check("timer cornice sheet + numero dinamico", fight.includes("hud-timer-frame") && fight.includes("this.timerText.setText"));
check("punti round medaglie/stelle", fight.includes("hud-medal") && fight.includes("hud-star") && fight.includes("roundIcons"));
check("super nello slot sotto vita con MAX a energia piena", fight.includes("hud-super-bar") && fight.includes("hud-super-max") && fight.includes("enFrac >= 1"));
check("barrette STUN/GUARD ripristinate come v1.36.5",
  fight.includes("hud-stun-bar") && fight.includes("hud-guard-bar") &&
  fight.includes('"STUN"') && fight.includes('"GUARD"') &&
  loader.includes('"stun-bar"') && loader.includes('"guard-bar"'));
check("niente super in basso", !fight.includes("684") && !fight.includes("677"));
// Regressione v1.36.7: riempimento disegnato su graphics depth 57 sotto
// l'asset super depth 58 = barra sempre piena/inutile. Deve stare sopra.
check("riempimento super sopra asset e proporzionale P1/P2",
  fight.includes("this.superFill = this.add.graphics().setDepth(59)") &&
  fight.includes('"hud-super-bar", 413, 26, 58') &&
  fight.includes("const enW = bw * enFrac, ex = i === 0 ? bx : bx + bw - enW") &&
  fight.includes("sg.fillStyle(0x29b6ff, 1).fillRect(ex, 87, enW, 9)") &&
  !fight.includes("\n          g.fillStyle(0x29b6ff, 1).fillRect(ex, 87, enW, 9)"));
check("MAX super solo a energia 100 con label coerente",
  fight.includes("const full = enFrac >= 1") &&
  fight.includes('(full ? " SUPER MAX!" : " SUPER")'));
check("fallback HUD senza asset", fight.includes("Fallback senza asset") && fight.includes("hudTex"));
check("annunci FIGHT/KO/DOUBLE/PERFECT/FINAL (niente READY)",
  ["hud-fight","hud-ko","hud-double-ko","hud-perfect","hud-final-round"].every(k => fight.includes(k)) &&
  !fight.includes("hud-ready") && !loader.includes('"ready"'));
check("match intro ROUND -> FIGHT diretto senza READY",
  !match.includes('"READY"') && match.includes('fx("announce", "FIGHT!")'));
check("match PERFECT solo vittoria senza danni", match.includes("this.perfect = ko") && match.includes('fx("announce", "PERFECT")'));
check("pareggio annuncia DOUBLE K.O.", match.includes('"DOUBLE K.O."'));
check("counter rilevato su colpo durante attacco avversario",
  match.includes('fx("counter", att.side)') && fight.includes("showCounter"));
check("niente CRITICAL inventato", !fight.includes("hud-critical") && !match.includes("CRITICAL"));
check("combo badge 3/10 HIT + contatore dinamico",
  fight.includes("hud-combo3") && fight.includes("hud-combo10") && fight.includes('" COLPI!"'));
check("MatchEnd YOU WIN/YOU LOSE", menu.includes("menu-label-you-win") && menu.includes("menu-label-you-lose"));
// v1.0.15 layout/leggibilità
check("velo HUD graduale senza barra nera", fight.includes("fillGradientStyle(0x05050f") &&
  fight.includes("fillRect(0, 0, W, 168)"));
check("cornici vita più grandi con ombra", fight.includes("532, 99") && fight.includes("hudShadow"));
check("ritratto a rombo con maschera e bordo accent",
  fight.includes("createGeometryMask") && fight.includes('tex.has("hud")') &&
  loader.includes('por.add("hud"'));
check("vita segmentata con bordo luminoso e pulsazione bassa",
  fight.includes("bw * k / 10") && fight.includes("hpFrac <= .25"));
check("timer più grande, pulsazione ultimi 10s",
  fight.includes("164, 102") && fight.includes("lowTime"));
check("medaglie/stelle visibili da spente con pop",
  fight.includes("setTint(0x8a93a3)") && fight.includes("prevWins"));
check("super P1/P2 speculari sotto vita con bagliore MAX",
  fight.includes('" SUPER MAX!"') && fight.includes("superGlows") &&
  fight.includes("327 : W - 327") && fight.includes("245 : W - 245") && fight.includes("W - 410"));
check("annunci con ombra sincronizzata e hold brevi",
  fight.includes("announceShadow") && fight.includes('txt === "FIGHT!" ? 500'));
check("combo pop a ogni colpo", fight.includes("prevCombo") && fight.includes("setScale(1.22)"));
check("MatchEnd risultato grande con ombra", menu.includes("resultShadow") && menu.includes("348"));
// v1.0.16: piastra nome trapezoidale copre del tutto PLAYER 1/2 stampato
// (etichetta + ombra offset), nome reale centrato sulla piastra.
check("piastra nome copre PLAYER 1/2 stampato e ombra",
  fight.includes("[[90, 13], [244, 13], [262, 52], [108, 52]]") &&
  fight.includes("[[W - 244, 13], [W - 90, 13], [W - 108, 52], [W - 262, 52]]") &&
  fight.includes("fillPoints(plate, true)"));
check("nome reale centrato su piastra con shrink nomi lunghi",
  fight.includes("i === 0 ? 176 : W - 176, 32") &&
  fight.includes("if (t.width > 154 && t.setFontSize)"));
check("versione 1.36.8 coerente", read("package.json").includes('"1.36.8"') &&
  read("index.html").includes("v1.36") && fight.includes("?v=1.36.8"));
check("Training: mosse e combo a schermo con speciale/ultra del personaggio",
  fight.includes("trainingMovesText") && fight.includes("MOSSE —") &&
  fight.includes("COMBO") && fight.includes("F→F→G") &&
  fight.includes("S+F→S+F→S+G") && fight.includes("tc.special") &&
  fight.includes("ULTRA") && fight.includes("tc.super") &&
  fight.includes("avversario fermo") && fight.includes("Ultra 100%"));
console.log(`\n${n} TEST HUD SUPERATI`);
