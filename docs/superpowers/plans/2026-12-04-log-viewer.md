# Trace Log Viewer Implementation Plan

> **For agentic workers:** Implement the scoped tasks below with independent parser work and a final review.

**Goal:** Deliver a polished offline Serilog viewer with file/folder browsing, search, filters, totals, and separate copy actions.

**Architecture:** Classic browser scripts separate pure parsing/filtering from DOM interaction. A small Node build script embeds assets into a portable HTML file.

**Tech Stack:** HTML, CSS, vanilla JavaScript, Node built-in test runner.

**Spec:** `docs/superpowers/specs/2026-12-04-log-viewer-design.md`

## Global constraints

- No runtime dependencies or network access; launch via file:// on macOS/Windows.
- Original logs never modified; arbitrary log text never injected as markup.
- Folder sidebar hidden on single-file selection.
- Totals represent entire selected file; result count represents current filters.

## Review focus

- Malformed JSON mixed with valid events must show diagnostics without losing valid rows.
- Standard template-only events and compact CLEF must render meaningful messages.
- Time zones, inclusive boundaries, invalid timestamps and zero results must be unambiguous.
- Folder navigation and rapid file selection must not display stale asynchronous reads.
- HTML-like log content, clipboard fallback, and long exceptions must remain usable.

## Task 1: Parse and filter

Files: `core.js`, `tests/core.test.js` (delegated).

- [x] Write and run failing Node tests for parsing, message rendering, filtering and copying.
- [x] Implement UMD `LogCore`: parseLog, filterEntries, countLevels, copyText, getPropertyKeys, propertyValue, LEVELS.
- [x] Check the real sample yields 1313 entries, 1169 Information, 140 Debug, 4 Error.

## Task 2: Interface and local files

Files: `index.html`, `styles.css`, `app.js`.

- [x] Build accessible dark app shell, welcome view and synthetic demo.
- [x] Connect file/folder selection, drop support, lazy reading, progress and diagnostics.
- [x] Add totals, combined filters, sort, pagination and entry inspector.
- [x] Add message/full-entry clipboard actions, keyboard shortcuts and responsive layout.

## Task 3: Delivery and verification

Files: `scripts/build.js`, `package.json`, `README.md`, `tests/browser.test.cjs`, generated `log-viewer.html`.

- [x] Generate a standalone HTML and document direct launch and development commands.
- [x] Run unit and real-browser checks; inspect screenshots at desktop/mobile sizes.
- [x] Independent review of requirements and edge cases; fix material issues and rerun affected checks.

## Completion evidence

- `npm test`: 18 tests passed. Real sample: 1,313 entries, no issues, 1,169 Information / 140 Debug / 4 Error.
- `npm run build`: generated a self-contained 86.3 KB `log-viewer.html`.
- Playwright browser suite: 13 tests passed on Chromium/macOS, including source and portable `file://` launch, folder/subfolder selection, combined filters, copies through the actual clipboard, paging, malicious log text, and narrow viewport.
- Desktop, folder, exception, and narrow-window screenshots were visually inspected.
- Independent review found stale read error handling, deferred folder selection races, malformed level handling, and focus loss on rerender. Each has a regression test that failed before the fix and passed afterward.
- No git repository was present, so no branch, worktree, or commit was created. No application deployment or external publication was performed.
