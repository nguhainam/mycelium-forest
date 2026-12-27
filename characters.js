// The eight mushroom characters, drawn in code as pixel art (no image files). Each character is built from simple
// shapes into a 24 × 26 pixel buffer, outlined automatically, and given a face. Poses: standing, blinking, bobbing,
// arms up (working) and asleep. Shared by the forest (world.js) and the small icons in lists (app.js).
'use strict';

const CHAR_W = 24;
const CHAR_H = 26;

const INK = '#2a1a12';

const PALETTES = {
  'fly-agaric': { cap: '#c8352b', capShade: '#8f2219', spot: '#f6efe2', gill: '#eadfc4', body: '#f2e6cc', bodyShade: '#d6c4a0' },
  'honey-fungus': { cap: '#d99a35', capShade: '#a8701f', spot: '#7a4d14', gill: '#f0d9a6', body: '#f0dfb8', bodyShade: '#cdb27f' },
  'turkey-tail': { bands: ['#5b3a24', '#9a6a42', '#c9a46e', '#56718a', '#e6d6b8'], body: '#eddcbc', bodyShade: '#c8ad80' },
  oyster: { cap: '#a5805c', capShade: '#74553b', gill: '#ecdfca', body: '#efe7da', bodyShade: '#c9b9a2', glasses: '#7fbde3' },
  'hat-thrower': { body: '#cdeee6', bodyShade: '#93cfc2', shine: '#ffffff', hat: '#1d1a1f', hatShine: '#5c5866' },
  'lions-mane': { mane: '#f5ecd6', maneShade: '#dccaa4', maneDeep: '#bba47c', body: '#f3e9d4', bodyShade: '#d3c09c' },
  'veiled-lady': { cap: '#7d6a3c', capShade: '#574826', capPit: '#a89257', lace: '#fffaf0', laceShade: '#e3cdb8', hole: '#c99f8f', body: '#f7e9dc', bodyShade: '#dcc2ae' },
  'liberty-cap': { cap: '#b98a4a', capShade: '#8a6130', capLine: '#d9b176', body: '#f1e4c8', bodyShade: '#d2bd94',
    swirl: ['#c46a9a', '#8d6fc0', '#5f8fc4', '#5aa88f', '#b9a84e', '#c98a55'] }, // the cap while it creates: soft, all about as bright
};

/** A pixel buffer: colour strings or null, with a few shape helpers. */
class Px {
  constructor(w, h) { this.w = w; this.h = h; this.p = new Array(w * h).fill(null); }
  set(x, y, c) { if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.p[y * this.w + x] = c; }
  get(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h ? this.p[y * this.w + x] : null; }
  rect(x, y, w, h, c) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.set(i, j, c); }
  /** Fill an ellipse; `fn(x, y, dx, dy)` may return a colour per pixel. */
  ellipse(cx, cy, rx, ry, c, keep = () => true) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const dx = (x + 0.5 - cx) / rx;
        const dy = (y + 0.5 - cy) / ry;
        if (dx * dx + dy * dy <= 1 && keep(x, y, dx, dy)) this.set(x, y, typeof c === 'function' ? c(x, y, dx, dy) : c);
      }
    }
  }
  /** Draw an outline in `c` around everything filled. */
  outline(c) {
    const add = [];
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        if (this.get(x, y)) continue;
        if (this.get(x - 1, y) || this.get(x + 1, y) || this.get(x, y - 1) || this.get(x, y + 1)) add.push([x, y]);
      }
    }
    for (const [x, y] of add) this.set(x, y, c);
  }
  shift(dy) {
    const out = new Px(this.w, this.h);
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) out.set(x, y + dy, this.get(x, y));
    return out;
  }
}

