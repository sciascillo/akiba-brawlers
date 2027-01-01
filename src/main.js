// Akiba Brawlers — Phaser 3 (MIT, gratuito, browser).
import { W, H } from "./data.js?v=1.36.4";
import { BootScene } from "./scenes/BootScene.js?v=1.36.4";
import { TitleScene, SelectScene, StageSelectScene, VersusScene, MatchEndScene } from "./scenes/MenuScenes.js?v=1.36.4";
import { FightScene } from "./scenes/FightScene.js?v=1.36.4";
import { installTextPadding } from "./text-padding.js?v=1.36.4";

// Padding anti-ritaglio per le pennellate del font Akiba Brawlers,
// prima che venga creato qualsiasi testo.
installTextPadding();

new Phaser.Game({
  type: Phaser.AUTO,
  parent: "game",
  width: W,
  height: H,
  transparent: true, // video stage DOM dietro il canvas
  backgroundColor: 0x0d0d14,
  // Timeout per file: un asset appeso diventa loaderror (fallback),
  // mai caricamento infinito. Parallelismo moderato: niente saturazione.
  loader: { maxParallelDownloads: 6, timeout: 8000 },
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    fullscreenTarget: "wrap",
  },
  input: { gamepad: true, activePointers: 4 },
  render: { antialias: true, roundPixels: false },
  scene: [BootScene, TitleScene, SelectScene, StageSelectScene, VersusScene, FightScene, MatchEndScene],
});
