---
name: agentation-draw
description: Show the Agentation toolbar with Draw mode on any page in a bb Browser tab, and annotate Markdown files.
---

In a desktop Browser tab, click the pen toolbar button to show or hide Agentation. It works on any http(s) page. Shift+Option+A opens the toolbar, D arms Draw.

The plugin injects `packages/agentation-extension/dist/page.js` from the agentation checkout (`~/agentation-repo`). Rebuild it with `pnpm --filter agentation-extension build`, then show the toolbar again. Change the file with the Bundle path setting.

Markdown files: pick "Markdown (Agentation)" as the opener for `.md` (Settings → Files → File openers, or right-click a file link → Open with). The preview renders the file with the toolbar on, and "Open in Browser tab" opens the same page in a Browser tab. Each note names the file and its lines (`/abs/path.md:7-9`), so edit those lines. The page reloads when the file changes. Relative images do not show yet.
