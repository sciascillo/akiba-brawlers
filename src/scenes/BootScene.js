// Boot + Preload con barra di caricamento vera, stile console.
import { W, H, CHARS, STAGES, resolveStageIdx } from "../data.js?v=1.1.0";
import { installKeyboard } from "../input.js?v=1.1.0";

export class BootScene extends Phaser.Scene {
  constructor() { super("Boot"); }
  preload() {
    installKeyboard();
    this.cameras.main.setBackgroundColor(0x0d0d14);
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
    this.load.on("progress", v => {
      bar.clear().fillStyle(0xff2233, 1).fillRoundedRect(W/2 - 276, H/2 + 4, 552 * v, 14, 7);
      pct.setText(Math.round(v * 100) + "%");
    });
    this.load.on("loaderror", file => {
      // Il logo Alpha vero viene reinserito in pubblicazione: se manca in
      // locale si usa il titolo testuale, senza bloccare il caricamento.
      if (file.key !== "logo-alpha") console.warn("Asset non caricato:", file.key, file.src);
    });

    const L = this.load;
    L.image("logo-alpha", "assets/logo-alpha.png");
    // Sheet complete per personaggio (tools/build_sheets.py): 31 animazioni
    // con frame semantici, palette normale + mirror.
    for (const c of CHARS) {
      L.image("sheet-" + c.id, `assets/sheets/${c.id}.webp`);
      L.image("sheet-" + c.id + "-mirror", `assets/sheets/${c.id}-mirror.webp`);
      L.json("sheet-" + c.id + "-atlas", `assets/sheets/${c.id}.json`);
      L.json("sheet-" + c.id + "-mirror-atlas", `assets/sheets/${c.id}-mirror.json`);
    }
    // Atlas originale solo come fallback se una sheet manca/non si carica.
    L.image("sprites", "assets/sprites.webp");
    L.image("sprites-mirror", "assets/sprites-mirror.webp");
    L.json("atlas", "assets/atlas.json");
    L.json("atlas-mirror", "assets/atlas-mirror.json");
    L.image("intro", "assets/intro-aislop-v2.png");
    L.image("maids", "assets/maids-v2.png");
    for (const st of STAGES) L.image("stage-" + st.id, st.file);
    // Niente frame TV/treno Akihabara: lo stage è il video-sfondo 3D,
    // caricato solo in FightScene (menu non bloccato), poster = stage-akihabara.
    L.image("torre", "assets/stages/den-den-town-torre.png");
    L.image("npc", "assets/stages/kabukicho-npc.png");
    L.image("kiryu", "assets/stages/kabukicho-kiryu.png");
    L.image("majima", "assets/stages/kabukicho-majima.png");
    L.image("odaiba-sheet", "assets/stages/odaiba-sheet.jpg");
    L.image("odaiba-crowd", "assets/stages/odaiba-folla.png");
    for (const n of ["round1","round2","round3","fight","ko","tempo","vs"]) L.image("ann-" + n, `assets/annunci/${n}.png`);
    // Grafiche HUD di Francesco (sheet ritagliato in assets/hud/, vedi
    // tools/extract_hud.py). Se un file manca, Fight usa il fallback
    // disegnato a codice: la partita non si blocca mai per l'HUD.
    for (const n of ["health-p1","health-p2","timer-frame","medal","star","fight","ko",
      "double-ko","perfect","you-win","you-lose","player1","player2","round1","round2","round3",
      "final-round","super-bar","super-max","combo3","combo10","counter","stun-bar","guard-bar"])
      L.image("hud-" + n, `assets/hud/${n}.png`);
    for (const c of CHARS) {
      L.image("portrait-" + c.id, c.portrait);
      L.image("eyes-" + c.id, c.eyes);
    }
    for (const id of ["zaku","emil","renault-ft","lettera","cart-0","cart-1","cart-2","cart-3","cart-4","cart-5"])
      L.image("spec-" + id, `assets/specials/${id}.png`);
    // Asset menu ricreati a codice (tools/build_menu.py): placche/pulsanti
    // concept, badge, frecce, fiamme/fulmini e titoli selezione. Se un
    // file manca, MenuScenes usa fallback placca/testo senza bloccarsi.
    for (const n of ["btn-arcade-mode","btn-versus-cpu","btn-2-giocatori","btn-training",
      "btn-cpu-vs-cpu","btn-online-battle","btn-challenges","btn-options","btn-exit",
      "btn-start","btn-select","btn-confirm","btn-cancel","btn-back","btn-next",
      "btn-previous","plate-main","plate-main-red","plate-small","plate-wide","btn-glow",
      "arrow-right","arrow-left","arrow-up","arrow-down","badge-new","badge-locked",
      "badge-in-arrivo","flame","bolt-cyan","bolt-gold","title-choose-hero",
      "title-choose-stage"])
      L.image("menu-" + n, `assets/menu/${n}.png`);
    title.setDepth(3); barBg.setDepth(1); bar.setDepth(2); pct.setDepth(3);
  }
  create() {
    // Frame semantici delle sheet per personaggio (ancora ai piedi via ax
    // nell'atlas JSON, applicata in FightScene.drawFighter).
    for (const c of CHARS) {
      for (const suffix of ["", "-mirror"]) {
        const tex = this.textures.get("sheet-" + c.id + suffix);
        const atlas = this.cache.json.get("sheet-" + c.id + suffix + "-atlas") || {};
        if (tex.key === "__MISSING") continue; // fallback legacy in FightScene
        for (const name in atlas) {
          const [x, y, w, h] = atlas[name];
          if (!tex.has(name)) tex.add(name, 0, x, y, w, h);
        }
      }
    }
    // Frame sprite dagli atlas del principale (fallback legacy).
    for (const [texKey, atlasKey, prefix] of [["sprites","atlas","f-"],["sprites-mirror","atlas-mirror","fm-"]]) {
      const tex = this.textures.get(texKey);
      const atlas = this.cache.json.get(atlasKey) || {};
      if (tex.key === "__MISSING") continue;
      for (const name in atlas) {
        const [x, y, w, h] = atlas[name];
        if (!tex.has(prefix + name)) tex.add(prefix + name, 0, x, y, w, h);
      }
    }
    // Crop stage/NPC riusabili.
    const crops = [
      ["maids", "maid-", [[7,0,139,232],[167,0,128,232],[331,0,111,232],[489,0,111,232],[645,0,120,232],[774,0,150,232],[932,0,145,232],[0,232,154,232],[154,232,154,232],[308,232,154,232],[462,232,154,232],[616,232,137,232],[799,232,102,232],[951,232,106,232],[7,464,139,232],[154,464,154,232],[308,464,146,232],[463,464,153,232],[616,464,154,232],[775,464,140,232],[933,464,143,232],[21,696,111,232],[163,696,133,232],[330,696,113,232],[490,696,104,232],[621,696,148,232],[770,696,149,232],[929,696,149,232]]],
    ];
    for (const [texKey, prefix, rects] of crops) {
      const tex = this.textures.get(texKey);
      if (tex.key === "__MISSING") continue;
      rects.forEach((r, i) => { if (!tex.has(prefix + i)) tex.add(prefix + i, 0, r[0], r[1], r[2], r[3]); });
    }
    const npcTex = this.textures.get("npc");
    if (npcTex.key !== "__MISSING")
    for (let i = 0; i < 6; i++) for (let pose = 0; pose < 3; pose++)
      if (!npcTex.has(`npc-${i}-${pose}`)) npcTex.add(`npc-${i}-${pose}`, 0, i * 160, pose * 280, 160, 280);
    for (const [key, n] of [["kiryu", 17], ["majima", 24]]) {
      const tex = this.textures.get(key);
      if (tex.key === "__MISSING") continue;
      for (let i = 0; i < n; i++) if (!tex.has(key + "-" + i)) tex.add(key + "-" + i, 0, i * 84, 0, 84, 100);
    }
    // Frame card per StageSelect: crop centrale in proporzione 276x140 su
    // ogni stage, così le card non usano maschere geometriche a runtime.
    for (const st of STAGES) {
      const tex = this.textures.get("stage-" + st.id);
      if (tex.key === "__MISSING" || tex.has("card")) continue;
      const src = tex.getSourceImage();
      const target = 276 / 140;
      let cw = src.width, ch = src.width / target;
      if (ch > src.height) { ch = src.height; cw = src.height * target; }
      tex.add("card", 0, (src.width - cw) / 2, (src.height - ch) / 2, cw, ch);
    }
    // Frame "cover" occhi/ritratti: crop centrale in proporzione di
    // destinazione, così MatchEnd/card non stirano le immagini.
    // Gli occhi compaiono solo a fine match, sopra il vincitore.
    for (const c of CHARS) {
      const eyes = this.textures.get("eyes-" + c.id);
      if (eyes.key !== "__MISSING" && !eyes.has("end")) {
        const s = eyes.getSourceImage(), ratio = W / 168;
        const ch = Math.min(s.height, s.width / ratio);
        eyes.add("end", 0, 0, (s.height - ch) / 2, s.width, ch);
      }
      const por = this.textures.get("portrait-" + c.id);
      if (por.key !== "__MISSING") {
        const s = por.getSourceImage(), ratio = 210 / 300;
        const cw = Math.min(s.width, s.height * ratio);
        if (!por.has("card")) por.add("card", 0, (s.width - cw) / 2, 0, cw, s.height);
        // Crop HUD: testa/busto per il rombo della cornice vita, senza
        // schiacciare il ritratto intero in 66x60.
        if (!por.has("hud")) {
          const hh = Math.min(s.height, s.width / (76 / 64));
          por.add("hud", 0, 0, Math.min(24, s.height - hh), s.width, hh);
        }
      }
    }
    const od = this.textures.get("odaiba-sheet");
    if (od.key !== "__MISSING") {
      const src = od.getSourceImage(), fw = src.width / 7, fh = src.height / 7;
      for (let i = 0; i < 49; i++)
        if (!od.has("od-" + i)) od.add("od-" + i, 0, (i % 7) * fw, Math.floor(i / 7) * fh, fw, fh);
    }
    // Texture generate: punto radiale per particelle/glow, ombra ellittica.
    if (!this.textures.exists("dot")) {
      const cv = this.textures.createCanvas("dot", 128, 128);
      const cx = cv.getContext();
      const g = cx.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, "rgba(255,255,255,1)");
      g.addColorStop(.4, "rgba(255,255,255,.55)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      cx.fillStyle = g; cx.fillRect(0, 0, 128, 128);
      cv.refresh();
    }
    if (!this.textures.exists("shadow")) {
      const cv = this.textures.createCanvas("shadow", 192, 32);
      const cx = cv.getContext();
      const g = cx.createRadialGradient(96, 16, 4, 96, 16, 94);
      g.addColorStop(0, "rgba(0,0,0,.85)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      cx.fillStyle = g;
      cx.save(); cx.translate(96, 16); cx.scale(1, 32 / 192); cx.translate(-96, -16);
      cx.beginPath(); cx.arc(96, 16, 94, 0, Math.PI * 2); cx.fill(); cx.restore();
      cv.refresh();
    }
    this.registry.set("mode", "cpu");
    this.registry.set("difficulty", "normale");
    this.registry.set("chosen", [0, 2]);
    this.registry.set("stageIdx", resolveStageIdx(0));
    this.registry.set("arcade", null);
    this.scene.start("Intro");
  }
}
