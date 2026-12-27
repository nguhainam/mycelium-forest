// Liberty cap's window (D133): the whole screen, in three parts, as Veiled lady's (kits.js). Left, the game ideas (ideas/ in
// the mycelium repo, written by tools/idea.py), best first, with filters. Middle, the open idea: its game page, its
// blueprint, whether pixel can build it, and what it started from. Right, what every mushroom's window has. On a phone the
// three parts are tabs. A long text pasted into its chat is a transcript: it goes out in parts, before the message.
// The page cannot write files: status, Undo and Delete are notes (`kind: idea`) that the Mac runner carries out.

/* global World, $, el, agentPanel, questionsKey, sendButton, sendNote, noteBody, noteTitle, ago, run, localRun */
'use strict';

const IDEA_AGENT = 'liberty-cap';
const IDEA_VERDICTS = {
  now: { icon: '✓', word: 'Buildable now', cls: 'st-done' },
  changes: { icon: '~', word: 'Buildable with changes', cls: 'st-work' },
  'not-yet': { icon: '✗', word: 'Not yet', cls: 'st-needs' },
};
const IDEA_STATUS = { draft: '◦ Draft', shortlist: '☆ Shortlist', chosen: '★ Chosen', dropped: '✕ Dropped' };
const IDEA_FITS = {
  covered: { icon: '✓', word: 'pixel can do it', cls: 'st-done' },
  try: { icon: '⚗', word: 'Try it first', cls: 'st-work' },
  other: { icon: '~', word: 'Another way', cls: 'st-work' },
  missing: { icon: '✗', word: 'Missing', cls: 'st-needs' },
};
const IDEA_ROWS = { done: 'done', started: 'started, not done', planned: 'planned', off: 'put off' };
const IDEA_TABS = [['page', 'Game page'], ['blueprint', 'Blueprint'], ['pixel', 'Can pixel build this?'], ['from', 'Inspiration']];

const PASTE_LONG = 1500; // characters: a pasted text this long is a transcript, not a message
const PASTE_TYPED = 4000; // a message this long is a transcript, however it got there (tools/idea_notes.py, LONG)
const PASTE_PART = 58000; // characters in one note: GitHub takes 65,536
const PASTE_MAX = 700000;
const ASK_IDEAS = 'Make game ideas from this transcript.';

/** What is chosen in the window; it stays while the page is open. */
const Ideas = { id: '', tab: 'kit', part: 'page', show: 'open', now: false, form: '', said: '', fresh: false,
  paste: '', sent: [] }; // fresh: your message starts something new, not about the open idea; paste: a transcript not sent yet; sent: its parts that are

/** What you changed in this visit and the repo does not show yet: idea -> { what, status, sha, number, closed }. */
const IdeaChanges = new Map();

// ------------------------------------------------------------------ the data

/** The ideas among the repo's files: each card, with where its whole idea is (read when you open it). */
function ideasFrom(tree, content) {
  const files = new Map(tree.map((f) => [f.path, f]));
  const out = [];
  for (const [path, text] of content) {
    const m = path.match(/^ideas\/([^/]+)\/card\.json$/);
    if (!m) continue;
    try {
      const c = JSON.parse(text);
      const file = files.get(`ideas/${m[1]}/idea.json`);
      if (c && c.id === m[1] && typeof c.title === 'string' && file) out.push({ ...c, file, sha: files.get(path).sha });
    } catch { /* tools/check.py reports it */ }
  }
  return out;
}

const ideaScore = (i) => (i.rank ? i.rank.success + i.rank.viral : 999); // one without a rank is new: on top

/** The ideas as they will be once the Mac has done what you asked, best first. */
function ideasOf(data) {
  return ((data && data.ideas) || []).map((i) => {
    const c = IdeaChanges.get(i.id);
    return !c ? i : c.what === 'delete' ? null : c.what === 'status' ? { ...i, status: c.status } : i;
  }).filter(Boolean).sort((a, b) => ideaScore(b) - ideaScore(a) || (a.id < b.id ? 1 : -1));
}
const ideaById = (data, id) => ideasOf(data).find((i) => i.id === id) || null;

