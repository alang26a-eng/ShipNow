import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { createUserService } from '../src/services/user.service.js';
import { createShippingService } from '../src/services/shipping.service.js';
import users from '../src/repositories/user.repository.js';
import orders from '../src/repositories/order.repository.js';
import deliveries from '../src/repositories/delivery.repository.js';
import User from '../src/models/user.model.js';
import Order from '../src/models/order.model.js';
import Delivery from '../src/models/delivery.model.js';
const log = { http() {}, log() {}, info() {} };

test('Colecciones de 125 registros: paginación HTTP real, límites y filtros con índices', { timeout: 180000 }, async () => {
  const db = await MongoMemoryServer.create({ binary: { version: '7.0.24' } });
  try {
    await mongoose.connect(db.getUri('performance_test'));
    await Promise.all(Object.values(mongoose.models).map(model => model.init()));
    const clients = await User.insertMany(Array.from({ length: 125 }, (_, i) => ({ name: 'Cliente ' + i, email: `client${i}@example.test` })));
    const parcels = await Order.insertMany(clients.map((client, i) => ({ user: client._id, description: 'Caja',
      pickupAddress: 'A 123', deliveryAddress: 'B 456', weightKg: 1, status: i < 25 ? 'CANCELLED' : 'PENDING' })));
    await Delivery.insertMany(parcels.map(parcel => ({ order: parcel._id, status: parcel.status })));
    const api = request(createApp({ log, nodeEnv: 'test', userService: createUserService(users, { log }),
      orderService: createShippingService('order', orders, { users }),
      deliveryService: createShippingService('delivery', deliveries, { users, orders }) }));
    for (const resource of ['users','orders','deliveries']) {
      const first = (await api.get('/api/' + resource).expect(200)).body.data;
      const second = (await api.get('/api/' + resource + '?page=2&limit=20').expect(200)).body.data;
      assert.equal(first.length, 20);
      assert.equal(second.length, 20);
      assert.equal(new Set([...first, ...second].map(row => row._id)).size, 40);
      assert.equal((await api.get('/api/' + resource + '?limit=100').expect(200)).body.data.length, 100);
      assert.equal((await api.get('/api/' + resource + '?page=2&limit=100').expect(200)).body.data.length, 25);
      for (const query of ['limit=101','limit=0','limit=-1','page=0','limit=10&limit=20','page=100001'])
        await api.get('/api/' + resource + '?' + query).expect(400);
    }
    for (const [resource, model] of [['orders',Order], ['deliveries',Delivery]]) {
      const filtered = (await api.get('/api/' + resource + '?status=CANCELLED&limit=100').expect(200)).body.data;
      assert.equal(filtered.length, 25);
      assert.ok(filtered.every(row => row.status === 'CANCELLED'));
      const plan = await model.find({ deletedAt: null, status: 'CANCELLED' }).sort({ _id: 1 }).limit(20).explain('executionStats');
      assert.equal(plan.executionStats.nReturned, 20);
      assert.ok(plan.executionStats.totalDocsExamined <= 25);
      assert.match(JSON.stringify(plan.queryPlanner.winningPlan), /IXSCAN/);
    }
    await api.post('/api/orders').send({ user: String(clients[0]._id), description: 'Caja', pickupAddress: 'A',
      deliveryAddress: 'B', weightKg: 1, items: Array.from({ length: 101 }, () => ({ description: 'Libro', quantity: 1 })) }).expect(400);
    assert.equal(await Order.countDocuments(), 125);
  } finally { await mongoose.disconnect(); await db.stop(); }
});
