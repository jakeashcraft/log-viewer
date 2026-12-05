'use strict';

// No browser dependency is needed by Trace itself. To use an existing Playwright:
// PLAYWRIGHT_PATH=/absolute/path/to/node_modules/playwright npm run test:browser
// This machine has a working copy at:
// /Users/mrrobot/Development/personal/Aspire.Dev.Docs/src/frontend/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright
const assert = require('node:assert/strict');
const { test, before, after } = require('node:test');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');

const root = path.resolve(__dirname, '..');
const sample = path.join(root, 'logs/agroflow.admin-20261204.json');
const screenshotDirectory = process.platform === 'darwin' ? '/private/tmp' : os.tmpdir();
const exception = 'System.InvalidOperationException: Synthetic failure\n   at Demo.Worker.Run() in Worker.cs:line 42';
const maliciousMessage = '<img src=x onerror="globalThis.__logInjection = true"> {Payload}';
const maliciousValue = '<script>globalThis.__logInjection = true</script>';
const fixture = [
  event('10:00:00', 'Information', 'Started {Job}', 'Jobs.Worker', { Job: 'alpha', Batch: 0, Success: false }),
  event('10:01:00', 'Warning', 'Retry {Attempt}', 'Network.Client', { Attempt: 2, Job: 'alpha', Region: 'west' }),
  { ...event('10:02:00', 'Error', 'Failed {Job}', 'Jobs.Worker', { Job: 'beta', Region: 'west' }), Exception: exception },
  event('10:02:59.9999999', 'Error', maliciousMessage, 'Network.Client', { Payload: maliciousValue, Region: 'east' }),
  event('10:03:00', 'Debug', 'Finished {Job}', 'Jobs.Worker', { Job: 'alpha', Region: 'east' }),
];

let browser;
let server;
let baseUrl;
let temporaryDirectory;

function event(time, level, message, source, properties = {}) {
  return { Timestamp: `2026-12-04T${time}Z`, Level: level, MessageTemplate: message, Properties: { SourceContext: source, ...properties } };
}

function ndjson(records) {
  return records.map(record => JSON.stringify(record)).join('\n');
}