/** The standing body every character shares: a rounded trunk, arms, feet. `top` is where the cap meets it. */
function body(px, pal, o) {
  const top = o.top ?? 14;
  const left = o.left ?? 7;
  const width = o.width ?? 10;
  const bottom = 22;
  px.rect(left, top, width, bottom - top + 1, pal.body);
  px.rect(left + width - 2, top, 2, bottom - top + 1, pal.bodyShade);
  px.set(left, bottom, null);
  px.set(left + width - 1, bottom, null);
  // Arms: down, or stretched out and up when working.
  if (o.armsUp) {
    px.rect(left - 2, top + 1, 2, 2, pal.body);
    px.rect(left - 4, top, 2, 2, pal.body);
    px.rect(left + width, top + 1, 2, 2, pal.body);
    px.rect(left + width + 2, top, 2, 2, pal.body);
  } else {
    px.rect(left - 2, top + 3, 2, 3, pal.body);
    px.rect(left + width, top + 3, 2, 3, pal.body);
  }
  // Feet.
  px.rect(left, bottom + 1, 3, 1, pal.bodyShade);
  px.rect(left + width - 3, bottom + 1, 3, 1, pal.bodyShade);
}

function face(px, pal, o) {
  const ey = o.eyeY ?? 17;
  const [lx, rx] = o.eyes ?? [9, 14];
  if (o.asleep || o.blink) {
    px.rect(lx - 1, ey + 1, 2, 1, INK);
    px.rect(rx, ey + 1, 2, 1, INK);
  } else {
    px.rect(lx, ey, 1, 2, INK);
    px.rect(rx, ey, 1, 2, INK);
  }
  if (o.cheeks !== false) {
    px.set(lx - 1, ey + 2, '#e9917f');
    px.set(rx + 1, ey + 2, '#e9917f');
  }
  const my = ey + 3;
  if (o.asleep) px.set(Math.round((lx + rx) / 2), my, '#7a3a2c');
  else if (o.worried) { px.rect(lx + 1, my + 1, rx - lx - 1, 1, '#7a3a2c'); px.set(lx + 1, my, '#7a3a2c'); px.set(rx - 1, my, '#7a3a2c'); }
  else px.rect(lx + 1, my, rx - lx - 1, 1, '#7a3a2c');
}