function ideasShown(data) {
  return ideasOf(data).filter((i) => (Ideas.show === 'all' || (Ideas.show === 'open' ? i.status !== 'dropped' : i.status === Ideas.show)) &&
    (!Ideas.now || i.verdict === 'now'));
}

/** The whole ideas, each read once by its content's fingerprint. */
const IdeaFiles = {
  source: null,
  got: new Map(), // sha -> the idea
  busy: new Map(), // sha -> why it could not be read, or '' while it loads
  load(file) {
    if (this.got.has(file.sha) || this.busy.get(file.sha) === '') return;
    this.busy.set(file.sha, '');
    this.source.text(file).then((t) => { this.got.set(file.sha, JSON.parse(t)); this.busy.delete(file.sha); },
      (err) => { this.busy.set(file.sha, err.message); }).then(() => drawIdeas(true));
  },
};

/** News: a change is done once the repo shows it. When the Mac could not do it, it is taken back and its words are shown. */
function ideasNews(data) {
  for (const [id, c] of IdeaChanges) {
    const now = data.ideas.find((i) => i.id === id);
    if (!now || now.sha !== c.sha) { IdeaChanges.delete(id); continue; }
    const n = c.number && data.notes.find((x) => x.number === c.number);
    if (!n || n.state === 'open') continue;
    const last = n.replies[n.replies.length - 1];
    if (last && /Nothing changed/.test(last.text)) {
      IdeaChanges.delete(id);
      Ideas.said = last.text.replace(/^The Mac: /, '');
    } else if (!c.closed) { // the files can be a moment older than the note
      c.closed = Date.now();
      setTimeout(() => run(true, true), 15000);
    } else if (Date.now() - c.closed > 60000) IdeaChanges.delete(id);
  }
}

// ------------------------------------------------------------------ changes from the page

const ideaNote = (i, what, words, status = '') => ({ title: noteTitle({}, words), fields: { kind: 'idea', agent: IDEA_AGENT, idea: i.id, what, status, text: '' } });

/** Shows a change at once, and takes it back if the note could not be sent. */
function ideaAtOnce(i, what, status = '') {
  return {
    start() { Ideas.said = ''; Ideas.form = ''; IdeaChanges.set(i.id, { what, status, sha: i.sha, number: 0 }); drawIdeas(true); },
    sent(r) { const c = IdeaChanges.get(i.id); if (c) c.number = r.number || 0; },
    failed(err) { IdeaChanges.delete(i.id); Ideas.said = `"${i.title}" was not changed. ${err.message}`; drawIdeas(true); },
  };
}

/** A status is one tap: it is as easily put back. */
async function ideaStatus(i, status) {
  const on = ideaAtOnce(i, 'status', status);
  const note = ideaNote(i, 'status', `"${i.title}" is now: ${status}`, status);
  on.start();
  try {
    on.sent(await sendNote(note.title, noteBody(note.fields), ['mode']));
    await run(true, true);
  } catch (err) { on.failed(err); }
}

/** An ordinary message to Liberty cap about this idea. */
function ideaAsk(i, label, text) {
  return sendButton(label, () => {
    const fields = { kind: 'message', agent: IDEA_AGENT, idea: i.id, text };
    return { title: noteTitle(fields, `message: ${text.slice(0, 40)}`), fields };
  });
}

// ------------------------------------------------------------------ left: the list

const badge = (b, more = '') => el('span', { class: `badge ${b.cls}`, text: `${b.icon} ${b.word}${more}` });

