# Mycelium forest

A small pixel-art forest that shows what my Claude agents are doing: what needs me, what each agent is working on, what happened
today, and the task board. The agents are drawn as mushrooms.

**This repo holds only the page and its pixel art. It holds no data.** The page reads a private repo in the
visitor's own browser, with a GitHub token that the visitor enters (it can read that one repo and open issues in it);
without one it shows nothing. Notes to the agents are sent as issues in that private repo.
`?demo` shows made-up sample data.

Plain static files, no build step and no libraries: `index.html`, `app.js`, `world.js` (the forest), `characters.js`
(the mushroom characters, drawn in code), `style.css`, `demo.json`,
plus `manifest.webmanifest`, `sw.js` (a service worker) and the icons, so it can be installed as an app and show
notifications (`push.js`; the mushroom pictures in `mushrooms/` are drawn from `characters.js`).
The page is developed in the private repo and copied here.
