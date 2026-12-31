// The live feed and the chat (D75). Every mushroom runs headless on the owner's Mac (D74), so there is no chat window
// to watch. tools/feed.py on the Mac reads each session's log and keeps its last steps (what it says, each command,
// file and background job, each error, each turn's start and end) in one GitHub issue, "live: the Mac". The page's
// 10-second check (live.js) brings that issue along. A builder in the cloud sends its steps itself (tools/cloudfeed.py,
// D147), to a branch of its own, read by the same check, with its test run (D148). This file shows both:
// - in the box under each mushroom: its last steps, with a pulse while its turn runs;
// - in its window, as one chat: its steps, your messages and its replies in time order, and a box to write to it.
// A message is a note in its mailbox (D40): a mushroom whose turn runs reads it when that turn ends; one that waits
// wakes for it within about a minute.

/* global World, CONFIG, el, $, agentLabel, agentInfo, lockTime, utc, ago, threads, threadState, cleanReply, replyAuthor,
   localRun, noteBody, noteTitle, sendNote, run, handler, isArchived, rich, Marks, marks, marksHas, marksAdd, marksChat,
   marksSeeChats, questionsOf, showUnread, refreshToast */

const LIVE_TITLE = 'live: the Mac';
const LIVE_LABEL = 'live';
const FEED_STALE_MINUTES = 10; // a feed not written for this long while a turn "runs": the Mac or the feed stopped

/** The feed in the issue's body: {updated, agents: {id: {turn, working, steps: [{t, k, x}]}}}, or null. */
function feedFromIssue(i) {
  if (!i || i.title !== LIVE_TITLE) return null;
  const m = String(i.body || '').match(/```json\n([\s\S]*?)\n```/);
  if (!m) return null;
  try {
    const f = JSON.parse(m[1]);
    return f && typeof f.agents === 'object'
      ? { updated: f.updated || i.updated_at || '', agents: f.agents || {}, check: f.check && typeof f.check === 'object' ? f.check : null }
      : null;
  } catch { return null; }
}

/** A cloud builder's live.json (D147): {updated, turn, working, steps, check}, or null when it is none. `check` is the test
 *  run on its own computer (D148, tools/cloudtests.py), in the shape of the Mac's. */
function cloudFeedFrom(text) {
  try {
    const f = JSON.parse(text);
    return f && Array.isArray(f.steps)
      ? { updated: String(f.updated || ''), turn: Number(f.turn) || 0, working: f.working === true, steps: f.steps,
        check: f.check && typeof f.check === 'object' ? f.check : null }
      : null;
  } catch { return null; }
}

/** Its session runs, or last ran, in the cloud: then its steps come from there, never old ones from the Mac. */
function inCloud(id, data) {
  const loc = data && data.local && data.local.agents && data.local.agents[id];
  return Boolean(loc && loc.where === 'cloud');
}

function feedOf(id, data = World.data) {
  if (inCloud(id, data)) return (World.cloudFeeds || {})[id] || null;
  const f = World.feed;
  return f && f.agents && f.agents[id] && Array.isArray(f.agents[id].steps) ? f.agents[id] : null;
}

/** When its feed was last written, in ms: its own in the cloud, the Mac's for all others. */
function feedAt(id, data = World.data) {
  const f = inCloud(id, data) ? feedOf(id, data) : World.feed;
  return f ? feedTime(f.updated) : NaN;
}

/** Its turn runs now: the feed says so and is fresh, and its state on the Mac (when known) is not idle or ended. */
function feedWorking(id, data) {
  const a = feedOf(id, data);
  if (!a || !a.working) return false;
  if (!(Date.now() - feedAt(id, data) < FEED_STALE_MINUTES * 60000)) return false;
  const loc = typeof localRun === 'function' ? localRun(id, data) : null;
  return !(data && data.local && data.local.agents && data.local.agents[id] && !loc);
}

/** "2026-12-15T16:14:05Z" or "2026-12-15T16:14Z". */
function feedTime(s) {
  const t = /T\d\d:\d\d:\d\d/.test(String(s)) ? Date.parse(s) : utc(s);
  return Number.isNaN(t) ? NaN : t;
}

const STEP = {
  turn: { icon: '▶', word: 'Turn' },
  say: { icon: '💬', word: 'Says' },
  do: { icon: '›', word: 'Does' },
  err: { icon: '✗', word: 'Error' },
  bg: { icon: '⧗', word: 'Background' },
  end: { icon: '■', word: 'Pause' },
  test: { icon: '🧪', word: 'Testing' },
};

// ------------------------------------------------------------------ the test check (D94)

const CHECK_STALE_MINUTES = 15; // the memory watcher writes at least every 5 minutes while a check runs

/** The test check that a mushroom's Mac job runs now, from the feed: {agent, stage, stages, round, tests, eta_min, …}
 *  (tools/memwatch.py writes it, tools/feed.py carries it), or null. */
function checkOf(id) {
  const c = World.feed && World.feed.check;
  if (!c || c.agent !== id || !c.tests) return null;
  return Date.now() - feedTime(c.seen) < CHECK_STALE_MINUTES * 60000 ? c : null;
}

const CHECK_ENDED_MINUTES = 30; // an ended run in the cloud stays this long, as on the Mac

