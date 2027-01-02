// Mycelium's page: reads the private mycelium repo through GitHub's API in this browser, and shows what needs the
// owner, what each agent is doing, today's events and the task board. Formats: agents/COMMON.md in that repo.
// The owner talks to the agents with notes: each note is a GitHub issue in that repo. Every mushroom runs on the
// owner's Mac (D74): the runner there (tools/local.py) starts a mushroom for a Start or a note to it, and each running
// mushroom's watcher shows it its notes within seconds (decisions D23, D29, D31, D76, D77; setup/local.md).
'use strict';

const CONFIG = { owner: 'nguhainam', repo: 'mycelium', branch: 'main', days: 7, notes: 40 };
/** How far back notes are read to know which questions were answered: longer than the prints the page reads. */
const NOTES_BACK_DAYS = 21;
const NOTE_PREFIX = 'note: ';
// Every note starts with "note: " (D29); older notes for another mushroom started with "note for <name>: " (D28).
const NOTE_TITLE = /^note(?: for [^:]+)?: /;
const ARCHIVED = 'archived';
const isArchived = (n) => (n.labels || []).includes(ARCHIVED);

const MODELS = [
  { id: 'claude-opus-5-6', name: 'Opus 5.6' },
  { id: 'claude-sonnet-5-6', name: 'Sonnet 5.6' },
  { id: 'claude-haiku-5-5', name: 'Haiku 5.5' },
  { id: 'claude-fable-5-2', name: 'Fable 5.2' },
];
const modelName = (id) => (MODELS.find((m) => m.id === id) || { name: id || 'not set' }).name;
const TOKEN_KEY = 'mycelium.token';
// Files are kept by their content's fingerprint (blob sha), read by that same fingerprint, so a copy never goes stale.
// "blob2": copies kept before 2026-12-11 were read by path and could be stale; they are dropped at start.
const CACHE_PREFIX = 'mycelium.blob2.';
try {
  for (const k of Object.keys(localStorage)) if (k.startsWith('mycelium.blob.')) localStorage.removeItem(k);
} catch { /* no storage: nothing kept */ }

const AGENTS = [
  // repos: what to pick in Claude for its session; mac: it borrows the Mac (Auto mode, D22). From the role cards.
  { id: 'honey-fungus', name: 'Honey fungus', role: 'Coordinator, advisor and caretaker', sprite: 'honey-fungus',
    repos: ['mycelium', 'pixel', 'Game-Research'] },
  { id: 'turkey-tail', name: 'Turkey tail', role: 'Builder of pixel', sprite: 'turkey-tail', many: true,
    repos: ['mycelium', 'pixel'], mac: 'borrowing the Mac' },
  { id: 'oyster', name: 'Oyster', role: 'Code reviewer', sprite: 'oyster',
    repos: ['mycelium', 'pixel'], mac: 'borrowing the Mac only for runs' },
  { id: 'hat-thrower', name: 'Hat thrower', role: 'Speed checker', sprite: 'hat-thrower',
    repos: ['mycelium', 'pixel'], mac: 'borrowing the Mac' },
  { id: 'lions-mane', name: "Lion's mane", role: 'Scout (research)', sprite: 'lions-mane',
    repos: ['mycelium', 'Game-Research'] },
  { id: 'fly-agaric', name: 'Fly agaric', role: 'Workflow reviewer', sprite: 'fly-agaric',
    repos: ['mycelium', 'pixel', 'Game-Research'] },
  { id: 'veiled-lady', name: 'Veiled lady', role: 'UI designer', sprite: 'veiled-lady',
    repos: ['mycelium', 'pixel'], mac: 'borrowing the Mac' },
  { id: 'liberty-cap', name: 'Liberty cap', role: 'Game ideas', sprite: 'liberty-cap', repos: ['mycelium'] },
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
  ended: { icon: '◦', word: 'Ended', cls: 'st-rest' },
  none: { icon: '·', word: 'Not started', cls: 'st-rest' },
  answered: { icon: '✓', word: 'Answered', cls: 'st-rest' },
  starting: { icon: '▶', word: 'Starting', cls: 'st-work' },
  listening: { icon: '~', word: 'Listening', cls: 'st-rest' },
  asleep: { icon: '⚠', word: 'Asleep?', cls: 'st-needs' },
  stopped: { icon: '■', word: 'Stopped', cls: 'st-needs' },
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
  // A bare ↗ becomes a small round button (D52).
  return el('a', { ...linkTarget(url), rel: 'noopener noreferrer', text: label || shortUrl(url), class: label === '↗' ? 'arrow-link' : '' });
}

/** A link opens in a new tab. (D53's claude:// links to cloud sessions went with D74: there are none any more.) */
function linkTarget(url) {
  return { href: url, target: '_blank' };
}

function shortUrl(url) {
  const m = url.match(/^https:\/\/github\.com\/([^/]+)\/([^/]+)\/(pull|issues)\/(\d+)/);
  if (m) return `${m[2]}#${m[4]}`;
  const b = url.match(/^https:\/\/github\.com\/[^/]+\/[^/]+\/blob\/[^/]+\/(.+)$/);
  if (b) return b[1];
  return url.replace(/^https:\/\//, '');
}

/** Plain text with https links, `code` and **bold** turned into elements. */
/** A part of a report (Done, Checked, Next, Disk) as it reads best: the report file wraps its lines at a width and
 *  indents them, so the lines of one sentence are joined again; "- " lines become a list, nested by their indent;
 *  an empty line, or a line back at a list's dash, starts a new paragraph (the owner, 2026-12-18: "improve the UI of
 *  the last report section"). */
function reportText(text) {
  const box = el('div', { class: 'rp-text' });
  const lines = text.split('\n');
  const items = []; // { kind: 'p' | 'li', indent, words }
  let prev = null;
  for (const raw of lines) {
    const line = raw.replace(/\t/g, '    ');
    if (!line.trim()) { prev = null; continue; }
    const indent = line.length - line.trimStart().length;
    const m = line.trim().match(/^[-*•]\s+(.*)$/);
    if (m) { prev = { kind: 'li', indent, words: m[1] }; items.push(prev); continue; }
    // "Not done:   - The first…": a short label, then the first item of its list on the same line.
    const lm = line.match(/^(\s*)([^-*•\s][^:]{0,30}:)(\s+)[-*•]\s+(.*)$/);
    if (lm) {
      items.push({ kind: 'p', indent, words: lm[2] });
      prev = { kind: 'li', indent: lm[1].length + lm[2].length + lm[3].length, words: lm[4] };
      items.push(prev);
      continue;
    }
    // A list item goes on only on lines indented past its dash; a line back at the dash ends the list.
    if (prev && (prev.kind === 'p' || indent > prev.indent)) prev.words += ` ${line.trim()}`;
    else { prev = { kind: 'p', indent, words: line.trim() }; items.push(prev); }
  }
  // The list depth comes from the indents the items use, in order: the smallest is the top level.
  const depths = [...new Set(items.filter((i) => i.kind === 'li').map((i) => i.indent))].sort((a, b) => a - b);
  const stack = []; // open lists: [{ depth, ul }]
  for (const it of items) {
    if (it.kind === 'p') { stack.length = 0; box.append(el('p', {}, rich(it.words))); continue; }
    const depth = depths.indexOf(it.indent);
    while (stack.length && stack[stack.length - 1].depth > depth) stack.pop();
    if (!stack.length || stack[stack.length - 1].depth < depth) {
      const ul = el('ul', {});
      const parent = stack.length ? stack[stack.length - 1].ul.lastElementChild : null;
      (parent || box).append(ul);
      stack.push({ depth, ul });
    }
    stack[stack.length - 1].ul.append(el('li', {}, rich(it.words)));
  }
  return box;
}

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

/** Every time on the page is Berlin time, whatever the browser says: LibreWolf (and Firefox with fingerprinting
 *  protection) tells pages it is in UTC. The files keep UTC. */
const TZ = 'Europe/Berlin';

function clock(date) {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: TZ });
}

/** The Berlin date of a moment, as YYYY-MM-DD. */
function berlinDay(date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

/** The Berlin hour of a moment, with minutes as a fraction (21.5 is half past nine in the evening). */
function berlinHour(date) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date);
  const get = (t) => Number((parts.find((x) => x.type === t) || {}).value || 0);
  return get('hour') + get('minute') / 60;
}

// ------------------------------------------------------------------ data sources

// Changes made on this page that GitHub's issue lists may not show yet (they can lag a few seconds behind): kept for
// two minutes and laid over what GitHub returns, so a sent note, an archive or an answered letter shows at once and
// never jumps back on the next refresh.
const PENDING = { added: new Map(), archived: new Map() };
function overlayNotes(list) {
  const now = Date.now();
  for (const [k, v] of PENDING.added) if (now - v.at > 120000 || list.some((n) => n.number === k)) PENDING.added.delete(k);
  for (const [k, v] of PENDING.archived) if (now - v.at > 120000) PENDING.archived.delete(k);
  return [...[...PENDING.added.values()].map((v) => v.note), ...list].map((n) => {
    const a = PENDING.archived.get(n.number);
    if (!a) return n;
    return { ...n, labels: (n.labels || []).filter((l) => l !== ARCHIVED).concat(a.on ? [ARCHIVED] : []), state: a.on ? 'closed' : n.state };
  });
}

/** GitHub asked the page to slow down (its rate limits answer 403 or 429): not a problem with the token. */
class RateLimited extends Error {
  constructor(at, words) {
    super(`GitHub asks the page to slow down (${words || 'a rate limit'}). Your token is fine; the page tries again at ${clock(new Date(at))} by itself.`);
    this.at = at;
  }
}

/** A 403 or 429 that is GitHub's rate limit, as a RateLimited error with when to try again; otherwise null.
 *  2026-12-16, the owner: "why does this happen again, everything is fine with the token": every 403 was read as a
 *  token without access, and the page opened Settings. GitHub's own words now decide, and its limits wait. */
async function rateLimit(res) {
  if (res.status !== 403 && res.status !== 429) return null;
  const message = await res.clone().json().then((b) => String((b && b.message) || '')).catch(() => '');
  const remaining = res.headers.get('x-ratelimit-remaining');
  const retry = Number(res.headers.get('retry-after'));
  const reset = Number(res.headers.get('x-ratelimit-reset'));
  const limited = res.status === 429 || remaining === '0' || retry > 0 || /rate limit/i.test(message);
  if (!limited) return null;
  const now = Date.now();
  const at = retry > 0 ? now + retry * 1000
    : remaining === '0' && reset > 0 ? reset * 1000 + 2000
      : now + 60000; // GitHub's advice for its secondary limits: wait at least a minute
  const words = remaining === '0' ? 'its hourly limit of requests is used up' : /secondary/i.test(message) ? 'too many requests in a short time' : 'a rate limit';
  return new RateLimited(Math.max(at, now + 15000), words);
}

/** GitHub's own words for a refused request, for the error shown: "" when it gave none. */
async function githubWords(res) {
  const m = await res.clone().json().then((b) => String((b && b.message) || '')).catch(() => '');
  return m ? ` GitHub says: "${m.slice(0, 160)}".` : '';
}

class GitHubSource {
  constructor(token) {
    this.token = token;
    this.keepsPictures = true; // kits.js: its pictures may stay in this browser's store
    this.base = `https://api.github.com/repos/${CONFIG.owner}/${CONFIG.repo}`;
  }

  async request(url, accept, options = {}, what = 'read the files of') {
    const res = await fetch(url, {
      ...options,
      headers: { Authorization: `Bearer ${this.token}`, Accept: accept, ...(options.headers || {}) },
      cache: 'no-store',
    });
    if (res.status === 401) throw new Error('GitHub refused the token (401). It may be wrong or expired.');
    const limited = await rateLimit(res);
    if (limited) throw limited;
    if (res.status === 403 || res.status === 404) {
      const need = what === 'read the files of' ? '"Contents: Read-only"' : '"Issues: Read and write"';
      throw new Error(`GitHub answered ${res.status}: the token cannot ${what} ${CONFIG.owner}/${CONFIG.repo}.${await githubWords(res)} ` +
        `Check its repository access and ${need} (Settings ⚙ shows how).`);
    }
    if (!res.ok) throw new Error(`GitHub answered ${res.status} for ${url}`);
    return res;
  }

  /** One file of any of the owner's repos, for the reader. */
  async file(f) {
    const url = `https://api.github.com/repos/${f.owner}/${f.repo}/contents/${f.path.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(f.ref)}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${this.token}`, Accept: 'application/vnd.github.raw' }, cache: 'no-store' });
    if (res.status === 401) throw new Error('GitHub refused the token (401). It may be wrong or expired.');
    const limited = await rateLimit(res);
    if (limited) throw limited;
    if (res.status === 403 || res.status === 404) {
      throw new Error(f.repo.toLowerCase() === CONFIG.repo
        ? `GitHub answered ${res.status}: ${f.path} is not in ${f.owner}/${f.repo} (it may have moved).`
        : `Your token cannot read ${f.owner}/${f.repo}. To read its documents here, add ${f.repo} to the token's repositories (Settings ⚙ shows how).`);
    }
    if (!res.ok) throw new Error(`GitHub answered ${res.status} for ${f.path}.`);
    return res.text();
  }

  /** The owner's latest notes (issues whose title starts with "note: "), newest first. */
  async notes() {
    // The newest notes are shown; older ones, back to NOTES_BACK_DAYS, are read too, only so that a question answered
    // long ago is still known as answered (2026-12-13: five of Turkey tail's answered questions came back once their
    // answers fell out of the newest 40).
    const cutoff = Date.now() - NOTES_BACK_DAYS * 86400000;
    let raw = [];
    for (let page = 1; page <= 4; page++) {
      const url = `${this.base}/issues?state=all&creator=${CONFIG.owner}&sort=created&direction=desc&per_page=100&page=${page}`;
      const res = await this.request(url, 'application/vnd.github+json', {}, 'read the notes (issues) of');
      const got = await res.json();
      raw = raw.concat(got);
      if (got.length < 100 || new Date(got[got.length - 1].created_at) < cutoff) break;
    }
    // The newest change among them, for the live check's first look (live.js).
    this.notesStamp = raw.filter((i) => i.title !== MARKS_TITLE).reduce((m, i) => (i.updated_at > m ? i.updated_at : m), '');
    const all = raw.filter((i) => !i.pull_request && NOTE_TITLE.test(i.title));
    // A pasted transcript's or picture's parts (ideas.js, pictures.js) are no conversation: apart, so they push no real note out of the newest.
    const talk = all.filter((i) => !TRANSCRIPT.test(i.body || ''));
    this.transcripts = all.filter((i) => TRANSCRIPT.test(i.body || '')).map((i) => ({ number: i.number, title: i.title, body: i.body, state: i.state,
      url: i.html_url, created: new Date(i.created_at), closed: null, labels: [], replies: [] }));
    const list = talk.slice(0, CONFIG.notes);
    this.olderNotes = talk.slice(CONFIG.notes).map((i) => ({ number: i.number, title: i.title, body: i.body || '', state: i.state,
      url: i.html_url, created: new Date(i.created_at), closed: i.closed_at ? new Date(i.closed_at) : null,
      labels: (i.labels || []).map((l) => (typeof l === 'string' ? l : l.name)), replies: [] }));
    // The replies: one call for the comments on all these notes (Honey fungus answers each note in a comment).
    const replies = new Map();
    if (list.length) {
      const since = list[list.length - 1].created_at;
      const cres = await this.request(`${this.base}/issues/comments?since=${since}&sort=created&direction=asc&per_page=100`,
        'application/vnd.github+json', {}, 'read the notes (issues) of');
      for (const c of await cres.json()) {
        const n = Number(c.issue_url.split('/').pop());
        if (!replies.has(n)) replies.set(n, []);
        replies.get(n).push({ text: c.body || '', date: new Date(c.created_at), url: c.html_url });
      }
    }
    return overlayNotes(list.map((i) => ({ number: i.number, title: i.title, body: i.body || '', state: i.state,
      url: i.html_url, created: new Date(i.created_at), closed: i.closed_at ? new Date(i.closed_at) : null,
      labels: (i.labels || []).map((l) => (typeof l === 'string' ? l : l.name)), replies: replies.get(i.number) || [] })));
  }

  /** Archives a note (label "archived", closed, so no mushroom acts on it) or brings it back (label removed; it stays
   *  closed). Deleting an issue needs GitHub's own page; archiving keeps the record. */
  async archiveNote(number, on) {
    PENDING.archived.set(number, { at: Date.now(), on });
    try { await this.archiveOnGitHub(number, on); } catch (err) { PENDING.archived.delete(number); throw err; }
  }

  async archiveOnGitHub(number, on) {
    const url = `${this.base}/issues/${number}`;
    const json = { 'Content-Type': 'application/json' };
    if (on) {
      await this.request(`${url}/labels`, 'application/vnd.github+json',
        { method: 'POST', headers: json, body: JSON.stringify({ labels: [ARCHIVED] }) }, 'change notes (issues) in');
      await this.request(url, 'application/vnd.github+json',
        { method: 'PATCH', headers: json, body: JSON.stringify({ state: 'closed', state_reason: 'not_planned' }) }, 'change notes (issues) in');
    } else {
      const res = await fetch(`${url}/labels/${ARCHIVED}`, { method: 'DELETE', cache: 'no-store',
        headers: { Authorization: `Bearer ${this.token}`, Accept: 'application/vnd.github+json' } });
      if (!res.ok && res.status !== 404) throw new Error(`GitHub answered ${res.status} when bringing note #${number} back.`);
    }
  }

  /** The Mac's live feed (D75, chat.js): the open "live: the Mac" issue, or null before the Mac wrote one. */
  async readFeed() {
    const res = await this.request(`${this.base}/issues?labels=${LIVE_LABEL}&state=open&creator=${CONFIG.owner}&per_page=5`,
      'application/vnd.github+json', {}, 'read the notes (issues) of');
    return (await res.json()).map(feedFromIssue).find(Boolean) || null;
  }

  /** The live steps of the mushrooms in the cloud (D147): each sends them itself, to live.json on its branch
   *  `live/<agent>`. Asked "only if changed", as the 10-second check does. Returns true when one has news. */
  async readCloudFeeds(ids) {
    this.cloudAsks = this.cloudAsks || {};
    const news = await Promise.all(ids.map(async (id) => {
      const ask = this.cloudAsks[id] || (this.cloudAsks[id] = { tag: '', after: 0 });
      if (Date.now() < ask.after) return false;
      const headers = { Authorization: `Bearer ${this.token}`, Accept: 'application/vnd.github.raw+json' };
      if (ask.tag) headers['If-None-Match'] = ask.tag;
      const res = await fetch(`${this.base}/contents/live.json?ref=${encodeURIComponent(`live/${id}`)}`, { headers, cache: 'no-store' });
      if (res.status === 304) return false;
      if (!res.ok) { ask.after = Date.now() + 60000; return false; } // none sent yet, or GitHub is busy: not every 10 seconds
      const got = cloudFeedFrom(await res.text());
      if (!got) return false;
      ask.tag = res.headers.get('ETag') || '';
      World.cloudFeeds = { ...World.cloudFeeds, [id]: got };
      return true;
    }));
    return news.some(Boolean);
  }

  /** The owner's read marks (marks.js): the one closed issue that holds them, or null before the first is written. */
  async readMarks() {
    const res = await this.request(`${this.base}/issues?labels=${MARKS_LABEL}&state=all&creator=${CONFIG.owner}&per_page=5`,
      'application/vnd.github+json', {}, 'read the notes (issues) of');
    const i = (await res.json()).find((x) => !x.pull_request && x.title === MARKS_TITLE);
    return i ? marksIssue(i) : null;
  }

  /** Writes the read marks; the first time, it opens their issue and closes it at once (no mushroom acts on it). */
  async writeMarks(body, number) {
    const json = { 'Content-Type': 'application/json' };
    const what = 'change notes (issues) in';
    if (number) {
      const res = await this.request(`${this.base}/issues/${number}`, 'application/vnd.github+json',
        { method: 'PATCH', headers: json, body: JSON.stringify({ body }) }, what);
      return marksIssue(await res.json());
    }
    const res = await this.request(`${this.base}/issues`, 'application/vnd.github+json',
      { method: 'POST', headers: json, body: JSON.stringify({ title: MARKS_TITLE, body, labels: [MARKS_LABEL] }) }, what);
    const i = await res.json();
    const closed = await this.request(`${this.base}/issues/${i.number}`, 'application/vnd.github+json',
      { method: 'PATCH', headers: json, body: JSON.stringify({ state: 'closed' }) }, what);
    return marksIssue(await closed.json());
  }

  async sendNote(title, body, labels = []) {
    const res = await this.request(`${this.base}/issues`, 'application/vnd.github+json', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(labels.length ? { title, body, labels } : { title, body }),
    }, 'open notes (issues) in');
    const i = await res.json();
    let got = (i.labels || []).map((l) => l.name);
    if (labels.some((l) => !got.includes(l))) {
      // GitHub may drop labels set while opening an issue; add them in a second step. If that fails too, the note has no
      // label and Honey fungus passes it on as before (D40).
      try {
        const r = await this.request(`${this.base}/issues/${i.number}/labels`, 'application/vnd.github+json', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ labels }),
        }, 'label notes (issues) in');
        got = (await r.json()).map((l) => l.name);
      } catch { /* Honey fungus passes it on */ }
    }
    PENDING.added.set(i.number, { at: Date.now(), note: { number: i.number, title, body, state: 'open', url: i.html_url,
      created: new Date(i.created_at || Date.now()), closed: null, labels: got, replies: [] } });
    return { number: i.number, url: i.html_url, labels: got };
  }

  /** Closes a note that only carries a picture's data (pictures.js): nobody acts on it. */
  async closeNote(number) {
    await this.request(`${this.base}/issues/${number}`, 'application/vnd.github+json',
      { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ state: 'closed' }) }, 'change notes (issues) in');
  }

  /** The files of the newest commit. The branch's newest commit first, then that commit's own file list: a list read
   *  by commit never lags behind, while one read by branch name can, for a few seconds after a push. */
  async tree() {
    const head = await this.request(`${this.base}/commits/${CONFIG.branch}`, 'application/vnd.github.sha');
    const sha = (await head.text()).trim();
    const ref = /^[0-9a-f]{40}$/.test(sha) ? sha : CONFIG.branch;
    this.headSha = ref === sha ? sha : '';
    const res = await this.request(`${this.base}/git/trees/${ref}?recursive=1`, 'application/vnd.github+json');
    const data = await res.json();
    return data.tree.filter((t) => t.type === 'blob').map((t) => ({ path: t.path, sha: t.sha }));
  }

  async text(file) {
    const key = CACHE_PREFIX + file.sha;
    const cached = localStorage.getItem(key);
    if (cached != null) return cached;
    const res = await this.request(`${this.base}/git/blobs/${file.sha}`, 'application/vnd.github.raw+json');
    const body = await res.text();
    try { localStorage.setItem(key, body); } catch { /* storage full even after pruning: just don't cache */ }
    return body;
  }

  /** One picture of a UI kit (kits.js), by its content's fingerprint. */
  async picture(file) {
    const res = await this.request(`${this.base}/git/blobs/${file.sha}`, 'application/vnd.github.raw+json');
    return res.blob();
  }

  /** Drops the cached files that are not among these: an old version of a file is never read again.
   *  2026-12-16: nothing was ever dropped, so the browser's storage (about 5 MB) filled with old versions of the
   *  day's events and the plan; then every load and every refresh fetched all ~420 files again, and GitHub's limit
   *  on bursts of requests answered 403. */
  prune(files) {
    const keep = new Set(files.map((f) => CACHE_PREFIX + f.sha));
    for (const k of Object.keys(localStorage)) if (k.startsWith(CACHE_PREFIX) && !keep.has(k)) localStorage.removeItem(k);
  }
}

