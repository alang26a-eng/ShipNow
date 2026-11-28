import { pipeline } from 'node:stream/promises';
import { createUploadHandler } from '../middlewares/upload.js';
import { inspectUpload } from '../services/upload.service.js';

export function createUploadController(service, ownerType) {
  return {
    validate: createUploadHandler(inspectUpload),
    create: createUploadHandler((file, req) => service.create(ownerType, req.params.id, file), { status: 201 }),
    list: async (req, res) => res.json({ data: await service.list(ownerType, req.params.id, req.query) }),
    remove: async (req, res) => { await service.remove(ownerType, req.params.id, req.params.fileId); res.status(204).end(); },
    async download(req, res) {
      const { metadata, stream } = await service.download(ownerType, req.params.id, req.params.fileId);
      res.set({ 'Content-Type': metadata.contentType, 'Content-Length': String(metadata.size),
        'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(metadata.originalName),
        'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      await pipeline(stream, res);
    }
  };
}
