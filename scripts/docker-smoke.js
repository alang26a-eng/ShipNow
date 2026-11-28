import assert from 'node:assert/strict';
import { setTimeout } from 'node:timers/promises';

const base = process.argv[2] ?? 'http://127.0.0.1:3100';
let ready = false;
for (let attempt = 0; attempt < 45; attempt++) {
  try { ready = (await fetch(base + '/health', { signal: AbortSignal.timeout(2000) })).ok; }
  catch { /* El servidor espera a MongoDB y a sus índices. */ }
  if (ready) break;
  await setTimeout(1000);
}
assert.ok(ready, 'La API del contenedor no quedó disponible');
async function json(path, status = 200, body) {
  const response = await fetch(base + path, { signal: AbortSignal.timeout(5000),
    ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
  assert.equal(response.status, status, path);
  return response.json();
}
const health = await json('/health');
assert.deepEqual(Object.keys(health).sort(), ['environment','status','timestamp','uptime']);
assert.equal(health.environment, 'production');
assert.equal(health.status, 'ok');
assert.ok(health.uptime >= 0 && Number.isFinite(Date.parse(health.timestamp)));
assert.match(await (await fetch(base + '/api/docs/')).text(), /swagger-ui/);
assert.equal((await fetch(base + '/api/docs/swagger-ui.css')).status, 200);
const spec = await json('/api/docs.json');
assert.equal(spec.paths['/api/mocks/users'], undefined);
assert.equal(spec.paths['/api/logger-test'], undefined);
for (const path of ['/api/mocks/users','/api/logger-test']) assert.equal((await json(path, 404)).error.code, 'ROUTE_NOT_FOUND');
const user = (await json('/api/users', 201, { name: 'Container test', email: 'docker@example.test' })).data;
const list = await json('/api/users?limit=1');
assert.equal(list.data[0]._id, user._id);
assert.equal((await json('/api/users?limit=101', 400)).error.code, 'VALIDATION_ERROR');
const order = (await json('/api/orders', 201, { user: user._id, description: 'Docker box', pickupAddress: 'A', deliveryAddress: 'B', weightKg: 1 })).data;
await json('/api/deliveries', 201, { order: order._id });
assert.equal((await json('/api/orders?status=PENDING&limit=1')).data.length, 1);
assert.equal((await json('/api/deliveries?limit=1')).data.length, 1);
assert.equal((await json('/api/shipments/' + order._id + '/tracking')).data.shipmentId, order._id);
const form = new FormData();
form.append('file', new Blob(['%PDF-1.7\n%%EOF'], { type: 'application/pdf' }), 'sample.pdf');
const uploaded = await fetch(base + '/api/uploads/validate', { method: 'POST', body: form });
assert.equal(uploaded.status, 200);
assert.equal((await uploaded.json()).data.stored, false);
const persistent = new FormData();
persistent.append('file', new Blob(['%PDF-1.7\n%%EOF'], { type: 'application/pdf' }), 'proof.pdf');
const root = '/api/shipments/' + order._id + '/proofs';
const saved = await fetch(base + root, { method: 'POST', body: persistent });
assert.equal(saved.status, 201);
const file = (await saved.json()).data;
assert.equal(file.ownerId, order._id);
assert.equal(file.storageKey, undefined);
assert.equal((await json(root)).data[0]._id, file._id);
const downloaded = await fetch(base + root + '/' + file._id + '/content');
assert.equal(downloaded.status, 200);
assert.equal(await downloaded.text(), '%PDF-1.7\n%%EOF');
console.log('Docker: health, Swagger, envíos/tracking, paginación, documentos persistidos y bloqueo de endpoints internos verificados en ' + base);
