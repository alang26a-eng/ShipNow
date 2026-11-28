import Model from '../models/file.model.js';
import { normalizePersistenceError } from '../errors/persistence-error.js';
const projection = { _id: 1, ownerType: 1, ownerId: 1, category: 1, originalName: 1,
  contentType: 1, size: 1, sha256: 1, createdAt: 1, updatedAt: 1 };
async function execute(operation) {
  try { return await operation(); }
  catch (error) { throw normalizePersistenceError(error); }
}
export default {
  create: data => execute(async () => {
    const row = await Model.create(data);
    return Object.fromEntries(Object.keys(projection).map(key => [key, row[key]]));
  }),
  list: (owner, { page, limit }) => execute(() => Model.find(owner, projection, { maxTimeMS: 5000 })
    .sort({ _id: 1 }).skip((page - 1) * limit).limit(limit).lean()),
  find: (owner, id) => execute(() => Model.findOne({ ...owner, _id: id }).select({ ...projection, storageKey: 1 }).lean()),
  remove: id => execute(() => Model.deleteOne({ _id: id }))
};
