// The forest: a cut through the ground. Sky and the Mother Tree on top (day and night follow the clock), the forest
// floor with the Spores (what needs me and my notes, D52) and the Mac's hut, and below the soil each
// mushroom's chamber, joined by mycelium threads on which pulses travel when the mushrooms work. Everything is drawn
// in code as pixel art; text stays real text. Tapping anything opens a window (a dialog) with the details.
'use strict';

const WORLD_SCALE = 3; // screen pixels per world pixel for the big background
const CHAMBER = { w: 64, h: 40 }; // a chamber in world pixels
const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ------------------------------------------------------------------ small pixel helpers

function rng(seedText) {
  let h = 2166136261;
  for (const ch of seedText) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const dither = (x, y, amount) => amount * 16 > BAYER[(y & 3) * 4 + (x & 3)];

function px(g, x, y, c, w = 1, h = 1) { g.fillStyle = c; g.fillRect(x | 0, y | 0, w, h); }

/** A tiny 3 × 5 pixel font for the glyphs in bubbles. */
const GLYPHS = {
  '!': ['.#.', '.#.', '.#.', '...', '.#.'],
  z: ['###', '..#', '.#.', '#..', '###'],
  '?': ['##.', '..#', '.#.', '...', '.#.'],
  x: ['#.#', '#.#', '.#.', '#.#', '#.#'],
  v: ['.....', '....#', '...#.', '#.#..', '.#...'], // a tick, five wide
  '.': ['...', '...', '...', '...', '#.#'],
  '~': ['.....', '.#...', '#.#.#', '...#.', '.....'], // listening: a sound wave
};
function glyph(g, ch, x, y, c) {
  const rows = GLYPHS[ch];
  if (!rows) return;
  rows.forEach((r, j) => [...r].forEach((p, i) => { if (p === '#') px(g, x + i, y + j, c); }));
}

function timeOfDay(d = new Date()) {
  // "?time=night" (or dawn, day, dusk) shows that time of day, to preview it.
  const forced = new URLSearchParams(location.search).get('time');
  if (SKIES[forced]) return forced;
  const h = berlinHour(d);
  if (h >= 21 || h < 5.5) return 'night';
  if (h < 7.5) return 'dawn';
  if (h >= 18.5) return 'dusk';
  return 'day';
}

const SKIES = {
  day: { top: '#7fc4e0', bottom: '#d6eef0', hill: '#6f9a58', hill2: '#557a45', glow: null },
  dawn: { top: '#7b8fc9', bottom: '#f6c48f', hill: '#6b7f55', hill2: '#4f6142', glow: '#ffd9a0' },
  dusk: { top: '#4b3f7a', bottom: '#f09a5e', hill: '#4c5a3f', hill2: '#3a4532', glow: '#ffb070' },
  night: { top: '#0d1530', bottom: '#27365c', hill: '#1d2a26', hill2: '#15201c', glow: null },
};

function mix(a, b, t) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `#${pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}

// ------------------------------------------------------------------ the props in each chamber

const PROPS = {
  'honey-fungus'(g, f, t) {
    // A desk with letters, and the knot where all threads meet.
    px(g, 6, f - 7, '#6b4a2f', 14, 2); px(g, 7, f - 5, '#4a3020', 2, 5); px(g, 17, f - 5, '#4a3020', 2, 5);
    for (let i = 0; i < 3; i++) px(g, 8 + i * 3, f - 9 - (i % 2), '#f3ead6', 3, 2);
    px(g, 9, f - 9, '#c8352b');
    for (let i = 0; i < 6; i++) px(g, 48 + Math.round(Math.sin(i) * 2), f - 2 - i * 2, '#efe6cf', 2, 2);
    px(g, 46, f - 3, '#efe6cf', 6, 3);
    if (t % 16 < 8) px(g, 49, f - 14, '#fff6c8');
  },
  'turkey-tail'(g, f, t, s) {
    // An anvil and a hammer that swings while it builds.
    px(g, 9, f - 6, '#55555f', 11, 3); px(g, 12, f - 3, '#3c3c44', 5, 3); px(g, 7, f - 6, '#55555f', 2, 1);
    px(g, 10, f - 7, '#7a7a86', 8, 1);
    const up = s.working && t % 4 < 2;
    px(g, 44, f - (up ? 16 : 11), '#8a6a4a', 2, 9);
    px(g, 41, f - (up ? 18 : 13), '#6a6a74', 8, 3);
    px(g, 50, f - 5, '#a8724a', 8, 5); px(g, 51, f - 4, '#c69a62', 6, 1);
    if (up) px(g, 15, f - 9, '#ffd27a');
  },
  oyster(g, f) {
    // The worm jar (bugs caught) and a magnifying glass.
    px(g, 10, f - 12, '#9ec9d6', 10, 1); px(g, 10, f - 11, '#cfe7ee', 1, 11); px(g, 19, f - 11, '#cfe7ee', 1, 11);
    px(g, 10, f - 1, '#cfe7ee', 10, 1); px(g, 9, f - 13, '#8a6a4a', 12, 2);
    for (const [x, y] of [[12, 4], [15, 7], [13, 9], [16, 3]]) px(g, x, f - y, '#e88a9a', 3, 1);
    px(g, 46, f - 10, '#c9b27a', 6, 1); px(g, 45, f - 9, '#c9b27a', 1, 5); px(g, 52, f - 9, '#c9b27a', 1, 5);
    px(g, 46, f - 4, '#c9b27a', 6, 1); px(g, 46, f - 9, '#bfe3f0', 6, 5); px(g, 51, f - 3, '#6b4a2f', 2, 3);
  },
  'hat-thrower'(g, f, t) {
    // A round stopwatch on a little stool, and a steady lamp it aims its hat at (the real Pilobolus shoots at light).
    px(g, 10, f - 4, '#6b4a2f', 9, 2); px(g, 11, f - 2, '#4a3020', 1, 2); px(g, 17, f - 2, '#4a3020', 1, 2);
    px(g, 13, f - 14, '#9a9488', 3, 1); px(g, 14, f - 13, '#9a9488', 1, 1);
    px(g, 12, f - 12, '#d9d2c0', 5, 1); px(g, 11, f - 11, '#d9d2c0', 7, 6); px(g, 12, f - 5, '#d9d2c0', 5, 1);
    px(g, 12, f - 11, '#fffaf0', 5, 6);
    px(g, 14, f - 10, '#2a1a12', 1, 3); px(g, 14, f - 8, '#2a1a12', 2, 1);
    px(g, 51, 14, '#f2c14e', 3, 3); px(g, 50, 13, '#fff1b8', 5, 1);
    px(g, 45, f - 6, '#6b4a2f', 10, 6);
  },
  'lions-mane'(g, f) {
    // A bookshelf and a telescope pointing up at the surface.
    px(g, 9, f - 18, '#5a3c26', 12, 18); px(g, 10, f - 17, '#2e1f15', 10, 16);
    const books = ['#c8352b', '#56718a', '#d99a35', '#4a6b2f', '#efe6cf'];
    for (let r = 0; r < 3; r++) for (let i = 0; i < 4; i++) px(g, 10 + i * 2 + (r % 2), f - 16 + r * 6, books[(i + r) % 5], 2, 5);
    for (let i = 0; i < 9; i++) px(g, 44 + i, f - 8 - i, '#b08a4a', 3, 2);
    px(g, 46, f - 7, '#4a3020', 1, 7); px(g, 50, f - 7, '#4a3020', 1, 7);
  },
  'fly-agaric'(g, f) {
    // The map table with a route on it.
    px(g, 42, f - 8, '#6b4a2f', 14, 2); px(g, 43, f - 6, '#4a3020', 2, 6); px(g, 53, f - 6, '#4a3020', 2, 6);
    px(g, 43, f - 11, '#efe1bf', 12, 3);
    for (let i = 0; i < 6; i++) if (i % 2 === 0) px(g, 45 + i * 2, f - 10 - (i % 4 === 0 ? 1 : 0), '#c8352b');
    px(g, 53, f - 14, '#c8352b', 1, 4); px(g, 52, f - 14, '#c8352b', 1, 1);
    px(g, 9, f - 3, '#a8724a', 7, 3); px(g, 10, f - 5, '#efe1bf', 5, 2);
  },
  store(g, f) {
    // The task board: cards pinned to a board.
    px(g, 14, f - 30, '#8a6a4a', 36, 22); px(g, 15, f - 29, '#b38b5a', 34, 20);
    const cols = ['#f3ead6', '#fff1d6', '#e6f0dc', '#e0eef4'];
    for (let i = 0; i < 8; i++) px(g, 17 + (i % 4) * 8, f - 27 + Math.floor(i / 4) * 9, cols[i % 4], 6, 7);
    for (let i = 0; i < 8; i++) px(g, 19 + (i % 4) * 8, f - 27 + Math.floor(i / 4) * 9, '#c8352b');
    px(g, 20, f - 8, '#4a3020', 2, 8); px(g, 42, f - 8, '#4a3020', 2, 8);
  },
  flow(g, f) {
    // Mycelium Growth: a map of the paths on an easel, three mushroom dots joined by dotted lines.
    px(g, 20, f - 8, '#4a3020', 2, 8); px(g, 42, f - 8, '#4a3020', 2, 8);
    px(g, 13, f - 33, '#8a6a4a', 38, 26); px(g, 14, f - 32, '#efe1bf', 36, 24);
    for (let x = 20; x < 30; x += 2) px(g, x, f - 26, '#6b4a2f');
    for (let y = -25; y < -15; y += 2) px(g, 31, f + y, '#6b4a2f');
    for (let x = 33; x < 43; x += 2) px(g, x, f - 14, '#6b4a2f');
    px(g, 16, f - 28, '#c8352b', 4, 4); px(g, 29, f - 17, '#d99a35', 4, 4); px(g, 43, f - 16, '#56718a', 4, 4);
    px(g, 17, f - 27, '#f6efe2'); px(g, 44, f - 15, '#f6efe2');
  },
  archive(g, f, t) {
    // The journal of the day: an open book on a stump, and a candle.
    px(g, 18, f - 8, '#7a5536', 28, 8); px(g, 19, f - 9, '#a8794e', 26, 2);
    px(g, 21, f - 14, '#f3ead6', 10, 5); px(g, 33, f - 14, '#f3ead6', 10, 5); px(g, 31, f - 14, '#8a6a4a', 2, 5);
    for (let i = 0; i < 3; i++) { px(g, 22, f - 13 + i * 2, '#9a8a70', 8, 1); px(g, 34, f - 13 + i * 2, '#9a8a70', 7, 1); }
    px(g, 50, f - 10, '#f3ead6', 3, 10); px(g, 51, f - 12 - (t % 6 < 3 ? 1 : 0), '#ffb347', 1, 2);
  },
};

// ------------------------------------------------------------------ a chamber

const CAVE_CACHE = new Map();

function caveLayer(id, lit) {
  const key = `${id}|${lit}`;
  if (CAVE_CACHE.has(key)) return CAVE_CACHE.get(key);
  const c = document.createElement('canvas');
  c.width = CHAMBER.w;
  c.height = CHAMBER.h;
  const g = c.getContext('2d');
  // The inside of the cave: everything drawn in the chamber is clipped to it.
  const mask = document.createElement('canvas');
  mask.width = CHAMBER.w;
  mask.height = CHAMBER.h;
  const m = mask.getContext('2d');
  const r = rng(id);
  const wob = Array.from({ length: 8 }, () => r() * 6.28);
  const floor = 34;
  const lx = 14 + Math.floor(r() * 6);
  for (let y = 0; y < CHAMBER.h; y++) {
    for (let x = 0; x < CHAMBER.w; x++) {
      const a = Math.atan2(y - 20, x - 32);
      const edge = 1 + 0.07 * Math.sin(a * 3 + wob[0]) + 0.05 * Math.sin(a * 5 + wob[1]) + 0.04 * Math.sin(a * 9 + wob[2]);
      // Rounder at the top, flatter at the bottom, so the floor has room.
      const dy = Math.abs(y - 19.5) / 19.5;
      const d = ((x - 31.5) / 31) ** 2 + (y > 19.5 ? dy ** 5 : dy ** 2);
      if (d > edge) continue;
      if (d <= edge * 0.86 || y >= floor) px(m, x, y, '#000');
      let col = '#2e2017';
      if (d > edge * 0.86) col = '#20150e';
      if (y >= floor) col = y === floor ? '#5a3d27' : '#47301f';
      if (lit && y < floor) {
        const ld = Math.hypot(x - lx, (y - 9) * 1.2);
        if (ld < 22 && dither(x, y, 1 - ld / 22)) col = '#3d2a1c';
        if (ld < 12 && dither(x, y, 1 - ld / 12)) col = '#55391f';
      }
      if (!lit && d < edge * 0.86 && y < floor && dither(x, y, 0.5)) col = '#251912';
      px(g, x, y, col);
    }
  }
  // Specks on the walls.
  for (let i = 0; i < 18; i++) {
    const x = Math.floor(r() * 60) + 2;
    const y = Math.floor(r() * 30) + 3;
    if (g.getImageData(x, y, 1, 1).data[3]) px(g, x, y, r() > 0.5 ? '#3b2a1e' : '#1f150e');
  }
  // The lantern, hanging from the roof.
  let top = 0;
  while (top < 20 && !g.getImageData(lx, top, 1, 1).data[3]) top++;
  for (let y = top; y < 6; y++) px(g, lx, y, '#6b5a4a');
  px(g, lx - 1, 6, '#6b4a2f', 3, 1);
  px(g, lx - 1, 7, lit ? '#ffd76e' : '#5a4a3a', 3, 3);
  px(g, lx - 1, 10, '#6b4a2f', 3, 1);
  const out = { canvas: c, mask, floor, lantern: lx };
  CAVE_CACHE.set(key, out);
  return out;
}

const EMOTES = {
  needs_me: { glyph: '!', color: '#c8352b' },
  blocked: { glyph: '?', color: '#6d6a64' },
  tests_failed: { glyph: 'x', color: '#c8352b' },
  report: { glyph: 'v', color: '#3f6b2a' },
  pr_merged: { glyph: 'v', color: '#3f6b2a' },
  working: { glyph: '.', color: '#1f5f7a' },
  mac_busy: { glyph: '.', color: '#1f5f7a' },
  listening: { glyph: '~', color: '#8a5a12' },
};

/** The lantern is lit only while the mushroom is busy, stuck, or waiting for the owner's answer. A mushroom whose last
 *  word was a report or a merge has finished: it rests in the dark, like one that is idle or not started. */
function chamberMood(key) {
  if (key === 'room') return { lit: true }; // the task board and the journal: always lit
  if (['blocked', 'tests_failed'].includes(key)) return { lit: true, worried: true };
  if (['working', 'mac_busy'].includes(key)) return { lit: true, working: true };
  if (key === 'needs_me') return { lit: true, needs: true };
  // Honey fungus between notes: awake and waiting for the next one, not asleep (its watcher uses no model, D47).
  if (key === 'listening') return { lit: true, listening: true };
  return { lit: false, asleep: true, done: ['report', 'pr_merged'].includes(key) };
}

let LAYER = null;

function drawChamber(canvas, room, t) {
  const out = canvas.getContext('2d');
  out.imageSmoothingEnabled = false;
  out.clearRect(0, 0, CHAMBER.w, CHAMBER.h);
  const mood = chamberMood(room.stateKey);
  const cave = caveLayer(room.id, mood.lit);
  out.drawImage(cave.canvas, 0, 0);
  // Props and the character go on their own layer, then are clipped to the cave.
  if (!LAYER) {
    LAYER = document.createElement('canvas');
    LAYER.width = CHAMBER.w;
    LAYER.height = CHAMBER.h;
  }
  const g = LAYER.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.clearRect(0, 0, CHAMBER.w, CHAMBER.h);
  drawInside(g, room, t, mood, cave);
  g.globalCompositeOperation = 'destination-in';
  g.drawImage(cave.mask, 0, 0);
  g.globalCompositeOperation = 'source-over';
  out.drawImage(LAYER, 0, 0);
}

function drawInside(g, room, t, mood, cave) {
  const f = cave.floor;
  const prop = PROPS[room.props];
  if (prop) prop(g, f, t, mood);
  if (!room.character) return;
  const phase = (t + room.seed) % 40;
  const pose = {
    asleep: mood.asleep,
    blink: !mood.asleep && phase === 0,
    bob: (mood.working || mood.needs) && t % 4 < 2 && !REDUCED_MOTION,
    worried: mood.worried,
    armsUp: mood.working && t % 4 < 2,
    hatOff: room.character === 'hat-thrower' && mood.working && t % 12 < 6,
  };
  const x = 20;
  const y = f - 24;
  g.drawImage(characterCanvas(room.character, pose), x, y);
  if (pose.hatOff) {
    const hy = y + 2 - (t % 12) * 2;
    px(g, x + 8, hy, '#1d1a1f', 8, 5);
  }
  // A thought bubble with the mood.
  const emote = mood.done ? EMOTES.report : mood.asleep ? { glyph: 'z', color: '#6d5f4f' } : EMOTES[room.stateKey];
  if (emote && !(mood.asleep && room.stateKey === 'none')) {
    const bob = mood.needs && t % 6 < 3 && !REDUCED_MOTION ? 1 : 0;
    const bx = x + 20;
    const by = y - 2 - bob - (mood.asleep ? (t % 8 < 4 ? 1 : 0) : 0);
    px(g, bx, by, '#fffaf0', 7, 8); px(g, bx + 1, by - 1, '#fffaf0', 5, 1); px(g, bx + 1, by + 8, '#fffaf0', 5, 1);
    px(g, bx - 1, by + 1, '#fffaf0', 1, 6); px(g, bx + 7, by + 1, '#fffaf0', 1, 6);
    px(g, bx - 1, by + 9, '#fffaf0', 2, 1);
    glyph(g, emote.glyph, bx + Math.floor((7 - GLYPHS[emote.glyph][0].length) / 2), by + 2, emote.color);
  }
}

// ------------------------------------------------------------------ objects on the forest floor

const OBJECTS = {
  mailbox: { w: 14, h: 20, draw(g, s, t) {
    px(g, 6, 9, '#6b4a2f', 2, 11);
    px(g, 1, 3, '#3f5b78', 12, 7); px(g, 2, 2, '#4f6f8f', 10, 1); px(g, 1, 9, '#2f4560', 12, 1);
    px(g, 3, 5, '#2a3a50', 4, 3);
    if (s.unread) {
      // Something new: the box glows and the flag waves faster.
      if (REDUCED_MOTION || t % 4 < 2) {
        px(g, 0, 2, '#ffe27a', 1, 8); px(g, 13, 2, '#ffe27a', 1, 8); px(g, 1, 1, '#ffe27a', 8, 1); px(g, 1, 10, '#ffe27a', 12, 1);
      }
      if (!REDUCED_MOTION && t % 6 === 0) { px(g, 0, 0, '#fff6c8'); px(g, 13, 12, '#fff6c8'); }
    }
    if (s.count) {
      const wave = !REDUCED_MOTION && (s.unread ? t % 2 === 0 : t % 6 < 3) ? 1 : 0;
      px(g, 12, 0 + wave, '#6b4a2f', 1, 6); px(g, 9, 0 + wave, '#c8352b', 3, 2);
      px(g, 4, 4, '#f3ead6', 3, 2);
    } else {
      px(g, 12, 5, '#6b4a2f', 1, 4); px(g, 12, 8, '#c8352b', 3, 1);
    }
  } },
  board: { w: 22, h: 20, draw(g, s, t) {
    px(g, 3, 10, '#5a3c26', 2, 10); px(g, 17, 10, '#5a3c26', 2, 10);
    px(g, 0, 1, '#7a5536', 22, 12); px(g, 1, 2, '#a8794e', 20, 10);
    const n = Math.min(s.count || 0, 5);
    for (let i = 0; i < 5; i++) px(g, 2 + i * 4, 3 + (i % 2), i < n ? '#f3ead6' : '#8a6a4a', 3, i < n ? 5 : 1);
    if (s.waiting) px(g, 18, 3, '#ffd76e', 2, 2);
    if (s.unread && (REDUCED_MOTION || t % 4 < 2)) { px(g, 0, 0, '#ffe27a', 22, 1); px(g, 0, 13, '#ffe27a', 22, 1); }
  } },
  // Spores (D52): a puffball that breathes out a cloud when something is for you, and shows a gold spore while a note
  // of yours waits to be read. Spores travel both ways: the mushrooms' questions and the owner's notes.
  spores: { w: 16, h: 20, draw(g, s, t) {
    // A ripe orange puffball (owner's wish, 2026-12-12): a warm body, a lighter cheek, darker warts and base.
    px(g, 4, 8, '#e08a3c', 8, 11); px(g, 2, 10, '#e08a3c', 12, 8); px(g, 3, 9, '#e08a3c', 10, 10);
    px(g, 5, 10, '#f7c27a', 3, 2); px(g, 6, 9, '#ffe0b0', 1, 1); px(g, 3, 18, '#8e4a22', 10, 2); px(g, 2, 16, '#b8602a', 12, 2);
    px(g, 7, 8, '#6b3a1e', 2, 1);
    px(g, 4, 13, '#b8602a'); px(g, 9, 11, '#b8602a'); px(g, 11, 14, '#b8602a'); px(g, 6, 15, '#b8602a'); px(g, 8, 13, '#f0a55a');
    if (s.unread && (REDUCED_MOTION || t % 4 < 2)) { px(g, 1, 12, '#ffe27a', 1, 5); px(g, 14, 12, '#ffe27a', 1, 5); px(g, 4, 7, '#ffe27a', 8, 1); }
    if (s.count) {
      for (let i = 0; i < 3; i++) {
        const k = REDUCED_MOTION ? i * 2 : (t + i * 3) % 8;
        px(g, 6 + ((i * 3 + (k >> 1)) % 5) - 1, 6 - k, s.unread ? '#fff2c0' : '#ffd29a');
      }
    }
    if (s.waiting) px(g, 13, 4, '#ffd76e', 2, 2);
  } },
  hut: { w: 26, h: 20, draw(g, s, t) {
    for (let i = 0; i < 9; i++) px(g, 3 + i, 8 - i, '#8f2219', 20 - i * 2, 1);
    px(g, 4, 8, '#a8794e', 18, 12); px(g, 4, 19, '#7a5536', 18, 1);
    px(g, 15, 12, '#5a3c26', 4, 8);
    const busy = s.busy;
    px(g, 7, 11, busy ? (t % 4 < 2 ? '#ffe08a' : '#ffd060') : '#2e2a3a', 5, 4);
    px(g, 9, 11, '#5a3c26', 1, 4); px(g, 7, 13, '#5a3c26', 5, 1);
    if (busy && !REDUCED_MOTION) { px(g, 20, 1 - (t % 6), '#c8c0b0', 2, 2); }
    if (!busy) glyph(g, 'z', 20, 0, '#efe6cf');
  } },
};

function objectCanvas(kind) {
  const o = OBJECTS[kind];
  const c = el('canvas', { width: String(o.w), height: String(o.h), 'aria-hidden': 'true', class: 'obj-art' });
  c.style.width = `${o.w * WORLD_SCALE}px`;
  c.style.height = `${o.h * WORLD_SCALE}px`;
  return c;
}

// ------------------------------------------------------------------ the world

const World = {
  rooms: [],
  objects: [],
  threads: [],
  pulses: [],
  activity: {},
  t: 0,
  bgStatic: null,
  timer: null,
  data: null,
};

function stateKeyFor(id, data, now) {
  const { key } = agentStateKey(id, data.events, now);
  const needs = collectNeeds(data).some((n) => (n.from || 'honey-fungus') === id);
  if (needs) return 'needs_me';
  // Its session waits in its own chat for an approval or an answer, as the lookout saw it lately (D52).
  const look = data.looked && data.looked.sessions && data.looked.sessions[id];
  if (look && look.state === 'waiting' && Date.now() - utc(data.looked.checked) < LOOKOUT_STALE_MINUTES * 60000 && !lookOutdated(id, data)) return 'needs_me';
  if ((data.notes || []).some((n) => handler(n.fields || {}, n.labels) === id && stuck(n))) return 'asleep';
  // It handled one of your notes after its last event, so it is awake and acting on it (wokeByNote).
  const resting = ['report', 'pr_merged', 'handoff', 'idle', 'mac_free', 'quiet', 'needs_me', 'none'];
  const woke = wokeByNote(id, data, now);
  const stop = stoppedBy(id, data);
  if (stop && !(woke && woke.closed > stop.date)) return 'stopped';
  if (startedSilent(id, data, now)) return 'starting';
  // A mushroom still holding its card goes on after a report, a merge or a hand-off: it is between steps, not done.
  // (If it really stopped, its idle event or Honey fungus's stopped event says so above; D43.)
  const holds = data.cards.some((c) => c.state === 'taken' && c.takenBy === id);
  if (holds && ['report', 'handoff', 'pr_merged', 'pr_opened', 'commit', 'tests_run', 'mac_free'].includes(key)) return 'working';
  // Honey fungus hands work on and goes back to listening for notes; it does not wait for the mushroom it started.
  // It closes a note when it has finished with it, so a closed note means done, not "woken and still at it"
  // (2026-12-12: it showed Working for an hour after answering note #41); only a note of its still open is work.
  if (id === 'honey-fungus' && !['blocked', 'tests_failed'].includes(key) && data.roster.sessions &&
      data.roster.sessions['honey-fungus'] && honeyAwake(data).awake) {
    const busy = (data.notes || []).some((n) => n.state === 'open' && !isArchived(n) && handler(n.fields || {}, n.labels) === id);
    return busy ? 'working' : 'listening';
  }
  if (resting.includes(key) && woke) return 'working';
  // Holding no card, a hand-off (or a report written in the same second, which sorts either way) is its last word:
  // it has finished, not working (2026-12-12: Hat thrower showed Working after its card was done).
  const { last } = agentStateKey(id, data.events, now);
  if (!holds && last && last.kind === 'handoff' && key === 'working') return 'report';
  // Its last word was a question, but its session works again (the lookout saw it): the owner answered there.
  if (key === 'needs_me' && look && look.state === 'working' && Date.now() - utc(data.looked.checked) < LOOKOUT_STALE_MINUTES * 60000) return 'working';
  // Its last word was a question, but every letter it sent is answered: it has not read the answer yet.
  return key === 'needs_me' ? 'answered' : key;
}

/** Why a mushroom that holds a card has stopped (D32), or null: its own last event is "idle" (it ended its turn and
 *  said why), or Honey fungus saw its session idle with the card open and wrote a "stopped" event about the card after
 *  the mushroom's last event. Also a session that never wrote an event: Honey fungus's "stopped" event about the task
 *  its roster line names, after it started (D35). Returns { text, date }. */
function stoppedBy(id, data) {
  const card = data.cards.find((c) => c.state === 'taken' && c.takenBy === id);
  // A session that started and went quiet before taking its card is stopped too (Honey fungus says so about the
  // task its roster line names).
  const session = (data.roster.sessions || {})[id];
  const task = card ? card.id : session && session.task;
  if (!task) return null;
  const mine = data.events.filter((e) => e.agent === id);
  const last = mine[mine.length - 1];
  if (card && last && last.kind === 'idle') return { text: `Stopped: ${last.text}`, date: last.date };
  const started = session && session.started ? new Date(session.started.replace(/Z$/, ':00Z')) : null;
  const after = last ? last.date : started;
  const seen = data.events.filter((e) => e.kind === 'stopped' && e.task === task && e.agent === 'honey-fungus' &&
    (!after || e.date > after)).pop();
  return seen ? { text: seen.text, date: seen.date } : null;
}

const EXTRA_HOURS = 24; // how long a second or third mushroom that still needs you stays after its session left

/** Builds the chambers and floor objects from the data, then starts drawing. */
function buildWorld(data) {
  World.data = data;
  const now = Date.now();
  const list = $('chambers');
  const ids = new Set(data.events.map((e) => e.agent));
  for (const s of Object.keys(data.roster.sessions || {})) ids.add(s);
  const shown = [];
  for (const a of AGENTS) {
    if (a.many) {
      // Number 1 always has its chamber. A second or third one only while it runs (in the roster, its card not done)
      // or holds a card (D42);
      // once its session has left both, it leaves the forest at once (D48), unless it still needs you: its last
      // event in the last day is a question, a block, failing tests or its start, or a letter of it is unanswered.
      const all = data.roster.sessions || {};
      // A roster line whose card is done is a finished session: nothing removes it from the roster, so it does not
      // count as running (2026-12-12: Turkey tail 2 stayed after its card was done).
      const done = (i) => data.cards.some((c) => c.id === (all[i] || {}).task && c.state === 'done');
      const sessions = Object.fromEntries(Object.entries(all).filter(([i]) => !done(i)));
      const needs = collectNeeds(data);
      const recent = (i) => {
        const mine = data.events.filter((e) => e.agent === i);
        const last = mine[mine.length - 1];
        if (!last || now - last.date >= EXTRA_HOURS * 3600000) return false;
        return ['needs_me', 'blocked', 'tests_failed', 'task_started'].includes(last.kind) || needs.some((n) => n.from === i);
      };
      const holds = (i) => data.cards.some((c) => c.state === 'taken' && c.takenBy === i);
      const several = [...ids].filter((i) => i.startsWith(`${a.id}-`))
        .filter((i) => i === `${a.id}-1` || sessions[i] || holds(i) || recent(i)).sort();
      shown.push(...(several.length ? several : [`${a.id}-1`]));
    } else {
      shown.push(a.id);
    }
  }
  const order = ['lions-mane', 'honey-fungus', 'fly-agaric', 'turkey-tail', 'oyster', 'hat-thrower'];
  shown.sort((a, b) => order.indexOf(agentInfo(a).id) - order.indexOf(agentInfo(b).id) || (a < b ? -1 : 1));
  World.activity = {};
  // The same mushrooms as before: change their plates in place, so the forest does not blink (D32).
  const before = World.rooms.filter((r) => r.character).map((r) => r.id);
  if (before.length === shown.length && before.every((x, i) => x === shown[i]) && list.children.length === shown.length) {
    for (const room of World.rooms.filter((r) => r.character)) updateChamber(room, data, now);
    updateDeep(data);
    buildFloor(data);
    frame();
    return;
  }
  list.replaceChildren();
  World.rooms = [];
  for (const id of shown) {
    const info = agentInfo(id);
    const key = stateKeyFor(id, data, now);
    const st = STATES[key] || STATES.working;
    const mine = data.events.filter((e) => e.agent === id);
    const last = mine[mine.length - 1];
    World.activity[id] = mine.filter((e) => now - e.date < 6 * 3600000).length;
    const canvas = el('canvas', { width: String(CHAMBER.w), height: String(CHAMBER.h), 'aria-hidden': 'true' });
    const say = chamberSay(id, key, last, data, now);
    const btn = el('button', {
      type: 'button',
      class: `chamber ${info.id === 'honey-fungus' ? 'hub' : ''}`,
      'data-agent': id,
      'aria-label': `${agentLabel(id)}, ${info.role}: ${st.word}. ${say}`,
    }, canvas,
    el('span', { class: 'plate' }, el('span', { class: 'name', text: agentLabel(id) })));
    btn.addEventListener('click', () => openAgent(id, btn));
    // The chamber and, under it, what its session is doing now (D52).
    const cell = el('div', { class: `cell ${info.id === 'honey-fungus' ? 'hub' : ''}`, 'data-agent': id }, btn);
    cell.append(nowBox(id, data, now, say));
    list.append(cell);
    World.rooms.push({ id, character: info.sprite, props: info.id, stateKey: key, canvas, el: btn, cell, seed: Math.floor(rng(id)() * 40) });
  }
  // The deep rooms: the task board, the day's journal and Mycelium Growth, how it all works (D57).
  const deep = $('deep');
  deep.replaceChildren();
  for (const [id, label, open, sub] of [
    ['store', 'Task board', () => openPanel('tasks'), `${data.cards.filter((c) => !['done', 'dropped'].includes(c.state)).length} open`],
    ['archive', 'Journal', () => openPanel('today'), `${eventsOfLastDay(data).length} entries`],
    ['flow', 'Mycelium Growth', () => openFlow(), ''],
  ]) {
    const canvas = el('canvas', { width: String(CHAMBER.w), height: String(CHAMBER.h), 'aria-hidden': 'true' });
    const btn = el('button', { type: 'button', class: 'chamber room', 'aria-label': sub ? `${label}: ${sub}` : label }, canvas,
      el('span', { class: 'plate' }, el('span', { class: 'name', text: label }), sub ? el('span', { class: 'chip st-rest', text: sub }) : null));
    btn.addEventListener('click', () => { World.opener = btn; open(); });
    deep.append(btn);
    World.rooms.push({ id, character: null, props: id, stateKey: 'room', canvas, el: btn, seed: 0 });
  }
  buildFloor(data);
  layoutWorld();
  start();
}

// ------------------------------------------------------------------ what each session is doing now (D52)

/** The lookout's words for a session's state (tools/lookout.py). */
const NOW = {
  working: { icon: '●', word: 'Working now', cls: 'st-work', foot: 'running now' },
  idle: { icon: '◡', word: 'Idle', cls: 'st-rest', foot: 'idle, wakes by itself' }, // its own watcher or timer wakes it
  waiting: { icon: '!', word: 'Waiting for you', cls: 'st-needs', foot: '' },
  finished: { icon: '✓', word: 'Turn ended', cls: 'st-done', foot: 'turn ended' },
  failed: { icon: '✗', word: 'Turn failed', cls: 'st-needs', foot: 'turn failed' },
  unknown: { icon: '?', word: 'Unknown', cls: 'st-rest', foot: '' },
};
const LOOKOUT_STALE_MINUTES = 45;

/** The lookout's line about a mushroom is out of date once the mushroom wrote an event after the lookout's look
 *  (2026-12-13: Turkey tail 1 showed "waits for a Bash approval" from 00:55 after it went on at 01:12): the newer
 *  word wins until the lookout looks again. */
function lookOutdated(id, data) {
  const at = data && data.looked ? utc(data.looked.checked) : NaN;
  if (Number.isNaN(at)) return false;
  return (data.events || []).some((e) => e.agent === id && e.kind !== 'mac_free' && e.date && +e.date > at + 60000);
}

/** The box under a chamber (D52): its state as the header with the time, one line of what it does or asks, and its
 *  session's link with what the session is doing. The name plate above holds only the name. say: chamberSay's line. */
function nowBox(id, data, now, say) {
  const key = stateKeyFor(id, data, now);
  const st = STATES[key] || STATES.working;
  const { last } = agentStateKey(id, data.events, now);
  const looked = data.looked && data.looked.sessions ? data.looked : null;
  // A local mushroom (D71): its cloud session's look is old news; its state comes from its events and its loop.
  const loc = typeof localRun === 'function' ? localRun(id, data) : null;
  const raw = looked && !lookOutdated(id, data) && !loc ? looked.sessions[id] : null;
  const s = raw && /^session_[A-Za-z0-9]+$/.test(raw.session || '') ? raw : null;
  const checked = looked ? utc(looked.checked) : NaN;
  const stale = !(now - checked < LOOKOUT_STALE_MINUTES * 60000);
  const waiting = Boolean(s && !stale && s.state === 'waiting');
  // The newest words win: its session's own summary when that is newer than its last event. An ask in its last
  // event is answered once its session works again, so the session's words win then too (the owner, 2026-12-12: "I
  // already answered the question and it's running some tests, no?").
  const answered = Boolean(s && !stale && s.state === 'working' && last && (last.kind === 'needs_me' || last.needs_me) && checked > last.date.getTime());
  // The lookout's look is newer than the last event (an event after it drops the look, lookOutdated), so its words are.
  const fromSession = Boolean(s && !stale && (s.did || s.doing) && (!last || answered || utc(s.since) > last.date.getTime() || checked > last.date.getTime()));
  const when = answered ? new Date(checked) : waiting || fromSession ? new Date(utc(s.since)) : last ? last.date : null;
  const box = el('div', { class: `now${waiting ? ' now-waiting' : ''}` });
  // A state the lookout sees shows since when it holds ("since 02:11"), not how long ago something happened (the owner,
  // 2026-12-13: "how can it even be 21 min ago?" while the lookout had looked 2 minutes before).
  const lasting = (waiting || fromSession) && !answered;
  box.append(el('div', { class: 'now-head' }, el('span', { class: `badge ${st.cls}`, text: `${st.icon} ${st.word}` }),
    when && !Number.isNaN(when.getTime()) ? el('span', { class: 'when', text: lasting ? `since ${lockTime(when.getTime())}` : ago(when),
      title: lasting && !stale ? `The lookout last looked at ${lockTime(checked)}` : '' }) : null));
  const exact = waiting ? s.needs || 'an approval or an answer' : fromSession ? s.did || s.doing : say || 'Not started yet.';
  // The Stargazer's plain sentence (D54, Haiku) while it is newer than the words it would replace; the exact words stay
  // as the hover tip. A waiting session's ask is always shown exactly.
  const plain = data.roadmap && data.roadmap.plain ? data.roadmap.plain[id] : '';
  const planAt = data.roadmap ? utc(data.roadmap.checked) : NaN;
  // The session's own words win when the lookout wrote them after the Stargazer's sentence (its file is saved when a
  // summary changes, or every 30 minutes).
  const usePlain = Boolean(plain && !waiting && planAt >= (when && !Number.isNaN(when.getTime()) ? when.getTime() - 60000 : 0)
    && !answered && !(fromSession && checked > planAt));
  // The progress bar right under the state (D61).
  const bar = progressBar(id, data);
  if (bar) box.append(bar);
  box.append(el('p', { class: 'now-text', title: usePlain ? exact : '' }, waiting ? el('strong', { text: 'It asks: ' }) : null, usePlain ? plain : exact));
  // Only the link: the word beside it ("running now") was taken away (the owner, 2026-12-13). The link does not need a
  // fresh look: the lookout's last look (even one an event made outdated), else the roster's session (the owner,
  // 2026-12-13: "the its session link is gone for Lion's mane and Turkey tail").
  const anyLook = looked && looked.sessions[id] && /^session_[A-Za-z0-9]+$/.test(looked.sessions[id].session || '') ? looked.sessions[id].session : '';
  const rosterSession = ((data.roster && data.roster.sessions) || {})[id];
  const rosterId = rosterSession && /^session_[A-Za-z0-9]+$/.test(rosterSession.session || '') ? rosterSession.session : '';
  // A session started after the lookout's last look is the newer one (the owner, 2026-12-13: a new Turkey tail
  // session still linked to the old one).
  const rosterNewer = Boolean(rosterId && (!looked || utc(rosterSession.started) > checked));
  const link = rosterNewer ? rosterId : s ? s.session : anyLook || rosterId;
  if (loc) {
    box.append(el('div', { class: 'now-foot' }, el('span', { class: 'when', text: `💻 local on the Mac · ${loc.state} · turn ${loc.turns}`,
      title: `${loc.doing} (since ${lockTime(utc(loc.since))}); local-status in Terminal shows more` })));
  } else if (link) {
    box.append(el('div', { class: 'now-foot' },
      pill(`https://claude.ai/code/${link}`, waiting ? '✋' : '◉', waiting ? 'Answer in its session' : 'Its session', waiting ? 'hot' : '')));
  }
  return box;
}

