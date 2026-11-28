import mongoose from 'mongoose';
import { ORDER_PRIORITIES, ORDER_STATUSES } from '../constants/index.js';

const schema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  description: { type: String, required: true, trim: true, maxlength: 300 },
  pickupAddress: { type: String, required: true, trim: true, maxlength: 120 },
  deliveryAddress: { type: String, required: true, trim: true, maxlength: 120 },
  weightKg: { type: Number, required: true, min: 0.01 },
  items: { type: [{ _id: false, description: { type: String, required: true, maxlength: 120 }, quantity: { type: Number, required: true, min: 1, validate: Number.isSafeInteger } }], default: [], validate: value => value.length <= 100 },
  status: { type: String, enum: Object.values(ORDER_STATUSES), default: ORDER_STATUSES.PENDING },
  priority: { type: String, enum: Object.values(ORDER_PRIORITIES), default: ORDER_PRIORITIES.NORMAL },
  deletedAt: { type: Date, default: null, select: false },
  mockBatchId: { type: String, select: false, index: true }
}, { timestamps: true, versionKey: false });

schema.index({ deletedAt: 1, _id: 1 });
schema.index({ deletedAt: 1, status: 1, _id: 1 });
export default mongoose.model('Order', schema);
