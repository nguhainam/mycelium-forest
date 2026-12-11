// The mushrooms, as 12×12 pixel maps (original art). '.' is empty; every other letter is a colour of its palette.
'use strict';

const SPRITES = {
  'honey-fungus': {
    palette: { h: '#b8862b', H: '#e0b04a', s: '#e9dcc0', g: '#4a6b2f' },
    rows: [
      '............',
      '..hh....hh..',
      '.hHHh..hHHh.',
      '.hhhh..hhhh.',
      '..ss....ss..',
      '..ss.hh.ss..',
      '..ssHHHhss..',
      '...s.hhs.s..',
      '...s..s.s...',
      '...ss.s.s...',
      '....ssss....',
      '..gggggggg..',
    ],
  },
  'turkey-tail': {
    palette: { a: '#5a3a22', b: '#9b6b3f', c: '#c8a06a', d: '#6e7f8c', e: '#efe6d2', w: '#6b4a2b', W: '#8a623a' },
    rows: [
      '............',
      '............',
      '...eeeeee...',
      '..edddddde..',
      '.edccccccde.',
      '.dcbbbbbbcd.',
      'edcbaaaabcde',
      'wwwwwwwwwwww',
      'wWwwwWwwwWww',
      'wwwwwwwwwwww',
      '............',
      '............',
    ],
  },
  'oyster': {
    palette: { o: '#a9a9a3', O: '#d6d4cc', s: '#e8e4d8', w: '#6b4a2b', W: '#8a623a' },
    rows: [
      '............',
      '............',
      '..oooooo....',
      '.oOOOOOOo...',
      '.oOOOOOOOo..',
      '..ooOOOOOOo.',
      '....ooOOOOo.',
      '......ooso..',
      '.......ss...',
      'wwwwwwwwwwww',
      'wWwwwWwwwWww',
      'wwwwwwwwwwww',
    ],
  },
  'hat-thrower': {
    palette: { k: '#1d1b1a', v: '#9fc3c9', V: '#e3f4f4', t: '#c9dcc0', g: '#4a6b2f' },
    rows: [
      '............',
      '.....kk.....',
      '....kkkk....',
      '.....kk.....',
      '....vvvv....',
      '...vVVVVv...',
      '...vVVVVv...',
      '....vvvv....',
      '.....tt.....',
      '.....tt.....',
      '.....tt.....',
      '..gggggggg..',
    ],
  },
  'lions-mane': {
    palette: { l: '#d9cfb6', L: '#fbf7ea', w: '#6b4a2b', W: '#8a623a' },
    rows: [
      '............',
      '...llllll...',
      '..lLLLLLLl..',
      '.lLLLLLLLLl.',
      '.lLlLlLlLLl.',
      '.llLlLlLlll.',
      '.l.l.l.l.l..',
      '..l.l.l.l...',
      '...l...l....',
      'wwwwwwwwwwww',
      'wWwwwWwwwWww',
      'wwwwwwwwwwww',
    ],
  },
  'fly-agaric': {
    palette: { r: '#c8352b', w: '#f4efe4', s: '#efe7d6', S: '#cfc3a8', g: '#4a6b2f' },
    rows: [
      '............',
      '....rrrr....',
      '..rrwrrrrr..',
      '.rrrrrrwrrr.',
      '.rwrrrrrrrr.',
      'rrrrrwrrrwrr',
      '.....ss.....',
      '....ssss....',
      '.....ss.....',
      '.....ss.....',
      '....SSSS....',
      '..gggggggg..',
    ],
  },
};

/** Draw a sprite into a 12×12 canvas (CSS scales it up with crisp pixels). */
function drawSprite(canvas, key) {
  const sprite = SPRITES[key];
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 12, 12);
  if (!sprite) return;
  sprite.rows.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      const colour = sprite.palette[ch];
      if (colour) {
        ctx.fillStyle = colour;
        ctx.fillRect(x, y, 1, 1);
      }
    });
  });
}
