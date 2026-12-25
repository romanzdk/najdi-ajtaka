import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';

const env = { TURNSTILE_SECRET: 's', GITHUB_TOKEN: 't' };
const ORIGIN = 'https://romanzdk.github.io';
const form = {
  name: 'Jan Novák', city: 'Mnichovice', phone: '777 123 456', services: ['pocitac'], visits: true,
  consentPublish: true, consentProcessing: true, turnstileToken: 'tok',
};
const post = (body, origin = ORIGIN) => new Request('https://w.example/prihlaska', {
  method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});

let calls;
const reply = (status, body) => new Response(JSON.stringify(body), { status });
beforeEach(() => {
  calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    if (String(url).includes('turnstile')) return reply(200, { success: init.body.get('response') === 'tok' });
    if (String(url).includes('nominatim')) return reply(200, [{ lat: '49.936', lon: '14.709', display_name: 'Mnichovice' }]);
    if (String(url).includes('api.github.com')) return reply(201, { number: 1 });
    throw new Error(String(url));
  };
});

test('valid application creates a private issue', async () => {
  const res = await worker.fetch(post(form), env);
  assert.equal(res.status, 200);
  const gh = calls.find((c) => c.url.includes('api.github.com') && c.init.method === 'POST');
  assert.ok(gh.url.endsWith('/repos/romanzdk/najdi-ajtaka-prihlasky/issues'));
  assert.equal(gh.init.headers.Authorization, 'Bearer t');
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), ORIGIN);
});

test('foreign origin gets 404 and nothing is called', async () => {
  const res = await worker.fetch(post(form, 'https://evil.example'), env);
  assert.equal(res.status, 404);
  assert.equal(calls.length, 0);
});

test('honeypot pretends success without creating an issue', async () => {
  const res = await worker.fetch(post({ ...form, website: 'spam' }), env);
  assert.equal(res.status, 200);
  assert.equal(calls.length, 0);
});

test('failed turnstile is rejected', async () => {
  const res = await worker.fetch(post({ ...form, turnstileToken: 'bad' }), env);
  assert.equal(res.status, 403);
  assert.ok(!calls.some((c) => c.url.includes('api.github.com')));
});

test('validation errors come back as 422 with Czech messages', async () => {
  const res = await worker.fetch(post({ ...form, phone: '909123456' }), env);
  assert.equal(res.status, 422);
  assert.match((await res.json()).errors[0], /Telefon/);
});

test('GitHub failure gives friendly 502', async () => {
  const orig = globalThis.fetch;
  globalThis.fetch = async (url, init) => (String(url).includes('api.github.com') ? reply(500, {}) : orig(url, init));
  const res = await worker.fetch(post(form), env);
  assert.equal(res.status, 502);
});

test('CORS preflight answers 204 without body', async () => {
  const res = await worker.fetch(new Request('https://w.example/prihlaska', { method: 'OPTIONS', headers: { Origin: ORIGIN } }), env);
  assert.equal(res.status, 204);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), ORIGIN);
});

test('identical application sent again within an hour is not created twice', async () => {
  const issues = [];
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('turnstile')) return reply(200, { success: true });
    if (String(url).includes('nominatim')) return reply(200, [{ lat: '49.936', lon: '14.709', display_name: 'Mnichovice' }]);
    if (init?.method === 'POST') {
      const b = JSON.parse(init.body);
      issues.push({ ...b, created_at: new Date().toISOString() });
      return reply(201, { number: issues.length });
    }
    return reply(200, issues);
  };
  assert.equal((await worker.fetch(post(form), env)).status, 200);
  const second = await worker.fetch(post(form), env);
  assert.equal(second.status, 200);
  assert.equal((await second.json()).ok, true);
  assert.equal(issues.length, 1);
  await worker.fetch(post({ ...form, note: 'Oprava poznámky' }), env);
  assert.equal(issues.length, 2);
});

test('JSON that is not an object gets 400 instead of crashing', async () => {
  for (const body of [null, 1, 'x', []]) {
    const res = await worker.fetch(post(body), env);
    assert.equal(res.status, 400);
  }
  assert.equal(calls.length, 0);
});

test('oversized request is refused by its declared length', async () => {
  const req = post(form);
  req.headers.set('Content-Length', '5000000');
  const res = await worker.fetch(req, env);
  assert.equal(res.status, 413);
  assert.equal(req.bodyUsed, false);
});
