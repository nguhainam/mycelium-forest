// "Mycelium Growth" (D57): how it all works, the whole flow in one window, from the deep room of that name. Who passes what to whom,
// where the owner starts sessions, what checks what and how often, what each job costs, and the rules that hold it
// together. Plain text written from the role cards (agents/), docs/CONCEPT.md and setup/; update it with them.
'use strict';

/** One step of a flow: who (a mushroom id, 'you', or a helper), what it does, and what it passes on. */
const FLOW_MILESTONE = [
  { who: 'you', title: 'You start the milestone',
    text: 'Ask Honey fungus for the milestone card with a Message ("write the milestone card for milestone 16"; it writes it from pixel\'s milestone plan, D58). Then start Turkey tail with it once you have given the go-ahead. Oyster, Hat thrower and Veiled lady start by themselves when a card of theirs is ready, and the Mac runs the builders\' tests by itself, until you turn Autostart off for one of them (D150).',
    pass: 'the milestone card' },
  { who: 'turkey-tail', title: 'Turkey tail builds a step',
    text: 'First, after the permission record, it writes Hat thrower\'s speed cards for the milestone (D58), and a card for Veiled lady for each new screen. Then it builds one step in the cloud, on Linux (D146), and runs every test Linux can run there, some 4,500 in a few minutes. Then it asks the Mac for the rest, opens the pull request and goes on with the next step at once. The milestone\'s plan says which steps share a pull request; without such a plan it is one per step (D159). It merges when the Mac\'s tests have passed; it does not wait for the review (D13).',
    pass: 'one test request → the Mac; a review card for each pull request → Oyster' },
  { who: 'runner', title: 'The Mac runs the tests Linux cannot',
    text: 'The builder asks in one request for the tests only a Mac can run: the app and its windows, the graphics chip, the browser check (cloud.py mactest). The runner, a script and no mushroom, takes it by itself when the Mac is free: it builds that commit, runs only the tests asked for and sends the result to the builder as a message. No Start and no model. Tests that passed on Linux do not run again here. Only the last pull request of a milestone gets the whole check on the Mac. If the Mac sleeps, the tests wait, the builder does not.',
    pass: 'passed → Turkey tail merges; failed → it repairs that first' },
  { who: 'veiled-lady', title: 'Veiled lady draws new screens',
    text: 'The runner starts it by itself for a card from Turkey tail. It draws and shows you; you say yes or what to change. Turkey tail builds the inside meanwhile; only the screen waits for your yes.',
    pass: 'the approved drawing → Turkey tail' },
  { who: 'oyster', title: 'Oyster reviews it',
    text: 'Its watcher wakes it within a minute; it reads the pull request (no Mac) and writes the review into Mycelium, not on GitHub.',
    pass: 'fix cards (must fix, should fix) → Turkey tail' },
  { who: 'turkey-tail', title: 'Turkey tail fixes',
    text: 'Fix cards go into the next pull request, so their tests run once, with its steps. Only a must-fix that cannot wait (main broken now) is its own small pull request, with the faster fix check: every test, without the memory checker, which then runs with the next step. When a step with speed work is merged, it deletes the speed card\'s "Wait for" line.',
    pass: 'a ready speed card → Hat thrower' },
  { who: 'hat-thrower', title: 'Hat thrower measures',
    text: 'Two kinds of card. A trial at a milestone\'s start answers "is this possible at all?" before anything is built on it. The others judge finished work, step by step: each is ready when its step is merged and Oyster has no review or must-fix card left (D56); only the exit card waits for the milestone\'s end. The runner starts it by itself (D150). It takes the Mac lock (nothing builds meanwhile), runs three times and judges the median. Turkey tail goes on meanwhile; only the step that needs the number waits, and the card names it.',
    pass: 'the numbers → Turkey tail (the hand-off wakes it); a missed target → speed cards with an approach → Turkey tail, who builds it and hands it back for measuring (at most three extra tries, then a new target for you)' },
  { who: 'turkey-tail', title: 'The exit',
    text: 'Every step merged: Oyster\'s full run on the Mac (a Mac job: it needs your Start), Hat thrower\'s exit measuring (its card waits for this moment), then Turkey tail writes the exit report and the closing record.',
    pass: 'decisions to approve → you' },
  { who: 'you', title: 'You approve',
    text: 'Read the exit report, approve or change its decisions, and give the go-ahead for the next milestone.',
    pass: '' },
];

