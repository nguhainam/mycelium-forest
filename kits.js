// Veiled lady's window (D115): the whole screen, in three parts. Left, every generated UI kit (kits/ in the mycelium
// repo, written by tools/kit.py): open, rename, delete. Middle, the chosen kit's pictures, in the dark or the light
// look, alone or next to another kit. Right, what every mushroom's window has: its state, questions, chat and buttons
// (agentPanel, app.js). On a phone the three parts are tabs.
// The page cannot write files: Rename and Delete are notes (`kind: kit`) that the Mac runner carries out within about a
// minute. The list shows the change at once (KitChanges) and takes it back when the Mac could not do it.

/* global World, $, el, agentPanel, questionsKey, sendButton, noteTitle, ago, clock, mapLimit, berlinDay, run */
'use strict';

const KIT_AGENT = 'veiled-lady';
const KIT_WINDOW = '.studio:not(.ideas)'; // Liberty cap's window (ideas.js) has the same three parts
const KIT_PICTURE = /^(dark|light)-(\d+)-([a-z0-9-]+)\.png$/;
const KIT_STORE = 'mycelium.kits'; // the browser's store for the pictures, by their content's fingerprint (sha)
const KIT_STATES = {
  draft: null,
  approved: { icon: '✓', word: 'Chosen', cls: 'st-done' },
  'in-pixel': { icon: '★', word: 'In pixel', cls: 'st-done' },
};

/** What is chosen in the window; it stays while the page is open. */
const Studio = { kit: '', look: 'dark', against: '', tab: 'kit', form: '', said: '', about: '', icon: '', words: new Map() }; // about: the kit whose text is unfolded; icon: the one you clicked; words: what you wrote for each icon, not sent yet

/** What you changed in this visit and the repo does not show yet: kit -> { what, name, number, closed }. */
const KitChanges = new Map();
const KIT_LATE = 120000; // after this long the list says that the Mac still has to do it

/** The kits among the repo's files, newest first: kit.json plus its pictures as [{look, order, part, sha, path}]. */
function kitsFrom(tree, content) {
  const kits = [];
  for (const [path, text] of content) {
    const m = path.match(/^kits\/([^/]+)\/kit\.json$/);
    if (!m) continue;
    try {
      const k = JSON.parse(text);
      if (!k || k.id !== m[1] || typeof k.name !== 'string') continue;
      k.pictures = tree.map((f) => {
        const p = f.path.startsWith(`kits/${k.id}/`) && f.path.slice(k.id.length + 6).match(KIT_PICTURE);
        return p ? { look: p[1], order: Number(p[2]), part: p[3], sha: f.sha, path: f.path } : null;
      }).filter(Boolean).sort((a, b) => a.order - b.order);
      k.icons = iconsFrom(content.get(`kits/${k.id}/icons.json`));
      kits.push(k);
    } catch { /* tools/check.py reports it */ }
  }
  return kits.sort((a, b) => (a.id < b.id ? 1 : -1));
}

/** A kit's icons as shapes (icons.json, D122), or null: a kit from before has only their picture. */
function iconsFrom(text) {
  if (!text) return null;
  try {
    const d = JSON.parse(text);
    return Array.isArray(d.icons) && d.icons.length && d.looks ? d : null;
  } catch { return null; } // tools/check.py reports it
}

/** The kits as they will be once the Mac has done what you asked: without the deleted ones, with the new names. */
function kitsOf(data) {
  return ((data && data.kits) || []).map((k) => {
    const c = kitChangeOf(data, k.id);
    return !c ? k : c.what === 'delete' ? null : { ...k, name: c.name || k.name };
  }).filter(Boolean);
}

/** The change this kit waits for: from this visit, else from the open note (another device, or after a reload). */
function kitChangeOf(data, id) {
  const n = kitNote(data, id);
  return KitChanges.get(id) || (n && ['rename', 'delete'].includes(n.fields.what) ? { what: n.fields.what, name: n.fields.name, number: n.number } : null);
}

/** News: a change that the repo shows now is done. One whose note is closed while the kit is as it was did not work:
 *  it is taken back and the Mac's words are shown. The files can be a moment older than the note, so look twice. */