function ideaList(data) {
  const box = el('section', { class: 'kits-list idea-list', 'aria-label': 'All game ideas' });
  const all = ideasOf(data);
  const shown = ideasShown(data);
  box.append(el('h3', { text: `Game ideas · ${shown.length === all.length ? all.length : `${shown.length} of ${all.length}`}` }));
  const loc = localRun(IDEA_AGENT, data);
  if (loc && loc.state === 'working') {
    box.append(el('p', { class: 'fine idea-works', role: 'status', text: /^Haiku reads/.test(loc.doing || '') ? '👁 Haiku reads the transcript…' : '✦ Liberty cap thinks…' }));
  }
  if (Ideas.said) box.append(el('p', { class: 'kit-warn', role: 'status', text: `⚠ ${Ideas.said}` }));
  if (!all.length) {
    box.append(el('p', { class: 'fine', text: 'No idea yet. Paste the transcript of a video about games into the chat, or write one sentence: "a calm game about bees".' }));
    return box;
  }
  const show = el('select', { 'aria-label': 'Which ideas' });
  for (const [v, text] of [['open', 'All but dropped'], ['shortlist', 'Shortlist'], ['chosen', 'Chosen'], ['draft', 'Drafts'], ['dropped', 'Dropped'], ['all', 'All']]) {
    const o = el('option', { value: v, text });
    o.selected = v === Ideas.show;
    show.append(o);
  }
  show.addEventListener('change', () => { Ideas.show = show.value; show.blur(); drawIdeas(true); });
  const now = el('button', { type: 'button', class: 'small', 'aria-pressed': String(Ideas.now), text: '✓ Buildable now' });
  now.addEventListener('click', () => { Ideas.now = !Ideas.now; drawIdeas(true); });
  box.append(el('div', { class: 'idea-filter' }, show, now));
  if (!shown.length) box.append(el('p', { class: 'fine', text: 'None like that.' }));
  box.append(el('ol', { class: 'idea-rows' }, ...shown.map(ideaRow)));
  return box;
}

function ideaRow(i) {
  const v = IDEA_VERDICTS[i.verdict];
  const open = el('button', { type: 'button', class: 'idea-open', 'aria-pressed': String(i.id === Ideas.id) },
    el('strong', { text: i.title }), el('span', { class: 'idea-hook', text: i.hook }),
    el('span', { class: 'idea-marks' }, v ? badge(v) : el('span', { class: 'badge st-rest', text: '· Not checked yet' }),
      i.status !== 'draft' ? el('span', { class: 'badge st-rest', text: IDEA_STATUS[i.status] }) : null,
      el('span', { class: 'when', text: i.rank ? `${i.dims} · success ${i.rank.success} · viral ${i.rank.viral}` : `${i.dims} · not ranked yet` })));
  open.addEventListener('click', () => { Object.assign(Ideas, { id: i.id, tab: 'kit', form: '', fresh: false }); drawIdeas(true); });
  return el('li', { class: `kit-row${i.id === Ideas.id ? ' on' : ''}` }, open);
}

// ------------------------------------------------------------------ middle: the open idea

const para = (text) => String(text || '').split(/\n+/).filter((x) => x.trim()).map((x) => el('p', { text: x }));
function part(title, ...inside) {
  const got = inside.flat().filter(Boolean);
  return got.length ? el('section', { class: 'idea-part' }, el('h4', { text: title }), ...got) : null;
}
const list = (items, ordered) => (items && items.length ? el(ordered ? 'ol' : 'ul', {}, ...items.map((x) => el('li', { text: x }))) : null);
const facts = (rows) => {
  const got = rows.filter(([, v]) => v);
  return got.length ? el('dl', { class: 'idea-facts' }, ...got.flatMap(([k, v]) => [el('dt', { text: k }), el('dd', { text: v })])) : null;
};

function ideaView(data) {
  const box = el('section', { class: 'kit-view idea-view', 'aria-label': 'The open idea', 'data-idea': `${Ideas.id} ${Ideas.part}` });
  const i = ideaById(data, Ideas.id);
  if (!i) {
    box.append(el('p', { class: 'kit-empty', text: ideasOf(data).length ? 'Pick an idea in the list.' : 'The first game idea shows here.' }));
    return box;
  }
  const v = IDEA_VERDICTS[i.verdict];
  box.append(el('header', { class: 'idea-head' }, el('h3', { text: i.title }), el('p', { class: 'idea-tag', text: i.tagline }),
    el('p', { class: 'idea-marks' }, v ? badge(v) : null, el('span', { class: 'when', text: `${i.genre} · ${i.dims} · version ${i.version}, ${ago(new Date(i.changed.replace(/Z$/, ':00Z')))}` }))));
  if (data.connected) box.append(ideaActions(i));

  const tabs = el('div', { class: 'tabs idea-tabs', role: 'tablist', 'aria-label': 'Parts of the idea' });
  for (const [id, text] of IDEA_TABS) {
    const b = el('button', { type: 'button', role: 'tab', 'aria-selected': String(Ideas.part === id), text });
    b.addEventListener('click', () => { Ideas.part = id; drawIdeas(true); });
    tabs.append(b);
  }
  box.append(tabs);

  const whole = IdeaFiles.got.get(i.file.sha);
  if (!whole) {
    const failed = IdeaFiles.busy.get(i.file.sha);
    if (failed) {
      const again = el('button', { type: 'button', class: 'small', text: 'Try again' });
      again.addEventListener('click', () => { IdeaFiles.load(i.file); drawIdeas(true); });
      box.append(el('p', { class: 'kit-warn' }, `⚠ The idea did not load. ${failed} `, again));
    } else {
      IdeaFiles.load(i.file);
      box.append(el('p', { class: 'fine', text: 'Loading…' }));
    }
    return box;
  }
  const inside = { page: ideaPage, blueprint: ideaBlueprint, pixel: ideaPixel, from: ideaFrom }[Ideas.part](whole, i, data);
  box.append(el('div', { class: 'idea-inside', role: 'tabpanel' }, ...inside.filter(Boolean)));
  return box;
}

