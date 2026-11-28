import { open } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { AppError } from '../utils/app-error.js';

// Verifica firma básica y calcula la huella con streams. No carga el archivo completo en RAM.
// La firma no reemplaza un antivirus ni la decodificación completa del formato.
export async function inspectUpload(file) {
  const handle = await open(file.path, 'r');
  const header = Buffer.alloc(8);
  try { await handle.read(header, 0, header.length, 0); }
  finally { await handle.close(); }
  const detectedType = header.equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? 'image/png'
    : header.subarray(0, 3).equals(Buffer.from([255, 216, 255])) ? 'image/jpeg'
      : header.subarray(0, 5).toString('ascii') === '%PDF-' ? 'application/pdf' : null;
  if (detectedType !== file.mimetype) throw new AppError('UPLOAD_TYPE_NOT_ALLOWED');
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file.path)) hash.update(chunk);
  return { contentType: detectedType, size: file.size, sha256: hash.digest('hex'), stored: false };
}
