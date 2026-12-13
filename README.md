# The Mycelium page

One static page (no build step, no libraries), drawn like a game: a cut through the forest floor. Files:
`index.html`, `app.js` (data, notes, the windows' contents), `reader.js` (the reader: Markdown files of the repos
shown in the page), `live.js` (checks for news every 10 seconds; unread letters and replies), `marks.js` (what was read, shared by the
owner's devices), `world.js` (the forest: sky, Mother Tree, soil,
chambers, threads, windows), `characters.js` (the six mushroom characters, drawn in code), `style.css`, `demo.json`
(made-up sample data for `?demo`), `manifest.webmanifest` and `icon-*.png` (so it can be added to a phone's home
screen and open like an app).

## The forest

- **Loading:** while the page first loads, only the six mushrooms show, hopping in a row over a plain background, with
  no buttons; once the forest is drawn it fades in (0.4 s). If GitHub is very slow, the page shows after 20 s anyway.
- **Sky and the Mother Tree (you):** the sky follows the clock: day, dusk, night with stars and fireflies, dawn. The three plates on the floor (Spores, Mother Tree, The Mac) are one size with equal gaps; on a phone the Spores and the Mac stand further out so they fit. The trunk is drawn centred on the Mother Tree's plate.
  `?time=night` (or `dawn`, `day`, `dusk`) previews one.
- **The forest floor:** the **Spores** (a puffball, D52: letters and notes in one window with two tabs. *For you*:
  the mushrooms' questions; a spore cloud rises and the HUD shows ✉ with the count of new things for me, like a notification: it clears once the Spores are opened and comes back only for something new (the Spores glow and pulse while anything waits in For you, seen or not, and for an unread letter or reply), while the Spores on the floor keep the full count until each is answered. *From
  you*: the notes I sent that still wait, with the replies, and the handled and archived ones folded away below; a
  gold spore while one waits. Each tab shows its count; the window opens on *For you* when something waits there) and **the Mac's hut** (window lit while an agent holds the Mac
  lock; its window shows the holder, its time and who waits, from `state/mac.json`, D45). The old links `#letters`
  and `#notes` open the Spores at their part.
- **The chambers:** one per mushroom, with its character, its props and a lantern. The character sleeps (z) when
  resting or not started, bobs and works when busy, frowns with ? or ✗ when blocked or tests fail, and shows ! when
  it needs me. Each has a wooden name plate with only its name; its state (an icon and a word, never colour alone)
  heads the box under it (D52).
- **A mushroom's window (D52, tidied):** one status line (its state, where it runs, what its session is doing), one
  speech bubble (what it asks you in its session, with **Answer in its session**, else its latest line), one row of
  links as small rounded buttons (its session, its card, the latest link), the last report folded, the actions, then
  only the notes still waiting for it; handled ones fold into *Earlier notes*; the model last, small. Links everywhere
  are moss green with a soft underline; a bare ↗ is a small round button. Tapping it opens its window: what it is doing, model, task, last report, and Start, Message, Model.
- **Now, under each chamber (D52):** what the mushroom's Claude session is doing, from `state/sessions.json`, which
  the lookout (a small Haiku session, [agents/lookout.md](../agents/lookout.md)) writes from Claude's session list
  every 5 minutes: **Working now**, **Idle** (its turn ended; its own watcher or timer wakes it), **Waiting for you**
  (an approval or a question in its own chat, with what it asks; the chamber then shows *Needs you* too), **Turn
  ended** (nothing wakes it but me) or **Turn failed**, with the session's own last line (or, when it gave none, the
  mushroom's last event) and **Open its session ↗**
  (**Answer in its session ↗** while it waits). The same box is in the mushroom's window. For a
  mushroom with no session the lookout has seen, the box holds only its last event line (the sentence that used to
  stand under the plate). The box's foot holds only the session's link (no word beside it, the owner, 2026-12-13);
  a lookout file over 45 minutes old is not used. A waiting session also sends a notification (kind `waiting`). The time reads "since 02:11" for a state the
  lookout sees (hover: when it last looked); the lookout's words win over the Stargazer's sentence when they are newer.
- **The progress bar (D61):** right under the state in that box, a grey bar that fills from red through yellow to
  green, no words, for the card the mushroom holds: from `state/progress/<card>.json` (`tools/progress.py`). Turkey
  tail copies its milestone's Steps table there; Oyster and Hat thrower mark each step of a review, run or measuring
  as it starts (the lists in `agents/steps.json`). Done and skipped steps count whole, the one it is on half. No file,
  no bar.