const FLOW_RESEARCH = [
  { who: 'script', title: 'Sunday: collect and analyse',
    text: 'GitHub Actions in Game-Research collect at 04:00 Berlin (a script), then the analyse job reads the new items with Haiku at 06:00, through your Claude plan.',
    pass: '' },
  { who: 'you', title: 'You start Lion\'s mane',
    text: 'On Sunday after the analyse job, with the weekly card; on the first Sunday of a month also the monthly one. You get "Lion\'s mane: a job waits for your Start".',
    pass: '' },
  { who: 'lions-mane', title: 'Lion\'s mane writes the digest',
    text: 'The weekly digest (/weekly) or the monthly report (/monthly) in Game-Research; you read it in its window (Weekly analyses) and in the Game research app. A week is a small sample, so it hands on only what stands out (D62): a wish or complaint pixel has no feature for (or only later) that at least 5 people raised that week, or at least 3 people and twice its usual weekly number. After the monthly report it always hands on its opportunity ranking.',
    pass: 'goes on to the proposals itself, only for what stands out and after each monthly report (nothing in a quiet week)' },
  { who: 'lions-mane', title: 'Lion\'s mane turns findings into proposals',
    text: 'Also before every pixel milestone: Honey fungus writes its card together with the milestone card (D70: Lion\'s mane does what Fly agaric did). It weighs the research of the last 12 months (strong evidence) and uses the newest digest only to say what changed. One proposal per topic: what game makers want (people and links), the change for pixel (a feature ID, or a new row), which milestone and what it would push back, and how sure. It skips what you already said no to, unless twice as many people ask now. It never changes pixel, and it ends without waiting for your answer.',
    pass: 'proposals → you (For you)' },
  { who: 'you', title: 'You decide',
    text: 'In For you, per proposal: Now (the next milestone, or the running one if you say so), Later (a milestone you name), or Not at all.',
    pass: 'your answer → Honey fungus, started for it within about a minute' },
  { who: 'honey-fungus', title: 'Honey fungus writes it into pixel\'s plan',
    text: 'For Now and Later: one documents-only pull request in pixel, merged straight away (pixel\'s rule for documents): the new or changed feature row in its milestone, the milestone\'s steps, a decision record that links the proposal, a line in the change log. Every answer, No included, goes into findings/proposals.md, so nothing is proposed twice.',
    pass: 'the plan → Turkey tail\'s milestone card; only for the running milestone, and only if you said so: a build card → Turkey tail' },
  { who: 'turkey-tail', title: 'Turkey tail builds it',
    text: 'Normally as part of its milestone: Honey fungus writes the milestone card from pixel\'s plan, so the new row is in it. A build card for the running milestone it takes after its current step, and asks you first if the milestone\'s permission record does not cover it. Oyster reviews it like every step.',
    pass: '' },
];

const FLOW_REVIEW = [
  { who: 'script', title: 'tools/week.py counts the week',
    text: 'From the events, the cards, your notes, the runner\'s session history (state/local, D74) and the Mac lock: how long mushrooms waited for you and for what, approvals and refusals (friction events), stops, the Mac lock, pull request times, cards, new rules.',
    pass: '' },
  { who: 'fly-agaric', title: 'Fly agaric reviews the workflow',
    text: 'Reads the counts, finds the three biggest time wasters and what keeps repeating, and checks whether last week\'s changes helped. Every number comes from the counts. It looks at how the mushrooms work and talk, never at pixel\'s features.',
    pass: 'a spore print with each fix as a Needs me item → you' },
  { who: 'you', title: 'You decide',
    text: 'Per fix: do it, later, or not at all.',
    pass: 'your answer → Fly agaric, who makes the change as a pull request and merges it after your A (D76, D141)' },
];