/** The test run on a cloud builder's own computer (D148), or null. A running one is as fresh as its feed. */
function cloudCheckOf(id) {
  const f = inCloud(id, World.data) ? (World.cloudFeeds || {})[id] : null;
  const c = f && f.check;
  if (!c || !c.tests) return null;
  const ended = c.exit !== null && c.exit !== undefined;
  const at = ended ? feedTime(c.updated) : feedTime(f.updated);
  return Date.now() - at < (ended ? CHECK_ENDED_MINUTES : CHECK_STALE_MINUTES) * 60000 ? c : null;
}

/** All test runs of a mushroom now, each with its place: a cloud builder can have one there and one on the Mac (D146). */
function checksOf(id) {
  const mac = checkOf(id);
  if (!inCloud(id, World.data)) return mac ? [mac] : [];
  const cloud = cloudCheckOf(id);
  return [cloud && { ...cloud, place: 'in the cloud' }, mac && { ...mac, place: 'on the Mac' }].filter(Boolean);
}

const num = (n) => (typeof n === 'number' ? n.toLocaleString('en') : '?');

/** One check, as a small panel: the stage of all, a bar of the tests passed, the numbers and the time left. */
/** Open "Details" folds of the check in a chat, by mushroom and place: the 10-second refresh draws the card again. */
const checkOpen = new Set();

function checkBar(c, compact, foldFor, several = false) {
  const t = c.tests || {};
  const stages = Array.isArray(c.stages) ? c.stages : [];
  const at = stages.indexOf(c.stage);
  const failed = Array.isArray(t.failed) ? t.failed : [];
  const ended = c.exit !== null && c.exit !== undefined;
  const pct = typeof t.total === 'number' && t.total > 0 && typeof t.passed === 'number' ? Math.min(100, (100 * t.passed) / t.total) : 0;
  const where = `${c.stage || '?'}${at >= 0 ? ` (stage ${at + 1} of ${stages.length})` : ''}`;
  // What kind of run (D95): a quick test run has one stage; the checks have their names.
  const quick = c.check === 'tests';
  const kind = quick ? 'Test run' : ({ pr: 'Pull request check', fix: 'Fix check', asan: 'Memory checker run', tsan: 'Thread checker run', full: 'Full run' })[c.check] || 'Check';
  // Exit 128 and above: the check was told to stop (143 = the stop signal, 130 = Ctrl+C, 137 = killed), not a failure.
  const words = ended
    ? (c.exit === 0 ? `${kind}: passed` : c.exit === 3 ? `${kind}: round out of time, the next round goes on`
      : c.exit >= 128 ? `${kind} stopped${quick ? '' : ` during ${where}`}` : failed.length ? `${kind}: failed` : `${kind} ended with exit ${c.exit}`)
    : quick ? `${kind} · testing` : `${kind} · round ${c.round || 1} · ${where}`;
  const head = c.place ? `${c.place === 'on the Mac' ? 'On the Mac' : 'In the cloud'} · ${words}` : words;
  const cloud = c.place === 'in the cloud';
  const groups = Array.isArray(t.groups) ? t.groups.filter((g) => g && g.name) : [];
  // Before the tests' stage there are no test numbers yet (the total is known once the tests start).
  const testsAt = stages.indexOf('tests');
  const before = at >= 0 && testsAt > at && typeof t.total !== 'number';
  const nums = before && ended ? 'No tests ran: it ended before the tests\' stage.'
    : before
    ? (testsAt === at + 1 ? 'The tests come next, after this stage.' : `The tests come at stage ${testsAt + 1}.`)
    : (typeof t.total === 'number' ? `${num(t.passed)} of ${num(t.total)} tests passed` : `${num(t.passed)} tests passed${ended ? '' : ' so far'}`) + ` · ${failed.length} failed`
      + (t.jobs ? ` · ${t.jobs} at a time` : '') + (c.eta_min && !ended ? ` · about ${c.eta_min} min left` : '');
  const since = c.updated ? lockTime(feedTime(c.updated)) : '?';
  const looked = c.seen ? lockTime(feedTime(c.seen)) : '?';
  // The check writes its file when a stage starts and after each batch of tests: before the tests, "since" is the stage's start.
  const when = (!ended && typeof t.total !== 'number' ? `this stage since ${since}` : `as of ${since}`) + ` · ${cloud ? 'its computer' : 'the Mac'} looked at ${looked}`;
  const tip = `The ${c.check || 'test'} check on ${c.commit || '?'} in ${cloud ? `${c.folder || '?'} on its cloud computer` : `~/Projects/${c.folder || '?'}`}, started ${c.started ? lockTime(feedTime(c.started)) : '?'}; `
    + `the check last wrote at ${c.updated ? lockTime(feedTime(c.updated)) : '?'} (${cloud ? 'D148' : 'D94'}).`;
  const meter = el('div', { class: 'check-meter', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(t.total || 0),
    'aria-valuenow': String(t.passed || 0), 'aria-label': 'Tests passed' }, el('span'));
  meter.firstChild.style.width = `${pct.toFixed(1)}%`; // the page allows no style attributes (its Content-Security-Policy)
  const bar = before || typeof t.total !== 'number' ? null : meter; // how many there are is not known: no bar that stays empty
  if (compact) {
    return el('div', { class: `check-bar compact${failed.length ? ' bad' : ''}`, title: `${head} · ${nums}. ${tip}` },
      el('span', { class: 'st-i', 'aria-hidden': 'true', text: '🧪' }),
      el('span', { text: before ? `${c.stage} · stage ${at + 1} of ${stages.length}` : `${num(t.passed)}${typeof t.total === 'number' ? ` / ${num(t.total)}` : ''} tests${c.place ? ` ${c.place}` : ''}` }), bar);
  }
  const more = [
    groups.length && !before ? el('ul', { class: 'check-groups', 'aria-label': 'By kind of test' }, ...groups.map((g) =>
      el('li', { class: g.failed ? 'bad' : '', text: `${g.name} ${num(g.passed)} / ${num(g.total)}${g.failed ? ` · ${g.failed} failed` : ''}` }))) : null,
    failed.length ? el('ul', { class: 'check-failed' }, ...failed.slice(0, 5).map((f) => el('li', { text: f }))) : null,
    el('div', { class: 'fine', text: `${c.what ? `${c.what} · ` : ''}${when}` })];
  // In a chat (2026-12-19, the owner: "This is covering the whole chat permanently"): the groups, the failed tests
  // and the times fold under "Details", so the card stays a few lines and the chat keeps its room.
  // Two runs at once, in the cloud and on the Mac (note #565: the second was cut in half on the phone): what runs folds too,
  // and a run that has ended keeps only its title and "Details".
  let tail = more;
  const short = several && foldFor;
  const scope = c.scope ? el('div', { class: 'check-scope', text: `What: ${c.scope}` }) : null;
  const numbers = el('div', { class: 'check-nums', text: nums });
  if (short) more.unshift(...[scope, ended && numbers].filter(Boolean));
  if (foldFor) {
    const d = el('details', { class: 'check-more' },
      el('summary', { text: `Details${failed.length ? ` · ${failed.length} failed` : ''}` }), ...more);
    d.open = checkOpen.has(foldFor);
    d.addEventListener('toggle', () => { if (d.open) checkOpen.add(foldFor); else checkOpen.delete(foldFor); });
    tail = [d];
  }
  return el('div', { class: `check-bar${failed.length ? ' bad' : ''}`, title: tip },
    el('div', { class: 'check-head' }, el('span', { 'aria-hidden': 'true', text: '🧪 ' }), el('strong', { text: head })),
    short ? null : scope,
    short && ended ? null : bar,
    short && ended ? null : numbers,
    ...tail);
}

