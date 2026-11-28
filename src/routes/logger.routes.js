import { Router } from 'express';
import { createSystemService } from '../services/system.service.js';
import { createSystemController } from '../controllers/system.controller.js';

export function createLoggerRoutes(log) {
  const router = Router();
  router.get('/', createSystemController(createSystemService('development', log)).testLogger);
  return router;
}
