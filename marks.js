// Marks: what the owner has read, shared by all their devices (the owner, 2026-12-13: "when I read them on phone, it
// should also be read on desktop"). One closed issue in the repo, "state: read marks" with the label "read-marks",
// holds the marks as one JSON line: the newest notification seen in the bell, and short fingerprints of the letters,
// replies, For you items and hidden asks already seen; and for each mushroom's chat the time up to which it was read
// (`chats`, note #642), which only moves forward. This browser keeps a copy; a change is written to the issue a
// moment later (read first, then the union written back, so two devices never undo each other). The live check
// (live.js) sees another device's change within about 10 seconds and redraws the counts, the bell and the toast.
// No mushroom acts on this issue: its title does not start with "note" and it is closed (tools/notify.py and Honey
// fungus read only notes).

/* global World, collectNeeds, showUnread, updateHudLetters, updateBell, renderNeeds, sporesCounts, buildFloor, $ */

const MARKS_KEY = 'mycelium.marks';
const MARKS_TITLE = 'state: read marks';
const MARKS_LABEL = 'read-marks';
const MARKS_KINDS = { letters: 600, replies: 600, needs: 600, asks: 200 }; // the newest this many of each are kept
const MARKS_MINE_KEY = 'mycelium.marks.mine';
const MARKS_SURE = 10 * 60000; // ms: a mark made here is put back this long if another device's write lost it
const MARKS_WRITE_AFTER = 1500; // ms: several marks at once become one write

const Marks = { asksChanged: false, toastItems: null, m: null, mine: null, sets: null, fresh: false, loaded: false, stamp: '', number: null, source: null, timer: null, writing: false };

/** A short fingerprint of a key (FNV-1a, 32 bits, base 36): the issue stays small and holds no question text. */
function markHash(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}

function marksEmpty() {
  return { notices: '', letters: [], replies: [], needs: [], asks: [], chats: {} };
}

/** Reads a marks object from anything (the issue's body or this browser's copy); unknown parts are dropped. */
function marksClean(x) {
  const m = marksEmpty();
  if (!x || typeof x !== 'object') return m;
  if (typeof x.notices === 'string' && !Number.isNaN(Date.parse(x.notices))) m.notices = x.notices;
  for (const k of Object.keys(MARKS_KINDS)) if (Array.isArray(x[k])) m[k] = x[k].filter((v) => typeof v === 'string').slice(-MARKS_KINDS[k]);
  if (x.chats && typeof x.chats === 'object') {
    for (const [id, t] of Object.entries(x.chats)) {
      if (/^[a-z][a-z0-9-]*$/.test(id) && typeof t === 'string' && !Number.isNaN(Date.parse(t))) m.chats[id] = t;
    }
  }
  return m;
}

function marksParse(body) {
  const line = (body || '').split('\n').find((l) => l.startsWith('marks: '));
  if (!line) return null;
  try { return marksClean(JSON.parse(line.slice(7))); } catch { return null; }
}

function marksBody(m) {
  return ['<!-- What the owner has read on the Mycelium page, shared by their devices (site/marks.js). The page writes it; no mushroom acts on it. -->',
    `marks: ${JSON.stringify(m)}`].join('\n');
}

/** This browser's marks. The first time, the older per-browser lists are taken over (as fingerprints). */
function marks() {
  if (Marks.m) return Marks.m;
  let m = null;
  try { m = JSON.parse(localStorage.getItem(MARKS_KEY)); } catch { m = null; }
  if (m) {
    Marks.m = marksClean(m);
  } else {
    const old = (key) => { try { const v = JSON.parse(localStorage.getItem(key)); return Array.isArray(v) ? v : null; } catch { return null; } };
    const letters = old('mycelium.seen.letters');
    const replies = old('mycelium.seen.replies');
    Marks.m = marksClean({
      notices: localStorage.getItem('mycelium.seenNotices') || '',
      letters: (letters || []).map(markHash), replies: (replies || []).map(markHash),
      needs: (old('mycelium.seenNeeds') || []).map(markHash), asks: (old('mycelium.hiddenAsks') || []).map(markHash),
    });
    // Never here before: what is waiting now counts as read, once the shared marks are known (see unread in live.js).
    Marks.fresh = !letters && !replies;
  }
  Marks.sets = null;
  return Marks.m;
}

