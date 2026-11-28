# ShipNow — Proyecto final de Backend

API de gestión de usuarios, productos, envíos/pedidos y entregas. Integra arquitectura por capas, mocks relacionados, errores personalizados, logging, Swagger, pruebas funcionales, documentos/comprobantes y Docker. El repositorio contiene todo lo necesario para ejecutar y probar el proyecto en un entorno controlado.

**Tecnologías:** Node.js 24 LTS (mínimo 22), Express 5, MongoDB 7, Mongoose, Winston, Multer, OpenAPI 3/Swagger UI, Mocha, Chai, Supertest y Docker Compose. Las pruebas de regresión también usan el runner nativo de Node.

## Arquitectura

El flujo de negocio es **Router → Controller → Service → Repository → Model**:

| Capa | Responsabilidad |
| --- | --- |
| `src/routes` | Declarar rutas y asociarlas con controllers; sin consultas MongoDB |
| `src/controllers` | Extraer parámetros/body, invocar services y responder HTTP |
| `src/services` | Reglas de negocio, validación, tracking y coordinación de adjuntos |
| `src/repositories` | Consultas MongoDB; persistencia de archivos en un repositorio separado |
| `src/models` | Esquemas e índices de User, Product, Order, Delivery y File |
| `src/middlewares` | Request ID, parser multipart, límites y manejo global de errores |
| `src/configured-app.js` | Ensamblar las mismas dependencias usadas por el servidor y las pruebas funcionales |
| `src/config` | Configuración por entorno, Winston, límites y Swagger |

Health y logger test pasan por controller/service; al no persistir datos no necesitan un repositorio artificial. Swagger es infraestructura de documentación. El servidor espera configuración válida, MongoDB/índices y almacenamiento escribible antes de abrir HTTP.

**Envío y pedido representan el mismo recurso:** `/api/shipments` es el alias de dominio de `/api/orders`; comparten IDs, colección y reglas. Una Delivery referencia un Order. Los usuarios pueden tener roles USER, DRIVER y ADMIN. El código conserva las constantes y los módulos anteriores; los mocks generan entidades relacionadas usando esas constantes.

## Instalación y ejecución local

Requisitos: Node.js, npm y MongoDB local iniciado, o una URI de Atlas. Desde la raíz del repo:

```powershell
npm ci
Copy-Item .env.example .env
npm run dev
```

En Linux/macOS: `cp .env.example .env`. Ajustar la URI y los directorios si corresponde. `npm start` ejecuta sin watch. La plantilla local guarda archivos en `../shipnow-data/uploads`, una carpeta **fuera del repositorio**; debe ser escribible por el proceso.

API en **http://localhost:3000** con las plantillas. Abrir [Swagger](http://localhost:3000/api/docs/) y [health](http://localhost:3000/health). La especificación está en [OpenAPI JSON](http://localhost:3000/api/docs.json). Si cambiás PORT, usar ese puerto.

## Variables de entorno

La lectura y validación están centralizadas en `src/config/env.config.js`. El entorno del proceso prevalece sobre `.env`. No se versionan valores sensibles reales.

| Variable | Uso y validación |
| --- | --- |
| `PORT` | **Obligatoria**; entero 1–65535; plantillas: 3000 |
| `MONGODB_URI` | **Obligatoria**; URI mongodb:// o mongodb+srv://; además debe conectar al iniciar |
| `NODE_ENV` | **Obligatoria**; development, test o production |
| `UPLOAD_DIR` | **Obligatoria**; almacenamiento privado fuera del repo; se verifica escritura al arrancar |
| `LOG_LEVEL` | fatal, error, warning, info, http o debug; default info en producción, debug en otros entornos |
| `LOG_DIR` | Directorio de error.log y combined.log; default logs; en Docker /var/log/shipnow |
| `LOG_FILE_ENABLED` | Booleano estricto; default true fuera de test; plantillas de desarrollo/producción: true |
| `MOCKS_ENABLED` | Booleano; default true fuera de producción; bloqueado en producción |
| `MOCK_SEED_ENABLED` | Booleano; default false; bloqueado en producción |
| `LOGGER_TEST_ENABLED` | Booleano; default true fuera de producción; bloqueado en producción |