- **Mycelium threads** join the tree, Honey fungus's hub and every chamber; pulses run along the threads of
  mushrooms that worked in the last six hours.
- **The sky: the star path (D54).** Above the Mother Tree, a road of stars: gold ones behind are the last 5 things done
  (merged pull requests and finished cards, from the events), the shooting star is what is being done now (taken
  cards), and the pale ones ahead are the next 10 things to do, in the order they will happen. A hollow star is a
  step expected from the mushrooms' rules that has no card yet (Oyster reviews every pull request); an orange one needs
  you. ‹ › step through them, a tap picks a star and shows its line under the row, a second tap (or the line) opens
  **The star path** window with every step, its reason and its card. Done and Now are facts the page reads; the
  order of Next is written by the Stargazer, a small Haiku helper ([agents/stargazer.md](../agents/stargazer.md)),
  to `state/roadmap.json`; cards made after its last plan wait at the end in the board's order. A hollow star about a
  pull request that already has a review or fix card is left out (it is reviewed, or the card is the real step; D56). The Spores stand left of
  the tree and the Mac's hut right of it.
- **For you asks in sessions too (D55).** The Spores' "For you" starts with **Asked in their own session**: a question
  a mushroom asked in its own Claude session (its "needs me" line, a line of Honey fungus's that needs you, or a
  session the lookout sees waiting for an approval), each with **Answer in its session** and **Hide**. One leaves when
  the mushroom writes again. Then **Waiting for your Start** (D59): every job that waits for your Start (the same rule as the "waits for your
  Start" notification), with **▶ Start** (the Start form with the job picked); it has no Hide and leaves only once the
  card is taken, so a job you put off is not forgotten. These count in "For you · N", on the Spores and on ✉.
- **Lion's mane's weekly analyses (2026-12-13):** its window lists every week it analysed (from its weekly reports,
  `prints/*/lions-mane-weekly-*.md`, all weeks), newest first, one card per week in the same shape: the week and its
  dates, three numbers (new items, findings, people), the top findings with their source links, the "Also" line, then
  **Full analysis in the app ↗** (`<address>/reports/weekly/<year>-W<n>.md`) and **The digest on GitHub ↗**. The app's
  address comes from `state/links.json` (`research_app`, your Codespace's `https://<name>-8501.app.github.dev`); one
  saved in a browser under the list (such as `http://localhost:8501` on the Mac) wins there; with neither, the button
  opens github.com/codespaces. "Its last report" is not repeated when it is a
  weekly.
- **Its session link is always there when known (2026-12-13):** from the lookout's last look (even one a newer event
  made outdated), else the roster's session, so a working or finished mushroom keeps its link. A session started after
  the lookout's last look (the roster's `started`) wins, so a new session is linked at once.
- **Answered questions stay answered (2026-12-13):** the page shows your newest 40 notes but reads them back 21 days
  (`NOTES_BACK_DAYS`), so a question whose answer is older than the newest 40 does not come back into For you. A
  question a mushroom asked in its own session leaves For you once that session has finished or you answered the
  mushroom with a note after it asked.
- **Answers to Fly agaric's proposals go to Honey fungus (D62):** an answer (or a reply to one) for Fly agaric goes
  without the label `waiting` when Fly agaric does not run, so Honey fungus writes it into `pixel`'s plan within about
  30 seconds; while Fly agaric runs it goes to its mailbox as usual (`handler()` in `app.js`; a sent note's label
  says which). Mycelium Growth's "Research, every week" shows the whole path, from Sunday's collection to Turkey tail.
- **A note in the mailbox of a mushroom that does not run** says so, with **Start <mushroom> to read it**: a Start
  note (a new job: read your mailbox first, note #N) for Honey fungus.
- **The deep rooms:** the *Task board*, the *Journal* (what happened on the last day with events) and *Mycelium Growth*
  (D57, `flow.js`): one window with the whole flow (who passes what to whom, step by step), what is always on, where
  and how you start sessions, an estimate of what each job costs, and the rules; written from the role cards, so update
  it with them. The board's
  groups (Being worked on, Waiting, Blocked, Done, Dropped) fold with a tap and show their counts; Done and Dropped start
  folded, the others open, and the page remembers your taps on this browser (D53). Cards are in the order of the steps,
  not by when they were made (D56): Waiting and Blocked as the star path's Next (the Stargazer's order, then the cards
  it has not placed), Being worked on in the order to do them, Done and Dropped by when they ended, the latest first. The Journal starts with **Today in
  brief**: the pull requests merged that day per milestone (counted by the page), then two to four plain sentences on what was built, written by the Stargazer (Haiku); no next steps (D54). Its "open" count leaves out done and dropped cards.
