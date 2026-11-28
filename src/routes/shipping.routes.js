import { Router } from 'express';
import { createShippingController } from '../controllers/shipping.controller.js';
export function createShippingRoutes(service) {
  const router = Router();
  const controller = createShippingController(service);
  router.get('/', controller.list);
  if (service.tracking) router.get('/:id/tracking', controller.tracking);
  router.get('/:id', controller.get);
  router.post('/', controller.create);
  router.patch('/:id', controller.update);
  router.delete('/:id', controller.remove);
  return router;
}
