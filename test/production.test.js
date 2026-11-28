import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { validateEnv } from '../src/config/env.config.js';
import { createApp } from '../src/app.js';
import { createLogger, closeLogger } from '../src/config/logger.js';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const valid = { UPLOAD_DIR: '../shipnow-data/test-uploads', NODE_ENV: 'production', PORT: '3000', MONGODB_URI: 'mongodb://localhost/test' };
const log = { http() {}, log() {} };

test('Health expone solo estado, entorno, uptime y timestamp, sin cache', async () => {
  const response = await request(createApp({ log, nodeEnv: 'production' })).get('/health').expect(200);
  assert.deepEqual(Object.keys(response.body).sort(), ['environment','status','timestamp','uptime']);
  assert.equal(response.body.environment, 'production');
  assert.equal(response.body.status, 'ok');
  assert.ok(Number.isInteger(response.body.uptime) && response.body.uptime >= 0);
  assert.ok(Number.isFinite(Date.parse(response.body.timestamp)));
  assert.equal(response.headers['cache-control'], 'no-store');
});

test('Producción bloquea mocks/logger aunque los flags estén habilitados, y mantiene Swagger', async () => {
  const api = request(createApp({ log, nodeEnv: 'production', mocksEnabled: true,
    loggerTestEnabled: true, mockService: { users() { assert.fail('No debe ejecutarse'); } } }));
  await api.get('/api/mocks/users').expect(404);
  await api.post('/api/mocks/seed').expect(404);
  await api.get('/api/logger-test').expect(404);
  await api.get('/api/docs/').expect(200);
  const { body: spec } = await api.get('/api/docs.json').expect(200);
  assert.equal(spec.paths['/api/mocks/users'], undefined);
  assert.equal(spec.paths['/api/logger-test'], undefined);
  assert.ok(spec.paths['/api/uploads/validate']);
});

test('LOG_LEVEL y LOG_FILE_ENABLED se validan y llegan al logger', async () => {
  for (const LOG_LEVEL of ['verbose', '', 'INFO']) assert.throws(() => validateEnv({ ...valid, LOG_LEVEL }), /LOG_LEVEL/);
  assert.throws(() => validateEnv({ ...valid, LOG_FILE_ENABLED: 'yes' }), /LOG_FILE_ENABLED/);
  const config = validateEnv({ ...valid, LOG_LEVEL: 'warning' });
  assert.equal(config.logging.fileEnabled, true);
  assert.equal(config.logging.consoleEnabled, false);
  const directory = await mkdtemp(join(tmpdir(), 'shipnow-combined-'));
  try {
    const instance = createLogger({ ...config.logging, logDir: directory });
    assert.equal(instance.transports.length, 2);
    assert.equal(instance.transports[1].level, 'warning');
    assert.equal(instance.isLevelEnabled('info'), false);
    instance.info('info-omitido'); instance.warning('actividad'); instance.error('fallo');
    await closeLogger(instance);
    const combined = await readFile(join(directory, 'combined.log'), 'utf8');
    assert.match(combined, /actividad/); assert.match(combined, /fallo/); assert.doesNotMatch(combined, /info-omitido/);
    const errors = await readFile(join(directory, 'error.log'), 'utf8');
    assert.match(errors, /fallo/); assert.doesNotMatch(errors, /actividad/);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
