// Regressione v1.0.8: solo sciascillo/Bass/Zechs sbloccati e audio senza
// accavallamenti nei menu (una musica, voci in coda, SFX deduplicati).
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { CHARS, isCharUnlocked, unlockedCharIndexes, resolveCharIdx,
  randomUnlockedCharIdx, arcadeOrderFor } from "../src/data.js";

const root = new URL("../", import.meta.url);
const read = p => readFileSync(new URL(p, root), "utf8");
let n = 0;
const check = (name, cond) => { assert.ok(cond, name); console.log("OK  " + name); n++; };

check("5 personaggi presenti", CHARS.length === 5);
check("sbloccati solo sciascillo, Bass e Zechs",
  CHARS.filter(c => c.unlocked).map(c => c.id).join(",") === "sciascillo,bass,zechs");
check("Momo ed Enigmimmo bloccati",
  CHARS[3].id === "momo" && CHARS[3].unlocked === false &&
  CHARS[4].id === "enigmimmo" && CHARS[4].unlocked === false);
check("isCharUnlocked", isCharUnlocked(0) && isCharUnlocked(1) && isCharUnlocked(2) &&
  !isCharUnlocked(3) && !isCharUnlocked(4) && !isCharUnlocked(-1) && !isCharUnlocked(undefined));
check("unlockedCharIndexes = [0,1,2]",
  JSON.stringify(unlockedCharIndexes()) === "[0,1,2]");
check("resolveCharIdx tiene gli sbloccati",
  [0, 1, 2].every(i => resolveCharIdx(i) === i));
check("resolveCharIdx blocca Momo/Enigmimmo e input invalidi",
  [3, 4, 99, -1, undefined, null, "x"].every(i => resolveCharIdx(i) === 0));
check("randomUnlockedCharIdx mai bloccati",
  [0, .2, .34, .5, .67, .99, 1].every(r => [0, 1, 2].includes(randomUnlockedCharIdx(() => r))));
for (const me of [0, 1, 2]) {
  const order = arcadeOrderFor(me, () => .42);
  check(`Arcade da ${CHARS[me].name}: avversari sbloccati + mirror finale`,
    order.length === 3 && order[2] === me &&
    order.slice(0, 2).every(j => [0, 1, 2].includes(j) && j !== me) &&
    new Set(order.slice(0, 2)).size === 2);
}
check("Arcade da indice bloccato risolve a sciascillo",
  arcadeOrderFor(3, () => 0)[2] === 0);

const menu = read("src/scenes/MenuScenes.js");
const fight = read("src/scenes/FightScene.js");
const match = read("src/game/match.js");
check("Select mostra BLOCCATO con lucchetto per i personaggi",
  (menu.match(/BLOCCATO • IN ARRIVO/g) || []).length >= 2 && menu.includes("isCharUnlocked(i)"));
check("Select conferma impossibile su personaggio bloccato",
  menu.includes("if (!isCharUnlocked(this.cursor)) { this.denied(); return; }"));
check("Arcade usa arcadeOrderFor (niente avversari bloccati)",
  menu.includes("arcadeOrderFor(i)") &&
  !menu.includes("CHARS.map((c, j) => j).filter(j => j !== i)"));
check("Versus/MatchEnd risolvono personaggi bloccati",
  (menu.match(/\.map\(resolveCharIdx\)/g) || []).length >= 2 &&
  menu.includes("resolveCharIdx(arcade.order[arcade.step])"));
check("FightScene e Match mai personaggi bloccati in partita",
  fight.includes('.map(resolveCharIdx)') && match.includes("chosen.map(resolveCharIdx)"));

/* Audio anti-accavallamento */
const audio = read("src/audio.js");
check("una sola musica: deck con crossfade e stop del vecchio",
  audio.includes("const decks") && audio.includes("fadeDeck(oldDeck, 0") &&
  audio.includes("oldDeck.pause()"));
check("stessa traccia mai riavviata", audio.includes("if (src === currentTrack)"));
check("voci in coda, una alla volta, niente doppioni",
  audio.includes("voiceQueue") && audio.includes("voiceQueue.includes(n)") &&
  audio.includes("playNextVoice"));
check("stopVoices ferma voce e coda", audio.includes("export function stopVoices()"));
check("SFX deduplicati per nome", audio.includes("sfxGate") &&
  audio.includes('sfxGate("confirm", 280)') && audio.includes('sfxGate("select", 70)'));
check("conferma senza setTimeout nella scena successiva",
  !audio.includes("setTimeout(() => tone(990") && audio.includes("tone(990, .15, \"square\", .1, 0, .08)"));
check("audioInit non riaccende musica in pausa",
  !/export function audioInit\(\) \{[^}]*resumeBgm\(\)/.test(audio) &&
  audio.includes("gameSuspended"));
check("pausa sospende musica e voce",
  audio.includes("export function pauseBgm()") && audio.includes("currentVoiceEl.pause()"));
check("scheda nascosta sospende audio",
  audio.includes("visibilitychange") && audio.includes("hiddenSuspended"));
check("muto ferma le voci in corso", audio.includes("if (audioState.muted) stopVoices()"));
check("annuncio scegli-eroe non ripetuto al passo 2",
  menu.includes('if (this.step === 0) voice("scegli-eroe")'));
check("uscite menu fermano le voci pendenti",
  (menu.match(/stopVoices\(\)/g) || []).length >= 4);
check("uscita Fight al menu ferma le voci", fight.includes("stopVoices(); resumeBgm()"));
const input = read("src/input.js");
check("keydown repeat ignorato (niente audio/pressed ripetuti)",
  input.includes("if (e.repeat) return;"));

console.log(`\n${n} TEST PERSONAGGI/AUDIO SUPERATI`);
