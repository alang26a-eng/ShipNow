import assert from 'node:assert/strict';
import { setTimeout } from 'node:timers/promises';
const base = 'http://127.0.0.1:3100';
let ready = false;
for (let attempt = 0; attempt < 45; attempt++) {
  try { ready = (await fetch(base + '/health', { signal: AbortSignal.timeout(2000) })).ok; }
  catch { /* Reinicio controlado en el job Docker. */ }
  if (ready) break;
  await setTimeout(1000);
}
assert.ok(ready);
const shipments = await (await fetch(base + '/api/shipments?limit=1')).json();
assert.equal(shipments.data.length, 1);
const root = '/api/shipments/' + shipments.data[0]._id + '/proofs';
const files = await (await fetch(base + root)).json();
assert.equal(files.data.length, 1);
const response = await fetch(base + root + '/' + files.data[0]._id + '/content');
assert.equal(response.status, 200);
assert.equal(await response.text(), '%PDF-1.7\n%%EOF');
console.log('MongoDB, metadatos y contenido del volumen conservados después del reinicio.');
