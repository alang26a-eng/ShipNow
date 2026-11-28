import { USER_ROLES, PRODUCT_STATUSES, ORDER_STATUSES, ORDER_PRIORITIES, DELIVERY_STATUSES, MOCK_LIMITS, MOCK_RESOURCES } from '../constants/index.js';
import { ERROR_DICTIONARY } from '../errors/error-dictionary.js';
import { UPLOAD_LIMITS } from '../config/uploads.js';
export const ref = name => ({ $ref: '#/components/schemas/' + name });
const str = (extra = {}) => ({ type: 'string', ...extra });
const enumeration = values => str({ enum: Object.values(values) });
const obj = (properties, required = []) => ({ type: 'object', properties, ...(required.length ? { required } : {}) });
const array = items => ({ type: 'array', items });
const id = str({ pattern: '^[a-fA-F0-9]{24}$', example: '507f1f77bcf86cd799439011' });
const name = str({ minLength: 1, maxLength: 120 });
const date = str({ format: 'date-time' });
const nullableDate = { ...date, nullable: true };
const userInput = obj({ name, email: str({ format: 'email', maxLength: 254 }), role: { ...enumeration(USER_ROLES), default: 'USER' } }, ['name','email']);
const productInput = obj({ name, price: { type: 'number', minimum: 0 }, stock: { type: 'integer', minimum: 0 } }, ['name','price','stock']);
const orderInput = obj({ user: id, description: str({ minLength: 1, maxLength: 300 }), pickupAddress: name, deliveryAddress: name, weightKg: { type: 'number', minimum: 0.01 }, items: { ...array(ref('OrderItem')), maxItems: 100 }, status: { ...enumeration(ORDER_STATUSES), default: 'PENDING' }, priority: { ...enumeration(ORDER_PRIORITIES), default: 'NORMAL' } }, ['user','description','pickupAddress','deliveryAddress','weightKg']);
const deliveryInput = obj({ order: id, driver: { ...id, nullable: true }, status: { ...enumeration(DELIVERY_STATUSES), default: 'PENDING' }, deliveredAt: nullableDate }, ['order']);
export const schemas = {
  OrderItem: { ...obj({ description: name, quantity: { type: 'integer', minimum: 1 } }, ['description','quantity']), additionalProperties: false },
  ErrorResponse: obj({ status: str({ enum: ['error'] }), error: obj({ code: str({ enum: Object.keys(ERROR_DICTIONARY) }), message: str(), details: { nullable: true, description: 'Detalle contextual o null.' } }, ['code','message','details']) }, ['status','error']),
  SuccessResponse: obj({ data: { description: 'Entidad o lista según operación.' } }, ['data']),
  Dataset: obj({ users: array(ref('User')), drivers: array(ref('User')), orders: array(ref('Order')), deliveries: array(ref('Delivery')) }, ['users','drivers','orders','deliveries']),
  SeedResult: obj({ insertados: { type: 'integer' }, coleccion: str({ enum: ['usuarios'] }), colecciones: obj({ usuarios: { type: 'integer' }, pedidos: { type: 'integer' }, entregas: { type: 'integer' } }, ['usuarios','pedidos','entregas']), repartidores: { type: 'integer' }, batchId: str({ format: 'uuid' }), persistencia: str({ enum: ['transaction','compensated'] }) }, ['insertados','colecciones','repartidores','batchId','persistencia']),
  LoggerResult: obj({ status: str({ enum: ['ok'] }), message: str(), levels: array(str({ enum: ['debug','http','info','warning','error','fatal'] })), requestId: str() }, ['status','message','levels','requestId'])
};
for (const [entity, input] of Object.entries({ User: userInput, Product: productInput, Order: orderInput, Delivery: deliveryInput })) {
  schemas[entity + 'Input'] = { ...input, additionalProperties: false };
  schemas[entity + 'Update'] = { ...input, minProperties: 1, additionalProperties: false };
  delete schemas[entity + 'Update'].required;
  schemas[entity] = obj({ _id: id, ...input.properties, createdAt: date, updatedAt: date }, ['_id', ...input.required]);
}
const json = schema => ({ 'application/json': { schema } });
schemas.Shipment = ref('Order');
schemas.Envio = ref('Order');
schemas.Usuario = ref('User');
schemas.Error = ref('ErrorResponse');
schemas.Tracking = obj({ shipmentId: id, status: enumeration(ORDER_STATUSES), updatedAt: date,
  delivery: { ...obj({ id, status: enumeration(DELIVERY_STATUSES), deliveredAt: nullableDate }, ['id','status','deliveredAt']), nullable: true }
}, ['shipmentId','status','updatedAt','delivery']);
schemas.FileMetadata = obj({ _id: id, ownerType: str({ enum: ['User','Order','Delivery'] }), ownerId: id,
  category: str({ enum: ['DOCUMENT','PROOF'] }), originalName: str({ maxLength: 120 }),
  contentType: str({ enum: ['image/png','image/jpeg','application/pdf'] }), size: { type: 'integer', minimum: 1, maximum: UPLOAD_LIMITS.maxBytes },
  sha256: str({ pattern: '^[a-f0-9]{64}$' }), createdAt: date, updatedAt: date
}, ['_id','ownerType','ownerId','category','originalName','contentType','size','sha256','createdAt','updatedAt']);
const response = (description, schema) => ({ description, ...(schema ? { content: json(schema) } : {}) });
function errors(codes) {
  const byStatus = {};
  for (const code of [...new Set(codes)]) {
    const definition = ERROR_DICTIONARY[code];
    (byStatus[definition.status] ??= []).push([code, definition]);
  }
  return Object.fromEntries(Object.entries(byStatus).map(([status, entries]) => [status, {
    description: entries.map(([code, def]) => code + ': ' + def.message).join(' '),
    content: { 'application/json': { schema: ref('ErrorResponse'), examples: Object.fromEntries(entries.map(([code, def]) => [code, { value: { status: 'error', error: { code, message: def.message, details: null } } }])) } }
  }]));
}
const param = (name, schema, description, where = 'query') => ({ name, in: where, required: where === 'path', description, schema });
const pagination = [param('page', { type: 'integer', minimum: 1, maximum: 100000, default: 1 }, 'Página.'), param('limit', { type: 'integer', minimum: 1, maximum: 100, default: 20 }, 'Tamaño de página.')];
const parserErrors = ['INVALID_JSON','PAYLOAD_TOO_LARGE','UNSUPPORTED_ENCODING','INVALID_REQUEST'];
const baseErrors = ['INTERNAL_ERROR','DATABASE_UNAVAILABLE'];
const body = schema => ({ required: true, content: json(schema) });
const envelope = schema => ({ allOf: [ref('SuccessResponse'), obj({ data: schema }, ['data'])] });
export function buildOpenApi({ mocksEnabled = true, loggerEnabled = true, ordersEnabled = true, deliveriesEnabled = true, attachmentsEnabled = true } = {}) {
  const paths = {};
  const tags = ['Users','Orders','Deliveries','Mocks','Logger','Products','Health','Uploads'].map(name => ({ name, description: name === 'Logger' ? 'Herramienta técnica de validación de logging; no es una funcionalidad de negocio.' : 'Módulo ' + name }));
  for (const [plural, entity, tag, statuses, enabled] of [
    ['users','User','Users',null,true], ['products','Product','Products',PRODUCT_STATUSES,true],
    ['orders','Order','Orders',ORDER_STATUSES,ordersEnabled], ['deliveries','Delivery','Deliveries',DELIVERY_STATUSES,deliveriesEnabled]
  ]) {
    if (!enabled) continue;
    const root = '/api/' + plural;
    const extra = entity === 'User' ? ['INVALID_ROLE'] : entity === 'Order' || entity === 'Delivery' ? ['INVALID_STATUS'] : [];
    const writeErrors = [...baseErrors,...parserErrors,'VALIDATION_ERROR',...extra, ...(entity === 'User' || entity === 'Delivery' ? ['DUPLICATE_RESOURCE'] : []), ...(entity === 'Order' || entity === 'Delivery' ? ['INVALID_ID','USER_NOT_FOUND', ...(entity === 'Delivery' ? ['ORDER_NOT_FOUND'] : [])] : [])];
    const success = (schema, code = 200) => ({ [code]: response('Operación exitosa.', envelope(schema)) });
    const detail = entity === 'Order' ? 'El usuario debe existir. items es opcional (default []). Estados enumerados; no se impone un flujo de transiciones.' : entity === 'Delivery' ? 'El pedido debe existir y tener una sola entrega. driver debe existir y tener rol DRIVER; es obligatorio para ASSIGNED, IN_TRANSIT y DELIVERED. DELIVERED requiere deliveredAt ISO. No sincroniza el estado del pedido; no se impone un flujo de transiciones.' : entity === 'Product' ? 'status se deriva del stock y no se admite en el body.' : 'Email normalizado a minúsculas; role por defecto USER.';
    paths[root] = {
      get: { tags: [tag], summary: 'Listar ' + plural, description: 'Devuelve data como array paginado, sin metadatos de total.', operationId: 'list' + tag, parameters: [...pagination, ...(statuses ? [param('status', enumeration(statuses), 'Filtrar por estado.')] : [])], responses: { ...success(array(ref(entity))), ...errors([...baseErrors,'VALIDATION_ERROR',...(statuses ? ['INVALID_STATUS'] : [])]) } },
      post: { tags: [tag], summary: 'Crear ' + entity, description: detail, operationId: 'create' + entity, requestBody: body(ref(entity + 'Input')), responses: { ...success(ref(entity),201), ...errors(writeErrors) } }
    };
    const missing = entity.toUpperCase() + '_NOT_FOUND';
    paths[root + '/{id}'] = {
      parameters: [param('id', id, 'ObjectId del recurso.', 'path')],
      get: { tags: [tag], summary: 'Consultar ' + entity, description: 'Consulta por ID.', operationId: 'get' + entity, responses: { ...success(ref(entity)), ...errors([...baseErrors,'INVALID_ID',missing]) } },
      patch: { tags: [tag], summary: 'Actualizar ' + entity, description: 'Body parcial no vacío. ' + detail, operationId: 'update' + entity, requestBody: body(ref(entity + 'Update')), responses: { ...success(ref(entity)), ...errors([...writeErrors,'INVALID_ID',missing]) } }
    };
    paths[root + '/{id}'].delete = { tags: [tag], summary: 'Eliminar ' + entity, description: 'Baja lógica. Respuesta sin body; conserva adjuntos y referencias para auditoría.', operationId: 'delete' + entity, responses: { 204: response('Eliminado, sin contenido.'), ...errors([...baseErrors,'INVALID_ID',missing]) } };
  }
  if (ordersEnabled) {
    paths['/api/orders/{id}/tracking'] = { get: { tags: ['Orders'], summary: 'Consultar tracking de un envío', operationId: 'trackOrder',
      parameters: [param('id', id, 'ID del pedido/envío.', 'path')],
      responses: { 200: response('Estado actual del envío y su entrega, sin direcciones ni datos del cliente.', envelope(ref('Tracking'))),
        ...errors([...baseErrors,'INVALID_ID','ORDER_NOT_FOUND']) } } };
    // Shipments es el nombre de dominio de Order; ambos endpoints comparten documentos e IDs.
    for (const [path, item] of Object.entries({ ...paths })) if (path.startsWith('/api/orders')) {
      const alias = structuredClone(item);
      for (const operation of Object.values(alias)) if (operation.operationId) {
        operation.operationId = operation.operationId.replace(/Order/g, 'Shipment');
        operation.tags = ['Shipments'];
        operation.description = 'Alias de ' + path + ': representa el mismo envío (Order) y no duplica datos. ' + (operation.description ?? '');
      }
      paths[path.replace('/api/orders', '/api/shipments')] = alias;
    }
    tags.push({ name: 'Shipments', description: 'Envíos: alias de pedidos/Order, con CRUD y tracking.' });
  }
  if (attachmentsEnabled) for (const [plural, segment, enabled] of [
    ['users','documents',true], ['orders','proofs',ordersEnabled], ['shipments','proofs',ordersEnabled], ['deliveries','proofs',deliveriesEnabled]
  ]) {
    if (!enabled) continue;
    const root = `/api/${plural}/{id}/${segment}`;
    const ownerMissing = plural === 'users' ? 'USER_NOT_FOUND' : plural === 'deliveries' ? 'DELIVERY_NOT_FOUND' : 'ORDER_NOT_FOUND';
    const common = [...baseErrors, 'INVALID_ID', ownerMissing, 'UPLOAD_STORAGE_UNAVAILABLE'];
    const parameters = [param('id', id, 'ID de la entidad asociada.', 'path')];
    paths[root] = {
      parameters,
      post: { tags: ['Uploads'], summary: 'Asociar archivo a ' + plural, operationId: 'upload' + plural,
        description: 'Un archivo PNG/JPEG/PDF de hasta 5 MiB en file, sin campos extra. Guarda el archivo privado fuera del repo y sus metadatos en MongoDB. Devuelve metadatos sin rutas internas.',
        requestBody: { required: true, content: { 'multipart/form-data': { schema: { ...obj({ file: str({ format: 'binary' }) }, ['file']), additionalProperties: false } } } },
        responses: { 201: response('Archivo asociado.', envelope(ref('FileMetadata'))), ...errors([...common,'FILE_REQUIRED','UPLOAD_INVALID','UPLOAD_TOO_LARGE','UPLOAD_TYPE_NOT_ALLOWED','UPLOAD_BUSY',...parserErrors]) } },
      get: { tags: ['Uploads'], summary: 'Listar metadatos de archivos asociados', operationId: 'listFiles' + plural,
        parameters: pagination, responses: { 200: response('Lista paginada.', envelope(array(ref('FileMetadata')))), ...errors([...common,'VALIDATION_ERROR']) } }
    };
    const fileParameters = [...parameters, param('fileId', id, 'ID del archivo asociado.', 'path')];
    paths[root + '/{fileId}/content'] = { get: { tags: ['Uploads'], summary: 'Descargar archivo asociado', operationId: 'downloadFile' + plural,
      parameters: fileParameters, responses: { 200: { description: 'Descarga como adjunto; sin cache.', content: { 'application/octet-stream': { schema: str({ format: 'binary' }) } } }, ...errors([...common,'FILE_NOT_FOUND']) } } };
    paths[root + '/{fileId}'] = { delete: { tags: ['Uploads'], summary: 'Eliminar archivo y metadatos', operationId: 'deleteFile' + plural,
      parameters: fileParameters, responses: { 204: response('Eliminado.'), ...errors([...common,'FILE_NOT_FOUND']) } } };
  }
  if (mocksEnabled) {
    for (const resource of ['users','drivers','orders','deliveries','scenario']) {
      paths['/api/mocks/' + resource] = { get: { tags: ['Mocks', ...(resource === 'orders' ? ['Orders'] : resource === 'deliveries' ? ['Deliveries'] : [])], summary: 'Generar ' + resource + ' mock', description: 'Generación en memoria; no persiste. Solo admite qty. Orders devuelve users y orders; deliveries/scenario incluyen users, drivers, orders y deliveries. Los IDs relacionados están incluidos.', operationId: 'mock' + resource, parameters: [param('qty', { type: 'integer', minimum: 1, maximum: MOCK_LIMITS.MAX_PREVIEW_QTY, default: MOCK_LIMITS.DEFAULT_QTY }, 'Cantidad entera; rechaza 0, negativos, decimales, texto y parámetros repetidos.')], responses: { 200: response('Datos generados.', ['users','drivers'].includes(resource) ? array(ref('User')) : ref('Dataset')), ...errors(['INVALID_MOCK_QUANTITY','VALIDATION_ERROR','MOCK_GENERATION_FAILED','INTERNAL_ERROR']) } } };
    }
    paths['/api/mocks/seed'] = { post: { tags: ['Mocks'], summary: 'Insertar datos de prueba en MongoDB', description: 'Requiere MOCK_SEED_ENABLED=true y entorno development/test. qty y resource se reciben por query. No enviar body o enviar {}. Cualquier body con campos se rechaza. resource=all crea qty usuarios, qty repartidores, qty pedidos y qty entregas. No borra datos existentes.', operationId: 'seedMocks', parameters: [param('qty', { type: 'integer', minimum: 1, maximum: MOCK_LIMITS.MAX_SEED_QTY, default: MOCK_LIMITS.DEFAULT_QTY }, 'Cantidad base por recurso.'), param('resource', { ...enumeration(MOCK_RESOURCES), default: 'users' }, 'Recurso a generar.')], requestBody: { required: false, content: json({ type: 'object', additionalProperties: false, example: {} }) }, responses: { 201: response('Lote insertado.', ref('SeedResult')), ...errors([...parserErrors,'INVALID_MOCK_QUANTITY','INVALID_MOCK_RESOURCE','VALIDATION_ERROR','MOCK_SEED_DISABLED','MOCK_GENERATION_FAILED','MOCK_PERSISTENCE_FAILED','MOCK_CLEANUP_FAILED','DATABASE_UNAVAILABLE','DUPLICATE_RESOURCE','INTERNAL_ERROR']) } } };
  }
  if (loggerEnabled) paths['/api/logger-test'] = { get: { tags: ['Logger'], summary: 'Validar los seis niveles del logger', description: 'Herramienta de validación, no de negocio. Emite debug, http, info, warning, error y fatal. fatal es simulado y no detiene el servidor. Disponible fuera de production con LOGGER_TEST_ENABLED=true; al deshabilitarse devuelve 404 ROUTE_NOT_FOUND.', operationId: 'testLogger', responses: { 200: response('Prueba ejecutada.', ref('LoggerResult')), ...errors(['INTERNAL_ERROR']) } } };
  paths['/health'] = { get: { tags: ['Health'], summary: 'Comprobar proceso HTTP', description: 'Liveness: entorno, uptime en segundos y fecha UTC. No verifica conectividad actual con MongoDB ni expone URI o secretos.', operationId: 'health', responses: { 200: response('Proceso disponible.', obj({ status: str({ enum: ['ok'] }), environment: str({ enum: ['development','test','production'] }), uptime: { type: 'integer', minimum: 0 }, timestamp: date }, ['status','environment','uptime','timestamp'])) } } };
  paths['/api/uploads/validate'] = { post: {
    tags: ['Uploads'], summary: 'Validar un archivo temporal y obtener su SHA-256', operationId: 'validateUpload',
    description: 'Un archivo de hasta 5 MiB (PNG, JPEG o PDF); máximo cuatro cargas simultáneas por proceso. Verifica extensión, MIME y firma básica. Lo elimina antes de responder, también ante errores: no almacena adjuntos ni devuelve URLs. La firma no es un análisis antivirus.',
    requestBody: { required: true, content: { 'multipart/form-data': { schema: { ...obj({ file: str({ format: 'binary', description: 'PNG, JPEG o PDF; máximo ' + UPLOAD_LIMITS.maxBytes + ' bytes.' }) }, ['file']), additionalProperties: false } } } },
    responses: { 200: response('Archivo validado y eliminado.', envelope(obj({ contentType: str({ enum: ['image/png','image/jpeg','application/pdf'] }), size: { type: 'integer', maximum: UPLOAD_LIMITS.maxBytes }, sha256: str({ pattern: '^[a-f0-9]{64}$' }), stored: { type: 'boolean', enum: [false] } }, ['contentType','size','sha256','stored']))), ...errors(['FILE_REQUIRED','UPLOAD_INVALID','UPLOAD_TOO_LARGE','UPLOAD_TYPE_NOT_ALLOWED','UPLOAD_BUSY',...parserErrors,'INTERNAL_ERROR']) }
  } };
  return { openapi: '3.0.3', info: { title: 'ShipNow API', version: '9.0.0', description: 'API de gestión de usuarios, productos, pedidos y entregas. Envíos con CRUD/tracking, listados paginados, health check, documentos de usuarios y comprobantes con metadatos persistidos. Swagger permanece habilitado en producción; mocks y logger test se bloquean. No implementa autenticación; no requiere token ni devuelve 401. Los módulos deshabilitados se omiten de esta especificación y sus rutas devuelven 404 ROUTE_NOT_FOUND. JSON limitado a 100kb. Errores centralizados sin trazas internas.' }, servers: [{ url: '/', description: 'Servidor actual (local por defecto http://localhost:3000; usa el PORT configurado)' }, { url: 'http://localhost:3000', description: 'Servidor local por defecto' }], tags, paths, components: { schemas } };
}
