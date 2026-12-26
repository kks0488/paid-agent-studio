import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../app/page.js', import.meta.url), 'utf8');
const client = page.slice(page.indexOf('const RECEIPTS ='), page.indexOf('async function downloadFile'));
const sample = { id: 'sample', status: 'quoted', createdAt: '2026-01-01', jobToken: 'first' };

function browser() {
  let stored = JSON.stringify([sample]);
  const localStorage = { getItem: () => stored, setItem: (_, data) => { stored = data; } };
  // The response is deliberately older than any change made before the awaiting caller resumes.
  const fetch = async () => ({ ok: true, json: async () => ({ orders: [sample] }) });
  return vm.runInNewContext(client + '\n({ ledger, remember, savedJobs })', { localStorage, fetch });
}

test('a pending ledger refresh cannot undo a delivery saved in another tab', async () => {
  const app = browser();
  const pending = app.ledger();
  app.remember({ ...sample, status: 'delivered', jobToken: 'second' });
  const { orders } = await pending;
  assert.equal(app.savedJobs()[0].status, 'delivered');
  assert.equal(orders.length, 1);
  assert.equal(orders[0].status, 'delivered');
});

test('new quotes survive a refresh, unchanged rejected receipts are removed', async () => {
  const app = browser();
  app.remember({ ...sample, id: 'rejected', jobToken: 'invalid' });
  const pending = app.ledger();
  app.remember({ ...sample, id: 'added', jobToken: 'another' });
  await pending;
  assert.deepEqual(Array.from(app.savedJobs(), job => job.id).sort(), ['added', 'sample']);
});
