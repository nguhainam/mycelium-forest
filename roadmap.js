/* The star path (D54): a road of stars in the forest's sky. Gold stars behind are the last things done (merged pull
 * requests and finished cards), the shooting star is what is being done now (taken cards), and the pale stars ahead
 * are the next things to do, in the order they will happen.
 * Done and Now are facts the page reads from the events and cards. The order of Next is judgement: the Stargazer, a
 * small Haiku session (agents/stargazer.md), writes it to state/roadmap.json; a hollow star is a step it expects from
 * the mushrooms' rules (Oyster reviews every pull request) that has no card yet. The same file carries the Journal's
 * "Today in brief". */
'use strict';

const STAR_DONE = 5;
const STAR_NEXT = 10;
const STAR_NOW_KINDS = ['task_started', 'mac_busy', 'pr_opened', 'pr_merged', 'report', 'blocked', 'stopped', 'needs_me', 'tests_failed', 'handoff'];

function firstSentence(t) {
  return String(t || '').split(/(?<=\.)\s/)[0].replace(/\s+/g, ' ').trim();
}

/** Done, Now and Next for the star path. */
/** A card's What in a few words: up to its first comma or colon outside brackets ("Give math.log(x, 2) exact …")
 *  that ends three words or more ("fewer, bigger pull requests" is not cut after "fewer"). */
function shortWhat(text) {
  // "Must fix (the owner, …): what" ranks the card (card.py); the words after it say what it is.
  const t = firstSentence(text).replace(/^Must fix(?: \([^)]*\))?: /, '');
  let depth = 0;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if ((ch === ',' || ch === ':') && depth === 0 && t.slice(0, i).trim().split(/\s+/).length >= 3 && !/\d/.test(t[i + 1] || '')) return t.slice(0, i).replace(/\.$/, '');
  }
  return t.replace(/\.$/, '');
}

