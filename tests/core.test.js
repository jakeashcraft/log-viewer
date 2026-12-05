const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const core = require('../core.js');

function parse(text) {
  assert.equal(typeof core.parseLog, 'function', 'parseLog is available');
  return core.parseLog(text);
}
function event(values = {}) {
  return { Timestamp: '2026-12-04T12:00:00Z', Level: 'Information', MessageTemplate: 'Hello {Name}', Properties: { Name: 'Ada' }, ...values };
}
function entries(values) { return parse(values.map(value => JSON.stringify(event(value))).join('\n')).entries; }

test('loads standard Serilog events and keeps trace fields searchable as properties', () => {
  const raw = event({ TraceId: 'trace-1', SpanId: 'span-1', Properties: { Name: 'Ada', SourceContext: 'Api.Worker' } });
  const result = parse(JSON.stringify(raw));
  assert.deepEqual(result.issues, []);
  assert.equal(result.entries.length, 1);
  const row = result.entries[0];
  assert.equal(row.id, 1);
  assert.equal(row.line, 1);
  assert.equal(row.message, 'Hello Ada');
  assert.equal(row.timestamp, '2026-12-04T12:00:00Z');
  assert.equal(row.time, 1796385600000);
  assert.equal(row.source, 'Api.Worker');
  assert.equal(row.traceId, 'trace-1');
  assert.equal(row.spanId, 'span-1');
  assert.equal(row.properties.TraceId, 'trace-1');
  assert.equal(row.properties.SpanId, 'span-1');
  assert.deepEqual(row.raw, raw);
  assert.equal(row.exception, '');
  assert.ok(row.searchText.includes('trace-1'));
});

test('keeps valid NDJSON lines around malformed and non-event values', () => {
  const text = '\uFEFF' + JSON.stringify(event()) + '\r\n\r\n{broken}\r\n42\r\n' + JSON.stringify({ hello: 'world' }) + '\r\n' + JSON.stringify(event({ Level: 'Error' })) + '\r\n';
  const result = parse(text);
  assert.equal(result.entries.length, 2);
  assert.deepEqual(result.entries.map(row => row.line), [1, 6]);
  assert.deepEqual(result.entries.map(row => row.id), [1, 2]);
  assert.deepEqual(result.issues.map(issue => issue.line), [3, 4, 5]);
  assert.ok(result.issues.every(issue => typeof issue.message === 'string' && issue.message.length));
});

test('accepts JSON arrays and pretty-printed single objects', () => {
  const result = parse(JSON.stringify([event(), null, event({ Level: 'Warning' })], null, 2));
  assert.deepEqual(result.entries.map(row => row.level), ['Information', 'Warning']);
  assert.equal(result.issues.length, 1);
  assert.equal(parse(JSON.stringify(event(), null, 2)).entries[0].message, 'Hello Ada');
  assert.deepEqual(parse(' \n\t'), { entries: [], issues: [] });
});

test('normalizes compact Serilog events and defaults omitted levels to Information', () => {
  const result = parse(JSON.stringify({ '@t': '2026-12-04T12:00:00Z', '@mt': 'Handled {Count:000} for {User}', '@r': ['007'], '@x': 'System.Exception: boom\n at Worker()', '@tr': 'trace-2', '@sp': 'span-2', Count: 7, User: 'Sam', SourceContext: 'Compact.Worker' }));
  const row = result.entries[0];
  assert.equal(row.message, 'Handled 007 for Sam');
  assert.equal(row.level, 'Information');
  assert.equal(row.exception, 'System.Exception: boom\n at Worker()');
  assert.equal(row.traceId, 'trace-2');
  assert.equal(row.spanId, 'span-2');
  assert.equal(row.source, 'Compact.Worker');
  assert.equal(row.properties.User, 'Sam');
  assert.equal(row.properties.TraceId, 'trace-2');
  assert.equal(Object.hasOwn(row.properties, '@t'), false);
});

test('uses an explicit rendered message including an empty one', () => {
  assert.equal(entries([{ RenderedMessage: 'Already rendered' }])[0].message, 'Already rendered');
  assert.equal(parse(JSON.stringify({ '@mt': 'Ignored {Name}', '@m': 'Ready', Name: 'Ada' })).entries[0].message, 'Ready');
  assert.equal(entries([{ RenderedMessage: '' }])[0].message, '');
});

test('renders supplied numeric formats, alignment, and escaped braces', () => {
  const row = entries([{
    MessageTemplate: '{{elapsed}} {Elapsed,8:0.0000}ms {Name,-5:l}| {Missing}',
    Properties: { Elapsed: 12.5, Name: 'Ada' },
    Renderings: { Elapsed: [{ Format: '0.0000', Rendering: '12.5000' }] }
  }])[0];
  assert.equal(row.message, '{elapsed}  12.5000ms Ada  | {Missing}');
});

