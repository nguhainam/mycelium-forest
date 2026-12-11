// Mycelium's page: reads the private mycelium repo through GitHub's API in this browser, and shows what needs the
// owner, what each agent is doing, today's events and the task board. Formats: agents/COMMON.md in that repo.
'use strict';

const CONFIG = { owner: 'nguhainam', repo: 'mycelium', branch: 'main', days: 7 };
const TOKEN_KEY = 'mycelium.token';
const CACHE_PREFIX = 'mycelium.blob.';

const AGENTS = [
  { id: 'honey-fungus', name: 'Honey fungus', role: 'Coordinator and advisor', sprite: 'honey-fungus' },
  { id: 'turkey-tail', name: 'Turkey tail', role: 'Builder of pixel', sprite: 'turkey-tail', many: true },
  { id: 'oyster', name: 'Oyster', role: 'Code reviewer', sprite: 'oyster' },
  { id: 'hat-thrower', name: 'Hat thrower', role: 'Speed checker', sprite: 'hat-thrower' },
  { id: 'lions-mane', name: "Lion's mane", role: 'Scout (research)', sprite: 'lions-mane' },
  { id: 'fly-agaric', name: 'Fly agaric', role: 'Planner', sprite: 'fly-agaric' },
];

// State words always carry an icon and a word (never colour alone).
const STATES = {
  needs_me: { icon: '!', word: 'Needs you', cls: 'st-needs' },
  blocked: { icon: '☁', word: 'Blocked', cls: 'st-blocked' },
  tests_failed: { icon: '✗', word: 'Tests failing', cls: 'st-blocked' },
  mac_busy: { icon: '▶', word: 'On the Mac', cls: 'st-work' },
  report: { icon: '✓', word: 'Reported', cls: 'st-done' },
  pr_merged: { icon: '✓', word: 'Merged', cls: 'st-done' },
  idle: { icon: '◡', word: 'Resting', cls: 'st-rest' },
  mac_free: { icon: '◡', word: 'Resting', cls: 'st-rest' },
  working: { icon: '●', word: 'Working', cls: 'st-work' },
  quiet: { icon: '◡', word: 'Quiet', cls: 'st-rest' },
  none: { icon: '·', word: 'Not started', cls: 'st-rest' },
};
const QUIET_HOURS = 12;

const $ = (id) => document.getElementById(id);

// ------------------------------------------------------------------ small DOM helpers (never innerHTML)

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else node.setAttribute(k, v);
  }
  for (const c of children) if (c != null) node.append(c);
  return node;
}

function safeLink(url, label) {
  if (!/^https:\/\/[^\s]+$/.test(url)) return document.createTextNode(label || url);
  return el('a', { href: url, target: '_blank', rel: 'noopener noreferrer', text: label || shortUrl(url) });
}