function kitsNews(data) {
  for (const [id, c] of KitChanges) {
    const k = data.kits.find((x) => x.id === id);
    if (!k || (c.what === 'rename' && k.name === c.name)) { KitChanges.delete(id); continue; }
    const n = c.number && data.notes.find((x) => x.number === c.number);
    if (!n || n.state === 'open') continue;
    if (!c.closed) {
      c.closed = Date.now();
      setTimeout(() => run(true), 15000);
    } else if (Date.now() - c.closed >= 14000) {
      KitChanges.delete(id);
      const last = n.replies[n.replies.length - 1];
      Studio.said = `"${k.name}" was not ${c.what}d. ${last ? last.text : ''}`.trim();
    }
  }
}
const kitById = (data, id) => kitsOf(data).find((k) => k.id === id) || null;
const kitDate = (k) => new Date(k.made.replace(/Z$/, ':00Z'));
const partName = (part) => { const t = part.replace(/-/g, ', '); return t[0].toUpperCase() + t.slice(1); };

/** The open note that renames or deletes this kit, while the Mac has not done it yet. */
function kitNote(data, id) {
  return (data.notes || []).find((n) => n.state === 'open' && n.fields.kind === 'kit' && n.fields.kit === id) || null;
}

// ------------------------------------------------------------------ the pictures

/** Reads each picture once: kept for this visit as an address the page can show, and in the browser's store for the
 *  next one. Three at a time, so GitHub's limit on bursts is never near. */
const KitPics = {
  source: null,
  urls: new Map(), // sha -> Promise of the picture's address
  shown: new Map(), // sha -> { src, width, height } of a picture that was on the screen: drawn again, it stands there at once
  shapes: new Map(), // a part, whatever its look -> width / height: the other look's picture has the same
  queue: [],
  busy: 0,

  url(pic) {
    if (!this.urls.has(pic.sha)) {
      const p = new Promise((done, fail) => { this.queue.push({ pic, done, fail }); });
      p.catch(() => this.urls.delete(pic.sha)); // a failed one is asked for again next time
      this.urls.set(pic.sha, p);
      this.next();
    }
    return this.urls.get(pic.sha);
  },

  async next() {
    if (this.busy >= 3 || !this.queue.length) return;
    const { pic, done, fail } = this.queue.shift();
    this.busy++;
    try { done(URL.createObjectURL(await this.read(pic))); } catch (err) { fail(err); }
    this.busy--;
    this.next();
  },

  async read(pic) {
    const key = `${location.origin}${location.pathname}kit-picture/${pic.sha}`;
    const store = this.source.keepsPictures && 'caches' in window ? await caches.open(KIT_STORE).catch(() => null) : null;
    const kept = store && await store.match(key).catch(() => null);
    if (kept) return kept.blob();
    const blob = new Blob([await this.source.picture(pic)], { type: 'image/png' });
    if (store) await store.put(key, new Response(blob)).catch(() => {});
    return blob;
  },

  /** Drops stored pictures of kits that are gone. */
  async prune(kits) {
    if (!('caches' in window) || !(await caches.has(KIT_STORE).catch(() => false))) return;
    const keep = new Set(kits.flatMap((k) => k.pictures.map((p) => p.sha)));
    const store = await caches.open(KIT_STORE);
    for (const req of await store.keys()) if (!keep.has(req.url.split('/').pop())) await store.delete(req);
  },

  forget() { if ('caches' in window) caches.delete(KIT_STORE).catch(() => {}); },
};

/** A picture that loads when it comes near the screen. */
const kitSeen = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { kitSeen.unobserve(e.target); e.target.dispatchEvent(new Event('seen')); }
}, { rootMargin: '400px' });

function kitPicture(pic, alt, cls = '') {
  const img = el('img', { class: `kit-img ${cls}`, alt, draggable: 'false' });
  const box = el('span', { class: 'kit-pic waits-pic' }, img);
  const was = KitPics.shown.get(pic.sha);
  if (was) { // with its size, so nothing below it moves and you keep your place
    Object.assign(img, was);
    box.classList.remove('waits-pic');
    return box;
  }
  const part = pic.path.replace(/\/(dark|light)-/, '/');
  if (!cls && KitPics.shapes.has(part)) box.style.aspectRatio = KitPics.shapes.get(part); // its place while it loads
  img.addEventListener('load', () => {
    KitPics.shown.set(pic.sha, { src: img.src, width: img.naturalWidth, height: img.naturalHeight });
    KitPics.shapes.set(part, img.naturalWidth / img.naturalHeight);
    box.style.aspectRatio = '';
  });
  const load = async () => {
    box.classList.add('waits-pic');
    try { img.src = await KitPics.url(pic); box.classList.remove('waits-pic'); } catch (err) {
      const again = el('button', { type: 'button', class: 'small', text: 'Try again' });
      const said = el('span', { class: 'kit-fail' }, `This picture did not load. ${err.message} `, again);
      again.addEventListener('click', (ev) => { ev.stopPropagation(); said.remove(); load(); });
      box.classList.remove('waits-pic');
      box.append(said);
    }
  };
  img.addEventListener('seen', load, { once: true });
  kitSeen.observe(img);
  return box;
}

