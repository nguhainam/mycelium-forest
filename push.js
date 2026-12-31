/* Mycelium as an app, with notifications (D32).
 *
 * - The page registers sw.js, so Chrome (Pixel and Mac) can install it as an app, and so pushes can be shown.
 * - Each device that turns notifications on gets a "device" issue in the private repo (label device, closed, title
 *   "device: <name>"): its push address and what it wants to hear about. No mushroom acts on it; only the sender
 *   (tools/notify.py, run beside Honey fungus's note watcher) reads it.
 * - The sender keeps one issue of its own ("device: sender"): its public push key and when it last checked in.
 * - A tap on a notification opens the page at the thing it is about, unfolded: #note=<n>, #card=<id>, #ask=<agent>,
 *   #start=<agent>:<card>, #agent=<id>, #letters or #notes.
 * Nothing here talks to anything but api.github.com and this page's own files. */
'use strict';

const DEVICE_KEY = 'mycelium.device';
const DEVICE_LABEL = 'device';
/** Every kind the page offers, saved with the choices, so the sender knows which kinds came later. */
const allKinds = () => ALERT_KINDS.map((k) => k[0]).join(',');
const SENDER_STALE_MINUTES = 40;

/** What a device can hear about; the third value is the default. Kinds match tools/notify.py. */
const ALERT_KINDS = [
  ['needs', 'A question for you', true],
  ['blocked', 'A mushroom is blocked', true],
  ['stopped', 'A mushroom stopped, has been quiet for 45 minutes, or holds the Mac past its time', true],
  ['asleep', 'A note not picked up in 5 minutes (is the Mac runner stopped?)', true],
  ['mac', 'The Mac goes to sleep or is back (the mushrooms pause and go on by themselves)', true],
  ['start', 'A job waiting for your Start (reviews while Oyster is off, test runs on the Mac, speed checks)', true],
  ['reply', 'A reply to your note (Honey fungus or a mushroom answered your message)', true],
  ['done', 'A task card done', true],
  ['merged', 'A pull request merged', false],
  ['handoff', 'A hand-off between mushrooms', false],
];

const Push = { devices: null, sender: null, read: false, merges: [], notices: [], loadedAt: 0, installPrompt: null, error: '' };
const RELOAD_SECONDS = 60; // how often the page reads the sender's list for the bell's count

// ------------------------------------------------------------------ the device issues

/** Fields of a device or sender issue: "name: value" lines (names may hold digits: p256dh). */
function deviceFields(body) {
  const f = {};
  for (const line of (body || '').split('\n')) {
    const m = line.match(/^([a-z0-9]+): ?(.*)$/);
    if (m) f[m[1]] = m[2].trim();
  }
  return f;
}

function deviceBody(f) {
  const order = ['kind', 'name', 'state', 'key', 'endpoint', 'p256dh', 'auth', 'wants', 'known', 'mute', 'quiet', 'tz', 'test'];
  return ['<!-- A device for Mycelium\'s notifications (D32). tools/notify.py reads it; no mushroom acts on it. -->',
    ...order.filter((k) => f[k] != null && f[k] !== '').map((k) => `${k}: ${f[k]}`)].join('\n');
}

async function loadDevices(source) {
  if (!source || !source.token) return;
  const url = `${source.base}/issues?labels=${DEVICE_LABEL}&state=all&creator=${CONFIG.owner}&per_page=50`;
  const res = await source.request(url, 'application/vnd.github+json', {}, 'read the notes (issues) of');
  const list = (await res.json()).filter((i) => !i.pull_request && i.title.startsWith('device: '))
    .map((i) => ({ number: i.number, title: i.title, updated: new Date(i.updated_at), f: deviceFields(i.body), body: i.body }));
  Push.sender = list.find((d) => d.f.kind === 'sender') || null;
  Push.devices = list.filter((d) => d.f.kind === 'device');
  Push.notices = noticesOf(Push.sender ? Push.sender.body : '');
  const was = Push.read ? JSON.stringify(Push.merges) : '';
  Push.merges = mergesOf(Push.sender ? Push.sender.body : '');
  Push.read = true;
  if (World.data && JSON.stringify(Push.merges) !== was) { // a merge waits for you, or no longer (D164)
    renderNeeds(World.data);
    sporesCounts(World.data);
    buildFloor(World.data);
  }
  Push.loadedAt = Date.now();
  if (Push.openedHref) { const href = Push.openedHref; Push.openedHref = ''; noticeOpened(href); }
}

