// Live: the page keeps itself up to date without a reload. Every 10 seconds, while the page is visible, it asks GitHub
// whether anything changed: the newest commit of the logs, and the newest change to a note (a reply). It asks "only if
// changed" (ETag), and GitHub's "not changed" answers do not count against the hourly limit, so this costs nothing.
// When something did change, the page reads it again and redraws the forest in place. New letters and new replies
// are counted as unread until opened: a bubble on the mailbox and the notice board, the ✉ button, the tab's title,
// and a message at the top with a button to read them.

/* global CONFIG, World, collectNeeds, openPanel, run, refreshOpenWindow, $, el, agentLabel, Marks, marksAdd, marksHas,
   marksFromIssue, marksIssue, marksSeeNotices, refreshToast, updateBell, MARKS_TITLE, LIVE_TITLE, feedFromIssue, refreshLive, cloudOnes, chatFirstPlaces, showChatCounts */

const LIVE_EVERY = 10000;
const Live = {
  timer: null,
  checking: false,
  pending: false,
  tags: {},
  source: null,
  demo: false,
  told: new Set(),
};

function allReplies(data) {
  return (data.notes || []).flatMap((n) => n.replies.map((r) => ({ note: n, reply: r, key: r.url + '|' + r.date.getTime() })));
}

/** The letters and replies not yet opened. On the very first visit everything counts as read. */
function unread(data) {
  const needs = collectNeeds(data);
  const all = allReplies(data);
  if (Marks.fresh) {
    // The shared marks (marks.js) are not known yet: nothing counts as new rather than everything.
    if (Marks.source && !Marks.loaded) return { letters: [], replies: [] };
    Marks.fresh = false;
    marksAdd('letters', needs.map((n) => n.question));
    marksAdd('replies', all.map((r) => r.key));
  }
  return {
    letters: needs.filter((n) => !marksHas('letters', n.question)),
    replies: all.filter((r) => !marksHas('replies', r.key)),
  };
}

/** Marks what a window shows as read: 'letters' (and the help replies in them) or 'notes'. A mushroom's chat marks each
 *  line as it is seen (chatSeen in chat.js). */
function markSeen(what) {
  const data = World.data;
  if (!data) return;
  if (what === 'letters') {
    marksAdd('letters', collectNeeds(data).map((n) => n.question));
  }
  const replies = allReplies(data).filter((r) => what === 'notes' ||
    (what === 'letters' && (r.note.fields.kind === 'help' || (r.note.fields.kind === 'reply' && r.note.fields.question))));
  if (replies.length) marksAdd('replies', replies.map((r) => r.key));
  showUnread();
  refreshToast();
}

/** Draws the unread counts: bubbles, the ✉ button, the tab title, and the mailbox's glow. */
function showUnread() {
  const data = World.data;
  if (!data || !data.connected) return { letters: [], replies: [] };
  const u = unread(data);
  showChatCounts(data);
  const bubble = (id, n, label) => {
    const box = $(id);
    if (!box) return;
    let b = box.querySelector('.bubble');
    if (!n) { if (b) b.remove(); return; }
    if (!b) { b = el('span', { class: 'bubble', 'aria-hidden': 'true' }); box.append(b); }
    b.textContent = String(n);
    box.setAttribute('aria-label', `${box.getAttribute('aria-label').replace(/ · \d+ new.*$/, '')} · ${n} new ${label}`);
  };
  const nNew = u.letters.length + u.replies.length;
  bubble('obj-letters', nNew, nNew === 1 ? 'spore' : 'spores');
  const hud = $('hud-letters');
  hud.classList.toggle('unread', u.letters.length > 0);
  hud.dataset.unread = u.letters.length ? String(u.letters.length) : '';
  for (const o of World.objects || []) {
    if (o.kind === 'spores') o.state.unread = u.letters.length + u.replies.length;
  }
  const n = u.letters.length + u.replies.length;
  World.unreadSpores = n;
  if (typeof sporesGlow === 'function') sporesGlow();
  document.title = n ? `(${n}) Mycelium` : 'Mycelium';
  return u;
}

