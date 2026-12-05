(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LogCore = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const LEVELS = Object.freeze(['Verbose', 'Debug', 'Information', 'Warning', 'Error', 'Fatal', 'Unknown']);
  const levelNames = { verbose: 'Verbose', trace: 'Verbose', debug: 'Debug', information: 'Information', info: 'Information', warning: 'Warning', warn: 'Warning', error: 'Error', fatal: 'Fatal', critical: 'Fatal', unknown: 'Unknown' };
  const reserved = new Set(['Timestamp', 'Level', 'MessageTemplate', 'RenderedMessage', 'Message', 'Exception', 'Properties', 'Renderings', 'TraceId', 'SpanId', '@t', '@l', '@mt', '@m', '@x', '@tr', '@sp', '@r', '@i']);
  const own = (object, key) => object != null && Object.prototype.hasOwnProperty.call(object, key);
  const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const textValue = value => value === undefined ? '' : typeof value === 'string' ? value : JSON.stringify(value);

  // A literal key wins over a dotted path, so properties named "User.Name"
  // remain accessible. Path traversal only follows own properties.
  function lookup(properties, key) {
    if (own(properties, key)) return { found: true, value: properties[key] };
    let value = properties;
    for (const segment of String(key).split('.')) {
      if (!own(value, segment)) return { found: false, value: undefined };
      value = value[segment];
    }
    return { found: true, value };
  }

  function propertyValue(entry, key) {
    return textValue(lookup(entry.properties, key).value);
  }

  function formatValue(value, format) {
    if (format === 'j') return JSON.stringify(value);
    if (typeof value === 'number' && Number.isFinite(value) && format) {
      let match = /^([fFnN])(\d{0,2})$/.exec(format);
      if (match) {
        const digits = match[2] === '' ? 2 : Number(match[2]);
        return match[1].toLowerCase() === 'n'
          ? value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
          : value.toFixed(digits);
      }
      match = /^([dDxX])(\d{0,2})$/.exec(format);
      if (match && Number.isInteger(value)) {
        const digits = Number(match[2] || 0);
        const sign = value < 0 ? '-' : '';
        let number = Math.abs(value).toString(match[1].toLowerCase() === 'x' ? 16 : 10);
        if (match[1] === 'X') number = number.toUpperCase();
        return sign + number.padStart(digits, '0');
      }
      match = /^(0+)(?:\.(0+))?$/.exec(format);
      if (match && (!match[2] || match[2].length <= 100)) {
        const sign = value < 0 ? '-' : '';
        const parts = Math.abs(value).toFixed(match[2] ? match[2].length : 0).split('.');
        parts[0] = parts[0].padStart(match[1].length, '0');
        return sign + parts.join('.');
      }
    }
    return textValue(value);
  }

  function renderMessage(raw, properties) {
    for (const key of ['RenderedMessage', '@m', 'Message']) {
      if (typeof raw[key] === 'string') return raw[key];
    }
    const template = typeof raw.MessageTemplate === 'string' ? raw.MessageTemplate : typeof raw['@mt'] === 'string' ? raw['@mt'] : '';
    const compactRenderings = Array.isArray(raw['@r']) ? raw['@r'] : [];
    let renderingIndex = 0;
    // Escaped braces are consumed as complete tokens before placeholders.
    return template.replace(/\{\{|\}\}|\{([@$]?)([A-Za-z_][A-Za-z0-9_.]*|\d+)(?:,(-?\d+))?(?::([^{}]*))?\}/g,
      function (token, hint, name, alignment, format) {
        if (token === '{{') return '{';
        if (token === '}}') return '}';
        let rendered;
        if (format !== undefined) {
          if (renderingIndex < compactRenderings.length) rendered = textValue(compactRenderings[renderingIndex]);
          renderingIndex += 1;
          const named = own(raw.Renderings, name) ? raw.Renderings[name] : undefined;
          if (Array.isArray(named)) {
            const match = named.find(item => isObject(item) && item.Format === format && own(item, 'Rendering'));
            if (match) rendered = textValue(match.Rendering);
          }
        }
        if (rendered === undefined) {
          const property = lookup(properties, name);
          if (!property.found) return token;
          rendered = formatValue(property.value, format);
        }
        if (alignment) {
          // A malicious template cannot allocate an unbounded padding string.
          const width = Math.min(Math.abs(Number(alignment)), 10000);
          rendered = Number(alignment) < 0 ? rendered.padEnd(width, ' ') : rendered.padStart(width, ' ');
        }
        return rendered;
      });
  }

  function normalize(raw, id, line) {
    if (!isObject(raw)) return null;
    const hasMessage = ['MessageTemplate', 'RenderedMessage', 'Message', '@mt', '@m'].some(key => typeof raw[key] === 'string');
    const hasTimestamp = own(raw, 'Timestamp') || own(raw, '@t');
    const hasEventFields = ['Level', 'Properties', 'Exception', '@l', '@x'].some(key => own(raw, key));
    if (!hasMessage && !(hasTimestamp && hasEventFields)) return null;

    const properties = Object.assign(Object.create(null), isObject(raw.Properties) ? raw.Properties : {});
    for (const key of Object.keys(raw)) {
      if (!reserved.has(key)) properties[key.startsWith('@@') ? key.slice(1) : key] = raw[key];
    }
    const traceId = textValue(raw.TraceId ?? raw['@tr'] ?? properties.TraceId ?? '');
    const spanId = textValue(raw.SpanId ?? raw['@sp'] ?? properties.SpanId ?? '');
    if (traceId) properties.TraceId = traceId;
    if (spanId) properties.SpanId = spanId;
    const timestamp = textValue(raw.Timestamp ?? raw['@t'] ?? '');
    const suppliedLevel = raw.Level ?? raw['@l'];
    const levelKey = suppliedLevel == null || suppliedLevel === '' ? 'information'
      : typeof suppliedLevel === 'string' ? suppliedLevel.toLowerCase() : 'unknown';
    const level = own(levelNames, levelKey) ? levelNames[levelKey] : 'Unknown';
    const message = renderMessage(raw, properties);
    const exception = textValue(raw.Exception ?? raw['@x'] ?? '');
    const source = textValue(properties.SourceContext ?? '');
    return {
      id, line, timestamp, time: timestamp ? Date.parse(timestamp) : NaN,
      level, message, exception, properties, source, traceId, spanId, raw,
      searchText: (message + '\n' + exception + '\n' + level + '\n' + JSON.stringify(raw)).toLowerCase()
    };
  }

  // Locate top-level array elements without changing the parsed JSON. This keeps
  // error locations useful for both compact and pretty-printed array files.
  function arrayLines(text) {
    const lines = [];
    let line = 1, depth = 0, inString = false, escaped = false, expecting = false;
    for (const char of text) {
      if (char === '\n') line += 1;
      if (inString) {
        if (escaped) escaped = false;
        else if (char === '\\') escaped = true;
        else if (char === '"') inString = false;
        continue;
      }
      if (expecting && !/\s/.test(char) && char !== ']') { lines.push(line); expecting = false; }
      if (char === '"') inString = true;
      else if (char === '[' || char === '{') { depth += 1; if (depth === 1 && char === '[') expecting = true; }
      else if (char === ']' || char === '}') depth -= 1;
      else if (char === ',' && depth === 1) expecting = true;
    }
    return lines;
  }

  function parseLog(input) {
    const text = String(input ?? '').replace(/^\uFEFF/, '');
    const entries = [], issues = [];
    if (!text.trim()) return { entries, issues };
    function add(raw, line) {
      let entry;
      try { entry = normalize(raw, entries.length + 1, line); }
      catch (error) {
        const detail = error && typeof error.message === 'string' ? ': ' + error.message : '.';
        issues.push({ line, message: 'Could not normalize this event' + detail });
        return;
      }
      if (entry) entries.push(entry);
      else issues.push({ line, message: 'Expected a Serilog event object with message or timestamp and event fields.' });
    }
    let whole;
    let isWholeDocument = false;
    try { whole = JSON.parse(text); isWholeDocument = true; } catch (_) { /* Try individual JSON lines below. */ }
    if (isWholeDocument) {
      if (Array.isArray(whole)) {
        const lines = arrayLines(text);
        whole.forEach((value, index) => add(value, lines[index] || 1));
      } else add(whole, text.slice(0, text.search(/\S/)).split('\n').length);
    } else {
      text.split(/\r?\n/).forEach((source, index) => {
        if (!source.trim()) return;
        let raw;
        try { raw = JSON.parse(source); }
        catch (_) { issues.push({ line: index + 1, message: 'Invalid JSON. Expected one complete JSON event on this line.' }); return; }
        add(raw, index + 1);
      });
    }
    return { entries, issues };
  }

  function filterEntries(entries, options) {
    const filters = options || {};
    const query = String(filters.query || '').toLowerCase();
    const levels = Array.isArray(filters.levels) && filters.levels.length ? new Set(filters.levels) : null;
    const from = filters.from ? Date.parse(filters.from) : NaN;
    const to = filters.to ? Date.parse(filters.to) : NaN;
    const source = String(filters.source || '').toLowerCase();
    const key = String(filters.propertyKey || '');
    const value = String(filters.propertyValue ?? '').toLowerCase();
    return entries.filter(entry => {
      if (query && !entry.searchText.includes(query)) return false;
      if (levels && !levels.has(entry.level)) return false;
      if (Number.isFinite(from) && (!Number.isFinite(entry.time) || entry.time < from)) return false;
      if (Number.isFinite(to) && (!Number.isFinite(entry.time) || entry.time > to)) return false;
      if (source && entry.source.toLowerCase() !== source) return false;
      if (filters.exceptionsOnly && !entry.exception) return false;
      if (key) {
        const property = lookup(entry.properties, key);
        if (!property.found || (value && !textValue(property.value).toLowerCase().includes(value))) return false;
      } else if (value && !JSON.stringify(entry.properties).toLowerCase().includes(value)) return false;
      return true;
    });
  }

  function countLevels(entries) {
    const counts = { Total: entries.length };
    LEVELS.forEach(level => { counts[level] = 0; });
    entries.forEach(entry => { counts[LEVELS.includes(entry.level) ? entry.level : 'Unknown'] += 1; });
    return counts;
  }

  function copyText(entry, includeException) {
    return entry.message + (includeException && entry.exception ? '\n\n' + entry.exception : '');
  }

  function getPropertyKeys(entries) {
    const keys = new Set();
    function visit(properties, prefix, depth) {
      for (const key of Object.keys(properties)) {
        const path = prefix ? prefix + '.' + key : key;
        keys.add(path);
        if (depth < 32 && isObject(properties[key])) visit(properties[key], path, depth + 1);
      }
    }
    entries.forEach(entry => visit(entry.properties, '', 0));
    return Array.from(keys).sort();
  }

  return Object.freeze({ LEVELS, parseLog, filterEntries, countLevels, copyText, getPropertyKeys, propertyValue });
});