// ------------------------------------------------------------------ left: the list

function kitList(data) {
  const box = el('section', { class: 'kits-list', 'aria-label': 'All UI kits' });
  const all = kitsOf(data);
  box.append(el('h3', { text: `UI kits · ${all.length}` }));
  if (data.connected) {
    box.append(sendButton('＋ Draw pixel\'s kit now', () => ({
      title: noteTitle({}, 'message: a kit of pixel as it is now'),
      fields: { kind: 'message', agent: KIT_AGENT, text: 'Draw a new UI kit of pixel\'s main as it is now, nothing changed, and save it as "Current design".' },
    })));
  }
  if (Studio.said) box.append(el('p', { class: 'kit-warn', role: 'status', text: `⚠ ${Studio.said}` }));
  for (const k of kitsLate(data)) box.append(el('p', { class: 'fine kit-waits', text: `⏳ The Mac still has to delete "${k.name}". Is it awake?` }));
  if (!all.length) {
    box.append(el('p', { class: 'fine', text: 'No kit yet. Draw pixel\'s kit as it is now, or write in the chat what you want to change: each answer adds a kit here.' }));
    return box;
  }
  const ul = el('ul');
  for (const k of all) ul.append(kitRow(k, data));
  box.append(ul);
  return box;
}

/** Deleted kits whose note the Mac has not read for a while: it sleeps or is offline. */
function kitsLate(data) {
  return data.kits.filter((k) => {
    const n = kitNote(data, k.id);
    return n && n.fields.what === 'delete' && Date.now() - n.created > KIT_LATE;
  });
}

function kitRow(k, data) {
  const li = el('li', { class: `kit-row${k.id === Studio.kit ? ' on' : ''}` });
  const waits = kitChangeOf(data, k.id);
  const st = KIT_STATES[k.state];
  // The small picture shows the part with everything together (the last one), always in the look it is shown in.
  const pics = k.pictures.filter((p) => p.look === Studio.look);
  const open = el('button', { type: 'button', class: 'kit-open', 'aria-pressed': String(k.id === Studio.kit) },
    pics.length ? kitPicture(pics[pics.length - 1], '', 'thumb') : el('span', { class: 'kit-pic' }),
    el('span', { class: 'kit-words' }, el('strong', { text: k.name }),
      el('span', { class: 'when', text: `${berlinDay(kitDate(k))} ${clock(kitDate(k))}` }),
      st ? el('span', { class: `badge ${st.cls}`, text: `${st.icon} ${st.word}` }) : null));
  open.addEventListener('click', () => {
    Studio.kit = k.id;
    if (Studio.against === k.id) Studio.against = '';
    Studio.tab = 'kit';
    drawStudio(true);
  });
  li.append(open);
  if (waits) {
    li.append(el('p', { class: 'fine kit-waits', text: '⏳ The Mac saves the new name…' }));
    return li;
  }
  if (!data.connected) return li;
  const acts = el('div', { class: 'kit-acts' });
  for (const [what, text] of [['rename', 'Rename'], ['delete', 'Delete']]) {
    const key = `${what}:${k.id}`;
    const b = el('button', { type: 'button', class: 'small quiet-btn', text, 'aria-expanded': String(Studio.form === key), 'aria-label': `${text} ${k.name}` });
    b.addEventListener('click', () => { Studio.form = Studio.form === key ? '' : key; drawStudio(true); });
    acts.append(b);
  }
  li.append(acts);
  if (Studio.form === `rename:${k.id}`) li.append(renameForm(k));
  if (Studio.form === `delete:${k.id}`) li.append(deleteForm(k));
  return li;
}

