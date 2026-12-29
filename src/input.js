// Input unificato: tastiera, gamepad PlayStation, touch (stato condiviso).
import { audioInit } from "./audio.js?v=1.3.10-alpha";

export const P1 = { left:"KeyA", right:"KeyD", jump:"KeyW", crouch:"KeyS", punch:"KeyF", kick:"KeyG",
  special:"KeyH", super:"KeyU", throw:"KeyJ", dash:"ShiftLeft", taunt:"KeyT" };
export const P2 = { left:"ArrowLeft", right:"ArrowRight", jump:"ArrowUp", crouch:"ArrowDown", punch:"Comma",
  kick:"Period", special:"Slash", super:"Quote", throw:"KeyK", dash:"ShiftRight", taunt:"KeyL" };

const keys = new Set(), pressed = new Set();
const keySources = new Map(); // code -> Set di sorgenti (tastiera/pad): il rilascio di una non cancella l'altra
export const touchState = {}; // code -> bool, scritto dai pulsanti touch in FightScene

function setKey(code, down, source = "kb") {
  let srcs = keySources.get(code);
  if (!srcs) { srcs = new Set(); keySources.set(code, srcs); }
  if (down) { if (!keys.has(code)) pressed.add(code); srcs.add(source); keys.add(code); }
  else { srcs.delete(source); if (srcs.size === 0) keys.delete(code); }
}
function clearAllInput() {
  keys.clear(); pressed.clear(); keySources.clear();
  for (const k in touchState) touchState[k] = false;
  padPrev.forEach(p => { for (const k in p) p[k] = false; });
}
let installed = false;
export function installKeyboard() {
  if (installed) return; installed = true;
  window.addEventListener("keydown", e => {
    if (["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Space","Slash","Quote"].includes(e.code)) e.preventDefault();
    if (e.repeat) return; // tasto tenuto: niente pressed/audioInit ripetuti
    audioInit(); setKey(e.code, true);
  });
  window.addEventListener("keyup", e => setKey(e.code, false));
  window.addEventListener("blur", clearAllInput);
  document.addEventListener("visibilitychange", () => { if (document.hidden) clearAllInput(); });
}
export function wasPressed(code) { return pressed.has(code); }
export function clearPressed() { pressed.clear(); }

/** Stato input umano per un giocatore: held + pressed (P) per ogni azione. */
export function humanInput(map) {
  const o = {};
  for (const k in map) {
    o[k] = keys.has(map[k]) || !!touchState[map[k]];
    o[k + "P"] = pressed.has(map[k]) || !!touchState[map[k] + "P"];
  }
  if (map === P2) {
    o.punchP = o.punchP || pressed.has("Numpad1");
    o.kickP = o.kickP || pressed.has("Numpad2");
    o.specialP = o.specialP || pressed.has("Numpad3");
  }
  return o;
}
/** Lettera Minatoria: comandi invertiti (umano e CPU) finche' dura
 *  confuseT. Sinistra<->destra, salto<->accovacciato, pugno<->calcio,
 *  speciale<->super. Muta e ritorna l'input. */
export function invertInput(inp) {
  const sw = (a, b) => { const v = inp[a]; inp[a] = inp[b]; inp[b] = v; };
  sw("left", "right"); sw("leftP", "rightP");
  sw("jump", "crouch"); sw("jumpP", "crouchP");
  sw("punchP", "kickP"); sw("specialP", "superP");
  return inp;
}
export function emptyInput() {
  return { left:false,right:false,jump:false,crouch:false,leftP:false,rightP:false,jumpP:false,crouchP:false,
    punchP:false,kickP:false,specialP:false,superP:false,throwP:false,dashP:false,tauntP:false };
}

/**
 * Gamepad PlayStation (mapping standard):
 * ○(1) conferma/salto, ✕(0) annulla, □(2) pugno, △(3) calcio,
 * L1(4) provocazione, R1(5) speciale, L2(6) dash, R2(7) super,
 * L3(10) presa, Start(9) pausa, D-pad(12-15) + analogico.
 */
const padPrev = [{}, {}];
export function pollPads() {
  if (!navigator.getGamepads) return;
  const maps = [P1, P2], pads = navigator.getGamepads();
  for (let i = 0; i < 2; i++) {
    const p = pads[i];
    if (!p || !p.connected) {
      for (const code in padPrev[i]) if (padPrev[i][code]) { setKey(code, false, "pad" + i); padPrev[i][code] = false; }
      continue;
    }
    const b = n => !!(p.buttons[n] && p.buttons[n].pressed);
    const ax = p.axes[0] || 0, ay = p.axes[1] || 0, m = maps[i];
    const state = {
      [m.left]: b(14) || ax < -.45, [m.right]: b(15) || ax > .45,
      [m.jump]: b(12) || ay < -.55 || b(1), [m.crouch]: b(13) || ay > .55,
      [m.punch]: b(2), [m.kick]: b(3), [m.special]: b(5), [m.super]: b(7),
      [m.throw]: b(10), [m.dash]: b(6), [m.taunt]: b(4),
      Enter: b(1), Escape: b(0), KeyP: b(9),
    };
    for (const code in state) {
      if (state[code] && !padPrev[i][code]) { audioInit(); setKey(code, true, "pad" + i); }
      else if (!state[code] && padPrev[i][code]) setKey(code, false, "pad" + i);
      padPrev[i][code] = state[code];
    }
  }
}