/** A message at the top for things that arrived while the page was open. */
function tellNew(u) {
  let fresh = [...u.letters.map((l) => ({ key: 'L' + l.question, kind: 'letter', item: l })),
    ...u.replies.map((r) => ({ key: 'R' + r.key, kind: 'reply', item: r }))].filter((x) => !Live.told.has(x.key));
  for (const x of fresh) Live.told.add(x.key);
  if (!fresh.length) return;
  // A reply to the chat in front of you shows right there.
  if (World.agentOpen && document.visibilityState === 'visible') {
    fresh = fresh.filter((x) => x.kind !== 'reply' || (x.item.note.fields.agent || 'honey-fungus') !== World.agentOpen);
    if (!fresh.length) return;
  }
  // This browser gets the sender's notifications: they tell about these already, so no second popup (the owner,
  // 2026-12-15: "i still got the popup notification 2 times").
  if (typeof pushedHere === 'function' && pushedHere()) return;
  const letters = fresh.filter((x) => x.kind === 'letter');
  const replies = fresh.filter((x) => x.kind === 'reply');
  let text;
  if (letters.length === 1) text = `✉ ${agentLabel(letters[0].item.from || 'honey-fungus')} asks you: ${letters[0].item.question}`;
  else if (letters.length) text = `✉ ${letters.length} new questions for you`;
  else if (replies.length === 1) {
    const who = replyWho(replies[0].item.reply.text);
    text = `💬 ${who === 'the-mac' ? 'The Mac' : agentLabel(who)} replied to your note`;
  }
  else text = `💬 ${replies.length} new replies to your notes`;
  const toast = $('toast');
  $('toast-text').textContent = text;
  toast.dataset.open = letters.length ? 'letters' : 'notes';
  // One reply: Read opens it in its mushroom's chat, unfolded and glowing (D76), not just the list of notes.
  toast.dataset.href = !letters.length && replies.length === 1 ? `#note=${replies[0].item.note.number}` : '';
  toast.dataset.notice = '';
  // What it tells about: once all of it is read (here or on another device), the message goes (marks.js).
  Marks.toastItems = { letters: letters.map((x) => x.item.question), replies: replies.map((x) => x.item.key) };
  toast.hidden = false;
  toast.classList.remove('pop');
  void toast.offsetWidth; // restart the little pop animation
  toast.classList.add('pop');
}

