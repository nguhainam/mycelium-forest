# The Mycelium page

One static page (no build step, no libraries), drawn like a game: a cut through the forest floor. Files:
`index.html`, `app.js` (data, notes, the windows' contents), `world.js` (the forest: sky, Mother Tree, soil,
chambers, threads, windows), `characters.js` (the six mushroom characters, drawn in code), `style.css`, `demo.json`
(made-up sample data for `?demo`), `manifest.webmanifest` and `icon-*.png` (so it can be added to a phone's home
screen and open like an app).

## The forest

- **Sky and the Mother Tree (you):** the sky follows the clock: day, dusk, night with stars and fireflies, dawn.
  `?time=night` (or `dawn`, `day`, `dusk`) previews one.
- **The forest floor:** the **mailbox** (*Letters*: what needs me; its flag is up and the HUD shows ✉ with the count
  when something does), **the Mac's hut** (window lit while an agent holds the Mac) and the **notice board** (*Notes*
  I sent, with the replies).
- **The chambers:** one per mushroom, with its character, its props and a lantern. The character sleeps (z) when
  resting or not started, bobs and works when busy, frowns with ? or ✗ when blocked or tests fail, and shows ! when
  it needs me. Each has a wooden name plate with its state as an icon and a word (never colour alone) and its last
  line. Tapping it opens its window: what it is doing, model, task, last report, and Start, Message, Model.
- **Mycelium threads** join the tree, Honey fungus's hub and every chamber; pulses run along the threads of
  mushrooms that worked in the last six hours.
- **The deep rooms:** the *Task board* and the *Journal* (what happened on the last day with events).
- Motion stops when the device asks for reduced motion. The page answers the same questions as before: what needs
  me, what each agent is doing, which notes I sent, what happened today, and what is waiting to be done.

## Talking to the mushrooms (decision D23)

Each letter in the mailbox has answer buttons and **Ask Honey fungus** (D24): Honey fungus replies on the letter with
the question in plain words, its advice and a ready answer, and **Use this answer** puts that answer into the form to
change or send. Each mushroom has **Start**, **Message** and **Model**. Each of these sends a
**note**: an issue in `mycelium` whose body holds the fields Honey fungus reads (format and handling:
[agents/honey-fungus.md](../agents/honey-fungus.md), "Notes from the website"). Sending takes two taps, so a stray tap
starts nothing. "My notes" lists the latest notes, waiting (issue open) or handled (closed). Setup:
[setup/notes.md](../setup/notes.md).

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