before(async () => {
  browser = await chromium.launch({ headless: true });
  temporaryDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'trace-browser-'));
  const allowed = new Set(['index.html', 'log-viewer.html', 'styles.css', 'core.js', 'app.js']);
  server = http.createServer(async (request, response) => {
    const filename = new URL(request.url, 'http://localhost').pathname.slice(1) || 'index.html';
    if (!allowed.has(filename)) {
      response.writeHead(404).end();
      return;
    }
    try {
      const content = await fs.readFile(path.join(root, filename));
      const type = filename.endsWith('.html') ? 'text/html' : filename.endsWith('.css') ? 'text/css' : 'text/javascript';
      response.writeHead(200, { 'Content-Type': `${type}; charset=utf-8` }).end(content);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (browser) await browser.close();
  if (server) await new Promise(resolve => server.close(resolve));
  if (temporaryDirectory) await fs.rm(temporaryDirectory, { recursive: true, force: true });
});

async function withPage(run, { filename = 'index.html', httpOrigin = false, viewport = { width: 1512, height: 982 }, timezoneId = 'UTC' } = {}) {
  const context = await browser.newContext({ viewport, timezoneId, locale: 'en-US' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(10_000);
  try {
    if (httpOrigin) await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseUrl });
    await page.goto(httpOrigin ? `${baseUrl}/${filename}` : pathToFileURL(path.join(root, filename)).href);
    await page.locator('#welcome').waitFor({ state: 'visible' });
    await run(page, context);
    assert.deepEqual(errors, [], 'The page should not report uncaught JavaScript errors');
  } finally {
    await context.close();
  }
}

async function expectCount(page, count) {
  await page.waitForFunction(expected => {
    const badge = document.querySelector('#matching-badge');
    return document.querySelector('#loading-state').hidden &&
      !document.querySelector('#workspace').hidden &&
      Number(badge.textContent.replace(/[^\d]/g, '')) === expected;
  }, count);
}

async function loadFixture(page, records = fixture, { malformed = false, name = 'synthetic.jsonl' } = {}) {
  let text = ndjson(records);
  if (malformed) text += '\n{ not valid JSON }\n';
  await page.locator('#file-input').setInputFiles({ name, mimeType: 'application/x-ndjson', buffer: Buffer.from(text) });
  await expectCount(page, records.length);
}

async function assertHidden(page, selector, expected = true) {
  assert.equal(await page.locator(selector).isVisible(), !expected, `${selector} visibility`);
}

async function firstMessage(page) {
  await page.locator('#event-rows tr').first().click();
  await page.locator('#inspector').waitFor({ state: 'visible' });
  return page.locator('#detail-message').textContent();
}

test('direct file opening shows the welcome screen and loads the actual log', { timeout: 30_000 }, async () => {
  await withPage(async page => {
    await assertHidden(page, '#workspace');
    await assertHidden(page, '#sidebar');
    await page.screenshot({ path: path.join(screenshotDirectory, 'trace-welcome.png'), fullPage: true });

    await page.locator('#file-input').setInputFiles(sample);
    await expectCount(page, 1313);
    await assertHidden(page, '#welcome');
    await assertHidden(page, '#sidebar');
    assert.equal(await page.locator('#filename').textContent(), path.basename(sample));
    assert.equal(await page.locator('#event-rows tr').count(), 100);
    assert.match(await page.locator('#page-label').textContent(), /1\s+of\s+14/);
    await page.screenshot({ path: path.join(screenshotDirectory, 'trace-actual-log.png'), fullPage: true });

    await page.locator('#level-filter').selectOption('Error');
    await expectCount(page, 4);
    assert.equal(await page.locator('#event-rows tr').count(), 4);
    await page.locator('#search').fill('definitely-not-in-this-log-5a42f1');
    await expectCount(page, 0);
    await assertHidden(page, '#list-empty', false);
    await page.locator('#empty-clear').click();
    await expectCount(page, 1313);
    assert.equal(await page.locator('#search').inputValue(), '');
    assert.equal(await page.locator('#level-filter').inputValue(), '');
  });
});

test('the standalone HTML opens directly without companion assets', { timeout: 30_000 }, async () => {
  await fs.access(path.join(root, 'log-viewer.html'));
  await withPage(async page => {
    const externalAssets = await page.locator('script[src], link[rel="stylesheet"][href]').count();
    assert.equal(externalAssets, 0, 'The distributable must embed its scripts and styles');
    await page.locator('#file-input').setInputFiles(sample);
    await expectCount(page, 1313);
    assert.equal(await page.locator('#event-rows tr').count(), 100);
    await assertHidden(page, '#sidebar');
    await page.locator('#level-filter').selectOption('Error');
    await expectCount(page, 4);
    assert.ok((await firstMessage(page)).length > 0);
  }, { filename: 'log-viewer.html' });
});

test('date range defaults to the file bounds in local time without dropping fractional endpoints', { timeout: 30_000 }, async () => {
  await withPage(async page => {
    const records = [
      { Timestamp: '2026-12-05T07:02:34.9876543Z', MessageTemplate: 'Latest event' },
      { Timestamp: '2026-12-05T06:01:12.1234567Z', MessageTemplate: 'Earliest event' },
      { MessageTemplate: 'Event without a timestamp' },
    ];
    await loadFixture(page, records);
    await page.locator('#date-toggle').click();
    assert.equal(await page.locator('#date-from').inputValue(), '2026-12-04T23:01:12.123');
    assert.equal(await page.locator('#date-to').inputValue(), '2026-12-05T00:02:34.987');
    assert.equal(await page.locator('#date-from').evaluate(input => input.validity.stepMismatch), false);
    assert.equal(await page.locator('#date-to').evaluate(input => input.validity.stepMismatch), false);
    await expectCount(page, 3);

    await page.locator('#date-from').fill('2026-12-04T23:01:13.123');
    await expectCount(page, 1);
    assert.match(await page.locator('#event-rows').textContent(), /Latest event/);
    await page.locator('#clear-date').click();
    await expectCount(page, 3);
    assert.equal(await page.locator('#date-from').inputValue(), '');
    assert.equal(await page.locator('#date-to').inputValue(), '');

    await loadFixture(page, [{ Timestamp: '2026-12-08T19:10:20.456+02:00', MessageTemplate: 'Another file' }]);
    assert.equal(await page.locator('#date-from').inputValue(), '2026-12-08T10:10:20.456');
    assert.equal(await page.locator('#date-to').inputValue(), '2026-12-08T10:10:20.456');

    await loadFixture(page, [{ Timestamp: 'invalid', MessageTemplate: 'No valid timestamp' }]);
    assert.equal(await page.locator('#date-from').inputValue(), '');
    assert.equal(await page.locator('#date-to').inputValue(), '');
    await loadFixture(page, []);
    assert.equal(await page.locator('#date-from').inputValue(), '');
    assert.equal(await page.locator('#date-to').inputValue(), '');
  }, { filename: 'log-viewer.html', timezoneId: 'America/Boise' });
});

test('source, property, exception, keyword, and inclusive date filters compose correctly', { timeout: 30_000 }, async () => {
  await withPage(async page => {
    await loadFixture(page);
    await page.locator('#filters-toggle').click();
    await assertHidden(page, '#advanced-filters', false);
    await page.locator('#source-filter').selectOption('Jobs.Worker');
    await expectCount(page, 3);
    await page.locator('#property-key').selectOption('Job');
    await page.locator('#property-value').fill('alpha');
    await expectCount(page, 2);
    await page.locator('#clear-filters').click();
    await expectCount(page, 5);

    if (!(await page.locator('#advanced-filters').isVisible())) await page.locator('#filters-toggle').click();
    await page.locator('#property-key').selectOption('Region');
    await page.locator('#property-value').fill('west');
    await expectCount(page, 2);
    await page.locator('#exceptions-only').check();
    await expectCount(page, 1);
    assert.equal(await firstMessage(page), 'Failed beta');
    assert.equal(await page.locator('#detail-exception').textContent(), exception);
    await page.locator('#close-inspector').click();
    await page.locator('#clear-filters').click();
    await expectCount(page, 5);

    await page.locator('#search').fill('Worker.cs:line 42');
    await expectCount(page, 1);
    await page.locator('#search').fill('east');
    await expectCount(page, 2);
    await page.locator('#search').fill('');
    await expectCount(page, 5);

    await page.locator('#date-toggle').click();
    await page.locator('#date-from').fill('2026-12-04T10:01');
    await page.locator('#date-to').fill('2026-12-04T10:02');
    await expectCount(page, 2);
    await page.locator('#sort-order').selectOption('oldest');
    assert.equal(await firstMessage(page), 'Retry 2', 'The exact start time is included');
    await page.locator('#next-event').click();
    assert.equal(await page.locator('#detail-message').textContent(), 'Failed beta', 'The exact end time is included');
    await page.locator('#close-inspector').click();
    if (!(await page.locator('#date-popover').isVisible())) await page.locator('#date-toggle').click();
    await page.locator('#clear-date').click();
    await expectCount(page, 5);
  });
});

test('pagination and chronological sorting show the right events', { timeout: 30_000 }, async () => {
  const records = Array.from({ length: 205 }, (_, index) => ({
    Timestamp: new Date(Date.UTC(2026, 11, 4, 10, 0, index)).toISOString(),
    Level: 'Information', MessageTemplate: 'Event {Sequence}', Properties: { Sequence: index, SourceContext: 'Pagination.Test' },
  }));
  // File order deliberately differs from chronological order.
  const fileOrder = [...records.slice(100), ...records.slice(0, 100)];
  await withPage(async page => {
    await loadFixture(page, fileOrder);
    assert.equal(await page.locator('#event-rows tr').count(), 100);
    assert.equal(await page.locator('#prev-page').isDisabled(), true);
    assert.equal(await firstMessage(page), 'Event 204');
    await page.locator('#close-inspector').click();
    await page.locator('#next-page').click();
    assert.match(await page.locator('#page-label').textContent(), /2\s+of\s+3/);
    assert.equal(await firstMessage(page), 'Event 104');
    await page.locator('#close-inspector').click();
    await page.locator('#next-page').click();
    assert.equal(await page.locator('#event-rows tr').count(), 5);
    assert.equal(await page.locator('#next-page').isDisabled(), true);

    await page.locator('#sort-order').selectOption('oldest');
    assert.match(await page.locator('#page-label').textContent(), /1\s+of\s+3/);
    assert.equal(await firstMessage(page), 'Event 0');
    await page.locator('#close-inspector').click();
    await page.locator('#sort-order').selectOption('file');
    assert.equal(await firstMessage(page), 'Event 100');
  });
});

test('folder selection includes nested files and returning to a single file hides the explorer', { timeout: 30_000 }, async () => {
  const directory = path.join(temporaryDirectory, 'folder-fixture');
  await fs.mkdir(path.join(directory, 'nested'), { recursive: true });
  await fs.writeFile(path.join(directory, 'first.jsonl'), ndjson([fixture[0]]));
  await fs.writeFile(path.join(directory, 'nested', 'second.jsonl'), ndjson([fixture[1], fixture[2]]));
  await withPage(async page => {
    await page.locator('#folder-input').setInputFiles(directory);
    await page.locator('#sidebar').waitFor({ state: 'visible' });
    assert.equal((await page.locator('#file-count').textContent()).trim(), '2');
    await page.locator('#file-list').getByRole('button').filter({ hasText: 'second.jsonl' }).click();
    await expectCount(page, 2);
    assert.equal(await page.locator('#filename').textContent(), 'second.jsonl');
    assert.match(await page.locator('#file-list').textContent(), /nested/);
    await page.screenshot({ path: path.join(screenshotDirectory, 'trace-folder.png'), fullPage: true });
    await page.locator('#file-list').getByRole('button').filter({ hasText: 'first.jsonl' }).click();
    await expectCount(page, 1);
    assert.equal(await page.locator('#filename').textContent(), 'first.jsonl');
    await loadFixture(page);
    await assertHidden(page, '#sidebar');
  });
});

test('malformed lines are diagnosed and log HTML is displayed only as text', { timeout: 30_000 }, async () => {
  await withPage(async page => {
    await loadFixture(page, fixture, { malformed: true });
    await assertHidden(page, '#parse-notice', false);
    assert.match(await page.locator('#parse-notice-text').textContent(), /1/);
    await page.locator('#parse-notice summary').click();
    assert.match(await page.locator('#parse-issues').textContent(), /6/);
    await page.locator('#search').fill('onerror');
    await expectCount(page, 1);
    const message = await firstMessage(page);
    assert.ok(message.includes('<img src=x onerror='));
    assert.ok(message.includes(maliciousValue));
    assert.equal(await page.locator('#event-rows img, #event-rows script, #detail-message img, #detail-message script, #detail-properties script').count(), 0);
    assert.equal(await page.evaluate(() => globalThis.__logInjection), undefined);
    await page.locator('#raw-tab').click();
    const raw = JSON.parse(await page.locator('#detail-raw').textContent());
    assert.equal(raw.MessageTemplate, maliciousMessage);
    assert.equal(raw.Properties.Payload, maliciousValue);
  });
});

test('copy actions place the message and optional stack trace on the real clipboard', { timeout: 30_000 }, async () => {
  await withPage(async page => {
    await loadFixture(page, [fixture[2]]);
    assert.equal(await firstMessage(page), 'Failed beta');
    await page.locator('#copy-message').click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'Failed beta');
    await page.locator('#copy-full').click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), `Failed beta\n\n${exception}`);
    await page.locator('#raw-tab').click();
    await page.locator('#copy-json').click();
    const copiedEvent = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
    assert.deepEqual(copiedEvent, fixture[2]);
  }, { httpOrigin: true });
});

