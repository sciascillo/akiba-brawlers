// Akiba Brawlers Alpha — Phaser 3 (MIT, gratuito, browser).
import { W, H } from "./data.js?v=1.3.11-alpha";
import { BootScene } from "./scenes/BootScene.js?v=1.3.11-alpha";
import { IntroScene, TitleScene, SelectScene, StageSelectScene, VersusScene, MatchEndScene } from "./scenes/MenuScenes.js?v=1.3.11-alpha";
import { FightScene } from "./scenes/FightScene.js?v=1.3.11-alpha";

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
  scene: [BootScene, IntroScene, TitleScene, SelectScene, StageSelectScene, VersusScene, FightScene, MatchEndScene],
});