const BUILD = {
  'fly-agaric'(px, pal, o) {
    body(px, pal, o);
    px.ellipse(12, 14, 11, 10, (x, y, dx, dy) => (dy > 0.55 ? pal.capShade : pal.cap), (x, y, dx, dy) => dy < 0.75 && y < 14);
    px.rect(3, 13, 18, 1, pal.capShade);
    for (const [x, y, w] of [[6, 7, 2], [11, 5, 3], [16, 8, 2], [9, 10, 2], [3, 11, 2], [19, 11, 2], [14, 11, 1]]) px.rect(x, y, w, w > 2 ? 2 : w, pal.spot);
    px.rect(6, 14, 12, 1, pal.gill);
    px.outline(INK);
    face(px, pal, o);
  },
  'honey-fungus'(px, pal, o) {
    // A little family: two small caps beside the big one.
    for (const [sx, h] of [[2, 6], [20, 5]]) {
      px.rect(sx, 23 - h, 2, h, pal.bodyShade);
      px.ellipse(sx + 1, 23 - h, 3, 2.2, pal.cap, (x, y) => y < 23 - h + 0.5);
    }
    body(px, pal, o);
    px.ellipse(12, 14, 10, 8, (x, y, dx, dy) => (dy > 0.5 ? pal.capShade : pal.cap), (x, y) => y < 14);
    for (const [x, y] of [[8, 8], [12, 7], [15, 9], [6, 11], [10, 11], [17, 12], [13, 12]]) px.set(x, y, pal.spot);
    px.rect(5, 14, 14, 1, pal.gill);
    px.outline(INK);
    face(px, pal, o);
  },
  'turkey-tail'(px, pal, o) {
    body(px, pal, o);
    // A fan of coloured bands, like the real turkey tail's rings.
    px.ellipse(12, 15, 12, 11, (x, y, dx, dy) => {
      const r = Math.sqrt(dx * dx + dy * dy);
      return pal.bands[Math.min(pal.bands.length - 1, Math.floor((1 - r) * 6.5))];
    }, (x, y) => y < 14);
    // Scalloped edge.
    for (const x of [2, 7, 12, 17, 21]) px.set(x, 14 - 11 + Math.abs(11.5 - x) * 0.55 | 0, null);
    px.outline(INK);
    face(px, pal, o);
  },
  oyster(px, pal, o) {
    body(px, pal, o);
    // A wide, shell-like cap with gill lines, centred over the body.
    px.ellipse(12, 13, 11, 8, (x, y, dx, dy) => (dy > 0.45 ? pal.capShade : pal.cap), (x, y) => y < 14);
    for (const x of [4, 7, 10, 13, 16, 19]) px.rect(x, 12, 1, 2, pal.capShade);
    px.rect(3, 14, 18, 1, pal.gill);
    px.outline(INK);
    face(px, pal, { ...o, cheeks: false });
    // Round reading glasses.
    const ey = o.eyeY ?? 17;
    for (const ex of [9, 14]) {
      for (const [x, y] of [[-1, -1], [0, -1], [1, -1], [-2, 0], [2, 0], [-2, 1], [2, 1], [-1, 2], [0, 2], [1, 2]]) px.set(ex + x, ey + y, pal.glasses);
    }
    px.set(11, ey, pal.glasses);
    px.set(12, ey, pal.glasses);
  },
  'hat-thrower'(px, pal, o) {
    // A clear stalk with a swollen bulb and a black hat on top.
    body(px, pal, { ...o, left: 8, width: 8 });
    px.ellipse(12, 12, 6, 7, (x, y, dx) => (dx > 0.45 ? pal.bodyShade : pal.body), () => true);
    px.set(9, 8, pal.shine); px.set(9, 9, pal.shine); px.set(10, 7, pal.shine);
    // Little arms that stick out evenly on both sides of the round head.
    if (!o.armsUp) {
      px.rect(4, 15, 2, 3, pal.body);
      px.rect(18, 15, 2, 3, pal.body);
    }
    if (!o.hatOff) {
      px.ellipse(12, 5, 4, 3, pal.hat, () => true);
      px.set(10, 3, pal.hatShine);
    }
    px.outline(INK);
    face(px, pal, { ...o, eyes: [9, 14], eyeY: 12 });
  },
  'lions-mane'(px, pal, o) {
    body(px, pal, o);
    // A fluffy cap, shaded on the right; the same on both sides.
    const side = (x) => (x < 12 ? 11 - x : x - 12); // distance from the middle
    px.ellipse(12, 7, 10, 5.5, (x, y, dx) => (dx > 0.6 ? pal.maneShade : pal.mane));
    // Its edge is a fringe of hanging spines, long and short in turn.
    const hang = [3, 0, 4, 0, 3, 0, 4, 0, 3, 0];
    for (let d = 0; d < hang.length; d++) {
      for (const x of [11 - d, 12 + d]) {
        let y = 0;
        while (y < 26 && px.get(x, y) !== pal.mane && px.get(x, y) !== pal.maneShade) y++;
        while (y < 26 && (px.get(x, y) === pal.mane || px.get(x, y) === pal.maneShade)) y++;
        // Stripes on the cap's lower edge, then darker spines below it with a deeper tip.
        for (let k = -2; k < 0; k++) px.set(x, y + k, d % 2 || x > 17 ? pal.maneShade : pal.mane);
        for (let k = 0; k < hang[d]; k++) px.set(x, y + k, k === hang[d] - 1 || x > 17 ? pal.maneDeep : pal.maneShade);
      }
    }
    px.outline(INK);
    face(px, pal, { ...o, eyes: [9, 14], eyeY: 17 });
  },
  'veiled-lady'(px, pal, o) {
    // A slim stalk under a small pitted cap; round it hangs a wide bell of lace, a net with holes.
    px.rect(8, 7, 8, 16, pal.body);
    px.rect(14, 7, 2, 16, pal.bodyShade);
    const half = [5, 7, 8, 9, 9, 10, 10, 10]; // the skirt's half width, line by line from the top
    half.forEach((h, i) => {
      const y = 15 + i;
      for (let x = 12 - h; x < 12 + h; x++) {
        const side = x < 12 ? 11 - x : x - 12; // distance from the middle, the same on both sides
        const hole = i > 0 && i < 7 && side < h - 1 && (i % 2 ? side % 3 === 1 : side % 3 === 2 && i % 4 === 2);
        px.set(x, y, hole ? pal.hole : x > 11 + h - 2 ? pal.laceShade : pal.lace);
      }
    });
    for (let d = 1; d < 10; d += 3) for (const x of [11 - d, 12 + d]) { px.set(x, 23, pal.lace); px.set(x < 12 ? x - 1 : x + 1, 23, pal.lace); }
    // Arms out of the lace: at its sides, or up when working.
    for (const [x, up] of [[2, 1], [20, 22]]) {
      if (o.armsUp) { px.rect(x, 14, 2, 3, pal.body); px.rect(up, 12, 2, 2, pal.body); } else px.rect(x, 17, 2, 3, pal.body);
    }
    // The cap: a small bell with pits.
    px.ellipse(12, 7, 5.5, 5.5, (x, y, dx) => (dx > 0.5 ? pal.capShade : pal.cap), (x, y) => y < 7);
    px.rect(7, 7, 10, 1, pal.capShade);
    for (const [x, y] of [[9, 4], [12, 3], [14, 5], [11, 6], [8, 6]]) px.set(x, y, pal.capPit);
    px.outline(INK);
    face(px, pal, { ...o, eyes: [9, 14], eyeY: 10 });
  },
  'liberty-cap'(px, pal, o) {
    // A thin stalk under a tall bell of a cap with a small nipple on top, and fine lines down its edge. While it creates, its colours
    // go slowly round (`swirl`: how far); while Haiku reads, its eyes are wide open.
    body(px, pal, { ...o, left: 8, width: 8, top: 13 });
    const half = [1, 1, 3, 4, 5, 6, 6, 7, 7, 8, 8, 8]; // the cap's half width, line by line from the top
    half.forEach((h, i) => {
      const y = 2 + i;
      for (let x = 12 - h; x < 12 + h; x++) {
        const c = o.swirl === undefined ? (x > 11 + h * 0.45 ? pal.capShade : i > 7 && x % 3 === 0 ? pal.capLine : pal.cap)
          : pal.swirl[Math.floor((x + i * 2 + o.swirl) / 4) % pal.swirl.length];
        px.set(x, y, c);
      }
    });
    if (o.swirl === undefined) for (const [x, y] of [[10, 6], [9, 7], [9, 8]]) px.set(x, y, pal.capLine);
    px.outline(INK);
    if (o.wide) {
      // Big pupils with a glint; no white round them, it would vanish on the pale stalk.
      for (const x of [9, 13]) { px.rect(x, 15, 2, 4, INK); px.set(x, 15, '#ffffff'); }
      for (const x of [8, 15]) px.set(x, 19, '#e9917f');
      px.rect(11, 20, 2, 1, '#7a3a2c');
      return;
    }
    face(px, pal, { ...o, eyes: [9, 14], eyeY: 16 });
  },
};