test('renders structured properties and useful numeric formats when renderings are absent', () => {
  const row = entries([{
    MessageTemplate: 'Data {@Data:j} price {Price:F2} id {Id:D4} hex {Id:X2}',
    Properties: { Data: { ok: true, n: 2 }, Price: 1.2, Id: 15 }
  }])[0];
  assert.equal(row.message, 'Data {"ok":true,"n":2} price 1.20 id 0015 hex 0F');
});

test('keeps message events without timestamps and normalizes invalid levels', () => {
  const rows = parse('[{"@m":"No date"},{"MessageTemplate":"Bad date","Timestamp":"bad","Level":"custom"},{"Message":"Fine","Level":"warn"}]').entries;
  assert.equal(rows.length, 3);
  assert.equal(rows[0].timestamp, '');
  assert.ok(Number.isNaN(rows[0].time));
  assert.equal(rows[0].level, 'Information');
  assert.ok(Number.isNaN(rows[1].time));
  assert.equal(rows[1].level, 'Unknown');
  assert.equal(rows[2].level, 'Warning');
});

test('treats malformed level values as Unknown without losing neighboring events', () => {
  const result = parse([
    JSON.stringify(event({ Level: 'Debug' })),
    JSON.stringify(event({ Level: { toString: null } })),
    JSON.stringify({ '@m': 'Malformed compact level', '@l': ['Error'] }),
    JSON.stringify(event({ Level: 'Error' }))
  ].join('\n'));
  assert.deepEqual(result.entries.map(row => row.level), ['Debug', 'Unknown', 'Unknown', 'Error']);
  assert.deepEqual(result.issues, []);
});

test('reports a normalization failure and continues loading neighboring events', () => {
  const browser = vm.createContext({ window: {} });
  // Older Intl implementations only allow 0–20 fractional digits. Model this
  // engine boundary to exercise a real formatting failure inside normalization.
  vm.runInContext(`
    const nativeLocaleString = Number.prototype.toLocaleString;
    Number.prototype.toLocaleString = function (locale, options) {
      if (options.maximumFractionDigits > 20) throw new RangeError('Unsupported precision');
      return nativeLocaleString.call(this, locale, options);
    };
  `, browser);
  vm.runInContext(readFileSync(path.join(__dirname, '../core.js'), 'utf8'), browser);
  const unsupportedFormat = event({ MessageTemplate: 'Value {Number:N99}', Properties: { Number: 1.25 } });
  const result = browser.window.LogCore.parseLog([
    JSON.stringify(event({ Level: 'Debug' })),
    JSON.stringify(unsupportedFormat),
    JSON.stringify(event({ Level: 'Error' }))
  ].join('\n'));
  assert.deepEqual(Array.from(result.entries, row => row.level), ['Debug', 'Error']);
  assert.deepEqual(Array.from(result.entries, row => row.line), [1, 3]);
  assert.equal(result.issues.length, 1);
  assert.equal(result.issues[0].line, 2);
  assert.match(result.issues[0].message, /could not normalize/i);
});

test('searches rendered messages, templates, properties, and exceptions literally without case sensitivity', () => {
  const rows = entries([
    { MessageTemplate: 'Hello {Name}', Properties: { Name: 'Ada', Extra: 'a[b]' } },
    { MessageTemplate: 'Failed', Exception: 'System.TimeoutException: Too SLOW' }
  ]);
  assert.equal(typeof core.filterEntries, 'function');
  assert.deepEqual(core.filterEntries(rows, { query: 'HELLO ADA' }).map(row => row.id), [1]);
  assert.deepEqual(core.filterEntries(rows, { query: '{name}' }).map(row => row.id), [1]);
  assert.deepEqual(core.filterEntries(rows, { query: 'A[B]' }).map(row => row.id), [1]);
  assert.deepEqual(core.filterEntries(rows, { query: 'too slow' }).map(row => row.id), [2]);
  assert.equal(core.filterEntries(rows, { query: '[missing' }).length, 0);
});

test('combines levels, inclusive date range, source, property, and exception filters', () => {
  const rows = entries([
    { Timestamp: '2026-12-04T12:00:00Z', Level: 'Error', Exception: 'Boom', Properties: { SourceContext: 'Jobs.Worker', Tenant: 'North' } },
    { Timestamp: '2026-12-04T12:01:00Z', Level: 'Error', Exception: 'Boom', Properties: { SourceContext: 'Jobs.Worker', Tenant: 'North' } },
    { Timestamp: '2026-12-04T12:02:00Z', Level: 'Error', Exception: 'Boom', Properties: { SourceContext: 'Jobs.Worker', Tenant: 'North' } },
    { Timestamp: 'bad', Level: 'Error', Exception: 'Boom', Properties: { SourceContext: 'Jobs.Worker', Tenant: 'North' } },
    { Timestamp: '2026-12-04T12:01:00Z', Level: 'Information', Properties: { SourceContext: 'Other', Tenant: 'South' } }
  ]);
  const filtered = core.filterEntries(rows, { levels: ['Error'], from: '2026-12-04T12:00:00Z', to: '2026-12-04T12:01:00Z', source: 'Jobs.Worker', propertyKey: 'Tenant', propertyValue: 'NOR', exceptionsOnly: true });
  assert.deepEqual(filtered.map(row => row.id), [1, 2]);
  assert.equal(core.filterEntries(rows, { levels: [] }).length, 5);
  assert.equal(core.filterEntries(rows, { source: 'jobs.worker' }).length, 4);
  assert.equal(core.filterEntries(rows, { source: 'Jobs' }).length, 0);
  assert.equal(core.filterEntries(rows, { exceptionsOnly: true }).length, 4);
  assert.equal(core.filterEntries(rows, { from: 'invalid' }).length, 5);
});

