import { Router } from 'express';
import { createUploadController } from '../controllers/upload.controller.js';

export function createUploadRoutes(service) {
  const router = Router();
  router.post('/validate', createUploadController(service).validate);
  return router;
}

export function createAttachmentRoutes(service, ownerType) {
  const router = Router({ mergeParams: true });
  const controller = createUploadController(service, ownerType);
  router.post('/', controller.create);
  router.get('/', controller.list);
  router.get('/:fileId/content', controller.download);
  router.delete('/:fileId', controller.remove);
  return router;
}