function ideaActions(i) {
  const waits = IdeaChanges.get(i.id);
  const box = el('div', { class: 'idea-acts' });
  const status = el('div', { class: 'idea-status', role: 'group', 'aria-label': 'Status' });
  for (const [s, text] of Object.entries(IDEA_STATUS)) {
    const b = el('button', { type: 'button', class: 'small', 'aria-pressed': String(i.status === s), text });
    b.disabled = Boolean(waits);
    b.addEventListener('click', () => { if (i.status !== s) ideaStatus(i, s); });
    status.append(b);
  }
  box.append(status);
  if (waits) {
    box.append(el('p', { class: 'fine', role: 'status', text: waits.what === 'undo' ? '⏳ The Mac brings the version before back…' : '⏳ The Mac saves it…' }));
    return box;
  }
  const more = el('div', { class: 'row' });
  for (const [what, text, can] of [['undo', '↶ Undo', i.versions > 0], ['delete', 'Delete', true]]) {
    if (!can) continue;
    const b = el('button', { type: 'button', class: 'small quiet-btn', text, 'aria-expanded': String(Ideas.form === what) });
    b.addEventListener('click', () => { Ideas.form = Ideas.form === what ? '' : what; drawIdeas(true); });
    more.append(b);
  }
  box.append(more);
  if (Ideas.form === 'undo') {
    box.append(el('div', { class: 'kit-form' }, el('p', { class: 'fine', text: `The idea goes back to how it was before its last change. You can do that ${i.versions} time${i.versions > 1 ? 's' : ''}.` }),
      sendButton('Undo the last change', () => ideaNote(i, 'undo', `undo the last change of "${i.title}"`), ideaAtOnce(i, 'undo'))));
  }
  if (Ideas.form === 'delete') {
    box.append(el('div', { class: 'kit-form' }, el('p', { class: 'fine', text: 'It leaves this list for good. To only put it aside, choose Dropped.' }),
      sendButton('Delete this idea', () => ideaNote(i, 'delete', `delete the idea "${i.title}"`), ideaAtOnce(i, 'delete'))));
  }
  return box;
}