/** How far a mushroom's job is (D61), from state/progress/<card>.json of the card it holds: done and skipped steps
 *  count whole, the step it is on half. Null when it holds no card with progress. */
function progressShare(id, data) {
  const card = (data.cards || []).filter((c) => c.state === 'taken' && c.takenBy === id).sort(byRank(data.cards))
    .find((c) => data.progress && data.progress[c.id]);
  const steps = card ? data.progress[card.id].steps : null;
  if (!steps || !steps.length) return null;
  const got = steps.reduce((n, s) => n + (['done', 'skipped'].includes(s.status) ? 1 : s.status === 'doing' ? 0.5 : 0), 0);
  return Math.max(0, Math.min(1, got / steps.length));
}

/** A grey bar that fills from red through yellow to green (the owner, 2026-12-13: no words on it). */
function progressBar(id, data) {
  const share = progressShare(id, data);
  if (share === null) return null;
  const pct = Math.round(share * 100);
  const fill = el('span', { class: 'pbar-fill' });
  fill.style.clipPath = `inset(0 ${100 - pct}% 0 0)`;
  return el('div', { class: 'pbar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(pct),
    'aria-label': `${agentLabel(id)}'s job` }, fill);
}

/** The line under a mushroom's plate. */
function chamberSay(id, key, last, data, now) {
  const woke = key === 'working' && wokeByNote(id, data, now);
  const stop = key === 'stopped' && stoppedBy(id, data);
  return key === 'starting' ? 'Starting: reading my task card.'
    : woke ? `Read your note #${woke.number}; back at work.`
      : stop ? stop.text : last ? last.text : 'Not started yet.';
}

