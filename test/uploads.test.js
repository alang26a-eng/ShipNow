import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import express from 'express';
import request from 'supertest';
import { createUploadHandler } from '../src/middlewares/upload.js';
import { inspectUpload } from '../src/services/upload.service.js';
import { createErrorHandler } from '../src/middlewares/error-handler.js';
import { UPLOAD_LIMITS } from '../src/config/uploads.js';
const log = { log() {} };
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jz1kAAAAASUVORK5CYII=', 'base64');

function app(root, inspect = inspectUpload, options = {}) {
  const api = express();
  api.post('/upload', createUploadHandler(inspect, { temporaryRoot: root, ...options }));
  api.post('/other-upload', createUploadHandler(inspectUpload, { temporaryRoot: root, ...options }));
  api.use(createErrorHandler(log));
  return request(api);
}

test('Multer: acepta PNG/JPEG/PDF, calcula huella y elimina los temporales antes de responder', async () => {
  const root = await mkdtemp(join(tmpdir(), 'shipnow-upload-test-'));
  try {
    const api = app(root);
    for (const [buffer, filename, contentType] of [[png, 'image.png', 'image/png'],
      [Buffer.from([255,216,255,224,0,16,74,70]), 'image.jpg', 'image/jpeg'],
      [Buffer.from('%PDF-1.7\n%%EOF'), 'document.pdf', 'application/pdf']]) {
      const { body } = await api.post('/upload').attach('file', buffer, { filename, contentType }).expect(200);
      assert.deepEqual(body.data, { contentType, size: buffer.length,
        sha256: createHash('sha256').update(buffer).digest('hex'), stored: false });
      assert.deepEqual(await readdir(root), []);
    }
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('Multer: tamaño, MIME, extensión, firma, múltiples archivos y campos inválidos están controlados', async () => {
  const root = await mkdtemp(join(tmpdir(), 'shipnow-upload-test-'));
  try {
    const api = app(root);
    const cases = [
      [() => api.post('/upload').attach('file', Buffer.alloc(UPLOAD_LIMITS.maxBytes + 1), { filename: 'big.png', contentType: 'image/png' }), 413, 'UPLOAD_TOO_LARGE'],
      [() => api.post('/upload').attach('file', png, { filename: 'image.exe', contentType: 'image/png' }), 415, 'UPLOAD_TYPE_NOT_ALLOWED'],
      [() => api.post('/upload').attach('file', png, { filename: 'image.png', contentType: 'text/plain' }), 415, 'UPLOAD_TYPE_NOT_ALLOWED'],
      [() => api.post('/upload').attach('file', Buffer.from('fake'), { filename: 'image.png', contentType: 'image/png' }), 415, 'UPLOAD_TYPE_NOT_ALLOWED'],
      [() => api.post('/upload').attach('other', png, 'a.png'), 400, 'UPLOAD_INVALID'],
      [() => api.post('/upload').attach('file', png, 'a.png').attach('file', png, 'b.png'), 400, 'UPLOAD_INVALID'],
      [() => api.post('/upload').field('extra', 'no').attach('file', png, 'a.png'), 400, 'UPLOAD_INVALID'],
      [() => api.post('/upload').send({}), 400, 'UPLOAD_INVALID'],
      [() => api.post('/upload').set('Content-Type', 'multipart/form-data; boundary=broken').send('--broken\r\n'), 400, 'UPLOAD_INVALID']
    ];
    for (const [pending, status, code] of cases) {
      const response = await pending().expect(status);
      assert.equal(response.body.error.code, code);
      assert.deepEqual(await readdir(root), []);
      assert.ok(!JSON.stringify(response.body).includes(root));
    }
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('Multer: limita concurrencia, libera el cupo ante error y limpia fallos del procesamiento', async () => {
  const root = await mkdtemp(join(tmpdir(), 'shipnow-upload-test-'));
  let release, entered;
  const started = new Promise(resolve => { entered = resolve; });
  const gate = new Promise(resolve => { release = resolve; });
  let calls = 0;
  const api = app(root, async file => {
    calls++;
    if (calls === 1) { entered(); await gate; throw new Error('private-storage-detail'); }
    return inspectUpload(file);
  }, { maxConcurrent: 1 });
  try {
    const first = api.post('/upload').attach('file', png, 'a.png').then(response => response);
    await started;
    const busy = await api.post('/other-upload').attach('file', png, 'b.png').expect(503);
    assert.equal(busy.body.error.code, 'UPLOAD_BUSY');
    release();
    const failed = await first;
    assert.equal(failed.status, 500);
    assert.equal(failed.body.error.code, 'INTERNAL_ERROR');
    assert.ok(!JSON.stringify(failed.body).includes('private-storage-detail'));
    assert.deepEqual(await readdir(root), []);
    await api.post('/upload').attach('file', png, 'c.png').expect(200);
    assert.deepEqual(await readdir(root), []);
  } finally { release(); await rm(root, { recursive: true, force: true }); }
});