Los booleanos solo aceptan `true` o `false`. Sin variables críticas o con valores inválidos, el proceso termina con código 1 y un mensaje claro, antes de escuchar. MongoDB inaccesible o un volumen de uploads no escribible también impiden iniciar. No se exponen las URI ni rutas privadas en respuestas HTTP.

Plantillas: `.env.example` para desarrollo; `.env.test.example` para un servidor de prueba manual; `.env.production.example` para producción; `.env.docker.example` para Compose. La plantilla de producción usa rutas Linux del contenedor y deja la URI vacía para completarla. Para producción local, adaptar los directorios a rutas propias escribibles fuera del repo y ejecutar `node --env-file=.env.production src/server.js`.

Esta versión no implementa JWT ni clientes HTTP externos: no requiere JWT_SECRET ni URLs de proveedores. MongoDB se configura mediante MONGODB_URI; Swagger usa el origen actual. Antes de integrar un proveedor o JWT, agregar su URL/secreto a las plantillas y a la validación inicial.

## Endpoints principales y Swagger

En `/api/docs/`, usar **Try it out** para ejecutar el flujo. Los bodies, parámetros, schemas, ejemplos y errores se encuentran en la documentación interactiva. Incluye User/Usuario, Order/Shipment/Envio, Delivery, FileMetadata, Tracking, ErrorResponse/Error y SuccessResponse.

| Método | Endpoint |
| --- | --- |
| GET, POST | `/api/users`, `/api/products`, `/api/orders`, `/api/shipments`, `/api/deliveries` |
| GET, PATCH, DELETE | Los recursos anteriores con `/:id` (DELETE hace baja lógica y devuelve 204) |
| GET | `/api/shipments/:id/tracking`, `/api/orders/:id/tracking` |
| POST, GET | `/api/users/:id/documents` |
| POST, GET | `/api/orders/:id/proofs`, `/api/shipments/:id/proofs`, `/api/deliveries/:id/proofs` |
| GET | Las rutas de archivos anteriores con `/:fileId/content` para descargar |
| DELETE | Las rutas de archivos anteriores con `/:fileId` para borrar contenido y metadatos |
| POST | `/api/uploads/validate` (validación temporal sin guardar) |
| GET | `/health`, `/api/docs/`, `/api/docs.json` |
| GET | `/api/mocks/users`, `/api/mocks/drivers`, `/api/mocks/orders`, `/api/mocks/deliveries`, `/api/mocks/scenario` |
| POST | `/api/mocks/seed?resource=all&qty=5` |
| GET | `/api/logger-test` |

Flujo de ejemplo: crear un usuario y usar su `_id` en `user` al crear un envío:

```json
{"user":"507f1f77bcf86cd799439011","description":"Caja","pickupAddress":"Origen 123","deliveryAddress":"Destino 456","weightKg":2,"items":[{"description":"Libro","quantity":1}]}
```

Crear la entrega con `{"order":"ID_ENVIO"}`. Para asignarla, crear un usuario DRIVER y actualizar la entrega con `{"driver":"ID_DRIVER","status":"ASSIGNED"}`. DELIVERED requiere además deliveredAt ISO. Cada envío admite una entrega. Tracking muestra el estado actual del envío y su entrega sin exponer direcciones ni datos del cliente; no es un historial de eventos. Los estados de Order y Delivery se actualizan por separado; no existe sincronización automática ni máquina de transiciones.

Los mocks GET no escriben en MongoDB. Aceptan qty entero de 1–1000; seed acepta 1–100, default 10, y agrega un lote sin reemplazar registros previos. Seed usa query y body vacío/{}; en replica set usa transacción y en standalone compensación por IDs del lote. Un corte de proceso en standalone no ofrece atomicidad.

## Archivos: documentos y comprobantes

Las rutas asociadas reciben **un archivo** multipart en el campo `file`, sin campos extra. Tipos permitidos: **PNG, JPEG y PDF**, verificando extensión, MIME y firma básica. Máximo **5 MiB**, con un máximo compartido de **4 cargas simultáneas por proceso**, incluso entre endpoints distintos.

```powershell
curl.exe -F 'file=@C:/ruta/documento.pdf;type=application/pdf' http://localhost:3000/api/users/ID_USUARIO/documents
curl.exe -F 'file=@C:/ruta/comprobante.pdf;type=application/pdf' http://localhost:3000/api/shipments/ID_ENVIO/proofs
```