/** Updates one chamber's plate, line and drawing state; a plate whose state changed glows briefly. */
function updateChamber(room, data, now) {
  const id = room.id;
  const info = agentInfo(id);
  const key = stateKeyFor(id, data, now);
  const st = STATES[key] || STATES.working;
  const mine = data.events.filter((e) => e.agent === id);
  const last = mine[mine.length - 1];
  World.activity[id] = mine.filter((e) => now - e.date < 6 * 3600000).length;
  const say = chamberSay(id, key, last, data, now);
  const was = room.cell && room.cell.querySelector('.now');
  const nb = nowBox(id, data, now, say);
  // The time in the box changes every minute; only a new state or a new line makes it glow.
  const sig = (n) => (n ? `${n.querySelector('.badge').textContent}|${n.querySelector('.now-text').textContent}` : '');
  if (was && sig(was) !== sig(nb)) {
    nb.classList.add('news');
  }
  room.el.setAttribute('aria-label', `${agentLabel(id)}, ${info.role}: ${st.word}. ${say}`);
  room.stateKey = key;
  if (was) { if (was.textContent !== nb.textContent) was.replaceWith(nb); } else if (room.cell) room.cell.append(nb);
}

/** The task board's and journal's plates, in place. */
function updateDeep(data) {
  const subs = { store: `${data.cards.filter((c) => !['done', 'dropped'].includes(c.state)).length} open`, archive: `${eventsOfLastDay(data).length} entries` };
  for (const room of World.rooms.filter((r) => !r.character)) {
    const chip = room.el.querySelector('.chip');
    const name = room.el.querySelector('.name').textContent;
    if (chip && subs[room.id] && chip.textContent !== subs[room.id]) {
      chip.textContent = subs[room.id];
      room.el.setAttribute('aria-label', `${name}: ${subs[room.id]}`);
    }
  }
}