/** The sender's list of recent notifications (D38): "notice: {json}" lines, newest first. */
function noticesOf(body) {
  const out = [];
  for (const line of (body || '').split('\n')) {
    if (!line.startsWith('notice: ')) continue;
    try {
      const n = JSON.parse(line.slice(8));
      const date = new Date(n.t);
      if (!Number.isNaN(date.getTime())) out.push({ ...n, date });
    } catch { /* a broken line is skipped */ }
  }
  return out;
}

/** The merges that wait for the owner (D164), "merge: {json}" lines: the pull request, the mushroom, when, its words. */
function mergesOf(body) {
  const out = [];
  for (const line of (body || '').split('\n')) {
    if (!line.startsWith('merge: ')) continue;
    try { const m = JSON.parse(line.slice(7)); if (m.u && m.a && m.t) out.push(m); } catch { /* a broken line is skipped */ }
  }
  return out;
}

function unseen(since) {
  const seen = since != null ? since : marksNotices(); // the newest seen on any device (marks.js)
  return Push.notices.filter((n) => n.date.getTime() > seen);
}

/** Which group a kind belongs to, its icon, and the filter it shows under (D53). */
const KIND_LOOK = {
  needs: ['?', 'you'], waiting: ['✋', 'you'], start: ['▶', 'you'], reply: ['✉', 'you'],
  blocked: ['⛔', 'trouble'], tests: ['✗', 'trouble'], stopped: ['⏸', 'trouble'], asleep: ['☾', 'trouble'], mac: ['💻', 'news'],
  mode: ['⇆', 'news'], done: ['✓', 'news'], merged: ['⇄', 'news'], handoff: ['→', 'news'],
};
const NOTICE_FILTERS = [['all', 'All'], ['you', 'For you'], ['trouble', 'Problems'], ['news', 'Done']];
const NOTICE_PAGE = 15;

function dayLabel(date) {
  const day = berlinDay(date);
  if (day === berlinDay(new Date())) return 'Today';
  if (day === berlinDay(new Date(Date.now() - 86400000))) return 'Yesterday';
  return day.slice(5).split('-').reverse().join('.') + '.';
}

/** The list of recent notifications (D38, tidied in D53): filters, grouped by day, newest first; the ones not seen
 *  here yet are marked; a tap opens the place. */
