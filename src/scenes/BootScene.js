// Boot essenziale (v1.2.1): intro WebP + sfondo menu + 9 bottoni
// centrali + hero sciascillo/Bass (<1 MB). Scadenza dura 7s: se un
// asset si appende, si entra nel menu con fallback a codice invece di
// restare su canvas blu vuoto. Il resto si carica per schermata.
import { W, H, resolveStageIdx } from "../data.js?v=1.2.1";
import { installKeyboard } from "../input.js?v=1.2.1";
import { beginSceneLoad, queueBootAssets, ensureGeneratedTextures,
  hideLoading, BOOT_DEADLINE_MS } from "../loader.js?v=1.2.1";

export class BootScene extends Phaser.Scene {
  constructor() { super("Boot"); }
  defaults() {
    if (this.bootReady) return;
    this.bootReady = true;
    ensureGeneratedTextures(this);
    this.registry.set("mode", "cpu");
    this.registry.set("difficulty", "normale");
    this.registry.set("chosen", [0, 2]);
    this.registry.set("stageIdx", resolveStageIdx(0));
    this.registry.set("arcade", null);
  }
  preload() {
    installKeyboard();
    this.bootReady = false;
    this.cameras.main.setBackgroundColor(0x0d0d14);
    // Barra canvas di riserva sotto l'overlay DOM (stessa percentuale):
    // se il DOM non fosse disponibile, niente canvas vuoto comunque.
    const title = this.add.text(W/2, H/2 - 90, "AKIBA BRAWLERS ALPHA", {
      fontFamily: "Arial Black, sans-serif", fontSize: "44px", fontStyle: "italic", color: "#ffffff",
      stroke: "#8f0a18", strokeThickness: 8 }).setOrigin(.5);
    this.add.text(W/2, H/2 - 38, "CARICAMENTO MENU…", {
      fontFamily: "Arial, sans-serif", fontSize: "20px", color: "#ffb020" }).setOrigin(.5);
    const barBg = this.add.graphics().fillStyle(0x14141c, 1).fillRoundedRect(W/2 - 280, H/2, 560, 22, 11)
      .lineStyle(2, 0x5a1a24, 1).strokeRoundedRect(W/2 - 280, H/2, 560, 22, 11);
    const bar = this.add.graphics();
    const pct = this.add.text(W/2, H/2 + 52, "0%", {
      fontFamily: "Arial, sans-serif", fontSize: "20px", color: "#ffffff" }).setOrigin(.5);
    title.setDepth(3); barBg.setDepth(1); bar.setDepth(2); pct.setDepth(3);
    beginSceneLoad(this, "Caricamento menu…", () => queueBootAssets(this), v => {
      bar.clear().fillStyle(0xff2233, 1).fillRoundedRect(W/2 - 276, H/2 + 4, 552 * v, 14, 7);
      pct.setText(Math.round(v * 100) + "%");
    }, {
      deadlineMs: BOOT_DEADLINE_MS,
      onDeadline: () => {
        // Fallback immediato: stop loader appeso, menu con ciò che c'è
        // (sfondo/hero/bottoni mancanti hanno fallback a codice/testo).
        console.warn("[ABA load] Boot oltre scadenza: entro nel menu con fallback");
        try { this.load.reset?.(); } catch (e) { /* loader già fermo */ }
        this.defaults();
        hideLoading();
        this.scene.start("Title");
      },
    });
  }
  create() {
    this.defaults();
    hideLoading();
    this.scene.start("Intro");
  }
}