function eventsOfLastDay(data) {
  if (!data.events.length) return [];
  const lastDay = berlinDay(data.events[data.events.length - 1].date);
  return data.events.filter((e) => berlinDay(e.date) === lastDay);
}

function macState(data) {
  const macs = data.events.filter((e) => e.kind === 'mac_busy' || e.kind === 'mac_free');
  const last = macs[macs.length - 1];
  const lock = data.mac; // the Mac lock (D45): who holds it and who waits, as tools/mac.py wrote it
  if (lock) {
    const now = Date.now();
    const queue = (lock.queue || []).filter((q) => utc(q.expires) > now);
    const h = lock.holder;
    if (h) {
      const late = now > utc(h.until);
      return { busy: true, lock: true, holder: h, queue, late, stale: now > utc(h.until) + 60 * 60000, last,
        word: `Busy: ${agentLabel(h.agent)}`, text: h.what };
    }
    return { busy: false, lock: true, queue, freed: lock.last || null, last, word: 'Free', text: '' };
  }
  if (last && last.kind === 'mac_busy') return { busy: true, word: `Busy: ${agentLabel(last.agent)}`, text: last.text, last };
  return { busy: false, word: last ? 'Free' : 'No news', text: last ? last.text : 'No agent has used the Mac yet.', last };
}

