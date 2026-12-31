// Il font Akiba Brawlers ha pennellate che sporgono oltre le metriche
// dichiarate (ascendenti/discendenti e shear italic): senza padding la
// texture Phaser ritaglia le lettere sopra, sotto e ai lati.
// Padding simmetrico proporzionale a dimensione e contorno per TUTTI i
// testi del gioco (menu, selezione, HUD, annunci): l'origine resta
// invariata e i testi centrati non si spostano.
export function brushPadding(style = {}) {
  const size = parseFloat(style.fontSize) || 16;
  const stroke = Number(style.strokeThickness) || 0;
  const x = Math.ceil(size * 0.45) + stroke + 4;
  const y = Math.ceil(size * 0.42) + stroke + 4;
  const p = style.padding || {};
  const left = Math.max(p.left ?? p.x ?? 0, x);
  const right = Math.max(p.right ?? p.x ?? 0, x);
  const top = Math.max(p.top ?? p.y ?? 0, y);
  const bottom = Math.max(p.bottom ?? p.y ?? 0, y);
  return { left, right, top, bottom };
}

export function installTextPadding() {
  const Text = globalThis.Phaser?.GameObjects?.Text;
  if (!Text?.prototype?.setStyle || Text.prototype.__akibaBrushPadding) return false;
  const original = Text.prototype.setStyle;
  Text.prototype.setStyle = function (style) {
    if (style && typeof style === "object") {
      style = { ...style, padding: brushPadding(style) };
    }
    return original.call(this, style);
  };
  Text.prototype.__akibaBrushPadding = true;
  return true;
}