En Linux/macOS usar `curl` y una ruta local. Se valida que la entidad exista. El contenido usa un nombre aleatorio en UPLOAD_DIR; la colección **files** de MongoDB guarda ownerType/ownerId, categoría DOCUMENT o PROOF, nombre original saneado, MIME, tamaño, SHA-256 y timestamps. La clave interna no aparece en el JSON. Los metadatos se consultan con GET sobre la misma ruta, paginados; no se agregan arrays ilimitados a usuarios/envíos/entregas.

Los archivos se descargan mediante la entidad correcta, como adjuntos, sin cache y sin contenido estático público. Un archivo de otro propietario devuelve 404. DELETE elimina el contenido y sus metadatos. La baja lógica de una entidad conserva referencias y archivos para auditoría: borrar los adjuntos que no se quieran conservar **antes** de archivar la entidad. No hay purga automática; definir retención y respaldar conjuntamente MongoDB y el volumen según el uso real.

Multer usa disco temporal y streams; no carga todos los archivos en RAM. Los temporales se eliminan tanto en éxito como en error. Si falla la inserción de metadatos, se intenta revertir el archivo copiado; un fallo de esa limpieza se registra para revisión. MongoDB y disco no forman una transacción distribuida: un corte abrupto puede dejar un archivo sin metadatos; se requiere reconciliación operativa en ese caso. Si falla MongoDB durante un DELETE después de borrar el contenido, se puede reintentar el mismo DELETE.

UPLOAD_DIR se valida fuera del repo, también al resolver su destino real durante el inicio. En Docker se usa un volumen persistente; los temporales usan tmpfs. El disco local es apropiado para esta ejecución controlada de una réplica. Para múltiples réplicas, usar almacenamiento compartido/de objetos y conservar las referencias en MongoDB. Una firma básica no es un antivirus ni una validación completa del formato.

`/api/uploads/validate` se conserva como herramienta adicional: calcula la huella y elimina el archivo antes de responder `{data:{contentType,size,sha256,stored:false}}`. Las rutas de documentos/comprobantes sí guardan el archivo y devuelven sus metadatos persistidos.

## Errores centralizados

Todos los errores HTTP se procesan en `src/middlewares/error-handler.js`:

```json
{"status":"error","error":{"code":"FILE_REQUIRED","message":"Se requiere un archivo no vacío en el campo file.","details":null}}
```

Hay clases para validación, recurso no encontrado, estado/rol inválidos, cantidad/recurso de mocks, archivo requerido y tipo inválido. Ejemplos: 400 VALIDATION_ERROR/INVALID_ID/INVALID_STATUS/FILE_REQUIRED/UPLOAD_INVALID, 404 USER_NOT_FOUND/ORDER_NOT_FOUND/DELIVERY_NOT_FOUND/FILE_NOT_FOUND, 409 DUPLICATE_RESOURCE, 413 UPLOAD_TOO_LARGE, 415 UPLOAD_TYPE_NOT_ALLOWED y 503 DATABASE_UNAVAILABLE/UPLOAD_STORAGE_UNAVAILABLE/UPLOAD_BUSY. JSON inválido y errores del parser también mantienen ese contrato. No se envían stacks ni causas técnicas; una falla inesperada responde 500 INTERNAL_ERROR. En descargas ya iniciadas, Express cierra/delega el stream si ocurre un error después de enviar headers.

## Winston, health y producción

Winston centralizado usa fatal → error → warning → info → http → debug. **error.log** contiene error/fatal; **combined.log** contiene actividad y errores según LOG_LEVEL. Ambos rotan a 5 MiB y hasta cinco archivos cada uno. La consola del logger solo se habilita en **development**. Test es silencioso por defecto. Los errores de arranque pueden emitir un diagnóstico por stderr para explicar por qué no inició.

Producción usa LOG_LEVEL=info y archivos en LOG_DIR; el volumen de logs de Compose los conserva. No se registran bodies, headers, emails ni credenciales; se filtran claves sensibles y URI de MongoDB. Cada respuesta incluye X-Request-Id y los logs HTTP usan la ruta completa sin query. Los archivos de log no se versionan ni entran en la imagen.

`GET /health` es liveness, con Cache-Control: no-store:

```json
{"status":"ok","environment":"production","uptime":42,"timestamp":"2026-11-28T22:00:00.000Z"}
```