class DemoSource {
  constructor() { this.opened = Date.now(); }

  async load() {
    if (!this.files) {
      const res = await fetch('demo.json', { cache: 'no-store' });
      // The sample data is dated "@DAY@"; it is moved to today so the page looks alive.
      const today = new Date().toISOString().slice(0, 10);
      const raw = (await res.text()).replaceAll('@DAY@', today);
      const data = JSON.parse(raw);
      this.files = data.files;
      this.sampleNotes = data.notes || [];
    }
  }
  async tree() {
    await this.load();
    // A card changes in the demo (a status): its content is part of its fingerprint.
    return Object.keys(this.files).map((path) => ({ path, sha: /card\.json$/.test(path) ? path + this.files[path] : path }));
  }
  async text(file) {
    await this.load();
    return this.files[file.path];
  }

  async picture(file) { return demoKitPicture(file.path); }

  async notes() {
    await this.load();
    if (!this.noteList) {
      this.noteList = this.sampleNotes.map((n) => ({ ...n, created: new Date(n.created), closed: n.closed ? new Date(n.closed) : null,
        replies: (n.replies || []).map((r) => ({ ...r, date: new Date(r.date) })) }));
    }
    return this.noteList;
  }
  /** For the live check: 20 seconds after the page opens, a made-up letter arrives, to show how that looks. */
  async changed() {
    await this.load();
    // A note sent in the demo gets a made-up answer a few seconds later (really: about a minute).
    let answered = false;
    for (const n of this.noteList || []) {
      if (n.state !== 'open' || Date.now() - n.created < 6000) continue;
      n.state = 'closed';
      n.closed = new Date();
      const f = parseNote(n).fields;
      if (['kit', 'idea'].includes(f.kind)) { // what the Mac runner does in real use (tools/local.py, handle_kit, handle_idea)
        n.replies.push({ text: `The Mac: ${f.kind === 'kit' ? this.changeKit(f) : demoIdea(this.files, f)}`, date: new Date(), url: n.url });
        answered = true;
        continue;
      }
      const who = handler(f, n.labels);
      n.replies.push({ text: who === 'honey-fungus'
        ? 'Demo: this is where the answer appears, in about a minute in real use. Honey fungus reads the whole conversation first, so it remembers what was said.'
        : `${agentLabel(who)}: Demo: in real use I read this while I run (every 10 minutes while I wait for you), or at my next start, and answer here.`, date: new Date(), url: n.url });
      answered = true;
    }
    if (answered) return true;
    if (this.arrived || Date.now() - this.opened < 20000) return false;
    this.arrived = true;
    const day = new Date().toISOString().slice(0, 10);
    const t = new Date().toISOString().slice(11, 16);
    this.files[`prints/${day}/oyster-review-sample-live.md`] = [
      `# oyster · pixel · review-sample · ${day}T${t}Z → ${day}T${t}Z · mac`,
      'Done: Sample: reviewed the sample pull request; one question for you.',
      'Checked: none',
      'Needs me:',
      '### Sample: may the sample review skip the web check this once?',
      'What:       A made-up letter that arrives while the page is open, to show how a new letter looks.',
      'Why:        In this sample, the web check is slow today.',
      'Background: Sample only. Godot runs its web export checks separately too.',
      'Options:    A. Skip it once. B. Wait for it.',
      'Pick:       B, it is only a sample.',
      'How:        Nothing happens: it is a demo.',
      'Answer:     "A", "B", or your own words',
      'Next: Sample: wait for your answer.',
      '',
    ].join('\n');
    return true;
  }

  changeKit(f) {
    const path = `kits/${f.kit}/kit.json`;
    if (!this.files[path]) return 'Nothing changed: there is no such kit.';
    if (f.what === 'delete') {
      for (const p of Object.keys(this.files)) if (p.startsWith(`kits/${f.kit}/`)) delete this.files[p];
      return 'Demo: deleted the kit.';
    }
    this.files[path] = JSON.stringify({ ...JSON.parse(this.files[path]), name: f.name });
    return `Demo: renamed the kit to "${f.name}".`;
  }

  /** A made-up feed that grows while the demo is open, to show how a working mushroom looks (chat.js). */
  async readFeed() {
    const start = this.opened - 6 * 60000;
    const at = (min) => new Date(start + min * 60000).toISOString().slice(0, 19) + 'Z';
    const script = [
      [0, 'turn', 'Turn 4 starts: reads your note #41'], [0.2, 'say', 'Demo: I read your note. I will rebuild the tile map tests first, then run them.'],
      [0.4, 'do', 'Reads docs/features/TILE.md'], [1, 'do', 'Build the tile map tests'], [3, 'err', 'Background job failed: one test timed out'],
      [3.2, 'say', 'Demo: one test timed out on the slow path. I will run it once more alone to see if it is unsteady.'],
      [3.5, 'do', 'Run the tile map test alone'], [5.5, 'bg', 'Background job done: tile map test passed'],
      [5.6, 'say', 'Demo: it passed alone, so it is on the unsteady list. Writing the report now.'], [6, 'do', 'Edits prints/today/oyster-review.md'],
      [6.4, 'do', 'Push the report'], [7, 'end', 'Turn 4 ended after 7 min'],
    ];
    const shown = script.filter(([m]) => start + m * 60000 <= Date.now());
    const honey = [[1, 'turn', 'Turn 3 starts: reads your note #40'], [1.3, 'do', 'Reads state/roster.json'],
      [1.6, 'say', 'Demo: all notes are handled; nothing is stuck.'], [2, 'end', 'Turn 12 ended']];
    return { updated: new Date().toISOString().slice(0, 19) + 'Z', agents: {
      oyster: { turn: 4, working: shown.length < script.length, steps: shown.map(([m, k, x]) => ({ t: at(m), k, x })) },
      'honey-fungus': { turn: 12, working: false, steps: honey.map(([m, k, x]) => ({ t: at(m), k, x })) },
    } };
  }

  /** A made-up cloud builder's steps (D147) and its test run, which counts up (D148). */
  async readCloudFeeds(ids) {
    const at = (s) => new Date(this.opened + s * 1000).toISOString().slice(0, 19) + 'Z';
    const script = [[-200, 'turn', 'Turn 2 starts: go on with your card'], [-190, 'do', 'Reads docs/M34_PLAN.md'],
      [-60, 'say', 'Demo: the Linux build is ready. I run the sound tests now.'], [-50, 'do', 'Run the sound tests (in the background)'],
      [-45, 'test', 'Test run (audio, library) on 1a2b3c4d: testing · 40 of 640 tests passed · 0 failed · 4 at a time'],
      [15, 'bg', 'The sound tests ended: all passed'], [25, 'say', 'Demo: all passed here, so I push this part.'], [35, 'do', 'Push the part']];
    const steps = script.filter(([s]) => this.opened + s * 1000 <= Date.now()).map(([s, k, x]) => ({ t: at(s), k, x }));
    const now = (Date.now() - this.opened) / 1000;
    const done = Math.min(640, 400 + Math.floor(now) * 4);
    const group = (name, from, total) => ({ name, total, passed: Math.max(0, Math.min(total, done - from)), failed: 0 });
    const check = { check: 'tests', scope: 'audio, library', commit: '1a2b3c4d', folder: 'pixel', started: at(-50), updated: at(now), seen: at(now),
      round: 1, stage: 'tests', stages: ['tests'], exit: done === 640 ? 0 : null, eta_min: done < 640 ? 1 : null,
      tests: { total: 640, passed: done, failed: [], jobs: 4, groups: [group('audio', 0, 380), group('library', 380, 260)] } };
    for (const id of ids) World.cloudFeeds = { ...World.cloudFeeds, [id]: { updated: at(now), turn: 2, working: true, steps, check } };
    return true;
  }

  /** The demo's read marks live in this visit only (one device). */
  async readMarks() { return this.marks || null; }

  async writeMarks(body) {
    this.marks = { number: 1, body, updated: new Date().toISOString() };
    return this.marks;
  }

  async sendNote(title, body, labels = []) {
    await this.notes();
    const number = Math.max(0, ...this.noteList.map((n) => n.number)) + 1;
    const url = 'https://example.com/demo-note';
    this.noteList.unshift({ number, title, body, state: 'open', url, created: new Date(), closed: null, labels, replies: [] });
    return { number, url, labels, demo: true };
  }

  async closeNote(number) {
    const n = this.noteList.find((x) => x.number === number);
    if (n) n.state = 'closed';
  }

  async archiveNote(number, on) {
    await this.notes();
    const n = this.noteList.find((x) => x.number === number);
    if (!n) return;
    n.labels = (n.labels || []).filter((l) => l !== ARCHIVED).concat(on ? [ARCHIVED] : []);
    if (on) n.state = 'closed';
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

/** A question its own mushroom closed (D84): the "Answer:" line of its print says "settled: <why>". */
function isSettled(item) {
  return /^settled:\s*\S/i.test((item.parts && item.parts.Answer) || '');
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
  for (const b of labelled(lines.slice(1), ['What', 'Read', 'Done when', 'Links', 'Wait for', 'Print', 'Made', 'After', 'Touches', 'Dropped'])) parts[b.label] = b.text;
  const st = m[4].match(/^taken \(([a-z0-9-]+)\)$/);
  const made = parts.Made ? new Date(parts.Made.trim().replace(/Z$/, ':00Z')) : null;
  const list = (t) => (t || '').split(',').map((x) => x.trim()).filter(Boolean);
  return { id: m[1], for: m[2], from: m[3], state: st ? 'taken' : m[4], takenBy: st ? st[1] : null, parts, path,
    made: made && !Number.isNaN(made.getTime()) ? made : null, after: list(parts.After), touches: list(parts.Touches) };
}

/** The builder of a speed card's milestone (D106), as in tools/card.py: build-pixel-m16's `for:` for
 *  speed-pixel-m16-voxels, the longest milestone name with a build card first; '' if none. */
function cardBuilder(id, cards) {
  const m = id.match(/^speed-(pixel|game-research)-(.+)$/);
  if (!m) return '';
  const parts = m[2].split('-');
  for (let n = parts.length; n > 0; n--) {
    const build = cards.find((x) => x.id === `build-${m[1]}-${parts.slice(0, n).join('-')}`);
    if (build) return build.for;
  }
  return '';
}

/** The After cards of a card that are not done yet (a card that no longer exists counts as done; D47). Hat thrower's
 *  cards also come after every unfinished review and fix card of the same repo (D56), only its own milestone
 *  builder's (D106: fix cards for it, review cards from it), and of the fix cards only must-fix ones (D109), as in
 *  tools/card.py. */
function cardUnmet(c, cards) {
  const after = [...(c.after || [])];
  const repo = (`-${c.id}-`.match(/-(pixel|game-research)-/) || [])[1];
  if (c.for.replace(/-\d+$/, '') === 'hat-thrower' && repo) {
    const who = cardBuilder(c.id, cards);
    for (const x of cards) {
      if (!new RegExp(`^(review|fix)-${repo}-`).test(x.id) || after.includes(x.id)) continue;
      if (who && (x.id.startsWith('fix-') ? x.for : x.from) !== who) continue;
      if (x.id.startsWith('fix-') && !/^must fix/i.test((x.parts.What || '').trim())) continue; // D109: should-fix does not hold it
      after.push(x.id);
    }
  }
  return after.filter((a) => cards.some((x) => x.id === a && x.state !== 'done' && x.state !== 'dropped'));
}

/** The order to do cards in (D47), the same as tools/card.py's rank: ready before waiting (an unfinished After card
 *  or a Wait for line), then must-fix cards, review cards, other fix cards, the rest; oldest first within each. */
function cardRank(c, cards) {
  const waiting = cardUnmet(c, cards).length || c.parts['Wait for'] ? 1 : 0;
  const must = /^must fix/i.test((c.parts.What || '').trim());
  const kind = c.id.startsWith('fix-') && must ? 0 : c.id.startsWith('review-') ? 1 : c.id.startsWith('fix-') ? 2 : 3;
  return [waiting, kind, c.made ? c.made.getTime() : Infinity, c.id];
}
function byRank(cards) {
  return (a, b) => {
    const x = cardRank(a, cards);
    const y = cardRank(b, cards);
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
    return 0;
  };
}

/** Other mushrooms' taken cards that change the same pixel modules as this one (both Touches lines, D47). */
function cardOverlaps(c, cards) {
  return cards.filter((x) => x.id !== c.id && x.state === 'taken' && x.takenBy && x.takenBy !== c.takenBy &&
    (x.touches || []).some((m) => (c.touches || []).includes(m)))
    .map((x) => ({ card: x, modules: x.touches.filter((m) => c.touches.includes(m)) }));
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
  // Lion's mane's weekly reports and Fly agaric's weekly reviews, every week, not only the last days: their windows
  // list them all (D82).
  const weeklyFiles = pick(/^prints\/\d{4}-\d{2}-\d{2}\/(lions-mane-weekly-|fly-agaric-workflow-).+\.md$/).filter((f) => !printFiles.includes(f));
  const briefFile = pick(/^briefs\/\d{4}-\d{2}-\d{2}\.md$/).sort(byName).pop();
  const rosterFile = pick(/^state\/roster\.json$/)[0];
  const macFile = pick(/^state\/mac\.json$/)[0]; // the Mac lock (D45), written by tools/mac.py
  const starFile = pick(/^state\/roadmap\.json$/)[0]; // the order of the next tasks and today in brief (D54), tools/stars.py
  const progressFiles = pick(/^state\/progress\/[^/]+\.json$/); // the progress bars (D61), tools/progress.py
  const linksFile = pick(/^state\/links\.json$/)[0]; // the owner's links, e.g. the Game research app's address
  const usageFile = pick(/^state\/usage\.json$/)[0]; // what capped jobs used (D78), written by tools/local.py
  const milestonesFile = pick(/^state\/milestones\.json$/)[0]; // pixel's milestones (D81), tools/milestones.py
  const kitFiles = pick(/^kits\/[^/]+\/(kit|icons)\.json$/); // the generated UI kits (D115), tools/kit.py; the pictures load when shown
  const ideaFiles = pick(/^ideas\/[^/]+\/card\.json$/); // the game ideas (D133), tools/idea.py; a whole idea loads when opened
  const localFiles = pick(/^state\/local\/[^/]+\.json$/); // local mode (D71), written by tools/local.py on the Mac
  const testFiles = pick(/^state\/mactests\/[^/]+\.json$/).sort((a, b) => (a.path < b.path ? 1 : -1)); // tests cloud builders ask the Mac for (D146)

  const files = [...eventFiles, ...printFiles, ...cardFiles, ...(briefFile ? [briefFile] : []), ...(rosterFile ? [rosterFile] : []),
    ...(macFile ? [macFile] : []), ...(starFile ? [starFile] : []), ...progressFiles, ...testFiles, ...weeklyFiles, ...(linksFile ? [linksFile] : []), ...(usageFile ? [usageFile] : []), ...(milestonesFile ? [milestonesFile] : []), ...kitFiles, ...ideaFiles, ...localFiles];
  if (source.prune) source.prune(files); // before reading, so the new versions have room
  const texts = await mapLimit(files, 6, (f) => source.text(f));
  const content = new Map(files.map((f, i) => [f.path, texts[i]]));

  const events = eventFiles.flatMap((f) => parseEvents(content.get(f.path))).sort((a, b) => a.date - b.date);
  const prints = printFiles.map((f) => parsePrint(content.get(f.path), f.path)).filter(Boolean).sort((a, b) => a.end - b.end);
  const cards = cardFiles.map((f) => parseCard(content.get(f.path), f.path)).filter(Boolean);
  const olderWeeklies = weeklyFiles.map((f) => parsePrint(content.get(f.path), f.path)).filter(Boolean);
  const brief = briefFile ? parseBrief(content.get(briefFile.path), briefFile.path) : null;
  let roster = { models: {}, sessions: {} };
  try { if (rosterFile) roster = JSON.parse(content.get(rosterFile.path)); } catch { /* tools/check.py reports it */ }
  let mac = null;
  try { if (macFile) mac = JSON.parse(content.get(macFile.path)); } catch { /* tools/check.py reports it */ }
  let roadmap = null;
  try { if (starFile) roadmap = JSON.parse(content.get(starFile.path)); } catch { /* tools/check.py reports it */ }
  let usage = { jobs: {} };
  try { if (usageFile) usage = JSON.parse(content.get(usageFile.path)) || usage; } catch { /* tools/check.py reports it */ }
  let milestones = null;
  try { if (milestonesFile) milestones = JSON.parse(content.get(milestonesFile.path)); } catch { /* tools/check.py reports it */ }
  let links = {};
  try { if (linksFile) links = JSON.parse(content.get(linksFile.path)) || {}; } catch { /* shown without it */ }
  const progress = {};
  for (const f of progressFiles) {
    try { const p = JSON.parse(content.get(f.path)); if (p && p.card && Array.isArray(p.steps)) progress[p.card] = p; } catch { /* tools/check.py reports it */ }
  }
  const local = { mode: 'local', since: '', checked: '', agents: {} };
  for (const f of localFiles) {
    try {
      const x = JSON.parse(content.get(f.path));
      if (f.path.endsWith('/mode.json')) Object.assign(local, { since: x.since, checked: x.checked || '' });
      else if (f.path.endsWith('/power.json')) local.power = x; // the Mac asleep or awake (tools/sleepwatch.py, D86)
      else if (f.path.endsWith('/autostart.json')) local.autostart = x; // the overnight switch (tools/local.py, D108)
      else if (x && x.agent) local.agents[x.agent] = x;
    } catch { /* tools/check.py reports it */ }
  }
  const macTests = [];
  for (const f of testFiles) {
    try { const x = JSON.parse(content.get(f.path)); if (x && x.id && x.agent) macTests.push(x); } catch { /* tools/check.py reports it */ }
  }
  local.tests = macTests;
  // The mushrooms run on the Mac (D74), the builders in the cloud (D146): its session is the one in state/local/<agent>.json that has not ended. The
  // roster keeps only the models (D77); the lookout (D52) and its state/sessions.json are retired.
  local.list = Object.keys(local.agents).filter((a) => local.agents[a].state !== 'ended');
  pauseWhileAsleep(local);
  roster.sessions = {};
  for (const a of local.list) {
    const x = local.agents[a];
    roster.sessions[a] = { local: true, task: x.card || '', started: x.since, model: (roster.models || {})[a.replace(/-\d+$/, '')] || '' };
  }
  // Notes need "Issues" on the token; without it the rest of the page still works.
  let notes = [];
  let notesError = '';
  let notesFailed = false;
  try { notes = (await source.notes()).map(parseNote); } catch (err) { notesError = err.message; notesFailed = true; }
  let olderNotes = notesFailed ? [] : (source.olderNotes || []).map(parseNote);
  // Notes that could not be read (the owner, 2026-12-18: "sometimes when I open the app it shows all the notification
  // and the spores show all the need you we ever had; only after reload they disappear"): the notes hold the answers,
  // so without them every question ever asked looked open. Keep the notes of the last load instead; with none yet,
  // the questions are left out until the notes are read (collectNeeds), and run() tries again in a few seconds.
  const before = World.data;
  if (notesFailed && before && before.notes && !before.notesFailed) {
    notes = before.notes;
    olderNotes = before.olderNotes || [];
    notesError = '';
  }
  const isTalk = (n) => !['transcript', 'picture'].includes(n.fields.kind); // the parts of what was pasted (ideas.js, pictures.js)
  const transcripts = new Map([...notes, ...(source.transcripts || []).map(parseNote)].filter((n) => !isTalk(n)).map((n) => [n.number, n]));
  if (notesFailed && before && before.transcripts) for (const [k, n] of before.transcripts) transcripts.set(k, n);
  notes = notes.filter(isTalk);
  return { kits: kitsFrom(tree, content), ideas: ideasFrom(tree, content), transcripts, events, prints, cards, brief, roster, mac, roadmap, progress, olderWeeklies, links, usage, milestones, notes, olderNotes,
    notesError, notesFailed: notesFailed && !notes.length, notesRetry: notesFailed, local };
}


// ------------------------------------------------------------------ notes (the owner's messages to the agents)

// A note is a GitHub issue: the title says it in words, the body carries the fields Honey fungus reads.
// Fields: kind (start | answer | message | model), agent, then per kind task, model, question, choice; text last.
const NOTE_HEAD = '<!-- A note from the Mycelium website. Honey fungus reads the fields below (agents/honey-fungus.md). -->';

const TRANSCRIPT = /^<!--[^\n]*-->\r?\nkind: (?:transcript|picture)\r?\n/; // kind is a note's first field

function noteBody(fields) {
  const lines = [NOTE_HEAD];
  for (const [k, v] of Object.entries(fields)) if (k !== 'text' && v) lines.push(`${k}: ${String(v).replace(/\s+/g, ' ')}`);
  lines.push(`text: ${(fields.text || '').trim()}`);
  return lines.join('\n');
}

function parseNote(n) {
  const fields = {};
  const lines = n.body.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^([a-z]+): ?(.*)$/);
    if (!m) continue;
    if (m[1] === 'text') { fields.text = [m[2], ...lines.slice(i + 1)].join('\n').trim(); break; }
    fields[m[1]] = m[2].trim();
  }
  return { ...n, labels: n.labels || [], fields };
}

/** Whom a conversation is with: Honey fungus for help and model notes and its own, otherwise the mushroom it is for.
 *  A note for a mushroom goes straight into its mailbox (D40); Honey fungus passes on only one without the label. */