test('the built-in demo exposes an exception with a readable inspector', { timeout: 30_000 }, async () => {
  await withPage(async page => {
    await page.locator('#load-demo').click();
    await page.locator('#workspace').waitFor({ state: 'visible' });
    await page.locator('#loading-state').waitFor({ state: 'hidden' });
    await page.locator('#filters-toggle').click();
    await page.locator('#exceptions-only').check();
    await page.waitForFunction(() => document.querySelectorAll('#event-rows tr').length > 0);
    await firstMessage(page);
    await assertHidden(page, '#exception-section', false);
    assert.ok((await page.locator('#detail-exception').textContent()).length > 0);
    await page.screenshot({ path: path.join(screenshotDirectory, 'trace-demo-exception.png'), fullPage: true });
  });
});

test('a narrow viewport keeps filters and event details usable', { timeout: 30_000 }, async () => {
  await withPage(async page => {
    await loadFixture(page, [fixture[2]]);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true,
      'The page should fit the viewport without horizontal document scrolling');
    await page.locator('#filters-toggle').click();
    await page.locator('#exceptions-only').check();
    await expectCount(page, 1);
    assert.equal(await firstMessage(page), 'Failed beta');
    await assertHidden(page, '#exception-section', false);
    await page.screenshot({ path: path.join(screenshotDirectory, 'trace-mobile-exception.png'), fullPage: true });
    await page.locator('#close-inspector').click();
    await assertHidden(page, '#inspector');
  }, { viewport: { width: 390, height: 844 } });
});