const FLOW_ALWAYS = [
  { who: 'honey-fungus', title: 'Honey fungus · coordinator, advisor and caretaker',
    text: 'Started on the Mac when you write to it, and once a day from 07:00 for its round (cards that wait, the weekly cards). Answers your questions, records decisions, keeps the task board; reads pixel\'s overview at each start. What you ask for around the mushrooms it builds, tests, merges and puts online itself: this page, the rules, the tools, models and limits (D144); it asks first before anything that cannot be undone, costs money or touches a safety rule. Ends after two hours without a note (D77); with a long job of its own it goes on.' },
  { who: 'runner', title: 'The runner on the Mac · script',
    text: 'Every 30 seconds, using no model (D74): starts a mushroom when you press Start, starts Honey fungus for its notes and its daily round, starts Oyster, Hat thrower and Veiled lady for their ready cards until you turn that off (D150), runs the tests the cloud builders ask for, one at a time (D146), keeps the sender running, starts the Stargazer when a plan is due, frees a Mac lock its holder left behind, and writes what each session is doing: the box under each chamber and "Needs you". The lookout (D52) is retired.' },
  { who: 'stargazer', title: 'The Stargazer · helper',
    text: 'When cards or events change (at most every 15 minutes), and every 30 minutes anyway: the order of the next tasks on the Task board, Today in brief, one plain sentence per mushroom.' },
  { who: 'script', title: 'Watchers and the sender · scripts',
    text: 'Every 30 seconds each running mushroom\'s note watcher looks for your notes, new cards and hand-offs, and wakes it. The sender (on the Mac since D74) pushes notifications to your phone and Mac. No model.' },
];

const FLOW_STARTS = [
  ['Honey fungus', 'For each note to it, and its daily round from 07:00 (D77)', 'Never: write to it in its chat'],
  ['Turkey tail', 'Each milestone, after your go-ahead', 'Start, pick the milestone card; it runs in the cloud (D146)'],
  ['Oyster', 'By itself, for each ready review, full run or other card (D150)', 'Nothing; Autostart in its window turns that off'],
  ['Oyster, architecture review', 'Optional, when you have plan usage left (D78)', 'Start on Oyster → Architecture review, pick a depth (Light 30, Medium 80, Deep 150 turns); it writes one card for Turkey tail'],
  ['Hat thrower', 'By itself, for each ready speed card (D150)', 'Nothing; after you ended it yourself, only a newer card or your Start starts it'],
  ['Veiled lady', 'By itself, for each ready drawing card (D150), and for your message', 'Write to it, and say yes to a drawing'],
  ['Lion\'s mane', 'Sundays after the analyse job', 'Start with the weekly card'],
  ['Lion\'s mane, proposals', 'Before each milestone (D62, D70)', 'Start when you get "Lion\'s mane: a job waits for your Start"; your answers to its proposals go to Honey fungus, so it need not stay on'],
  ['Fly agaric', 'Mondays, for the weekly workflow review (D70)', 'Start with the review card Honey fungus writes on Monday'],
  ['Stargazer', 'Never', 'The runner starts it when a plan is due (D74)'],
];

/** Plan usage: 3 high, 2 medium, 1 low, 0 none. Estimates from the model and how often it runs, not measured, except
 *  where the note says measured. */
const FLOW_COST = [
  ['Turkey tail', 'Opus', 'Hours per step, while it builds in the cloud', 3, 'The biggest share: long sessions writing code and reading test output. Runs in the cloud on your plan (D146); the Mac runs its tests with no model.'],
  ['Oyster', 'Opus', 'A few minutes per pull request', 2, 'Short reads, but on Opus; Mac runs wait without the model.'],
  ['Oyster, architecture review', 'Fable 5.2', 'Only when you start it', 2, 'Capped by its depth (30, 80 or 150 turns); the Start form shows what the last run at that depth used (D78).'],
  ['Honey fungus', 'Opus', 'Each note, and a short round once a day', 2, 'A question takes little, a change to the page or the tools more (D144); waiting for notes uses no model.'],
  ['Hat thrower', 'Sonnet', 'A few minutes per measurement', 1, 'The Mac runs (hours) wait in the background without the model.'],
  ['Stargazer', 'Haiku', 'When something changes (at most every 15 minutes), else every 30 minutes', 1, 'One short run each time (D74, D77).'],
  ['Lion\'s mane', 'Sonnet', 'Weekly, monthly', 1, ''],
  ['Fly agaric', 'Opus', 'Weekly, Monday', 1, 'A script counts the week; Fly agaric reads the counts and writes the review. Opus by the owner\'s choice (2026-12-15).'],
  ['Analyse job (Game-Research)', 'Haiku', 'Weekly, Sunday 06:00', 1, 'GitHub Actions, logged in with your plan.'],
  ['Runner, watchers, sender, clocks, collecting', 'No model', 'Every 30 seconds to weekly', 0, 'Scripts; GitHub Actions within its free minutes.'],
];