/** What was read on this device and may not be in the shared list yet: kind -> { mark: when }. Only these are ever added to
 *  the shared list. (Until 2026-12-27 each device wrote back its whole copy. Once the lists were full, two devices pushed each
 *  other's newest marks out for old ones, for ever, and the Spores' number jumped.) */
function marksMine() {
  if (Marks.mine) return Marks.mine;
  let x = null;
  try { x = JSON.parse(localStorage.getItem(MARKS_MINE_KEY)); } catch { x = null; }
  const m = marks();
  // The first time: all this device knows goes in once more, then the shared list leads.
  Marks.mine = Object.fromEntries(Object.keys(MARKS_KINDS).map((k) => [k, x ? { ...x[k] } : Object.fromEntries(m[k].map((h) => [h, 0]))]));
  return Marks.mine;
}

function marksSets() {
  if (!Marks.sets) {
    const m = marks();
    Marks.sets = Object.fromEntries(Object.keys(MARKS_KINDS).map((k) => [k, new Set(m[k])]));
  }
  return Marks.sets;
}

function marksHas(kind, key) {
  return marksSets()[kind].has(markHash(key));
}

function marksKeep() {
  Marks.sets = null;
  try {
    localStorage.setItem(MARKS_KEY, JSON.stringify(Marks.m));
    localStorage.setItem(MARKS_MINE_KEY, JSON.stringify(marksMine()));
  } catch { /* private mode: this visit only */ }
}

/** Marks keys of one kind as seen; returns true if anything was new. */
function marksAdd(kind, keys) {
  const m = marks();
  const have = marksSets()[kind];
  const add = [...new Set(keys.map(markHash))].filter((h) => !have.has(h));
  if (!add.length) return false;
  const mine = marksMine()[kind];
  for (const h of add) mine[h] = Date.now();
  const known = new Set([...m[kind], ...add].slice(-MARKS_KINDS[kind]));
  for (const h of Object.keys(mine)) if (!known.has(h)) delete mine[h];
  m[kind] = [...m[kind], ...add].slice(-MARKS_KINDS[kind]);
  marksKeep();
  marksSoon();
  return true;
}

/** The time of the newest notification seen in the bell, in ms (0: none). */
function marksNotices() {
  return Date.parse(marks().notices) || 0;
}

function marksSeeNotices(t) {
  const m = marks();
  if (!t || Date.parse(t) <= marksNotices()) return false;
  m.notices = t;
  marksKeep();
  marksSoon();
  closeSeenSystemNotices();
  refreshToast();
  return true;
}

/** Up to when a mushroom's chat was read, in ms (0: no place yet). */
function marksChat(id) {
  return Date.parse(marks().chats[id]) || 0;
}

/** Moves the read places of chats forward, never back: { agent: ms }. True if one moved. */
function marksSeeChats(places) {
  const m = marks();
  const later = Object.entries(places).filter(([id, t]) => t > marksChat(id));
  if (!later.length) return false;
  for (const [id, t] of later) m.chats[id] = new Date(t).toISOString();
  marksKeep();
  marksSoon();
  return true;
}

/** Takes in the shared marks, and keeps on top what was read here and is not in them yet; true if anything changed here. */
function marksMerge(other) {
  if (!other) return false;
  const m = marks();
  let changed = false;
  if (other.notices && Date.parse(other.notices) > marksNotices()) { m.notices = other.notices; changed = true; }
  // A page still open in an older version writes the issue without the places: ours stay, and marksAhead puts them back.
  for (const [id, t] of Object.entries(other.chats)) if (Date.parse(t) > marksChat(id)) { m.chats[id] = t; changed = true; }
  for (const k of Object.keys(MARKS_KINDS)) {
    const have = new Set(m[k]);
    const there = new Set(other[k]);
    const mine = marksMine()[k];
    for (const h of Object.keys(mine)) if (there.has(h) && Date.now() - mine[h] > MARKS_SURE) delete mine[h];
    const next = [...other[k], ...Object.keys(mine).filter((h) => !there.has(h))].slice(-MARKS_KINDS[k]);
    if (next.length !== have.size || next.some((h) => !have.has(h))) { changed = true; if (k === 'asks') Marks.asksChanged = true; }
    m[k] = next;
  }
  marksKeep();
  return changed;
}