Uptime está en segundos y timestamp en UTC. No muestra secretos ni comprueba la conectividad actual de MongoDB después del arranque.

| Endpoint interno | Desarrollo/test | Producción |
| --- | --- | --- |
| Mocks y seed | Según flags; seed requiere habilitación explícita | Siempre 404, incluso con flags true |
| Logger test | Según LOGGER_TEST_ENABLED | Siempre 404, incluso con flag true |
| Swagger UI y OpenAPI | Disponibles | Disponibles; omiten mocks/logger deshabilitados |

El bloqueo se aplica en configuración y Express. Esta API académica **no tiene autenticación/autorización**: los documentos son privados frente a rutas estáticas y rutas de otra entidad, pero no existe identidad del solicitante. Ejecutar con datos de prueba en un entorno controlado. Para datos reales y exposición pública, implementar acceso autenticado/autorizado; ocultar Swagger no protege las operaciones.

## Performance

- Listados de usuarios, productos, envíos, entregas y adjuntos: page/limit, default 20 y máximo 100, con validación de enteros y parámetros repetidos. No hay listados sin límite.
- Productos, envíos y entregas aceptan status validado. Las queries del cliente no se pasan directamente a MongoDB.
- Proyecciones públicas, lean(), orden por _id, skip/limit y maxTimeMS=5000 para listados. Índices compuestos por deletedAt/_id y deletedAt/status/_id; adjuntos indexados por ownerType/ownerId/_id.
- JSON limitado a 100 KiB; envíos de hasta 100 ítems; textos y direcciones acotados. No se incluyen archivos binarios ni arrays de adjuntos en respuestas de listados.
- Archivos con streams, límites y concurrencia compartida. No se hacen lecturas/escrituras sincrónicas en handlers; el mkdir del logger ocurre solo en configuración/inicio.
- Request timeout 60s, headers timeout 10s y keep-alive 5s. Cierre por SIGINT/SIGTERM con drenaje HTTP, MongoDB/logger y límite de 10s.

Skip es suficiente para esta entrega; las páginas profundas siguen siendo costosas. Para una colección muy grande, migrar a cursor según mediciones. El almacenamiento local requiere capacidad y retención operativa; los límites por archivo no sustituyen una cuota de disco.

## Docker y Docker Compose

Requiere Docker Engine/Desktop con contenedores Linux y Compose. El **Dockerfile multi-stage** instala dependencias de producción en `dependencies` y copia solo manifests, node_modules de producción y src al stage `runtime`. Usa node:24-bookworm-slim, usuario node, puerto 3000, directorios escribibles y HEALTHCHECK que respeta PORT. Ejecuta `node src/server.js`, el mismo script de npm start, para recibir SIGTERM directamente.

```powershell
Copy-Item .env.docker.example .env.docker
docker compose up --build -d --wait
docker compose ps
curl.exe http://localhost:3000/health
docker compose logs --tail 50 api
```