function starPath(data) {
  const last = new Map();
  for (const e of data.events) if (e.task) last.set(e.task, e);
  // Done: every merged pull request, and the finished cards that merged none (reviews, findings), newest last.
  const done = [];
  const merged = new Set();
  for (const e of data.events) {
    if (e.kind !== 'pr_merged') continue;
    merged.add(e.task);
    done.push({ kind: 'done', agent: e.agent, title: e.text, card: e.task, link: e.link, date: e.date });
  }
  for (const c of data.cards) {
    if (c.state !== 'done' || merged.has(c.id) || !last.has(c.id)) continue;
    const e = last.get(c.id);
    const report = [...data.events].reverse().find((x) => x.task === c.id && x.kind === 'report');
    done.push({ kind: 'done', agent: c.takenBy || e.agent || c.for, title: report ? report.text : firstSentence(c.parts.What) || c.id,
      card: c.id, link: (report && report.link) || e.link || repoFileUrl(c.path), date: e.date });
  }
  done.sort((a, b) => a.date - b.date);
  // Now: the taken cards, each with its latest line.
  const looked = data.looked && data.looked.sessions && Date.now() - utc(data.looked.checked) < LOOKOUT_STALE_MINUTES * 60000 ? data.looked.sessions : {};
  const nowAll = data.cards.filter((c) => c.state === 'taken').map((c) => {
    const e = [...data.events].reverse().find((x) => x.task === c.id && STAR_NOW_KINDS.includes(x.kind));
    const agent = c.takenBy || c.for;
    const look = looked[agent];
    // The card in a few words ("Build milestone 14.5"), then its latest line; after a merge or a report it is between
    // steps, so the line is not repeated from Done as if it were still going on.
    const short = shortWhat(c.parts.What) || c.id;
    const between = e && ['pr_merged', 'report', 'handoff'].includes(e.kind);
    const title = !e ? short : between ? `${short}: between steps (last: ${e.text})` : `${short}: ${e.text}`;
    return { kind: 'now', agent, card: c.id, short, title, date: e ? e.date : null,
      link: repoFileUrl(c.path), stuck: Boolean(e && ['blocked', 'stopped', 'tests_failed'].includes(e.kind)),
      waiting: Boolean(look && look.state === 'waiting') };
  }).sort((a, b) => (b.date || 0) - (a.date || 0));
  // One star per mushroom (2026-12-14: Turkey tail held six cards and showed six Now stars while it ran one check):
  // the card with its latest line; the others it holds (taken to fold into a later pull request, or a milestone
  // between steps) are listed with it.
  const now = [];
  for (const s of nowAll) {
    const first = now.find((x) => x.agent === s.agent);
    if (first) first.also.push(s); else now.push({ ...s, also: [] });
  }
  // Its newest line counts, whatever task it names (2026-12-14: Turkey tail wrote its steps as m14-5-e and m14-5-f,
  // and the star kept a "blocked" line of 06:39 under build-pixel-m14-5 after the block had long passed).
  for (const s of now) {
    const e = [...data.events].reverse().find((x) => x.agent === s.agent && STAR_NOW_KINDS.includes(x.kind));
    if (!e || (s.date && e.date <= s.date)) continue;
    const between = ['pr_merged', 'report', 'handoff'].includes(e.kind);
    s.title = between ? `${s.short}: between steps (last: ${e.text})` : `${s.short}: ${e.text}`;
    s.date = e.date;
    s.stuck = ['blocked', 'stopped', 'tests_failed'].includes(e.kind);
  }
  // Next: the Stargazer's order; cards it has not placed yet (new since its plan) at the end, in the board's order.
  const waiting = (c) => c && (c.state === 'open' || c.state === 'blocked');
  const byId = new Map(data.cards.map((c) => [c.id, c]));
  const plan = data.roadmap && Array.isArray(data.roadmap.next) ? data.roadmap.next : [];
  const next = [];
  for (const s of plan) {
    if (s.card && !waiting(byId.get(s.card))) continue; // done, taken or dropped since the plan
    // An expected step about pull request #N is out of date once a review or fix card for #N exists (as tools/stars.py).
    if (!s.card && [...`${s.title} ${s.why || ''}`.matchAll(/#(\d+)/g)].some((m) =>
      data.cards.some((c) => new RegExp(`^(review|fix)-[a-z0-9-]+?-${m[1]}(-\\d+)?$`).test(c.id)))) continue;
    next.push({ kind: s.card ? 'next' : 'expected', agent: s.agent, title: s.title, why: s.why, card: s.card, owner: Boolean(s.owner),
      link: s.card ? repoFileUrl(byId.get(s.card).path) : '' });
  }
  const placed = new Set(next.map((s) => s.card).filter(Boolean));
  for (const c of data.cards.filter((x) => waiting(x) && !placed.has(x.id)).sort(byRank(data.cards))) {
    next.push({ kind: 'next', agent: c.for, title: firstSentence(c.parts.What) || c.id, card: c.id, unplanned: true,
      why: plan.length ? 'New since the last plan: not placed yet.' : 'In the board\'s order (no plan from the Stargazer yet).',
      owner: /\bowner\b/i.test(c.parts['Wait for'] || ''), link: repoFileUrl(c.path) });
  }
  return { done: done.slice(-STAR_DONE), now, next: next.slice(0, STAR_NEXT), planned: data.roadmap ? new Date(utc(data.roadmap.checked)) : null };
}

// ------------------------------------------------------------------ pixel stars

function drawStar(canvas, kind) {
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, canvas.width, canvas.height);
  const dot = (x, y, c, w = 1, h = 1) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  if (kind === 'now') {
    // A shooting star: a fading trail from the lower left that runs straight into the middle of a big bright star at
    // the upper right (the owner, 2026-12-12); the star is drawn over the trail's end.
    const cx = 16;
    const cy = 5;
    const trail = ['#5a6aa8', '#7a8ac8', '#a8b4e8', '#d0d8ff', '#fff2c0'];
    const [x0, y0, x1, y1] = [1, 13, cx - 0.5, cy - 0.5];
    const steps = Math.round(x1 - x0);
    for (let i = 0; i <= steps; i++) {
      dot(x0 + i, Math.round(y0 + (y1 - y0) * (i / steps)), trail[Math.min(4, Math.floor(i / (steps / 5)))], i > steps / 2 ? 2 : 1, 1);
    }
    dot(cx - 1, cy - 4, '#ffe9a0', 2, 9); dot(cx - 4, cy - 1, '#ffe9a0', 9, 2);
    dot(cx - 2, cy - 2, '#ffd76e', 4, 4); dot(cx - 1, cy - 1, '#fffbe8', 2, 2);
    return;
  }
  const c = { done: ['#ffd76e', '#fff2c0', '#c89a3a'], next: ['#c8d4ff', '#eef2ff', '#8a9ad8'], owner: ['#ffb070', '#ffe2c0', '#c87a3a'],
    expected: ['#8a9ad8', '#8a9ad8', '#8a9ad8'] }[kind] || ['#c8d4ff', '#eef2ff', '#8a9ad8'];
  if (kind === 'expected') {
    // Hollow: only the tips and the middle, a star still to come.
    dot(4, 0, c[0]); dot(4, 8, c[0]); dot(0, 4, c[0]); dot(8, 4, c[0]); dot(4, 2, c[0]); dot(4, 6, c[0]); dot(2, 4, c[0]); dot(6, 4, c[0]);
    dot(4, 4, '#c8d4ff');
    return;
  }
  dot(4, 0, c[2], 1, 9); dot(0, 4, c[2], 9, 1);
  dot(4, 1, c[0], 1, 7); dot(1, 4, c[0], 7, 1); dot(3, 3, c[0], 3, 3); dot(4, 4, c[1]);
}