/** Does the shared list lack anything read on this device? Then it is written. */
function marksAhead(other) {
  const m = marks();
  if (!other) return true;
  if (marksNotices() > (Date.parse(other.notices) || 0)) return true;
  if (Object.keys(m.chats).some((id) => marksChat(id) > (Date.parse(other.chats[id]) || 0))) return true;
  return Object.keys(MARKS_KINDS).some((k) => { const s = new Set(other[k]); return Object.keys(marksMine()[k]).some((h) => !s.has(h)); });
}

/** Reads the shared marks when the page loads (before anything is counted). */
async function marksLoad(source) {
  Marks.source = source && source.readMarks ? source : null;
  if (!Marks.source) return;
  try {
    const issue = await source.readMarks();
    Marks.loaded = true;
    marksFromIssue(issue, true);
    Marks.asksChanged = false; // the first drawing uses them anyway
    if (!issue || marksAhead(marksParse(issue.body))) marksSoon();
  } catch { /* the next live check or write tries again */ }
}

/** The parts of a GitHub issue the marks need. */
function marksIssue(i) {
  return { number: i.number, body: i.body || '', updated: i.updated_at || '' };
}

/** The issue as the live check or a load saw it: taken in if it changed since last seen. */
function marksFromIssue(issue, quiet = false) {
  if (!issue) return false;
  Marks.number = issue.number;
  if (issue.updated && issue.updated === Marks.stamp) return false;
  Marks.stamp = issue.updated || '';
  const other = marksParse(issue.body);
  const changed = marksMerge(other);
  if (other) Marks.fresh = false; // another device has been here: its marks count, not "everything is read"
  if (changed && !quiet) marksRedraw();
  if (marksAhead(other)) marksSoon();
  return changed;
}

function marksSoon() {
  if (!Marks.source) return;
  clearTimeout(Marks.timer);
  Marks.timer = setTimeout(marksWrite, MARKS_WRITE_AFTER);
}

async function marksWrite() {
  if (!Marks.source || Marks.writing) { if (Marks.writing) marksSoon(); return; }
  Marks.writing = true;
  try {
    const cur = await Marks.source.readMarks();
    if (cur) {
      Marks.number = cur.number;
      const other = marksParse(cur.body);
      if (marksMerge(other)) marksRedraw();
      if (!marksAhead(other)) { Marks.stamp = cur.updated || Marks.stamp; return; }
    }
    const done = await Marks.source.writeMarks(marksBody(marks()), Marks.number);
    if (done) { Marks.number = done.number; Marks.stamp = done.updated || ''; }
  } catch { /* tried again with the next mark, or by the live check */ } finally {
    Marks.writing = false;
  }
}

/** Another device read something: the counts, the bell, For you and the toast follow. */
function marksRedraw() {
  const data = World.data;
  if (!data) return;
  if (typeof showUnread === 'function') showUnread();
  if (typeof updateHudLetters === 'function') updateHudLetters(data);
  if (typeof updateBell === 'function') updateBell();
  if (Marks.asksChanged) {
    // An ask hidden on another device leaves For you here too.
    Marks.asksChanged = false;
    renderNeeds(data);
    sporesCounts(data);
    buildFloor(data);
  }
  closeSeenSystemNotices();
  refreshToast();
}

/** The message at the top goes once what it tells about was read here or on another device. */
function refreshToast() {
  const toast = $('toast');
  if (!toast || toast.hidden) return;
  if (toast.dataset.notice) {
    if (Date.parse(toast.dataset.notice) <= marksNotices()) toast.hidden = true;
    return;
  }
  const items = Marks.toastItems;
  if (!items) return;
  if (items.letters.every((q) => marksHas('letters', q)) && items.replies.every((k) => marksHas('replies', k))) toast.hidden = true;
}

/** Closes the system notifications on this device that were read (here or elsewhere). A push is stamped a second or
 *  so after its line in the bell's list, hence the minute of slack. */
function closeSeenSystemNotices() {
  if (!('serviceWorker' in navigator)) return;
  const seen = marksNotices();
  if (!seen) return;
  navigator.serviceWorker.getRegistration().then((r) => (r ? r.getNotifications() : [])).then((list) => {
    for (const n of list) if (n.timestamp && n.timestamp <= seen + 60000) n.close();
  }).catch(() => {});
}