function handler(fields, labels) {
  const agent = fields.agent || 'honey-fungus';
  // Help with a question goes to the mushroom that asked it (D77); Start notes are the Mac runner's.
  if (['model', 'start'].includes(fields.kind) || agentInfo(agent).id === 'honey-fungus') return 'honey-fungus';
  // D62, D70: the owner's answer to a proposal for pixel (a proposals print, Lion's mane's now) goes to Honey fungus, who
  // carries it out, unless that mushroom still runs (then its mailbox, label `waiting`). A sent note says which by its
  // label; a new one by the roster. Every other note goes to the mushroom it is for; one that does not run is started
  // for it by the Mac (D76; until then answers to Fly agaric went to Honey fungus too, and the owner found it confusing).
  const toCarry = fields.kind === 'answer' && /-proposals-/.test(fields.source || '');
  if (toCarry) {
    const toHoney = labels ? !labels.includes('waiting') : !(World.data && liveSessions(World.data)[agent]);
    if (toHoney) return 'honey-fungus';
  }
  return agent;
}

/** Notes the website puts straight into a mushroom's mailbox (label `waiting`), so the mushroom's own watcher reads
 *  them without Honey fungus passing them on (D40): answers, messages (Go on is one) and replies to a mushroom. */
function direct(fields) {
  return ['answer', 'message', 'reply', 'help'].includes(fields.kind) && handler(fields) !== 'honey-fungus';
}

function noteTitle(fields, words) {
  return `${NOTE_PREFIX}${words}`;
}

/** Are notes picked up? The Mac runner listens for them and starts the mushroom a note is for, Honey fungus too (D77):
 *  it checks in every 30 minutes; 75 minutes without means the Mac is off, asleep or the runner stopped. */
function honeyAwake(data) {
  const asleep = macAsleep(data);
  if (asleep) {
    const p = ((data.local.power || {}).paused || []).map(agentLabel);
    const who = p.length > 1 ? `${p.slice(0, -1).join(', ')} and ${p[p.length - 1]} pause and go on by themselves when it wakes`
      : p.length ? `${p[0]} pauses and goes on by itself when it wakes` : 'nothing was running';
    return { awake: false, text: `The Mac sleeps since ${lockTime(asleep)}: ${who}; notes wait until then.` };
  }
  const m = modeState(data);
  if (m.alive) return { awake: true };
  return { awake: false, text: Number.isNaN(m.checked) ? 'The Mac runner has not checked in yet: notes wait until it runs (setup/local.md).'
    : `The Mac has not checked in since ${lockTime(m.checked)}: notes wait until it is back (on, awake and unlocked).` };
}

function showAsleep(data, demo) {
  const h = demo ? { awake: true } : honeyAwake(data);
  $('asleep').hidden = h.awake;
  if (!h.awake) $('asleep-text').textContent = h.text;
}

/** Notes are picked up: the Mac runner runs (D77; Honey fungus is started for its notes). */
function listening() {
  const d = typeof World !== 'undefined' ? World.data : null;
  return Boolean(d && honeyAwake(d).awake);
}

function noteState(n) {
  if (n.state !== 'open') return { icon: '✓', word: 'Handled', cls: 'st-done' };
  const world = typeof World !== 'undefined' ? World.data : null;
  if (macAsleep(world)) return { icon: '☾', word: 'Waiting: the Mac sleeps; it is picked up when the Mac wakes', cls: 'st-work' };
  if ((n.labels || []).includes('waiting')) {
    const who = handler(n.fields || {}, n.labels);
    if (stuck(n)) return { icon: '⚠', word: `${agentLabel(who)} has not picked it up`, cls: 'st-needs' };
    if (Date.now() - n.created >= STUCK_MINUTES * 60000 && mailboxBusy(who)) {
      return { icon: '⏳', word: `${agentLabel(who)} is busy: it reads it at its next pause`, cls: 'st-work' };
    }
    const d = typeof World !== 'undefined' ? World.data : null;
    if (d && d.roster && !liveSessions(d)[who]) {
      return { icon: '⏳', word: `In ${agentLabel(who)}'s mailbox: the Mac starts ${agentLabel(who)} for it`, cls: 'st-work' };
    }
    return { icon: '⏳', word: `Waiting for ${agentLabel(who)}`, cls: 'st-work' };
  }
  // A Start is the Mac runner's (D74): it starts the mushroom within a minute, or says why not.
  if ((n.fields || {}).kind === 'start') return { icon: '⏳', word: 'Waiting for the Mac to start it', cls: 'st-work' };
  if ((n.fields || {}).kind === 'stop') return { icon: '⏳', word: 'Waiting for the Mac to stop it', cls: 'st-work' };
  if (['kit', 'idea'].includes((n.fields || {}).kind)) return { icon: '⏳', word: 'Waiting for the Mac to do it', cls: 'st-work' };
  if ((n.fields || {}).kind === 'autostart') return { icon: '⏳', word: 'Waiting for the Mac to switch it', cls: 'st-work' };
  return { icon: '⏳', word: 'Waiting for Honey fungus', cls: 'st-work' };
}

/** A note in a running mushroom's mailbox for more than 5 minutes while it is not in a turn: the runner's watcher
 *  shows it a note within seconds (D74), so the runner on the Mac has probably stopped. */
const STUCK_MINUTES = 5;
function stuck(n) {
  if (n.state !== 'open' || !(n.labels || []).includes('waiting')) return null;
  const who = handler(n.fields || {}, n.labels);
  const data = typeof World !== 'undefined' ? World.data : null;
  if (macAsleep(data)) return null; // asleep, not stuck (D86)
  const session = data && data.roster && data.roster.sessions ? data.roster.sessions[who] : null;
  if (!session) return null;
  // In a turn (2026-12-13: Turkey tail ran a 20-minute test batch and showed as asleep): it reads its mailbox when the
  // turn ends.
  if (mailboxBusy(who)) return null;
  if (Date.now() - n.created < STUCK_MINUTES * 60000) return null;
  return session;
}

/** Local mode (D71): the mushroom runs as a local session on the Mac (tools/local.py), not in the cloud. Its state
 *  ({state, since, card, turns, doing}) while local mode is on and it has not ended, else null. */
function localRun(who, data) {
  const l = data && data.local;
  if (!l || !(l.list || []).includes(who)) return null;
  const a = l.agents[who];
  return a && a.state !== 'ended' ? a : null;
}

/** Where a mushroom's session runs, in words (D146): the builders in the cloud, the others on the Mac. */
function placeOf(loc) {
  return loc && loc.where === 'cloud' ? { icon: '☁️', text: 'in the cloud' } : { icon: '💻', text: 'on the Mac' };
}

/** The mushrooms whose live steps come from the cloud (D147): their last session ran there. all: also one that ended. */
function cloudOnes(data, all = false) {
  const agents = (data && data.local && data.local.agents) || {};
  return Object.keys(agents).filter((a) => agents[a].where === 'cloud' && (all || agents[a].state !== 'ended'));
}

/** The button to a cloud builder's session on claude.ai, where you see everything and can write to it; null for one on the Mac. */
function sessionLink(loc) {
  if (!loc || loc.where !== 'cloud' || !/^https:\/\/claude\.ai\/code\/[A-Za-z0-9_]+$/.test(loc.url || '')) return null;
  return pill(loc.url, '☁', 'Open its session', 'session');
}

/** Cloud or local mode (D71, D72): the mode now, since when, which mushrooms run locally, and a switch the owner
 *  sent from the Mother Tree that the Mac has not finished yet (its newest `kind: mode` note). */
function modeState(data) {
  const l = (data && data.local) || { since: '', checked: '', agents: {} };
  const checked = l.checked ? utc(l.checked) : NaN;
  // The runner checks in every 30 minutes (D74): after 75 minutes without, the Mac is off, asleep or the runner stopped.
  const alive = !Number.isNaN(checked) && Date.now() - checked < RUNNER_STALE_MINUTES * 60000;
  // Start notes the runner has not picked up yet.
  const starts = ((data && data.notes) || []).filter((n) => n.state === 'open' && (n.fields || {}).kind === 'start');
  return { mode: 'local', checked, alive, list: l.list || [], agents: l.agents || {}, starts };
}
const RUNNER_STALE_MINUTES = 75;

/** The Mac said it goes to sleep (tools/sleepwatch.py, D86): since when (ms), else 0. A power cut gives no notice:
 *  then only the runner's missing check-in shows it. */
function macAsleep(data) {
  const p = data && data.local && data.local.power;
  if (!p || p.state !== 'asleep') return 0;
  const t = utc(p.since);
  return Number.isNaN(t) ? 0 : t;
}

/** The Mac sleeps (D86): its sessions are frozen until it wakes, so a "working" one is shown as paused. */
function pauseWhileAsleep(local) {
  const asleep = macAsleep({ local });
  if (!asleep) return;
  for (const a of local.list || []) {
    if (local.agents[a].where === 'cloud') continue; // the cloud does not sleep with the Mac (D146)
    if (['working', 'starting'].includes(local.agents[a].state)) {
      local.agents[a] = { ...local.agents[a], state: 'idle', doing: `paused: the Mac sleeps since ${lockTime(asleep)}; goes on when it wakes` };
    }
  }
}

/** The Mac's last sleep, in words ("20:14–21:40 (1 h 26 min)"), or an empty string. */
function lastSleep(data) {
  const s = (data && data.local && data.local.power && data.local.power.slept) || null;
  if (!s) return '';
  const a = utc(s.from), b = utc(s.to);
  if (Number.isNaN(a) || Number.isNaN(b)) return '';
  const m = Math.max(1, Math.round((b - a) / 60000));
  return `${lockTime(a)}–${lockTime(b)} (${m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`})`;
}

/** It is in a turn on the Mac (a long command, such as a test batch, may run): it reads its mailbox when the turn ends. */
function mailboxBusy(who) {
  const data = typeof World !== 'undefined' ? World.data : null;
  const loc = localRun(who, data);
  return Boolean(loc && (loc.state === 'working' || loc.state === 'starting'));
}

/** A note not picked up: what to check. */
function wakeHint(session, who) {
  return el('div', { class: 'wake' },
    el('p', {}, el('strong', { text: `${agentLabel(who)} has not picked this note up. ` }),
      'Its watcher on the Mac shows it a note within seconds, so the runner there has probably stopped: the Mother Tree ' +
      'shows whether it runs. Check that the Mac is on, awake and unlocked (setup/local.md).'));
}

let sendNote = async () => { throw new Error('Not connected.'); };
let archiveNote = async () => { throw new Error('Not connected.'); };

/** A Send button that asks for a second tap, so a stray tap never starts a session.
 *  on: start() as soon as it is sent off, then sent(reply) or failed(error). */
function sendButton(label, collect, on = {}) {
  const btn = el('button', { type: 'button', class: 'send', text: label });
  const status = el('span', { class: 'sent', role: 'status' });
  let armed = null;
  btn.addEventListener('click', async () => {
    let note;
    try { note = collect(); } catch (err) { status.textContent = err.message; return; }
    if (!armed) {
      btn.textContent = 'Tap again to confirm';
      btn.classList.add('armed');
      armed = setTimeout(() => { armed = null; btn.textContent = label; btn.classList.remove('armed'); }, 5000);
      return;
    }
    clearTimeout(armed);
    armed = null;
    btn.disabled = true;
    btn.textContent = 'Sending…';
    if (on.start) on.start();
    try {
      const mailbox = direct(note.fields);
      // A Start goes to the runner on the Mac (D74): the label `mode` keeps Honey fungus away from it.
      const toMac = ['start', 'stop', 'autostart', 'kit', 'idea'].includes(note.fields.kind);
      const r = await sendNote(note.title, noteBody(note.fields), toMac ? ['mode'] : mailbox ? ['waiting'] : []);
      if (on.sent) on.sent(r);
      const who = handler(note.fields);
      const running = World.data && World.data.roster && (World.data.roster.sessions || {})[who];
      showBanner(r.demo ? 'Demo: the note is shown in the Spores under "From you", but nothing was sent.'
        : toMac
          ? note.fields.kind === 'idea'
            ? `Note #${r.number}: the Mac does it within about a minute.`
          : note.fields.kind === 'kit'
            ? `Note #${r.number}: the Mac ${note.fields.what}s the kit for good within about a minute.`
          : note.fields.kind === 'autostart'
            ? `Sent as note #${r.number} to the Mac: it switches autostart ${note.fields.what} for ${autoName(note.fields.agent)} within about 30 seconds. The note shows how it went.`
          : note.fields.kind === 'stop'
            ? `Sent as note #${r.number} to the Mac: it ${note.fields.what === 'end' ? 'ends' : 'interrupts'} ${agentLabel(note.fields.agent)} within about 30 seconds. The note shows how it went.`
            : `Sent as note #${r.number} to the Mac: it starts ${agentLabel(note.fields.agent)} there within about a minute. The note shows how it went.`
        : mailbox && (r.labels || []).includes('waiting')
          ? running
            ? `Sent as note #${r.number} into ${agentLabel(who)}'s mailbox: it reads it within about a minute; the note shows "Handled" when it is done.`
            : `Sent as note #${r.number} into ${agentLabel(who)}'s mailbox. ${agentLabel(who)} is not running: the Mac starts it for this note within about a minute (D76).`
        : listening()
          ? `Sent as note #${r.number}. The Mac starts Honey fungus for it within about a minute; the note shows "Handled" when it is done.`
          : `Sent as note #${r.number}, but the Mac is not answering right now: Honey fungus reads it once the Mac is back.`, 'info');
      btn.textContent = 'Sent ✓';
      // What was sent no longer counts as typing, so the page redraws with news while this window stays open.
      for (const t of document.querySelectorAll('#dlg textarea')) t.dataset.sent = t.value;
      for (const o of document.querySelectorAll('#dlg .opt[aria-pressed="true"]')) o.dataset.sent = '1';
      status.textContent = r.demo ? '' : `Note #${r.number}`;
      // Veiled lady's window: the chat beside the button shows what was sent at once, unless you write there.
      run(true).then(() => { if (document.querySelector('.studio') && !busyTyping()) refreshOpenWindow(); });
    } catch (err) {
      if (on.failed) on.failed(err);
      status.textContent = err.message;
      btn.disabled = false;
      btn.textContent = label;
      btn.classList.remove('armed');
    }
  });
  return el('div', { class: 'row' }, btn, status);
}

function modelSelect(current) {
  const s = el('select', { 'aria-label': 'Model' });
  for (const m of MODELS) {
    const o = el('option', { value: m.id, text: m.name });
    if (m.id === current) o.selected = true;
    s.append(o);
  }
  return s;
}

function textBox(placeholder) {
  return el('textarea', { rows: '3', placeholder, 'aria-label': placeholder });
}

