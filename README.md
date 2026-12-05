# Trace - Serilog log viewer

A quiet, dark workspace for exploring Serilog JSON logs. Runs locally in a browser on macOS or Windows, with no installation, account, server, or internet connection required.

## Open the app

Double-click **`log-viewer.html`**, or open it in a modern desktop browser. This is the portable version: copy that one file anywhere. `index.html` also runs directly when kept alongside `styles.css`, `core.js`, and `app.js`.

Choose **Open file** to browse to a log. The supplied example is `logs/agroflow.admin-20261204.json`. Choose **Open folder** to list log files, including files in subfolders, in the left explorer. Multiple files can also be selected together. Single-file selection hides the explorer. Dragging files or folders onto the page works too; use the picker if your browser does not support dropping directories.

The welcome screen includes **Explore a sample log**, a small synthetic example with exceptions. The app never automatically loads or embeds your private logs.

## Explore events

- Click a level total, or use **All levels**, to filter the selected file. Totals always describe the entire file; the Events badge and footer reflect the active filters.
- Search matches literal text, without case sensitivity, across rendered messages, exceptions, templates, and properties.
- **Date range** starts with the earliest and latest valid timestamps in the selected file, in your browser's local time zone, including milliseconds. Editing either bound activates the inclusive date filter. Entries with unknown timestamps are shown last and excluded by active date filters; files without valid timestamps leave the fields empty.
- **Filters** adds an exact source filter, property name/value filter, and **With exceptions**. Select a property without a value to find events containing that property. Nested property paths are available; values use case-insensitive substring matching.
- Choose newest first, oldest first, or original file order. Results are paginated at 100 events per page; search and filtering cover every loaded entry.
- Click an event to see its message, colored exception stack, properties, and original JSON. The wrap button expands long messages in the list.
- **Copy message** copies only the rendered message. **Copy message + stack trace** includes the complete exception. Raw JSON has a separate copy action. A manual copy dialog appears if the browser blocks clipboard access.

Keyboard: **⌘/Ctrl K** focuses search; **⌘/Ctrl O** opens files; **⌘/Ctrl Shift O** opens a folder; **Escape** closes the inspector or date popover. Focus an event and press **Enter** to inspect it; arrow keys move between focused rows. Inspector arrows navigate across result pages.

## Formats and privacy

Supports standard Serilog JSON (`Timestamp`, `Level`, `MessageTemplate`, `RenderedMessage`, `Properties`, `Exception`) and compact CLEF (`@t`, `@l`, `@mt`, `@m`, `@x`). Newline-delimited JSON, JSON arrays, and single JSON objects are accepted. Folder selection recognizes `.json`, `.jsonl`, `.ndjson`, `.log`, `.txt`, `.clef`, and numeric rotations such as `.log.1`.

Templates are reconstructed from properties when no rendered message exists. Supplied Serilog `Renderings` / CLEF `@r` are preferred for formatted values. Common number formats, alignment, structured values, and escaped braces are supported. Unsupported .NET-specific formats fall back to the property value; provide `RenderedMessage` for exact application-specific formatting.

Malformed records are skipped with visible line diagnostics; valid neighboring JSON-line events remain available. Log content is displayed as text, including anything that resembles HTML. Files are read only after you select or drop them. The app sends no network requests and uses no analytics or persistent storage.

Files are snapshots, so reopen them to see changes. Each selected file is parsed on demand and cached in memory until another file/folder selection replaces the workspace or the page is closed. Very large files can take time and memory to parse; the app does not stream or watch files. File/folder pickers and clipboard behavior depend on browser support and permissions. Current Chrome and Edge provide a straightforward desktop experience; browser integration checks run in Chromium on macOS, not on a physical Windows machine.

## Development

Node.js 18+ is only needed to build or run tests, not to use the viewer. There are no runtime dependencies.

```sh
npm test       # Parser, filters, message rendering, copy payloads, sample counts
npm run build # Regenerate the portable log-viewer.html after source edits
```

Optional browser tests use Playwright, supplied separately:

```sh
npm install --no-save playwright
npx playwright install chromium
npm run build
npm run test:browser
```

Alternatively, point `PLAYWRIGHT_PATH` to an existing Playwright package. The tests exercise direct `file://` loading, the real sample, folder selection, combined filters, pagination, HTML-safe rendering, clipboard actions, and the synthetic demo. A temporary local HTTP server is used only by clipboard tests. Screenshots are written to your system's temporary directory.

Reference formats: [Serilog compact JSON specification](https://github.com/serilog/serilog-formatting-compact#format-details); [directory input browser support](https://developer.mozilla.org/en-US/docs/Web/API/HTMLInputElement/webkitdirectory).
