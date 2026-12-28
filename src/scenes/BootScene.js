// Boot leggero (v1.1.1): solo intro + menu principale (~2,4 MB invece
// dei ~30 MB del preload monolitico v1.1.0). Il resto si carica per
// schermata via src/loader.js, con overlay DOM e percentuale vera.
import { W, H, resolveStageIdx } from "../data.js?v=1.1.1";
import { installKeyboard } from "../input.js?v=1.1.1";
import { beginSceneLoad, queueBootAssets, registerStageCard,
  registerPortraitFrames, ensureGeneratedTextures, hideLoading } from "../loader.js?v=1.1.1";

export class BootScene extends Phaser.Scene {
  constructor() { super("Boot"); }
  preload() {
    installKeyboard();
    this.cameras.main.setBackgroundColor(0x0d0d14);
    // Barra canvas di riserva sotto l'overlay DOM (stessa percentuale):
    // se il DOM non fosse disponibile, niente canvas vuoto comunque.
    const title = this.add.text(W/2, H/2 - 90, "AKIBA BRAWLERS ALPHA", {
      fontFamily: "Arial Black, sans-serif", fontSize: "44px", fontStyle: "italic", color: "#ffffff",
      stroke: "#8f0a18", strokeThickness: 8 }).setOrigin(.5);
    this.add.text(W/2, H/2 - 38, "CARICAMENTO…", {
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
    });
  }
  create() {
    registerStageCard(this, 0);
    registerPortraitFrames(this, 0);
    registerPortraitFrames(this, 1);
    ensureGeneratedTextures(this);
    this.registry.set("mode", "cpu");
    this.registry.set("difficulty", "normale");
    this.registry.set("chosen", [0, 2]);
    this.registry.set("stageIdx", resolveStageIdx(0));
    this.registry.set("arcade", null);
    hideLoading();
    this.scene.start("Intro");
  }
}
