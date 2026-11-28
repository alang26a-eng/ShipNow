import { Router } from 'express';
import { createUploadHandler } from '../middlewares/upload.js';
import { inspectUpload } from '../services/upload.service.js';

export function createUploadRoutes() {
  const router = Router();
  router.post('/validate', createUploadHandler(inspectUpload));
  return router;
}
