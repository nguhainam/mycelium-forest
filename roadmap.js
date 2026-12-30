/* The timeline in the forest's sky (D54, D145): a road of stars, one for each of pixel's milestones. Gold stars behind are
 * the milestones that are done, the shooting star is the one being built now, the pale stars ahead come next, in the
 * order they will be built, and the hollow ones at the end are put off without a date. All of it is read from pixel's
 * own plan (state/milestones.json, tools/milestones.py), the cards and the progress files (milestonePath() in app.js).
 * A tap opens the Task board's Milestones with that one's steps.
 * Until 2026-12-30 the stars were single tasks (D54); those are on the Task board, still in the Stargazer's order.
 * Below it: the Journal's "Today in brief", which the Stargazer (agents/stargazer.md) writes to state/roadmap.json. */
'use strict';

function firstSentence(t) {
  return String(t || '').split(/(?<=\.)\s/)[0].replace(/\s+/g, ' ').trim();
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
  const c = { done: ['#ffd76e', '#fff2c0', '#c89a3a'], later: ['#8a9ad8', '#8a9ad8', '#8a9ad8'] }[kind] || ['#c8d4ff', '#eef2ff', '#8a9ad8'];
  if (kind === 'later') {
    // Hollow: only the tips and the middle, a milestone put off without a date.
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

// ------------------------------------------------------------------ the strip in the sky

/** The stars: every milestone in the order of milestonePath(), each with the words of its caption. */
function milestoneStars(data) {
  const p = milestonePath(data);
  const star = (kind, x, when, more) => ({ kind, id: x.m.id, title: `Milestone ${x.m.id}: ${x.m.name}`, when, more });
  const count = (x) => (x.total ? `${x.ready} of ${x.total} steps done${x.built ? `, ${x.built} more built` : ''}` : '');
  const now = p.now.map((x) => {
    const loc = x.card && typeof localRun === 'function' ? localRun(x.card.takenBy || x.card.for, data) : null;
    const waiting = Boolean(loc && loc.state === 'waiting');
    const step = x.steps.find((s) => s.status === 'doing');
    return { ...star('now', x, waiting ? 'Now · waits for you' : 'Now', [count(x), step && `now ${stepLabel(step)}`].filter(Boolean).join(', ')), waiting };
  });
  return [
    ...p.done.map((x) => star('done', x, `Done ${milestoneDay(x.m)}`.trim(), '')),
    ...(now.length ? now : [{ kind: 'now', id: '', title: 'No milestone is being built now.', when: 'Now', more: '' }]),
    ...p.next.map((x, i) => star('next', x, `Next ${i + 1}`, x.ready || x.built ? `begun, ${count(x)}` : '')),
    ...p.later.map((x) => star('later', x, (MS_STATUS[x.m.status] || MS_STATUS.deferred).word, '')),
  ];
}

/** The strip: a row of stars with the milestone's number under each, ‹ › to step through them, and one caption line for
 *  the star picked (the shooting star at first). A tap on a star or on the caption opens the list of milestones there. */
function renderStars(data) {
  const box = $('star-path');
  if (!box) return;
  const known = Boolean(data.milestones && Array.isArray(data.milestones.milestones) && data.milestones.milestones.length);
  $('sky').classList.toggle('no-stars', !known);
  const all = known ? milestoneStars(data) : [];
  const before = (World.stars || [])[World.starPick];
  World.stars = all;
  // The same milestone stays picked when the list changes under it.
  const same = before ? all.findIndex((s) => s.id === before.id) : -1;
  World.starPick = same >= 0 ? same : Math.max(0, all.findIndex((s) => s.kind === 'now'));
  const keep = box.scrollLeft;
  const first = !box.children.length;
  box.replaceChildren();
  all.forEach((s, i) => {
    const node = el('button', { type: 'button', class: `star s-${s.kind}${s.waiting ? ' stuck' : ''}${i === 0 || all[i - 1].kind !== s.kind ? ' group-start' : ''}`,
      'data-i': String(i), 'aria-label': `${s.when}: ${s.title}` },
    i === 0 || all[i - 1].kind !== s.kind ? el('span', { class: 'star-group', text: s.kind }) : null,
    starCanvas(s.kind),
    el('span', { class: 'star-n', text: s.id || '·' }));
    node.addEventListener('click', () => { pickStar(i, true); World.opener = node; openMilestone(s.id); });
    box.append(node);
  });
  pickStar(World.starPick, first);
  if (!first) box.scrollLeft = keep;
}

/** Marks star i as picked, writes its caption and, when asked, scrolls it into the middle. */
function pickStar(i, scroll) {
  const all = World.stars || [];
  $('star-caption').hidden = !all.length;
  if (!all.length) return;
  World.starPick = Math.max(0, Math.min(all.length - 1, i));
  const s = all[World.starPick];
  for (const n of $('star-path').children) n.classList.toggle('picked', Number(n.dataset.i) === World.starPick);
  $('star-caption').replaceChildren(el('span', { class: `star-when s-${s.kind}`, text: s.when }),
    el('span', { class: 'cap-text', text: `${s.title}${s.more ? ` · ${s.more}` : ''}` }));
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
$('star-caption').addEventListener('click', () => {
  const s = (World.stars || [])[World.starPick || 0];
  World.opener = $('star-caption');
  openMilestone(s ? s.id : '');
});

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