/** A place for a mushroom's checks that the 10-second refresh fills again (refreshLive). `macOnly`: the Mac's own window. */
function checkSlot(id, macOnly = false) {
  const mac = macOnly ? checkOf(id) : null;
  const checks = macOnly ? (mac ? [mac] : []) : checksOf(id);
  return el('div', { class: 'check-slot', 'data-agent': id, 'data-mac': macOnly ? 'yes' : 'no' },
    ...checks.map((c) => checkBar(c, false, c.place ? `${id} ${c.place}` : id, checks.length > 1)));
}

function stepItem(s, compact) {
  const k = STEP[s.k] ? s.k : 'do';
  const t = feedTime(s.t);
  return el('li', { class: `step s-${k}`, title: Number.isNaN(t) ? STEP[k].word : `${STEP[k].word} · ${lockTime(t)}` },
    compact ? null : el('span', { class: 'st-t', text: Number.isNaN(t) ? '' : lockTime(t).slice(-5) }),
    el('span', { class: 'st-i', 'aria-hidden': 'true', text: STEP[k].icon }),
    el('span', { class: 'st-x', text: s.x }));
}

/** The box under a chamber: its last three steps, with a pulse while its turn runs. Null without a feed. */
function nowLive(id, data) {
  const a = feedOf(id, data);
  if (!a || !a.steps.length) return null;
  const last = a.steps[a.steps.length - 1];
  const t = feedTime(last.t);
  if (!(Date.now() - t < 12 * 3600000)) return null; // nothing new for half a day: the box keeps its usual line
  const working = feedWorking(id, data);
  const head = el('div', { class: 'live-head' },
    el('span', { class: `live-dot${working ? ' on' : ''}`, 'aria-hidden': 'true' }),
    el('span', { text: working ? `Live · turn ${a.turn}` : `Last turn ${a.turn}` }),
    el('span', { class: 'when', text: Number.isNaN(t) ? '' : ago(new Date(t)) }));
  return el('div', { class: `now-live${working ? ' on' : ''}` }, head, ...checksOf(id).map((c) => checkBar(c, true)),
    el('ol', { class: 'steps compact' }, ...a.steps.slice(-3).map((s) => stepItem(s, true))));
}

// ------------------------------------------------------------------ the chat in a mushroom's window