function replyWho(text) {
  if (/^\**The Mac:/.test(text)) return 'the-mac';
  const m = text.match(/^\**(Turkey tail(?: \d+)?|Oyster|Hat thrower|Lion's mane|Fly agaric):/);
  if (!m) return 'honey-fungus';
  return m[1].toLowerCase().replace(/'/g, '').replace(/ (\d+)$/, '-$1').replace(/ /g, '-');
}

/** The notes could not be read (loadAll): load again in 5 seconds, then 20, then 60, without waiting for news. */
function liveRetrySoon() {
  const now = Date.now();
  Live.again = [now + 5000, now + 20000, now + 60000];
}

/** Called by run() after every load. */
function liveAfterLoad(data, source, demo) {
  Live.source = source;
  Live.demo = demo;
  // What arrives while its window is open counts as read.
  const shown = !$('dlg').hidden && $('dlg-body');
  if (shown && shown.contains($('needs-list'))) markSeen('letters');
  if (shown && shown.contains($('notes'))) markSeen('notes');
  chatFirstPlaces(data);
  const u = showUnread();
  if (Live.started) tellNew(u);
  else for (const x of [...u.letters.map((l) => 'L' + l.question), ...u.replies.map((r) => 'R' + r.key)]) Live.told.add(x);
  Live.started = true;
  if (!Live.timer) {
    Live.timer = setInterval(check, LIVE_EVERY);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
  }
}

/** Is the owner in the middle of writing something? Then the page waits before redrawing. */
function busyTyping() {
  // A Send waiting for its second tap, or options picked but not sent yet: a redraw would lose them.
  if (document.querySelector('#dlg:not([hidden]) button.armed')) return true;
  if (document.querySelector('#dlg:not([hidden]) .opt[aria-pressed="true"]:not([data-sent])')) return true;
  const open = [...document.querySelectorAll('#dlg:not([hidden]) textarea, #dlg:not([hidden]) select')];
  // A read-only box (the start prompt) and words already sent are not typing.
  if (Pics.busy) return true; // pictures on their way
  if (Ideas.paste && document.querySelector('.studio.ideas')) return true; // a transcript that is not sent yet
  return open.some((t) => t === document.activeElement ||
    (t.tagName === 'TEXTAREA' && !t.readOnly && t.value.trim() && t.dataset.sent !== t.value));
}

async function check() {
  if (document.hidden || Live.checking || !Live.source) return;
  Live.checking = true;
  try {
    if (Live.demo) marksFromIssue(await Live.source.readMarks());
    if (Live.demo) { World.feed = await Live.source.readFeed(); refreshLive(); }
    // The cloud builders send their steps themselves (D147); a failure here never holds up the rest of the check.
    if (Live.source.readCloudFeeds && await Live.source.readCloudFeeds(cloudOnes(World.data)).catch(() => false)) refreshLive();
    const changed = Live.demo ? await Live.source.changed() : await githubChanged(Live.source);
    if (changed) {
      Live.pending = true;
      // GitHub's lists can lag a few seconds behind a change: look again twice more, so nothing stays missing until
      // the next change.
      Live.again = [Date.now() + 15000, Date.now() + 45000];
    }
    if (!Live.pending && Live.again && Live.again.length && Date.now() >= Live.again[0]) {
      Live.again.shift();
      Live.pending = true;
    }
    if (Live.pending && !busyTyping()) {
      Live.pending = false;
      await run(true, true);
      refreshOpenWindow();
    }
  } catch {
    // A failed check is tried again on the next round; the page keeps what it shows.
  } finally {
    Live.checking = false;
  }
}

/** Asks GitHub "only if changed" about the newest commit and the newest note change. */
async function githubChanged(source) {
  const base = `https://api.github.com/repos/${CONFIG.owner}/${CONFIG.repo}`;
  const asks = [
    ['commit', `${base}/commits/${CONFIG.branch}`, 'application/vnd.github.sha'],
    // A few, not one: the read marks' issue (marks.js) and the Mac's live feed (chat.js, D75) change often and are not
    // news, so the newest other one counts. The feed comes along in this answer: no request of its own.
    ['notes', `${base}/issues?state=all&creator=${CONFIG.owner}&sort=updated&direction=desc&per_page=8`, 'application/vnd.github+json'],
  ];
  let changed = false;
  for (const [key, url, accept] of asks) {
    const headers = { Authorization: `Bearer ${source.token}`, Accept: accept };
    if (Live.tags[key]) headers['If-None-Match'] = Live.tags[key];
    const res = await fetch(url, { headers, cache: 'no-store' });
    if (res.status === 304) continue;
    if (!res.ok) continue;
    const tag = res.headers.get('ETag');
    if (key === 'notes') {
      try {
        const list = await res.json();
        const mk = list.find((i) => i.title === MARKS_TITLE);
        if (mk) marksFromIssue(marksIssue(mk)); // another device read something
        const feed = list.map(feedFromIssue).find(Boolean);
        if (feed && (!World.feed || feed.updated !== World.feed.updated)) { World.feed = feed; refreshLive(); }
        const top = list.find((i) => i.title !== MARKS_TITLE && i.title !== LIVE_TITLE);
        const stamp = top ? top.updated_at : '';
        // The first look compares with what the load read, so a change made in between counts.
        if (Live.notesTop == null ? stamp && source.notesStamp && stamp > source.notesStamp : stamp !== Live.notesTop) changed = true;
        Live.notesTop = stamp;
      } catch { /* an odd answer: the next round looks again */ }
      if (tag) Live.tags[key] = tag;
      continue;
    }
    if (Live.tags[key] && tag !== Live.tags[key]) changed = true;
    if (!Live.tags[key]) {
      // The first look since the page loaded: compare with what the load read, so a change pushed in between counts.
      try {
        if (key === 'commit' && source.headSha && (await res.clone().text()).trim() !== source.headSha) changed = true;
      } catch { /* an odd answer: the next round looks again */ }
    }
    if (tag) Live.tags[key] = tag;
  }
  return changed;
}

document.addEventListener('DOMContentLoaded', () => {
  $('toast-open').addEventListener('click', () => {
    const where = $('toast').dataset.open;
    const href = $('toast').dataset.href;
    const notice = $('toast').dataset.notice;
    $('toast').hidden = true;
    // Opening a notification here counts as reading it: the bell's number goes, here and on the other devices.
    if (notice && marksSeeNotices(notice)) updateBell();
    World.opener = $('obj-letters');
    if (href) openTarget(href); else openPanel(where);
  });
  $('toast-x').addEventListener('click', () => { $('toast').hidden = true; });
});
