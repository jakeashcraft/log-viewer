(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const core = window.LogCore;
  const PAGE_SIZE = 100;
  const number = new Intl.NumberFormat('en-US');
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const clockFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
  const dateFormat = new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  const paths = {
    logo: '<path d="M4 6h16M4 12h12M4 18h8"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h6"/>',
    folder: '<path d="M3 7V5a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/>',
    'folder-open': '<path d="M3 10V5a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v2M3 10h18l-2 10H5z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
    panel: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
    'chevron-right': '<path d="m9 6 6 6-6 6"/>', 'chevron-left': '<path d="m15 6-6 6 6 6"/>', 'chevron-down': '<path d="m6 9 6 6 6-6"/>',
    'arrow-right': '<path d="M4 12h16m-6-6 6 6-6 6"/>', 'arrow-up': '<path d="M12 20V4m-6 6 6-6 6 6"/>', 'arrow-down': '<path d="M12 4v16m-6-6 6 6 6-6"/>',
    copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h4"/>',
    x: '<path d="m6 6 12 12M18 6 6 18"/>', check: '<path d="m5 12 4 4L19 6"/>',
    filter: '<path d="M4 6h16M7 12h10M10 18h4"/><circle cx="8" cy="6" r="2" fill="currentColor" stroke="none"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18M8 15h2M14 15h2"/>',
    levels: '<path d="M5 19v-4M12 19V9M19 19V3"/>', sort: '<path d="M4 7h16M4 12h11M4 17h6"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    wrap: '<path d="M3 6h18M3 11h13a4 4 0 0 1 0 8h-4m3-3-3 3 3 3M3 17h4"/>',
    braces: '<path d="M8 3H6v7l-3 2 3 2v7h2M16 3h2v7l3 2-3 2v7h-2"/>',
    warning: '<path d="m12 3 10 18H2zM12 9v5M12 17h.01"/>',
    shield: '<path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6z"/><path d="m8 12 3 3 5-6"/>',
    lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
    upload: '<path d="M12 16V3m-5 5 5-5 5 5M4 15v5a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-5"/>'
  };
  function icon(name) {
    const span = document.createElement('span');
    // Icon markup is a fixed application constant, never log content.
    span.innerHTML = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">' + (paths[name] || paths.file) + '</svg>';
    return span.firstChild;
  }
  document.querySelectorAll('[data-icon]').forEach(element => element.replaceChildren(icon(element.dataset.icon)));
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  const state = { files: [], active: -1, folder: false, folderName: '', entries: [], filtered: [], counts: core.countLevels([]), selected: null, page: 0, version: 0, selectionVersion: 0, loading: false };
  const filters = { query: '', levels: [], from: '', to: '', source: '', propertyKey: '', propertyValue: '', exceptionsOnly: false };
  let toastTimer;
  let dragDepth = 0;
  function showToast(message) {
    clearTimeout(toastTimer);
    $('toast-text').textContent = message;
    $('toast').hidden = false;
    toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3500);
  }
  function fileSize(size) {
    if (size < 1024) return size + ' B';
    if (size < 1024 * 1024) return (size / 1024).toFixed(1) + ' KB';
    return (size / (1024 * 1024)).toFixed(1) + ' MB';
  }
  function displayDate(entry) {
    return Number.isFinite(entry.time) ? dateFormat.format(new Date(entry.time)) : 'Unknown date';
  }
  function localDateTimeValue(time) {
    if (!Number.isFinite(time)) return '';
    const date = new Date(time);
    const pad = (value, width = 2) => String(value).padStart(width, '0');
    return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`;
  }
  function displayTime(entry) {
    if (!Number.isFinite(entry.time)) return '—';
    return clockFormat.format(new Date(entry.time));
  }
  function levelBadge(level) {
    const badge = el('span', 'level-badge level-' + level);
    badge.append(el('span', 'level-dot'), document.createTextNode(level));
    return badge;
  }
  function setSidebar(visible) {
    $('sidebar').hidden = !visible;
    $('show-sidebar').hidden = visible || (!state.folder && state.files.length < 2);
  }
  function renderFiles() {
    const focusedPath = $('file-list').contains(document.activeElement) ? document.activeElement.closest('.file-item')?.title : null;
    const query = $('file-search').value.toLowerCase();
    const fragment = document.createDocumentFragment();
    state.files.forEach((record, index) => {
      if (!record.path.toLowerCase().includes(query)) return;
      const button = el('button', 'file-item' + (index === state.active ? ' active' : ''));
      button.title = record.path;
      button.setAttribute('aria-current', index === state.active ? 'true' : 'false');
      const text = el('span', 'file-item-text');
      text.append(el('span', 'file-item-name', record.file.name));
      const parent = record.path.includes('/') ? record.path.slice(0, record.path.lastIndexOf('/')) : '';
      text.append(el('span', 'file-item-meta', (parent ? parent + ' · ' : '') + fileSize(record.file.size) + (record.parsed ? ' · ' + number.format(record.parsed.entries.length) + ' events' : '')));
      button.append(icon('file'), text);
      button.addEventListener('click', () => { openFile(index); if (innerWidth <= 580) setSidebar(false); });
      fragment.append(button);
    });
    if (!fragment.childNodes.length) fragment.append(el('p', 'muted small', 'No files match your search.'));
    $('file-list').replaceChildren(fragment);
    if (focusedPath !== null) [...$('file-list').children].find(button => button.title === focusedPath)?.focus({ preventScroll: true });
    $('file-count').textContent = state.files.length;
    $('folder-name').textContent = state.folderName || 'Selected files';
  }
  function resetFilters() {
    Object.assign(filters, { query: '', levels: [], from: '', to: '', source: '', propertyKey: '', propertyValue: '', exceptionsOnly: false });
    for (const id of ['search', 'level-filter', 'date-from', 'date-to', 'source-filter', 'property-key', 'property-value']) $(id).value = '';
    $('exceptions-only').checked = false;
    $('property-value').disabled = true;
    $('date-error').hidden = true;
    $('date-popover').hidden = true;
    $('date-toggle').setAttribute('aria-expanded', 'false');
    state.page = 0;
  }
  function configureFields() {
    const sources = [...new Set(state.entries.map(entry => entry.source).filter(Boolean))].sort();
    $('source-filter').replaceChildren(new Option('All sources', ''));
    sources.forEach(source => $('source-filter').append(new Option(source, source)));
    $('property-key').replaceChildren(new Option('Any property', ''));
    core.getPropertyKeys(state.entries).forEach(key => $('property-key').append(new Option(key, key)));
  }
  function renderStats() {
    const focusedLevel = $('stats').contains(document.activeElement) ? document.activeElement.closest('[data-level]')?.dataset.level : null;
    const definitions = [['', 'All events'], ['Error', 'Errors'], ['Warning', 'Warnings'], ['Information', 'Information'], ['Debug', 'Debug'], ['Verbose', 'Verbose'], ['Fatal', 'Fatal']];
    if (state.counts.Unknown) definitions.push(['Unknown', 'Unknown']);
    $('stats').style.gridTemplateColumns = ''; // Responsive styles control the usual seven cards.
    const fragment = document.createDocumentFragment();
    for (const [level, label] of definitions) {
      const count = state.counts[level || 'Total'];
      const active = level ? filters.levels.includes(level) : !filters.levels.length;
      const button = el('button', 'stat-card' + (active ? ' active' : '') + (!count ? ' zero' : ''));
      button.dataset.level = level;
      button.setAttribute('aria-pressed', String(active));
      button.setAttribute('aria-label', label + ': ' + number.format(count) + '. Filter events');
      const title = el('span', 'stat-label');
      if (level) title.append(el('span', 'level-dot level-' + level));
      else title.append(icon('list'));
      title.append(document.createTextNode(label));
      button.append(title, el('span', 'stat-number', number.format(count)));
      button.addEventListener('click', () => {
        filters.levels = level && !active ? [level] : [];
        $('level-filter').value = filters.levels[0] || '';
        applyFilters();
      });
      fragment.append(button);
    }
    $('stats').replaceChildren(fragment);
    if (focusedLevel !== null) [...$('stats').children].find(button => button.dataset.level === focusedLevel)?.focus({ preventScroll: true });
  }
  function updateFilterStatus() {
    const active = [];
    if (filters.query) active.push('Search: “' + filters.query + '”');
    if (filters.levels.length) active.push(filters.levels.join(', '));
    if (filters.from || filters.to) active.push('Date range');
    if (filters.source) active.push('Source');
    if (filters.propertyKey) active.push(filters.propertyKey + (filters.propertyValue ? ' contains “' + filters.propertyValue + '”' : ' exists'));
    if (filters.exceptionsOnly) active.push('With exceptions');
    $('active-filters').hidden = !active.length;
    $('active-filter-description').textContent = active.join(' · ');
    $('active-filter-description').title = active.join(' · ');
    const extraCount = Number(!!filters.source) + Number(!!filters.propertyKey) + Number(filters.exceptionsOnly);
    $('filter-count').hidden = !extraCount;
    $('filter-count').textContent = extraCount;
    $('filters-toggle').classList.toggle('active', !!extraCount);
    $('date-toggle').classList.toggle('active', !!(filters.from || filters.to));
    $('date-label').textContent = filters.from || filters.to ? 'Date filtered' : 'Date range';
  }
  function applyFilters() {
    state.page = 0;
    state.filtered = core.filterEntries(state.entries, filters);
    sortEntries();
    if (state.selected && !state.filtered.some(entry => entry.id === state.selected.id)) closeInspector(false);
    renderStats();
    updateFilterStatus();
    renderRows();
    if (state.selected) updateEntryNavigation();
  }
  function sortEntries() {
    const order = $('sort-order').value;
    state.filtered.sort((a, b) => {
      if (order === 'file') return a.line - b.line;
      if (!Number.isFinite(a.time)) return Number.isFinite(b.time) ? 1 : a.line - b.line;
      if (!Number.isFinite(b.time)) return -1;
      // Retain Serilog's submillisecond ordering when JS Date rounds the values.
      const fraction = entry => (entry.timestamp.match(/\.(\d+)/)?.[1] || '').padEnd(9, '0').slice(0, 9);
      const timeDifference = a.time - b.time || fraction(a).localeCompare(fraction(b));
      return (order === 'newest' ? -timeDifference : timeDifference) || a.line - b.line;
    });
  }
  function appendHighlighted(node, text) {
    const query = filters.query;
    const index = query ? text.toLowerCase().indexOf(query.toLowerCase()) : -1;
    if (index < 0) { node.textContent = text; return; }
    node.append(document.createTextNode(text.slice(0, index)), el('mark', '', text.slice(index, index + query.length)), document.createTextNode(text.slice(index + query.length)));
  }
  function renderRows() {
    const pages = Math.max(1, Math.ceil(state.filtered.length / PAGE_SIZE));
    state.page = Math.min(state.page, pages - 1);
    const start = state.page * PAGE_SIZE;
    const rows = state.filtered.slice(start, start + PAGE_SIZE);
    const fragment = document.createDocumentFragment();
    for (const entry of rows) {
      const row = el('tr', (entry.level === 'Error' || entry.level === 'Fatal' ? 'is-error ' : '') + (state.selected?.id === entry.id ? 'selected' : ''));
      row.tabIndex = 0;
      row.dataset.id = entry.id;
      row.setAttribute('aria-label', entry.level + ' at ' + displayTime(entry) + ': ' + entry.message.slice(0, 180));
      row.setAttribute('aria-expanded', String(state.selected?.id === entry.id));
      const time = el('td');
      const timeText = el('span', 'time-text', displayTime(entry));
      if (Number.isFinite(entry.time)) timeText.append(el('small', '', '.' + String(new Date(entry.time).getMilliseconds()).padStart(3, '0')));
      time.title = displayDate(entry) + ' ' + entry.timestamp + ' (displayed in ' + zone + ')';
      time.append(timeText);
      const level = el('td'); level.append(levelBadge(entry.level));
      const message = el('td', 'message-cell');
      const preview = el('span', 'message-preview');
      appendHighlighted(preview, entry.message || (entry.exception ? 'Exception without a message' : '(empty message)'));
      message.append(preview);
      const source = el('td', 'source-cell');
      source.title = entry.source;
      source.append(el('span', 'source-text', entry.source.split('.').slice(-2).join('.') || '—'));
      const end = el('td', 'row-chevron'); end.append(icon('chevron-right'));
      row.append(time, level, message, source, end);
      row.addEventListener('click', () => selectEntry(entry));
      row.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); selectEntry(entry); $('details-tab').focus(); }
        if (event.key === 'ArrowDown') { event.preventDefault(); row.nextElementSibling?.focus(); }
        if (event.key === 'ArrowUp') { event.preventDefault(); row.previousElementSibling?.focus(); }
      });
      fragment.append(row);
    }
    $('event-rows').replaceChildren(fragment);
    $('event-table').hidden = !state.filtered.length;
    $('list-empty').hidden = !!state.filtered.length || state.loading;
    $('matching-badge').textContent = number.format(state.filtered.length);
    $('result-count').textContent = state.filtered.length ? number.format(start + 1) + '–' + number.format(Math.min(start + PAGE_SIZE, state.filtered.length)) + ' of ' + number.format(state.filtered.length) + ' events' + (state.filtered.length !== state.entries.length ? ' · ' + number.format(state.entries.length) + ' total' : '') : '0 of ' + number.format(state.entries.length) + ' events';
    $('page-label').textContent = 'Page ' + (state.page + 1) + ' of ' + pages;
    $('prev-page').disabled = state.page === 0;
    $('next-page').disabled = state.page >= pages - 1;
    $('table-scroll').scrollTop = 0;
  }
  function showException(text) {
    const fragment = document.createDocumentFragment();
    text.split('\n').forEach((line, index) => {
      const span = el('span', /^\s*at\s/.test(line) ? 'stack-line' : 'exception-line');
      const match = /^(\s*at\s+)(.*?)(\s+in\s+.*)?$/.exec(line);
      if (match) {
        span.append(document.createTextNode(match[1]), el('span', 'stack-method', match[2]));
        if (match[3]) span.append(el('span', 'stack-location', match[3]));
      } else span.textContent = line;
      if (index) fragment.append(document.createTextNode('\n'));
      fragment.append(span);
    });
    $('detail-exception').replaceChildren(fragment);
  }
  function selectEntry(entry) {
    state.selected = entry;
    $('inspector').hidden = false;
    $('event-area').classList.add('has-inspector');
    for (const row of $('event-rows').children) {
      const selected = Number(row.dataset.id) === entry.id;
      row.classList.toggle('selected', selected);
      row.setAttribute('aria-expanded', String(selected));
    }
    $('entry-line').textContent = 'line ' + entry.line;
    const meta = $('detail-meta');
    meta.replaceChildren(levelBadge(entry.level), el('span', 'detail-timestamp', displayDate(entry) + ' · ' + displayTime(entry)));
    meta.title = entry.timestamp + ' · ' + zone;
    if (entry.source) meta.append(el('div', 'detail-source', entry.source));
    $('detail-message').textContent = entry.message || '(empty message)';
    $('exception-section').hidden = !entry.exception;
    showException(entry.exception);
    const properties = Object.entries(entry.properties);
    $('property-count').textContent = properties.length;
    const fragment = document.createDocumentFragment();
    for (const [key, value] of properties) {
      fragment.append(el('dt', '', key), el('dd', '', typeof value === 'string' ? value : JSON.stringify(value, null, 2)));
    }
    if (!properties.length) fragment.append(el('dt', '', 'Properties'), el('dd', '', 'No structured properties'));
    $('detail-properties').replaceChildren(fragment);
    $('detail-raw').textContent = JSON.stringify(entry.raw, null, 2);
    $('copy-full').replaceChildren(icon('copy'), document.createTextNode(entry.exception ? 'Copy message + stack trace' : 'Copy full message'));
    $('copy-full').title = entry.exception ? 'Copy the message and complete exception stack trace' : 'This entry has no exception stack trace';
    showTab(false);
    updateEntryNavigation();
    document.querySelector('.inspector-body').scrollTop = 0;
  }
  // Entry navigation follows the current filtered and sorted results, including page boundaries.
  function updateEntryNavigation() {
    const index = state.filtered.indexOf(state.selected);
    $('previous-event').disabled = index <= 0;
    $('next-event').disabled = index < 0 || index >= state.filtered.length - 1;
  }
  function navigateEntry(delta) {
    const index = state.filtered.indexOf(state.selected) + delta;
    const entry = state.filtered[index];
    if (!entry) return;
    const page = Math.floor(index / PAGE_SIZE);
    if (page !== state.page) { state.page = page; renderRows(); }
    selectEntry(entry);
    document.querySelector('tr[data-id="' + entry.id + '"]')?.scrollIntoView({ block: 'nearest' });
  }
  function closeInspector(focus = true) {
    const id = state.selected?.id;
    state.selected = null;
    $('inspector').hidden = true;
    $('event-area').classList.remove('has-inspector');
    $('event-rows').querySelectorAll('.selected').forEach(row => { row.classList.remove('selected'); row.setAttribute('aria-expanded', 'false'); });
    if (focus && id) document.querySelector('tr[data-id="' + id + '"]')?.focus();
  }
  function showTab(raw) {
    $('details-view').hidden = raw;
    $('raw-view').hidden = !raw;
    $('details-tab').setAttribute('aria-selected', String(!raw));
    $('raw-tab').setAttribute('aria-selected', String(raw));
    $('details-tab').tabIndex = raw ? -1 : 0;
    $('raw-tab').tabIndex = raw ? 0 : -1;
  }
  async function copy(text, label) {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard API unavailable');
      await navigator.clipboard.writeText(text);
    } catch (_) {
      const area = el('textarea');
      area.value = text;
      area.style.cssText = 'position:fixed;left:-9999px;top:0';
      document.body.append(area);
      const previousFocus = document.activeElement;
      area.select();
      let success = false;
      try { success = document.execCommand('copy'); } catch (_) { /* Manual copy fallback below. */ }
      area.remove();
      previousFocus?.focus();
      if (!success) {
        $('copy-fallback').value = text;
        $('copy-dialog').showModal();
        $('copy-fallback').select();
        return;
      }
    }
    showToast(label + ' copied to clipboard');
  }
  async function openFile(index) {
    const record = state.files[index];
    if (!record) return;
    const version = ++state.version;
    state.active = index;
    state.entries = [];
    state.filtered = [];
    state.counts = core.countLevels([]);
    state.loading = true;
    resetFilters();
    closeInspector(false);
    $('welcome').hidden = true;
    $('workspace').hidden = false;
    $('filename').textContent = record.file.name;
    $('breadcrumb-file').textContent = record.file.name;
    $('breadcrumb-folder').textContent = state.folderName || 'Workspace';
    $('file-meta').textContent = fileSize(record.file.size) + ' · Reading file…';
    $('file-state-text').textContent = record.demo ? 'Demo data' : 'Read locally';
    $('parse-notice').hidden = true;
    $('loading-state').hidden = false;
    $('status-text').textContent = 'Reading ' + record.file.name;
    renderFiles(); renderStats(); renderRows(); updateFilterStatus();
    try {
      if (!record.parsed) {
        const text = await record.file.text();
        if (version !== state.version) return;
        // Let the loading state paint before synchronous JSON parsing begins.
        await new Promise(resolve => setTimeout(resolve, 0));
        if (version !== state.version) return;
        record.parsed = core.parseLog(text);
      }
      if (version !== state.version) return;
      state.entries = record.parsed.entries;
      state.counts = core.countLevels(state.entries);
      configureFields();
      const times = state.entries.map(entry => entry.time).filter(Number.isFinite);
      let min = Infinity, max = -Infinity;
      for (const time of times) { if (time < min) min = time; if (time > max) max = time; }
      // Prefill the full range; only an edit activates filtering, preserving undated events.
      $('date-from').value = localDateTimeValue(min);
      $('date-to').value = localDateTimeValue(max);
      const dateRange = times.length ? dateFormat.format(min) + (dateFormat.format(min) !== dateFormat.format(max) ? ' – ' + dateFormat.format(max) : '') : 'No timestamps';
      $('file-meta').textContent = number.format(state.entries.length) + ' events · ' + fileSize(record.file.size) + ' · ' + dateRange;
      const isCompact = state.entries.some(entry => Object.hasOwn(entry.raw, '@t'));
      $('format-label').textContent = isCompact ? 'SERILOG CLEF' : 'SERILOG JSON';
      const issues = record.parsed.issues;
      const unknownTimes = state.entries.filter(entry => !Number.isFinite(entry.time)).length;
      $('parse-notice').hidden = !issues.length && !unknownTimes;
      $('parse-notice-text').textContent = [issues.length ? number.format(issues.length) + ' invalid ' + (issues.length === 1 ? 'record skipped' : 'records skipped') : '', unknownTimes ? number.format(unknownTimes) + ' events without a valid timestamp' : ''].filter(Boolean).join(' · ');
      $('parse-issues').replaceChildren(...issues.slice(0, 100).map(issue => el('li', '', 'Line ' + issue.line + ': ' + issue.message)));
      if (issues.length > 100) $('parse-issues').append(el('li', '', '… and ' + (issues.length - 100) + ' more.'));
      if (unknownTimes) $('parse-issues').append(el('li', '', 'Events without valid timestamps are placed last and excluded when a date filter is active.'));
      $('status-text').textContent = (record.demo ? 'Demo · ' : '') + number.format(state.entries.length) + ' events loaded · ' + state.files.length + (state.files.length === 1 ? ' file' : ' files');
    } catch (error) {
      if (version !== state.version) return;
      $('file-meta').textContent = fileSize(record.file.size) + ' · Unable to read file';
      $('status-text').textContent = 'Could not read ' + record.file.name;
      showToast('Could not read this file. Try opening it again.');
      $('parse-notice').hidden = false;
      $('parse-notice-text').textContent = 'This file could not be read.';
      $('parse-issues').replaceChildren(el('li', '', error.message || 'File access failed.'));
    } finally {
      if (version === state.version) {
        state.loading = false;
        $('loading-state').hidden = true;
        applyFilters();
        renderFiles();
      }
    }
  }
  async function acceptFiles(files, folder = false, expectedSelection = null) {
    if (expectedSelection !== null && expectedSelection !== state.selectionVersion) return;
    if (expectedSelection === null) ++state.selectionVersion;
    const records = Array.from(files).map(item => item.file ? item : { file: item, path: item.webkitRelativePath || item.name });
    const supported = folder ? records.filter(record => /\.(json|jsonl|ndjson|log|txt|clef)(\.\d+)?$/i.test(record.file.name)) : records;
    if (!supported.length) { showToast('No log files found. Choose JSON, JSONL, CLEF, LOG, or TXT files.'); return; }
    supported.sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }));
    state.files = supported;
    state.folder = folder;
    state.folderName = folder ? supported[0].path.split('/')[0] : supported.length > 1 ? 'Selected files' : '';
    $('file-search').value = '';
    setSidebar(folder || supported.length > 1);
    await openFile(0);
  }
  function demo() {
    const base = new Date(2026, 11, 4, 14, 32, 0).getTime();
    const definitions = [
      ['Information', 'Application started. Listening on {Address}', { Address: 'https://localhost:5001' }, 'Acme.Api.Hosting'],
      ['Debug', 'Loaded {Count} routes from endpoint configuration', { Count: 24 }, 'Acme.Api.Routing'],
      ['Information', 'HTTP {Method} {Path} responded {StatusCode} in {Elapsed:0.00} ms', { Method: 'GET', Path: '/api/projects', StatusCode: 200, Elapsed: 18.24 }, 'Acme.Api.RequestLogging'],
      ['Verbose', 'Resolving service {ServiceName} from container', { ServiceName: 'ProjectRepository' }, 'Acme.Api.DependencyInjection'],
      ['Information', 'Retrieved {Count} projects for workspace {WorkspaceId}', { Count: 12, WorkspaceId: 'workspace-42' }, 'Acme.Api.Projects'],
      ['Warning', 'Request exceeded the {Threshold} ms threshold: {Elapsed} ms', { Threshold: 500, Elapsed: 842, RequestId: 'req-8fd1' }, 'Acme.Api.Performance'],
      ['Debug', 'Cache miss for key {CacheKey}; loading from database', { CacheKey: 'projects:workspace-42' }, 'Acme.Api.Caching'],
      ['Error', 'Failed to save project {ProjectId}: database connection timed out.', { ProjectId: 'project-128', RequestId: 'req-9ac2', Duration: 30000 }, 'Acme.Api.Projects', 'System.TimeoutException: The database operation timed out after 30 seconds.\n ---> Npgsql.NpgsqlException: Exception while connecting\n ---> System.Net.Sockets.SocketException: Connection refused\n   at Npgsql.Internal.NpgsqlConnector.Connect(NpgsqlTimeout timeout)\n   at Npgsql.NpgsqlConnection.OpenAsync(CancellationToken cancellationToken)\n   --- End of inner exception stack trace ---\n   at Acme.Data.ProjectRepository.SaveAsync(Project project) in /src/Data/ProjectRepository.cs:line 84\n   at Acme.Api.Projects.CreateProjectHandler.Handle(CreateProject request) in /src/Api/Projects/CreateProjectHandler.cs:line 36\n   at Microsoft.AspNetCore.Http.RequestDelegateFactory.ExecuteTaskResult[T](Task`1 task, HttpContext context)'],
      ['Warning', 'Retrying database connection. Attempt {Attempt} of {MaxAttempts}', { Attempt: 2, MaxAttempts: 3 }, 'Acme.Data.ConnectionPool'],
      ['Information', 'Database connection re-established in {Elapsed} ms', { Elapsed: 147, Database: 'projects' }, 'Acme.Data.ConnectionPool'],
      ['Information', 'Background job {JobName} completed successfully', { JobName: 'SyncWorkspaces', Processed: 148 }, 'Acme.Workers.Scheduler'],
      ['Error', 'Unhandled exception processing {Method} {Path}', { Method: 'POST', Path: '/api/projects', RequestId: 'req-b4c6', User: { Id: 'user-24', Role: 'editor' } }, 'Acme.Api.ExceptionHandler', 'System.InvalidOperationException: A project with this name already exists.\n   at Acme.Data.ProjectRepository.InsertAsync(Project project) in /src/Data/ProjectRepository.cs:line 112\n   at Acme.Api.Projects.CreateProjectHandler.Handle(CreateProject request) in /src/Api/Projects/CreateProjectHandler.cs:line 42\n   at Acme.Api.Middleware.ExceptionHandler.InvokeAsync(HttpContext context) in /src/Api/Middleware/ExceptionHandler.cs:line 27']
    ];
    const rows = definitions.map(([Level, MessageTemplate, properties, SourceContext, Exception], index) => ({ Timestamp: new Date(base + index * 13720).toISOString(), Level, MessageTemplate, ...(Exception ? { Exception } : {}), Properties: { ...properties, SourceContext, Application: 'Acme.Api', Environment: 'Development' } }));
    const file = new File([rows.map(row => JSON.stringify(row)).join('\n')], 'sample-application.json', { type: 'application/json' });
    acceptFiles([{ file, path: file.name, demo: true }]);
  }
  document.querySelectorAll('[data-action]').forEach(button => button.addEventListener('click', () => $(button.dataset.action + '-input').click()));
  $('file-input').addEventListener('change', event => { acceptFiles(event.target.files); event.target.value = ''; });
  $('folder-input').addEventListener('change', event => { acceptFiles(event.target.files, true); event.target.value = ''; });
  $('file-search').addEventListener('input', renderFiles);
  $('hide-sidebar').addEventListener('click', () => setSidebar(false));
  $('show-sidebar').addEventListener('click', () => setSidebar(true));
  $('load-demo').addEventListener('click', demo);
  $('home-link').addEventListener('click', event => {
    event.preventDefault();
    ++state.version;
    ++state.selectionVersion;
    $('welcome').hidden = false; $('workspace').hidden = true; $('sidebar').hidden = true;
    $('status-text').textContent = 'Ready when you are';
  });
  $('search').addEventListener('input', event => { filters.query = event.target.value; applyFilters(); });
  $('level-filter').addEventListener('change', event => { filters.levels = event.target.value ? [event.target.value] : []; applyFilters(); });
  $('source-filter').addEventListener('change', event => { filters.source = event.target.value; applyFilters(); });
  $('property-key').addEventListener('change', event => {
    filters.propertyKey = event.target.value;
    $('property-value').disabled = !filters.propertyKey;
    if (!filters.propertyKey) { filters.propertyValue = ''; $('property-value').value = ''; }
    applyFilters();
  });
  $('property-value').addEventListener('input', event => { filters.propertyValue = event.target.value; applyFilters(); });
  $('exceptions-only').addEventListener('change', event => { filters.exceptionsOnly = event.target.checked; applyFilters(); });
  $('sort-order').addEventListener('change', () => { sortEntries(); state.page = 0; renderRows(); updateEntryNavigation(); });
  $('wrap-toggle').addEventListener('click', () => {
    const enabled = $('event-table').classList.toggle('wrap-messages');
    $('wrap-toggle').setAttribute('aria-pressed', String(enabled));
  });
  for (const id of ['clear-filters', 'empty-clear']) $(id).addEventListener('click', () => { resetFilters(); applyFilters(); });
  $('filters-toggle').addEventListener('click', () => {
    $('advanced-filters').hidden = !$('advanced-filters').hidden;
    $('filters-toggle').setAttribute('aria-expanded', String(!$('advanced-filters').hidden));
  });
  $('date-toggle').addEventListener('click', () => {
    $('date-popover').hidden = !$('date-popover').hidden;
    $('date-toggle').setAttribute('aria-expanded', String(!$('date-popover').hidden));
    if (!$('date-popover').hidden) $('date-from').focus();
  });
  const dateChanged = () => {
    filters.from = $('date-from').value; filters.to = $('date-to').value;
    $('date-error').hidden = !(filters.from && filters.to && Date.parse(filters.from) > Date.parse(filters.to));
    applyFilters();
  };
  $('date-from').addEventListener('input', dateChanged);
  $('date-to').addEventListener('input', dateChanged);
  $('clear-date').addEventListener('click', () => { $('date-from').value = ''; $('date-to').value = ''; dateChanged(); });
  document.querySelectorAll('[data-close]').forEach(button => button.addEventListener('click', () => { $(button.dataset.close).hidden = true; $('date-toggle').setAttribute('aria-expanded', 'false'); $('date-toggle').focus(); }));
  document.addEventListener('click', event => {
    if (!event.target.closest('.popover-anchor')) { $('date-popover').hidden = true; $('date-toggle').setAttribute('aria-expanded', 'false'); }
  });
  for (const [id, delta] of [['prev-page', -1], ['next-page', 1]]) $(id).addEventListener('click', () => { state.page += delta; closeInspector(false); renderRows(); });
  $('close-inspector').addEventListener('click', () => closeInspector());
  $('previous-event').addEventListener('click', () => navigateEntry(-1));
  $('next-event').addEventListener('click', () => navigateEntry(1));
  $('details-tab').addEventListener('click', () => showTab(false));
  $('raw-tab').addEventListener('click', () => showTab(true));
  for (const id of ['details-tab', 'raw-tab']) $(id).addEventListener('keydown', event => {
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
      event.preventDefault(); const raw = event.key === 'End' || (event.key !== 'Home' && id === 'details-tab');
      showTab(raw); $(raw ? 'raw-tab' : 'details-tab').focus();
    }
  });
  $('copy-message').addEventListener('click', () => { if (state.selected) copy(core.copyText(state.selected, false), 'Message'); });
  $('copy-full').addEventListener('click', () => { if (state.selected) copy(core.copyText(state.selected, true), 'Message' + (state.selected.exception ? ' and stack trace' : '')); });
  $('copy-json').addEventListener('click', () => { if (state.selected) copy(JSON.stringify(state.selected.raw, null, 2), 'JSON'); });
  $('close-copy-dialog').addEventListener('click', () => $('copy-dialog').close());
  document.addEventListener('keydown', event => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' && !$('workspace').hidden) { event.preventDefault(); $('search').focus(); $('search').select(); }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'o') { event.preventDefault(); $(event.shiftKey ? 'folder-input' : 'file-input').click(); }
    if (event.key === 'Escape') {
      if (!$('date-popover').hidden) { $('date-popover').hidden = true; $('date-toggle').setAttribute('aria-expanded', 'false'); $('date-toggle').focus(); }
      else if (!$('inspector').hidden) closeInspector();
    }
  });
  async function readDroppedEntry(entry, path = '') {
    if (entry.isFile) return [{ file: await new Promise((resolve, reject) => entry.file(resolve, reject)), path: path + entry.name }];
    if (!entry.isDirectory) return [];
    const reader = entry.createReader();
    const files = [];
    while (true) {
      const batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
      if (!batch.length) break;
      for (const child of batch) files.push(...await readDroppedEntry(child, path + entry.name + '/'));
    }
    return files;
  }
  document.addEventListener('dragenter', event => {
    if (!Array.from(event.dataTransfer?.types || []).includes('Files')) return;
    event.preventDefault(); dragDepth++; $('drop-overlay').hidden = false;
  });
  document.addEventListener('dragover', event => {
    if (Array.from(event.dataTransfer?.types || []).includes('Files')) { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; }
  });
  document.addEventListener('dragleave', event => {
    if (Array.from(event.dataTransfer?.types || []).includes('Files') && --dragDepth <= 0) { dragDepth = 0; $('drop-overlay').hidden = true; }
  });
  document.addEventListener('drop', async event => {
    event.preventDefault(); dragDepth = 0; $('drop-overlay').hidden = true;
    const items = Array.from(event.dataTransfer?.items || []);
    const fallback = Array.from(event.dataTransfer?.files || []);
    // Capture entries synchronously: the data transfer store closes after this event.
    const entries = items.map(item => item.webkitGetAsEntry?.()).filter(Boolean);
    const selectionVersion = ++state.selectionVersion;
    try {
      if (entries.length) {
        const records = [];
        for (const entry of entries) records.push(...await readDroppedEntry(entry));
        await acceptFiles(records, entries.some(entry => entry.isDirectory), selectionVersion);
      } else if (fallback.length) await acceptFiles(fallback, false, selectionVersion);
    } catch (_) {
      if (selectionVersion === state.selectionVersion) showToast('Could not read the dropped folder. Try Open folder instead.');
    }
  });
  $('date-zone').textContent = 'Times shown in ' + zone + '. Bounds are inclusive.';
  $('time-zone-label').textContent = 'LOCAL';
  $('time-zone-label').title = zone;
  $('search-shortcut').textContent = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ K' : 'Ctrl K';
})();