/** Shows the change at once, and takes it back if the note could not be sent. */
function kitAtOnce(k, what, name = () => '') {
  return {
    start() { Studio.said = ''; Studio.form = ''; KitChanges.set(k.id, { what, name: name(), number: 0 }); drawStudio(true); },
    sent(r) { const c = KitChanges.get(k.id); if (c) c.number = r.number || 0; },
    failed(err) { KitChanges.delete(k.id); Studio.said = `"${k.name}" was not ${what}d. ${err.message}`; drawStudio(true); },
  };
}

/** A note for the Mac runner about one kit. */
function kitChange(k, what, name = '') {
  return { title: noteTitle({}, `${what} the UI kit "${k.name}"`), fields: { kind: 'kit', agent: KIT_AGENT, kit: k.id, what, name, text: '' } };
}

function renameForm(k) {
  const name = el('input', { type: 'text', maxlength: '60', value: k.name, 'aria-label': 'New name' });
  const words = () => name.value.replace(/\s+/g, ' ').trim();
  const form = el('div', { class: 'kit-form' }, name, sendButton('Rename', () => {
    const to = words();
    if (!to) throw new Error('Write the new name first.');
    if (to === k.name) throw new Error('That is already its name.');
    return kitChange(k, 'rename', to);
  }, kitAtOnce(k, 'rename', words)));
  name.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') { ev.preventDefault(); form.querySelector('button.send').click(); }
    if (ev.key === 'Escape') { ev.stopPropagation(); Studio.form = ''; drawStudio(true); }
  });
  requestAnimationFrame(() => { if (document.contains(name)) { name.focus(); name.select(); } });
  return form;
}

function deleteForm(k) {
  return el('div', { class: 'kit-form' },
    el('p', { class: 'fine', text: `"${k.name}" leaves this list. pixel itself does not change. Its pictures stay in the repo's history.` }),
    sendButton('Delete this kit', () => kitChange(k, 'delete'), kitAtOnce(k, 'delete')));
}

// ------------------------------------------------------------------ middle: the chosen kit

function kitView(data) {
  const box = el('section', { class: 'kit-view', 'aria-label': 'The chosen kit', 'data-kit': Studio.kit });
  const k = kitById(data, Studio.kit);
  if (!k) {
    box.append(el('p', { class: 'kit-empty', text: kitsOf(data).length ? 'Pick a kit in the list.' : 'The first kit shows here once it is drawn.' }));
    return box;
  }
  const other = kitById(data, Studio.against);
  const st = KIT_STATES[k.state];

  const looks = el('div', { class: 'kit-looks', role: 'group', 'aria-label': 'Look' });
  for (const [look, word] of [['dark', 'Dark'], ['light', 'Light']]) {
    const b = el('button', { type: 'button', class: 'small', 'aria-pressed': String(Studio.look === look), text: word });
    b.addEventListener('click', () => { Studio.look = look; drawStudio(true); });
    looks.append(b);
  }
  const against = el('select', { 'aria-label': 'Compare with' }, el('option', { value: '', text: 'Compare with…' }));
  for (const x of kitsOf(data)) {
    if (x.id === k.id) continue;
    const o = el('option', { value: x.id, text: `${x.name}${x.id === k.base ? ' (it started from this)' : ''}` });
    if (x.id === Studio.against) o.selected = true;
    against.append(o);
  }
  against.addEventListener('change', () => { Studio.against = against.value; drawStudio(true); });

  box.append(el('header', { class: 'kit-head' },
    el('h3', {}, k.name, st ? el('span', { class: `badge ${st.cls}`, text: `${st.icon} ${st.word}` }) : null),
    el('div', { class: 'kit-tools' }, looks, against)));

  // Folded until you open it (the owner, 2026-12-22): on a phone the text filled the screen above the pictures.
  const n = k.changes.length;
  const about = el('details', { class: 'kit-about' },
    el('summary', { text: `About this kit${n ? ` · ${n} change${n > 1 ? 's' : ''}` : ''}${k.note ? ' · ⚠ note' : ''}` }));
  about.open = Studio.about === k.id;
  about.addEventListener('toggle', () => { if (about.open) Studio.about = k.id; else if (Studio.about === k.id) Studio.about = ''; });
  if (k.asked) about.append(el('p', {}, el('span', { class: 'fine', text: 'You asked: ' }), k.asked));
  if (k.changes.length) about.append(el('ul', { class: 'kit-changes' }, ...k.changes.map((c) => el('li', { text: c }))));
  if (k.note) about.append(el('p', { class: 'kit-warn', text: `⚠ ${k.note}` }));
  about.append(el('p', { class: 'fine', text: `Drawn ${ago(kitDate(k))}${k.code ? ` from pixel ${k.code.slice(0, 8)}` : ''}${k.branch ? `, branch ${k.branch}` : ''}. Tap a picture to see it in full size.` }));
  box.append(about);
  if (data.connected && k.state === 'draft' && k.changes.length) {
    box.append(sendButton('Use this kit in pixel', () => ({
      title: noteTitle({}, `message: use the UI kit "${k.name}"`),
      fields: { kind: 'message', agent: KIT_AGENT, kit: k.id, text: `I choose the kit "${k.name}": bring it into pixel and open its pull request.` },
    })));
  }

  const mine = k.pictures.filter((p) => p.look === Studio.look);
  if (!mine.length) box.append(el('p', { class: 'kit-empty', text: `This kit has no ${Studio.look} pictures.` }));
  for (const p of mine) {
    const twin = other && other.pictures.find((x) => x.look === p.look && x.part === p.part);
    const row = el('div', { class: `kit-part${other ? ' two' : ''}` });
    if (p.part === 'icons' && k.icons) {
      const theirs = other && (other.icons ? iconPanel(other, data, k) : kitFigure(twin, p.part, other.name));
      row.append(...(theirs ? [theirs] : []), iconPanel(k, data, other, true));
    } else if (other) row.append(kitFigure(twin, p.part, other.name), kitFigure(p, p.part, k.name, twin && twin.sha === p.sha));
    else row.append(kitFigure(p, p.part));
    box.append(el('h4', { text: partName(p.part) }), row);
    if (p.part === 'icons' && !k.icons) box.append(el('p', { class: 'fine', text: 'In this older kit the icons are only a picture. In newer ones you can click each icon and have it redrawn.' }));
  }
  return box;
}

