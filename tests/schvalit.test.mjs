import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/schvalit.mjs', import.meta.url));
const card = { id: 'x', name: 'Jan Novák', city: 'Mnichovice', lat: 49.936, lon: 14.709, phone: '+420777123456', email: 'jan@example.cz', services: ['pocitac'], visits: true };

function publish(data, helper) {
  const dir = mkdtempSync(join(tmpdir(), 'schvalit-'));
  const file = join(dir, 'data.json');
  try {
    writeFileSync(file, JSON.stringify(data));
    execFileSync('node', [script, file], { env: { ...process.env, ISSUE_BODY: `\`\`\`\`json\n${JSON.stringify(helper)}\n\`\`\`\`` } });
    return JSON.parse(readFileSync(file, 'utf8'));
  } finally {
    rmSync(dir, { recursive: true });
  }
}

test('approved correction replaces the card even when the kept contact is written differently', () => {
  const byPhone = { ...card, id: 'p-new', phone: '777123456', email: 'novy@example.cz' };
  assert.deepEqual(publish([card], byPhone), [{ ...byPhone, id: 'x' }]);
  const byEmail = { ...card, id: 'p-new', phone: '602000000', email: 'Jan@Example.cz' };
  assert.deepEqual(publish([card], byEmail), [{ ...byEmail, id: 'x' }]);
});

test('namesake with other contacts gets their own card', () => {
  assert.equal(publish([card], { ...card, id: 'p-new', phone: '602000000', email: 'jiny@example.cz' }).length, 2);
});