function starCanvas(kind) {
  const now = kind === 'now';
  const cv = el('canvas', { width: now ? '21' : '9', height: now ? '15' : '9', class: `star-art${now ? ' big' : ''}`, 'aria-hidden': 'true' });
  drawStar(cv, kind);
  return cv;
}

function starKind(s) {
  return s.kind === 'next' && s.owner ? 'owner' : s.kind;
}

function starWhen(s) {
  return berlinDay(s.date) === berlinDay(new Date()) ? clock(s.date) : `${berlinDay(s.date).slice(8)}.${berlinDay(s.date).slice(5, 7)}. ${clock(s.date)}`;
}

// ------------------------------------------------------------------ the strip in the sky

/** The strip: a row of stars with a mushroom face each, ‹ › to step through them, and one caption line for the star
 *  picked (the shooting star at first). A tap picks a star; a tap on the picked star or on the caption opens the
 *  window with every detail. */
function renderStars(data) {
  const box = $('star-path');
  if (!box) return;
  const p = starPath(data);
  const all = [...p.done, ...(p.now.length ? p.now : [{ kind: 'now', agent: '', title: 'Nobody is working on a card now.', rest: true }]), ...p.next];
  World.stars = all;
  const nowAt = all.findIndex((s) => s.kind === 'now');
  if (World.starPick == null || World.starPick >= all.length) World.starPick = nowAt;
  const keep = box.scrollLeft;
  const first = !box.children.length;
  box.replaceChildren();
  all.forEach((s, i) => {
    const k = starKind(s);
    const startsGroup = i === 0 || all[i - 1].kind !== s.kind && !(all[i - 1].kind === 'next' && s.kind === 'expected') && !(all[i - 1].kind === 'expected' && s.kind === 'next');
    const node = el('button', { type: 'button', class: `star s-${k}${s.stuck || s.waiting ? ' stuck' : ''}${startsGroup ? ' group-start' : ''}`,
      'data-i': String(i), 'aria-label': `${s.kind === 'done' ? 'Done' : s.kind === 'now' ? 'Now' : `Next ${p.next.indexOf(s) + 1}`}: ${s.title}` },
    startsGroup ? el('span', { class: 'star-group', text: s.kind === 'done' ? 'done' : s.kind === 'now' ? 'now' : 'next' }) : null,
    starCanvas(k),
    s.agent && s.agent !== 'owner' ? sprite(agentInfo(s.agent).sprite, 'small') : el('span', { class: 'you', text: s.agent === 'owner' ? 'you' : '·' }));
    node.addEventListener('click', () => {
      if (World.starPick === i) { World.opener = node; openStars(i); return; }
      pickStar(i, true);
    });
    box.append(node);
  });
  pickStar(World.starPick, first);
  if (!first) box.scrollLeft = keep;
}