- Motion stops when the device asks for reduced motion. The page answers the same questions as before: what needs
  me, what each agent is doing, which notes I sent, what happened today, and what is waiting to be done.

## Talking to the mushrooms (decision D23)

Each letter in the mailbox has answer buttons and **Ask Honey fungus** (D24): Honey fungus replies on the letter with
the question in plain words, its advice and a ready answer, and **Use this answer** puts that answer into the form to
change or send. Each mushroom has **Start**, **Message** and **Model**; a mushroom whose session holds a card also
has **Go on** (and Start's job list, for every mushroom, is newest first, with each card's Berlin date and time from its `Made:` line, D33; the task board's cards are dated the same way), a ready message that sends a session which ended its turn between steps back to its card. Message, Model and every answer send a
**note**: an issue in `mycelium` whose body holds the fields (format: [agents/honey-fungus.md](../agents/honey-fungus.md),
"Notes from the website"). Sending takes two taps, so a stray tap sends nothing. "My notes" lists the latest notes,
waiting (issue open) or handled (closed). Setup: [setup/notes.md](../setup/notes.md).

**Extra mushrooms (D42, D48).** Turkey tail 1 always has its chamber; Turkey tail 2 or 3 only while it runs (in the roster
and the card it was started for not done) or holds a card, so a finished helper leaves the forest at once. One whose session left but that still needs you (its
last event within 24 hours is a question, a block, failing tests or its start, or a letter of it is unanswered) stays
until that is settled.

**Who reads a note (D29, D40).** Every note is titled `note: …`. An answer, a message (Go on is one) or a reply for a
mushroom goes **straight into its mailbox** (label `waiting`, set by the page; D40). Start, Model, help and notes for
Honey fungus go to Honey fungus's permanent session, which sees them within about 30 seconds (its watcher checks every
10 seconds). If GitHub drops the mailbox label, the note goes to Honey fungus, which passes it on as before. In the
mailbox (D31), a running mushroom's own note watcher picks it up within about 10
seconds, and a mushroom that is not running reads it when it starts. A note not picked up within 5 minutes shows ⚠
(the mushroom shows **Asleep?**): its session was probably put away while idle; the note shows a line to paste into
that session, which wakes it. A red bar at the top says when
Honey fungus is not listening (no check-in for 2 hours); it opens Honey fungus's window, where **Start** gives the
prompt to start it again.

**Start (D28, D29).** **Start** on a mushroom, and **Start …** on each waiting or taken task card, sends a Start note.
Under it, "Or start it yourself in Claude" makes the start prompt (who it is, what to read, the card, your words),
**copies it** and opens `claude.ai/code` with the prompt and repositories in the link. A browser fills them in; the
Claude desktop app opens an empty new session, so paste with ⌘V. When the mushroom already runs, the button reads
**Give it to <Mushroom>** and puts the card in its mailbox (D44); a card meant for one numbered mushroom (`for:
turkey-tail-1`, Oyster's fix cards) stays with it while its session runs, instead of starting the next number (D46).
The start prompt tells the new session to take its card with `tools/card.py take` first.

**Drop (D51).** Right after you send it, the card shows *⏳ Dropping* (or *⏳ Coming back*), faded, until Honey fungus has done it, usually within a minute; then it moves. Every waiting, taken or blocked card on the board has **Drop…** (a reason is optional): a note asks
Honey fungus to set it `dropped`; a mushroom working on it is told to stop, free the Mac and merge nothing. Dropped
cards fold away in a **Dropped** list at the end of the board, each with **Bring back**, which makes it waiting again. Start's job list and the
task board's cards the Stargazer has not placed are in the order to do them (D47: ready first, then must-fix, review,
other fix cards, the rest; oldest first), each with its date and time; Hat thrower's cards also wait for Oyster's
unfinished review and fix cards (D56); a card that comes after an unfinished card says so, and one that
changes the same `pixel` modules as another mushroom's taken card shows "Same code". Honey fungus between notes shows
**~ Listening**, lit and awake: its watcher waits for your next note without using the model.

