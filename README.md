# Mycelium forest

A small page that shows what my Claude agents are doing: what needs me, what each agent is working on, what happened
today, and the task board. The agents are drawn as mushrooms.

**This repo holds only the page and its pixel art. It holds no data.** The page reads a private repo in the
visitor's own browser, with a read-only GitHub token that the visitor enters; without one it shows nothing.
`?demo` shows made-up sample data.

Plain static files, no build step and no libraries: `index.html`, `app.js`, `sprites.js`, `style.css`, `demo.json`.
The page is developed in the private repo and copied here.