function kitFigure(pic, part, whose = '', same = false) {
  const fig = el('figure', {});
  if (whose) fig.append(el('figcaption', { text: `${whose}${same ? ' · no difference' : ''}` }));
  if (!pic) { fig.append(el('p', { class: 'fine', text: 'This kit does not have this part.' })); return fig; }
  const zoom = el('button', { type: 'button', class: 'kit-zoom', 'aria-pressed': 'false', 'aria-label': `${partName(part)}${whose ? `, ${whose}` : ''}: full size` },
    kitPicture(pic, `${partName(part)}, ${pic.look} look`));
  zoom.addEventListener('click', () => {
    const on = fig.classList.toggle('full');
    zoom.setAttribute('aria-pressed', String(on));
  });
  fig.append(zoom);
  return fig;
}

// ------------------------------------------------------------------ the icons, each one to click (D122)

const iconWord = (name) => name.replace(/_/g, ' ');
const sameDrawing = (a, b) => Boolean(a && b) && JSON.stringify([a.lines, a.circles]) === JSON.stringify([b.lines, b.circles]);

/** An icon as pixel draws it: strokes 1.5 points thick at every size, with round ends; a ring's 1.4 points lie inside its
 *  radius (Painter::icon in pixel). `as`: the size in points whose thickness it has, for a large view of a small icon. */
function iconDrawing(icon, size, as = size) {
  const svg = (tag, attrs) => {
    const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
    return n;
  };
  const point = 16 / as;
  const out = svg('svg', { viewBox: '0 0 16 16', width: size, height: size, 'aria-hidden': 'true', class: 'icon-svg' });
  for (const [x1, y1, x2, y2] of icon.lines) {
    out.append(svg('line', { x1, y1, x2, y2, stroke: 'currentColor', 'stroke-width': 1.5 * point, 'stroke-linecap': 'round' }));
  }
  for (const [cx, cy, r, filled] of icon.circles) {
    out.append(svg('circle', filled ? { cx, cy, r, fill: 'currentColor' }
      : { cx, cy, r: Math.max(0.1, r - 0.7 * point), fill: 'none', stroke: 'currentColor', 'stroke-width': 1.4 * point }));
  }
  return out;
}

