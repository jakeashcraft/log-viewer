# Trace log viewer

Build a local, dark, Linear-inspired Serilog viewer for macOS and Windows. The user's supplied requirements authorize implementation; routine design choices below are implementation decisions.

Use a dependency-free HTML/CSS/JavaScript page with a generated standalone `log-viewer.html`. A framework would add tooling without helping this small local utility; a native wrapper would add installation and platform builds. No server, account, upload, CDN, or runtime network connection is needed.

The header provides Open file and Open folder. Folder mode displays filenames, relative paths, and file icons in a collapsible left sidebar; single-file mode hides it. Read selected files on demand. Show totals for all severity levels in the selected file, with clickable filters. Provide literal keyword search across messages, exceptions and properties, inclusive local date/time range, source, property key/value, and exception-only filters.

The main pane is a paginated, sortable chronological entry list. Selecting an entry opens an inspector with full message, separately colored exception/stack trace, structured properties, and raw JSON. Distinct actions copy the message alone or the message and exception. Preserve raw events, tolerate malformed lines with visible diagnostics, and handle standard Serilog JSON and CLEF. Render untrusted log content as text. Use keyboard-accessible native controls, focus indicators, and responsive layouts.

Avoid copying private sample data into the deliverable. A small clearly labeled synthetic demo demonstrates exceptions. The actual sample remains under logs and is used for validation. Files are snapshots; automatic file watching and multi-file aggregation are outside scope.

Validate sample counts, template rendering, malformed inputs, filtering, and copy payloads with Node tests. Verify the UI in a real browser, including direct file opening, folder input, inspector, and copy actions. Document startup and browser limitations.