function renderNotices() {
  const box = $('notice-list');
  if (!box) return;
  box.replaceChildren();
  if (!Push.sender || !Push.notices.length) {
    box.append(el('p', { class: 'empty-line', text: !Push.sender && Push.devices == null ? 'Reading the list…' : 'No notifications yet.' }));
    updateTabs();
    return;
  }
  // Marked new: newer than what was seen before this window opened (it draws again while open).
  const fresh = new Set(unseen(Push.seenAtOpen));
  const filter = Push.filter || 'all';
  const chips = el('div', { class: 'chips', role: 'group', 'aria-label': 'Show' });
  for (const [k, label] of NOTICE_FILTERS) {
    const n = k === 'all' ? Push.notices.length : Push.notices.filter((x) => (KIND_LOOK[x.k] || [, 'news'])[1] === k).length;
    const c = el('button', { type: 'button', class: 'chip', 'aria-pressed': String(filter === k) }, label, el('span', { class: 'chip-n', text: String(n) }));
    c.addEventListener('click', () => { Push.filter = k; Push.shown = NOTICE_PAGE; renderNotices(); });
    chips.append(c);
  }
  box.append(chips);
  const list = Push.notices.filter((x) => filter === 'all' || (KIND_LOOK[x.k] || [, 'news'])[1] === filter);
  const shown = list.slice(0, Push.shown || NOTICE_PAGE);
  let day = '';
  let ul = null;
  for (const n of shown) {
    const label = dayLabel(n.date);
    if (label !== day) {
      day = label;
      ul = el('ul', { class: 'notices' });
      box.append(el('h4', { class: 'day', text: label }), ul);
    }
    const [icon, group] = KIND_LOOK[n.k] || ['•', 'news'];
    const sent = n.to && n.to.length ? `Sent to ${n.to.join(', ')}` : 'Not sent to any device (quiet hours, muted or turned off)';
    const item = el('button', { type: 'button', class: `notice g-${group}` + (fresh.has(n) ? ' new' : ''), title: sent },
      el('span', { class: 'who' }, sprite(agentInfo(n.a || 'honey-fungus').sprite, 'small'), el('span', { class: 'kind', text: icon })),
      el('span', { class: 'what' },
        el('span', { class: 'top' }, el('strong', { text: n.ti || '' }), el('span', { class: 'time', text: clock(n.date) })),
        n.b ? el('span', { class: 'body', text: n.b }) : null,
        n.to && n.to.length ? null : el('span', { class: 'unsent', text: '🔕 not sent (quiet hours, muted or off)' })));
    item.addEventListener('click', () => openTarget(new URL(n.u || '#alerts', location.href).href));
    ul.append(el('li', {}, item));
  }
  if (!list.length) box.append(el('p', { class: 'empty-line', text: 'Nothing of this kind among the last 50.' }));
  if (list.length > shown.length) {
    const more = el('button', { type: 'button', class: 'more', text: `Show older (${list.length - shown.length})` });
    more.addEventListener('click', () => { Push.shown = (Push.shown || NOTICE_PAGE) + NOTICE_PAGE * 2; renderNotices(); });
    box.append(more);
  }
  if (Push.notices[0]) marksSeeNotices(Push.notices[0].t);
  updateTabs();
  updateBell();
}

async function saveDevice(source, number, f) {
  const json = { 'Content-Type': 'application/json' };
  const what = 'change notes (issues) in';
  if (number) {
    await source.request(`${source.base}/issues/${number}`, 'application/vnd.github+json',
      { method: 'PATCH', headers: json, body: JSON.stringify({ title: `device: ${f.name}`, body: deviceBody(f) }) }, what);
    return number;
  }
  const res = await source.request(`${source.base}/issues`, 'application/vnd.github+json', { method: 'POST', headers: json,
    body: JSON.stringify({ title: `device: ${f.name}`, body: deviceBody(f), labels: [DEVICE_LABEL] }) }, 'open notes (issues) in');
  const i = await res.json();
  // Closed at once: a device is a setting, not a note, so no watcher or mushroom ever reads it as one.
  await source.request(`${source.base}/issues/${i.number}`, 'application/vnd.github+json',
    { method: 'PATCH', headers: json, body: JSON.stringify({ state: 'closed' }) }, what);
  return i.number;
}

function myDevice() {
  const n = Number(localStorage.getItem(DEVICE_KEY) || 0);
  return (Push.devices || []).find((d) => d.number === n) || null;
}

function senderAge() {
  if (!Push.sender || !Push.sender.f.last) return null;
  const t = Date.parse(Push.sender.f.last);
  return Number.isNaN(t) ? null : (Date.now() - t) / 60000;
}

// ------------------------------------------------------------------ the browser's side

function pushSupported() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