/** Marks star i as picked, writes its caption and, when asked, scrolls it into the middle. */
function pickStar(i, scroll) {
  const all = World.stars || [];
  if (!all.length) return;
  World.starPick = Math.max(0, Math.min(all.length - 1, i));
  const s = all[World.starPick];
  for (const n of $('star-path').children) n.classList.toggle('picked', Number(n.dataset.i) === World.starPick);
  const nexts = all.filter((x) => x.kind === 'next' || x.kind === 'expected');
  const when = s.kind === 'done' ? `Done ${starWhen(s)}` : s.kind === 'now' ? (s.waiting ? 'Now · waits for you' : s.stuck ? 'Now · stuck' : 'Now')
    : `Next ${nexts.indexOf(s) + 1}${s.owner ? ' · needs you' : ''}${s.kind === 'expected' ? ' · expected' : ''}`;
  const cap = $('star-caption');
  cap.replaceChildren(el('span', { class: `star-when s-${starKind(s)}`, text: when }),
    el('span', { class: 'cap-text', text: `${s.agent ? `${s.agent === 'owner' ? 'You' : agentLabel(s.agent)}: ` : ''}${s.title}${
      s.also && s.also.length ? ` (also holds ${s.also.length} more card${s.also.length === 1 ? '' : 's'})` : ''}` }));
  $('star-prev').disabled = World.starPick === 0;
  $('star-next').disabled = World.starPick === all.length - 1;
  if (scroll) {
    const node = $('star-path').querySelector(`[data-i="${World.starPick}"]`);
    const box = $('star-path');
    if (node) box.scrollTo({ left: node.offsetLeft - box.clientWidth / 2 + node.offsetWidth / 2, behavior: REDUCED_MOTION ? 'auto' : 'smooth' });
  }
}

$('star-prev').addEventListener('click', () => pickStar((World.starPick || 0) - 1, true));
$('star-next').addEventListener('click', () => pickStar((World.starPick || 0) + 1, true));
$('star-caption').addEventListener('click', () => { World.opener = $('star-caption'); openStars(World.starPick || 0); });

// ------------------------------------------------------------------ the window

function openStars(focus) {
  const data = World.data;
  const p = starPath(data);
  const all = [...p.done, ...p.now, ...p.next];
  const body = el('div', { class: 'stars-panel' });
  body.append(el('p', { class: 'fine', text: 'What was done lately, what is being done now, and what comes next, in the order it will happen.' }));
  const sections = [['Done lately', p.done, 'The last merged pull requests and finished cards.'],
    ['Now', p.now, p.now.length ? '' : 'Nobody is working on a card now.'],
    ['Next', p.next, p.next.length ? '' : 'No card is waiting.']];
  let n = 0;
  for (const [title, list, empty] of sections) {
    body.append(el('h3', { class: 'stars-h', text: title }));
    if (empty && !list.length) body.append(el('p', { class: 'fine', text: empty }));
    const ol = el('ol', { class: 'stars-list' });
    list.forEach((s) => {
      const k = starKind(s);
      const idx = p.next.indexOf(s);
      const meta = [];
      if (s.kind === 'done' && s.date) meta.push(`${berlinDay(s.date) === berlinDay(new Date()) ? 'today' : berlinDay(s.date)} ${clock(s.date)}`);
      if (s.kind === 'now' && s.date) meta.push(`latest ${ago(s.date)}`);
      if (s.why) meta.push(s.why);
      const li = el('li', { class: `star-row s-${k}${s.stuck || s.waiting ? ' stuck' : ''}`, 'data-i': String(n) },
        el('span', { class: 'star-icon' }, starCanvas(k)),
        el('span', { class: 'star-body' },
          el('span', { class: 'star-line' }, s.agent && s.agent !== 'owner' ? sprite(agentInfo(s.agent).sprite, 'small') : null,
            el('strong', { text: `${s.agent === 'owner' ? 'You' : agentLabel(s.agent)}: ` }), s.title),
          meta.length ? el('span', { class: 'star-meta', text: meta.join(' · ') }) : null,
          s.also && s.also.length ? el('span', { class: 'star-meta' }, `Also holds ${s.also.length} card${s.also.length === 1 ? '' : 's'}: `,
            ...s.also.flatMap((x, j) => [j ? ' · ' : '', safeLink(x.link || '', x.card), ` ${shortWhat(((data.cards.find((c) => c.id === x.card) || {}).parts || {}).What) || ''}`])) : null,
          el('span', { class: 'star-tags' },
            s.kind === 'next' || s.kind === 'expected' ? el('span', { class: 'badge st-rest', text: `${idx + 1}` }) : null,
            s.kind === 'expected' ? el('span', { class: 'badge st-rest', text: '☆ expected, no card yet' }) : null,
            s.owner ? el('span', { class: 'badge st-needs', text: '✋ needs you' }) : null,
            s.waiting ? el('span', { class: 'badge st-needs', text: '✋ waits for you in its session' }) : null,
            s.stuck && !s.waiting ? el('span', { class: 'badge st-blocked', text: '⛔ stuck' }) : null,
            s.card ? safeLink(s.link || '', s.card) : s.link ? safeLink(s.link, '↗') : null)));
      n++;
      ol.append(li);
    });
    if (list.length) body.append(ol);
  }
  body.append(el('p', { class: 'fine stars-foot', text: p.planned
    ? `Done and Now come from the events and cards. The order of Next is written by the Stargazer (Haiku) from the cards and the mushrooms' rules, ${ago(p.planned)}; ☆ is a step it expects that has no card yet. Cards made since then wait at the end.`
    : 'Done and Now come from the events and cards. The Stargazer (Haiku) has not written its order yet, so Next is in the task board\'s order.' }));
  openDialog('The star path: done, now, next', null, body);
  const target = body.querySelector(`.star-row[data-i="${CSS.escape(String(Math.min(focus || 0, all.length - 1)))}"]`);
  if (target) { target.classList.add('focus'); requestAnimationFrame(() => target.scrollIntoView({ block: 'center' })); }
}

