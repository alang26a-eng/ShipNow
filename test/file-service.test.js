import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createUploadService } from '../src/services/upload.service.js';
import { createFileStorage } from '../src/repositories/file-storage.repository.js';
import { AppError } from '../src/utils/app-error.js';

test('Si falla MongoDB al asociar metadatos, revierte el archivo copiado al almacenamiento', async () => {
  const root = await mkdtemp(join(tmpdir(), 'shipnow-file-rollback-'));
  try {
    const storage = createFileStorage(join(root, 'stored'));
    await storage.initialize();
    const path = join(root, 'staging.pdf');
    const bytes = Buffer.from('%PDF-1.7\n%%EOF');
    await writeFile(path, bytes);
    const failure = new AppError('DATABASE_UNAVAILABLE');
    const service = createUploadService({ storage,
      files: { create: async () => { throw failure; } },
      owners: { User: { findById: async () => ({ _id: '507f1f77bcf86cd799439011' }) } },
      log: { info() {}, error() {} } });
    await assert.rejects(service.create('User', '507f1f77bcf86cd799439011', {
      path, size: bytes.length, mimetype: 'application/pdf', originalname: 'documento.pdf'
    }), error => error === failure);
    assert.deepEqual(await readdir(join(root, 'stored')), []);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('Un archivo ajeno se rechaza antes de abrir o borrar contenido del almacenamiento', async () => {
  const service = createUploadService({ files: { find: async () => null },
    owners: { User: { findById: async () => ({}) } },
    storage: { read() { assert.fail('No abrir'); }, remove() { assert.fail('No borrar'); } }, log: {} });
  for (const action of ['download','remove']) await assert.rejects(
    service[action]('User', '507f1f77bcf86cd799439011', '507f1f77bcf86cd799439012'), error => error.code === 'FILE_NOT_FOUND');
});
