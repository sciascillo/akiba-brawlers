# 🥊 Akiba Brawlers Alpha

![Akiba Brawlers Alpha](assets/logo-alpha.png)

Laboratorio sperimentale di **Akiba Brawlers**: stessa anima, motore nuovo.
L'originale ([sciascillo/akiba-brawlers](https://github.com/sciascillo/akiba-brawlers))
resta il gioco stabile in Canvas 2D; qui si sperimenta con **PixiJS su WebGL**
e sistemi di combattimento più complessi.

## Cosa c'è di nuovo rispetto all'originale

- **Renderer PixiJS/WebGL** invece di Canvas 2D: glow con blur GPU sulle
  speciali e sulle super, afterimage, RGB split all'impatto, onde d'urto,
  particelle additive, pioggia sugli stage, flash e shake su layer GPU.
- **Codice modulare**: `src/data.js` (personaggi, stage, frame data),
  `src/combat.js` (regole pure, testate), `src/main.js` (motore e rendering).
  Niente più singolo file monolitico.
- **Combo universali** con input buffer e cancel solo a segno:
  F→F→G, F→F→F, F→G, G→F, S+F→S+F→S+G, S+F→F→G, cancel in speciale/super,
  salto+G→F→G, dash+G. Damage scaling 100/85/70%, massimo 3 colpi.
- **Camminata indietro animata**: la posa di parata compare solo quando un
  colpo sta arrivando.
- **Sistemi nuovi**: dash e backdash con scia, presa (J/K, spezzabile),
  parata perfetta con tocco indietro (slow-motion e contrattacco),
  super da 50 energia (U / '), wall bounce in angolo, juggle.
- **Modalità Allenamento**: vita ed energia infinite, hitbox visibili (B),
  frame data dell'ultima mossa a schermo.
- Arcade, VS CPU con 3 difficoltà, 2 giocatori, CPU vs CPU, touch e controller.
- **Tutto l'originale importato**: intro AiSlop (immagine e video), annunci
  grafici ROUND/FIGHT/K.O./VS/TEMPO, primi piani degli occhi con cut-in sulle
  speciali, ritratti più recenti, voci menu, maid, NPC di Kabukicho con Kiryu
  e Majima, folla di Odaiba, grafiche e audio completi.
- **Rianimazione PixiJS**: personaggi con respiro, lean in camminata, bob,
  polvere ai piedi, stretch in salto e squash in atterraggio; maid che
  camminano, respirano e festeggiano ai colpi pesanti e al K.O.; stage vivi
  con treno e schermi TV ad Akihabara, Gundam animato a Odaiba, torre LED
  cangiante a Den Den Town, sakura al Sensoji, lanterne a Mitaka, neon
  tremolanti e sfondo titolo rotante tra gli stage.
- Logo dedicato **Akiba Brawlers Alpha**.

## v0.3.2 — Fix giocabilità (diagnostica 28/12/2026)

- Cut-in degli occhi solo su speciale e super, non a ogni attacco.
- Sprite dell'ultima versione dell'originale (WebP + atlas aggiornati):
  sciascillo blu, mirror nera.
- IA con probabilità al secondo e decisione chain unica: la difficoltà
  conta davvero e non dipende dagli Hz del monitor.
- Stordimento con decadimento, super ribilanciate (sciascillo 60→32 danni
  potenziali, energia dei proiettili ridotta), Renault FT a 1 colpo
  (2 in super), lettera super potenziata.
- Avanti+calcio = calcio normale, dashkick solo da dash; buffer generale
  per attacchi, salto, dash e presa; niente più pattinamento.
- Inquadratura stage e NPC come nell'originale, frame KO visibili per
  tutti, camminata ping-pong, speciali solide senza blend additivo.
- Caricamento parallelo con barra, niente preload inutili, sheet Odaiba
  caricata solo se serve; via i BlurFilter, cache delle texture, pool
  effetti, risoluzione con DPR limitato, touch completo di presa/dash/
  provocazione, menu navigabili da tastiera e controller.

## Come si gioca

| Azione | Giocatore 1 | Giocatore 2 |
|---|---|---|
| Muoviti / parata | A / D (indietro = parata) | ← / → |
| Salto / accovacciato | W / S | ↑ / ↓ |
| Pugno / Calcio | F / G | , / . |
| Speciale (25 energia) | H | / |
| Super (50 energia) | U | ' |
| Presa | J | K |
| Dash | Shift sinistro + direzione | Shift destro + direzione |
| Provocazione | T | L |

**P** pausa • **M** audio • **Q** menu • **B** hitbox in allenamento.
Controller PlayStation: □ pugno, △ calcio, R1 speciale, R2 super,
L1 provocazione, L2 dash, L3 presa, ○ salto/conferma.

## Tecnica

- **PixiJS 8** vendorizzato in `lib/` (import map, nessuna dipendenza da CDN), renderer WebGL, scene graph a layer
  (stage con parallasse, lottatori, proiettili, effetti, HUD DOM).
- Sprite sheet e atlas JSON riutilizzati dall'originale: ogni frame è una
  `Texture` ritagliata con `Rectangle`, ancorata ai piedi del personaggio.
- Logica di combattimento deterministica a frame data (`src/data.js`),
  regole pure in `src/combat.js` verificate da `tests/combat.test.mjs`.
- Audio: effetti sintetizzati Web Audio, musiche e voce dell'annunciatore
  fornite da Francesco.

```sh
npm test          # test delle regole di combattimento
npm run serve     # server locale su http://localhost:8000
```

Sprite, stage, logo, musiche e voce forniti da Francesco.
Progetto fan-made non commerciale.