test('filters local datetime values and preserves input order', () => {
  const local = new Date(2026, 11, 4, 12, 0, 0).toISOString();
  const rows = entries([{ Timestamp: local }, { Timestamp: '2000-01-01T00:00:00Z' }]);
  assert.deepEqual(core.filterEntries(rows, { from: '2026-12-04T12:00', to: '2026-12-04T12:00' }).map(row => row.id), [1]);
});

test('supports nested and literal dotted property keys and distinguishes missing from empty', () => {
  const rows = entries([
    { Properties: { User: { Name: 'Ada' }, 'User.Name': 'Literal', Empty: '', Nil: null, Enabled: false, Count: 0 } },
    { Properties: { User: { Name: 'Grace' } } }
  ]);
  assert.equal(typeof core.propertyValue, 'function');
  assert.equal(core.propertyValue(rows[0], 'User.Name'), 'Literal');
  assert.equal(core.propertyValue(rows[1], 'User.Name'), 'Grace');
  assert.equal(core.propertyValue(rows[0], 'Nil'), 'null');
  assert.equal(core.propertyValue(rows[0], 'Enabled'), 'false');
  assert.equal(core.propertyValue(rows[0], 'Count'), '0');
  assert.equal(core.propertyValue(rows[0], 'Missing'), '');
  assert.deepEqual(core.filterEntries(rows, { propertyKey: 'Empty' }).map(row => row.id), [1]);
  assert.deepEqual(core.filterEntries(rows, { propertyKey: 'Nil' }).map(row => row.id), [1]);
  assert.deepEqual(core.filterEntries(rows, { propertyKey: 'Missing' }), []);
  assert.deepEqual(core.filterEntries(rows, { propertyKey: 'User.Name', propertyValue: 'GRA' }).map(row => row.id), [2]);
  assert.deepEqual(core.filterEntries(rows, { propertyValue: 'Grace' }).map(row => row.id), [2]);
  assert.deepEqual(core.getPropertyKeys(rows), ['Count', 'Empty', 'Enabled', 'Nil', 'User', 'User.Name']);
});

test('counts all supported levels including unknown values', () => {
  const rows = entries(['Verbose', 'Debug', 'Information', 'Warning', 'Error', 'Fatal', 'nonsense', 'error'].map(Level => ({ Level })));
  assert.deepEqual(core.countLevels(rows), { Total: 8, Verbose: 1, Debug: 1, Information: 1, Warning: 1, Error: 2, Fatal: 1, Unknown: 1 });
});

test('copies only the message or includes the original multiline exception', () => {
  const row = entries([{ RenderedMessage: 'Save failed', Exception: 'Error: broken\n  at Save()' }])[0];
  assert.equal(core.copyText(row, false), 'Save failed');
  assert.equal(core.copyText(row, true), 'Save failed\n\nError: broken\n  at Save()');
  assert.equal(core.copyText(entries([{}])[0], true), 'Hello Ada');
});

test('reads the supplied file without losing entries or level counts', () => {
  const result = parse(readFileSync(path.join(__dirname, '../logs/agroflow.admin-20261204.json'), 'utf8'));
  assert.equal(result.entries.length, 1313);
  assert.deepEqual(result.issues, []);
  assert.deepEqual(core.countLevels(result.entries), { Total: 1313, Verbose: 0, Debug: 140, Information: 1169, Warning: 0, Error: 4, Fatal: 0, Unknown: 0 });
  assert.ok(result.entries.some(row => row.message.includes('2297.4547')));
});

test('runs as a standalone browser classic script without dependencies', () => {
  const browser = { window: {} };
  const filename = path.join(__dirname, '../core.js');
  assert.equal(typeof core.parseLog, 'function', 'core script exists');
  vm.runInNewContext(readFileSync(filename, 'utf8'), browser, { filename });
  assert.equal(typeof browser.window.LogCore.parseLog, 'function');
  assert.equal(browser.window.LogCore.parseLog('{"@m":"Browser works"}').entries[0].message, 'Browser works');
});