/** A lock time ("2026-12-12T10:05Z") as milliseconds. */
function utc(s) { return Date.parse(String(s).replace(/Z$/, ':00Z')); }

/** A lock time in Berlin time: "10:05" today, "11.12. 10:05" on another day. */
function lockTime(ms) {
  const d = new Date(ms);
  const day = berlinDay(d);
  return day === berlinDay(new Date()) ? clock(d) : `${day.slice(8, 10)}.${day.slice(5, 7)}. ${clock(d)}`;
}

/** The Mother Tree's plate (D72): its name and the mode, cloud or local, like the other plates' states. */
function buildTree(data) {
  const m = modeState(data);
  const sub = m.pending ? `⏳ to ${m.pending.want}…` : m.mode === 'local' ? '💻 local' : '☁ cloud';
  const cls = m.pending ? 'st-work' : m.mode === 'local' ? 'st-work' : 'st-rest';
  const tree = $('tree');
  const plate = el('span', { class: 'plate small' }, el('span', { class: 'name', text: 'Mother Tree' }), el('span', { class: `chip ${cls}`, text: sub }));
  const old = tree.querySelector('.plate');
  if (!old || old.textContent !== plate.textContent) tree.replaceChildren(plate);
  tree.setAttribute('role', 'button');
  tree.tabIndex = 0;
  tree.setAttribute('aria-label', `Mother Tree: ${sub}. Switch between cloud and local`);
  tree.onclick = () => { World.opener = tree; openTree(); };
  tree.onkeydown = (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); tree.onclick(); } };
}

function buildFloor(data) {
  buildTree(data);
  const needs = collectNeeds(data).length + sessionAsks(data).length + startJobs(data).length;
  const waiting = data.notes.filter((n) => n.state === 'open').length;
  const mac = macState(data);
  World.forYou = needs;
  World.objects = [];
  const spec = [
    ['obj-letters', 'spores', 'Spores', needs ? `! ${needs} for you` : waiting ? `⏳ ${waiting} sent` : 'quiet',
      needs ? 'st-needs' : waiting ? 'st-work' : 'st-rest', { count: needs, waiting }, () => openPanel('spores')],
    ['obj-mac', 'hut', 'The Mac', mac.busy ? (mac.late ? '! overdue' : mac.queue && mac.queue.length ? `▶ busy +${mac.queue.length}` : '▶ busy') : '◡ free',
      mac.busy ? (mac.late ? 'st-needs' : 'st-work') : 'st-rest', { busy: mac.busy }, () => openPanel('mac')],
  ];
  for (const [id, kind, label, sub, cls, state, open] of spec) {
    const box = $(id);
    const had = box.querySelector('canvas.obj-art');
    const canvas = had || objectCanvas(kind);
    const plate = el('span', { class: 'plate small' }, el('span', { class: 'name', text: label }), el('span', { class: `chip ${cls}`, text: sub }));
    const old = box.querySelector('.plate');
    if (had && old) {
      if (old.textContent !== plate.textContent) old.replaceWith(plate);
    } else {
      box.replaceChildren(canvas, plate);
    }
    box.setAttribute('aria-label', `${label}: ${sub}`);
    box.onclick = () => { World.opener = box; open(); };
    World.objects.push({ kind, canvas, state });
  }
  sizeFloorPlates();
  updateHudLetters(data);
}