En Linux/macOS usar cp/curl. Si el entorno trae Compose v1, el comando equivalente es `docker-compose up --build -d` (la opción --wait pertenece a Compose v2). Swagger queda en [localhost:3000/api/docs/](http://localhost:3000/api/docs/).

`docker-compose.yml` levanta API y MongoDB. La API espera el healthcheck de MongoDB; solo publica la API en 127.0.0.1:3000 y no publica MongoDB. `.env.docker` es externo a la imagen. Los volúmenes mongo-data, uploads-data y logs-data conservan base, documentos y logs; /tmp usa tmpfs de 32 MiB. Los registros propios de Docker rotan a 10 MiB y tres archivos.

La instancia MongoDB de Compose no tiene autenticación y está aislada para la demostración local. Para producción real, usar una base protegida, configurar su URI, TLS/red y los respaldos correspondientes. `docker compose down` detiene y conserva los volúmenes. **`docker compose down -v` borra base, adjuntos y logs de esa instalación.**

Construir y ejecutar por separado:

```powershell
docker build -t shipnow:final .
Copy-Item .env.production.example .env.production
```

Completar MONGODB_URI en `.env.production` con una base accesible desde el contenedor, y ejecutar:

```powershell
docker run -d --init --name shipnow --env-file .env.production -p 127.0.0.1:3000:3000 -v shipnow-uploads:/var/lib/shipnow/uploads -v shipnow-logs:/var/log/shipnow --tmpfs /tmp:rw,noexec,nosuid,size=32m,mode=1777 shipnow:final
curl.exe http://localhost:3000/health
docker exec shipnow sh -c 'tail -n 20 /var/log/shipnow/combined.log'
docker stop --time 15 shipnow
docker rm shipnow
```

`localhost` dentro del contenedor refiere al propio contenedor. En Docker Desktop, para MongoDB del host puede usarse host.docker.internal; en Linux puede requerirse --add-host=host.docker.internal:host-gateway y configurar el acceso de MongoDB. `mongo` solo se resuelve en la red de Compose. También se pueden inyectar variables desde la plataforma o con -e.

Para otro puerto, agregar `-e PORT=3100` y cambiar el mapeo por `-p 127.0.0.1:3100:3100`; en Compose modificar tanto PORT como ports. EXPOSE es informativo y no modifica el mapeo.

## Tests: npm test

```powershell
npm ci
npm test
```

**npm test ejecuta todas las suites**: regresión unitaria/HTTP, funcional con **Mocha + Chai + Supertest**, e integración. No requiere un .env real ni una base propia. `tests/support/env.js` fuerza el entorno test sin leer .env; las suites que acceden a la base crean MongoDB 7.0.24 efímero con un nombre independiente y un directorio temporal propio. No usan ni modifican la base de ShipNow. La primera ejecución puede descargar el binario de MongoDB y requiere permitir procesos locales.

Comandos individuales: `npm run test:unit`, `npm run test:functional`, `npm run test:integration`. `npm run check` verifica sintaxis y separación de capas. La configuración Mocha está en `.mocharc.json`; las pruebas funcionales están en tests/.

Cobertura funcional: creación/consulta/actualización de envío, tracking y baja lógica; usuarios/productos/entregas; casos de error; mocks/seed; health; Swagger UI/assets/contrato; documentos y comprobantes con metadatos reales, descarga, eliminación, propietario incorrecto, archivo faltante, firma/MIME/extensión/tamaño/campos inválidos y fallos de almacenamiento. También se prueban concurrencia global, limpieza, compensación si falla MongoDB, filtrado/rotación de logs, configuración fail-fast y bloqueo de endpoints internos. Integración verifica transacciones y compensación de mocks, índices y paginación sobre colecciones de 125 registros.

GitHub Actions ejecuta check y npm test, luego build real de Docker, inicio sin URI rechazado, ejecución con MongoDB en puerto 3100, health/Swagger, flujo principal, tracking y archivos persistidos. Reinicia la API y verifica que el comprobante siga disponible; comprueba HEALTHCHECK y cierre por SIGTERM. Finalmente valida y levanta el **Docker Compose real** con sus volúmenes y ejecuta el mismo flujo en puerto 3000.

## Archivos excluidos y criterios de entrega

No subir node_modules, .env real ni variantes, logs generados, uploads locales, coverage, temporales, claves privadas ni .npmrc con tokens. `.gitignore` permite únicamente las plantillas `.env*.example`. No hay archivos de uploads versionados. `.dockerignore` excluye esos archivos, .git, tests, documentación y carpetas de trabajo; el Dockerfile además limita las copias a lo necesario.

| Criterio | Evidencia en el repo |
| --- | --- |
| Arquitectura por capas | routes/controllers/services/repositories/models y check de imports |
| Mocks consistentes | constantes, generador, service/repository y pruebas funcionales |
| Errores globales | AppError, clases de dominio, diccionario y middleware único |
| Winston | error.log, combined.log, consola de desarrollo, rotación y redacción |
| Swagger | /api/docs, schemas y operaciones ajustadas al entorno |
| Testing funcional | Mocha/Chai/Supertest, base independiente y npm test |
| Multer | documentos/comprobantes, metadatos File en MongoDB, tipos y límites |
| Performance/producción | env validado, health, paginación, índices y bloqueo de rutas internas |
| Docker | multi-stage, .dockerignore, Compose con MongoDB/healthcheck y volúmenes |

Referencias: [Mocha](https://mochajs.org/), [Multer](https://expressjs.com/en/resources/middleware/multer/), [Docker multi-stage](https://docs.docker.com/build/building/multi-stage/) y [manejo de errores Express](https://expressjs.com/en/guide/error-handling/).
