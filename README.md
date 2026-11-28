# ShipNow — Pre-entrega Módulo 8

API académica de usuarios, productos, pedidos y entregas con Node.js, Express 5, Mongoose, errores centralizados, Winston, Swagger, pruebas funcionales y Multer. Esta entrega revisa performance, configuración de producción y Docker.

Repositorio: [alang26a-eng/ShipNow](https://github.com/alang26a-eng/ShipNow).

## Ejecución local

Requisitos: **Node.js 24 LTS recomendado** (mínimo 22), npm y MongoDB 7 o superior, local o Atlas. Desde la raíz del repositorio:

```powershell
npm ci
Copy-Item .env.example .env
npm run dev
```

En Linux/macOS: `cp .env.example .env`. Ajustar `MONGODB_URI` a una base de desarrollo. `npm start` inicia sin watch. El servidor valida la configuración, conecta MongoDB y espera sus índices **antes de abrir HTTP**. Si faltan variables críticas, sale con código 1 y un mensaje como `Configuración inválida: faltan variables obligatorias: MONGODB_URI`.

La API escucha en **PORT=3000** por defecto en las plantillas. `PORT` sigue siendo obligatorio al ejecutar fuera de Docker; no se inventa un valor si falta.

- Health: [http://localhost:3000/health](http://localhost:3000/health).
- Swagger: [http://localhost:3000/api/docs/](http://localhost:3000/api/docs/).
- OpenAPI JSON: [http://localhost:3000/api/docs.json](http://localhost:3000/api/docs.json).
- Endpoint principal: [http://localhost:3000/api/users?page=1&limit=20](http://localhost:3000/api/users?page=1&limit=20).

## Producción: variables por entorno

Las variables se leen en `src/config/env.config.js`. El entorno del proceso tiene prioridad sobre `.env`; dotenv nunca reemplaza una variable ya definida. Las plantillas son públicas y no incluyen secretos reales:

| Plantilla | Uso |
| --- | --- |
| `.env.example` | Desarrollo local con mocks y logger test |
| `.env.test.example` | Servidor manual de testing contra una base separada |
| `.env.production.example` | Producción: completar MONGODB_URI antes de iniciar |
| `.env.docker.example` | API y MongoDB de `compose.yaml` |

| Variable | Obligatoria / valor y validación |
| --- | --- |
| `PORT` | Sí; entero 1–65535. Plantillas y Docker: 3000 |
| `MONGODB_URI` | Sí; URI `mongodb://` o `mongodb+srv://`. La conexión real también debe funcionar al iniciar |
| `NODE_ENV` | Sí; `development`, `test` o `production` |
| `LOG_LEVEL` | Opcional; `fatal`, `error`, `warning`, `info`, `http`, `debug`. Default: info en producción, debug en otros entornos |
| `LOG_FILE_ENABLED` | Opcional; booleano estricto. Default true solo en desarrollo; false en producción/test |
| `LOG_DIR` | Opcional; default `logs`. Para archivos en producción, usar una ruta externa escribible y un volumen |
| `MOCKS_ENABLED` | Opcional; default true fuera de producción; siempre false en producción |
| `MOCK_SEED_ENABLED` | Opcional; default false; siempre false en producción |
| `LOGGER_TEST_ENABLED` | Opcional; default true fuera de producción; siempre false en producción |

Los flags solo aceptan `true` o `false`; un nivel de log, puerto, entorno o URI inválidos impiden el inicio. Una base inaccesible también impide abrir HTTP.

**JWT y servicios externos:** esta versión no implementa autenticación JWT ni realiza llamadas a servicios HTTP externos; por eso no requiere `JWT_SECRET` ni URLs de proveedores ficticios. MongoDB es la dependencia externa configurada mediante `MONGODB_URI`. Al integrar un proveedor o JWT, su URL/secreto deberá agregarse a estas plantillas y a la validación de inicio, sin valores sensibles en el código. Swagger usa el origen actual, de modo que funciona con otro puerto o dominio.

Para ejecutar producción localmente, copiar `.env.production.example` a `.env.production`, completar la URI y ejecutar:

```powershell
node --env-file=.env.production src/server.js
```

Para levantar manualmente el servidor de testing: copiar `.env.test.example` a `.env.test` y usar `node --env-file=.env.test src/server.js`. No usar la base de producción para pruebas ni seeds.

## Health check y endpoints internos

`GET /health` devuelve únicamente:

```json
{"status":"ok","environment":"production","uptime":42,"timestamp":"2026-11-28T22:00:00.000Z"}
```

`uptime` está expresado en segundos desde el inicio del proceso; `timestamp` es UTC. La respuesta lleva `Cache-Control: no-store` y no expone URI, credenciales, rutas del sistema ni variables completas. Es un check de **liveness del proceso HTTP**: no comprueba la disponibilidad actual de MongoDB después del arranque.

| Endpoint | Desarrollo / test | Producción y criterio |
| --- | --- | --- |
| `/api/mocks/*` | Según MOCKS_ENABLED; seed requiere además MOCK_SEED_ENABLED=true | Siempre 404, incluso con flags true: evitar generación y escritura de datos de prueba |
| `/api/logger-test` | Según LOGGER_TEST_ENABLED | Siempre 404, incluso con flag true: evitar ruido y pruebas de fallos simulados |
| `/api/docs/` y `/api/docs.json` | Disponibles | Disponibles para documentar y probar la pre-entrega; el contrato activo omite mocks y logger test |
| `/health` | Disponible | Disponible; solo información operacional mínima |

El bloqueo de mocks/logger se aplica tanto en la configuración como en Express. Swagger permite ejecutar operaciones con **Try it out**; esta API académica no tiene autenticación. Mantener la demostración en un entorno controlado. Para un despliegue público con datos reales, incorporar autenticación/autorización; ocultar Swagger por sí solo no protege los endpoints de negocio.

## Performance aplicada

- Usuarios, productos, pedidos y entregas usan `page` y `limit`: default **20**, máximo **100**, página 1–100000. Cero, negativos, decimales, parámetros repetidos y límites superiores responden 400. No hay modo de listar una colección completa sin límite.
- Pedidos, entregas y productos aceptan `status` como filtro de igualdad validado contra sus enums. No se pasa una query arbitraria del cliente a MongoDB.
- Los repositorios consultan registros activos (`deletedAt: null`), proyectan campos públicos, ordenan por `_id`, aplican skip/limit y usan `lean()`; los listados tienen `maxTimeMS=5000`.
- Hay índices compuestos `{deletedAt, _id}` y, donde corresponde, `{deletedAt, status, _id}` para listado/filtro/orden. Las pruebas consultan MongoDB real y verifican el uso de índices para pedidos/entregas.
- JSON limitado a **100 KiB**; pedidos limitados a **100 ítems**, con descripciones y direcciones de longitud acotada en service y modelo. Se conservan respuestas `{data: [...]}` sin consultas extra de total ni populate de colecciones completas.
- Los mocks permanecen acotados: previews de 1–1000 y seed de 1–100 por entidad, default 10. No existen en producción.
- Las operaciones de archivos por solicitud son asíncronas y usan streams. No se agregan lecturas/escrituras sincrónicas en los handlers. El mkdir del logger ocurre solo en configuración/inicio cuando se habilitan archivos.
- HTTP tiene `requestTimeout=60s`, `headersTimeout=10s` y keep-alive de 5s. El cierre por SIGINT/SIGTERM deja de aceptar solicitudes, cierra MongoDB y vacía el logger, con límite de 10s.

Ejemplos:

```powershell
curl.exe 'http://localhost:3000/api/users?page=2&limit=20'
curl.exe 'http://localhost:3000/api/orders?status=PENDING&limit=20'
curl.exe 'http://localhost:3000/api/deliveries?status=DELIVERED&limit=10'
```

En Linux/macOS usar `curl`. La paginación con skip es suficiente para esta entrega; en colecciones muy grandes, las páginas profundas siguen siendo costosas. El siguiente paso sería paginación por cursor, según mediciones reales. Los índices no eliminan ese costo.

## Archivos con Multer

`POST /api/uploads/validate` recibe **un archivo** en el campo multipart `file`, sin otros campos. Puede probarse desde Swagger o con:

```powershell
curl.exe -F 'file=@C:/ruta/comprobante.pdf;type=application/pdf' http://localhost:3000/api/uploads/validate
```

Se admiten **PNG, JPEG y PDF**, máximo **5 MiB por archivo** y **4 cargas simultáneas por proceso**. Se controlan cantidad de archivos, campos y partes; se comprueban extensión, MIME y firma básica del contenido, y se calcula SHA-256 con streams. Los nombres del cliente nunca se usan como rutas de disco.

El archivo se escribe en una carpeta privada aleatoria dentro del temporal del sistema (`os.tmpdir()`, `/tmp` en la imagen), **fuera del repositorio**, y se elimina antes de responder tanto en éxito como en error. No se publica como contenido estático. La respuesta es `{data:{contentType,size,sha256,stored:false}}`.

**Criterio de almacenamiento:** es una carga para validar y obtener una huella; no guarda adjuntos de pedidos ni promete recuperarlos. No existe descarga ni URL permanente. Para conservar comprobantes, integrar almacenamiento de objetos con permisos, retención y referencias en MongoDB antes de ofrecer esa funcionalidad. Una firma básica no sustituye un antivirus ni la validación completa del formato.

Los errores pasan por el mismo middleware central: **400 UPLOAD_INVALID**, **413 UPLOAD_TOO_LARGE**, **415 UPLOAD_TYPE_NOT_ALLOWED** y **503 UPLOAD_BUSY**, sin rutas internas ni stacks. Las pruebas verifican limpieza en éxito, rechazos y fallos del procesamiento. Una terminación forzada puede omitir el finally; el tmpfs de Compose descarta esos temporales al detener el contenedor. En ejecución local, aplica además la limpieza del temporal del sistema operativo.

## Logs y archivos que no deben subirse

Winston usa `fatal → error → warning → info → http → debug`, con timestamp, nivel y metadatos. En producción, `LOG_LEVEL=info` evita logs HTTP por solicitud y debug; los logs salen por stdout/stderr para que los recolecte la plataforma. No se registran bodies, headers, contraseñas ni emails; se ocultan claves sensibles y URI de MongoDB. Cada respuesta incluye `X-Request-Id`.

En desarrollo se conserva `logs/error.log` para error/fatal, con rotación de 5 MiB y hasta 5 archivos. `LOG_FILE_ENABLED=true` habilita este transporte si se necesita; `LOG_LEVEL=fatal` también restringe el archivo a fatal. En el contenedor usar stdout/stderr o montar un volumen externo escribible para LOG_DIR. Compose rota los logs de Docker a 10 MiB y hasta 3 archivos por servicio.

`.gitignore` excluye dependencias, `.env` y variantes reales, logs generados, uploads, coverage y temporales; solo se versionan plantillas `.env*.example`, código y lockfile. No subir credenciales de Atlas, claves privadas ni `.npmrc` con tokens. `.dockerignore` excluye además `.git`, configuración local, tests, documentación y archivos de trabajo; el Dockerfile copia exclusivamente manifests y `src/`, sin secretos ni uploads.

## Docker: construir y ejecutar

Requisito: Docker Engine o Docker Desktop con contenedores Linux. La imagen usa **node:24-bookworm-slim**, instala solo dependencias de producción con `npm ci --omit=dev`, ejecuta como usuario `node`, expone **3000** y tiene HEALTHCHECK sobre `/health` que respeta PORT. Ejecuta `node src/server.js`, el mismo comando de `npm start`, para que Node reciba SIGTERM directamente.

### Opción rápida: Compose con MongoDB

```powershell
Copy-Item .env.docker.example .env.docker
docker compose up --build -d
docker compose ps
curl.exe http://localhost:3000/health
curl.exe 'http://localhost:3000/api/users?limit=20'
docker compose logs --tail 50 api
```

En Linux/macOS usar `cp` y `curl`. Abrir [Swagger](http://localhost:3000/api/docs/). Compose carga `.env.docker` desde el host; ese archivo no entra en la imagen. Espera el health check de MongoDB, guarda su base en el volumen `mongo-data`, no publica el puerto de MongoDB y publica la API solo en `127.0.0.1:3000` para la demostración. Usa un tmpfs de 32 MiB para los uploads y un init para recoger procesos.

La base de Compose es una instancia local aislada sin autenticación. Para producción usar una instancia protegida (por ejemplo Atlas), configurar la URI mediante el entorno del despliegue y publicar la API mediante la red/TLS de la plataforma. Compose es la receta reproducible de prueba, no una configuración de base pública.

Detener sin eliminar datos: `docker compose down`. `docker compose down -v` **elimina la base de prueba**. Si se cambia PORT, también se debe ajustar el mapeo `HOST:CONTENEDOR` en `compose.yaml`.

### Imagen y contenedor por separado

```powershell
docker build -t shipnow:modulo8 .
Copy-Item .env.production.example .env.production
```

Completar MONGODB_URI en `.env.production` con una base accesible **desde el contenedor**, y ejecutar:

```powershell
docker run -d --init --name shipnow --env-file .env.production -p 127.0.0.1:3000:3000 --tmpfs /tmp:rw,noexec,nosuid,size=32m,mode=1777 --log-opt max-size=10m --log-opt max-file=3 shipnow:modulo8
curl.exe http://localhost:3000/health
curl.exe 'http://localhost:3000/api/orders?limit=20'
docker logs --tail 50 shipnow
docker stop --time 15 shipnow
docker rm shipnow
```

`localhost` dentro del contenedor apunta al propio contenedor. Para MongoDB del host en Docker Desktop, usar `mongodb://host.docker.internal:27017/shipnow`; para Linux puede requerirse `--add-host=host.docker.internal:host-gateway` y configurar MongoDB para aceptar esa conexión. Para Atlas usar su URI real y habilitar la conectividad correspondiente. El hostname `mongo` de la plantilla Docker solo se resuelve en la red de Compose.

La plataforma también puede inyectar las variables directamente, o se pueden pasar con `-e`. Ejemplo de puerto alternativo: agregar `-e PORT=3100` y reemplazar el mapeo por `-p 127.0.0.1:3100:3100`; health y Swagger se prueban en localhost:3100. EXPOSE es informativo: el mapeo debe coincidir con PORT.

## Pruebas y validación

Sin `.env` ni una base propia:

```powershell
$env:NODE_ENV='test'
npm run check
npm test
npm run test:integration
```

En Linux/macOS: `export NODE_ENV=test` antes de los comandos. `npm test` ejecuta únicamente `test/*.test.js`; `npm run test:integration` ejecuta únicamente `integration/*.integration.js`. Las pruebas HTTP usan Supertest; Swagger Parser valida el contrato OpenAPI. `check` revisa sintaxis y separación de capas.

Integración usa MongoDB **7.0.24 efímero**, standalone y replica set, sin modificar la base propia. La primera ejecución puede descargar el binario. Comprueba CRUD de pedidos/entregas, referencias, índices únicos, transacciones/limpieza de mocks y paginación/filtros HTTP sobre colecciones de 125 registros. También comprueba que 101 ítems de pedido se rechacen sin escribir.

Las pruebas de producción cubren fail-fast por variables faltantes, nivel de log, health sin secretos y bloqueo de mocks/logger. Multer se prueba con archivos permitidos, tamaño excedido, MIME/extensión/firma inválidos, múltiples archivos, campos extra, multipart incompleto, concurrencia y limpieza.

GitHub Actions (`.github/workflows/test.yml`) ejecuta esos comandos y luego construye/arranca la imagen con MongoDB aislado: verifica ausencia de `.env`/`.git`/uploads y dependencias de testing, usuario sin root, inicio fallido sin URI, health en **3100**, Swagger y assets, CRUD principal, paginación, uploads, endpoints internos bloqueados, HEALTHCHECK Docker y cierre con SIGTERM. Se puede consultar el resultado en [Actions](https://github.com/alang26a-eng/ShipNow/actions).

## API y continuidad de módulos

Flujo de negocio: **Router → Controller → Service → Repository → Model**. Se conservan el diccionario de códigos, AppError, el middleware único de errores, Winston, mocks y OpenAPI. Los errores mantienen `{status:"error",error:{code,message,details}}`, sin causas técnicas públicas. Las operaciones de archivos reutilizan el mismo contrato.

| Método | Ruta |
| --- | --- |
| GET / POST | `/api/users`, `/api/products`, `/api/orders`, `/api/deliveries` |
| GET / PATCH | `/api/users/:id`, `/api/products/:id`, `/api/orders/:id`, `/api/deliveries/:id` |
| DELETE | `/api/users/:id`, `/api/products/:id` (baja lógica; 204) |
| POST | `/api/uploads/validate` |
| GET | `/health`, `/api/docs/`, `/api/docs.json` |
| GET | `/api/mocks/users`, `/drivers`, `/orders`, `/deliveries`, `/scenario` (bajo `/api/mocks`) |
| POST | `/api/mocks/seed?resource=all&qty=5` (solo desarrollo/test habilitado) |
| GET | `/api/logger-test` (solo desarrollo/test habilitado) |

Para probar el flujo en Swagger: crear un usuario, crear un pedido con su `_id` como `user` y crear una entrega con el `_id` del pedido como `order`. Para asignarla, crear un usuario con rol DRIVER y actualizar la entrega con `driver` y `status=ASSIGNED`. DELIVERED requiere además `deliveredAt` ISO. Una entrega por pedido; los estados de pedido y entrega no se sincronizan automáticamente ni hay máquina de transiciones.

El seed usa `qty` y `resource` por query, no recibe entidades en el body y siempre agrega un lote nuevo. En replica set usa transacción; en standalone usa compensación por IDs del lote, sin garantizar atomicidad ante corte del proceso. Más detalles del CRUD inicial: [Módulo 1](docs/modulo-1.md).

Referencias: [Docker para Node.js](https://docs.docker.com/guides/nodejs/), [Multer](https://expressjs.com/en/resources/middleware/multer/), [manejo de errores Express](https://expressjs.com/en/guide/error-handling/) y [Node --env-file](https://nodejs.org/api/cli.html#--env-filefile).