function keyBytes(b64) {
  const s = atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

async function subscribe(key) {
  const reg = await navigator.serviceWorker.ready;
  const old = await reg.pushManager.getSubscription();
  if (old) await old.unsubscribe();
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
  const j = sub.toJSON();
  return { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, key };
}

function guessName() {
  const ua = navigator.userAgent;
  if (/Android/.test(ua)) return 'Android phone';
  if (/iPhone|iPad/.test(ua)) return 'iPhone';
  if (/Macintosh/.test(ua)) return 'Mac';
  return 'This computer';
}

function installed() {
  return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
}

/** After a load: keep this device's push address in step with the sender's key (a new sender machine makes a new key,
 *  and the push service can drop an address). Quiet: only fixes what it can without asking. */
async function keepSubscribed(source) {
  if (!pushSupported() || Notification.permission !== 'granted' || !source || !source.token) return;
  await loadDevices(source);
  const d = myDevice();
  const key = Push.sender && Push.sender.f.key;
  if (!d || d.f.state === 'off' || !key) return;
  if (d.f.key === key && d.f.state === 'on') return;
  const sub = await subscribe(key);
  await saveDevice(source, d.number, { ...d.f, ...sub, state: 'on' });
  await loadDevices(source);
}

// ------------------------------------------------------------------ the Notifications window

function checks(list, chosen) {
  return el('div', { class: 'checks' }, ...list.map(([value, label]) => {
    const box = el('input', { type: 'checkbox', value });
    box.checked = chosen.includes(value);
    return el('label', { class: 'check' }, box, ` ${label}`);
  }));
}

function checked(box) {
  return [...box.querySelectorAll('input:checked')].map((i) => i.value);
}

function hourSelect(value, label) {
  const s = el('select', { 'aria-label': label });
  for (let h = 0; h < 24; h++) {
    const o = el('option', { value: String(h), text: `${String(h).padStart(2, '0')}:00` });
    if (String(h) === value) o.selected = true;
    s.append(o);
  }
  return s;
}

/** One line of the status card: an icon, strong words, and fine words after them. */
function statusRow(ok, strong, fine) {
  return el('li', { class: ok === true ? 'ok' : ok === false ? 'bad' : '' },
    el('span', { class: 'si', text: ok === true ? '✓' : ok === false ? '!' : '·' }),
    el('span', {}, el('strong', { text: strong }), fine ? el('span', { class: 'fine-inline', text: ` ${fine}` }) : null));
}

function senderRow() {
  const age = senderAge();
  if (age == null) return statusRow(false, 'The sender has not started.', 'The runner on the Mac starts it (tools/notify.py, D74); until then nothing is sent.');
  const when = ago(new Date(Date.now() - age * 60000));
  if (age > SENDER_STALE_MINUTES) {
    return statusRow(false, `The sender last checked in ${when}.`, 'The runner on the Mac has probably stopped, so nothing is sent: check that the Mac is on, awake and unlocked (setup/local.md).');
  }
  return statusRow(true, 'The sender is running', `(checked in ${when}).`);
}

/** After "Send a test": reads the sender's issue every 10 seconds for 90 seconds, so its answer shows here. */
async function watchTest(source) {
  for (let i = 0; i < 9; i++) {
    await new Promise((r) => setTimeout(r, 10000));
    if ($('dlg').hidden) return;
    try { await loadDevices(source); } catch { return; }
    renderAlerts();
  }
}

function installRow() {
  if (installed()) return statusRow(true, 'Opened as an app.');
  const how = el('details', { class: 'how' }, el('summary', { text: 'How to install it' }), el('ul', {},
    el('li', {}, el('strong', { text: 'Pixel phone: ' }), 'in Chrome, the ⋮ menu → Add to home screen → Install.'),
    el('li', {}, el('strong', { text: 'Mac: ' }), 'in Chrome, the install icon at the right of the address bar (or ⋮ → Cast, save and share → Install page as app).')));
  const row = statusRow(null, 'Not installed as an app here.', null);
  if (Push.installPrompt) {
    const b = el('button', { type: 'button', class: 'small', text: 'Install' });
    b.addEventListener('click', async () => { Push.installPrompt.prompt(); await Push.installPrompt.userChoice; Push.installPrompt = null; b.disabled = true; });
    row.lastChild.append(' ', b);
  }
  row.lastChild.append(how);
  return row;
}

/** The two tabs' labels: how many are new, and a warning on Settings when something is wrong. */
function updateTabs() {
  const t = $('alerts-tab-recent');
  if (!t) return;
  const n = unseen(Push.seenAtOpen).length;
  t.textContent = n ? `Recent · ${n} new` : 'Recent';
  const age = senderAge();
  const d = myDevice();
  const bad = Push.source && Push.source.token && Push.devices != null && (age == null || age > SENDER_STALE_MINUTES || !d || d.f.state !== 'on');
  $('alerts-tab-settings').textContent = bad ? 'Settings ⚠' : 'Settings';
}

function alertsTab(which) {
  // Each tab opens at its top (the tabs stay stuck at the window's top while scrolling).
  const scroller = $('alerts') && $('alerts').closest('.dlg-body');
  if (scroller && Push.tab !== which) scroller.scrollTop = 0;
  Push.tab = which;
  for (const t of ['recent', 'settings']) {
    const b = $(`alerts-tab-${t}`);
    if (b) b.setAttribute('aria-selected', String(t === which));
    const p = $(`alerts-${t}`);
    if (p) p.hidden = t !== which;
  }
}

function renderAlerts() {
  const box = $('alerts');
  if (!box) return;
  box.replaceChildren();
  const tabs = el('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Notifications' });
  for (const [t, label] of [['recent', 'Recent'], ['settings', 'Settings']]) {
    const b = el('button', { type: 'button', role: 'tab', id: `alerts-tab-${t}`, 'aria-controls': `alerts-${t}`, text: label });
    b.addEventListener('click', () => alertsTab(t));
    tabs.append(b);
  }
  const recent = el('section', { id: 'alerts-recent', role: 'tabpanel' }, el('div', { id: 'notice-list' }));
  const settings = el('section', { id: 'alerts-settings', role: 'tabpanel' });
  box.append(tabs, recent, settings);
  renderNotices();
  renderSettings(settings);
  alertsTab(Push.tab || 'recent');
  updateTabs();
}

