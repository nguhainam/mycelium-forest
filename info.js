// The cheat sheet behind ⓘ in the top bar: who the mushrooms are, what each status, bubble and lantern means, and
// how the whole thing works, in plain words. Built from AGENTS and STATES (app.js) and the bubble font (world.js).
/* global AGENTS, STATES, GLYPHS, sprite, el, $, openDialog, World */
'use strict';

const INFO_ROLES = {
  'honey-fungus': 'The one you can ask for anything. Answers your questions, records your decisions, writes the task cards and looks after the board. What you want changed around the mushrooms it changes itself: this page, their rules, tools, models and limits (D144); pixel\'s code stays with Turkey tail. The Mac starts it for each note to it and for a short round every morning.',
  'turkey-tail': 'Writes pixel\'s code, milestone by milestone, and opens and merges its own pull requests. Runs on the Mac (D74) and takes the Mac lock to build and test. There can be several (Turkey tail 1, 2).',
  oyster: 'Reviews every pull request and runs the bigger test runs. Never writes code. Runs on the Mac (D74); takes the Mac lock only for the bigger test runs.',
  'hat-thrower': 'Measures speed on the Mac (its Retina screen is the judge). Never changes code.',
  'lions-mane': 'The scout: runs Game-Research\'s weekly and monthly analysis and studies of what game makers want (the analysis itself always runs on Haiku 5.5), and turns what stands out into proposals for pixel\'s plan, for you to approve (D70). Runs on the Mac (D74).',
  'fly-agaric': 'The workflow reviewer: every Monday it counts how the mushrooms worked (waits, approvals, refusals, the Mac) and proposes fixes, for you to approve. Runs on the Mac (D74).',
  'veiled-lady': 'The UI designer: draws pixel\'s whole UI kit as pictures, changes it as you ask, and keeps every kit in its window, which fills the screen: open, compare, rename and delete them there (D115). Once you choose a kit, it brings it into pixel as a pull request. Runs on the Mac.',
  'liberty-cap': 'The content mushroom: paste the transcript of a video about games into its chat, or write one sentence, and it makes a new game from every game in it, each with a game page, a blueprint and a rank (D135). Haiku reads, Opus creates (D133). Its window fills the screen. Runs on the Mac.',
};

// Why each mushroom has its role: a real fact about the fungus (docs/CONCEPT.md section 3).
const INFO_WHY = {
  'honey-fungus': 'One of the largest living things on Earth: a single honey fungus can link a whole forest underground. So it sits at the hub and connects everyone.',
  'turkey-tail': 'It grows in shelves, layer on layer, like pixel growing one merged change at a time. So it builds.',
  oyster: 'It really traps and eats tiny worms (nematodes): a natural bug catcher. So it hunts the bugs in each change.',
  'hat-thrower': 'It shoots its spores metres away, one of the fastest launches in nature. So it is the speed expert.',
  'lions-mane': 'It looks like brain cells and stands for knowledge and exploring. So it scouts what game makers want.',
  'fly-agaric': "It lives in partnership with trees and trades between them, so it watches how the whole network trades and where it gets stuck.",
  'veiled-lady': 'It is a plain stalk that lets down a wide skirt of lace within hours: the part everybody sees, a net as regular as a grid. So it dresses pixel.',
  'liberty-cap': 'It is psychoactive and hallucinogenic: it makes you see things that are not there, and familiar things in a new form. So it looks at a known game and sees one that does not exist yet.',
};

// Who takes the Mac lock for heavy jobs (D45). Since D74 every mushroom runs on the Mac; only builds, tests and speed runs take the lock.
const INFO_MAC = {
  'honey-fungus': ['Never', 'st-rest'],
  'turkey-tail': ['Takes the lock: builds and tests', 'st-work'],
  oyster: ['Only for test runs', 'st-needs'],
  'hat-thrower': ['Takes the lock: measures speed', 'st-work'],
  'lions-mane': ['Never', 'st-rest'],
  'fly-agaric': ['Never', 'st-rest'],
  'veiled-lady': ['Only to test a kit in pixel', 'st-needs'],
  'liberty-cap': ['Never', 'st-rest'],
};