// The top bar's ✉ works like a notification (the owner, 2026-12-12: "opening it didn't remove it, it still shows 1"):
// it counts the things for the owner not yet seen on this browser, and clears when the Spores are opened. The floor's
// Spores keep the full count until each thing is answered.
function needKeys(data) {
  return [...collectNeeds(data).map((n) => `q|${n.from || 'honey-fungus'}|${n.question}`), ...sessionAsks(data).map((a) => a.key),
    ...startJobs(data).map((c) => `start|${c.id}`)];
}

function updateHudLetters(data) {
  const fresh = needKeys(data).filter((k) => !marksHas('needs', k)).length; // seen on any device (marks.js)
  World.freshNeeds = fresh;
  sporesGlow();
  const hud = $('hud-letters');
  hud.hidden = !fresh;
  hudCount('hud-letters', String(fresh));
  hud.setAttribute('aria-label', `${fresh} new spore${fresh === 1 ? '' : 's'} for you`);
}

/** The Spores glow while anything waits for the owner (the owner, 2026-12-12: "glowing around the spores when there is
 *  a new message so it pops more"; later: "spores still has items in for you so it should still glow"): something in
 *  For you, seen or not, or an unread letter or reply. */
function sporesGlow() {
  const box = $('obj-letters');
  if (box) box.classList.toggle('glow', (World.forYou || 0) + (World.freshNeeds || 0) + (World.unreadSpores || 0) > 0);
}

/** Marks everything now waiting for the owner as seen (only the current keys are kept, so the list stays small). */
function markNeedsSeen() {
  if (!World.data) return;
  marksAdd('needs', needKeys(World.data));
  updateHudLetters(World.data);
}

/** Sizes chambers to whole-pixel scales and redraws the background to fit. */
/** The three plates on the floor in one size; see buildFloor. Also on resize: a phone's plates stack their words. */
function sizeFloorPlates() {
  // The three plates on the floor are one size (the owner, 2026-12-12: the Mother Tree's as big as the others, though
  // it has no chip; 2026-12-13: the same distance between them, symmetrical): the widest one's width and the tallest
  // one's height. Their centres are evenly spaced (style.css), so the gaps are equal too.
  const plates = ['obj-letters', 'tree', 'obj-mac'].map((id) => $(id).querySelector('.plate'));
  for (const q of plates) { q.style.minWidth = ''; q.style.minHeight = ''; }
  const sizes = plates.map((q) => q.getBoundingClientRect());
  for (const q of plates) {
    q.style.minWidth = `${Math.ceil(Math.max(...sizes.map((r) => r.width)))}px`;
    q.style.minHeight = `${Math.ceil(Math.max(...sizes.map((r) => r.height)))}px`;
  }
}

function layoutWorld() {
  for (const r of World.rooms) {
    const scale = Math.max(2, Math.min(5, Math.floor((r.el.clientWidth - 8) / CHAMBER.w)));
    r.canvas.style.width = `${CHAMBER.w * scale}px`;
    r.canvas.style.height = `${CHAMBER.h * scale}px`;
  }
  sizeFloorPlates();
  requestAnimationFrame(drawBackgroundStatic);
}

function drawBackgroundStatic() {
  const world = $('world');
  const bg = $('bg');
  const W = Math.ceil(world.clientWidth / WORLD_SCALE);
  const H = Math.ceil(world.scrollHeight / WORLD_SCALE);
  bg.width = W;
  bg.height = H;
  bg.style.width = `${W * WORLD_SCALE}px`;
  bg.style.height = `${H * WORLD_SCALE}px`;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const tod = timeOfDay();
  const sky = SKIES[tod];
  const wr = world.getBoundingClientRect();
  const surface = $('surface').getBoundingClientRect();
  const groundY = Math.round((surface.bottom - wr.top) / WORLD_SCALE);
  const r = rng('forest');

  // Sky in bands, with dithered edges between them.
  for (let y = 0; y < groundY; y++) {
    const tt = y / groundY;
    for (let x = 0; x < W; x++) {
      const band = Math.floor(tt * 7) / 7;
      const next = Math.min(1, band + 1 / 7);
      px(g, x, y, mix(sky.top, sky.bottom, dither(x, y, (tt - band) * 7) ? next : band));
    }
  }
  if (tod === 'night' || tod === 'dusk') {
    for (let i = 0; i < W / 4; i++) px(g, Math.floor(r() * W), Math.floor(r() * groundY * 0.7), r() > 0.8 ? '#fff6d8' : '#9fb0d8');
  }
  // Sun or moon: at the top of the sky, above the star path (the owner, 2026-12-12: not overlapping it).
  const skyBox = $('sky') ? $('sky').getBoundingClientRect() : null;
  const sx = Math.round(W * 0.82);
  const sy = skyBox ? Math.round((skyBox.top - wr.top + 22) / WORLD_SCALE) : Math.round(groundY * 0.22);
  const sun = tod === 'night' ? '#efe8d0' : tod === 'day' ? '#fff3b0' : '#ffd08a';
  for (let y = -5; y <= 5; y++) for (let x = -5; x <= 5; x++) if (x * x + y * y <= 25) px(g, sx + x, sy + y, sun);
  if (tod === 'night') for (let y = -5; y <= 5; y++) for (let x = -5; x <= 5; x++) if ((x - 2) ** 2 + (y + 1) ** 2 <= 16) px(g, sx + x, sy + y, sky.top);
  // Hills with little pines.
  for (let x = 0; x < W; x++) {
    const h1 = Math.round(groundY - 14 - 6 * Math.sin(x / 23) - 4 * Math.sin(x / 9 + 1));
    for (let y = h1; y < groundY; y++) px(g, x, y, sky.hill);
    const h2 = Math.round(groundY - 7 - 3 * Math.sin(x / 15 + 2));
    for (let y = h2; y < groundY; y++) px(g, x, y, sky.hill2);
  }
  for (let i = 0; i < W / 14; i++) {
    const x = Math.floor(r() * W);
    const base = Math.round(groundY - 7 - 3 * Math.sin(x / 15 + 2));
    for (let j = 0; j < 7; j++) px(g, x - Math.floor(j / 2), base - 7 + j, sky.hill2, 1 + Math.floor(j / 2) * 2, 1);
  }
  // The Mother Tree (the owner). No roots drawn below it (the owner, 2026-12-13): the mycelium threads start there.
  const tree = $('tree').getBoundingClientRect();
  // The trunk is drawn centred on the plate, which stays exactly between the Spores and the Mac (the owner,
  // 2026-12-13: symmetrical): 7 world pixels wide when the centre falls near a pixel's middle, else 6.
  const cx = (tree.left + tree.width / 2 - wr.left) / WORLD_SCALE;
  const odd = cx - Math.floor(cx) >= 0.25 && cx - Math.floor(cx) < 0.75;
  const tx = odd ? Math.floor(cx) : Math.round(cx);
  const leaf = tod === 'night' ? ['#1f3a2a', '#2c4d36', '#3b6244'] : ['#3d6b2f', '#4f8a3a', '#6fae4a'];
  px(g, tx - 3, groundY - 26, '#5a3c26', odd ? 7 : 6, 26);
  px(g, tx - 1, groundY - 26, '#7a5536', 2, 26);
  for (const [dx, dy, rr] of [[0, -40, 15], [-13, -32, 11], [13, -33, 11], [-6, -48, 10], [7, -47, 10]]) {
    for (let y = -rr; y <= rr; y++) {
      for (let x = -rr; x <= rr; x++) {
        const d = (x * x + y * y) / (rr * rr);
        if (d > 1) continue;
        const shade = y < -rr / 3 ? 2 : y < rr / 3 ? 1 : 0;
        px(g, tx + dx + x, groundY + dy + y, leaf[dither(x, y, 0.3) && shade > 0 ? shade - 1 : shade]);
      }
    }
  }
  for (let i = 0; i < 12; i++) px(g, tx - 14 + Math.floor(r() * 28), groundY - 54 + Math.floor(r() * 26), tod === 'night' ? '#4a6a50' : '#c8352b');
  // Grass.
  for (let x = 0; x < W; x++) {
    px(g, x, groundY - 1, '#5f9a3e');
    px(g, x, groundY, '#4a7a30', 1, 2);
    if (r() > 0.7) px(g, x, groundY - 2 - Math.floor(r() * 2), '#6fae4a');
  }
  // Soil: darker the deeper, with stones.
  const deep = H - groundY;
  const soil = ['#6b4a2f', '#5e4029', '#513723', '#442e1e', '#382619', '#2c1e14'];
  for (let y = groundY + 2; y < H; y++) {
    const tt = (y - groundY) / deep;
    const band = Math.min(soil.length - 1, Math.floor(tt * soil.length));
    for (let x = 0; x < W; x++) {
      const next = Math.min(soil.length - 1, band + 1);
      px(g, x, y, soil[dither(x, y, tt * soil.length - band) ? next : band]);
    }
  }
  for (let i = 0; i < (W * deep) / 300; i++) {
    const x = Math.floor(r() * W);
    const y = groundY + 4 + Math.floor(r() * deep);
    const w = 1 + Math.floor(r() * 3);
    px(g, x, y, r() > 0.5 ? '#7a5a3e' : '#2a1c13', w, Math.max(1, w - 1));
  }
  // Mycelium threads, routed only through the gaps between chambers so they never cross a name or a line of text:
  // a trunk from the Mother Tree into the hub, the surface objects joining the trunk in the strip of soil under the
  // surface, and from the hub sideways, down the gaps between columns, along the gap above each chamber's row, and
  // into the chamber's roof. Threads to the same side share their path, like the branches of one root.
  World.threads = [];
  const W_ = (v) => Math.round((v - wr.left) / WORLD_SCALE);
  const H_ = (v) => Math.round((v - wr.top) / WORLD_SCALE);
  const hubRoom = World.rooms.find((rm) => rm.props === 'honey-fungus');
  if (hubRoom) {
    const hubCell = hubRoom.el.getBoundingClientRect();
    const hubPic = hubRoom.canvas.getBoundingClientRect();
    const hub = { x: W_(hubPic.left + hubPic.width / 2), y: H_(hubPic.top + hubPic.height / 2) };
    const plates = [...document.querySelectorAll('#surface .plate')].map((n) => n.getBoundingClientRect());
    const plateBottom = Math.max(...plates.map((q) => q.bottom));
    const firstTop = Math.min(...World.rooms.map((rm) => rm.el.getBoundingClientRect().top));
    const band = H_((plateBottom + firstTop) / 2);
    const treePlate = $('tree').querySelector('.plate').getBoundingClientRect();
    World.threads.push({ id: 'honey-fungus', pts: path([{ x: tx, y: H_(treePlate.bottom) + 1 }, { x: tx, y: band }, { x: hub.x, y: band }, hub]) });
    for (const o of ['obj-letters', 'obj-mac']) {
      const q = $(o).querySelector('.plate').getBoundingClientRect();
      const ox = W_(q.left + q.width / 2);
      World.threads.push({ id: o, pts: path([{ x: ox, y: H_(q.bottom) + 1 }, { x: ox, y: band }, { x: tx, y: band }]) });
    }
    // The lane down each side of the hub: the gap to its neighbour in the same row, or the page's edge.
    const lane = (side) => {
      const next = World.rooms
        .map((rm) => rm.el.getBoundingClientRect())
        .filter((q) => Math.abs(q.top - hubCell.top) < 4 && (side < 0 ? q.right <= hubCell.left : q.left >= hubCell.right))
        .sort((p1, p2) => (side < 0 ? p2.right - p1.right : p1.left - p2.left))[0];
      if (next) return W_(side < 0 ? (next.right + hubCell.left) / 2 : (hubCell.right + next.left) / 2);
      return side < 0 ? Math.max(1, W_(hubCell.left) - 2) : Math.min(W_(wr.right) - 2, W_(hubCell.right) + 1);
    };
    for (const rm of World.rooms) {
      if (rm === hubRoom) continue;
      const cell = rm.el.getBoundingClientRect();
      const pic = rm.canvas.getBoundingClientRect();
      const c = { x: W_(pic.left + pic.width / 2), y: H_(pic.top + pic.height / 2) };
      let pts;
      if (Math.abs(cell.top - hubCell.top) < 4) {
        pts = [hub, c]; // the same row: straight across the gap between them
      } else {
        const side = c.x > hub.x + 4 ? 1 : -1;
        const x = lane(side);
        const y = H_(cell.top) - 3;
        pts = [hub, { x, y: hub.y }, { x, y }, { x: c.x, y }, c];
      }
      World.threads.push({ id: rm.id, pts: path(pts) });
    }
  }
  for (const th of World.threads) {
    const busy = (World.activity[th.id] || 0) > 0;
    for (const p of th.pts) {
      px(g, p.x, p.y, busy ? '#efe6cf' : '#b8a888');
      if (busy) px(g, p.x + 1, p.y, '#d8ccb0');
    }
  }
  World.bgStatic = c;
  World.groundY = groundY;
  World.tod = tod;
  World.fireflies = Array.from({ length: tod === 'night' ? 14 : 0 }, () => ({ x: r() * W, y: groundY - 4 - r() * 30, p: r() * 6.28 }));
  World.spores = Array.from({ length: Math.floor(W / 20) }, () => ({ x: r() * W, y: groundY + 6 + r() * (deep - 10), p: r() * 6.28 }));
  drawBackground();
}

