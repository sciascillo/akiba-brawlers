import assert from "node:assert";
import { readFileSync } from "node:fs";
import { brushPadding, installTextPadding } from "../src/text-padding.js";

let n = 0;
const check = (name, fn) => { fn(); n++; console.log("ok -", name); };

check("padding simmetrico ampio per voci menu 28px italic", () => {
  const p = brushPadding({ fontSize: "28px", fontStyle: "italic", strokeThickness: 5 });
  assert.equal(p.left, p.right);
  assert.equal(p.top, p.bottom);
  assert.ok(p.left >= 20 && p.top >= 20, JSON.stringify(p));
});
check("padding cresce con dimensione e contorno (annunci 72px)", () => {
  const p = brushPadding({ fontSize: "72px", strokeThickness: 8 });
  assert.ok(p.left >= 44 && p.top >= 42, JSON.stringify(p));
});
check("padding esistente più grande viene preservato", () => {
  const p = brushPadding({ fontSize: "16px", padding: { x: 30, y: 2 } });
  assert.equal(p.left, 30);
  assert.ok(p.top > 2);
});
check("installazione patcha setStyle una sola volta", () => {
  class FakeText { setStyle(style) { this.style = style; return this; } }
  globalThis.Phaser = { GameObjects: { Text: FakeText } };
  assert.equal(installTextPadding(), true);
  assert.equal(installTextPadding(), false);
  const t = new FakeText().setStyle({ fontSize: "28px", strokeThickness: 5 });
  assert.ok(t.style.padding.left >= 20 && t.style.padding.top >= 20);
  delete globalThis.Phaser;
});
check("main installa il padding prima di Phaser.Game", () => {
  const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  assert.ok(main.indexOf("installTextPadding()") < main.indexOf("new Phaser.Game"));
});
console.log(`font-padding: ${n} controlli ok`);