async function visibleFileState(page) {
  return page.evaluate(() => ({
    filename: document.querySelector('#filename').textContent,
    metadata: document.querySelector('#file-meta').textContent,
    status: document.querySelector('#status-text').textContent,
    diagnosticHidden: document.querySelector('#parse-notice').hidden,
    diagnostic: document.querySelector('#parse-notice-text').textContent,
    diagnosticDetails: document.querySelector('#parse-issues').textContent,
    eventCount: document.querySelector('#matching-badge').textContent,
    sidebarHidden: document.querySelector('#sidebar').hidden,
  }));
}

test('a stale failed read cannot overwrite a newer file selection', { timeout: 30_000 }, async () => {
  await withPage(async page => {
    await page.evaluate(() => {
      const originalText = File.prototype.text;
      File.prototype.text = function () {
        if (this.name === 'slow-fail.jsonl') {
          return new Promise((resolve, reject) => { globalThis.__rejectSlowRead = reject; });
        }
        return originalText.call(this);
      };
    });
    await page.locator('#file-input').setInputFiles({
      name: 'slow-fail.jsonl', mimeType: 'application/x-ndjson', buffer: Buffer.from(ndjson([fixture[0]])),
    });
    await page.waitForFunction(() => typeof globalThis.__rejectSlowRead === 'function');
    await loadFixture(page, fixture, { name: 'newer-valid.jsonl' });
    const newerFileState = await visibleFileState(page);
    assert.equal(newerFileState.filename, 'newer-valid.jsonl');
    assert.equal(newerFileState.diagnosticHidden, true);

    await page.evaluate(async () => {
      globalThis.__rejectSlowRead(new Error('Synthetic stale file read failure'));
      // Let the old read rejection and its finally block finish.
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    assert.deepEqual(await visibleFileState(page), newerFileState,
      'A superseded file read must not replace the current metadata, status, or diagnostics');
  });
});

test('a stale folder drop cannot replace a newer file selection', { timeout: 30_000 }, async () => {
  await withPage(async page => {
    await page.evaluate(content => {
      const oldFile = new File([content], 'older-dropped.jsonl', { type: 'application/x-ndjson' });
      let firstBatch = true;
      const directory = {
        name: 'older-folder', isDirectory: true, isFile: false,
        createReader() {
          return {
            readEntries(resolve) {
              if (firstBatch) {
                firstBatch = false;
                globalThis.__finishOldDrop = () => resolve([{
                  name: oldFile.name, isDirectory: false, isFile: true,
                  file(success) { success(oldFile); },
                }]);
              } else {
                resolve([]);
                globalThis.__oldEnumerationFinished = true;
              }
            },
          };
        },
      };
      const drop = new Event('drop', { bubbles: true, cancelable: true });
      Object.defineProperty(drop, 'dataTransfer', {
        value: { types: ['Files'], files: [], items: [{ webkitGetAsEntry: () => directory }] },
      });
      document.dispatchEvent(drop);
    }, ndjson([fixture[0]]));
    await page.waitForFunction(() => typeof globalThis.__finishOldDrop === 'function');
    await loadFixture(page, fixture, { name: 'newer-valid.jsonl' });
    const newerFileState = await visibleFileState(page);

    await page.evaluate(async () => {
      globalThis.__finishOldDrop();
      // Enumeration and File.text() both resolve asynchronously. Two frames allow
      // their continuations and the application's deferred parsing to complete.
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    assert.deepEqual(await visibleFileState(page), newerFileState,
      'An older directory enumeration must not reopen its file after a newer selection');
  });
});

test('keyboard activation preserves focus on the level card', { timeout: 30_000 }, async () => {
  await withPage(async page => {
    await loadFixture(page);
    const errors = page.locator('#stats [data-level="Error"]');
    await errors.focus();
    await page.keyboard.press('Enter');
    await expectCount(page, 2);
    assert.equal(await page.evaluate(() => document.activeElement.dataset.level), 'Error',
      'Filtering with Enter should leave keyboard focus on the activated level card');
    await page.keyboard.press('Space');
    await expectCount(page, 5);
    assert.equal(await page.evaluate(() => document.activeElement.dataset.level), 'Error',
      'Toggling with Space should also preserve focus');
  });
});

test('keyboard activation preserves focus on the selected file', { timeout: 30_000 }, async () => {
  const directory = path.join(temporaryDirectory, 'keyboard-folder');
  await fs.mkdir(directory);
  await fs.writeFile(path.join(directory, 'first.jsonl'), ndjson([fixture[0]]));
  await fs.writeFile(path.join(directory, 'second.jsonl'), ndjson([fixture[1], fixture[2]]));
  await withPage(async page => {
    await page.locator('#folder-input').setInputFiles(directory);
    await expectCount(page, 1);
    const first = page.locator('#file-list').getByRole('button').filter({ hasText: 'first.jsonl' });
    const firstPath = await first.getAttribute('title');
    await first.focus();
    await page.keyboard.press('Enter');
    await expectCount(page, 1);
    assert.equal(await page.evaluate(() => document.activeElement.title), firstPath,
      'Opening a cached file with Enter should leave focus on its file button');

    const second = page.locator('#file-list').getByRole('button').filter({ hasText: 'second.jsonl' });
    const secondPath = await second.getAttribute('title');
    await second.focus();
    await page.keyboard.press('Enter');
    await expectCount(page, 2);
    assert.equal(await page.evaluate(() => document.activeElement.title), secondPath,
      'Finishing an asynchronous read should leave focus on the selected file button');
  });
});
