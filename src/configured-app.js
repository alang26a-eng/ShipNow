import { createApp } from './app.js';
import logger from './config/logger.js';
import users from './repositories/user.repository.js';
import products from './repositories/product.repository.js';
import orders from './repositories/order.repository.js';
import deliveries from './repositories/delivery.repository.js';
import mocks from './repositories/mock.repository.js';
import files from './repositories/file.repository.js';
import { createFileStorage } from './repositories/file-storage.repository.js';
import { createUserService } from './services/user.service.js';
import { createProductService } from './services/product.service.js';
import { createShippingService } from './services/shipping.service.js';
import { createMockService } from './services/mock.service.js';
import { createUploadService } from './services/upload.service.js';

export function createConfiguredApp(config, log = logger, storage = createFileStorage(config.uploadDir)) {
  return createApp({
    userService: createUserService(users, { log }), productService: createProductService(products, { log }),
    orderService: createShippingService('order', orders, { users, deliveries, log }),
    deliveryService: createShippingService('delivery', deliveries, { users, orders, log }),
    mockService: createMockService(mocks, { seedEnabled: config.mockSeedEnabled, nodeEnv: config.nodeEnv, log }),
    uploadService: createUploadService({ files, storage, owners: { User: users, Order: orders, Delivery: deliveries }, log }),
    mocksEnabled: config.mocksEnabled, loggerTestEnabled: config.loggerTestEnabled, nodeEnv: config.nodeEnv, log
  });
}