const FLOW_RULES = [
  'A job is a task card. A mushroom takes it with tools/card.py, so no card is done twice (D46); the board lists them in the order of the steps.',
  'Passing work on = a card for the other mushroom plus a hand-off event. A hand-off that starts "to <mushroom>:" wakes it (D56).',
  'One heavy Mac job at a time: the Mac lock, with a queue (D45). Nothing builds while Hat thrower measures.',
  'Builders run in the cloud and build on Linux (D146). The Mac builds only what a cloud builder asks it to test, one request at a time, with no model.',
  'Mac sessions run without asking for approvals (bypass mode, D74), cloud builders in auto mode (D146); only the deny rules (never touch pixelApps) hold. A command that is denied is reported to you, never tried another way.',
  'The builder does not wait for reviews; fix cards ride in its next step\'s pull request, and only a must-fix that cannot wait goes out first (D13, D48, D67).',
  'Oyster and Hat thrower never change pixel\'s code; Fly agaric and Lion\'s mane never change pixel.',
  'Every approval asked, refusal, Mac trouble or lost job is written as a friction event; Fly agaric counts them every Monday and proposes fixes (D70).',
  'Never invent: every number, state and link comes from an event, a file or a command that ran.',
  'Free and private: €0, no paid services; the repos stay private; your details never go to outside services.',
];

const FLOW_HELPERS = {
  you: { name: 'You', sprite: null, mark: '🌳' },
  runner: { name: 'Runner', sprite: null, mark: '💻' },
  stargazer: { name: 'Stargazer', sprite: null, mark: '★' },
  script: { name: 'Script', sprite: null, mark: '⚙' },
};

function flowWho(who) {
  const h = FLOW_HELPERS[who];
  if (h) return el('span', { class: `flow-mark${who === 'you' ? ' you' : ''}`, 'aria-hidden': 'true', text: h.mark });
  return sprite(agentInfo(who).sprite, 'small');
}

function flowName(who) {
  return FLOW_HELPERS[who] ? FLOW_HELPERS[who].name : agentInfo(who).name;
}

function flowSteps(steps) {
  const list = el('ol', { class: 'flow' });
  for (const s of steps) {
    const box = el('div', { class: `flow-box${s.who === 'you' ? ' you' : ''}` },
      el('p', { class: 'flow-head' }, flowWho(s.who), el('strong', { text: s.title }),
        s.who === 'you' ? el('span', { class: 'badge st-needs', text: '✋ you' }) : null),
      el('p', { class: 'flow-text', text: s.text }));
    const li = el('li', {}, box);
    if (s.pass) li.append(el('p', { class: 'flow-pass' }, el('span', { class: 'flow-arrow', 'aria-hidden': 'true', text: '↓' }), ` passes: ${s.pass}`));
    else if (s !== steps[steps.length - 1]) li.append(el('p', { class: 'flow-pass' }, el('span', { class: 'flow-arrow', 'aria-hidden': 'true', text: '↓' })));
    list.append(li);
  }
  return list;
}

function flowSection(title, intro, ...content) {
  const d = el('details', { class: 'flow-sec' }, el('summary', { text: title }));
  if (intro) d.append(el('p', { class: 'fine', text: intro }));
  d.append(...content);
  return d;
}

