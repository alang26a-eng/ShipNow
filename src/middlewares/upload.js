import multer from 'multer';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, extname } from 'node:path';
import { UPLOAD_LIMITS, UPLOAD_TYPES } from '../config/uploads.js';
import { AppError } from '../utils/app-error.js';
import { FileRequiredError, InvalidFileTypeError } from '../errors/domain-errors.js';
const processUploads = { active: 0 };

export function createUploadHandler(inspect, { temporaryRoot = tmpdir(), maxBytes = UPLOAD_LIMITS.maxBytes,
  maxConcurrent = UPLOAD_LIMITS.maxConcurrent, status = 200 } = {}) {
  const parse = multer({
    storage: multer.diskStorage({
      destination: (req, file, done) => done(null, req.uploadDirectory),
      filename: (req, file, done) => done(null, 'payload')
    }),
    limits: { fileSize: maxBytes, files: 1, fields: 0, parts: 1, fieldNameSize: 50 },
    fileFilter(req, file, done) {
      if (!UPLOAD_TYPES[file.mimetype]?.includes(extname(file.originalname).toLowerCase()))
        return done(new InvalidFileTypeError());
      done(null, true);
    }
  }).single('file');
  return async (req, res) => {
    if (!req.is('multipart/form-data')) throw new AppError('UPLOAD_INVALID');
    if (processUploads.active >= maxConcurrent) throw new AppError('UPLOAD_BUSY');
    processUploads.active++;
    let directory;
    let result;
    try {
      directory = await mkdtemp(join(temporaryRoot, 'shipnow-upload-'));
      req.uploadDirectory = directory;
      await new Promise((resolve, reject) => parse(req, res, error => error ? reject(error) : resolve()));
      if (!req.file) throw new FileRequiredError();
      result = await inspect(req.file, req);
    } catch (error) {
      if (error instanceof multer.MulterError)
        throw new AppError(error.code === 'LIMIT_FILE_SIZE' ? 'UPLOAD_TOO_LARGE' : 'UPLOAD_INVALID');
      // Busboy informa estos fallos sin MulterError; no devolver su mensaje técnico.
      if (/^(Multipart:|Unexpected end of (form|file))/.test(error.message)) throw new AppError('UPLOAD_INVALID');
      if (['ENOSPC','EACCES','ENOTDIR','EROFS','EMFILE'].includes(error.code)) throw new AppError('UPLOAD_STORAGE_UNAVAILABLE', { cause: error });
      throw error;
    } finally {
      try { if (directory) await rm(directory, { recursive: true, force: true }); }
      finally { processUploads.active--; }
    }
    // Responder después de limpiar: nunca se promete una URL de almacenamiento permanente.
    res.status(status).json({ data: result });
  };
}
