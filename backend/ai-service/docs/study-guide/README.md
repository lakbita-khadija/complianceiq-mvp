# ComplianceIQ — 4-Hour Study Guide

A defense-grade study pack built directly from the real repository (every claim
points to an actual file, class, or endpoint). Designed to be studied in exactly
four hours so you can explain and defend the whole system.

## Files

| File | What it is |
|------|-----------|
| `ComplianceIQ-Field-Guide.pdf` | The full guide (~30 pages): 4-hour plan, architecture, backend/AI/RAG, frontend/API/auth, 9 end-to-end flows, testing, config, 52 interview Q&A, file quiz, revision cheat sheet, and the "30 concepts / 20 files / 20 questions" lists. |
| `ComplianceIQ-Defense-CheatSheet.pdf` | A single-page "I can defend it" cheat sheet — read it right before presenting. |
| `*.html` | The sources for both PDFs (regenerable). |

## The 4-hour schedule

- **Hour 1** — Big picture &amp; architecture (layers, dependency rule, startup trace)
- **Hour 2** — Backend, AI &amp; RAG (gateway, providers, retrieval, LangGraph, grounding)
- **Hour 3** — Frontend, API &amp; authentication (JWT flow, endpoint map, same-origin SPA)
- **Hour 4** — End-to-end flows, testing &amp; interview defense (+ 30-minute revision)

## Regenerating the PDFs

The PDFs are rendered from the HTML with headless Chromium (Playwright):

```js
// node render.mjs  (Chromium at /opt/pw-browsers/chromium)
const { chromium } = require('playwright');
const b = await chromium.launch();
const p = await b.newPage();
await p.goto('file://.../ComplianceIQ-Field-Guide.html', { waitUntil: 'networkidle' });
await p.emulateMedia({ media: 'print' });
await p.pdf({ path: 'ComplianceIQ-Field-Guide.pdf', format: 'A4', printBackground: true,
             displayHeaderFooter: true, margin: { top:'14mm', bottom:'14mm', left:'12mm', right:'12mm' } });
await b.close();
```

Any HTML-to-PDF tool (or a browser's "Print → Save as PDF" with background graphics
enabled) works too.