function renderSettings(box) {
  const card = el('ul', { class: 'status-card' });
  box.append(card);
  const source = Push.source;
  if (!source || !source.token) {
    card.append(statusRow(false, 'Not connected.', 'Connect first (Settings ⚙): the settings are kept in your private repo.'), installRow());
    return;
  }
  if (!pushSupported()) {
    card.append(statusRow(false, 'This browser cannot get notifications.', 'Use Chrome on the Pixel phone and on the Mac (Safari would need Apple\'s push server, which the sender cannot reach).'), installRow());
    return;
  }
  if (Push.devices == null) {
    card.append(statusRow(null, Push.error || 'Reading the settings…'), installRow());
    return;
  }
  const status = el('p', { class: 'sent', role: 'status' });
  const busy = async (btn, work) => {
    btn.disabled = true;
    status.textContent = 'Saving…';
    try { await work(); await loadDevices(source); renderAlerts(); } catch (err) { status.textContent = err.message; btn.disabled = false; }
  };
  const d = myDevice();
  const on = d && d.f.state !== 'off';
  card.append(senderRow(),
    on ? statusRow(true, `On for "${d.f.name}".`, d.f.state === 'gone' ? 'The push service dropped this device\'s address; it is renewed now.'
      : d.f.test ? `Last test asked ${ago(new Date(d.f.test))}: it should arrive within a minute.` : '')
      : statusRow(false, 'Off on this device.'),
    installRow());
  if (Push.sender && Push.sender.f.error) card.append(statusRow(false, 'Last problem:', Push.sender.f.error));
  if (Notification.permission === 'denied') {
    box.append(el('p', { class: 'fine warn-line', text: 'Notifications are blocked for this page in the browser\'s settings. Allow them there (site settings → Notifications), then come back.' }));
  }
  if (!on) {
    const key = Push.sender && Push.sender.f.key;
    const name = el('input', { type: 'text', value: d ? d.f.name : guessName(), 'aria-label': 'Name of this device' });
    const turnOn = el('button', { type: 'button', class: 'send', text: 'Turn on notifications here' });
    turnOn.disabled = !key || Notification.permission === 'denied';
    turnOn.addEventListener('click', () => busy(turnOn, async () => {
      if (await Notification.requestPermission() !== 'granted') throw new Error('The browser did not allow notifications.');
      const sub = await subscribe(key);
      const f = { kind: 'device', name: name.value.trim() || guessName(), state: 'on', ...sub,
        wants: d ? d.f.wants : ALERT_KINDS.filter((k) => k[2]).map((k) => k[0]).join(','), known: d ? d.f.known : allKinds(), mute: d ? d.f.mute : '',
        quiet: d ? d.f.quiet : '', tz: TZ };
      localStorage.setItem(DEVICE_KEY, String(await saveDevice(source, d ? d.number : null, f)));
    }));
    box.append(el('div', { class: 'group' }, el('label', { class: 'group-title', text: 'Name of this device' }), name,
      el('div', { class: 'row' }, turnOn, status),
      key ? null : el('p', { class: 'fine', text: 'The button works once the sender has started (it makes the key the browser needs).' })));
  } else {
    const f = d.f;
    const known = (f.known || '').split(',');
    // Kinds added after this device saved (not in its known list): on until it saves again, as tools/notify.py does.
    const later = ['start', 'waiting', 'reply', 'mac'];
    const kinds = checks(ALERT_KINDS.map(([k, label]) => [k, `${(KIND_LOOK[k] || ['•'])[0]}  ${label}`]), [...(f.wants || '').split(','), ...later.filter((k) => !known.includes(k))]);
    const muted = (f.mute || '').split(',').filter(Boolean);
    const ids = (World.data ? World.rooms.filter((r) => r.character).map((r) => r.id) : []);
    const who = checks(ids.map((id) => [id, agentLabel(id)]), ids.filter((id) => !muted.includes(id)));
    who.classList.add('who-checks');
    const [qa, qb] = (f.quiet || '').split('-');
    const quietOn = el('input', { type: 'checkbox' });
    quietOn.checked = Boolean(f.quiet);
    const from = hourSelect(qa || '22', 'Quiet from');
    const to = hourSelect(qb || '7', 'Quiet until');
    const save = el('button', { type: 'button', class: 'send small', text: 'Save' });
    save.addEventListener('click', () => busy(save, () => saveDevice(source, d.number, {
      ...f, wants: checked(kinds).join(','), known: allKinds(), mute: ids.filter((id) => !checked(who).includes(id)).join(','),
      quiet: quietOn.checked ? `${from.value}-${to.value}` : '', tz: TZ,
    })));
    const test = el('button', { type: 'button', class: 'small', text: 'Send a test' });
    test.addEventListener('click', () => busy(test, async () => {
      await saveDevice(source, d.number, { ...f, test: new Date().toISOString() });
      watchTest(source);
    }));
    const off = el('button', { type: 'button', class: 'small', text: 'Turn off here' });
    off.addEventListener('click', () => busy(off, async () => {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) await sub.unsubscribe();
      await saveDevice(source, d.number, { ...f, state: 'off', endpoint: '', p256dh: '', auth: '' });
    }));
    box.append(
      el('div', { class: 'group' }, el('h4', { class: 'group-title', text: 'Tell me about' }), kinds),
      el('div', { class: 'group' }, el('h4', { class: 'group-title', text: 'From' }), who),
      el('div', { class: 'group' }, el('h4', { class: 'group-title', text: 'Quiet hours (Berlin time)' }),
        el('div', { class: 'quiet' }, el('label', { class: 'check' }, quietOn, ' Quiet from'), from, el('span', { text: 'to' }), to)),
      el('div', { class: 'row save-row' }, save, test, off, status),
      el('details', { class: 'how' }, el('summary', { text: 'Nothing arrives?' }),
        el('p', { class: 'fine', text: 'On the Mac: System Settings → Notifications → Google Chrome → Allow notifications, and Focus off. On the phone: Settings → Apps → Chrome (or the Mycelium app) → Notifications on.' })));
  }
  const others = Push.devices.filter((x) => x !== d);
  if (others.length) {
    box.append(el('div', { class: 'group' }, el('h4', { class: 'group-title', text: 'Your other devices' }), el('ul', { class: 'status-card' },
      ...others.map((x) => statusRow(x.f.state === 'on' ? true : x.f.state === 'gone' ? false : null, x.f.name,
        x.f.state === 'on' ? 'on' : x.f.state === 'gone' ? 'address dropped (opening the app there renews it)' : 'off')))));
  }
}

