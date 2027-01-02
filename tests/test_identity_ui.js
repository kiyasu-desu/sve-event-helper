// Built-shell and Service Worker contract tests.
// Full behavioral UI contracts are tested via Vitest under frontend/tests/.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('built index.html includes M21 repository metadata, FOUC theme guard, SPA mount, and PWA wiring', () => {
  const html = fs.readFileSync('app/client/ui/index.html', 'utf8');
  assert.match(html, /<meta\s+name="sve-repository"\s+content="https:\/\/github\.com\/kiyasu-desu\/sve-event-helper">/);
  assert.match(html, /<meta\s+name="color-scheme"\s+content="light dark">/);
  assert.match(html, /sve\.color_scheme\.v1/);
  assert.match(html, /sve\.accent\.v1/);
  assert.match(html, /<div\s+id="app"><\/div>/);
  assert.match(html, /<link\s+rel="manifest"\s+href="\.\/manifest\.json">/);
  assert.match(html, /serviceWorker\.register\('\.\/sw\.js'/);
});

test('PWA API requests always use the network and shell caches core routes', () => {
  const sw = fs.readFileSync('app/client/ui/sw.js', 'utf8');
  const handlers = {};
  const fetches = [];
  const cached = [];
  const context = vm.createContext({
    URL,
    Response,
    Request: function Request(url, init) {
      this.url = url;
      this.init = init;
    },
    location: { origin: 'https://example.com' },
    self: {
      location: { origin: 'https://example.com' },
      registration: { scope: 'https://example.com/sve/' },
      skipWaiting() {},
      clients: { claim() {} },
      addEventListener(type, fn) {
        handlers[type] = fn;
      },
    },
    caches: {
      async open() {
        return {
          async add(req) {
            cached.push(req.url);
          },
          async match() {
            return null;
          },
          async put() {},
        };
      },
      async keys() {
        return [];
      },
      async delete() {},
    },
    fetch(req) {
      fetches.push(req.url);
      return Promise.resolve(new Response('ok'));
    },
  });
  vm.runInContext(sw, context);

  // Install caches shell routes including legacy ./subs.html
  let installPromise;
  handlers.install({ waitUntil(p) { installPromise = p; } });
  return installPromise.then(async () => {
    assert.ok(cached.includes('./'));
    assert.ok(cached.includes('./index.html'));
    assert.ok(cached.includes('./subs'));
    assert.ok(cached.includes('./subs.html'));
    assert.ok(cached.includes('./settings'));

    let apiResp;
    handlers.fetch({
      request: { method: 'GET', mode: 'cors', url: 'https://example.com/sve/api/state' },
      respondWith(p) { apiResp = p; },
    });
    await apiResp;
    assert.deepEqual(fetches, ['https://example.com/sve/api/state']);
  });
});

test('PWA activation retires old shells', async () => {
  const sw = fs.readFileSync('app/client/ui/sw.js', 'utf8');
  const deleted = [];
  const handlers = {};
  const context = vm.createContext({
    URL,
    self: {
      location: { origin: 'https://example.com' },
      registration: { scope: 'https://example.com/' },
      skipWaiting() {},
      clients: { claim() {} },
      addEventListener(type, fn) { handlers[type] = fn; },
    },
    caches: {
      async keys() {
        return ['sve-v31-makeup-checkin-enroll-shell', 'sve-v32-flclash-ui-shell'];
      },
      async delete(k) {
        deleted.push(k);
      },
    },
  });
  vm.runInContext(sw, context);
  let actPromise;
  handlers.activate({ waitUntil(p) { actPromise = p; } });
  await actPromise;
  assert.deepEqual(deleted, ['sve-v31-makeup-checkin-enroll-shell']);
});