function optionLetters(options) {
  return [...new Set([...(options || '').matchAll(/(?:^|[\s(])([A-H])\.\s/g)].map((m) => m[1]))];
}

/** Every question the owner answered, with its answer note. One note can answer several questions at once
 *  (question "all", D30): its text has one block per question, "### <question>", then "choice:" and "text:". */
function answeredQuestions(notes, keepArchived = true) {
  const map = new Map();
  for (const n of notes || []) {
    if (n.fields.kind !== 'answer' || (!keepArchived && isArchived(n))) continue;
    if (n.fields.question === 'all') {
      for (const b of bundleBlocks(n.fields.text || '')) map.set(b.question, { note: n, choice: b.choice });
    } else {
      map.set(n.fields.question, { note: n, choice: n.fields.choice });
    }
  }
  return map;
}

/** The blocks of a bundle: "### <question>" then its lines; "choice: X" and "text: …" when there. */
function bundleBlocks(text) {
  const out = [];
  for (const part of text.split(/^### /m).slice(1)) {
    const nl = part.indexOf('\n');
    const question = (nl < 0 ? part : part.slice(0, nl)).trim();
    const rest = nl < 0 ? '' : part.slice(nl + 1);
    const c = rest.match(/^\s*choice:\s*([A-H])?\s*$/m);
    const t = rest.match(/^\s*text:[ \t]*([\s\S]*)$/m);
    if (question) out.push({ question, choice: c && c[1] ? c[1] : '', text: t ? t[1].trim() : rest.trim() });
  }
  return out;
}

/** Does a bundle's heading name this letter? The same words, or the same number ("3." / "3)"). */
function sameQuestion(heading, question) {
  const norm = (x) => x.replace(/[*`]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  if (norm(heading) === norm(question)) return true;
  const num = (x) => (x.match(/^\s*(\d+)[.)]/) || [])[1];
  return Boolean(num(heading)) && num(heading) === num(question);
}

/** The options of a letter, "A. title - detail" each, in order A, B, C…; a letter out of order stays in the text. */
function parseOptions(text) {
  const flat = (text || '').replace(/\s*\n\s*/g, ' ').trim();
  const out = [];
  let want = 'A';
  let at = -1;
  const re = /(?:^|\s)([A-H])\.\s+/g;
  let m;
  const starts = [];
  while ((m = re.exec(flat))) {
    if (m[1] !== want) continue;
    starts.push({ letter: m[1], from: m.index, body: m.index + m[0].length });
    want = String.fromCharCode(want.charCodeAt(0) + 1);
  }
  for (let i = 0; i < starts.length; i++) {
    at = i + 1 < starts.length ? starts[i + 1].from : flat.length;
    const body = flat.slice(starts[i].body, at).trim();
    const cut = body.search(/\s[-–—]\s/);
    out.push({ letter: starts[i].letter, title: cut > 0 ? body.slice(0, cut) : body, detail: cut > 0 ? body.slice(cut + 3).trim() : '' });
  }
  return out;
}

/** The agent's pick: "A: because …" gives { letter: 'A', why: 'because …' }. */
function parsePick(text) {
  const m = (text || '').replace(/\s*\n\s*/g, ' ').match(/^\s*([A-H])\b\s*[:.,)\-–]?\s*(.*)$/);
  return m ? { letter: m[1], why: m[2] } : null;
}

/** How to answer one letter: each option is a row to tap (the agent's suggestion is marked), your own words behind a
 *  fold, and Send (a letter alone) or nothing (in a question list, where "Send all answers" sends them together). */
function answerForm(item, target, notes, inGroup = false) {
  const box = el('div', { class: 'answer' });
  const had = answeredQuestions(notes, false).get(item.question);
  const mine = had ? { ...had.note, fields: { ...had.note.fields, choice: had.choice } } : null;
  if (mine) {
    const st = noteState(mine);
    box.append(el('p', { class: 'answered' }, el('span', { class: `badge ${st.cls}`, text: `${st.icon} ${st.word}` }),
      ` You answered ${mine.fields.choice || 'in words'} · ${ago(mine.created)} `, safeLink(mine.url, '↗')));
  }
  let opts = parseOptions(item.parts.Options);
  const plain = !opts.length && item.parts.Options;
  if (!opts.length) opts = optionLetters(item.parts.Options).map((l) => ({ letter: l, title: `Option ${l}`, detail: '' }));
  const pick = parsePick(item.parts.Pick);
  let choice = '';
  const list = el('div', { class: 'opts', role: 'group', 'aria-label': 'Your answer' });
  const rows = [];
  const changed = () => { if (box.onChange) box.onChange(choice, words.value.trim()); };
  const choose = (l) => {
    choice = l;
    for (const r of rows) { r.setAttribute('aria-pressed', String(r.dataset.letter === choice)); delete r.dataset.sent; }
    changed();
  };
  for (const o of opts) {
    const suggested = pick && pick.letter === o.letter;
    const row = el('button', { type: 'button', class: `opt${suggested ? ' suggested' : ''}`, 'aria-pressed': 'false', 'data-letter': o.letter },
      el('span', { class: 'opt-letter', text: o.letter }),
      el('span', { class: 'opt-text' },
        suggested ? el('span', { class: 'opt-tag', text: `★ ${agentLabel(target)} suggests this` }) : null,
        el('span', { class: 'opt-title' }, rich(o.title)),
        o.detail ? el('span', { class: 'opt-detail' }, rich(o.detail)) : null));
    row.addEventListener('click', () => choose(choice === o.letter ? '' : o.letter));
    rows.push(row);
    list.append(row);
  }
  const words = textBox(opts.length ? 'Anything to add? (optional)' : 'Your answer');
  words.addEventListener('input', changed);
  const form = el('div', { class: 'form' });
  if (plain) form.append(el('p', { class: 'pre options' }, rich(item.parts.Options)));
  if (opts.length) form.append(list);
  if (pick && pick.why) {
    form.append(el('p', { class: 'why-pick' }, el('strong', { text: `Why ${agentLabel(target)} suggests ${pick.letter}: ` }), rich(pick.why)));
  }
  const wordsFold = opts.length ? el('details', { class: 'words' }, el('summary', { text: 'Add your own words' }), words) : words;
  form.append(wordsFold);
  if (!inGroup) {
    form.append(sendButton('Send answer', () => {
      const text = words.value.trim();
      if (!choice && !text) throw new Error(opts.length ? 'Pick an option or write your answer.' : 'Write your answer.');
      const fields = { kind: 'answer', agent: target, question: item.question, choice, source: item.source, text };
      return { title: noteTitle(fields, `answer: ${choice || text.slice(0, 40)}`), fields };
    }));
  }
  const holder = mine ? el('details', {}, el('summary', { text: 'Change the answer' }), form) : form;
  box.append(holder);
  // A letter that no longer matters (the work moved on) is closed with an answer that says so.
  box.drop = sendButton('No longer needed', () => {
    const fields = { kind: 'answer', agent: target, question: item.question, choice: '', source: item.source,
      text: 'No answer needed any more: drop this question.' };
    return { title: noteTitle(fields, 'no longer needed'), fields };
  });
  box.drop.querySelector('button').classList.add('quiet', 'small');
  box.drop.querySelector('button').title = 'Already sorted, or it no longer matters: this closes the letter without an answer.';
  /** Fills the form with a ready answer (from Honey fungus's help) for the owner to change or send. */
  box.fill = (c, t) => {
    choose(opts.some((o) => o.letter === c) ? c : '');
    words.value = t || '';
    if (holder.tagName === 'DETAILS') holder.open = true;
    if (wordsFold.tagName === 'DETAILS' && words.value) wordsFold.open = true;
    changed();
  };
  /** What the owner picked and wrote, for "Send all answers". */
  box.read = () => ({ choice, text: words.value.trim() });
  box.question = item.question;
  return box;
}

/** Honey fungus's ready answer at the end of a help reply: "choice: B" and "text: …" after "**Ready answer:**". */
function readyAnswer(text) {
  const at = text.search(/\*\*Ready answer:?\*\*:?/);
  if (at < 0) return null;
  const tail = text.slice(at);
  const c = tail.match(/^\s*choice:\s*([A-H])?\s*$/m);
  const t = tail.match(/^\s*text:[ \t]*([\s\S]*)$/m);
  if (!c && !t) return null;
  return { choice: c && c[1] ? c[1] : '', text: t ? t[1].trim() : '' };
}

/** Help with a letter: ask the mushroom that asked to explain it and suggest an answer (D77; Honey fungus before);
 *  its replies show here, each with a button that puts its ready answer into the letter's form. Nothing counts as the
 *  answer until the owner sends it. */
function helpBox(item, target, notes, form) {
  const box = el('div', { class: 'help' });
  const asked = notes.filter((n) => n.fields.kind === 'help' && n.fields.question === item.question)
    .sort((a, b) => (a.created < b.created ? -1 : 1));
  for (const n of asked) {
    const st = threadState(n, notes);
    box.append(el('p', { class: 'head' }, el('span', { class: `badge ${st.cls}`, text: `${st.icon} ${st.word === 'Handled' ? 'Helped' : `${agentLabel(handler(n.fields))} is reading it`}` }),
      el('span', { class: 'when', text: ` · asked ${ago(n.created)} ` }), safeLink(n.url, `#${n.number}`)));
    box.append(conversation(n, notes, form));
  }
  const who = agentLabel(target);
  const words = textBox('What would you like to know? (optional)');
  const ask = el('div', { class: 'form' }, words, sendButton(`Ask ${who}`, () => ({
    title: `${NOTE_PREFIX}help with ${who}'s question: ${item.question.slice(0, 50)}`,
    fields: { kind: 'help', agent: target, about: target, question: item.question, source: item.source, text: words.value.trim() },
  })));
  box.append(el('details', { class: 'ask' }, el('summary', { text: asked.length ? `Ask ${who} again` : `Not sure? Ask ${who} to explain it` }),
    el('p', { class: 'hint', text: `${who} explains its own question here in plain words, with its advice and a ready answer (the Mac starts it if it is not running). It is not your answer: nothing counts until you send the answer below.` }),
    ask));
  return box;
}

/** The mushrooms that run now: on the Mac, each whose state has not ended (D74). */
function liveSessions(data) {
  const all = (data.roster && data.roster.sessions) || {};
  const live = {};
  for (const aid of ((data.local && data.local.list) || [])) {
    if (localRun(aid, data)) live[aid] = { ...(all[aid] || {}), local: true };
  }
  return live;
}

/** Oyster's architecture review (D78): the depths, as tools/local.py's ARCH_DEPTHS. */
const ARCH_DEPTHS = [
  { id: 'light', name: 'Light', what: 'one area', turns: 30 },
  { id: 'medium', name: 'Medium', what: '2 or 3 areas', turns: 80 },
  { id: 'deep', name: 'Deep', what: 'the whole map', turns: 150 },
];

/** Oyster's deep dive review (D114): one run over the whole codebase, no depth to pick (tools/local.py's ARCH_DEPTHS["dive"]). */
const DIVE = { id: 'dive', name: 'Deep dive', what: 'the whole codebase', turns: 400 };

/** A token count in short words: 1234 → "1.2 k", 2345678 → "2.3 M". */
function tokens(n) {
  return n >= 1e6 ? `${(n / 1e6).toFixed(1)} M` : n >= 1e3 ? `${Math.round(n / 1e3)} k` : String(n);
}

/** What the last runs at a depth used (state/usage.json, written by the runner), and the reminder to check the plan. */
function archEstimate(depthId, data) {
  const runs = ((data.usage && data.usage.jobs) || {})[`arch-${depthId}`] || [];
  const out = [];
  if (runs.length) {
    const r = runs[runs.length - 1];
    const avg = (k) => Math.round(runs.reduce((n, x) => n + (x[k] || 0), 0) / runs.length);
    out.push(el('strong', { text: 'Last time: ' }),
      `${berlinDay(new Date(utc(r.date)))}, ${modelName(r.model)}: ${r.turns} turns, ${tokens(r.output)} tokens written, ` +
      `${tokens(r.input + r.cache_write)} read new and ${tokens(r.cache_read)} read again from the cache.`);
    if (runs.length > 1) out.push(` Average of the last ${runs.length}: ${tokens(avg('output'))} written, ${tokens(avg('input') + avg('cache_write'))} new, ${tokens(avg('cache_read'))} from the cache.`);
  } else {
    out.push(el('strong', { text: 'No run at this depth yet: ' }), 'the first one gives the estimate for next time.');
  }
  out.push(' The page cannot see how much of your plan is left: check /usage in the Claude app before you start. ' +
    'If the turns run out, Oyster gets one short turn to write up what it found.');
  return out;
}

function startForm(id, data, cardId) {
  const info = agentInfo(id);
  const base = info.id;
  const self = base === 'honey-fungus';
  const sessions = liveSessions(data);
  const mine = (aid) => Boolean(aid) && agentInfo(aid).id === base;
  // A card a running session holds is not offered: a second session on it would collide. Open cards first.
  const busy = data.cards.filter((c) => c.state === 'taken' && mine(c.takenBy) && sessions[c.takenBy]);
  const jobs = [
    ...data.cards.filter((c) => c.state === 'open' && (c.for === id || mine(c.for))),
    ...data.cards.filter((c) => c.state === 'taken' && mine(c.takenBy) && !sessions[c.takenBy]),
  ];
  const job = el('select', { 'aria-label': 'Job' });
  // In the order to do them (D47), each with the Berlin date and time it was made (its "Made:" line, D33).
  jobs.sort(byRank(data.cards));
  for (const c of jobs) {
    const when = c.made ? ` · ${berlinDay(c.made)} ${clock(c.made)}` : '';
    const after = cardUnmet(c, data.cards);
    const note = c.state === 'taken' ? ' (go on with it)' : after.length ? ` (after ${after.join(', ')})` : c.parts['Wait for'] ? ' (waits)' : '';
    job.append(el('option', { value: c.id, text: `${c.id}${note}${when}` }));
  }
  // Oyster's architecture review (D78): optional, at a depth the owner picks; the runner caps its turns.
  if (base === 'oyster') job.append(el('option', { value: 'arch', text: 'Architecture review (optional)' }));
  if (base === 'oyster') job.append(el('option', { value: 'dive', text: 'Deep dive review (optional)' }));
  job.append(el('option', { value: 'new', text: 'Something else (write it below)' }));
  if (cardId && jobs.some((c) => c.id === cardId)) job.value = cardId;
  const model = modelSelect(data.roster.models[base]);
  const words = textBox('What to do, or anything to add (optional for a card)');
  const depth = el('select', { 'aria-label': 'Depth' },
    ...ARCH_DEPTHS.map((d) => el('option', { value: d.id, text: `${d.name} · ${d.what} · ${d.turns} turns` })));
  const estimate = el('p', { class: 'fine estimate' });
  const depthLabel = el('label', { text: 'Depth' });
  const archBox = el('div', { class: 'arch-box', hidden: '' }, depthLabel, depth, estimate);
  let archModelSet = false;
  const card = () => data.cards.find((c) => c.id === job.value) || null;
  /** Who starts: the card's holder, or the one it is for. A card meant for one numbered mushroom (Oyster's fix cards
   *  for Turkey tail 1) stays with it while it runs: the button then gives it the card (D46). Otherwise, if that one is
   *  already running, the next free number (Turkey tail 2 beside Turkey tail 1). */
  const free = () => { let n = 1; while (sessions[`${base}-${n}`]) n++; return `${base}-${n}`; };
  const who = () => {
    const c = card();
    const want = c ? (c.takenBy || c.for || id) : id;
    if (info.many && want === base) return free(); // a card for the kind ("for: turkey-tail"): the next free number
    if (!sessions[want] || self) return want;
    if (c && /-\d+$/.test(want)) return want;
    return info.many ? free() : want;
  };
  const waits = el('p', { class: 'fine waits' });
  // Already running (and not Honey fungus): the button gives it the job in its mailbox instead (D44). Every mushroom
  // runs on the Mac (D74): the runner there starts it.
  const runs = () => !self && Boolean(localRun(who(), data));
  const startLabel = () => job.value === 'arch' || job.value === 'dive' ? 'Start the review' : runs() ? `Give it to ${agentLabel(who())}` : `Start ${agentLabel(who())}`;
  const update = () => {
    const dive = job.value === 'dive';
    const arch = job.value === 'arch' || dive;
    archBox.hidden = !arch;
    depth.hidden = dive;
    depthLabel.hidden = dive;
    if (arch && !archModelSet) { model.value = 'claude-fable-5-2'; archModelSet = true; }
    if (arch) estimate.replaceChildren(...(dive ? [el('strong', { text: 'One run over the whole codebase, up to 400 turns: ' }), 'far more than a Deep architecture review. The result is one card for Turkey tail with everything to act on. '] : []), ...archEstimate(dive ? 'dive' : depth.value, data));
    words.placeholder = arch ? (dive ? 'Anything to look at first, or to add (optional)' : 'An area to look at, or anything to add (optional)') : 'What to do, or anything to add (optional for a card)';
    const c = card();
    waits.replaceChildren();
    if (c && c.parts['Wait for']) waits.append(el('strong', { text: 'Waits for: ' }), rich(c.parts['Wait for'].replace(/\s+/g, ' ')), ' Start it only once that is done.');
    const after = c ? cardUnmet(c, data.cards) : [];
    if (after.length) waits.append(el('span', {}, el('strong', { text: ' Comes after: ' }), `${after.join(', ')} (not done yet). Its mushroom refuses it until then.`));
    for (const o of c ? cardOverlaps(c, data.cards) : []) {
      waits.append(el('span', {}, el('strong', { text: ' Same code: ' }), `${agentLabel(o.card.takenBy)} works on ${o.card.id}, which also changes ${o.modules.join(', ')}. Both can run, but they may get in each other's way.`));
    }
    if (arch && runs()) waits.append(el('span', {}, el('strong', { text: ' Oyster is running on the Mac' }),
      ': the review caps Oyster\'s turns, so it needs a new session. If Oyster is resting with no card, the Mac ends that session and starts the review at once; if it is in a turn or holds a card, the review starts as soon as it is free (D87).'));
    else if (runs()) waits.append(el('span', {}, el('strong', { text: ` ${agentLabel(who())} is already running ${placeOf(localRun(who(), data)).text}` }),
      ': the button puts this job in its mailbox, and it takes it after the job it is on. The model stays the one it runs.'));
    else if (!self) waits.append(el('span', { text: who().startsWith('turkey-tail')
      ? ` The button starts ${agentLabel(who())} in the cloud (D146): the runner on the Mac picks it up within about 30 seconds; the Mac only runs its tests.`
      : ` The button starts ${agentLabel(who())} on the Mac: the runner there picks it up within about 30 seconds.` }));
    const b = send.querySelector('button');
    if (b && !b.classList.contains('armed') && !b.disabled) b.textContent = startLabel();
  };
  const send = sendButton(startLabel(), () => {
    const text = words.value.trim();
    if (job.value === 'new' && !text) throw new Error('Write what the job is.');
    if (job.value === 'arch' || job.value === 'dive') {
      const d = job.value === 'dive' ? DIVE : ARCH_DEPTHS.find((x) => x.id === depth.value) || ARCH_DEPTHS[0];
      const fields = { kind: 'start', agent: who(), task: 'arch', depth: d.id, model: model.value, text };
      return { title: noteTitle(fields, `start Oyster (${d.id === 'dive' ? 'deep dive review' : `architecture review, ${d.name.toLowerCase()}`}, ${modelName(model.value)})`), fields };
    }
    if (runs()) {
      const words2 = job.value === 'new'
        ? `A new job from the owner: ${text} Write it up as a task card for yourself first (from: owner), then do it.`
        : `Do this card next: ${job.value} (tasks/${job.value}.md). Take it as your rules say, after the job you are on.` +
          (text ? ` From the owner: ${text}` : '') + ' Then go back to what you were waiting for.';
      const fields = { kind: 'message', agent: who(), text: words2 };
      return { title: noteTitle(fields, `${agentLabel(who())}: do ${job.value === 'new' ? 'a new job' : job.value}`), fields };
    }
    const fields = { kind: 'start', agent: who(), task: job.value, model: model.value, text };
    const title = noteTitle(fields, `start ${agentLabel(who())} (${job.value === 'new' ? 'new job' : job.value}, ${modelName(model.value)})`);
    return { title, fields };
  });
  job.addEventListener('change', update);
  depth.addEventListener('change', update);
  words.addEventListener('input', update);
  update();
  const taken = busy.map((c) => el('p', { class: 'fine' }, el('strong', { text: `${c.id}: ` }),
    `${agentLabel(c.takenBy)} is on it on the Mac, so it is not offered here.`));
  if (self) {
    // Honey fungus is started for each note to it and for its daily round (D77): writing to it in its chat is enough.
    const on = localRun('honey-fungus', data);
    const again = sendButton('Start Honey fungus on the Mac', () => {
      const fields = { kind: 'start', agent: 'honey-fungus', task: '', model: model.value, text: 'Handle the open notes for you.' };
      return { title: noteTitle(fields, 'start Honey fungus'), fields };
    });
    return [el('p', { class: 'fine', text: on
      ? `Honey fungus runs on the Mac (${on.state}). Write to it in its chat; it ends after two hours without a note.`
      : 'Honey fungus is not running: the Mac starts it for each note to it, so writing to it in its chat is enough. Start it here only to have it ready.' }),
      el('label', { text: 'Model' }), model, again];
  }
  return [...taken, el('label', { text: 'Job' }), job, archBox, waits, el('label', { text: 'Model' }), model, words, send];
}

/** The owner's Stop (D96): break into a running mushroom. "Interrupt" stops its turn part-way and has it read your
 *  words at once, in the same conversation (it answers in its chat); "End it" ends its session. Either can also stop
 *  its test run on the Mac. The runner there does it within about 30 seconds. */
function stopForm(id, data) {
  const name = agentLabel(id);
  const what = el('select', { 'aria-label': 'What to do' },
    el('option', { value: 'interrupt', text: 'Interrupt and tell it something' }),
    el('option', { value: 'end', text: 'End it now' }));
  const words = el('textarea', { rows: '3', placeholder: `What ${name} should do now (it reads this first)` });
  const c = typeof checkOf === 'function' ? checkOf(id) : null;
  const tests = el('input', { type: 'checkbox' });
  tests.checked = Boolean(c && c.exit == null);
  const testsRow = el('label', { class: 'check' }, tests, ` Also stop its test run on the Mac${c && c.exit == null ? ' (one runs now)' : ''}`);
  const hint = el('p', { class: 'fine' });
  const update = () => {
    const end = what.value === 'end';
    words.placeholder = end ? 'Why (optional, kept on the note)' : `What ${name} should do now (it reads this first)`;
    hint.textContent = end
      ? `${name}'s session ends at once; its card stays taken, so Start goes on with it later. If it holds the Mac, the Mac is freed.`
      : `${name}'s turn stops where it is, then it reads your words in the same conversation and answers in its chat. Unless you say to go on, it reports where it stands and waits.`;
    const b = send.querySelector('button');
    if (b && !b.classList.contains('armed') && !b.disabled) b.textContent = end ? `End ${name}` : `Interrupt ${name}`;
  };
  const send = sendButton(`Interrupt ${name}`, () => {
    const text = words.value.trim();
    if (what.value === 'interrupt' && !text) throw new Error(`Write what ${name} should do now.`);
    const fields = { kind: 'stop', agent: id, what: what.value, tests: tests.checked ? 'yes' : 'no', text };
    const title = noteTitle(fields, `${what.value === 'end' ? 'end' : 'interrupt'} ${name}${tests.checked ? ' and its test run' : ''}`);
    return { title, fields };
  });
  what.addEventListener('change', update);
  update();
  return [el('label', { text: 'What to do' }), what, testsRow, hint, words, send];
}

/** Autostart (D108): while the owner sleeps, the Mac starts this mushroom by itself when a card of its own is ready or
 *  work is handed to it ("to <it>:"). On for some hours, then off by itself; the Mac publishes it in
 *  state/local/autostart.json. Oyster, Hat thrower, Veiled lady and the Mac's tests for the cloud builders (`mactest`) are on
 *  until the owner turns them off (D150): then this is 'always'. */
const AUTO_DEFAULT = ['oyster', 'hat-thrower', 'veiled-lady', 'mactest'];
const autoName = (id) => (id === 'mactest' ? 'the Mac\'s tests for the cloud builders' : agentLabel(id));
function autostartOf(id, data) {
  const a = data && data.local && data.local.autostart;
  if (a && (a.always || []).includes(id)) return 'always';
  if (!a || !(a.agents || []).includes(id) || !a.until) return null;
  const until = new Date(a.until.replace(/Z$/, ':00Z'));
  return Number.isNaN(until.getTime()) || until < new Date() ? null : until;
}

function autostartForm(id, data) {
  const name = autoName(id);
  const until = autostartOf(id, data);
  if (AUTO_DEFAULT.includes(id)) {
    const what = until ? 'off' : 'on';
    const does = id === 'mactest' ? 'the Mac runs the tests the cloud builders ask for, by itself'
      : `the Mac starts ${name} by itself when a card of its own is ready or work is handed to it`;
    return [
      el('p', { class: 'fine', text: until ? `On until you turn it off: ${does}.`
        : `Off until you turn it on. ${id === 'mactest' ? 'Tests from the cloud builders wait, and with them their merges.' : 'It starts only when you press Start.'} When on, ${does}.` }),
      sendButton(`Turn autostart ${what} for ${name}`, () => {
        const fields = { kind: 'autostart', agent: id, what, hours: '', text: '' };
        return { title: noteTitle(fields, `autostart ${name} ${what}`), fields };
      })];
  }
  const hours = el('select', { 'aria-label': 'For how long' },
    ...[6, 12, 24].map((h) => el('option', { value: String(h), text: `${h} hours`, ...(h === 12 ? { selected: '' } : {}) })));
  const what = until ? 'off' : 'on';
  return [
    el('p', { class: 'fine', text: until
      ? `On until ${clock(until)}: the Mac starts ${name} by itself when a card of its own is ready or work is handed to it. It switches off by itself then.`
      : `Off. Switch it on before you go to sleep: the Mac then starts ${name} by itself when a card of its own is ready or work is handed to it, so the mushrooms go on without your Start. It switches off by itself after the hours you pick.` }),
    ...(until ? [] : [el('label', { text: 'For how long' }), hours]),
    sendButton(until ? `Switch autostart off for ${name}` : `Autostart ${name}`, () => {
      const fields = { kind: 'autostart', agent: id, what, hours: until ? '' : hours.value, text: '' };
      return { title: noteTitle(fields, `autostart ${name} ${what}`), fields };
    })];
}

/** The card a running mushroom holds: it has a session and a taken card, so a stopped turn can be told to go on. */
function goOnCard(id, data) {
  const session = (data.roster.sessions || {})[id];
  if (!session) return null;
  const card = data.cards.find((c) => c.state === 'taken' && c.takenBy === id);
  if (card) return card;
  // It started and ended without reporting (D35): send it back to its start steps.
  return session.task && stoppedBy(id, data) ? { id: session.task, silent: true } : null;
}

/** The message that sends a mushroom that ended its turn back to work on its card. */
function goOnText(cardId, silent) {
  if (silent) {
    return `You ended without reporting on ${cardId}. Do your start steps now: read your rules and push a ` +
      'task_started event. Then write what you did as your rules say (events, spore print, card) and go on with your ' +
      'job without ending your turn.';
  }
  return `Go on with your card ${cardId}: do the next step now and keep going through every step to its "Done when" ` +
    'without ending your turn. Stop only for a question to the owner, a blocker, or the end of the card.';
}

function goOnForm(id, data) {
  const c = goOnCard(id, data);
  const why = c.silent ? ' was started for ' : ' holds ';
  const what = c.silent ? '. It ended without reporting, so this sends it a note to do its start steps and report. It arrives'
    : '. If its session stopped between steps, this sends it a note to go on. It arrives';
  return [el('p', { class: 'fine' }, `${agentLabel(id)}${why}`, el('strong', { text: c.id }),
    what + ' in its mailbox: it reads it when its turn ends, or the Mac starts it for it.'),
  el('p', { class: 'pre', text: goOnText(c.id, c.silent) }),
  sendButton('Send "go on"', () => {
    const fields = { kind: 'message', agent: id, text: goOnText(c.id, c.silent) };
    return { title: noteTitle(fields, `go on with ${c.id}`), fields };
  })];
}

function agentActions(id, data) {
  const base = agentInfo(id).id;
  const current = data.roster.models[base];
  const wrap = el('div', { class: 'acts' });
  const buttons = el('div', { class: 'row' });
  const panel = el('div', { class: 'form', hidden: '' });
  let open = '';
  const forms = {
    Start: () => { const card = World.startCard; World.startCard = ''; return startForm(id, data, card); },
    ...(localRun(id, data) ? { Stop: () => stopForm(id, data) } : {}),
    ...(goOnCard(id, data) ? { 'Go on': () => goOnForm(id, data) } : {}),
    ...(base !== 'honey-fungus' ? { [autostartOf(id, data) ? 'Autostart ✓' : 'Autostart']: () => autostartForm(id, data) } : {}),
    // A message is written in the chat above (chat.js, D75).
    Model: () => {
      const model = modelSelect(current);
      const hint = base === 'lions-mane' ? el('p', { class: 'fine', text: 'Only the session. The analysis always runs on Haiku 5.5.' }) : null;
      return [el('label', { text: `Model for ${agentInfo(id).name}'s next sessions` }), model, hint,
        sendButton('Change model', () => {
          if (model.value === current) throw new Error('That is already the model.');
          return { title: `${NOTE_PREFIX}model for ${agentInfo(id).name}: ${modelName(model.value)}`,
            fields: { kind: 'model', agent: base, model: model.value, text: '' } };
        })];
    },
  };
  for (const name of Object.keys(forms)) {
    const b = el('button', { type: 'button', class: 'small', 'aria-expanded': 'false', text: name });
    b.addEventListener('click', () => {
      open = open === name ? '' : name;
      for (const x of buttons.children) x.setAttribute('aria-expanded', String(x.textContent === open));
      panel.replaceChildren(...(open ? forms[name]() : []));
      panel.hidden = !open;
    });
    buttons.append(b);
  }
  wrap.append(buttons, panel);
  return wrap;
}

/** A reply without the "Generated by Claude Code" footer that Claude adds to every GitHub comment. */
function cleanReply(text) {
  return text.replace(/\n*-{3,}\s*\n_?Generated by \[Claude Code\]\([^)]*\)_?\s*$/, '').trim();
}

/** Comments are all posted under the owner's GitHub name, so an agent other than Honey fungus starts its comment
 *  with its name and a colon ("Oyster: …", "Turkey tail 1: …"; agents/COMMON.md section 3). */
function replyAuthor(text) {
  const m = text.match(/^\**(Honey fungus|Turkey tail(?: (\d+))?|Oyster|Hat thrower|Lion's mane|Fly agaric|Veiled lady|Liberty cap):\**\s*/);
  if (!m) return { who: 'honey-fungus', text };
  const a = AGENTS.find((x) => x.name === m[1].replace(/ \d+$/, ''));
  return { who: m[2] ? `${a.id}-${m[2]}` : (a.many ? `${a.id}-1` : a.id), text: text.slice(m[0].length) };
}

function renderNotes(data) {
  const list = $('notes');
  list.replaceChildren();
  if (data.notesError) {
    list.append(el('li', { class: 'empty', text: data.notesError }));
    return;
  }
  if (!data.notes.length) {
    list.append(el('li', { class: 'empty', text: 'Nothing sent yet. Send a message to a mushroom, or answer a question above.' }));
    return;
  }
  const roots = threads(data.notes).roots;
  const kept = roots.filter((n) => !isArchived(n));
  const gone = roots.filter(isArchived);
  // Waiting ones first and open; handled and archived ones folded away, so the list stays short (D52).
  const open = kept.filter((n) => threadState(n, data.notes).cls !== 'st-done');
  const done = kept.filter((n) => threadState(n, data.notes).cls === 'st-done');
  for (const n of open) list.append(noteItem(n, data.notes));
  if (!open.length) list.append(el('li', { class: 'empty', text: 'Nothing waiting: every note you sent was handled.' }));
  for (const [label, group] of [['Handled', done], ['Archived', gone]]) {
    if (!group.length) continue;
    list.append(el('li', { class: 'archived' }, el('details', { 'data-key': `notes-${label}` }, el('summary', { text: `${label} (${group.length})` }),
      el('ul', { class: 'notes' }, ...group.map((n) => noteItem(n, data.notes))))));
  }
}

/** One note with its state and the replies to it. */
/** Follow-up notes (kind "reply", thread: N) grouped under the note they continue; the rest are conversations. */
const THREADS = new WeakMap();
function threads(notes) {
  if (THREADS.has(notes)) return THREADS.get(notes);
  const byNumber = new Map(notes.map((n) => [n.number, n]));
  const followUps = new Map();
  const roots = [];
  for (const n of notes) {
    const t = Number(n.fields.thread);
    if (n.fields.kind === 'reply' && byNumber.has(t)) {
      if (!followUps.has(t)) followUps.set(t, []);
      followUps.get(t).push(n);
    } else roots.push(n);
  }
  for (const list of followUps.values()) list.sort((a, b) => a.created - b.created);
  const out = { roots, followUps };
  THREADS.set(notes, out);
  return out;
}

/** A conversation is waiting while any note in it is open. */
function threadState(n, notes) {
  const all = [n, ...(threads(notes).followUps.get(n.number) || [])];
  const open = all.find((x) => x.state === 'open');
  return noteState(open || { state: 'closed' });
}

/** One reply from a mushroom; in a help conversation its ready answer can go into the letter's form. */
function replyNode(r, form) {
  const { who, text } = replyAuthor(cleanReply(r.text));
  if (form && form.group) return groupReplyNode(who, text, r, form);
  const ready = form ? readyAnswer(text) : null;
  const shown = ready ? text.slice(0, text.search(/\*\*Ready answer/)).trim() : text;
  const reply = el('div', { class: 'reply' }, el('p', { class: 'who' }, sprite(agentInfo(who).sprite, 'small'),
    el('strong', { text: agentLabel(who) }), el('span', { class: 'when', text: ` · ${ago(r.date)}` })),
    renderMarkdown(shown));
  if (ready) {
    reply.append(el('p', { class: 'label', text: 'Ready answer' }),
      el('p', { class: 'pre ready' }, ready.choice ? el('strong', { text: `${ready.choice}. ` }) : null, rich(ready.text)));
    const use = el('button', { type: 'button', class: 'send', text: 'Use this answer' });
    use.addEventListener('click', () => form.fill(ready.choice, ready.text));
    reply.append(el('div', { class: 'row' }, use, el('span', { class: 'sent', text: 'It goes into the form below; change it if you like, then send.' })));
  }
  return reply;
}

/** Honey fungus's help with several questions at once: its whole reply, and one button that puts each ready answer
 *  into its letter's form (D30). */
function groupReplyNode(who, text, r, group) {
  const reply = el('div', { class: 'reply' }, el('p', { class: 'who' }, sprite(agentInfo(who).sprite, 'small'),
    el('strong', { text: agentLabel(who) }), el('span', { class: 'when', text: ` · ${ago(r.date)}` })),
    renderMarkdown(text));
  const found = bundleReady(text);
  if (found.length) {
    const status = el('span', { class: 'sent', text: 'Each goes into its letter below; change any, then send them all.' });
    const use = el('button', { type: 'button', class: 'send', text: `Use these ${found.length} answers` });
    use.addEventListener('click', () => { status.textContent = `${group.fillAll(found)} answers filled in below.`; });
    reply.append(el('div', { class: 'row' }, use, status));
  }
  return reply;
}

/** The ready answers in a reply about several questions: one per "### <question>" section. */
function bundleReady(text) {
  const out = [];
  for (const part of text.split(/^### /m).slice(1)) {
    const nl = part.indexOf('\n');
    const ready = readyAnswer(part);
    if (nl > 0 && ready) out.push({ question: part.slice(0, nl).trim(), ...ready });
  }
  return out;
}

/** The whole conversation of a note: the first note, every follow-up, every reply, oldest first, and a Reply box. */
function conversation(n, notes, form) {
  const box = el('div', { class: 'thread' });
  const mine = (x, first) => {
    const said = noteWords(x);
    if (!said) return;
    const p = el('div', { class: 'mine' }, el('p', { class: 'who' }, el('strong', { text: 'You' }),
      first ? null : el('span', { class: 'when', text: ` · ${ago(x.created)}${x.state === 'open' ? ' · ⏳ waiting' : ''}` })), said);
    box.append(p);
  };
  mine(n, true);
  for (const r of n.replies) box.append(replyNode(r, form));
  for (const f of threads(notes).followUps.get(n.number) || []) {
    mine(f, false);
    for (const r of f.replies) box.append(replyNode(r, form));
  }
  const words = textBox('Your reply');
  const agent = n.fields.agent || 'honey-fungus';
  // A reply to a Start goes to the mushroom it starts (its mailbox): the Mac runner reads no replies (D74).
  const to = n.fields.kind === 'start' ? (n.fields.agent || 'honey-fungus') : handler(n.fields, n.labels);
  box.append(el('details', { class: 'reply-box' }, el('summary', { text: `Reply to ${agentLabel(to)}` }),
    el('div', { class: 'form' }, words, sendButton('Send reply', () => {
      const text = words.value.trim();
      if (!text) throw new Error('Write your reply.');
      const fields = { kind: 'reply', agent: to, thread: String(n.number), question: n.fields.question, text };
      return { title: noteTitle(fields, `reply to #${n.number}: ${text.slice(0, 40)}`), fields };
    }))));
  return box;
}

/** What the owner said in a note, laid out by kind: an answer list as a list, one answer as its letter and words. */
function noteWords(x) {
  const f = x.fields;
  const text = (f.text || '').trim();
  if (f.kind === 'answer' && f.question === 'all') {
    const list = el('ol', { class: 'answers' });
    for (const b of bundleBlocks(text)) {
      list.append(el('li', {}, el('span', { class: 'a-q' }, rich(b.question.replace(/^\s*\d+[.)]\s*/, ''))),
        el('span', { class: 'a-a' }, b.choice ? el('span', { class: 'a-choice', text: b.choice }) : null, b.text ? rich(b.text) : null)));
    }
    return list;
  }
  if (f.kind === 'answer') {
    if (/^No answer needed any more/.test(text)) return el('p', { class: 'pre' }, 'No longer needed: ', rich(f.question || ''));
    return el('div', {}, el('p', { class: 'a-q' }, rich(f.question || '')),
      el('p', { class: 'a-a' }, f.choice ? el('span', { class: 'a-choice', text: f.choice }) : null, rich(text)));
  }
  if (isTranscript(x)) return pasteFold(x);
  if (f.parts) return el('div', {}, el('p', { class: 'pre' }, rich(text)), pasteFold(x));
  if (f.pictures) return el('div', {}, text ? el('p', { class: 'pre' }, rich(text)) : null, picShow(x));
  return text ? el('p', { class: 'pre' }, rich(text)) : null;
}

/** A note's title in plain words: what it is and whom it is about. */
function noteHeadline(n) {
  const f = n.fields;
  const agent = agentLabel(f.agent || 'honey-fungus');
  const short = (q) => { const t = (q || '').replace(/^\s*\d+[.)]\s*/, ''); return t.length > 70 ? `${t.slice(0, 68)}…` : t; };
  if (f.kind === 'start') return `Start ${agent}${f.task ? ` on ${f.task}` : ''}`;
  if (f.kind === 'stop') return `${f.what === 'end' ? 'End' : 'Interrupt'} ${agent}${f.tests === 'yes' ? ' and its test run' : ''}`;
  if (['kit', 'idea'].includes(f.kind)) return n.title.replace(NOTE_TITLE, '').replace(/^./, (c) => c.toUpperCase());
  if (f.kind === 'autostart') return `Autostart ${autoName(f.agent)}: ${f.what === 'off' ? 'off' : f.hours ? `on for ${f.hours} h` : 'on'}`;
  if (f.kind === 'answer' && f.question === 'all') {
    const k = bundleBlocks(f.text || '').length;
    return `${k} answer${k === 1 ? '' : 's'} for ${agent}`;
  }
  if (f.kind === 'answer') return /^No answer needed/.test(f.text || '') ? `No longer needed: ${short(f.question)}` : `Answer for ${agent}: ${short(f.question)}`;
  if (f.kind === 'help') {
    const about = agentLabel(f.about || 'honey-fungus');
    return f.question === 'all' ? `Help with ${about}'s questions` : `Help with ${about}'s question: ${short(f.question)}`;
  }
  if (f.kind === 'model') return `Model for ${agent}`;
  if (f.kind === 'drop') return `Drop ${f.task}`;
  if (f.kind === 'restore') return `Bring back ${f.task}`;
  if (f.kind === 'message') return `Message for ${agent}`;
  return n.title.replace(NOTE_TITLE, '');
}

/** The newest reply in a conversation, first line only, for the folded view. */
function latestReply(n, notes) {
  const all = [...n.replies, ...(threads(notes).followUps.get(n.number) || []).flatMap((f) => f.replies)];
  if (!all.length) return null;
  const last = all.reduce((a, b) => (b.date > a.date ? b : a));
  const { who, text } = replyAuthor(cleanReply(last.text));
  const line = text.replace(/\*\*|^#+\s*|[`>]/gm, '').replace(/\s+/g, ' ').trim();
  return { who, line: line.length > 140 ? `${line.slice(0, 138)}…` : line };
}

/** A note in the mailbox of a mushroom that does not run reads only when it starts (the owner, 2026-12-13: "I sent
 *  an answer to Lion's mane, but it's still waiting"). One tap sends the Start note that has it read its mailbox. */
function startToRead(n) {
  const d = typeof World !== 'undefined' ? World.data : null;
  const who = handler(n.fields || {}, n.labels);
  if (!d || !d.connected || n.state !== 'open' || !(n.labels || []).includes('waiting') || who === 'honey-fungus' || liveSessions(d)[who]) return null;
  const base = agentInfo(who).id;
  const pending = (d.notes || []).find((x) => x.state === 'open' && x.fields.kind === 'start' && handler(x.fields, x.labels) === who);
  if (pending) return el('p', { class: 'fine', text: `Starting ${agentLabel(who)} (note #${pending.number}): it reads this note first.` });
  const send = sendButton(`Start ${agentLabel(who)} to read it`, () => {
    const fields = { kind: 'start', agent: who, task: 'new', model: d.roster.models[base] || '',
      text: `Read your mailbox first: note #${n.number} (${noteHeadline(n)}). Do what it says, report, then end.` };
    return { title: noteTitle(fields, `start ${agentLabel(who)} to read note #${n.number}`), fields };
  });
  return el('div', { class: 'wake' }, el('p', { class: 'fine', text: `${agentLabel(who)} is not running, so nothing reads its mailbox yet. Start it and it reads this note first.` }), send);
}

/** One conversation as a list item, for the notes board and a mushroom's window: folded to one row (who, what, its
 *  state, the newest reply); open, the whole conversation. */
function noteItem(n, notes) {
  const st = threadState(n, notes);
  const f = n.fields;
  const face = f.about || f.agent || 'honey-fungus';
  const last = latestReply(n, notes);
  const li = el('li', { class: 'note' });
  const fold = el('details', { 'data-key': `note-${n.number}` });
  fold.append(el('summary', { class: 'note-head' }, sprite(agentInfo(face).sprite, 'small'),
    el('span', { class: 'note-main' },
      el('span', { class: 'note-title', text: noteHeadline(n) }),
      el('span', { class: 'note-meta' }, el('span', { class: `badge ${st.cls}`, text: `${st.icon} ${st.word}` }),
        el('span', { class: 'when', text: ` ${ago(n.created)}` })),
      last ? el('span', { class: 'note-last' }, el('strong', { text: `${agentLabel(last.who)}: ` }), last.line) : null)));
  const asleep = stuck(n) || (threads(notes).followUps.get(n.number) || []).map(stuck).find(Boolean);
  if (asleep) fold.append(wakeHint(asleep, handler(f, n.labels)));
  fold.append(conversation(n, notes, null));
  const wake = startToRead(n);
  if (wake) fold.append(wake);
  li.append(fold);
  if (asleep) fold.open = true;
  const all = [n, ...(threads(notes).followUps.get(n.number) || [])];
  const on = !isArchived(n);
  const b = el('button', { type: 'button', class: 'small quiet', text: on ? 'Archive' : 'Bring back' });
  b.title = on ? 'Hide this conversation and close it: no mushroom acts on it any more. It stays on GitHub.' : 'Show it with your notes again.';
  b.addEventListener('click', async () => {
    b.disabled = true;
    try {
      for (const x of all) await archiveNote(x.number, on);
      run(true, true);
    } catch (err) { b.disabled = false; showBanner(err.message, 'error'); }
  });
  fold.append(el('p', { class: 'row end note-actions' }, pill(n.url, "#", `On GitHub ${n.number}`), b));
  return li;
}

// ------------------------------------------------------------------ rendering

/** Every open question for the owner: the brief's "Needs you", then spore prints from the brief's day on. A question
 *  already answered by a note (even one the mushroom has not read yet) is left out, and so is one its mushroom closed
 *  itself (D84). */
function collectNeeds(data) {
  const items = [];
  // The notes could not be read yet: which questions are answered is not known, so none is shown (loadAll).
  if (data.notesFailed) return items;
  // Honey fungus's daily brief is no longer written (D77); an old one counts for two days at most.
  const brief = data.brief && Date.now() - Date.parse(`${data.brief.date}T12:00:00Z`) < 2 * 86400000 ? data.brief : null;
  if (brief) items.push(...brief.needs);
  const briefDay = brief ? brief.date : '';
  const seen = new Set(items.map((i) => i.question));
  for (const p of data.prints) {
    if (!p.needs.length || p.path.slice(7, 17) < briefDay) continue;
    for (const n of p.needs) if (!isSettled(n) && !seen.has(n.question)) { seen.add(n.question); items.push({ ...n, from: p.agent }); }
  }
  // Answered (sent, even if the mushroom has not read it yet) or marked "No longer needed": no longer needs the owner.
  // The answer stays visible in the Spores under "From you" until the mushroom handles it; archiving only tidies them.
  const answered = answeredQuestions([...(data.notes || []), ...(data.olderNotes || [])]);
  return items.filter((i) => !answered.has(i.question));
}

/** The card of another mushroom's job, when a line only says that this job waits for your Start (D161): the job
 *  waits for you, not the mushroom that wrote it. A line with a question mark is a question of its own. The runner has
 *  the same rule (`others_start` in tools/local.py). */
function othersStart(e, data) {
  const base = (a) => (a || '').replace(/-\d+$/, '');
  const text = e.text || '';
  if (!(e.kind === 'needs_me' || e.needs_me) || text.includes('?') || !/\bwaits? for your start\b/i.test(text)) return null;
  const c = (data.cards || []).find((x) => x.id === e.task);
  return c && base(c.for) !== base(e.agent) ? c : null;
}

/** The pull request whose merge waits for the owner, if this event says so (D164); else ''. The sender has the same rule
 *  (`held_merge` in tools/check.py); tools/event.py marks a refused merge by itself. */
function heldMerge(e) {
  const m = /^https:\/\/github\.com\/nguhainam\/[\w.-]+\/pull\/\d+/.exec(e.link || '');
  return m && e.needs_me && e.kind !== 'report' && /\bmerg(e|es|ing)\b/i.test(e.text || '') ? m[0] : '';
}

/** Merges that were refused, or cannot go through without the owner (D164): each stays until its pull request is merged
 *  or closed, also when the mushroom goes on with other work. The sender (tools/notify.py) asks GitHub about them and
 *  keeps the list in its issue; the events add what is newer than its last word. */
function heldMerges(data) {
  if (!DEMO && !Push.read) return []; // the sender's list comes a moment after the page: no merge shows that is done
  const knows = Push.sender && Push.sender.f.merges != null ? Date.parse(Push.sender.f.last) || 0 : 0;
  const out = new Map();
  if (knows) for (const m of Push.merges) out.set(m.u, { url: m.u, agent: m.a, text: m.b, date: new Date(m.t) });
  for (const e of data.events || []) {
    const url = heldMerge(e);
    if (e.kind === 'pr_merged') out.delete(e.link);
    else if (url && +e.date > knows) out.set(url, { url, agent: e.agent, text: e.text, date: e.date });
  }
  return [...out.values()].sort((x, y) => y.date - x.date);
}

const mergeName = (url) => url.split('/').slice(-3).filter((x) => x !== 'pull').join('/'); // pixel/514, as in #merge=

function mergeCard(m) {
  return el('li', { class: 'ask-card', 'data-merge': mergeName(m.url) },
    el('div', { class: 'ask-head' }, sprite(agentInfo(m.agent).sprite, 'small'),
      el('strong', { text: `${agentLabel(m.agent)}: a merge waits for you` }), el('span', { class: 'when', text: ago(m.date) })),
    el('p', { class: 'ask-text' }, rich(m.text)),
    el('p', { class: 'fine', text: 'It stays here until the pull request is merged or closed.' }),
    el('p', { class: 'pills' }, pill(m.url, '⇄', mergeName(m.url).replace('/', ' #')), chatButton(m.agent)));
}

/** Questions a mushroom asked you without a letter (D55): a needs_me event (or a line of Honey fungus's that needs
 *  you) with no later word from that mushroom and no note of yours after it. For you shows one only for a mushroom
 *  with no letter open (forYou(): a "needs me" that points at its letters is not shown twice), with "Answer in its
 *  chat". The owner can hide one here; it also leaves once the mushroom writes again. */
function sessionAsks(data) {
  if (data.notesFailed) return []; // without the notes, which asks were answered is not known (loadAll)
  const now = Date.now();
  const hidden = { has: (key) => marksHas('asks', key) }; // hidden on any of the owner's devices (marks.js)
  const holder = (task) => { const c = (data.cards || []).find((x) => x.id === task); return c && (c.takenBy || c.for); };
  const out = new Map();
  const ev = data.events || [];
  ev.forEach((e, i) => {
    if (!(e.kind === 'needs_me' || (e.needs_me && e.kind !== 'report')) || now - e.date > 24 * 3600000) return;
    if (othersStart(e, data)) return; // another mushroom's job: startJobs() shows it
    if (heldMerge(e)) return; // heldMerges() shows it, for as long as it waits
    // Its question is in its print (a Needs me item): the Questions list shows it from there and hides it once you
    // answered, so it is not listed a second time here.
    if (inPrint(e, data)) return;
    // Honey fungus passing on another mushroom's state ("Turkey tail 1 waits since …") is about that card's holder;
    // its own questions (kind needs_me) are its own.
    const about = e.agent === 'honey-fungus' && e.kind !== 'needs_me' ? holder(e.task) || e.agent : e.agent;
    // It went on (or asked again): any later line of that mushroom but its Mac lock being freed.
    if (ev.slice(i + 1).some((x) => x.agent === about && x.kind !== 'mac_free')) return;
    // You already answered it with a note after it asked.
    if ((data.notes || []).some((n) => ['answer', 'message', 'reply'].includes(n.fields.kind)
      && n.fields.agent === about && n.created > e.date)) return;
    const key = `${e.agent}|${e.time}`;
    if (hidden.has(key)) return;
    out.set(about, { key, agent: about, from: e.agent, text: e.text, date: e.date });
  });
  return [...out.values()].sort((x, y) => y.date - x.date);
}

/** The event points at a print of the same mushroom that has Needs me items: the question is listed from the print. */
function inPrint(e, data) {
  const m = /\/(prints\/\d{4}-\d{2}-\d{2}\/[^/?#]+\.md)$/.exec(e.link || '');
  if (!m) return false;
  return (data.prints || []).some((p) => p.path === m[1] && p.agent === e.agent && (p.needs || []).length > 0);
}

function askCard(a) {
  const hide = el('button', { type: 'button', class: 'small quiet-btn', text: 'Hide' });
  hide.addEventListener('click', () => {
    marksAdd('asks', [a.key]);
    renderNeeds(World.data);
    sporesCounts(World.data);
    buildFloor(World.data);
  });
  return el('li', { class: 'ask-card', 'data-ask': a.agent, 'data-from': a.from || a.agent },
    el('div', { class: 'ask-head' }, sprite(agentInfo(a.agent).sprite, 'small'),
      el('strong', { text: `${agentLabel(a.agent)} asks you` }), el('span', { class: 'when', text: ago(a.date) })),
    el('p', { class: 'ask-text' }, a.from !== a.agent ? el('span', { class: 'fine-inline', text: `${agentLabel(a.from)}: ` }) : null, rich(a.text)),
    el('p', { class: 'pills' }, chatButton(a.agent), hide));
}

/** Opens a mushroom's window at its chat (D74: on the Mac there is no session page to answer in). */
function chatButton(id) {
  const b = el('button', { type: 'button', class: 'pill hot', text: '✎ Answer in its chat' });
  b.addEventListener('click', () => {
    const btn = document.querySelector(`.chamber[data-agent="${CSS.escape(id)}"]`);
    if (!btn) return;
    openAgent(id, btn);
    const chat = document.querySelector('#dlg .chat');
    if (chat) requestAnimationFrame(() => chat.scrollIntoView({ block: 'start', behavior: 'smooth' }));
  });
  return b;
}

/** Jobs that wait for the owner's Start (D59), the same rule as the "waits for your Start" notification
 *  (tools/notify.py): an open card with nothing to wait for (no Wait for line, no unfinished After card, and for Hat
 *  thrower no unfinished review or fix card), for a mushroom with no running session; a running Oyster takes review
 *  cards itself but never a Mac job. Also for a running mushroom when a line says that the job waits for your Start
 *  (othersStart). They stay in For you until the card is taken: no Hide, so none is forgotten. */
function startJobs(data) {
  const running = new Set(Object.keys(liveSessions(data)).map((a) => a.replace(/-\d+$/, '')));
  const base = (a) => a.replace(/-\d+$/, '');
  const told = new Set((data.events || []).map((e) => othersStart(e, data)).filter(Boolean).map((c) => c.id));
  return (data.cards || []).filter((c) => c.state === 'open' && !c.parts['Wait for'] && !cardUnmet(c, data.cards).length
    && base(c.for) !== 'honey-fungus'
    && (!running.has(base(c.for)) || told.has(c.id) || (base(c.for) === 'oyster' && !/^(review|arch)-/.test(c.id))))
    .sort(byRank(data.cards));
}

function startCard(c, data) {
  const who = c.for;
  const sent = (data.notes || []).find((n) => n.state === 'open' && n.fields.kind === 'start' && n.fields.task === c.id);
  const go = el('button', { type: 'button', class: 'pill hot', text: '▶ Start' });
  go.addEventListener('click', () => {
    const btn = document.querySelector(`.chamber[data-agent="${CSS.escape(who)}"]`)
      || [...document.querySelectorAll('.chamber[data-agent]')].find((b) => agentInfo(b.dataset.agent).id === agentInfo(who).id);
    if (!btn) return;
    World.opener = btn;
    World.startCard = c.id;
    openAgent(btn.dataset.agent, btn);
    const start = [...document.querySelectorAll('#dlg .acts > .row button')].find((b) => b.textContent === 'Start');
    if (start) start.click();
  });
  const made = c.made ? ` · made ${berlinDay(c.made)} ${clock(c.made)}` : '';
  return el('li', { class: 'ask-card' },
    el('div', { class: 'ask-head' }, sprite(agentInfo(who).sprite, 'small'),
      el('strong', { text: `${agentLabel(who)}: a job waits for your Start` })),
    el('p', { class: 'ask-text' }, safeLink(repoFileUrl(c.path), c.id), `: ${firstSentence(c.parts.What) || ''}`),
    el('p', { class: 'fine', text: `It stays here until it is started${made}.` }),
    el('p', { class: 'pills' }, sent ? el('span', { class: 'badge st-work', text: `⏳ Start sent (note #${sent.number})` }) : go));
}

function renderNeeds(data) {
  const list = $('needs-list');
  list.replaceChildren();
  const { items, asks, merges, jobs } = forYou(data);
  if (!items.length && !asks.length && !merges.length && !jobs.length) {
    list.append(el('p', { class: 'empty', text: 'Nothing for you right now: no mushroom is asking anything.' }));
    return;
  }
  // One list of questions, first, so what the top of the page announces is right here (the owner, 2026-12-15: "i have
  // to scroll down to look at the letters", and "asked in their own sessions and letters not the same?"): the letters,
  // then a question a mushroom asked without a letter, answered in its chat; then the jobs waiting for your Start.
  if ((items.length || asks.length) && (merges.length || jobs.length)) list.append(el('h4', { class: 'asks-h', text: 'Questions' }));
  // One mushroom's question list (one spore print) stays together: explained together, answered together (D30).
  const groups = new Map();
  for (const it of items) {
    const k = `${it.from || 'honey-fungus'}|${it.source}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(it);
  }
  for (const group of groups.values()) {
    if (group.length < 2) {
      list.append(rememberFold(needCard(group[0], data, false, true), `letter-${group[0].question}`));
      continue;
    }
    const all = needGroup(group, data);
    const fold = el('details', { class: 'need-fold' }, el('summary', {}, all.querySelector('.group-head')), all);
    list.append(rememberFold(fold, `letters-${group.map((it) => it.question).join('\n')}`));
  }
  if (asks.length) list.append(el('ul', { class: 'asks' }, ...asks.map(askCard)));
  if (merges.length) list.append(el('h4', { class: 'asks-h', text: 'Merges waiting for you' }), el('ul', { class: 'asks' }, ...merges.map(mergeCard)));
  if (jobs.length) list.append(el('h4', { class: 'asks-h', text: 'Waiting for your Start' }), el('ul', { class: 'asks' }, ...jobs.map((c) => startCard(c, data))));
}

/** What For you holds: the letters (questions), the asks of mushrooms that have no letter (one whose "needs me" points
 *  at its letters is not shown twice), the merges that wait for you, and the jobs waiting for your Start. */
function forYou(data) {
  const items = collectNeeds(data);
  const lettered = new Set(items.map((it) => it.from || 'honey-fungus'));
  return { items, asks: sessionAsks(data).filter((a) => !lettered.has(a.agent)), merges: heldMerges(data), jobs: startJobs(data) };
}

/** One mushroom's open questions (its letters), and a key that changes when one is answered or a new one comes. */
function questionsOf(id, data) {
  return collectNeeds(data).filter((n) => (n.from || 'honey-fungus') === id);
}
function questionsKey(id, data) {
  return questionsOf(id, data).map((n) => n.question).join('\n');
}

/** The folds the owner tapped, questions and the lists of weeks: kept on this browser, so they stay that way the next time too.
 *  Questions start open, the lists of weeks closed (`openAtFirst`); the saved keys are those that differ from their start.
 *  The key of questions holds their words, so a new question shows open again. */
const TAPPED_KEY = 'mycelium.closedFolds';
const TAPPED_MOST = 60; // the oldest go: answered questions never come back
function tappedFolds() {
  try { const a = JSON.parse(localStorage.getItem(TAPPED_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; }
}
function rememberFold(d, key, openAtFirst = true) {
  d.dataset.key = key;
  d.open = tappedFolds().includes(key) ? !openAtFirst : openAtFirst;
  d.addEventListener('toggle', () => {
    const rest = tappedFolds().filter((k) => k !== key);
    try { localStorage.setItem(TAPPED_KEY, JSON.stringify(d.open === openAtFirst ? rest : [...rest, key].slice(-TAPPED_MOST))); } catch { /* private mode */ }
  });
  return d;
}

/** Several questions from one mushroom's list: one "explain them all" for Honey fungus at the top, the questions
 *  (folded; the first open), and one "Send all answers" bar that stays at the bottom, so the mushroom gets them in one
 *  message (D30). */
function needGroup(group, data) {
  const target = group[0].from || 'honey-fungus';
  const source = group[0].source;
  const notes = data.notes || [];
  const box = el('section', { class: 'need-group' });
  const count = el('span', { class: 'progress', text: '' });
  box.append(el('div', { class: 'group-head' }, sprite(agentInfo(target).sprite, 'small'),
    el('div', {}, el('h3', { text: `${agentLabel(target)} asks ${group.length} questions` }),
      el('p', { class: 'fine' }, 'From ', safeLink(repoFileUrl(source), source.split('/').pop())))));
  const forms = [];
  const filler = {
    group: true,
    fillAll(found) {
      let n = 0;
      for (const f of found) {
        const form = forms.find((x) => sameQuestion(f.question, x.question));
        if (form) { form.fill(f.choice, f.text); n++; }
      }
      return n;
    },
  };
  // Help with them all in one note.
  const help = el('div', { class: 'help group-help' });
  const asked = notes.filter((n) => n.fields.kind === 'help' && n.fields.question === 'all' && n.fields.source === source)
    .sort((a, b) => (a.created < b.created ? -1 : 1));
  for (const n of asked) {
    const st = threadState(n, notes);
    help.append(el('p', { class: 'head' }, el('span', { class: `badge ${st.cls}`, text: `${st.icon} ${st.word === 'Handled' ? 'Helped' : `${agentLabel(handler(n.fields))} is reading it`}` }),
      el('span', { class: 'when', text: ` · asked ${ago(n.created)} ` }), safeLink(n.url, `#${n.number}`)));
    help.append(conversation(n, notes, filler));
  }
  const words = textBox('What would you like to know? (optional)');
  const ask = el('div', { class: 'form' }, words, sendButton(`Ask ${agentLabel(target)} about all ${group.length}`, () => ({
    title: `${NOTE_PREFIX}help with ${agentLabel(target)}'s ${group.length} questions`,
    fields: { kind: 'help', agent: target, about: target, question: 'all', source, text: words.value.trim() },
  })));
  help.append(el('details', { class: 'ask' },
    el('summary', { text: asked.length ? `Ask ${agentLabel(target)} again` : `Not sure? ${agentLabel(target)} explains all ${group.length} in one reply` }),
    el('p', { class: 'hint', text: 'It explains every question in plain words, with its advice and a ready answer for each. Nothing goes to the mushroom until you send your answers.' }),
    ask));
  box.append(help);
  const cards = [];
  const update = () => {
    const done = forms.filter((f) => { const r = f.read(); return r.choice || r.text; }).length;
    count.textContent = `${done} of ${group.length} answered`;
  };
  group.forEach((it, i) => {
    const card = needCard(it, data, true);
    card.open = i === 0;
    forms.push(card.form);
    cards.push(card);
    box.append(card);
  });
  cards.forEach((card, i) => {
    if (i + 1 < cards.length) {
      const next = el('button', { type: 'button', class: 'small quiet next', text: 'Next question ›' });
      next.addEventListener('click', () => {
        card.open = false;
        cards[i + 1].open = true;
        cards[i + 1].scrollIntoView({ block: 'start', behavior: 'smooth' });
      });
      card.querySelector('.q-foot').append(next);
    }
    const prev = card.form.onChange;
    card.form.onChange = (c, t) => { if (prev) prev(c, t); update(); };
  });
  update();
  const send = sendButton(`Send all answers`, () => {
    const filled = forms.map((f) => ({ q: f.question, ...f.read() })).filter((a) => a.choice || a.text);
    if (!filled.length) throw new Error('Pick an option or write words for at least one question.');
    const text = filled.map((a) => `### ${a.q}\nchoice: ${a.choice}\ntext: ${a.text}`).join('\n\n');
    const fields = { kind: 'answer', agent: target, question: 'all', choice: '', source, text };
    const left = group.length - filled.length;
    return { title: noteTitle(fields, `${filled.length} answers${left ? ` (${left} still open)` : ''}`), fields };
  });
  box.append(el('div', { class: 'send-all' }, el('div', {}, count,
    el('p', { class: 'fine', text: `One note to ${agentLabel(target)}; questions left empty stay in the mailbox.` })), send));
  return box;
}

/** One letter: the question, what it is about, the options to tap, then the rest folded away (why, background, what
 *  happens next, help from Honey fungus, "No longer needed"). In a question list it is a fold whose title shows
 *  your pick; alone in For you (`folds`) it folds too. */
function needCard(it, data, inGroup, folds = inGroup) {
  const card = el(folds ? 'details' : 'article', { class: 'need', 'data-key': `q-${it.question}` });
  const num = (it.question.match(/^\s*(\d+)[.)]\s*/) || [])[1];
  const chip = el('span', { class: 'q-chip', text: 'Not answered' });
  const head = el(folds ? 'summary' : 'h3', { class: 'q-head' },
    num ? el('span', { class: 'q-num', text: num }) : el('span', { class: 'q-num needs', text: '!' }),
    el('span', { class: 'q-text' }, rich(num ? it.question.replace(/^\s*\d+[.)]\s*/, '') : it.question)),
    inGroup ? chip : null);
  card.append(head);
  const inner = el('div', { class: 'q-body' });
  if (!inGroup && it.from) inner.append(el('p', { class: 'fine' }, `From ${agentLabel(it.from)}`));
  if (it.parts.What) inner.append(el('p', { class: 'q-what' }, rich(it.parts.What.replace(/^\s*[a-z]/, (c) => c.toUpperCase()))));
  const target = it.from || 'honey-fungus';
  const form = answerForm(it, target, data.notes || [], inGroup);
  form.onChange = (c, t) => {
    chip.textContent = c ? `Your answer: ${c}` : t ? 'Your words' : 'Not answered';
    chip.classList.toggle('set', Boolean(c || t));
  };
  inner.append(form);
  const more = el('dl', { class: 'more' });
  for (const [label, key] of [['Why it matters', 'Why'], ['Background', 'Background'], ['Once you answer', 'How']]) {
    if (it.parts[key]) more.append(el('dt', { text: label }), el('dd', { class: 'pre' }, rich(it.parts[key])));
  }
  more.append(el('dt', { text: 'Asked in' }), el('dd', {}, safeLink(repoFileUrl(it.source), it.source)));
  inner.append(el('details', { class: 'fold' }, el('summary', { text: 'More: why it matters, background, what happens next' }), more));
  inner.append(helpBox(it, target, data.notes || [], form));
  inner.append(el('div', { class: 'q-foot' }, form.drop));
  card.append(inner);
  card.form = form;
  return card;
}

/** When a mushroom's session started, if it has written nothing since: Honey fungus started it and it is still
 *  reading its card. Null otherwise. */
function startedSilent(id, data, now) {
  const session = (data.roster.sessions || {})[id];
  if (!session || !session.started) return null;
  // On the Mac (D74) a session is starting only during its first turn: its state's time changes at every turn, and
  // Honey fungus writes events rarely (2026-12-15: "honey fungus is stuck at starting?" while it worked on turn 2).
  const loc = localRun(id, data);
  if (loc && (loc.turns || 0) > 0) return null;
  const started = new Date(session.started.replace(/Z$/, ':00Z'));
  if (Number.isNaN(started.getTime()) || (now - started) / 3600000 > QUIET_HOURS) return null;
  const mine = data.events.filter((e) => e.agent === id);
  const last = mine[mine.length - 1];
  return last && last.date >= started ? null : started;
}

/** The note that woke a resting mushroom: one of the owner's notes to it, handled (closed) after its last event, within
 *  the last hour, while its session is in the roster. Handling a note means its session is awake and acting on it,
 *  even before it writes its next event (agents/COMMON.md 3.2 asks it to write one). Null otherwise. */
const WOKE_MINUTES = 60;
function wokeByNote(id, data, now) {
  // A mushroom that does not run did not read the note: someone else closed it (2026-12-13: note
  // #43 closed for the owner made the ended Hat thrower show Working).
  if (!liveSessions(data)[id]) return null;
  // On the Mac the runner says whether a turn runs (D74): a mushroom that answered a note and ended its turn is idle,
  // not working (the owner, 2026-12-15: Fly agaric showed Working for an hour, then went to sleep at the next note).
  const loc = localRun(id, data);
  if (loc && loc.state !== 'working' && loc.state !== 'starting') return null;
  const mine = data.events.filter((e) => e.agent === id);
  const last = mine[mine.length - 1];
  return (data.notes || []).find((n) => n.closed && !isArchived(n) && handler(n.fields || {}, n.labels) === id &&
    ['message', 'answer', 'reply'].includes((n.fields || {}).kind) &&
    now - n.closed < WOKE_MINUTES * 60000 && (!last || n.closed > last.date)) || null;
}

function agentStateKey(id, events, now) {
  // A friction event (D70) is a note for Fly agaric's review, not a state: the state comes from the events around it.
  const mine = events.filter((e) => e.agent === id && e.kind !== 'friction');
  const last = mine[mine.length - 1];
  if (!last) return { key: 'none', last: null };
  const openNeeds = last.kind === 'needs_me' || (last.needs_me && last.kind !== 'report');
  // "stopped" about itself comes from the Mac: its session is gone. stateKeyFor says what that means (2026-12-22:
  // Veiled lady and Oyster showed Working after they had ended). Honey fungus's own events never mean that.
  let key = STATES[last.kind] && !(last.kind === 'stopped' && id === 'honey-fungus' && last.task) ? last.kind : 'working';
  if (openNeeds) key = 'needs_me';
  const hours = (now - last.date) / 3600000;
  if (hours > QUIET_HOURS && !['needs_me', 'blocked', 'tests_failed'].includes(key)) key = 'quiet';
  return { key, last };
}

/** The window for one mushroom: what it is doing, its model, its task, its last report, and the buttons to talk. */
/** A link as a small rounded button: an icon, a few words, and ↗ when it leaves the page. */
function pill(url, icon, text, cls = '') {
  if (!/^https:\/\/[^\s]+$/.test(url || '')) return el('span', { class: `pill off ${cls}` }, el('span', { class: 'pill-i', text: icon }), text);
  return el('a', { class: `pill ${cls}`, ...linkTarget(url), rel: 'noopener noreferrer' },
    el('span', { class: 'pill-i', text: icon }), text, el('span', { class: 'pill-out', text: '↗' }));
}

/** A mushroom's window (D52, tidied): one status block, one row of links, the report, the actions, then the notes
 *  still waiting, with the handled ones folded away. */
function agentPanel(id, data) {
  const info = agentInfo(id);
  const now = Date.now();
  const key = stateKeyFor(id, data, now);
  const state = STATES[key] || STATES.working;
  const { last } = agentStateKey(id, data.events, now);
  const body = el('div', { class: 'agent-panel' });
  const base = info.id;

  // 1. The status: its state, and what its session on the Mac does (D74).
  const head = el('p', { class: 'agent-state' }, el('span', { class: `badge ${state.cls}`, text: `${state.icon} ${state.word}` }));
  const loc = localRun(id, data);
  if (loc) {
    head.append(el('span', { class: 'where', text: ` · ${placeOf(loc).icon} ${placeOf(loc).text} since ${lockTime(utc(loc.since))}, ${loc.state}: ${loc.doing}` }));
  }
  else if (last) head.append(el('span', { class: 'where', text: ' · not running' }));
  body.append(head);

  // 1b. Its questions for you, at the top and answerable right here (the owner, 2026-12-15: "this 2 questions for you
  // wasnt obvious enough when i clicked on the mushroom, it should be at the top and more visible").
  const mine = questionsOf(id, data);
  if (mine.length) {
    // It folds (the owner, 2026-12-30); closed, its one row still says how many wait.
    const qs = el('details', { class: 'my-questions', 'data-qs': questionsKey(id, data) },
      el('summary', { class: 'mq-head' }, el('span', { class: 'mq-mark', text: '!' }),
        el('strong', { text: `${mine.length} question${mine.length > 1 ? 's' : ''} for you` }),
        el('span', { class: 'fine', text: mine.length > 1 ? ' · answer them here, then Send all answers' : ' · answer it here' })),
      mine.length > 1 ? needGroup(mine, data) : needCard(mine[0], data, false));
    const touched = () => { qs.dataset.touched = '1'; };
    qs.addEventListener('input', touched);
    qs.addEventListener('change', touched);
    qs.addEventListener('click', (ev) => { if (ev.target.closest('button')) touched(); });
    body.append(rememberFold(qs, `questions-${id}-${questionsKey(id, data)}`));
  }

  // 2. One speech bubble: its latest line.
  const fresh = startedSilent(id, data, now);
  const woke = key === 'working' && wokeByNote(id, data, now);
  if (fresh) {
    body.append(el('p', { class: 'speech' }, `Starting: my session began ${ago(fresh)}. I am reading my task card; my first report comes soon.`));
  } else if (key === 'stopped' && stoppedBy(id, data)) {
    body.append(el('p', { class: 'speech' }, rich(stoppedBy(id, data).text), ' ',
      el('span', { class: 'when', text: ` · ${ago(stoppedBy(id, data).date)}` })));
    if (goOnCard(id, data)) body.append(el('p', { class: 'fine', text: 'If it should go on, press Go on below.' }));
  } else if (woke) {
    body.append(el('p', { class: 'speech' }, `Read your note #${woke.number} ${ago(woke.closed)} and went back to work. My next report comes here.`));
  } else if (last) {
    body.append(el('p', { class: 'speech' }, rich(last.text), el('span', { class: 'when', text: ` · ${ago(last.date)}` })));
  } else {
    body.append(el('p', { class: 'speech' }, 'Not started yet. Press Start to give me a job.'));
  }

  // The chat (D75): what its session does, step by step, your messages and its replies, and a box to write to it.
  body.append(chatPanel(id, data));

  // 3. The links, as a row of small buttons.
  const task = data.cards.find((c) => c.state === 'taken' && c.takenBy === id) ||
    data.cards.find((c) => c.state === 'open' && (c.for === id || c.for === base));
  const links = el('p', { class: 'pills' });
  if (task) links.append(pill(repoFileUrl(task.path), '▤', `${task.state === 'taken' ? 'On' : 'Next'}: ${task.id}`));
  if (last && last.link) links.append(pill(last.link, '↪', 'Latest link'));
  if (sessionLink(loc)) links.append(sessionLink(loc)); // the owner, note #545: here, not at the top of the chat
  if (links.children.length) body.append(links);
  // Lion's mane: every week's analysis (the owner, 2026-12-13).
  if (base === 'lions-mane') { const w = weeklyList(data); if (w) body.append(w); }
  // Fly agaric: every week's workflow review, the same way (the owner, 2026-12-15, D82).
  if (base === 'fly-agaric') { const w = reviewList(data); if (w) body.append(w); }

  // 4. Its last report, folded (Lion's mane's weekly ones are in its Weekly analyses already).
  const print = [...data.prints].reverse().find((p) => p.agent === id);
  if (print && !(base === 'lions-mane' && /^weekly-game-research-/.test(print.task))
    && !(base === 'fly-agaric' && /^workflow-\d{4}-w\d+$/.test(print.task))) {
    const d = el('details', { class: 'print' }, el('summary', {}, 'Last report ', el('span', { class: 'when', text: `${print.task} · ${ago(print.end)}` })));
    for (const label of ['Done', 'Checked', 'Next', 'Disk']) {
      if (print.parts[label]) d.append(el('section', { class: `rp-part rp-${label.toLowerCase()}` }, el('h4', { class: 'rp-label', text: label }), reportText(print.parts[label])));
    }
    d.append(el('p', { class: 'source' }, pill(repoFileUrl(print.path), '▤', 'The whole report')));
    body.append(d);
  }
  if (data.connected) body.append(agentActions(id, data));

  // 5. The owner's notes to it are in the chat above; the older handled ones stay here, folded.
  const notes = data.notes || [];
  const sent = threads(notes).roots.filter((n) => n.fields.agent === id && n.fields.kind !== 'help' && !isArchived(n)).slice(0, 5);
  const handled = sent.filter((n) => threadState(n, notes).cls === 'st-done');
  if (handled.length) {
    body.append(el('details', { class: 'earlier', 'data-key': `earlier-${id}` },
      el('summary', { text: `Your earlier notes (${handled.length})` }), el('ul', { class: 'notes' }, ...handled.map((n) => noteItem(n, notes)))));
  }
  body.append(el('p', { class: 'fine model' }, `Model: ${modelName(data.roster.models[base])}${base === 'lions-mane' ? ' (analysis: Haiku 5.5, fixed)' : ''}`));
  return body;
}

// ------------------------------------------------------------------ Lion's mane's weekly analyses

/** Where the Game research app runs (its own address: a Codespace's "…-8501.app.github.dev" or localhost:8501).
 *  An address saved in this browser wins; otherwise the one in state/links.json (research_app), for every device. */
const RESEARCH_APP_KEY = 'mycelium.researchApp';
const APP_ADDRESS_RE = /^(https:\/\/[^\s/]+|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/;
function savedApp() {
  try { return localStorage.getItem(RESEARCH_APP_KEY) || ''; } catch { return ''; }
}
function researchApp(data) {
  const shared = String((data && data.links && data.links.research_app) || '').replace(/\/+$/, '');
  return savedApp() || (APP_ADDRESS_RE.test(shared) ? shared : '');
}

/** Monday and Sunday of an ISO week. */
function isoWeekDays(year, week) {
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const monday = new Date(jan4.getTime() - ((jan4.getUTCDay() + 6) % 7) * 86400000 + (week - 1) * 7 * 86400000);
  return [monday, new Date(monday.getTime() + 6 * 86400000)];
}

/** A weekly report's Done part, read into its pieces: the digest's numbers, the top findings (each with its source
 *  link) and the "Also" line. Null when it does not look like a digest (then the text is shown as it is). */
function weeklyParts(done) {
  const lines = done.split('\n').map((l) => l.trim()).filter(Boolean);
  const nums = done.match(/covers ([\d,]+) new items?, ([\d,]+) findings? by ([\d,]+) (?:people|persons?)/);
  const findings = lines.filter((l) => /^\d+\.\s/.test(l)).map((l) => {
    const url = (l.match(/https:\/\/\S+$/) || [])[0] || '';
    return { text: l.replace(/^\d+\.\s+/, '').replace(/\s*https:\/\/\S+$/, ''), url };
  });
  const also = (lines.find((l) => /^Also:/.test(l)) || '').replace(/^Also:\s*/, '');
  if (!nums && !findings.length) return null;
  return { items: nums ? nums[1] : '', findings: nums ? nums[2] : '', people: nums ? nums[3] : '', top: findings, also };
}

/** The box around a mushroom's weeks: the whole list folds too, closed at first (the owner, 2026-12-30). */
function weeksBox(id, title, count) {
  return rememberFold(el('details', { class: 'weeklies' }, el('summary', { class: 'section-h' }, title,
    count ? el('span', { class: 'weeks-n', text: `${count} week${count > 1 ? 's' : ''}` }) : null)), `opened-weeks-${id}`, false);
}

/** One card per week, the newest first (the owner, 2026-12-13: "more übersichtlich and einheitlich"): the week and
 *  its dates, the digest's numbers, the top findings with their sources, then the links to the full analysis. From the
 *  week's latest weekly report (card weekly-game-research-<year>-w<n>); every week starts folded. */
function weeklyList(data) {
  const all = [...(data.olderWeeklies || []), ...data.prints.filter((p) => p.agent === 'lions-mane')];
  const byWeek = new Map();
  for (const p of all) {
    const m = p.task.match(/^weekly-game-research-(\d{4})-w(\d{1,2})$/);
    if (!m) continue;
    const key = `${m[1]}-W${m[2].padStart(2, '0')}`;
    const had = byWeek.get(key);
    if (!had || p.end > had.print.end) byWeek.set(key, { key, year: +m[1], week: +m[2], print: p });
  }
  if (!byWeek.size) return null;
  const weeks = [...byWeek.values()].sort((a, b) => (a.key < b.key ? 1 : -1));
  const app = researchApp(data).replace(/\/+$/, '');
  const box = weeksBox('lions-mane', 'Weekly analyses', weeks.length);
  const fmt = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  weeks.forEach((w) => {
    const [mon, sun] = isoWeekDays(w.year, w.week);
    const done = w.print.parts.Done || '';
    const parts = weeklyParts(done);
    const d = el('details', { class: 'week', 'data-key': `weekly-${w.key}` },
      el('summary', { class: 'week-head' },
        el('span', { class: 'week-name', text: `Week ${w.week}` }),
        el('span', { class: 'week-dates', text: `${fmt(mon)} – ${fmt(sun)} ${w.year}` }),
        parts && parts.items ? el('span', { class: 'week-count', text: `${parts.findings} findings` }) : null));
    d.open = false; // every week starts folded, the newest too (the owner, 2026-12-23)
    const body = el('div', { class: 'week-body' });
    if (parts) {
      if (parts.items) {
        body.append(el('dl', { class: 'week-stats' },
          ...[[parts.items, 'new items'], [parts.findings, 'findings'], [parts.people, 'people']].map(([n, word]) =>
            el('div', {}, el('dt', { text: n }), el('dd', { text: word })))));
      }
      if (parts.top.length) {
        body.append(el('p', { class: 'week-label', text: 'Top findings' }),
          el('ol', { class: 'week-top' }, ...parts.top.map((f) => el('li', {}, rich(f.text),
            f.url ? el('a', { class: 'src', href: f.url, target: '_blank', rel: 'noopener noreferrer', title: f.url, text: 'source ↗' }) : null))));
      }
      if (parts.also) body.append(el('p', { class: 'week-also' }, el('strong', { text: 'Also: ' }), rich(parts.also)));
    } else {
      body.append(el('p', { class: 'pre' }, rich(done || 'No summary in its report.')));
    }
    const report = `reports/weekly/${w.key}.md`;
    const ghLink = (done.match(/https:\/\/github\.com\/[^\s)]+\/reports\/weekly\/[^\s)]+\.md/) || [])[0]
      || `https://github.com/nguhainam/game-research/blob/main/${report}`;
    const full = app ? `${app}/reports/weekly/${w.key}.md` : 'https://github.com/codespaces';
    body.append(el('p', { class: 'week-links' },
      el('a', { class: 'btn-link', href: full, target: '_blank', rel: 'noopener noreferrer',
        title: app ? full : 'Your codespaces: open the Game research one, then its Ports tab (8501). Save its address below to link straight to this week.' },
      app ? 'Full analysis in the app ↗' : 'Open the Game research app ↗'),
      el('a', { class: 'quiet-link', href: ghLink, target: '_blank', rel: 'noopener noreferrer', text: 'The digest on GitHub ↗' })));
    d.append(body);
    box.append(d);
  });
  // The app's address, once per browser: a Codespace or the Mac (localhost) each have their own.
  const input = el('input', { type: 'url', placeholder: 'https://…-8501.app.github.dev', value: savedApp() || app, 'aria-label': 'The Game research app\'s address' });
  const save = el('button', { type: 'button', class: 'small', text: 'Save' });
  const said = el('span', { class: 'fine', role: 'status' });
  save.addEventListener('click', () => {
    const v = input.value.trim().replace(/\/+$/, '');
    if (v && !APP_ADDRESS_RE.test(v)) { said.textContent = 'An address like https://name-8501.app.github.dev or http://localhost:8501'; return; }
    try { if (v) localStorage.setItem(RESEARCH_APP_KEY, v); else localStorage.removeItem(RESEARCH_APP_KEY); } catch { /* private mode */ }
    const fresh = weeklyList(World.data);
    if (fresh) box.replaceWith(fresh);
  });
  box.append(el('details', { class: 'app-address' }, el('summary', { text: app ? 'The app\'s address' : 'Link straight to each week in the app' }),
    el('p', { class: 'fine', text: app && !savedApp() ? `From state/links.json: ${app}. To use another one in this browser (the Mac: http://localhost:8501), paste it here; empty it to go back.` : 'Open the app once (your codespace, Ports tab, port 8501), copy the address from the browser and paste it here: it ends in -8501.app.github.dev. On the Mac: http://localhost:8501. Kept in this browser only.' }),
    el('div', { class: 'row' }, input, save), said));
  return box;
}

// ------------------------------------------------------------------ Fly agaric's weekly workflow reviews (D82)

/** A review print's Done part (agents/fly-agaric.md, "The print's Done"): the verdict, the counts ("Counts: 12.5 h
 *  waiting on you, 6 friction events, …"), the time wasters (numbered, each with its link), the "Also" line, and
 *  part 2 (D128): the "Faster:" line with its lettered points. Null when it does not have that shape (then the text is shown as it is). */
function reviewParts(done) {
  const lines = done.split('\n').map((l) => l.trim()).filter(Boolean);
  const verdict = ((lines.find((l) => /^Week \d+ review:/i.test(l)) || '').replace(/^Week \d+ review:\s*/i, ''));
  const counts = ((lines.find((l) => /^Counts:/.test(l)) || '').replace(/^Counts:\s*/, '')).split(/,\s*|\s+·\s+/)
    .map((c) => c.trim().replace(/\.$/, '').match(/^([\d.,]+(?:\s*(?:h|min|%))?)\s+(.+)$/)).filter(Boolean)
    .map((m) => ({ n: m[1], word: m[2] }));
  const points = (mark) => lines.filter((l) => mark.test(l)).map((l) => {
    const url = (l.match(/https:\/\/\S+$/) || [])[0] || '';
    return { text: l.replace(mark, '').replace(/\s*https:\/\/\S+$/, ''), url };
  });
  const top = points(/^\d+\.\s+/);
  const faster = (lines.find((l) => /^Faster:/.test(l)) || '').replace(/^Faster:\s*/, '');
  const also = (lines.find((l) => /^Also:/.test(l)) || '').replace(/^Also:\s*/, '');
  if (!verdict && !counts.length && !top.length) return null;
  return { verdict, counts, top, also, faster, losses: faster ? points(/^[a-e]\.\s+/) : [] };
}

/** One card per week, the newest first, all folded, like Lion's mane's Weekly analyses (the owner, 2026-12-15: "the
 *  result of fly agarics analysis should be displayed like lions manes weekly analysis"): the week and its dates, the
 *  verdict, the counts, the three biggest time wasters with their links, the fixes it proposes (answered at the top of
 *  this window or in For you), and the whole review in the reader. From the week's latest print of the card
 *  workflow-<year>-w<n>. */
function reviewList(data) {
  const all = [...(data.olderWeeklies || []), ...data.prints].filter((p) => p.agent === 'fly-agaric');
  const byWeek = new Map();
  for (const p of all) {
    const m = p.task.match(/^workflow-(\d{4})-w(\d{1,2})$/);
    if (!m) continue;
    const key = `${m[1]}-w${m[2].padStart(2, '0')}`;
    const had = byWeek.get(key);
    if (!had || p.end > had.print.end) byWeek.set(key, { key, year: +m[1], week: +m[2], print: p });
  }
  const box = weeksBox('fly-agaric', 'Weekly reviews', byWeek.size);
  if (!byWeek.size) {
    box.append(el('p', { class: 'fine', text: 'No review yet. Every Monday Honey fungus writes the review card for the '
      + 'week just ended; it waits for your Start in For you, and the review appears here.' }));
    return box;
  }
  const open = new Set(questionsOf('fly-agaric', data).map((q) => q.question));
  const fmt = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  [...byWeek.values()].sort((a, b) => (a.key < b.key ? 1 : -1)).forEach((w) => {
    const [mon, sun] = isoWeekDays(w.year, w.week);
    const done = w.print.parts.Done || '';
    const parts = reviewParts(done);
    const fixes = w.print.needs || [];
    const d = el('details', { class: 'week', 'data-key': `review-${w.key}` },
      el('summary', { class: 'week-head' },
        el('span', { class: 'week-name', text: `Week ${w.week}` }),
        el('span', { class: 'week-dates', text: `${fmt(mon)} – ${fmt(sun)} ${w.year}` }),
        fixes.length ? el('span', { class: 'week-count', text: `${fixes.length} fix${fixes.length > 1 ? 'es' : ''}` }) : null));
    d.open = false; // every week starts folded, the newest too (the owner, 2026-12-18)
    const body = el('div', { class: 'week-body' });
    if (parts) {
      if (parts.verdict) body.append(el('p', { class: 'week-verdict' }, rich(parts.verdict)));
      if (parts.counts.length) {
        body.append(el('dl', { class: `week-stats${parts.counts.length === 4 ? ' n4' : ''}` },
          ...parts.counts.map((c) => el('div', {}, el('dt', { text: c.n }), el('dd', { text: c.word })))));
      }
      const list = (rows) => el('ol', { class: 'week-top' }, ...rows.map((f) => el('li', {}, rich(f.text),
        f.url ? el('a', { class: 'src', ...linkTarget(f.url), rel: 'noopener noreferrer', title: f.url, text: 'source ↗' }) : null)));
      if (parts.top.length) body.append(el('p', { class: 'week-label', text: 'Biggest time wasters' }), list(parts.top));
      if (parts.also) body.append(el('p', { class: 'week-also' }, el('strong', { text: 'Also: ' }), rich(parts.also)));
      if (parts.faster) { // part 2, from the week's chats (D128)
        body.append(el('p', { class: 'week-label', text: 'Faster at the same quality' }), el('p', { class: 'week-also' }, rich(parts.faster)));
        if (parts.losses.length) body.append(list(parts.losses));
      }
    } else {
      body.append(el('p', { class: 'pre' }, rich(done || 'No summary in its report.')));
    }
    if (fixes.length) {
      body.append(el('p', { class: 'week-label', text: 'Fixes it proposes' }),
        el('ol', { class: 'week-top' }, ...fixes.map((f) => el('li', {}, rich(f.question || f.title || ''),
          el('span', { class: 'src', text: open.has(f.question) ? ' · waits for your answer, at the top' : isSettled(f) ? ' · settled' : ' · answered' })))));
    }
    const review = `findings/workflow/${w.key}.md`;
    body.append(el('p', { class: 'week-links' },
      el('a', { class: 'btn-link', ...linkTarget(repoFileUrl(review)), rel: 'noopener noreferrer', text: 'The whole review' }),
      el('a', { class: 'quiet-link', ...linkTarget(repoFileUrl(w.print.path)), rel: 'noopener noreferrer', text: 'Its report' })));
    d.append(body);
    box.append(d);
  });
  return box;
}

function renderTimeline(data) {
  const ol = $('timeline');
  ol.replaceChildren();
  if (!data.events.length) {
    ol.append(el('li', { class: 'empty', text: 'No events yet.' }));
    return;
  }
  const lastDay = berlinDay(data.events[data.events.length - 1].date);
  const day = data.events.filter((e) => berlinDay(e.date) === lastDay).reverse();
  $('today-h').textContent = lastDay === berlinDay(new Date())
    ? 'What happened today?' : `What happened on ${lastDay}?`;
  renderDayBrief(data, lastDay);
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

/** Drop a card the owner does not want done, or bring a dropped one back (D51): a note Honey fungus carries out. It
 *  sets the card's state (dropped, or open again) and tells a mushroom working on it to stop. */
function dropFold(c) {
  const back = c.state === 'dropped';
  const form = el('div', { class: 'form' });
  const d = el('details', { class: 'start-card drop-card' }, el('summary', { text: back ? 'Bring back' : 'Drop…' }), form);
  d.addEventListener('toggle', () => {
    if (!d.open || form.children.length) return;
    const why = textBox(back ? 'Anything to add (optional)' : 'Why (optional)');
    const holder = c.state === 'taken' && c.takenBy ? agentLabel(c.takenBy) : '';
    form.append(
      el('p', { class: 'fine', text: back
        ? 'It goes back to Waiting, and its mushroom can take it again.'
        : `Nobody will do it. It moves to Dropped, where you can bring it back.${holder ? ` ${holder} is working on it: it is told to stop, free the Mac and leave what it made unmerged.` : ''}` }),
      why,
      sendButton(back ? `Bring back ${c.id}` : `Drop ${c.id}`, () => {
        const fields = { kind: back ? 'restore' : 'drop', task: c.id, text: why.value.trim() };
        return { title: noteTitle(fields, `${back ? 'bring back' : 'drop'} ${c.id}`), fields };
      }));
  });
  return d;
}

/** Which board groups are unfolded (D53): Being worked on, Waiting and Blocked by default, Done and Dropped folded.
 *  A tap changes it, kept on this browser, and the page's redraws keep it. */
const BOARD_KEY = 'mycelium.boardOpen';
const BOARD_DEFAULT = { taken: true, open: true, blocked: true, done: false, dropped: false };
function boardOpen() {
  try { return { ...BOARD_DEFAULT, ...JSON.parse(localStorage.getItem(BOARD_KEY) || '{}') }; } catch { return { ...BOARD_DEFAULT }; }
}

// ------------------------------------------------------------------ the milestones (D81, D145)

const MS_STATUS = {
  done: { icon: '✓', word: 'Done', cls: 'ms-done' },
  now: { icon: '▶', word: 'Being built', cls: 'ms-now' },
  next: { icon: '◎', word: 'Next', cls: 'ms-next' },
  planned: { icon: '○', word: 'Planned', cls: 'ms-planned' },
  deferred: { icon: '⏸', word: 'Deferred', cls: 'ms-later' },
  'not scheduled': { icon: '–', word: 'Not scheduled', cls: 'ms-later' },
  'roadmap only': { icon: '–', word: 'Roadmap only', cls: 'ms-later' },
  'nothing built': { icon: '∅', word: 'Nothing built', cls: 'ms-later' },
  merged: { icon: '⇢', word: 'Merged', cls: 'ms-later' },
};

const STEP_STATUS = {
  done: { icon: '✓', word: 'Done' },
  built: { icon: '◆', word: 'Built' }, // finished, its pull request not merged yet (D159)
  doing: { icon: '▶', word: 'Doing' },
  open: { icon: '○', word: 'To do' },
  blocked: { icon: '⛔', word: 'Blocked' },
  skipped: { icon: '–', word: 'Not built' },
};

/** The task card that builds a milestone: build-pixel-m15, build-pixel-m14-5 (Turkey tail's cards). */
function milestoneCard(id, data) {
  return (data.cards || []).find((c) => c.id === `build-pixel-m${id.replace('.', '-')}`) || null;
}

/** A milestone's steps as they are now. pixel's main has them with the state they had at the last merge; the builder's
 *  progress files (state/progress/build-pixel-m26.json, also build-pixel-m25-first.json) are newer, and may know a step that
 *  main does not have yet. A step is "built" from the builder's word until main has it as done, never from a pull request:
 *  one can hold several steps (D159). */
function milestoneSteps(m, data) {
  const steps = (m.steps || []).map((s) => ({ ...s }));
  if (m.status === 'done') return steps;
  const own = `build-pixel-m${m.id.replace('.', '-')}`;
  const files = Object.values(data.progress || {})
    .filter((p) => p.card === own || (p.card.startsWith(`${own}-`) && !/^\d/.test(p.card.slice(own.length + 1))))
    .sort((a, b) => String(a.updated).localeCompare(String(b.updated)));
  for (const p of files) {
    let at = -1;
    for (const s of p.steps) {
      const i = steps.findIndex((x) => x.id && x.id === s.step);
      if (i >= 0) {
        if (steps[i].status !== 'done') steps[i].status = s.status;
        at = i;
      } else if (p.card === own) {
        steps.splice(++at, 0, { id: s.step, name: '', what: 'A step from the builder\'s list; pixel\'s plan on GitHub does not describe it yet.', status: s.status, prs: [] });
      }
    }
  }
  return steps;
}

/** pixel's milestones on their way: done (in the order they were finished), now (their build card is taken), next (planned,
 *  in the order pixel's plan builds them), later (put off without a date), and left (merged into another, or nothing
 *  built), which the timeline in the sky leaves out. */
function milestonePath(data) {
  const src = data.milestones || {};
  const order = new Map((src.order || []).map((id, i) => [id, i]));
  const path = { done: [], now: [], next: [], later: [], left: [] };
  for (const m of src.milestones || []) {
    const card = milestoneCard(m.id, data);
    const steps = milestoneSteps(m, data);
    const real = steps.filter((s) => s.status !== 'part');
    const group = m.status === 'done' ? 'done' : ['merged', 'nothing built'].includes(m.status) ? 'left'
      : card && card.state === 'taken' ? 'now' : m.status === 'planned' ? 'next' : 'later';
    path[group].push({ m, card, steps, total: real.length, ready: real.filter((s) => ['done', 'skipped'].includes(s.status)).length,
      built: real.filter((s) => s.status === 'built').length, share: progressOf(real) });
  }
  const place = (x) => (order.has(x.m.id) ? order.get(x.m.id) : order.size + Number(x.m.id));
  path.done.sort((a, b) => a.m.done.localeCompare(b.m.done) || Number(a.m.id) - Number(b.m.id));
  path.now.sort((a, b) => place(a) - place(b));
  path.next.sort((a, b) => place(a) - place(b));
  return path;
}

function milestoneDay(m) {
  return m.done ? new Date(`${m.done}T12:00:00Z`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '';
}

/** A step's name in the lists: 26.4, Exit, or PR 1 for a milestone built in numbered pull requests. */
function stepLabel(s) {
  return /^\d+$/.test(s.id) ? `PR ${s.id}` : s.id || s.name;
}

/** One milestone's steps, folded: each with its state, its description and its pull requests. */
function milestoneStepList(x, open) {
  if (!x.steps.length) return el('p', { class: 'ms-meta', text: 'Its steps are not written yet.' });
  const groups = stepGroups(x);
  const ol = el('ol', { class: 'ms-steps' });
  const into = (list, steps) => { for (const s of steps) list.append(stepItemOf(s)); return list; };
  if (!groups.length) into(ol, x.steps);
  for (const g of groups) ol.append(pullRequestItem(g, x.m.id, into));
  const rest = groups.length ? x.steps.filter((s) => s.status !== 'part' && !groups.some((g) => g.steps.includes(s))) : [];
  if (rest.length) { ol.append(el('li', { class: 'ms-part', text: 'In none of these pull requests' })); into(ol, rest); }
  const ready = groups.filter((g) => g.status === 'done').length;
  const said = `${x.ready} of ${x.total} done${x.built ? `, ${x.built} more built, not merged yet` : ''}`;
  const details = el('details', { class: 'ms-more', 'data-key': `milestone-${x.m.id}` },
    el('summary', { text: groups.length ? `Pull requests: ${ready} of ${groups.length} done · steps: ${said}` : `Steps: ${said}` }), ol);
  details.open = open;
  return details;
}

/** A milestone's pull requests with their steps (D169), when pixel's plan says which steps go together. One is done when all
 *  its steps are, and doing as soon as one of them is begun. */
function stepGroups(x) {
  return (x.m.groups || []).map((g) => {
    const steps = g.steps.map((id) => x.steps.find((s) => s.id === id)).filter(Boolean);
    const all = (...states) => steps.every((s) => states.includes(s.status));
    const status = all('skipped') ? 'skipped' : all('done', 'skipped') ? 'done' : all('done', 'built', 'skipped') ? 'built'
      : steps.some((s) => s.status === 'blocked') ? 'blocked' : all('open', 'skipped') ? 'open' : 'doing';
    return { id: g.id, steps, status, prs: [...new Set(steps.flatMap((s) => s.prs))] };
  }).filter((g) => g.steps.length);
}

/** One pull request in the list: its state and the names of its steps; the steps themselves fold under it. */
function pullRequestItem(g, milestone, into) {
  const st = STEP_STATUS[g.status] || STEP_STATUS.open;
  const ready = g.steps.filter((s) => ['done', 'skipped'].includes(s.status)).length;
  const fold = el('details', { class: 'ms-pr-steps', 'data-key': `milestone-${milestone}-pr-${g.id}` },
    el('summary', { text: g.steps.length === 1 ? `Step ${g.steps[0].id}` : `${g.steps.length} steps${ready ? `, ${ready} done` : ''}` }),
    into(el('ol', { class: 'ms-steps' }), g.steps));
  return el('li', { class: `ms-step ms-pr step-${g.status}` },
    el('span', { class: 'step-state', text: `${st.icon} ${st.word}` }),
    el('div', { class: 'step-body' },
      el('p', { class: 'step-name' }, el('span', { class: 'step-id', text: `PR ${g.id}` }),
        el('strong', { text: g.steps.map((s) => s.name || s.what).join(' · ') })),
      pullRequestLinks(g.prs), fold));
}

function pullRequestLinks(prs) {
  return prs.length ? el('p', { class: 'step-prs' }, ...prs.flatMap((n, i) => [i ? ' ' : '',
    safeLink(`https://github.com/${CONFIG.owner}/pixel/pull/${n}`, `#${n}`)])) : null;
}

/** One step in the list: its state, its description and its pull requests. */
function stepItemOf(s) {
  if (s.status === 'part') return el('li', { class: 'ms-part', text: s.name });
  const st = STEP_STATUS[s.status] || STEP_STATUS.open;
  const label = s.id ? stepLabel(s) : '';
  return el('li', { class: `ms-step step-${s.status}` },
    el('span', { class: 'step-state', text: `${st.icon} ${st.word}` }),
    el('div', { class: 'step-body' },
      el('p', { class: 'step-name' }, label ? el('span', { class: 'step-id', text: label }) : null, s.name ? el('strong', { text: s.name }) : s.what),
      s.name && s.what ? el('p', { class: 'step-what', text: s.what }) : null,
      s.status === 'built' ? el('p', { class: 'step-what', text: 'Finished and tested; its pull request is not merged yet.' }) : null,
      pullRequestLinks(s.prs)));
}

/** pixel's milestones, past and future, each with its summary and its steps (state/milestones.json, copied from pixel's
 *  documents by tools/milestones.py; the owner, 2026-12-15: "display all the milestones (past and future) with a summary so i
 *  have an overview"; 2026-12-30: with "the milestone steps/PR with descriptions. Which are done, doing, to be done"), in the
 *  timeline's order. Every one whose build card is taken is "Being built" (milestone 18 was built beside the 3D ones). */
function renderMilestones(data) {
  const box = $('milestones');
  const m = data.milestones;
  if (!m || !Array.isArray(m.milestones) || !m.milestones.length) {
    box.replaceChildren(el('p', { class: 'fine', text: 'No milestones yet: the Mac runner copies them from pixel\'s '
      + 'docs/MILESTONES.md every 10 minutes (state/milestones.json).' }));
    return;
  }
  const path = milestonePath(data);
  const read = new Date(m.read);
  const head = el('p', { class: 'fine ms-head' },
    `${path.done.length} done · ${path.now.length ? `${path.now.length} being built · ` : ''}${path.next.length} to come · ${path.later.length} put off. From pixel's `,
    el('a', { ...linkTarget(`https://github.com/${CONFIG.owner}/pixel/blob/main/${m.source}`), rel: 'noopener noreferrer', text: m.source }),
    ` at ${m.commit}${Number.isNaN(+read) ? '' : `, read ${ago(read)}`}.`);
  const row = (x, key) => {
    const st = MS_STATUS[key] || MS_STATUS.planned;
    const when = milestoneDay(x.m);
    const meta = [x.m.size && `Size ${x.m.size}`, x.m.features && x.m.features !== '—' && `Features: ${x.m.features}`,
      x.m.status !== 'done' && x.m.needs && x.m.needs !== '—' && `Needs: ${x.m.needs}`].filter(Boolean).join(' · ');
    const pills = el('p', { class: 'pills' });
    if (x.m.link) pills.append(pill(x.m.link, '📄', 'Plan'));
    if (x.card) {
      const b = el('button', { type: 'button', class: 'pill', text: `🗂 ${x.card.id} · ${x.card.state}` });
      b.addEventListener('click', () => {
        boardTab('tasks');
        const target = document.querySelector(`#board .card[data-card="${CSS.escape(x.card.id)}"]`);
        if (target) reveal(target);
      });
      pills.append(b);
    }
    let bar = null;
    if (x.share !== null && (key === 'now' || ((x.ready || x.built) && x.m.status !== 'done'))) {
      const fill = el('span', { class: 'pbar-fill' });
      fill.style.clipPath = `inset(0 ${100 - Math.round(x.share * 100)}% 0 0)`;
      bar = el('div', { class: 'pbar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100',
        'aria-valuenow': String(Math.round(x.share * 100)), 'aria-label': `Milestone ${x.m.id}` }, fill);
    }
    return el('li', { class: `ms ${st.cls}${key === 'now' || key === 'next' ? ' ms-focus' : ''}`, 'data-ms': x.m.id },
      el('div', { class: 'ms-top' },
        el('span', { class: 'ms-n', text: x.m.id }),
        el('strong', { class: 'ms-name', text: x.m.name }),
        el('span', { class: `ms-badge ${st.cls}`, text: `${st.icon} ${st.word}${when ? ` ${when}` : ''}` })),
      bar,
      x.m.summary && x.m.summary !== x.m.name ? el('p', { class: 'ms-sum', text: x.m.summary }) : null,
      meta ? el('p', { class: 'ms-meta', text: meta }) : null,
      ['merged', 'nothing built'].includes(x.m.status) ? null : milestoneStepList(x, key === 'now'),
      pills.children.length ? pills : null);
  };
  const parts = [['Done', path.done, () => 'done'], ['Now', path.now, () => 'now'],
    ['Next, in the order they are built', path.next, (_, i) => (i ? 'planned' : 'next')],
    ['Put off, no date', path.later, (x) => x.m.status], ['No milestone of their own', path.left, (x) => x.m.status]];
  box.replaceChildren(head, ...parts.filter(([, list]) => list.length).flatMap(([title, list, key]) => [
    el('h3', { class: 'ms-h', text: title }), el('ol', { class: 'ms-list' }, ...list.map((x, i) => row(x, key(x, i))))]));
}

/** How far a list of steps is (D61): done, built (D159) and skipped whole, the one being done half. */
function progressOf(steps) {
  if (!steps || !steps.length) return null;
  const got = steps.reduce((n, s) => n + (['done', 'built', 'skipped'].includes(s.status) ? 1 : s.status === 'doing' ? 0.5 : 0), 0);
  return Math.max(0, Math.min(1, got / steps.length));
}

function renderBoard(data) {
  const box = $('board');
  box.replaceChildren();
  const planned = new Map((data.roadmap && Array.isArray(data.roadmap.next) ? data.roadmap.next : [])
    .filter((s) => s.card).map((s, i) => [s.card, i]));
  // Waiting and Blocked: the order the mushrooms take them in (tools/card.py's rank, D47: ready before waiting, then
  // must-fix, review, other fix cards, the rest), and within one kind the Stargazer's order, then the oldest first.
  // The Stargazer's plan alone came first before (D56), but it is only as new as its last run: a card made or joined
  // since (fix-pixel-392, 2026-12-15) sank below cards that wait for it.
  const pos = (c) => (planned.has(c.id) ? planned.get(c.id) : Infinity);
  const bySteps = (x, y) => {
    const a = cardRank(x, data.cards), b = cardRank(y, data.cards);
    return a[0] - b[0] || a[1] - b[1] || pos(x) - pos(y) || a[2] - b[2] || (a[3] < b[3] ? -1 : a[3] > b[3] ? 1 : 0);
  };
  const ended = new Map();
  for (const e of data.events) if (e.task) ended.set(e.task, Math.max(ended.get(e.task) || 0, e.date.getTime()));
  const endOf = (c) => ended.get(c.id) || (c.made ? c.made.getTime() : 0);
  const byEnd = (x, y) => endOf(y) - endOf(x);
  const unfolded = boardOpen();
  const groups = [
    ['taken', 'Being worked on'], ['open', 'Waiting'], ['blocked', 'Blocked'], ['done', 'Done'], ['dropped', 'Dropped'],
  ];
  for (const [state, title] of groups) {
    // Cards in the order of the steps (D56): waiting and blocked ones in the Stargazer's order
    // (then the cards it has not placed, in card.py's order, D47); taken ones in card.py's order; done and dropped ones
    // by when they ended, the latest first. Each still shows when it was made (D33).
    const cards = data.cards.filter((c) => c.state === state)
      .sort(state === 'done' || state === 'dropped' ? byEnd : state === 'taken' ? byRank(data.cards) : bySteps);
    if (!cards.length) continue;
    // Every group folds (D53); Done and Dropped (D51) start folded: off the board, but there to look at or bring back.
    const col = el('details', { class: `col ${state}` }, el('summary', {},
      el('span', { class: 'col-title', text: title }), el('span', { class: 'col-n', text: String(cards.length) })));
    col.open = Boolean(unfolded[state]);
    col.addEventListener('toggle', () => {
      const now = boardOpen();
      now[state] = col.open;
      localStorage.setItem(BOARD_KEY, JSON.stringify(now));
    });
    for (const c of cards) {
      const item = el('div', { class: 'card', 'data-card': c.id });
      item.append(el('p', { class: 'cid' }, sprite(agentInfo(c.for).sprite, 'small'),
        safeLink(repoFileUrl(c.path), c.id)));
      const made = c.made ? ` · made ${berlinDay(c.made)} ${clock(c.made)}` : '';
      item.append(el('p', { class: 'for', text: `for ${agentLabel(c.takenBy || c.for)}${made}` }));
      if (c.parts.What) item.append(el('p', { class: 'what' }, rich(c.parts.What.split(/(?<=\.)\s/)[0])));
      if (c.parts['Wait for'] && state === 'open') item.append(el('p', { class: 'wait' }, el('strong', { text: 'Waits for: ' }), rich(c.parts['Wait for'])));
      const after = state === 'open' ? cardUnmet(c, data.cards) : [];
      if (after.length) item.append(el('p', { class: 'wait' }, el('strong', { text: 'Comes after: ' }), after.join(', ')));
      if (c.touches.length && ['open', 'taken'].includes(state)) item.append(el('p', { class: 'for', text: `changes ${c.touches.join(', ')}` }));
      if (data.connected && ['open', 'taken'].includes(state) && c.for && AGENTS.some((a) => a.id === agentInfo(c.for).id)) {
        const who = c.takenBy || c.for;
        const form = el('div', { class: 'form' });
        const d = el('details', { class: 'start-card' }, el('summary', { text: `Start ${agentLabel(who)}` }), form);
        d.addEventListener('toggle', () => { if (d.open && !form.children.length) form.append(...startForm(who, data, c.id)); });
        item.append(d);
      }
      if (state === 'dropped' && c.parts.Dropped) item.append(el('p', { class: 'wait' }, rich(c.parts.Dropped)));
      // A Drop or Bring back sent but not done yet: shown at once, so the owner sees it worked (Honey fungus carries
      // it out within about a minute, then the card moves).
      const pending = (data.notes || []).find((n) => n.state === 'open' && ['drop', 'restore'].includes(n.fields.kind) && n.fields.task === c.id);
      if (pending) {
        item.classList.add('pending');
        item.append(el('p', { class: 'pending-line' }, el('span', { class: 'badge st-work', text: pending.fields.kind === 'drop' ? '⏳ Dropping' : '⏳ Coming back' }),
          ` Honey fungus does it within about a minute (note #${pending.number}).`));
      } else if (data.connected && ['open', 'taken', 'blocked', 'dropped'].includes(state)) item.append(dropFold(c));
      col.append(item);
    }
    box.append(col);
  }
  if (!box.children.length) box.append(el('p', { class: 'empty', text: 'No task cards.' }));
}

// ------------------------------------------------------------------ the page

let bannerTimer = null;
function showBanner(text, kind = 'info') {
  const b = $('banner');
  b.textContent = text;
  b.className = `banner ${kind}`;
  b.hidden = !text;
  clearTimeout(bannerTimer);
  if (text && kind !== 'error' && kind !== 'wait') bannerTimer = setTimeout(() => { b.hidden = true; }, 9000);
}

function setSetup(open) {
  if (open) openPanel('settings'); else closeDialog();
}

/** Why the last load failed, shown in Settings next to the token: the red bar at the top sits under the dialog. */
function tokenError(text) {
  const e = $('token-error');
  e.textContent = text ? `Could not load: ${text}` : '';
  e.hidden = !text;
}

function dayLine() {
  const d = new Date();
  return `${d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'short', timeZone: TZ })}, ${clock(d)}`;
}

let DEMO = null;

/** A name for a fold that stays the same when the page is drawn again: its own data-key, else the nearest keyed or
 *  named box around it plus the fold's kind and summary (without the "… ago" part), counted in order. */
function foldKey(d, seen) {
  if (d.dataset.key) return d.dataset.key;
  let host = d.parentElement;
  while (host && !host.dataset.key && !host.id) host = host.parentElement;
  const s = d.querySelector(':scope > summary');
  const words = s ? s.textContent.split('·')[0].replace(/\d+/g, '#').trim() : '';
  const base = `${host ? host.dataset.key || host.id : ''}|${d.className}|${words}`;
  const n = (seen.get(base) || 0) + 1;
  seen.set(base, n);
  return `${base}|${n}`;
}

/** Draws again without the page jumping: the folds you opened or closed, where you scrolled (page and window) and
 *  the field you were in stay as they were (the live news of D31 redraws a lot). */
function keepView(draw) {
  const folds = new Map();
  let seen = new Map();
  for (const d of document.querySelectorAll('details')) folds.set(foldKey(d, seen), d.open);
  const body = $('dlg-body');
  const view = { y: window.scrollY, dlg: body.scrollTop, focus: document.activeElement && document.activeElement.id };
  const out = draw();
  const restore = () => {
    seen = new Map();
    for (const d of document.querySelectorAll('details')) {
      const k = foldKey(d, seen);
      if (folds.has(k) && d.open !== folds.get(k)) d.open = folds.get(k);
    }
    body.scrollTop = view.dlg;
    if (Math.abs(window.scrollY - view.y) > 1) window.scrollTo(0, view.y);
    if (view.focus && $(view.focus) && document.activeElement !== $(view.focus)) $(view.focus).focus({ preventScroll: true });
  };
  if (out && typeof out.then === 'function') return out.then((v) => { restore(); return v; });
  restore();
  return out;
}

async function run(keepBanner = false, quiet = false) {
  drawSprite($('logo'), 'fly-agaric');
  $('subtitle').textContent = dayLine();
  if (!keepBanner) showBanner('');
  $('repo-name').textContent = `${CONFIG.owner}/${CONFIG.repo}`;
  const demo = new URLSearchParams(location.search).has('demo');
  const token = localStorage.getItem(TOKEN_KEY);
  let source;
  if (demo) {
    // One sample source for the whole visit, so a note sent in the demo stays until the page is reloaded.
    source = DEMO || (DEMO = new DemoSource());
    if (!keepBanner) showBanner('Demo: made-up sample data, not your agents. Notes are not sent. Open the page without "?demo" to see yours.', 'demo');
  } else if (token) {
    source = new GitHubSource(token);
  } else {
    const empty = { brief: null, prints: [], events: [], cards: [], roster: { models: {}, sessions: {} }, notes: [],
      notesError: 'Connect first (Settings ⚙).' };
    renderNeeds(empty);
    renderNotes(empty);
    renderTimeline(empty);
    renderBoard(empty);
    renderMilestones(empty);
    buildWorld(empty);
    setSetup(true);
    $('foot').textContent = 'Not connected yet: the forest is asleep.';
    return;
  }
  if (!quiet) $('foot').textContent = 'Loading…';
  // The read marks shared by the owner's devices (marks.js), once per visit; the live check keeps them current.
  if (Marks.loaded) Marks.source = source;
  const marksRead = Marks.loaded ? null : marksLoad(source);
  try {
    const data = await loadAll(source);
    await marksRead;
    data.connected = true;
    KitPics.source = source;
    IdeaFiles.source = source;
    if (source.keepsPictures) KitPics.prune(data.kits).catch(() => {});
    World.data = data; // the roster is needed while drawing the notes (stuck notes), before the forest is built
    // The Mac's live feed (D75): read at each load; the 10-second check (live.js) keeps it current in between.
    if (source.readFeed) {
      const f = await source.readFeed().catch(() => null);
      if (f && (!World.feed || !(feedTime(World.feed.updated) > feedTime(f.updated)))) World.feed = f;
    }
    // The cloud builders' own steps (D147); one that ended keeps its last ones.
    if (source.readCloudFeeds) await source.readCloudFeeds(cloudOnes(data, true)).catch(() => false);
    sendNote = (title, body, labels) => source.sendNote(title, body, labels);
    archiveNote = (number, on) => source.archiveNote(number, on);
    readFile = demo
      ? async (f) => {
        const t = f.repo.toLowerCase() === CONFIG.repo ? await source.text({ path: f.path }).catch(() => null) : null;
        if (t == null) throw new Error('The demo has only its sample files. Connect your token to read the real documents.');
        return t;
      }
      : (f) => source.file(f);
    keepView(() => {
      renderNeeds(data);
      renderNotes(data);
      sporesCounts(data);
      renderTimeline(data);
      renderBoard(data);
      renderMilestones(data);
      buildWorld(data);
      renderStars(data);
      showAsleep(data, demo);
    });
    kitsNews(data);
    drawStudio(false); // Veiled lady's list, when its window is open (kits.js)
    ideasNews(data);
    drawIdeas(false); // Liberty cap's (ideas.js)
    const where = demo ? 'the sample data' : `${CONFIG.owner}/${CONFIG.repo} (${CONFIG.branch})`;
    $('foot').textContent = `Read from ${where} at ${clock(new Date())}; it checks for news every 10 seconds. ` +
      `Events of the last ${CONFIG.days} days with events. Nothing is stored outside this browser.`;
    tokenError('');
    liveAfterLoad(data, source, demo);
    if (data.notesRetry) liveRetrySoon();
    afterLoad(data, source, demo);
  } catch (err) {
    if (quiet) return; // a background refresh that failed: keep what is shown, try again later
    if (err instanceof RateLimited) {
      // Not the token: keep what is shown (if anything), say why, and load again when GitHub allows it.
      showBanner(err.message, 'wait');
      $('foot').textContent = `Waiting for GitHub until ${clock(new Date(err.at))}.`;
      clearTimeout(run.retry);
      run.retry = setTimeout(() => run(), err.at - Date.now());
      return;
    }
    showBanner(err.message, 'error');
    tokenError(demo ? '' : err.message);
    setSetup(!demo);
    if (!demo) $('token-error').scrollIntoView({ block: 'center' });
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
  KitPics.forget();
  showBanner('Token and cached files removed from this browser.');
  setSetup(true);
});

// The top bar's icons, drawn as pixel art on a 10 by 10 grid (the owner, 2026-12-12: "re-draw the icons").
const HUD_ICONS = {
  letter: ['', '##########', '##......##', '#.#....#.#', '#..#..#..#', '#...##...#', '#........#', '#........#', '##########', ''],
  bell: ['....##....', '...####...', '..######..', '..######..', '..######..', '.########.', '.########.', '##########', '', '....##....'],
  refresh: ['...####.#.', '.##....##.', '.#....###.', '#.........', '#.........', '#........#', '#........#', '.#......#.', '.##....##.', '...####...'],
  info: ['...####...', '.########.', '.###..###.', '##########', '####..####', '####..####', '####..####', '.###..###.', '.########.', '...####...'],
  gear: ['....##....', '.##.##.##.', '.########.', '..##..##..', '####..####', '####..####', '..##..##..', '.########.', '.##.##.##.', '....##....'],
};

function drawHudIcons() {
  for (const c of document.querySelectorAll('canvas.hud-ico')) {
    const rows = HUD_ICONS[c.dataset.icon];
    if (!rows) continue;
    c.width = 10;
    c.height = 10;
    const g = c.getContext('2d');
    g.fillStyle = '#f6efe2';
    rows.forEach((r, y) => [...r].forEach((ch, x) => { if (ch === '#') g.fillRect(x, y, 1, 1); }));
  }
}
drawHudIcons();

/** Writes a top-bar button's count (empty hides it). */
function hudCount(id, text) {
  const n = $(id) && $(id).querySelector('.hud-n');
  if (n) n.textContent = text;
}

$('settings').addEventListener('click', () => { World.opener = $('settings'); openPanel('settings'); });
$('asleep').addEventListener('click', () => openTree());
for (const t of ['for', 'from']) $(`tab-${t}`).addEventListener('click', () => sporesTab(t));
for (const t of ['tasks', 'milestones']) $(`tab-${t}`).addEventListener('click', () => boardTab(t));
$('hud-letters').addEventListener('click', () => { World.opener = $('hud-letters'); openPanel('letters'); });
$('refresh').addEventListener('click', () => run());

// The loading screen (the owner, 2026-12-12): while the page first loads, only the mushrooms show, hopping in a row;
// no buttons. Once the forest is drawn the screen fades out and the page fades in (style.css, .loading).
for (const key of Object.keys(PALETTES)) {
  const c = document.createElement('canvas');
  drawSprite(c, key);
  $('loading-row').append(c);
}

function hideLoading() {
  const l = $('loading');
  if (!l || l.classList.contains('gone')) return;
  // Two frames, so the forest has been painted before it shows.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    document.body.classList.remove('booting');
    l.classList.add('gone');
    setTimeout(() => l.remove(), 600);
  }));
}

// world.js loads after this file; start once every script has run. If GitHub is very slow, the page shows after 20
// seconds anyway, with "Loading…" at its foot.
document.addEventListener('DOMContentLoaded', () => {
  setTimeout(hideLoading, 20000);
  run().finally(hideLoading);
});