function ideaPage(d, i) {
  const p = d.page;
  const a = p.art;
  const r = i.rank;
  const meter = (word, n) => {
    const fill = el('span');
    fill.style.width = `${n}%`; // the page allows no style attributes (its Content-Security-Policy)
    return el('div', { class: 'idea-meter' }, el('span', { text: word }), el('span', { class: 'idea-bar' }, fill), el('strong', { text: String(n) }));
  };
  return [
    d.warnings.length ? el('div', { class: 'kit-warn' }, el('strong', { text: '⚠ Looks copied from the transcript' }), list(d.warnings)) : null,
    el('p', { class: 'idea-lead', text: p.hook }),
    r ? el('div', { class: 'idea-rank' }, meter('Success', r.success), meter('Viral', r.viral),
      el('p', {}, el('strong', { text: 'Why: ' }), r.reason), el('p', {}, el('strong', { text: 'Biggest risk: ' }), r.risk),
      el('p', { class: 'fine', text: `Liberty cap's own estimates, from 0 to 100, compared with your other ideas.${r.version !== i.version ? ' Given before the last change.' : ''}` })) : null,
    part('The game', para(p.pitch), para(p.description)),
    part('How it plays', para(p.core_loop), list(p.mechanics)),
    part('Features', list(p.features)),
    part('Story and place', para(p.setting), para(p.story)),
    part('Playing', facts([['Controls', p.controls.join(' · ')], ['Progress', p.progression], ['Winning and losing', p.win_lose], ['Difficulty', p.difficulty],
      ['One sitting', p.session], ['For', p.audience]])),
    part('Look and sound', facts([['Style', a.style], ['Resolution', a.resolution], ['Sizes', a.sizes], ['Colours', a.palette], ['Movement', a.animation], ['Sound', p.sound]])),
    p.tags.length ? el('p', { class: 'fine', text: p.tags.map((t) => `#${t.replace(/^#/, '')}`).join('  ') }) : null,
  ];
}

function ideaTable(head, rows) {
  if (!rows.length) return null;
  return el('div', { class: 'idea-scroll' }, el('table', {}, el('thead', {}, el('tr', {}, ...head.map((h) => el('th', { scope: 'col', text: h })))),
    el('tbody', {}, ...rows.map((r) => el('tr', {}, ...r.map((c) => el('td', { text: c })))))));
}

function ideaBlueprint(d) {
  const b = d.blueprint;
  return [
    part('What to build', para(b.goal)),
    part('Worlds', ideaTable(['World', 'What for', 'Size'], b.worlds.map((w) => [w.name, w.purpose, w.size]))),
    part('Objects', ideaTable(['Object', 'Role', 'What it does'], b.objects.map((o) => [o.name, o.role, o.behaviour]))),
    part('Rules', list(b.rules)),
    part('Assets', ideaTable(['Asset', 'Kind', 'Size', 'Notes'], b.assets.map((x) => [x.name, x.kind, x.size, x.notes]))),
    part('Steps', list(b.steps, true)),
    part('Still to decide', list(b.questions)),
  ];
}

/** pixel's list as the page knows it is another one than the check used. */
function ideaCheckOld(check, data) {
  const f = data.milestones && data.milestones.features;
  return Boolean(check && f && f.print && f.print !== check.print);
}

function ideaPixel(d, i, data) {
  const c = d.check;
  const ask = (label, text) => (data.connected ? ideaAsk(i, label, text) : null);
  const again = ask('Check again', 'Check again whether pixel can build this.');
  if (!c) return [el('p', { text: 'Not checked against pixel yet.' }), again, needRows('What the game needs', d.needs)];
  const v = IDEA_VERDICTS[c.verdict];
  const say = { now: 'Everything the game cannot do without is in pixel today.', changes: 'Nothing it cannot do without is missing, but some of it has to be made in another way.',
    'not-yet': 'Something the game cannot do without is missing in pixel.' }[c.verdict];
  const missing = d.needs.filter((n) => n.fit === 'missing');
  const rest = d.needs.filter((n) => n.fit !== 'missing');
  return [
    el('div', { class: 'idea-verdict' }, badge(v), el('p', { text: say }),
      d.needs.some((n) => n.fit === 'try') ? el('p', { class: 'fine', text: 'Try the things marked ⚗ before you build the rest: pixel can do them, but this game asks a lot of them.' }) : null),
    ideaCheckOld(c, data) ? el('p', { class: 'kit-warn', text: '⚠ pixel\'s feature list has changed since this check. Check again to be sure.' }) : null,
    el('div', { class: 'idea-ask' }, again, c.verdict !== 'now' ? ask('Make it buildable now', 'Make it buildable now: replace what pixel lacks, and keep the twist.') : null),
    needRows(`Missing · ${missing.length}`, missing),
    needRows(`What pixel has · ${rest.length}`, rest),
    el('p', { class: 'fine', text: `Checked ${ago(new Date(c.at.replace(/Z$/, ':00Z')))} against pixel ${c.pixel.slice(0, 8)}, its docs/FEATURES.md. The features are looked up in the list; whether they are enough for this game is Liberty cap's judgement. Nothing goes on pixel's plan by itself.` }),
  ];
}

