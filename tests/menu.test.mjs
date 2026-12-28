// Regressione blocco StageSelect (v1.0.6): niente riferimenti inesistenti,
// niente maschere geometriche sulle card, cache-busting moduli, reset scene.
import assert from "node:assert";
import { readFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = p => readFileSync(new URL(p, root), "utf8");
let n = 0;
const check = (name, cond) => { assert.ok(cond, name); console.log("OK  " + name); n++; };

const menu = read("src/scenes/MenuScenes.js");
const boot = read("src/scenes/BootScene.js");
const index = read("index.html");
const pkg = JSON.parse(read("package.json"));
const v = pkg.version;

check("niente scene.make inesistente in MenuScenes", !menu.includes("scene.make"));
check("niente maschere geometriche sulle card stage",
  !menu.includes("createGeometryMask") && !menu.includes("setMask"));
check("card stage usa frame card", menu.includes('"stage-" + st.id, "card"'));
check("BootScene registra frame card per ogni stage",
  boot.includes('tex.add("card"') && boot.includes("for (const st of STAGES)"));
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
  "src/game/match.js", "src/scenes/BootScene.js", "src/scenes/MenuScenes.js",
  "src/scenes/FightScene.js"]) {
  const imports = [...read(f).matchAll(/from "(\.[^"]+)"/g)].map(m => m[1]);
  check(`import con cache-busting in ${f}`,
    imports.length > 0 && imports.every(i => i.endsWith(`.js?v=${v}`)));
}

console.log(`\n${n} TEST MENU SUPERATI`);