**Question lists (D30).** Letters from one spore print are grouped: **Ask Honey fungus about all** sends one help
note and Honey fungus explains every question in one reply; **Use these answers** fills every letter's form; **Send
all answers** sends one note, which reaches the mushroom as one message. Questions left empty stay in the mailbox.

**Letters and archiving.** A letter leaves the mailbox once you answer it, even before the mushroom reads the
answer (the answer waits under My notes). **No longer needed** closes a letter without an answer. **Archive** on a
note closes it with the label `archived` and folds it into "Archived" at the end of My notes; nobody acts on it;
**Bring back** undoes that. Deleting an issue needs GitHub's own page.

## How it gets the data

In the browser, with the owner's token (Contents: Read-only, Issues: Read and write, on `mycelium` only), straight
from GitHub's API: one call lists the repo's files, then it reads the last 7 days of `events/` and `prints/`, every
card in `tasks/`, the newest brief and `state/roster.json`, and one call lists the latest notes. Files are cached in
the browser by their content id, so a refresh only fetches what changed. The token is kept in the browser's local
storage and sent only to `api.github.com` (the page's Content-Security-Policy allows no other address).

The page shows text from the logs as text, never as HTML, and turns only `https://` links into links.

## Try it

```bash
cd site && python3 -m http.server 8765
```

Then open `http://localhost:8765/?demo` (sample data) or `http://localhost:8765/` (asks for the token).

## Going live (decision D17)

The page lives here while it is built. It goes live as its own public repo, `nguhainam/mycelium-forest`, holding only
these files:

1. The owner creates the repo on GitHub: **New repository** → name `mycelium-forest` → **Public** → no README, no
   licence, nothing else (a session that has borrowed the Mac cannot create repos: tried 2026-12-11).
2. A session attaches it, copies this folder into it, and pushes to `main`.
3. A session turns on GitHub Pages from `main`, folder `/` (or the owner: **Settings** → **Pages** → Deploy from a
   branch → `main`, `/`).
4. The owner makes the token (the page explains how) and opens `https://nguhainam.github.io/mycelium-forest/`.

Done 2026-12-11: the repo exists, the page is pushed, Pages is on (the owner turned it on: a cloud session is
refused), and it works on the Mac and the phone.

Changes to the page are made here first, then copied to `mycelium-forest`.

Every script and the stylesheet are loaded with `?v=<version>` in `index.html`: change it with each copy to the
public repo, so a phone that kept old files fetches them all again (2026-12-11: the 🔔 did nothing on the phone with
an old `world.js`).
The page itself is asked for fresh each time it opens (D39): `sw.js` fetches it with `no-cache`, because GitHub
Pages lets browsers keep it for 10 minutes; offline, the stored copy is used.

## The reader (decision D25)

A link to a file in one of the owner's repos (a card, a print, a brief, `pixel`'s plan documents) opens in the page:
the Markdown is drawn as headings, lists and tables (built as elements, never as raw HTML), long documents get a
contents list, a link with `#anchor` scrolls to its heading, links inside open in the reader with **←** back, and
**Open in GitHub ↗** opens the original. A new-tab click still goes to GitHub. Reading `pixel` and `Game-Research`
needs them in the token's repositories (Settings ⚙). Each mushroom's window also lists the owner's latest notes to it,
with its replies.

## Live (decision D26)

Every 10 seconds, while the page is visible, it asks GitHub "only if changed" about the newest commit and the newest
note change; GitHub's "not changed" answers (304) do not count against the hourly limit. When something changed, the
page reads it again and redraws in place (D32: mushrooms keep their drawing and only their plates change, with a
short glow; open folds stay open and the scroll place stays), including an open mushroom's or the Mac's window; while the owner is typing,
has picked options not sent yet, or a Send waits for its second tap, it waits. It reads the files of the newest commit
by that commit and each file by its fingerprint (blob sha), so a list that lags a few seconds after a push never
leaves old data on screen, and it looks again 15 and 45 seconds after each change. Its first look compares with what
the page loaded, so nothing pushed during loading is missed.
Letters and replies not yet opened are unread: a red bubble on the Spores, a count on ✉, the
count in the tab's title, the puffball glows, and a message at the top with **Read**. With
`?demo`, a sample letter arrives 20 seconds after the page opens.

