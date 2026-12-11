---
name: agentation-draw
description: Show the Agentation toolbar with Draw mode on any page in a bb Browser tab.
---

In a desktop Browser tab, click the pen toolbar button to show or hide Agentation. It works on any http(s) page. Shift+Option+A opens the toolbar, D arms Draw.

The plugin injects `packages/agentation-extension/dist/page.js` from the agentation checkout (`~/agentation`). Rebuild it with `pnpm --filter agentation-extension build`, then show the toolbar again. Change the file with the Bundle path setting.
