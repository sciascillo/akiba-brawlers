// Akiba Brawlers Alpha — Phaser 3 (MIT, gratuito, browser).
import { W, H } from "./data.js?v=1.0.10";
import { BootScene } from "./scenes/BootScene.js?v=1.0.10";
import { IntroScene, TitleScene, SelectScene, StageSelectScene, VersusScene, MatchEndScene } from "./scenes/MenuScenes.js?v=1.0.10";
import { FightScene } from "./scenes/FightScene.js?v=1.0.10";

new Phaser.Game({
  type: Phaser.AUTO,
  parent: "game",
  width: W,
  height: H,
  backgroundColor: "#0d0d14",
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    fullscreenTarget: "wrap",
  },
  input: { gamepad: true, activePointers: 4 },
  render: { antialias: true, roundPixels: false },
  scene: [BootScene, IntroScene, TitleScene, SelectScene, StageSelectScene, VersusScene, FightScene, MatchEndScene],
});