/** The pixels of a line through the corner points, with each corner cut by two pixels so it bends like a root. */
function path(corners) {
  const pts = [];
  const add = (x, y) => {
    const last = pts[pts.length - 1];
    if (!last || last.x !== x || last.y !== y) pts.push({ x, y });
  };
  const line = (a, b) => {
    const n = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
    for (let i = 0; i <= n; i++) add(Math.round(a.x + ((b.x - a.x) * i) / (n || 1)), Math.round(a.y + ((b.y - a.y) * i) / (n || 1)));
  };
  const toward = (a, b, d) => {
    const len = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) || 1;
    const k = Math.min(d, len / 2) / len;
    return { x: Math.round(a.x + (b.x - a.x) * k), y: Math.round(a.y + (b.y - a.y) * k) };
  };
  let from = corners[0];
  for (let i = 1; i < corners.length; i++) {
    const c = corners[i];
    if (i < corners.length - 1) {
      line(from, toward(c, from, 2));
      from = toward(c, corners[i + 1], 2);
      line(pts[pts.length - 1], from);
    } else line(from, c);
  }
  return pts;
}

function drawBackground() {
  const bg = $('bg');
  const g = bg.getContext('2d');
  if (!World.bgStatic) return;
  g.drawImage(World.bgStatic, 0, 0);
  const t = World.t;
  // Pulses: travel the threads of mushrooms that were busy in the last six hours.
  for (const th of World.threads) {
    const n = World.activity[th.id] || 0;
    if (!n) continue;
    const len = th.pts.length;
    for (let k = 0; k < Math.min(3, n); k++) {
      const i = Math.floor((t * 2 + k * (len / 3) + th.pts.length * 7) % len);
      const p = th.pts[len - 1 - i];
      px(g, p.x - 1, p.y - 1, '#fff6c8', 3, 3);
      px(g, p.x, p.y, '#ffffff');
    }
  }
  for (const f of World.fireflies) {
    const on = Math.sin(t / 3 + f.p) > 0.2;
    if (on) px(g, Math.round(f.x + Math.sin(t / 7 + f.p) * 3), Math.round(f.y + Math.cos(t / 5 + f.p) * 2), '#f6f08a');
  }
  for (const s of World.spores) px(g, Math.round(s.x + Math.sin(t / 9 + s.p) * 2), Math.round(s.y - (t / 4 + s.p * 10) % 12), '#8a7458');
}

function frame() {
  World.t += 1;
  for (const r of World.rooms) drawChamber(r.canvas, r, World.t);
  for (const o of World.objects) {
    const g = o.canvas.getContext('2d');
    g.clearRect(0, 0, o.canvas.width, o.canvas.height);
    OBJECTS[o.kind].draw(g, o.state, World.t);
  }
  drawBackground();
}

function start() {
  clearInterval(World.timer);
  frame();
  if (!REDUCED_MOTION) World.timer = setInterval(() => { if (!document.hidden) frame(); }, 160);
}

let resizeTimer = null;
window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(layoutWorld, 150); });
// The sky follows the clock: redraw it every ten minutes.
setInterval(() => { if (World.data && timeOfDay() !== World.tod) drawBackgroundStatic(); }, 600000);

// ------------------------------------------------------------------ windows (dialogs)

const PANELS = {
  spores: { title: 'Spores: to you and from you', node: 'spores', art: 'spores' },
  today: { title: 'Journal: what happened', node: 'timeline', art: null },
  tasks: { title: 'Task board: what is waiting', node: 'board', art: null },
  settings: { title: 'Connect to your Mycelium', node: 'setup', art: null },
  alerts: { title: 'Notifications and the app', node: 'alerts', art: null },
};

function openDialog(title, portrait, content) {
  const dlg = $('dlg');
  $('dlg-title').textContent = title;
  const pic = $('dlg-pic');
  pic.replaceChildren();
  if (portrait) pic.append(portrait);
  pic.hidden = !portrait;
  const body = $('dlg-body');
  // Panels kept in the store are moved in, and back out on close.
  for (const n of [...body.children]) if (n.dataset.home) $(n.dataset.home).append(n); else n.remove();
  body.append(content);
  World.redraw = null;
  dlg.hidden = false;
  document.body.classList.add('dlg-open');
  $('dlg-close').focus();
  body.scrollTop = 0;
}

function closeDialog() {
  const dlg = $('dlg');
  if (dlg.hidden) return;
  dlg.hidden = true;
  World.redraw = null;
  document.body.classList.remove('dlg-open');
  const body = $('dlg-body');
  for (const n of [...body.children]) if (n.dataset.home) $(n.dataset.home).append(n); else n.remove();
  if (World.opener && document.contains(World.opener)) World.opener.focus();
}

function openPanel(name) {
  if (name === 'mac') return openMac();
  // Letters and notes are one place now, the Spores (D52); the old names open it at their part.
  if (name === 'letters' || name === 'notes' || name === 'spores') {
    openPanel_('spores');
    markSeen('letters');
    markSeen('notes');
    markNeedsSeen();
    sporesTab(name === 'notes' ? 'from' : name === 'letters' ? 'for' : (collectNeeds(World.data).length || sessionAsks(World.data).length || startJobs(World.data).length ? 'for' : 'from'));
    return;
  }
  openPanel_(name);
}

/** The Spores' two tabs (D52): "for" (the mushrooms' questions) or "from" (the owner's notes). */
function sporesTab(which) {
  for (const t of ['for', 'from']) {
    $(`tab-${t}`).setAttribute('aria-selected', String(t === which));
    $(`spores-${t}`).hidden = t !== which;
  }
}