async function openAlerts() {
  Push.tab = 'recent';
  Push.filter = 'all';
  Push.shown = NOTICE_PAGE;
  Push.seenAtOpen = marksNotices();
  openPanel('alerts');
  renderAlerts();
  // The bell opened: a notification's message at the top has been seen in the list now (marks.js).
  if ($('toast').dataset.notice) $('toast').hidden = true;
  try { Push.error = ''; await loadDevices(Push.source); } catch (err) { Push.error = err.message; }
  renderAlerts();
}

// ------------------------------------------------------------------ opening a notification

/** Opens the window a notification points at, and unfolds the very thing it is about (the owner, 2026-12-12: "it
 *  should link to the right spot and toggle open the relevant message"): #note=<n> (the note's conversation, also
 *  inside Handled or Archived; a follow-up opens its first note), #card=<id> (the card on the Task board),
 *  #merge=<repo>/<n> (a merge that waits for you, D164), #ask=<agent> (that mushroom's question in For you), #start=<agent>:<card>, #agent=<id>, #letters, #notes. */
function openTarget(href) {
  const hash = new URL(href, location.href).hash.slice(1);
  if (!hash || !World.data) return;
  noticeOpened(href);
  history.replaceState(null, '', location.pathname + location.search);
  const cut = hash.indexOf('=');
  const what = cut < 0 ? hash : hash.slice(0, cut);
  let value = cut < 0 ? '' : hash.slice(cut + 1);
  try { value = decodeURIComponent(value); } catch { /* keep it as it came */ }
  if (what === 'agent') {
    const btn = document.querySelector(`.chamber[data-agent="${CSS.escape(value)}"]`);
    if (btn) openAgent(value, btn);
  } else if (what === 'tree') {
    if (typeof openTree === 'function') openTree();
  } else if (what === 'letters' || what === 'notes' || what === 'alerts') {
    if (what === 'alerts') openAlerts(); else openPanel(what);
  } else if (what === 'start') {
    const [agent, card] = value.split(':');
    const btn = document.querySelector(`.chamber[data-agent="${CSS.escape(agent || '')}"]`);
    if (!btn) { if (card) openTarget(`#card=${encodeURIComponent(card)}`); return; }
    World.startCard = card || '';
    openAgent(agent, btn);
    const start = [...document.querySelectorAll('#dlg .acts > .row button')].find((b) => b.textContent === 'Start');
    if (start) start.click();
  } else if (what === 'note') {
    // A follow-up note is shown inside the conversation it continues.
    // In the chat of the mushroom it is for (D76), at its newest message; else in the notes list.
    if (openNoteInChat(value)) return;
    const n = (World.data.notes || []).find((x) => String(x.number) === value);
    const root = n && n.fields.kind === 'reply' && n.fields.thread ? String(n.fields.thread) : value;
    openPanel('notes');
    reveal(document.querySelector(`#notes details[data-key="note-${CSS.escape(root)}"]`));
  } else if (what === 'card') {
    openPanel('tasks');
    reveal(document.querySelector(`#board .card[data-card="${CSS.escape(value)}"]`));
  } else if (what === 'merge') {
    openPanel('letters');
    reveal(document.querySelector(`#spores-for [data-merge="${CSS.escape(value)}"]`));
  } else if (what === 'ask') {
    openPanel('letters');
    const all = [...document.querySelectorAll('#spores-for [data-ask]')];
    reveal(all.find((x) => x.dataset.ask === value) || all.find((x) => x.dataset.from === value));
  }
}