/** Your notes to it and the replies, as chat messages: {t, who, text, note}. */
function chatMessages(id, data) {
  const notes = data.notes || [];
  const out = [];
  const honey = agentInfo(id).id === 'honey-fungus';
  // Help notes from before D77 went to Honey fungus (agent: honey-fungus); since D77 they go to the mushroom that asked.
  const mine = (n) => (honey ? (n.fields.agent || 'honey-fungus') === 'honey-fungus' : n.fields.agent === id);
  const roots = threads(notes).roots.filter((n) => !isArchived(n) && mine(n));
  for (const n of roots.slice(0, 12)) {
    for (const x of [n, ...(threads(notes).followUps.get(n.number) || [])]) {
      const f = x.fields || {};
      const words = f.kind === 'start' ? `Start${f.task ? ` with ${f.task}` : ''}${f.text ? `: ${f.text}` : ''}`
        : f.kind === 'stop' ? `✋ ${f.what === 'end' ? 'End' : 'Interrupt'}${f.tests === 'yes' ? ' (and its test run)' : ''}${f.text ? `: ${f.text}` : ''}`
        : f.kind === 'autostart' ? `⟳ Autostart ${f.what === 'off' ? 'off' : f.hours ? `on for ${f.hours} h` : 'on'}`
        : f.kind === 'kit' ? (f.what === 'delete' ? '🗑 Delete the kit' : `✎ Rename the kit to "${f.name}"`)
        : f.kind === 'idea' ? (f.what === 'status' ? IDEA_STATUS[f.status] || f.status : f.what === 'undo' ? '↶ Undo the last change' : '🗑 Delete the idea')
        : f.kind === 'model' ? `Model: ${f.model}` : f.text || x.title.replace(/^note( for [^:]+)?: /, '');
      out.push({ t: x.created.getTime(), who: 'me', text: words, note: x, root: n, state: threadState(n, notes) });
      for (const r of x.replies || []) {
        const words = cleanReply(r.text);
        // The runner's replies (a Start it started or refused) begin with "The Mac:" (tools/local.py).
        const a = /^The Mac: /.test(words) ? { who: 'the-mac', text: words.slice(9) } : replyAuthor(words);
        out.push({ t: r.date.getTime(), who: a.who, text: a.text, note: x, root: n, url: r.url });
      }
    }
  }
  return out;
}

const CHAT_LINES = 80;
const isAsk = (e) => e.kind === 'needs_me' || Boolean(e.needs_me);

/** Everything the chat could show, oldest first; it shows the newest CHAT_LINES of them (chatItems). */
function chatAll(id, data) {
  const a = feedOf(id, data);
  const items = (a ? a.steps : []).map((s) => ({ t: feedTime(s.t), step: s }));
  // The Mac tests for a cloud builder too (D146): the lines of those runs are in the Mac's feed (D148).
  const onMac = inCloud(id, data) && World.feed && World.feed.agents && World.feed.agents[id];
  for (const s of (onMac && onMac.steps) || []) if (s.k === 'test') items.push({ t: feedTime(s.t), step: { ...s, x: `On the Mac: ${s.x}` } });
  for (const m of chatMessages(id, data)) items.push({ t: m.t, msg: m });
  // Its own reports (events) of the last day, so the chat holds what it told you too.
  const day = Date.now() - 24 * 3600000;
  const mine = (data.events || []).filter((x) => x.agent === id && x.date);
  const shown = new Set(mine.filter((x) => +x.date > day).slice(-12));
  // An older question that still waits and was not seen here yet comes too, or its "1 new" could never go away.
  const from = chatOpened.has(id) ? chatOpened.get(id).since : chatReadTo(id);
  if (from && mine.some((e) => isAsk(e) && +e.date > from && !shown.has(e)) && questionsOf(id, data).length) {
    for (const e of mine) if (isAsk(e) && +e.date > from) shown.add(e);
  }
  for (const e of shown) items.push({ t: +e.date, event: e, agent: id });
  return items.sort((x, y) => (x.t || 0) - (y.t || 0));
}

function chatItems(id, data) {
  return chatAll(id, data).slice(-CHAT_LINES);
}

// ------------------------------------------------------------------ what is new in a chat (note #642)
// Each chat has one time up to which it was read (marks.js, `chats`): it only moves forward and is the same on all the
// owner's devices. Work steps and reports later than it are new. A reply and a question have a read mark of their own
// (the replies' one is the Spores'), so one that reaches the page late, or was jumped over, stays new until it was seen.

const CHAT_LOOK_AFTER = 150; // ms: a line counts as seen when it is still in sight this long after the chat moved
const CHAT_SAVE_EVERY = 60000; // ms: an open chat saves its place at most this often; closing it saves at once
const FEED_KEEPS = 40; // tools/feed.py, KEEP: older steps are gone from the feed

/** Agent id -> what was new when its window was opened: { since, k, t, gone }. It stays while the window is open. */
const chatOpened = new Map();
const ChatRead = { places: {}, saved: 0, save: null, look: null };

/** Up to when this chat was read, in ms, with what is not saved yet. 0: no place yet, so nothing in it is new. */
function chatReadTo(id) {
  return Math.max(marksChat(id), ChatRead.places[id] || 0);
}

/** The read mark of a reply or a question; '' for every other line. */
function chatMark(it) {
  if (it.msg) return it.msg.who === 'me' ? '' : `${it.msg.url}|${it.t}`; // the same key as in live.js, allReplies
  return it.event && isAsk(it.event) ? `ask|${it.agent}|${it.t}` : '';
}

function chatIsNew(it, to) {
  if (!to || (it.msg && it.msg.who === 'me')) return false;
  const mark = chatMark(it);
  return mark ? !marksHas('replies', mark) : it.t > to;
}