const INFO_STATES = {
  needs_me: 'It asked you something: a letter waits in the mailbox.',
  blocked: 'Stuck on something it cannot fix alone; it goes on with other work meanwhile.',
  tests_failed: 'Tests fail; it is fixing them.',
  mac_busy: 'Using the Mac (a build, tests or a measurement). One heavy job on the Mac at a time.',
  working: 'Busy with its task.',
  report: 'Finished a piece of work and wrote a report (a spore print).',
  pr_merged: 'Its pull request was merged.',
  idle: 'Nothing to do right now.',
  quiet: 'No news from it for 12 hours.',
  asleep: 'A note has waited in its mailbox for over 5 minutes while it was not in a turn: the runner on the Mac has probably stopped. The Mother Tree shows whether it runs.',
  listening: 'Honey fungus only: waiting for your next note. It ends after two hours without one; your next note starts it again (D77).',
  starting: 'The Mac just started it; it is reading its task card and reports soon.',
  stopped: 'It holds a task card but ended its turn: it said why (an "idle" event). If it should go on, open it and press Go on.',
  none: 'Never started yet.',
  answered: 'You answered all its letters; it reads your answer next time it runs, then its status moves on.',
};

const INFO_BUBBLES = [
  ['!', '#c8352b', 'Needs you: answer its letter.'],
  ['?', '#6d6a64', 'Blocked: stuck, waiting for something.'],
  ['x', '#c8352b', 'Tests are failing.'],
  ['.', '#1f5f7a', 'Working.'],
  ['v', '#3f6b2a', 'Finished: it reported or its pull request merged, and now sleeps.'],
  ['z', '#6d5f4f', 'Asleep: resting, nothing to do.'],
  ['~', '#8a5a12', 'Listening: Honey fungus waits for your next note; it wakes for each one, and the Mac starts it again for your next note once it has ended.'],
];

/** One speech bubble, drawn with the forest's own pixel font. */
function infoBubble(ch, color) {
  const rows = GLYPHS[ch];
  const w = 9;
  const c = el('canvas', { width: String(w), height: '9', class: 'info-bubble', 'aria-hidden': 'true' });
  const g = c.getContext('2d');
  g.fillStyle = '#2a1a12'; g.fillRect(1, 0, w - 2, 9); g.fillRect(0, 1, w, 7);
  g.fillStyle = '#fffaf0'; g.fillRect(1, 1, w - 2, 7);
  const x0 = Math.floor((w - rows[0].length) / 2);
  g.fillStyle = color;
  rows.forEach((row, y) => [...row].forEach((p, x) => { if (p === '#') g.fillRect(x0 + x, 2 + y, 1, 1); }));
  return c;
}

function infoSection(title, ...children) {
  return el('section', { class: 'info-sec' }, el('h3', { text: title }), ...children);
}