/** A notification opened (from the system's, the toast or the list) counts as read on every device (marks.js): the
 *  newest one that points there. If the list is not read yet (the app opened from a notification), once it is. */
function noticeOpened(href) {
  const at = new URL(href, location.href).href;
  const n = Push.notices.find((x) => new URL(x.u || '#alerts', location.href).href === at);
  if (n) { if (marksSeeNotices(n.t)) updateBell(); } else if (!Push.loadedAt) Push.openedHref = at;
}

/** Unfolds everything around one item (and the item itself, if it folds), scrolls to it and makes it glow briefly. */
function reveal(node) {
  if (!node) return;
  for (let d = node; d; d = d.parentElement) if (d.tagName === 'DETAILS') d.open = true;
  requestAnimationFrame(() => {
    node.scrollIntoView({ block: 'start', behavior: 'smooth' });
    node.classList.remove('flash');
    void node.offsetWidth;
    node.classList.add('flash');
  });
}

/** Called by run() after every load. */
function afterLoad(data, source, demo) {
  Push.source = demo ? null : source;
  if (!Push.opened) {
    Push.opened = true;
    if (location.hash) openTarget(location.href);
    if (!demo) keepSubscribed(source).then(updateBell, () => {});
  } else if (!demo && Date.now() - Push.loadedAt > RELOAD_SECONDS * 1000) {
    // The bell counts notifications not seen here yet; the open list updates without touching the settings below it.
    Push.loadedAt = Date.now();
    loadDevices(source).then(() => { updateBell(); if ($('alerts').closest('#dlg')) renderNotices(); }, () => {});
  }
  updateBell();
}