/** The first time (no place for this chat yet) everything counts as read. A mushroom that joins later starts now too,
 *  but its replies and questions stay new until they were seen. */
function chatFirstPlaces(data) {
  if (!data || data.notesFailed || (Marks.source && !Marks.loaded)) return;
  const ids = (World.rooms || []).filter((r) => r.character).map((r) => r.id);
  const first = !Object.keys(marks().chats).length;
  const missing = ids.filter((id) => !marksChat(id));
  if (!missing.length) return;
  if (first) marksAdd('replies', missing.flatMap((id) => chatAll(id, data).map(chatMark).filter(Boolean)));
  marksSeeChats(Object.fromEntries(missing.map((id) => [id, Date.now()])));
}

/** What is new as the window opens: where the line stands and what it says. */
function chatOpen(id, data) {
  if (chatOpened.has(id)) return chatOpened.get(id);
  const since = chatReadTo(id);
  const all = chatAll(id, data);
  const shown = all.slice(-CHAT_LINES);
  const first = shown.find((it) => chatIsNew(it, since));
  const cut = all.slice(0, -CHAT_LINES).some((it) => chatIsNew(it, since));
  // The feed itself holds only its last steps: when even its first one is new, there were probably more.
  const steps = (feedOf(id, data) || { steps: [] }).steps;
  const lost = Boolean(since) && steps.length >= FEED_KEEPS && feedTime(steps[0].t) > since;
  const at = cut ? shown[0] : first;
  const line = { since, k: at ? chatKey(at) : '', t: at ? at.t : 0, gone: cut || lost };
  chatOpened.set(id, line);
  return line;
}

/** Puts the line above the first new one. When that one has left the chat, the line stands above what followed it. */
function chatPutLine(log, id, items) {
  const o = chatOpened.get(id);
  if (!o || !o.k) return;
  let at = items.findIndex((it) => chatKey(it) === o.k);
  const left = at < 0;
  if (left) at = items.findIndex((it) => it.t >= o.t);
  if (at < 0) return;
  const gone = o.gone || left;
  log.insertBefore(el('li', { class: 'new-line', 'data-gone': gone ? 'yes' : 'no' },
    el('span', { text: `New since ${lockTime(o.since)}${gone ? '. Older new messages are no longer shown here' : ''}` })), log.children[at]);
}

/** Is this chat in front of the owner: its window open, the page not behind another tab? */
function chatInFront(log) {
  return document.visibilityState === 'visible' && !$('dlg').hidden && log.isConnected && log.clientHeight > 0;
}

/** Looks a moment later which lines are in sight, and counts them as read. */
function chatLook() {
  if (ChatRead.look) return;
  ChatRead.look = setTimeout(() => {
    ChatRead.look = null;
    for (const log of document.querySelectorAll('#dlg:not([hidden]) .chat[data-agent] .chat-log')) chatSeen(log);
  }, CHAT_LOOK_AFTER);
}

/** The lines whose end is in sight were read (all: every line, after "↓ Newest"). */
function chatSeen(log, all = false) {
  if (!chatInFront(log)) return;
  const id = log.closest('.chat').dataset.agent;
  const box = log.getBoundingClientRect();
  const dlg = $('dlg-body').getBoundingClientRect();
  const top = Math.max(box.top, dlg.top, 0);
  const bottom = Math.min(box.bottom, dlg.bottom, window.innerHeight);
  let to = 0;
  const seen = [];
  for (const li of log.children) {
    const end = li.getBoundingClientRect().bottom;
    if (!all && (end <= top + 1 || end > bottom + 1)) continue;
    if (li.dataset.gone === 'yes') {
      // The words say that older ones are not shown: that is all there is to see of them.
      seen.push(...chatAll(id, World.data).slice(0, -CHAT_LINES).map(chatMark).filter(Boolean));
    }
    if (Number(li.dataset.t) > to) to = Number(li.dataset.t);
    if (li.dataset.mark) seen.push(li.dataset.mark);
  }
  to = Math.min(to, Date.now());
  if (marksChat(id) && to > chatReadTo(id)) {
    ChatRead.places[id] = to;
    chatSaveSoon();
  }
  if (seen.length && marksAdd('replies', seen)) {
    chatSave(); // one write for both
    showUnread();
    refreshToast();
  }
}

function chatSaveSoon() {
  if (!ChatRead.save) ChatRead.save = setTimeout(chatSave, Math.max(0, ChatRead.saved + CHAT_SAVE_EVERY - Date.now()));
}

/** Saves the places: seldom while a chat is open, and at once when its window closes or the page goes away. */
function chatSave() {
  clearTimeout(ChatRead.save);
  ChatRead.save = null;
  const places = ChatRead.places;
  ChatRead.places = {};
  if (marksSeeChats(places)) ChatRead.saved = Date.now();
}

document.addEventListener('visibilitychange', () => { if (document.hidden) chatSave(); else chatLook(); });
window.addEventListener('pagehide', chatSave);