function openFlow() {
  const body = el('div', { class: 'flow-panel' });
  body.append(el('p', { class: 'fine', text: 'Who passes what to whom, where you come in, what checks what and how often, and what each job costs. Tap a part to open it. The full rules are in the Mycelium repo: agents/ and docs/CONCEPT.md.' }));

  // The loop at a glance: who hands to whom in a milestone.
  const glance = el('p', { class: 'flow-glance', 'aria-label': 'You start, Turkey tail builds, the runner tests on the Mac, Oyster reviews, Turkey tail fixes, Hat thrower measures, Turkey tail finishes, you approve' });
  [['you', 'start'], ['turkey-tail', 'builds'], ['runner', 'tests on the Mac'], ['oyster', 'reviews'], ['turkey-tail', 'fixes'], ['hat-thrower', 'measures'],
    ['turkey-tail', 'finishes'], ['you', 'approve']].forEach(([who, verb], i) => {
    if (i) glance.append(el('span', { class: 'flow-arrow', 'aria-hidden': 'true', text: '→' }));
    glance.append(el('span', { class: 'flow-chip', 'aria-hidden': 'true' }, flowWho(who), el('span', { text: `${flowName(who)} ${verb}` })));
  });
  body.append(glance);

  const always = el('div', { class: 'flow-grid' });
  for (const s of FLOW_ALWAYS) {
    always.append(el('div', { class: 'flow-box' }, el('p', { class: 'flow-head' }, flowWho(s.who), el('strong', { text: s.title })),
      el('p', { class: 'flow-text', text: s.text })));
  }
  body.append(flowSection('Runs by itself', 'The runner on the Mac runs all day and starts the rest; you start nothing here.', always));

  const milestone = flowSection('A pixel milestone, step by step', 'Steps 2 to 5 repeat for every pull request of the milestone: one step, or the few its plan puts together.', flowSteps(FLOW_MILESTONE));
  body.append(milestone);
  body.append(flowSection('How the work could go faster, every Monday', 'Fly agaric proposes; you decide; nothing changes on its own.', flowSteps(FLOW_REVIEW)));
  body.append(flowSection('Research, every week', 'Steps 4 to 7 run only when something stands out, once a month, and before each pixel milestone.', flowSteps(FLOW_RESEARCH)));

  const starts = el('div', { class: 'flow-rows' });
  for (const [who, when, how] of FLOW_STARTS) {
    starts.append(el('div', { class: 'flow-row' }, el('strong', { text: who }),
      el('p', {}, el('span', { class: 'flow-label', text: 'When: ' }), when), el('p', {}, el('span', { class: 'flow-label', text: 'How: ' }), how)));
  }
  body.append(flowSection('Where you start sessions', 'How: tap the mushroom\'s chamber, then Start, pick the job and the model, Send. The runner on the Mac starts the session within about a minute (D74); the Mac must be on, awake and unlocked. A question it asks you shows as "Needs you": answer with a note on its chamber.', starts));

  const costs = el('div', { class: 'flow-rows' });
  for (const [who, model, often, level, note] of FLOW_COST) {
    const dots = el('span', { class: `flow-cost c${level}`, title: ['none', 'low', 'medium', 'high'][level],
      text: level ? `${'●'.repeat(level)}${'○'.repeat(3 - level)} ${['', 'low', 'medium', 'high'][level]}` : '○○○ none' });
    costs.append(el('div', { class: 'flow-row' }, el('p', { class: 'flow-cost-head' }, el('strong', { text: who }), dots),
      el('p', {}, el('span', { class: 'flow-label', text: `${model} · ` }), often), note ? el('p', { class: 'fine', text: note }) : null));
  }
  body.append(flowSection('What it costs', 'Everything runs on your Claude plan: €0 extra. The cost is a share of the plan\'s usage limits: Opus uses the most, then Sonnet, then Haiku. Estimates from the model and how often each runs, not measured, except where it says measured. Models are set per mushroom in its window (Model).', costs));

  const rules = el('ul', { class: 'flow-rules' });
  for (const r of FLOW_RULES) rules.append(el('li', { text: r }));
  body.append(flowSection('The rules that hold it together', '', rules));

  openDialog('Mycelium Growth: how it all works', null, body);
}