/** The tabs' counts: questions waiting for the owner, and notes not handled yet. */
function sporesCounts(data) {
  const asks = collectNeeds(data).length + sessionAsks(data).length + startJobs(data).length;
  const open = threads(data.notes || []).roots.filter((n) => !isArchived(n) && threadState(n, data.notes).cls !== 'st-done').length;
  $('tab-for').textContent = asks ? `For you · ${asks}` : 'For you';
  $('tab-from').textContent = open ? `From you · ${open} waiting` : 'From you';
}

function openPanel_(name) {
  const p = PANELS[name];
  const node = $(p.node);
  node.dataset.home = 'store';
  const wrap = node.closest('.store-item') || node;
  wrap.dataset.home = 'store';
  openDialog(p.title, p.art ? objectPortrait(p.art) : null, wrap);
}

function objectPortrait(kind) {
  const o = OBJECTS[kind];
  const c = el('canvas', { width: String(o.w), height: String(o.h), class: 'portrait', 'aria-hidden': 'true' });
  o.draw(c.getContext('2d'), { count: 1, waiting: 0, busy: false }, 0);
  return c;
}

function openMac() {
  const data = World.data;
  const mac = macState(data);
  const box = el('div', { class: 'mac-panel' });
  if (mac.lock) {
    const h = mac.holder;
    box.append(el('p', {}, el('span', { class: `badge ${mac.busy ? (mac.late ? 'st-needs' : 'st-work') : 'st-rest'}`,
      text: mac.busy ? (mac.late ? '! Overdue' : '▶ Busy') : '◡ Free' }), ' ',
    h ? `${agentLabel(h.agent)} holds it: ${h.what}.` : 'No mushroom holds it now.'));
    if (h) {
      box.append(el('p', { class: 'last', text: `Since ${lockTime(utc(h.since))}, until about ${lockTime(utc(h.until))}${h.task ? ` · card ${h.task}` : ''}` }));
      if (mac.stale) box.append(el('p', { class: 'fine', text: 'Over an hour past its time: another mushroom may take it over, and Honey fungus frees it at its check-in if the session has ended.' }));
      else if (mac.late) box.append(el('p', { class: 'fine', text: 'Past its time: the job may just be slow. After one more hour others may take it over.' }));
    } else if (mac.freed) {
      box.append(el('p', { class: 'last', text: `Last: ${agentLabel(mac.freed.agent)} (${mac.freed.what}), freed ${lockTime(utc(mac.freed.freed))}${mac.freed.by !== mac.freed.agent ? ` by ${agentLabel(mac.freed.by)}` : ''}` }));
    }
    if (mac.queue.length) {
      box.append(el('p', { class: 'fine', text: 'Waiting, in this order:' }));
      box.append(el('ol', { class: 'mac-queue' }, ...mac.queue.map((q) =>
        el('li', { text: `${agentLabel(q.agent)}: ${q.what} (since ${lockTime(utc(q.since))})` }))));
    }
  } else {
    box.append(el('p', {}, el('span', { class: `badge ${mac.busy ? 'st-work' : 'st-rest'}`, text: mac.busy ? '▶ Busy' : '◡ Free' }),
      ' ', mac.busy ? `${agentLabel(mac.last.agent)} is using it.` : 'No agent holds it now.'));
    if (mac.last) box.append(el('p', { class: 'last' }, rich(mac.text), el('span', { class: 'when', text: ` · ${ago(mac.last.date)}` })));
  }
  box.append(el('p', { class: 'fine', text: 'The Mac builds and tests pixel. One heavy job at a time (a build, a test run or a measurement): a mushroom takes the Mac lock first, others wait their turn in order (tools/mac.py, D45).' }));
  openDialog('The Mac', objectPortrait('hut'), box);
  World.redraw = openMac;
}

/** The Mother Tree's window (D72): cloud or local mode, and the switch. A switch is a note (label `mode`) that the
 *  Mac's watcher (tools/local.py watch, launchd) acts on: local-start or local-stop, as in Terminal. */
function openTree() {
  const data = World.data;
  const m = modeState(data);
  const box = el('div', { class: 'mac-panel' });
  const since = Number.isNaN(m.since) ? '' : ` since ${lockTime(m.since)}`;
  box.append(el('p', {}, el('span', { class: `badge ${m.mode === 'local' ? 'st-work' : 'st-rest'}`, text: m.mode === 'local' ? '💻 Local' : '☁ Cloud' }), ' ',
    m.mode === 'local'
      ? `The mushrooms that use the Mac run as local sessions on the Mac${since}: no approval stops them.`
      : `The mushrooms run in the cloud${since}.`));
  if (m.mode === 'local' && m.list.length) {
    box.append(el('ul', { class: 'mac-queue' }, ...m.list.map((a) => {
      const s = m.agents[a] || {};
      return el('li', { text: `${agentLabel(a)}: ${s.state || '?'}${s.card ? ` · ${s.card}` : ''}${s.turns ? ` · turn ${s.turns}` : ''}` });
    })));
  }
  if (m.pending) {
    const late = m.pending.open && Date.now() - m.pending.created > 2 * 60000;
    box.append(el('p', {}, el('span', { class: `badge ${late ? 'st-needs' : 'st-work'}`, text: late ? '! Not picked up' : '⏳ Switching' }), ' ',
      `To ${m.pending.want}: note #${m.pending.number}, sent ${lockTime(+m.pending.created)}. `,
      late ? 'The Mac has not picked it up after 2 minutes: is it awake, on power and unlocked, and is its watcher installed (setup/local.md)?'
        : m.pending.open ? 'The Mac picks it up within about 30 seconds.' : 'The Mac is switching; handing over from the cloud can take up to 40 minutes. The result is written on the note.'));
    box.append(el('p', { class: 'pills' }, pill(m.pending.url, '↗', `Note #${m.pending.number}`)));
  }
  // The switch: two buttons, the current mode pressed; the other asks for a second tap, like every Send.
  const want = m.mode === 'local' ? 'cloud' : 'local';
  const now = el('input', { type: 'checkbox', id: 'mode-now' });
  const status = el('span', { class: 'sent', role: 'status' });
  const opts = el('div', { class: 'row mode-switch' });
  let armed = null;
  for (const [mode, label] of [['cloud', '☁ Cloud'], ['local', '💻 Local']]) {
    const b = el('button', { type: 'button', class: `opt${mode === m.mode ? ' current' : ''}`, 'aria-pressed': String(mode === m.mode), text: label });
    if (mode === m.mode || m.pending) b.disabled = true;
    b.addEventListener('click', async () => {
      if (!armed) {
        b.textContent = `Tap again: switch to ${mode}`;
        armed = setTimeout(() => { armed = null; b.textContent = label; }, 5000);
        return;
      }
      clearTimeout(armed);
      armed = null;
      b.disabled = true;
      b.textContent = 'Sending…';
      const fields = { kind: 'mode', agent: 'honey-fungus', mode, ...(mode === 'cloud' && now.checked ? { now: 'yes' } : {}),
        text: mode === 'local' ? 'Switch to local mode (D71): local-start on the Mac.' : 'Switch back to the cloud (D71): local-stop on the Mac.' };
      try {
        // `waiting` keeps Honey fungus's watcher away from it; `mode` is what the Mac's watcher looks for.
        const r = await sendNote(`note: switch to ${mode}`, noteBody(fields), ['waiting', 'mode']);
        status.textContent = r.demo ? 'Demo: nothing was sent.' : `Sent as note #${r.number}: the Mac picks it up within about 30 seconds.`;
        b.textContent = 'Sent ✓';
        run(true);
      } catch (err) {
        status.textContent = err.message;
        b.disabled = false;
        b.textContent = label;
      }
    });
    opts.append(b);
  }
  box.append(opts, status);
  if (want === 'cloud') {
    box.append(el('p', { class: 'fine' }, el('label', { for: 'mode-now' }, now, ' End the local turns at once (otherwise each mushroom finishes its current turn first)')));
  }
  box.append(el('p', { class: 'fine', text: 'Local: Turkey tail, Oyster and Hat thrower (those with a card) run as Claude Code sessions on your Mac, so no approval stops them at night; keep the Mac on power, awake and unlocked (tests open app windows). Cloud: they run in the cloud and borrow the Mac. Switching sends a note; the watcher on your Mac does the rest (tools/local.py, D71, D72).' }));
  openDialog('Mother Tree', null, box);
  World.redraw = openTree;
}

function openAgent(id, opener) {
  World.opener = opener;
  const portrait = el('canvas', { width: String(CHAR_W), height: String(CHAR_H), class: 'portrait', 'aria-hidden': 'true' });
  drawSprite(portrait, agentInfo(id).sprite);
  openDialog(`${agentLabel(id)} · ${agentInfo(id).role}`, portrait, agentPanel(id, World.data));
  World.redraw = () => {
    const body = $('dlg-body');
    // A form the owner opened (Start, Message, Model) stays as it is.
    // Opened folds and the scroll place are kept by refreshOpenWindow (keepView).
    if (body.querySelector('.acts > .form:not([hidden])')) return;
    body.replaceChildren(agentPanel(id, World.data));
  };
  markSeen('agent', id);
}

/** After a live refresh: a window drawn once from the data (a mushroom's, the Mac's) is drawn again with the news;
 *  the letters, notes, journal and task board redraw by themselves. Never while the owner is typing in it. */
function refreshOpenWindow() {
  if ($('dlg').hidden || typeof World.redraw !== 'function') return;
  keepView(() => World.redraw());
}

$('dlg-close').addEventListener('click', closeDialog);
$('dlg').addEventListener('click', (ev) => { if (ev.target === $('dlg')) closeDialog(); });
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') closeDialog(); });