/** How many replies and questions of a mushroom were not seen in its chat yet (never its work steps). */
function chatCount(id, data) {
  const to = chatReadTo(id);
  if (!to) return 0;
  const fresh = chatAll(id, data).filter((it) => chatMark(it) && chatIsNew(it, to));
  const asks = fresh.filter((it) => it.event);
  // A question answered elsewhere waits no more.
  return fresh.length - (asks.length && !questionsOf(id, data).length ? asks.length : 0);
}

/** "2 new" on each mushroom. */
function showChatCounts(data) {
  for (const room of (World.rooms || []).filter((r) => r.character)) {
    const n = chatCount(room.id, data);
    let b = room.el.querySelector('.chat-count');
    const label = room.el.getAttribute('aria-label').replace(/ · \d+ new in its chat$/, '');
    room.el.setAttribute('aria-label', n ? `${label} · ${n} new in its chat` : label);
    if (!n) { if (b) b.remove(); continue; }
    if (!b) { b = el('span', { class: 'chat-count', 'aria-hidden': 'true' }); room.el.append(b); }
    if (b.textContent !== `${n} new`) b.textContent = `${n} new`;
  }
}

function chatItem(it, id) {
  if (it.step) return stepItem(it.step, false);
  if (it.event) {
    const e = it.event;
    return el('li', { class: `ev${isAsk(e) ? ' ask' : ''}` },
      el('span', { class: 'st-t', text: lockTime(+e.date).slice(-5) }),
      el('span', { class: 'st-i', 'aria-hidden': 'true', text: isAsk(e) ? '!' : '📌' }),
      el('span', { class: 'st-x' }, rich(e.text)));
  }
  const m = it.msg;
  const mine = m.who === 'me';
  // Honey fungus in another mushroom's chat carries out an answer for it (a proposal, D62): it says so.
  const name = mine ? 'You' : m.who === 'the-mac' ? 'The Mac'
    : m.who !== id && agentInfo(m.who).id === 'honey-fungus' ? `Honey fungus, for ${agentLabel(id)}` : agentLabel(m.who);
  const meta = mine
    ? `#${m.note.number} · ${m.state.icon} ${m.state.word}`
    : `on #${m.note.number}`;
  return el('li', { class: `msg ${mine ? 'me' : 'it'}${!mine && m.who !== id ? ' other' : ''}`,
    'data-note': String(m.note.number), 'data-root': String(m.root.number) },
    el('div', { class: 'msg-head' }, el('strong', { text: name }), el('span', { class: 'when', text: ` ${lockTime(m.t)} · ${meta}` })),
    mine && isTranscript(m.note) ? null : el('div', { class: 'msg-text' }, rich(m.text)),
    mine && (m.note.fields.parts || isTranscript(m.note)) ? pasteFold(m.note) : null,
    mine ? picShow(m.note) : null,
    m.who === 'the-mac' && /^Haiku could not read/.test(m.text) ? pasteAgain(m.note) : null);
}

/** Where its message goes and when it is read, in one line. */
function chatHint(id, data) {
  if (agentInfo(id).id === 'honey-fungus') return 'Honey fungus reads it within about a minute.';
  const loc = localRun(id, data);
  if (loc && loc.where === 'cloud') return `The Mac passes your message on to ${agentLabel(id)}'s session in the cloud, within about a minute while the Mac is awake.`;
  if (feedWorking(id, data) || (loc && loc.state === 'working')) return `${agentLabel(id)}'s turn runs: it reads your message when the turn ends (it cannot be reached during a turn).`;
  if (!loc) return `${agentLabel(id)} is not running: the Mac starts it for your message within about a minute.`;
  return `${agentLabel(id)} waits: it wakes for your message within about a minute.`;
}

function chatHead(id, data) {
  const a = feedOf(id, data);
  const working = feedWorking(id, data);
  const updated = feedAt(id, data);
  const cloud = inCloud(id, data);
  return el('div', { class: 'chat-head' },
    el('span', { class: `live-dot${working ? ' on' : ''}`, 'aria-hidden': 'true' }),
    el('strong', { text: working ? `Working · turn ${a.turn}` : a ? `Not working · last turn ${a.turn}` : 'No live feed yet' }),
    el('span', { class: 'when', text: Number.isNaN(updated) ? (cloud ? ' · its session has not sent its steps yet' : ' · the Mac has not sent its feed yet')
      : ` · ${cloud ? 'from the cloud' : "the Mac's feed"} ${ago(new Date(updated))}` }));
}

/** Where the owner left each chat (2026-12-16, the owner: "The chat keeps scrolling down to the newest message when
 *  new message arrive … I sometimes want to read old messages"): the window is drawn again with each news, and the
 *  chat went back to its newest line every time. Agent id -> { top, atEnd }; a window opened afresh starts at the
 *  line above what is new, or at the newest line when nothing is (chatForget). */
const chatPlace = new Map();
const chatAtEnd = (log) => log.scrollHeight - log.scrollTop - log.clientHeight < 40;
function chatForget(id) { chatPlace.delete(id); chatOpened.delete(id); }