/** The bell in real time (D55): the sender writes a notification 20 to 40 seconds after the event behind it, when the
 *  page has already redrawn, so the page also reads the sender's list on its own every 30 seconds while it is visible.
 *  A notification new since the last read shows at the top like a letter does, with "Open". */
const BELL_EVERY = 30000;
async function bellTick() {
  if (document.hidden || !Push.source || !Push.source.token || Push.ticking) return;
  Push.ticking = true;
  const before = Push.notices[0] ? Push.notices[0].t : null;
  try {
    await loadDevices(Push.source);
    // New since the last read, and not read on another device in the meantime.
    const fresh = before ? Push.notices.filter((n) => n.t > before && n.date.getTime() > marksNotices()) : [];
    updateBell();
    if ($('alerts').closest('#dlg')) renderNotices();
    else if (fresh.filter((x) => !sentHere(x)).length) {
      // A notification this device already got from the system is not shown a second time at the top.
      const shown = fresh.filter((x) => !sentHere(x));
      const n = shown[0];
      const toast = $('toast');
      $('toast-text').textContent = `🔔 ${n.ti || 'New notification'}${shown.length > 1 ? ` (+${shown.length - 1} more)` : ''}`;
      toast.dataset.open = '';
      toast.dataset.href = new URL(n.u || '#alerts', location.href).href;
      toast.dataset.notice = n.t; // goes once this one is read, here or on another device (marks.js)
      toast.hidden = false;
      toast.classList.remove('pop');
      void toast.offsetWidth;
      toast.classList.add('pop');
    }
  } catch { /* tried again in 30 seconds */ } finally {
    Push.ticking = false;
  }
}
setInterval(bellTick, BELL_EVERY);
document.addEventListener('visibilitychange', () => { if (!document.hidden) bellTick(); });

/** This browser gets the sender's notifications from the system (its device is on). */
function pushedHere() {
  const d = myDevice();
  return Boolean(d && d.f.state === 'on' && typeof Notification !== 'undefined' && Notification.permission === 'granted');
}

/** The sender pushed this notification to this browser's device (its "to" list names it, not refused). */
function sentHere(n) {
  const d = myDevice();
  return Boolean(d && pushedHere() && (n.to || []).some((x) => x === d.f.name));
}

function updateBell() {
  const b = $('hud-bell');
  if (!b) return;
  const d = myDevice();
  const age = senderAge();
  const warn = d && d.f.state === 'on' && (age == null || age > SENDER_STALE_MINUTES);
  const count = unseen().length;
  hudCount('hud-bell', (warn ? '!' : '') + (count ? `${warn ? ' ' : ''}${count > 9 ? '9+' : count}` : ''));
  b.classList.toggle('warn', !!warn);
  b.classList.toggle('has-new', count > 0);
  b.title = warn ? 'Notifications: the sender is not running'
    : count ? `${count} new notification${count === 1 ? '' : 's'}` : 'Notifications and the app';
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('message', (ev) => { if (ev.data && ev.data.open) openTarget(ev.data.open); });
}
window.addEventListener('beforeinstallprompt', (ev) => { ev.preventDefault(); Push.installPrompt = ev; });
$('hud-bell').addEventListener('click', () => { World.opener = $('hud-bell'); openAlerts(); });