/** The open note that asks for this icon, while Veiled lady has not answered it. */
function iconNote(data, kit, name) {
  return (data.notes || []).find((n) => n.state === 'open' && n.fields.kit === kit && n.fields.icon === name) || null;
}

/** All icons of a kit in its own colours. `mine`: the kit you look at, whose icons open; the other one is to compare. */
function iconPanel(k, data, other, mine = false) {
  const c = k.icons.looks[Studio.look] || Object.values(k.icons.looks)[0];
  const theirs = new Map(((other && other.icons && other.icons.icons) || []).map((i) => [i.name, i]));
  const differs = (i) => Boolean(other && other.icons) && !sameDrawing(i, theirs.get(i.name));
  const fig = el('figure', mine ? { class: 'icons-mine' } : {});
  const n = k.icons.icons.filter(differs).length;
  if (other) fig.append(el('figcaption', { text: `${k.name}${!other.icons ? '' : n ? ` · ${n} different` : ' · no difference'}` }));
  const grid = el('div', { class: 'icons', role: 'group', 'aria-label': `Icons of ${k.name}` });
  for (const [name, v] of Object.entries({ '--i-ground': c.background, '--i-panel': c.panel, '--i-ink': c.ink, '--i-muted': c.muted })) grid.style.setProperty(name, v);
  for (const i of k.icons.icons) {
    const waits = mine && iconNote(data, k.id, i.name);
    const on = mine && Studio.icon === i.name;
    const cls = `icon-tile${on ? ' on' : ''}${differs(i) ? ' differs' : ''}`;
    const inside = [el('span', { class: 'icon-pics' }, iconDrawing(i, 32), iconDrawing(i, 14)),
      el('span', { class: 'icon-name', text: `${waits ? '⏳ ' : ''}${iconWord(i.name)}` })];
    if (!mine) { grid.append(el('div', { class: cls }, ...inside)); continue; }
    const b = el('button', { type: 'button', class: cls, 'data-icon': i.name, 'aria-expanded': String(on),
      'aria-label': `${iconWord(i.name)}${waits ? ', being redrawn' : ''}` }, ...inside);
    b.addEventListener('click', () => {
      Studio.icon = on ? '' : i.name;
      openIcon(i.name);
    });
    grid.append(b);
    if (on) grid.append(iconOpen(k, i, data, waits)); // fills the row below; the tiles after it close the gap (style.css)
  }
  fig.append(grid);
  if (mine) fig.append(el('p', { class: 'fine', text: 'Click an icon to have it redrawn. Shown large, and at the 14 points a button draws it.' }));
  return fig;
}

/** Draws only your icons again after a click. The clicked one stays where it is on the screen; when what opened under it
 *  would be below the edge, the view moves up just enough, never so far that the clicked icon leaves it. */
function openIcon(name) {
  const view = document.querySelector('.kit-view');
  const was = view.querySelector('.icons-mine');
  const tile = () => view.querySelector(`.icons-mine [data-icon="${name}"]`);
  const before = tile().getBoundingClientRect().top;
  was.replaceWith(iconPanel(kitById(World.data, Studio.kit), World.data, kitById(World.data, Studio.against), true));
  view.scrollTop += tile().getBoundingClientRect().top - before;
  tile().focus({ preventScroll: true });
  const open = view.querySelector('.icon-open');
  if (!open) return;
  const below = open.getBoundingClientRect().bottom + 8 - view.getBoundingClientRect().bottom;
  const room = tile().getBoundingClientRect().top - view.querySelector('.kit-head').getBoundingClientRect().bottom - 8;
  if (below > 0 && room > 0) view.scrollTop += Math.min(below, room);
  const words = open.querySelector('textarea');
  if (words && window.matchMedia('(hover: hover)').matches) words.focus({ preventScroll: true });
}

