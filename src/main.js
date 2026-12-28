// Akiba Brawlers Alpha — Phaser 3 (MIT, gratuito, browser).
import { W, H } from "./data.js";
import { BootScene } from "./scenes/BootScene.js";
import { IntroScene, TitleScene, SelectScene, StageSelectScene, VersusScene, MatchEndScene } from "./scenes/MenuScenes.js";
import { FightScene } from "./scenes/FightScene.js";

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
  fps: { target: 60, forceSetTimeOut: true },
  input: { gamepad: true },
  render: { antialias: true, roundPixels: false },
  scene: [BootScene, IntroScene, TitleScene, SelectScene, StageSelectScene, VersusScene, FightScene, MatchEndScene],
});
