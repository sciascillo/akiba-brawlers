// Akiba Brawlers Alpha — Phaser 3 (MIT, gratuito, browser).
import { W, H } from "./data.js?v=1.0.17";
import { BootScene } from "./scenes/BootScene.js?v=1.0.17";
import { IntroScene, TitleScene, SelectScene, StageSelectScene, VersusScene, MatchEndScene } from "./scenes/MenuScenes.js?v=1.0.17";
import { FightScene } from "./scenes/FightScene.js?v=1.0.17";

new Phaser.Game({
  type: Phaser.AUTO,
  parent: "game",
  width: W,
  height: H,
  transparent: true,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    fullscreenTarget: "wrap",
  },
  input: { gamepad: true, activePointers: 4 },
  render: { antialias: true, roundPixels: false },
  scene: [BootScene, IntroScene, TitleScene, SelectScene, StageSelectScene, VersusScene, FightScene, MatchEndScene],
});