/** The clicked icon: large, in the sizes the app uses, your words for a new drawing, and the drawings before. */
function iconOpen(k, i, data, waits) {
  const word = iconWord(i.name);
  const box = el('div', { class: 'icon-open', role: 'group', 'aria-label': `The icon ${word}` });
  const sizes = el('div', { class: 'icon-sizes' }, el('span', { class: 'icon-big' }, iconDrawing(i, 128, 14)),
    ...[14, 20, 32].map((s) => el('span', { class: 'icon-size' }, iconDrawing(i, s), el('span', { text: String(s) }))));
  const side = el('div', { class: 'icon-side' }, el('strong', { text: word }));
  if (i.asked) side.append(el('p', { class: 'fine', text: `Redrawn ${ago(kitDate(i))}. You asked: ${i.asked}` }));
  const ask = (text) => ({ title: noteTitle({}, `message: redraw the icon ${word}`),
    fields: { kind: 'message', agent: KIT_AGENT, kit: k.id, icon: i.name, text } });
  if (waits) {
    side.append(el('p', { class: 'kit-warn', text: `⏳ Veiled lady is redrawing this icon (note #${waits.number}). It changes here by itself.` }));
  } else if (data.connected) {
    const key = `${k.id} ${i.name}`;
    const words = el('textarea', { rows: '3', 'aria-label': `What to change about the icon ${word}`, placeholder: 'What should it look like? For example: rounder, and with a visible tip' });
    words.value = Studio.words.get(key) || '';
    words.addEventListener('input', () => Studio.words.set(key, words.value));
    side.append(words, sendButton('Redraw this icon', () => {
      const text = words.value.trim();
      if (!text) throw new Error('Write what it should look like first.');
      return ask(`Redraw the icon "${i.name}" of the kit "${k.name}": ${text}`);
    }, { sent() { Studio.words.delete(key); } }),
    el('p', { class: 'fine', text: 'Only this icon changes, in this kit. The pictures of whole screens show it once the kit is drawn again.' }));
  }
  box.append(sizes, side);
  if (i.was && i.was.length) {
    const row = el('div', { class: 'icon-was' }, el('span', { class: 'fine', text: 'Before:' }));
    for (const w of i.was) {
      const when = w.made ? `${berlinDay(kitDate(w))} ${clock(kitDate(w))}` : 'as first drawn';
      const one = el('div', { class: 'icon-old', title: w.asked || '' }, iconDrawing(w, 32), el('span', { text: when }));
      if (data.connected && !waits) {
        one.append(sendButton('Put it back', () => ask(`Put the icon "${i.name}" of the kit "${k.name}" back to its drawing ${w.made ? `made ${w.made}` : 'as first drawn'}.`)));
      }
      row.append(one);
    }
    box.append(row);
  }
  return box;
}

// ------------------------------------------------------------------ the window

/** The chosen kit is still there, else the newest one. */
function studioSettle(data) {
  const all = kitsOf(data);
  if (!kitById(data, Studio.kit)) Studio.kit = all.length ? all[0].id : '';
  if (!kitById(data, Studio.against) || Studio.against === Studio.kit) Studio.against = '';
}

/** What the list and the pictures are drawn from: while this stays the same, news leaves them alone. */
function studioKey(data) {
  return JSON.stringify([Studio.kit, Studio.look, Studio.against, data.connected, kitsOf(data).map((k) => [k.id, k.name, k.state, k.pictures.map((p) => p.sha).join(), !!kitChangeOf(data, k.id), k.icons ? k.icons.icons.map((i) => i.made || '').join() : null]),
    (data.notes || []).filter((n) => n.state === 'open' && n.fields.icon).map((n) => n.number), Studio.said, kitsLate(data).map((k) => k.id)]);
}

function studioPanel(id, data) {
  studioSettle(data);
  const tabs = el('div', { class: 'tabs studio-tabs', role: 'group', 'aria-label': 'Parts of this window' });
  for (const [tab, text] of [['list', `Kits · ${kitsOf(data).length}`], ['kit', 'The kit'], ['chat', 'Chat']]) {
    const b = el('button', { type: 'button', 'aria-pressed': String(Studio.tab === tab), 'data-tab': tab, text });
    b.addEventListener('click', () => studioTab(tab));
    tabs.append(b);
  }
  return el('div', { class: 'studio', 'data-tab': Studio.tab, 'data-key': studioKey(data) }, tabs, kitList(data), kitView(data),
    el('section', { class: 'studio-side', 'aria-label': 'Veiled lady' }, agentPanel(id, data)));
}

function studioTab(tab) {
  Studio.tab = tab;
  const box = document.querySelector(KIT_WINDOW);
  box.dataset.tab = tab;
  for (const b of box.querySelectorAll('.studio-tabs button')) b.setAttribute('aria-pressed', String(b.dataset.tab === tab));
  // A chat drawn while hidden could not scroll to its newest line.
  const log = tab === 'chat' && box.querySelector('.chat-log');
  if (log) log.scrollTop = log.scrollHeight;
}

