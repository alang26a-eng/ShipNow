import Model from '../models/delivery.model.js';
import { createRepository } from './base.repository.js';
const repository = createRepository(Model, {"_id":1,"createdAt":1,"updatedAt":1,"order":1,"driver":1,"status":1,"deliveredAt":1});
export default { ...repository, findByOrder: order => repository.findOne({ order }) };
