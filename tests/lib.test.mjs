import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { distanceKm, sortByDistance, filterByServices, formatDistance, geocodeQueryUrl, SERVICES, INITIAL_LIMIT, PAGE_STEP, moreButtonLabel, countContactClick, isFar } from '../lib.js';

const praha = { lat: 50.0755, lon: 14.4378 };
const brno = { lat: 49.1951, lon: 16.6068 };
const helpers = [
  { id: 'a', name: 'A', city: 'Brno', ...brno, services: ['pocitac'], visits: true },
  { id: 'b', name: 'B', city: 'Praha', ...praha, services: ['tiskarna', 'telefon'], visits: false },
  { id: 'c', name: 'C', city: 'Ostrava', lat: 49.8209, lon: 18.2625, services: ['internet'], visits: true },
];

test('distanceKm Praha–Brno is about 185 km', () => {
  assert.ok(Math.abs(distanceKm(praha, brno) - 185) <= 2);
});

test('sortByDistance keeps all helpers, nearest first, without mutating input', () => {
  const sorted = sortByDistance(helpers, praha);
  assert.deepEqual(sorted.map(h => h.id), ['b', 'a', 'c']);
  assert.equal(sorted.length, 3);
  assert.ok(sorted[2].distanceKm > 250);
  assert.equal(helpers[0].id, 'a');
  assert.equal(helpers[0].distanceKm, undefined);
});

test('filterByServices: empty = all, otherwise any match', () => {
  assert.equal(filterByServices(helpers, []).length, 3);
  assert.deepEqual(filterByServices(helpers, ['tiskarna']).map(h => h.id), ['b']);
  assert.deepEqual(filterByServices(helpers, ['tiskarna', 'internet']).map(h => h.id), ['b', 'c']);
});

test('formatDistance', () => {
  assert.equal(formatDistance(0.4), 'méně než 1 km');
  assert.equal(formatDistance(2.34), '2,3 km');
});

test('geocodeQueryUrl limits to CZ and encodes query', () => {
  const url = geocodeQueryUrl('Brno Líšeň');
  assert.ok(url.startsWith('https://nominatim.openstreetmap.org/search?'));
  assert.ok(url.includes('countrycodes=cz'));
  assert.ok(url.includes('q=Brno%20L%C3%AD%C5%A1e%C5%88'));
});

test('SERVICES has the five categories', () => {
  assert.deepEqual(Object.keys(SERVICES), ['pocitac', 'telefon', 'internet', 'tiskarna', 'ostatni']);
});

test('formatPhone groups digits for readability', async () => {
  const { formatPhone } = await import('../lib.js');
  assert.equal(formatPhone('+420777000002'), '+420 777 000 002');
  assert.equal(formatPhone('777123456'), '777 123 456');
  assert.equal(formatPhone('12345'), '12345');
});

test('initials takes first letters of first two words, skipping dashes', async () => {
  const { initials } = await import('../lib.js');
  assert.equal(initials('Jan Novák'), 'JN');
  assert.equal(initials('Ukázka – Petra Svobodová'), 'UP');
  assert.equal(initials('šimon'), 'Š');
  assert.equal(initials('<b>'), '?');
});

test('moreButtonLabel handles Czech plurals and steps', () => {
  assert.equal(INITIAL_LIMIT, 5);
  assert.equal(PAGE_STEP, 10);
  assert.equal(moreButtonLabel(0), '');
  assert.equal(moreButtonLabel(-3), '');
  assert.equal(moreButtonLabel(42), 'Zobrazit dalších 10');
  assert.equal(moreButtonLabel(11), 'Zobrazit dalších 10');
  assert.equal(moreButtonLabel(10), 'Zobrazit zbývajících 10');
  assert.equal(moreButtonLabel(5), 'Zobrazit zbývajících 5');
  assert.equal(moreButtonLabel(4), 'Zobrazit zbývající 4');
  assert.equal(moreButtonLabel(2), 'Zobrazit zbývající 2');
  assert.equal(moreButtonLabel(1), 'Zobrazit posledního ajťáka');
  assert.equal(moreButtonLabel(5, 1), 'Zobrazit dalšího ajťáka');
  assert.equal(moreButtonLabel(5, 3), 'Zobrazit další 3');
});

test('FAQPage JSON-LD matches visible FAQ details on index.html and pridat-se.html', () => {
  const strip = (s) => s.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  for (const file of ['index.html', 'pridat-se.html']) {
    const html = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    const ldScripts = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
      .map((m) => JSON.parse(m[1]));
    const faqLd = ldScripts.find((o) => o['@type'] === 'FAQPage');
    assert.ok(faqLd, `${file} should contain FAQPage JSON-LD`);
    const details = [...html.matchAll(/<details>\s*<summary[^>]*>([\s\S]*?)<\/summary>\s*<p>([\s\S]*?)<\/p>\s*<\/details>/g)]
      .map((m) => ({ q: strip(m[1]), a: strip(m[2]) }));
    assert.equal(faqLd.mainEntity.length, details.length, `${file} FAQ count mismatch`);
    for (let i = 0; i < details.length; i++) {
      assert.equal(faqLd.mainEntity[i].name, details[i].q, `${file} question ${i} mismatch`);
      assert.equal(faqLd.mainEntity[i].acceptedAnswer.text, details[i].a, `${file} answer ${i} mismatch`);
    }
  }
});

test('countContactClick sends one anonymous event per contact type', () => {
  const calls = [];
  const gc = { count: (vars) => calls.push(vars) };
  for (const kind of ['phone', 'email', 'web']) countContactClick(kind, gc);
  assert.deepEqual(calls, [
    { path: 'klik-telefon', title: 'Kliknutí na Zavolat', event: true },
    { path: 'klik-email', title: 'Kliknutí na e-mail', event: true },
    { path: 'klik-web', title: 'Kliknutí na web', event: true },
  ]);
});

test('countContactClick does nothing when GoatCounter is not loaded', () => {
  assert.doesNotThrow(() => countContactClick('phone', undefined));
  assert.doesNotThrow(() => countContactClick('phone', {}));
});

test('isFar is true only for a known nearest helper over 30 km away', () => {
  assert.equal(isFar({ distanceKm: 30.1 }), true);
  assert.equal(isFar({ distanceKm: 30 }), false);
  assert.equal(isFar({}), false);
  assert.equal(isFar(undefined), false);
});