function shortUrl(url) {
  const m = url.match(/^https:\/\/github\.com\/([^/]+)\/([^/]+)\/(pull|issues)\/(\d+)/);
  if (m) return `${m[2]}#${m[4]}`;
  const b = url.match(/^https:\/\/github\.com\/[^/]+\/[^/]+\/blob\/[^/]+\/(.+)$/);
  if (b) return b[1];
  return url.replace(/^https:\/\//, '');
}

/** Plain text with https links, `code` and **bold** turned into elements. */
function rich(text) {
  const frag = document.createDocumentFragment();
  const re = /(https:\/\/[^\s)<>"]+)|`([^`]+)`|\*\*([^*]+)\*\*/g;
  let last = 0;
  let m;
  while ((m = re.exec(text))) {
    if (m.index > last) frag.append(text.slice(last, m.index));
    if (m[1]) {
      const url = m[1].replace(/[.,;:]+$/, '');
      frag.append(safeLink(url));
      last = m.index + url.length;
      re.lastIndex = last;
      continue;
    }
    if (m[2] != null) frag.append(el('code', { text: m[2] }));
    if (m[3] != null) frag.append(el('strong', { text: m[3] }));
    last = re.lastIndex;
  }
  if (last < text.length) frag.append(text.slice(last));
  return frag;
}

function repoFileUrl(path) {
  return `https://github.com/${CONFIG.owner}/${CONFIG.repo}/blob/${CONFIG.branch}/${path}`;
}

function sprite(key, size = 'big') {
  const c = el('canvas', { width: '12', height: '12', class: `sprite ${size}`, 'aria-hidden': 'true' });
  drawSprite(c, key);
  return c;
}

function agentInfo(id) {
  const base = id.replace(/-\d+$/, '');
  return AGENTS.find((a) => a.id === base) || { id, name: id, role: '', sprite: '' };
}

function agentLabel(id) {
  const info = agentInfo(id);
  const n = id.match(/-(\d+)$/);
  return n && info.many ? `${info.name} ${n[1]}` : info.name;
}

function ago(date) {
  const mins = Math.round((Date.now() - date.getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

function clock(date) {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
}

// ------------------------------------------------------------------ data sources

class GitHubSource {
  constructor(token) {
    this.token = token;
    this.base = `https://api.github.com/repos/${CONFIG.owner}/${CONFIG.repo}`;
  }

  async request(url, accept) {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${this.token}`, Accept: accept },
      cache: 'no-store',
    });
    if (res.status === 401) throw new Error('GitHub refused the token (401). It may be wrong or expired.');
    if (res.status === 403 || res.status === 404) {
      throw new Error(`GitHub answered ${res.status}: the token cannot read ${CONFIG.owner}/${CONFIG.repo}. ` +
        'Check its repository access and "Contents: Read-only".');
    }
    if (!res.ok) throw new Error(`GitHub answered ${res.status} for ${url}`);
    return res;
  }

  async tree() {
    const res = await this.request(`${this.base}/git/trees/${CONFIG.branch}?recursive=1`, 'application/vnd.github+json');
    const data = await res.json();
    return data.tree.filter((t) => t.type === 'blob').map((t) => ({ path: t.path, sha: t.sha }));
  }

  async text(file) {
    const key = CACHE_PREFIX + file.sha;
    const cached = localStorage.getItem(key);
    if (cached != null) return cached;
    const path = file.path.split('/').map(encodeURIComponent).join('/');
    const res = await this.request(`${this.base}/contents/${path}?ref=${CONFIG.branch}`, 'application/vnd.github.raw+json');
    const body = await res.text();
    try { localStorage.setItem(key, body); } catch { /* storage full: just don't cache */ }
    return body;
  }
}

class DemoSource {
  async load() {
    if (!this.files) {
      const res = await fetch('demo.json', { cache: 'no-store' });
      // The sample data is dated "@DAY@"; it is moved to today so the page looks alive.
      const today = new Date().toISOString().slice(0, 10);
      const raw = (await res.text()).replaceAll('@DAY@', today);
      this.files = JSON.parse(raw).files;
    }
  }
  async tree() {
    await this.load();
    return Object.keys(this.files).map((path) => ({ path, sha: path }));
  }
  async text(file) {
    await this.load();
    return this.files[file.path];
  }
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

// ------------------------------------------------------------------ parsing (mirrors tools/check.py)

function labelled(lines, labels) {
  const re = new RegExp(`^(${labels.map((l) => l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')}):(.*)$`);
  const found = [];
  for (const line of lines) {
    const m = line.match(re);
    if (m) found.push({ label: m[1], lines: [m[2].trim()] });
    else if (found.length) found[found.length - 1].lines.push(line);
  }
  return found.map((f) => ({ label: f.label, text: f.lines.join('\n').trim(), lines: f.lines }));
}

const ITEM_LABELS = ['What', 'Why', 'Background', 'Options', 'Pick', 'How', 'Answer'];

function parseItems(lines, source) {
  const items = [];
  let current = null;
  for (const line of lines) {
    if (line.startsWith('### ')) {
      current = { question: line.slice(4).trim(), lines: [], source };
      items.push(current);
    } else if (current) {
      current.lines.push(line);
    }
  }
  return items.map((it) => {
    const parts = {};
    for (const b of labelled(it.lines, ITEM_LABELS)) parts[b.label] = b.text;
    return { question: it.question, parts, source: it.source };
  });
}

function parseEvents(text) {
  const out = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    try {
      const e = JSON.parse(line);
      e.date = new Date(e.time);
      if (!Number.isNaN(e.date.getTime())) out.push(e);
    } catch { /* tools/check.py reports bad lines; the page skips them */ }
  }
  return out;
}

const PRINT_HEAD = /^# ([a-z0-9-]+) · ([a-z-]+) · (.+?) · (\S+) → (\S+) · (cloud|mac)$/;

function parsePrint(text, path) {
  const lines = text.split('\n');
  const m = lines[0].match(PRINT_HEAD);
  if (!m) return null;
  const parts = {};
  let needs = [];
  for (const b of labelled(lines.slice(1), ['Done', 'Checked', 'Needs me', 'Next', 'Disk'])) {
    parts[b.label] = b.text;
    if (b.label === 'Needs me' && !/^nothing\.?$/i.test(b.lines[0])) needs = parseItems(b.lines.slice(1), path);
  }
  return { agent: m[1], project: m[2], task: m[3], start: new Date(m[4]), end: new Date(m[5]), where: m[6],
    parts, needs, path, text };
}

const CARD_HEAD = /^# ([a-z0-9.-]+) · for: ([a-z0-9-]+) · from: ([a-z0-9-]+) · state: (.+)$/;

function parseCard(text, path) {
  const lines = text.split('\n');
  const m = lines[0].match(CARD_HEAD);
  if (!m) return null;
  const parts = {};
  for (const b of labelled(lines.slice(1), ['What', 'Read', 'Done when', 'Links', 'Wait for', 'Print'])) parts[b.label] = b.text;
  const st = m[4].match(/^taken \(([a-z0-9-]+)\)$/);
  return { id: m[1], for: m[2], from: m[3], state: st ? 'taken' : m[4], takenBy: st ? st[1] : null, parts, path };
}

function parseBrief(text, path) {
  const lines = text.split('\n');
  const sections = {};
  let name = null;
  for (const line of lines.slice(1)) {
    if (line.startsWith('## ')) { name = line.slice(3).trim(); sections[name] = []; }
    else if (name) sections[name].push(line);
  }
  const date = path.match(/(\d{4}-\d{2}-\d{2})/)[1];
  return { date, path, sections, needs: parseItems(sections['Needs you'] || [], path) };
}

// ------------------------------------------------------------------ loading

async function loadAll(source) {
  const tree = await source.tree();
  const pick = (re) => tree.filter((f) => re.test(f.path));
  const byName = (a, b) => (a.path < b.path ? -1 : 1);

  const eventFiles = pick(/^events\/\d{4}-\d{2}-\d{2}\.jsonl$/).sort(byName).slice(-CONFIG.days);
  const days = new Set(eventFiles.map((f) => f.path.slice(7, 17)));
  const printFiles = pick(/^prints\/\d{4}-\d{2}-\d{2}\/.+\.md$/).filter((f) => f.path.slice(7, 17) >= [...days][0] || days.size === 0);
  const cardFiles = pick(/^tasks\/.+\.md$/).filter((f) => !f.path.endsWith('README.md'));
  const briefFile = pick(/^briefs\/\d{4}-\d{2}-\d{2}\.md$/).sort(byName).pop();

  const files = [...eventFiles, ...printFiles, ...cardFiles, ...(briefFile ? [briefFile] : [])];
  const texts = await mapLimit(files, 6, (f) => source.text(f));
  const content = new Map(files.map((f, i) => [f.path, texts[i]]));

  const events = eventFiles.flatMap((f) => parseEvents(content.get(f.path))).sort((a, b) => a.date - b.date);
  const prints = printFiles.map((f) => parsePrint(content.get(f.path), f.path)).filter(Boolean).sort((a, b) => a.end - b.end);
  const cards = cardFiles.map((f) => parseCard(content.get(f.path), f.path)).filter(Boolean);
  const brief = briefFile ? parseBrief(content.get(briefFile.path), briefFile.path) : null;
  return { events, prints, cards, brief };
}

// ------------------------------------------------------------------ rendering

function renderNeeds(data) {
  const list = $('needs-list');
  list.replaceChildren();
  const items = [];
  if (data.brief) items.push(...data.brief.needs);
  // Items in spore prints from the brief's day on, unless the brief already carries the same question.
  const briefDay = data.brief ? data.brief.date : '';
  const seen = new Set(items.map((i) => i.question));
  for (const p of data.prints) {
    if (!p.needs.length || p.path.slice(7, 17) < briefDay) continue;
    for (const n of p.needs) if (!seen.has(n.question)) { seen.add(n.question); items.push({ ...n, from: p.agent }); }
  }
  if (!items.length) {
    list.append(el('p', { class: 'empty', text: 'Nothing needs you right now.' }));
    return;
  }
  for (const it of items) {
    const card = el('article', { class: 'need' });
    card.append(el('h3', {}, el('span', { class: 'badge st-needs', text: '! Needs you' }), ' ', rich(it.question)));
    const dl = el('dl');
    for (const label of ['What', 'Why']) {
      if (it.parts[label]) dl.append(el('dt', { text: label }), el('dd', {}, rich(it.parts[label])));
    }
    card.append(dl);
    if (it.parts.Background) {
      card.append(el('details', {}, el('summary', { text: 'Background' }), el('p', { class: 'pre' }, rich(it.parts.Background))));
    }
    if (it.parts.Options) {
      card.append(el('p', { class: 'label', text: 'Options' }), el('p', { class: 'pre options' }, rich(it.parts.Options)));
    }
    if (it.parts.Pick) card.append(el('p', { class: 'pick' }, el('strong', { text: 'Pick: ' }), rich(it.parts.Pick)));
    if (it.parts.How) card.append(el('p', { class: 'how' }, el('strong', { text: 'Then: ' }), rich(it.parts.How)));
    const who = it.from ? `${agentLabel(it.from)}, ` : '';
    card.append(el('p', { class: 'source' }, `${who}from `, safeLink(repoFileUrl(it.source), it.source)));
    list.append(card);
  }
}

function agentState(id, events, now) {
  const mine = events.filter((e) => e.agent === id);
  const last = mine[mine.length - 1];
  if (!last) return { state: STATES.none, last: null };
  const openNeeds = last.kind === 'needs_me' || (last.needs_me && last.kind !== 'report');
  let key = STATES[last.kind] ? last.kind : 'working';
  if (openNeeds) key = 'needs_me';
  const hours = (now - last.date) / 3600000;
  if (hours > QUIET_HOURS && !['needs_me', 'blocked', 'tests_failed'].includes(key)) key = 'quiet';
  return { state: STATES[key], last };
}

function renderAgents(data) {
  const box = $('agents');
  box.replaceChildren();
  const now = Date.now();
  const ids = new Set(data.events.map((e) => e.agent));
  const shown = [];
  for (const a of AGENTS) {
    if (a.many) {
      const several = [...ids].filter((i) => i.startsWith(`${a.id}-`)).sort();
      shown.push(...(several.length ? several : [`${a.id}-1`]));
    } else {
      shown.push(a.id);
    }
  }
  for (const id of shown) {
    const info = agentInfo(id);
    const { state, last } = agentState(id, data.events, now);
    const card = el('article', { class: `agent ${state.cls}` });
    card.append(el('div', { class: 'plot' }, sprite(info.sprite)));
    const body = el('div', { class: 'body' });
    body.append(el('h3', { text: agentLabel(id) }), el('p', { class: 'role', text: info.role }));
    body.append(el('p', {}, el('span', { class: `badge ${state.cls}`, text: `${state.icon} ${state.word}` }),
      last ? el('span', { class: 'where', text: last.where === 'mac' ? ' · on the Mac' : ' · in the cloud' }) : null));
    if (last) {
      const line = el('p', { class: 'last' }, rich(last.text), ' ');
      if (last.link) line.append(safeLink(last.link, '↗'));
      line.append(el('span', { class: 'when', text: ` · ${ago(last.date)}` }));
      body.append(line);
    }
    const task = data.cards.find((c) => c.state === 'taken' && c.takenBy === id) ||
      data.cards.find((c) => c.state === 'open' && c.for === id);
    if (task) {
      body.append(el('p', { class: 'task' }, el('strong', { text: task.state === 'taken' ? 'On: ' : 'Next: ' }),
        safeLink(repoFileUrl(task.path), task.id)));
    }
    const print = [...data.prints].reverse().find((p) => p.agent === id);
    if (print) {
      const d = el('details', { class: 'print' }, el('summary', { text: `Last report: ${print.task} · ${ago(print.end)}` }));
      for (const label of ['Done', 'Checked', 'Next', 'Disk']) {
        if (print.parts[label]) d.append(el('p', { class: 'pre' }, el('strong', { text: `${label}: ` }), rich(print.parts[label])));
      }
      d.append(el('p', { class: 'source' }, safeLink(repoFileUrl(print.path), 'Open the report')));
      body.append(d);
    }
    card.append(body);
    box.append(card);
  }
}

function renderTimeline(data) {
  const ol = $('timeline');
  ol.replaceChildren();
  if (!data.events.length) {
    ol.append(el('li', { class: 'empty', text: 'No events yet.' }));
    return;
  }
  const lastDay = data.events[data.events.length - 1].time.slice(0, 10);
  const day = data.events.filter((e) => e.time.startsWith(lastDay)).reverse();
  $('today-h').textContent = lastDay === new Date().toISOString().slice(0, 10)
    ? 'What happened today?' : `What happened on ${lastDay}?`;
  for (const e of day) {
    const info = agentInfo(e.agent);
    const li = el('li', { class: e.needs_me ? 'ev needs' : 'ev' });
    li.append(el('time', { datetime: e.time, title: e.time, text: clock(e.date) }), sprite(info.sprite, 'small'));
    const text = el('span', { class: 'txt' }, el('strong', { text: `${agentLabel(e.agent)}: ` }), rich(e.text));
    if (e.link) text.append(' ', safeLink(e.link, '↗'));
    if (e.needs_me) text.prepend(el('span', { class: 'badge st-needs', text: '! ' }));
    li.append(text);
    ol.append(li);
  }
}

function renderBoard(data) {
  const box = $('board');
  box.replaceChildren();
  const groups = [
    ['taken', 'Being worked on'], ['open', 'Waiting'], ['blocked', 'Blocked'], ['done', 'Done'],
  ];
  for (const [state, title] of groups) {
    const cards = data.cards.filter((c) => c.state === state);
    if (!cards.length) continue;
    const col = el('div', { class: 'col' }, el('h3', { text: `${title} (${cards.length})` }));
    for (const c of cards) {
      const item = el('div', { class: 'card' });
      item.append(el('p', { class: 'cid' }, sprite(agentInfo(c.for).sprite, 'small'),
        safeLink(repoFileUrl(c.path), c.id)));
      item.append(el('p', { class: 'for', text: `for ${agentLabel(c.takenBy || c.for)}` }));
      if (c.parts.What) item.append(el('p', { class: 'what' }, rich(c.parts.What.split(/(?<=\.)\s/)[0])));
      if (c.parts['Wait for'] && state === 'open') item.append(el('p', { class: 'wait' }, el('strong', { text: 'Waits for: ' }), rich(c.parts['Wait for'])));
      col.append(item);
    }
    box.append(col);
  }
  if (!box.children.length) box.append(el('p', { class: 'empty', text: 'No task cards.' }));
}

// ------------------------------------------------------------------ the page

function showBanner(text, kind = 'info') {
  const b = $('banner');
  b.textContent = text;
  b.className = `banner ${kind}`;
  b.hidden = !text;
}

function setSetup(open) {
  $('setup').hidden = !open;
}

async function run() {
  drawSprite($('logo'), 'fly-agaric');
  $('repo-name').textContent = `${CONFIG.owner}/${CONFIG.repo}`;
  const demo = new URLSearchParams(location.search).has('demo');
  const token = localStorage.getItem(TOKEN_KEY);
  let source;
  if (demo) {
    source = new DemoSource();
    showBanner('Demo: made-up sample data, not your agents. Open the page without "?demo" to see yours.', 'demo');
  } else if (token) {
    source = new GitHubSource(token);
  } else {
    setSetup(true);
    renderNeeds({ brief: null, prints: [] });
    renderAgents({ events: [], cards: [], prints: [] });
    renderTimeline({ events: [] });
    renderBoard({ cards: [] });
    $('foot').textContent = 'Not connected yet.';
    return;
  }
  $('foot').textContent = 'Loading…';
  try {
    const data = await loadAll(source);
    renderNeeds(data);
    renderAgents(data);
    renderTimeline(data);
    renderBoard(data);
    const where = demo ? 'the sample data' : `${CONFIG.owner}/${CONFIG.repo} (${CONFIG.branch})`;
    $('foot').textContent = `Read from ${where} at ${clock(new Date())}. Events of the last ${CONFIG.days} days ` +
      'with events. Nothing is stored outside this browser.';
  } catch (err) {
    showBanner(err.message, 'error');
    setSetup(!demo);
    $('foot').textContent = 'Could not load.';
  }
}

$('token-form').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const value = $('token').value.trim();
  if (!value) return;
  localStorage.setItem(TOKEN_KEY, value);
  $('token').value = '';
  setSetup(false);
  showBanner('');
  if (location.search) location.search = ''; else run();
});

$('forget').addEventListener('click', () => {
  localStorage.removeItem(TOKEN_KEY);
  for (const k of Object.keys(localStorage)) if (k.startsWith(CACHE_PREFIX)) localStorage.removeItem(k);
  showBanner('Token and cached files removed from this browser.');
  setSetup(true);
});

$('settings').addEventListener('click', () => setSetup($('setup').hidden));
$('refresh').addEventListener('click', () => run());

run();