/** "↓ Newest" shows while you read older lines; new lines then wait below instead of moving what you read. */
function chatNewest(log, id) {
  const b = el('button', { type: 'button', class: 'pill chat-newest', text: '↓ Newest', hidden: true });
  b.addEventListener('click', () => { log.scrollTop = log.scrollHeight; chatSeen(log, true); }); // what it jumps over is read
  const seen = () => {
    if (!log.clientHeight) return; // not in sight (another tab of the window): its place stays
    chatLook();
    const end = chatAtEnd(log);
    chatPlace.set(id, { top: log.scrollTop, atEnd: end, anchor: end ? null : chatAnchor(log) });
    b.hidden = end;
  };
  log.addEventListener('scroll', seen, { passive: true });
  return { button: b, seen };
}

/** The whole chat: its head, the log and, when connected, the box to write. */
function chatPanel(id, data) {
  const box = el('section', { class: 'chat', 'data-agent': id, 'aria-label': `Chat with ${agentLabel(id)}` });
  const log = el('ol', { class: 'chat-log', 'aria-live': 'polite' });
  chatOpen(id, data);
  fillLog(log, id, data);
  const newest = chatNewest(log, id);
  box.append(chatHead(id, data), checkSlot(id), log, newest.button);
  if (data.connected) box.append(chatSend(id, data));
  // Opened afresh: at the line above what is new, else at the newest. Drawn again: where you were, or still at the newest.
  const settle = () => {
    const place = chatPlace.get(id);
    const line = place ? null : log.querySelector('.new-line');
    if (line) log.scrollTop += line.getBoundingClientRect().top - log.getBoundingClientRect().top - 24; // a bit of what came before
    else if (!place || place.atEnd) log.scrollTop = log.scrollHeight;
    else if (!chatHold(log, place.anchor)) log.scrollTop = place.top;
    newest.seen();
  };
  let height = 0;
  requestAnimationFrame(() => { height = log.clientHeight; if (height) settle(); });
  // A chat behind another tab of its window (Veiled lady, Liberty cap) finds its place when it comes in sight.
  new ResizeObserver(() => {
    const was = height;
    height = log.clientHeight;
    if (height && !was) settle(); else if (height) chatLook();
  }).observe(log);
  return box;
}

function fillLog(log, id, data) {
  const items = chatItems(id, data);
  if (!items.length) {
    log.replaceChildren(el('li', { class: 'empty', text: 'Nothing yet. What it does appears here as it happens.' }));
    return;
  }
  log.replaceChildren(...items.map((it) => { const li = chatItem(it, id); li.dataset.k = chatKey(it); li.dataset.t = String(it.t || 0); li.dataset.mark = chatMark(it); return li; }));
  chatPutLine(log, id, items);
}

/** A line's name that stays the same when the chat is drawn again, so the line you read can be found again. */
function chatKey(it) {
  if (it.step) return `s|${it.t}|${it.step.k}|${String(it.step.x || '').slice(0, 60)}`;
  if (it.event) return `e|${it.t}|${it.event.kind}|${String(it.event.text || '').slice(0, 60)}`;
  return `m|${it.msg.note.number}|${it.t}`;
}

/** The line at the top of what you see and how far down it sits (2026-12-18, the owner: "When new messages arrive
 *  and I'm scrolled up … it's annoying when the chat moves"): the chat keeps its newest 80 lines, so each new line
 *  pushed the oldest out at the top and the same scroll height showed later lines. */
function chatAnchor(log) {
  const top = log.getBoundingClientRect().top;
  for (const li of log.children) {
    const r = li.getBoundingClientRect();
    if (r.bottom > top + 1 && li.dataset.k) return { k: li.dataset.k, off: r.top - top };
  }
  return null;
}

/** Scrolls so that line sits where it sat before; false when it has gone. */
function chatHold(log, anchor) {
  if (!anchor) return false;
  const li = [...log.children].find((x) => x.dataset.k === anchor.k);
  if (!li) return false;
  log.scrollTop += li.getBoundingClientRect().top - log.getBoundingClientRect().top - anchor.off;
  return true;
}