function openInfo() {
  const box = el('div', { class: 'info' });

  box.append(infoSection('How it works, in short',
    el('p', { text: 'You are the Mother Tree. The mushrooms are Claude sessions that work in your repos (pixel and Game-Research). They write down everything they do in the mycelium repo, and this page reads it.' }),
    el('ol', { class: 'flow' },
      el('li', {}, el('strong', { text: 'Start. ' }), 'Press Start on a mushroom, or on a card on the task board. It sends a note; the runner on the Mac starts that mushroom\'s session within about a minute.'),
      el('li', {}, el('strong', { text: 'Work. ' }), 'The mushroom works on its own: its lantern is lit, its bubble shows dots, and the journal fills up.'),
      el('li', {}, el('strong', { text: 'Questions. ' }), 'When it needs you, a letter arrives: the mailbox lights up and the ✉ count goes up. Answer on the letter. Not sure? "Ask" on the letter has the mushroom that asked explain it and suggest an answer.'),
      el('li', {}, el('strong', { text: 'Your words. ' }), 'Answers, messages and replies are notes in the mushroom\'s mailbox. A running mushroom reads each within seconds; one that does not run is started for it within about a minute.'),
      el('li', {}, el('strong', { text: 'Done. ' }), 'It writes a report, its bubble shows ✓ and it goes to sleep. The next card waits on the task board.'))));

  const roles = el('ul', { class: 'roles' });
  for (const a of AGENTS) {
    const [mac, cls] = INFO_MAC[a.id] || ['Never', 'st-rest'];
    roles.append(el('li', {}, sprite(a.sprite, 'small'),
      el('div', {}, el('strong', { text: `${a.name} · ${a.role}` }), el('p', { text: INFO_ROLES[a.id] || '' }),
        INFO_WHY[a.id] ? el('p', { class: 'why' }, el('strong', { text: 'Why this mushroom: ' }), INFO_WHY[a.id]) : null,
        el('p', { class: 'mac' }, 'Mac: ', el('span', { class: `badge ${cls}`, text: mac })))));
  }
  box.append(infoSection('The mushrooms', roles,
    el('p', { class: 'fine', text: 'Every mushroom runs on the Mac (D74): the runner there starts each one when you press Start. Only heavy jobs take the Mac lock, one at a time: Turkey tail (to build and test pixel), Hat thrower (to measure speed), Oyster (only for the bigger test runs) and Veiled lady (only to test a kit in pixel; it draws kits without waiting, D117). pixel\'s tests open real app windows on macOS, so the Mac must be on power, awake and unlocked.' })));

  const states = el('dl', { class: 'states' });
  for (const [key, meaning] of Object.entries(INFO_STATES)) {
    const st = STATES[key];
    if (!st) continue;
    states.append(el('dt', {}, el('span', { class: `badge ${st.cls}`, text: `${st.icon} ${st.word}` })), el('dd', { text: meaning }));
  }
  box.append(infoSection('Statuses (the label under each mushroom)', states));

  const bubbles = el('dl', { class: 'states' });
  for (const [ch, color, meaning] of INFO_BUBBLES) bubbles.append(el('dt', {}, infoBubble(ch, color)), el('dd', { text: meaning }));
  box.append(infoSection('Speech bubbles', bubbles,
    el('p', { class: 'fine', text: 'The lantern in a chamber is lit while the mushroom is working, stuck or waiting for you, and dark while it rests or has finished.' })));

  box.append(infoSection('Things in the forest',
    el('dl', { class: 'words' },
      el('dt', { text: 'Timeline (the sky)' }), el('dd', { text: 'One star for each milestone of pixel, with its number. Gold: done. The shooting star: being built now. Pale: next, in the order they will be built. Hollow: put off without a date. Scroll, or ‹ › step through them; tap one for the list of milestones with its steps: done, built (finished, its pull request not merged yet), doing, to do.' }),
      el('dt', { text: 'Spores (puffball)' }), el('dd', { text: 'Everything between you and the mushrooms, in one place. "For you": their questions; one leaves once you answer it, "No longer needed" drops one. "From you": everything you sent (starts, answers, messages) with the replies. Archive puts one away.' }),
      el('dt', { text: 'Box under a chamber' }), el('dd', { text: 'Its state, the progress of its card, what it does in plain words, its last steps live from the Mac, and whether it runs there now (its turn and state). Tap the chamber for its chat.' }),
      el('dt', { text: 'Task board' }), el('dd', { text: 'One card per job, for one mushroom: waiting, being worked on, blocked, done. Start is on each waiting card.' }),
      el('dt', { text: 'Journal' }), el('dd', { text: 'What happened today, line by line.' }),
      el('dt', { text: 'The Mac' }), el('dd', { text: 'Your Mac, shared by the mushrooms that build, test and measure. One heavy job at a time.' }),
      el('dt', { text: 'Red bar at the bottom' }), el('dd', { text: 'The Mac runner has not checked in, so notes wait: check that the Mac is on, awake and unlocked (setup/local.md).' }))));

  box.append(infoSection('Words',
    el('dl', { class: 'words' },
      el('dt', { text: 'Spore' }), el('dd', { text: 'A message either way: a question a mushroom sends you, or a note you send (a GitHub issue in mycelium).' }),
      el('dt', { text: 'Spore print' }), el('dd', { text: 'A mushroom\'s report on a piece of work: done, checked, next.' }),
      el('dt', { text: 'Task card' }), el('dd', { text: 'One job for one mushroom, with what to read and when it is done.' }),
      el('dt', { text: 'Brief' }), el('dd', { text: 'Retired (D77): Today in brief at the top of the journal and For you cover it. A brief shows only when you ask Honey fungus for one.' }))),
    el('p', { class: 'fine', text: 'Tap a mushroom for its window: what it is doing, its chat (what its session does, live, and a box to write to it), its last report, Start and Model.' }));

  World.opener = $('info');
  openDialog('Cheat sheet', null, box);
}

$('info').addEventListener('click', openInfo);