**Read on one device, read on all** (`marks.js`, the owner, 2026-12-13). What has been seen (the newest notification
in 🔔's list, the letters, replies and For you items opened, the asks hidden) is kept in this browser and in one
closed issue, "state: read marks" (label `read-marks`, #76), as one JSON line of short fingerprints, never the text.
A change is written about 1.5 seconds later: the issue is read first and the union written back, so two devices
never undo each other. The live check reads the issue in the same "only if changed" request as the notes, so another
device's reading shows here within about 10 seconds: the counts, the bell, For you and the glow follow, the message at
the top goes once what it tells about was read, and the system notifications already read are closed. Opening a
notification (its message at the top, the list, or the system's) counts as reading it, and opening 🔔 removes a
notification's message at the top. No mushroom acts on the issue (closed, and its title does not start with
`note`). The first visit in a browser takes over the older per-browser lists.

## The app and notifications (decision D32)

The page is also an app: `sw.js` (a service worker) lets Chrome install it (Pixel: ⋮ → Add to home screen →
Install; Mac: the install icon in the address bar), and shows the notifications. 🔔 in the top bar opens
**Notifications and the app**, in two tabs (D53). **Recent** (D38: the last 50, newest first): chips filter them (All,
For you, Problems, Done, each with its count), days head the groups (Today, Yesterday, a date), and each notification
is one soft card: the mushroom with a small icon of the kind, the title and its time, two lines of the text; a new one
has an orange edge; a tap opens the place; "Show older" brings the rest; the devices it went to are its hover tip, and
"🔕 not sent" marks one that quiet hours or muting held back. 🔔 and the tab show how many are new on this browser.
**Settings** (⚠ on the tab when something is wrong): a status card (whether the sender runs, whether this device is on,
whether the page is opened as an app, with the install help folded), then for this device: turn on, what to hear
about (questions, blocked, tests failing, stopped or quiet for 45 minutes, a note not picked up, a job waiting for your Start, a reply to your note (D60), a card done; pull
requests merged and hand-offs off by default), from which mushrooms, quiet hours (Berlin time) on one line, **Save**,
**Send a test** and **Turn off here**, and "Nothing arrives?" folded. Each device's settings are a closed issue "device: <name>" (label `device`) in `mycelium`; the
sender, `tools/notify.py`, runs beside Honey fungus's note watcher and keeps its check-in time in "device: sender"
(🔔⚠ when it has not checked in for 40 minutes). The page reads the sender's list every 30 seconds while it is open
(D55), so 🔔's count is current, and a new notification shows at the top with **Read**, which opens its place. A tap on a notification (or **Read**, or a line in 🔔's list) opens the
page at the thing it is about and unfolds it, with a short glow: a note or a reply opens that conversation in From
you, also inside Handled or Archived (`#note=<n>`; a follow-up opens the note it continues); a finished card opens on
the Task board (`#card=<id>`); a question in a session opens it in For you (`#ask=<agent>`); a job waiting for your
Start opens the mushroom's Start with that card picked (`#start=<agent>:<card>`, D34); the rest open the mushroom's
window (`#agent=<id>`). Icons: `mushrooms/<id>.png` and `badge-96.png`, drawn
from the page's own sprites. Setup: [setup/notifications.md](../setup/notifications.md).

On the Mac, a mushroom's session opens in the Claude app, not in Chrome (D53): its links are `claude://claude.ai/code/<session>`,
the form the app's help page gives for chats (`claude://claude.ai/chat/<id>`; the form for Code sessions is not on that
page, so it is not verified); the mushroom's window keeps **In the browser** beside it. The phone's Claude app takes
`https://claude.ai` links over by itself.

Times on the page are always Berlin time: LibreWolf (and Firefox with fingerprinting protection) tells pages it is in
UTC, so the page never trusts the browser's zone.

## Conversations (decision D27)

Every note has **Reply**. A reply is a new note (`kind: reply`, `thread: <number>`) for the same mushroom, straight into its mailbox (D40). The reader goes through the
whole conversation before it answers, so it remembers what was said. The page shows each conversation as one thread, oldest first. A round trip takes about a
minute. With `?demo`, a sent note gets a sample answer a few seconds later.