function chatSend(id, data) {
  const words = el('textarea', { rows: '2', placeholder: `Write to ${agentLabel(id)}…`, 'aria-label': `Your message to ${agentLabel(id)}` });
  const btn = el('button', { type: 'button', class: 'send', text: 'Send' });
  const status = el('p', { class: 'fine chat-hint', role: 'status', text: chatHint(id, data) });
  const send = async () => {
    const ideas = id === IDEA_AGENT; // Liberty cap (ideas.js): a transcript goes out before the message
    if (ideas && words.value.length >= PASTE_TYPED) { pasteSet([Ideas.paste, words.value.trim()].filter(Boolean).join('\n'), words); words.value = ''; } // it came in another way
    const text = words.value.trim() || (ideas && Ideas.paste ? ASK_IDEAS : picsOf(id).length ? `Look at the picture${picsOf(id).length > 1 ? 's' : ''}.` : '');
    if (!text) { status.textContent = 'Write the message first.'; return; }
    let sent = false;
    btn.disabled = true;
    btn.textContent = 'Sending…';
    Pics.busy += 1;
    try {
      const about = typeof chatKit === 'function' ? chatKit(id) : null; // Veiled lady: the kit you look at (kits.js)
      const idea = chatIdea(id);
      const parts = ideas && Ideas.paste ? await pasteSend((x) => { status.textContent = x; }) : '';
      const fields = { kind: 'message', agent: id, ...(about ? { kit: about.id } : {}), ...(idea ? { idea: idea.id } : {}), ...(parts ? { parts } : {}), ...(await picSend(id, (x) => { status.textContent = x; })), text };
      const honey = agentInfo(id).id === 'honey-fungus';
      const r = await sendNote(noteTitle(fields, `message: ${text.slice(0, 40)}`), noteBody(fields), honey ? [] : ['waiting']);
      words.value = '';
      words.dataset.sent = '';
      if (parts) pasteSet('', words);
      Pics.waiting.delete(id);
      picStrips(id);
      Pics.busy -= 1; // before the redraw, which waits while it is set
      sent = true;
      status.textContent = r.demo ? 'Demo: shown here, but nothing was sent.' : `Sent as note #${r.number}. ${chatHint(id, World.data)}`;
      await run(true, true);
      refreshLive();
    } catch (err) {
      status.textContent = err.message;
    } finally {
      if (!sent) Pics.busy -= 1;
      btn.disabled = false;
      btn.textContent = 'Send';
    }
  };
  btn.addEventListener('click', send);
  // Cmd+Enter or Ctrl+Enter sends; Enter alone makes a new line (a message can have several).
  words.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey)) { ev.preventDefault(); send(); } });
  if (id === IDEA_AGENT) pasteWatch(words);
  const box = el('div', { class: 'chat-send' });
  const pick = picWatch(id, box, words, (x) => { status.textContent = x; });
  box.append(...[id === IDEA_AGENT ? pasteChip() : null, picStrip(id), el('div', { class: 'chat-row' }, words, ...pick, btn),
    ['veiled-lady', IDEA_AGENT].includes(id) ? el('p', { class: 'fine chat-about' }) : null, status].filter(Boolean));
  return box;
}

/** Which mushroom's chat holds a note: the one it is for (chatMessages() picks the same ones). */
function chatOwner(n) {
  const f = (n && n.fields) || {};
  return f.agent || 'honey-fungus';
}

/** Opens that mushroom's window at a note's newest message (a notification's #note=<n>, D76), unfolded and glowing.
 *  False when the chat does not hold it (an archived note, or one too old for the chat). */
function openNoteInChat(number) {
  const notes = (World.data && World.data.notes) || [];
  const n = notes.find((x) => String(x.number) === String(number));
  if (!n) return false;
  const root = n.fields.kind === 'reply' && n.fields.thread ? String(n.fields.thread) : String(n.number);
  const owner = chatOwner(notes.find((x) => String(x.number) === root) || n);
  const btn = document.querySelector(`.chamber[data-agent="${CSS.escape(owner)}"]`);
  if (!btn) return false;
  openAgent(owner, btn);
  const all = [...document.querySelectorAll(`#dlg .chat-log [data-root="${CSS.escape(root)}"]`)];
  const target = all[all.length - 1];
  if (!target) return false;
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const log = target.closest('.chat-log');
    log.scrollTop = target.offsetTop - log.offsetTop - log.clientHeight / 3;
    target.closest('.chat').scrollIntoView({ block: 'start', behavior: 'smooth' });
    target.classList.remove('flash');
    void target.offsetWidth;
    target.classList.add('flash');
  }));
  return true;
}

/** A new feed or new notes: the boxes and an open chat change in place; what is being written stays. */
function refreshLive() {
  const data = World.data;
  if (!data) return;
  for (const room of (World.rooms || []).filter((r) => r.character && r.cell)) {
    const box = room.cell.querySelector('.now');
    if (!box) continue;
    const was = box.querySelector('.now-live');
    const nl = nowLive(room.id, data);
    if (was && nl) { if (was.textContent !== nl.textContent || was.className !== nl.className) was.replaceWith(nl); } else if (was) was.remove();
    else if (nl) box.insertBefore(nl, box.querySelector('.now-foot'));
  }
  for (const slot of document.querySelectorAll('#dlg:not([hidden]) .check-slot[data-agent]')) {
    const fresh = checkSlot(slot.dataset.agent, slot.dataset.mac === 'yes');
    const width = (x) => [...x.querySelectorAll('.check-meter span')].map((m) => m.style.width).join(' ');
    if (fresh.textContent === slot.textContent && width(fresh) === width(slot)) continue;
    const top = slot.scrollTop;
    slot.replaceWith(fresh);
    fresh.scrollTop = top;
  }
  for (const chat of document.querySelectorAll('#dlg:not([hidden]) .chat[data-agent]')) {
    const id = chat.dataset.agent;
    const log = chat.querySelector('.chat-log');
    const atEnd = chatAtEnd(log);
    const anchor = atEnd ? null : chatAnchor(log);
    const before = log.textContent;
    const fresh = el('ol');
    fillLog(fresh, id, data);
    if (fresh.textContent !== before) {
      log.replaceChildren(...fresh.childNodes);
      if (atEnd) log.scrollTop = log.scrollHeight;
      else chatHold(log, anchor);
      const b = chat.querySelector('.chat-newest');
      if (b) b.hidden = chatAtEnd(log);
      chatLook();
    }
    chat.querySelector('.chat-head').replaceWith(chatHead(id, data));
    const hint = chat.querySelector('.chat-hint');
    if (hint && !/^Sen[dt]|^Demo|^Write|^Read/.test(hint.textContent)) hint.textContent = chatHint(id, data);
  }
}