function needRows(title, needs) {
  if (!needs.length) return null;
  return part(title, el('ul', { class: 'idea-needs' }, ...needs.map((n) => {
    const fit = IDEA_FITS[n.fit];
    return el('li', {}, el('p', { class: 'idea-need' }, el('strong', { text: n.need }), ' ', el('span', { class: 'when', text: n.core ? 'needed' : 'nice to have' })),
      fit ? el('p', {}, badge(fit), n.how ? ` ${n.how}` : '') : null,
      n.rows.length ? el('ul', { class: 'idea-features' }, ...n.rows.map((r) => el('li', {}, el('code', { text: r.id }),
        ` ${r.name}: ${IDEA_ROWS[r.state] || r.state}${r.why ? ` (${r.why})` : ''}`))) : null);
  })));
}

function ideaFrom(d) {
  const s = d.inspiration;
  return [
    el('p', { class: 'fine', text: d.source === 'transcript' ? 'What Haiku found in the transcript, in general words. The transcript itself is not kept here.' : 'From your own words.' }),
    part('Genre', para(s.genre)), part('What makes it good', para(s.concept)), part('What you do in it', list(s.mechanics)),
    part('Not to be reused', s.avoid.length ? [el('p', { class: 'fine', text: 'Names, characters, places and stories of the known game. Every change to this idea keeps clear of them.' }), list(s.avoid)] : null),
  ];
}

// ------------------------------------------------------------------ the window

function ideasSettle(data) {
  if (ideaById(data, Ideas.id)) return;
  const first = ideasShown(data)[0] || ideasOf(data)[0];
  Ideas.id = first ? first.id : '';
}

/** What the list and the idea are drawn from: while this stays the same, news leaves them alone. */
function ideasKey(data) {
  const loc = localRun(IDEA_AGENT, data);
  return JSON.stringify([Ideas.id, data.connected, (data.ideas || []).map((i) => i.sha), [...IdeaChanges].map(([k, c]) => [k, c.what, c.status]), Ideas.said,
    loc ? `${loc.state} ${loc.doing}` : '', (data.milestones && data.milestones.features) || null]);
}

function ideasPanel(data) {
  ideasSettle(data);
  const tabs = el('div', { class: 'tabs studio-tabs', role: 'group', 'aria-label': 'Parts of this window' });
  for (const [tab, text] of [['list', `Ideas · ${ideasOf(data).length}`], ['kit', 'The idea'], ['chat', 'Chat']]) {
    const b = el('button', { type: 'button', 'aria-pressed': String(Ideas.tab === tab), 'data-tab': tab, text });
    b.addEventListener('click', () => ideasTab(tab));
    tabs.append(b);
  }
  return el('div', { class: 'studio ideas', 'data-tab': Ideas.tab, 'data-key': ideasKey(data) }, tabs, ideaList(data), ideaView(data),
    el('section', { class: 'studio-side', 'aria-label': 'Liberty cap' }, agentPanel(IDEA_AGENT, data)));
}

function ideasTab(tab) {
  Ideas.tab = tab;
  const box = document.querySelector('.studio.ideas');
  box.dataset.tab = tab;
  for (const b of box.querySelectorAll('.studio-tabs button')) b.setAttribute('aria-pressed', String(b.dataset.tab === tab));
  const log = tab === 'chat' && box.querySelector('.chat-log'); // a chat drawn while hidden could not scroll to its newest line
  if (log) log.scrollTop = log.scrollHeight;
}

/** Draws the list and the idea again; the chat side stays. `mine`: you changed something here; otherwise it is news. */
function drawIdeas(mine) {
  const box = document.querySelector('.studio.ideas');
  const data = World.data;
  if (!box || !data) return;
  ideasSettle(data);
  if (!mine && (box.dataset.key === ideasKey(data) || box.querySelector('.idea-view button.armed'))) return;
  const was = box.querySelector('.idea-view');
  const top = box.querySelector('.idea-list').scrollTop;
  const view = ideaView(data);
  const place = was.dataset.idea === view.dataset.idea ? was.scrollTop : 0;
  box.querySelector('.idea-list').replaceWith(ideaList(data));
  was.replaceWith(view);
  view.scrollTop = place;
  box.querySelector('.idea-list').scrollTop = top;
  box.dataset.key = ideasKey(data);
  box.querySelector('.studio-tabs [data-tab="list"]').textContent = `Ideas · ${ideasOf(data).length}`;
  ideasTab(Ideas.tab);
  ideasAbout();
}