// ------------------------------------------------------------------ the Journal's "Today in brief"

/** The pull requests merged on a Berlin day, by milestone (counted here, never by Haiku; the same rule as
 *  tools/stars.py merged_on): a build card names its milestone (build-pixel-m14-5 is pixel milestone 14.5), a fix
 *  card for pull request #N counts where #N counts, the rest are "other". Biggest group first, "other" last. */
function mergedGroups(data, day) {
  const prTask = new Map();
  for (const e of data.events) {
    const m = e.kind === 'pr_merged' && /\/pull\/(\d+)$/.exec(e.link || '');
    if (m && !prTask.has(m[1])) prTask.set(m[1], { task: e.task || '', project: e.project || '' });
  }
  const groupOf = (task, deep, project) => {
    let m = /^build-([a-z0-9]+(?:-[a-z]+)*?)-m(\d+)(?:-(\d+))?$/.exec(task || '');
    if (m) return `${m[1]} milestone ${m[2]}${m[3] ? '.' + m[3] : ''}`;
    // A step of it (m14-5-e, m14-5-f3): the builder names its steps so (2026-12-14).
    m = /^m(\d+)(?:-(\d+))?(?:-[a-z][a-z0-9]*)?$/.exec(task || '');
    if (m && project) return `${project} milestone ${m[1]}${m[2] ? '.' + m[2] : ''}`;
    m = /^fix-[a-z0-9-]+?-(\d+)-\d+$/.exec(task || '');
    const pr = m && prTask.get(m[1]);
    if (pr && deep && pr.task !== task) return groupOf(pr.task, false, pr.project);
    return 'other';
  };
  const groups = new Map();
  for (const e of data.events) {
    if (e.kind !== 'pr_merged' || berlinDay(e.date) !== day) continue;
    const g = groupOf(e.task, true, e.project);
    groups.set(g, (groups.get(g) || 0) + 1);
  }
  return [...groups].sort((a, b) => (a[0] === 'other') - (b[0] === 'other') || b[1] - a[1]);
}

function renderDayBrief(data, day) {
  const box = $('day-brief');
  if (!box) return;
  const r = data.roadmap;
  const groups = mergedGroups(data, day);
  const total = groups.reduce((n, g) => n + g[1], 0);
  // The day shown may be yesterday (just after midnight, before anything happens today): its brief is in earlier.
  const past = r && r.day !== day && r.earlier && Array.isArray(r.earlier[day]) ? r.earlier[day] : null;
  const points = r && r.day === day && Array.isArray(r.summary) ? r.summary : past || [];
  box.replaceChildren();
  box.hidden = !total && !points.length;
  if (box.hidden) return;
  box.append(el('h3', { text: day === berlinDay(new Date()) ? 'Today in brief' : `${day} in brief` }));
  if (total) {
    box.append(el('p', { class: 'brief-count', title: 'Counted from the merged pull requests in the day\'s events' },
      el('b', { text: `${total} pull request${total === 1 ? '' : 's'} merged` }),
      ...groups.map(([g, n]) => el('span', { class: 'chip', text: `${g}: ${n}` }))));
  }
  if (points.length) {
    box.append(el('ul', {}, ...points.map((t) => el('li', {}, rich(t)))),
      el('p', { class: 'fine', text: past ? 'Written by the Stargazer from the day\'s events, at its last plan that day.'
        : `Written by the Stargazer from the day's events, ${ago(new Date(utc(r.checked)))}.` }));
  }
}
