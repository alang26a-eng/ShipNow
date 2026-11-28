import { open } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { AppError } from '../utils/app-error.js';
import { assertId, pagination } from '../utils/validation.js';
import { FileRequiredError, InvalidFileTypeError } from '../errors/domain-errors.js';

// Verifica firma básica y calcula la huella con streams. No carga el archivo completo en RAM.
// La firma no reemplaza un antivirus ni la decodificación completa del formato.
export async function inspectUpload(file) {
  if (!file || file.size === 0) throw new FileRequiredError();
  const handle = await open(file.path, 'r');
  const header = Buffer.alloc(8);
  try { await handle.read(header, 0, header.length, 0); }
  finally { await handle.close(); }
  const detectedType = header.equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? 'image/png'
    : header.subarray(0, 3).equals(Buffer.from([255, 216, 255])) ? 'image/jpeg'
      : header.subarray(0, 5).toString('ascii') === '%PDF-' ? 'application/pdf' : null;
  if (detectedType !== file.mimetype) throw new InvalidFileTypeError();
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file.path)) hash.update(chunk);
  return { contentType: detectedType, size: file.size, sha256: hash.digest('hex'), stored: false };
}

export function createUploadService({ files, storage, owners, log }) {
  async function requireOwner(ownerType, ownerId) {
    assertId(ownerId);
    const definitions = { User: 'USER_NOT_FOUND', Order: 'ORDER_NOT_FOUND', Delivery: 'DELIVERY_NOT_FOUND' };
    if (!owners[ownerType] || !await owners[ownerType].findById(ownerId)) throw new AppError(definitions[ownerType]);
    return { ownerType, ownerId };
  }
  async function requireFile(ownerType, ownerId, fileId) {
    const owner = await requireOwner(ownerType, ownerId);
    assertId(fileId);
    const file = await files.find(owner, fileId);
    if (!file) throw new AppError('FILE_NOT_FOUND');
    return file;
  }
  return {
    async create(ownerType, ownerId, file) {
      const owner = await requireOwner(ownerType, ownerId);
      const info = await inspectUpload(file);
      const storageKey = await storage.save(file);
      try {
        const metadata = await files.create({ ...owner, category: ownerType === 'User' ? 'DOCUMENT' : 'PROOF',
          originalName: file.originalname.replace(/[^\p{L}\p{N}._ -]/gu, '_').slice(0, 120) || 'archivo',
          contentType: info.contentType, size: info.size, sha256: info.sha256, storageKey });
        log.info('Archivo asociado', { ownerType, ownerId, fileId: String(metadata._id) });
        return metadata;
      } catch (error) {
        try { await storage.remove(storageKey); }
        catch (cleanupError) { log.error('No se pudo limpiar un archivo sin metadatos', { storageKey, error: cleanupError }); }
        throw error;
      }
    },
    async list(ownerType, ownerId, query) { return files.list(await requireOwner(ownerType, ownerId), pagination(query)); },
    async download(ownerType, ownerId, fileId) {
      const metadata = await requireFile(ownerType, ownerId, fileId);
      return { metadata, stream: await storage.read(metadata.storageKey) };
    },
    async remove(ownerType, ownerId, fileId) {
      const file = await requireFile(ownerType, ownerId, fileId);
      // Si falla MongoDB después de borrar el archivo, el mismo DELETE puede reintentarse.
      await storage.remove(file.storageKey);
      await files.remove(fileId);
      log.info('Archivo eliminado', { ownerType, ownerId, fileId });
    }
  };
}