/** News for the chat side, by the same rules as every mushroom's window (openAgent, world.js). */
function redrawIdeas() {
  drawIdeas(false);
  const side = document.querySelector('.studio.ideas .studio-side');
  if (!side || Ideas.paste || side.querySelector('.acts > .form:not([hidden])')) return;
  const qs = side.querySelector('.my-questions[data-touched]');
  if (qs && qs.dataset.qs === questionsKey(IDEA_AGENT, World.data)) return;
  side.replaceChildren(agentPanel(IDEA_AGENT, World.data));
  ideasAbout();
}

// ------------------------------------------------------------------ its chat: which idea, and the transcript

/** The idea a message in this chat is about; none when it brings a transcript or you said it is something new. */
function chatIdea(id) {
  return id === IDEA_AGENT && !Ideas.fresh && !Ideas.paste && document.querySelector('.studio.ideas') ? ideaById(World.data, Ideas.id) : null;
}

/** The line under the box: which idea your message is about, with a way out. */
function ideasAbout() {
  const line = document.querySelector('.studio.ideas .chat-about');
  if (!line) return;
  const open = ideaById(World.data, Ideas.id);
  const about = chatIdea(IDEA_AGENT);
  line.replaceChildren();
  if (Ideas.paste || !open) return;
  const b = el('button', { type: 'button', class: 'small quiet-btn', text: about ? 'Ask for a new idea instead' : `Write about "${open.title}" instead` });
  b.addEventListener('click', () => { Ideas.fresh = !Ideas.fresh; ideasAbout(); });
  line.append(about ? `Your message is about "${open.title}". ` : 'Your message is about something new. ', b);
}

const wordCount = (text) => { const n = (text.match(/\S+/g) || []).length; return `${n.toLocaleString('en-US')} word${n === 1 ? '' : 's'}`; };

