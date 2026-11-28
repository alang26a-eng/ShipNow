import { expect } from 'chai';
import { describe, it } from 'mocha';
import mongoose from 'mongoose';
import { api, absentId, createUser, createOrder, expectApiError, createTestApi } from './support/fixtures.js';
import { UPLOAD_LIMITS } from '../src/config/uploads.js';

const pdf = Buffer.from('%PDF-1.7\n%%EOF');
const attach = (call, buffer = pdf, filename = 'documento.pdf', contentType = 'application/pdf') =>
  call.attach('file', buffer, { filename, contentType });

describe('Documentos y comprobantes persistidos', () => {
  it('asocia, lista, descarga y elimina un documento de usuario con metadatos reales en MongoDB', async () => {
    const user = await createUser();
    const root = '/api/users/' + user._id + '/documents';
    const { body } = await attach(api.post(root)).expect(201);
    const file = body.data;
    expect(file).to.include({ ownerType: 'User', ownerId: user._id, category: 'DOCUMENT', size: pdf.length, contentType: 'application/pdf' });
    expect(file.sha256).to.match(/^[a-f0-9]{64}$/);
    expect(file).not.to.have.property('storageKey');
    expect(file).not.to.have.property('path');
    const persisted = await mongoose.model('File').findById(file._id).select('+storageKey').lean();
    expect(persisted.ownerId.toString()).to.equal(user._id);
    expect(persisted.storageKey).to.match(/^[a-f0-9-]{36}\.bin$/);
    expect((await api.get(root + '?limit=1').expect(200)).body.data).to.deep.equal([file]);
    const download = await api.get(root + '/' + file._id + '/content').expect(200).expect('Content-Type', /application\/pdf/);
    expect(download.body).to.deep.equal(pdf);
    expect(download.headers['content-disposition']).to.include('attachment');
    await api.delete(root + '/' + file._id).expect(204);
    expect(await mongoose.model('File').countDocuments()).to.equal(0);
    await expectApiError(api.get(root + '/' + file._id + '/content'), 404, 'FILE_NOT_FOUND');
  });

  it('asocia comprobantes a envíos/pedidos y entregas sin exponer colecciones completas', async () => {
    const order = await createOrder();
    const delivery = (await api.post('/api/deliveries').send({ order: order._id }).expect(201)).body.data;
    for (const [resource, id, ownerType] of [['orders', order._id, 'Order'], ['deliveries', delivery._id, 'Delivery']]) {
      const root = '/api/' + resource + '/' + id + '/proofs';
      const saved = (await attach(api.post(root)).expect(201)).body.data;
      expect(saved).to.include({ ownerType, ownerId: id, category: 'PROOF' });
      expect((await api.get(root).expect(200)).body.data).to.have.length(1);
      await api.get(root + '?limit=101').expect(400);
    }
    expect((await api.get('/api/shipments/' + order._id + '/proofs').expect(200)).body.data).to.have.length(1);
  });

  it('no permite leer o borrar el archivo mediante otro propietario', async () => {
    const first = await createUser();
    const second = await createUser({ email: 'otro@example.test' });
    const file = (await attach(api.post('/api/users/' + first._id + '/documents')).expect(201)).body.data;
    const wrong = '/api/users/' + second._id + '/documents/' + file._id;
    await expectApiError(api.get(wrong + '/content'), 404, 'FILE_NOT_FOUND');
    await expectApiError(api.delete(wrong), 404, 'FILE_NOT_FOUND');
  });

  it('rechaza archivos requeridos, tipos/firma inválidos, tamaño y campos extra sin guardar metadatos', async () => {
    const root = '/api/users/' + (await createUser())._id + '/documents';
    await expectApiError(api.post(root).set('Content-Type', 'multipart/form-data; boundary=none').send('--none--\r\n'), 400, 'FILE_REQUIRED');
    await expectApiError(attach(api.post(root), Buffer.alloc(0)), 400, 'FILE_REQUIRED');
    await expectApiError(attach(api.post(root), Buffer.from('fake')), 415, 'UPLOAD_TYPE_NOT_ALLOWED');
    await expectApiError(attach(api.post(root), pdf, 'fake.exe'), 415, 'UPLOAD_TYPE_NOT_ALLOWED');
    await expectApiError(attach(api.post(root), pdf, 'fake.pdf', 'text/plain'), 415, 'UPLOAD_TYPE_NOT_ALLOWED');
    await expectApiError(attach(api.post(root), Buffer.alloc(UPLOAD_LIMITS.maxBytes + 1)), 413, 'UPLOAD_TOO_LARGE');
    await expectApiError(attach(api.post(root)).field('extra', 'no'), 400, 'UPLOAD_INVALID');
    expect(await mongoose.model('File').countDocuments()).to.equal(0);
  });

  it('valida la entidad asociada y controla una falla del almacenamiento', async () => {
    await expectApiError(attach(api.post('/api/users/' + absentId + '/documents')), 404, 'USER_NOT_FOUND');
    const user = await createUser();
    // Un directorio inexistente sin inicializar reproduce una falla del volumen, sin cambiar permisos del sistema.
    const broken = createTestApi({ uploadDir: '/nonexistent/shipnow-functional-' + process.pid });
    await expectApiError(attach(broken.post('/api/users/' + user._id + '/documents')), 503, 'UPLOAD_STORAGE_UNAVAILABLE');
    expect(await mongoose.model('File').countDocuments()).to.equal(0);
  });
});

describe('Envíos: CRUD y tracking', () => {
  it('comparte IDs con pedidos, actualiza estado, muestra tracking y admite baja lógica', async () => {
    const user = await createUser();
    const shipment = (await api.post('/api/shipments').send({ user: user._id, description: 'Caja',
      pickupAddress: 'Origen', deliveryAddress: 'Destino', weightKg: 1 }).expect(201)).body.data;
    await api.get('/api/orders/' + shipment._id).expect(200);
    await api.patch('/api/shipments/' + shipment._id).send({ status: 'IN_TRANSIT' }).expect(200);
    const delivery = (await api.post('/api/deliveries').send({ order: shipment._id }).expect(201)).body.data;
    const tracking = (await api.get('/api/shipments/' + shipment._id + '/tracking').expect(200)).body.data;
    expect(tracking).to.include({ shipmentId: shipment._id, status: 'IN_TRANSIT' });
    expect(tracking.delivery).to.include({ id: delivery._id, status: 'PENDING' });
    expect(tracking).not.to.have.property('pickupAddress');
    await api.delete('/api/shipments/' + shipment._id).expect(204);
    await expectApiError(api.get('/api/shipments/' + shipment._id + '/tracking'), 404, 'ORDER_NOT_FOUND');
    await api.delete('/api/deliveries/' + delivery._id).expect(204);
    await expectApiError(api.get('/api/deliveries/' + delivery._id), 404, 'DELIVERY_NOT_FOUND');
  });
});