const charCache = new Map();

/**
 * A canvas with the character in a pose. `pose`: { blink, asleep, armsUp, bob, worried, hatOff, wide, swirl }.
 * Cached, so drawing every frame is cheap.
 */
function characterCanvas(key, pose = {}) {
  const k = `${key}|${pose.blink ? 1 : 0}${pose.asleep ? 1 : 0}${pose.armsUp ? 1 : 0}${pose.bob ? 1 : 0}${pose.worried ? 1 : 0}${pose.hatOff ? 1 : 0}${pose.wide ? 1 : 0}${pose.swirl ?? ''}`;
  let c = charCache.get(k);
  if (c) return c;
  let px = new Px(CHAR_W, CHAR_H);
  const build = BUILD[key] || BUILD['fly-agaric'];
  build(px, PALETTES[key] || PALETTES['fly-agaric'], pose);
  if (pose.bob) px = px.shift(1);
  c = document.createElement('canvas');
  c.width = CHAR_W;
  c.height = CHAR_H;
  const g = c.getContext('2d');
  for (let y = 0; y < CHAR_H; y++) {
    for (let x = 0; x < CHAR_W; x++) {
      const col = px.get(x, y);
      if (col) { g.fillStyle = col; g.fillRect(x, y, 1, 1); }
    }
  }
  charCache.set(k, c);
  return c;
}

/** Draws the standing character on a canvas (used for the small icons in lists and the logo). */
function drawSprite(canvas, key) {
  canvas.width = CHAR_W;
  canvas.height = CHAR_H;
  const g = canvas.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.clearRect(0, 0, CHAR_W, CHAR_H);
  g.drawImage(characterCanvas(key), 0, 0);
}