/** Cut at a line's end, else at a space, so no word is torn. The Mac joins the parts again (tools/idea_notes.py). */
function pasteParts(text) {
  const out = [];
  let rest = text.trim();
  while (rest.length > PASTE_PART) {
    const line = rest.lastIndexOf('\n', PASTE_PART);
    const space = rest.lastIndexOf(' ', PASTE_PART);
    const at = line > PASTE_PART / 2 ? line : space > PASTE_PART / 2 ? space : PASTE_PART;
    out.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  return rest ? [...out, rest] : out;
}

/** The chip that stands for a pasted transcript, above the box. */
function pasteChip() {
  const box = el('div', { class: 'paste', role: 'status' });
  box.hidden = !Ideas.paste;
  if (!Ideas.paste) return box;
  const off = el('button', { type: 'button', class: 'paste-x', 'aria-label': 'Remove the transcript', text: '✕' });
  off.addEventListener('click', () => { pasteSet('', off); });
  box.append(el('span', { text: `📄 Transcript, ${wordCount(Ideas.paste)}` }), off);
  return box;
}

function pasteSet(text, inside) {
  Ideas.paste = text;
  Ideas.sent = [];
  inside.closest('.chat-send').querySelector('.paste').replaceWith(pasteChip());
  ideasAbout();
}

/** A long paste becomes the chip; another one is added to it (subtitles copied in pieces). Some browsers and keyboards say
 *  nothing of a paste (2026-12-27, note #468: LibreWolf can hide it from pages), so a long piece that is suddenly in the box counts too. */
function pasteWatch(words) {
  const add = (text) => pasteSet(Ideas.paste ? `${Ideas.paste}\n${text.trim()}` : text.trim(), words);
  words.placeholder = 'Paste a transcript, or write to Liberty cap…';
  words.addEventListener('paste', (ev) => {
    const text = ev.clipboardData ? ev.clipboardData.getData('text/plain') : '';
    if (text.length < PASTE_LONG) return;
    ev.preventDefault();
    add(text);
  });
  let was = words.value;
  words.addEventListener('input', () => {
    const now = words.value;
    if (now.length - was.length >= PASTE_LONG) {
      let a = 0; // what is the same before and after the new piece stays in the box
      while (a < was.length && was[a] === now[a]) a++;
      let z = 0;
      while (z < was.length - a && was[was.length - 1 - z] === now[now.length - 1 - z]) z++;
      words.value = now.slice(0, a) + now.slice(now.length - z);
      add(now.slice(a, now.length - z));
    }
    was = words.value;
  });
}

/** Sends the transcript's parts, before the message that names them: the numbers for its `parts:`. Those already sent are
 *  not sent twice when one failed and you press Send again. */
async function pasteSend(say) {
  if (Ideas.paste.length > PASTE_MAX) throw new Error(`That transcript is too long (${wordCount(Ideas.paste)}). Send it in two halves.`);
  const parts = pasteParts(Ideas.paste);
  for (let n = Ideas.sent.length; n < parts.length; n++) {
    say(parts.length > 1 ? `Sending part ${n + 1} of ${parts.length}…` : 'Sending the transcript…');
    const fields = { kind: 'transcript', agent: IDEA_AGENT, part: `${n + 1}/${parts.length}`, text: parts[n] };
    const r = await sendNote(noteTitle(fields, `transcript, part ${n + 1} of ${parts.length}`), noteBody(fields), ['mode']);
    if (!r.demo && !(r.labels || []).includes('mode')) throw new Error(`GitHub did not label note #${r.number}, so the Mac would not find it. Try again in a minute.`);
    Ideas.sent.push(r.number);
  }
  return Ideas.sent.join(' ');
}

const partNumbers = (note) => String(note.fields.parts || '').split(/\s+/).filter(Boolean).map(Number);

/** The transcript a message brought, folded; its text only once you open it. */
function pasteFold(note) {
  const by = (n) => (World.data.transcripts || new Map()).get(n) || (World.data.notes || []).find((x) => x.number === n && isTranscript(x));
  const parts = (isTranscript(note) ? [note.number] : partNumbers(note)).map(by).filter(Boolean);
  if (!parts.length) return el('p', { class: 'fine', text: '📄 With a transcript' });
  const text = parts.map((p) => p.fields.text || '').join('\n');
  const fold = el('details', { class: 'paste-fold' }, el('summary', { text: `📄 Transcript, ${wordCount(text)}` }));
  fold.addEventListener('toggle', () => { if (fold.open && fold.children.length === 1) fold.append(el('p', { class: 'pre', text })); });
  return fold;
}

/** A message so long that it can only be a transcript (one the page did not notice when it was pasted). */
const isTranscript = (note) => note.fields.agent === IDEA_AGENT && !note.fields.parts && (note.fields.text || '').length >= PASTE_TYPED;

/** "Try again" under the Mac's word that Haiku could not read it: the same parts once more. None once you have tried. */
function pasteAgain(note) {
  const long = isTranscript(note);
  const parts = long ? String(note.number) : note.fields.parts;
  if (!parts || (World.data.notes || []).some((n) => n.number > note.number && n.fields.parts === parts)) return null;
  const { idea } = note.fields;
  const text = long ? '' : note.fields.text;
  return sendButton('Try again', () => {
    const fields = { kind: 'message', agent: IDEA_AGENT, parts, idea, text: text || ASK_IDEAS };
    return { title: noteTitle(fields, 'message: read the transcript again'), fields };
  });
}

// ------------------------------------------------------------------ the demo: what the Mac runner does in real use

function demoIdea(files, f) {
  const path = `ideas/${f.idea}/card.json`;
  if (!files[path]) return 'Nothing changed: there is no such idea.';
  if (f.what === 'delete') {
    for (const p of Object.keys(files)) if (p.startsWith(`ideas/${f.idea}/`)) delete files[p];
    return 'Demo: deleted the idea.';
  }
  if (f.what === 'status') {
    files[path] = JSON.stringify({ ...JSON.parse(files[path]), status: f.status });
    return `Demo: it is now: ${f.status}.`;
  }
  return 'Nothing changed: the demo keeps no earlier versions.';
}