/** Draws the list and the pictures again; the chat side stays. `mine`: you changed something here; otherwise it is
 *  news, which waits while you write a name and leaves everything that did not change. */
function drawStudio(mine) {
  const box = document.querySelector(KIT_WINDOW);
  const data = World.data;
  if (!box || !data) return;
  studioSettle(data);
  if (!mine && (box.dataset.key === studioKey(data) || (Studio.form && box.querySelector('.kit-form button.send:not(:disabled)')))) return;
  const words = box.querySelector('.icon-open textarea');
  if (!mine && words && words.value.trim() && words.dataset.sent !== words.value) return; // you are writing: news waits
  if (!mine) Studio.form = '';
  const was = box.querySelector('.kit-view');
  const place = was.dataset.kit === Studio.kit ? was.scrollTop : 0;
  const listTop = box.querySelector('.kits-list').scrollTop;
  box.querySelector('.kits-list').replaceWith(kitList(data));
  const view = kitView(data);
  was.replaceWith(view);
  view.scrollTop = place;
  box.querySelector('.kits-list').scrollTop = listTop;
  box.dataset.key = studioKey(data);
  box.querySelector('.studio-tabs [data-tab="list"]').textContent = `Kits · ${kitsOf(data).length}`;
  studioTab(Studio.tab);
  studioAbout();
}

/** News for the chat side, by the same rules as every mushroom's window (openAgent, world.js). */
function redrawStudio(id) {
  drawStudio(false);
  const side = document.querySelector(`${KIT_WINDOW} .studio-side`);
  if (!side || side.querySelector('.acts > .form:not([hidden])')) return;
  const qs = side.querySelector('.my-questions[data-touched]');
  if (qs && qs.dataset.qs === questionsKey(id, World.data)) return;
  side.replaceChildren(agentPanel(id, World.data));
}

/** The kit a message in this chat is about, for the note and the line under the box. */
function chatKit(id) {
  return id === KIT_AGENT && document.querySelector(KIT_WINDOW) ? kitById(World.data, Studio.kit) : null;
}

/** The line that says which kit your message starts from follows the one you look at. */
function studioAbout() {
  const line = document.querySelector(`${KIT_WINDOW} .chat-about`);
  const k = chatKit(KIT_AGENT);
  if (line) line.textContent = k ? `Your message is about the kit "${k.name}".` : '';
}

// ------------------------------------------------------------------ the demo's made-up pictures

/** A drawn stand-in, never pixel's real kit: this page is public, pixel is not. */
function demoKitPicture(path) {
  const [, kit, look, order, part] = path.match(/^kits\/([^/]+)\/(dark|light)-(\d+)-([a-z0-9-]+)\.png$/);
  const round = /210000$/.test(kit) ? 22 : 4;
  const dark = look === 'dark';
  const c = el('canvas', { width: '1200', height: String(360 + (Number(order) % 3) * 140) });
  const g = c.getContext('2d');
  g.fillStyle = dark ? '#1d2127' : '#f4f5f7'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = dark ? '#e8eaee' : '#22262c'; g.font = '700 34px system-ui, sans-serif';
  g.fillText(`Sample: ${partName(part)}`, 40, 62);
  const colours = ['#3b82f6', '#16a34a', '#f59e0b', '#dc2626', '#8b5cf6', '#64748b'];
  for (let y = 110, i = 0; y + 70 < c.height; y += 100) {
    for (let x = 40; x + 170 < c.width; x += 190, i++) {
      g.fillStyle = part === 'colours' ? colours[i % 6] : i % 4 === 0 ? colours[0] : dark ? '#30363f' : '#dde1e7';
      g.beginPath(); g.roundRect(x, y, 170, 64, round); g.fill();
      g.fillStyle = part === 'colours' || i % 4 === 0 ? '#ffffff' : dark ? '#c9ced6' : '#3a414b'; g.font = '22px system-ui, sans-serif';
      g.fillText(['Save', 'Cancel', 'Open', 'Hover'][i % 4], x + 22, y + 40);
    }
  }
  return new Promise((done) => { c.toBlob(done, 'image/png'); });
}
