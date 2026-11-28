import mongoose from 'mongoose';
import { UPLOAD_LIMITS, UPLOAD_TYPES } from '../config/uploads.js';

const schema = new mongoose.Schema({
  ownerType: { type: String, enum: ['User', 'Order', 'Delivery'], required: true },
  ownerId: { type: mongoose.Schema.Types.ObjectId, refPath: 'ownerType', required: true },
  category: { type: String, enum: ['DOCUMENT', 'PROOF'], required: true },
  originalName: { type: String, maxlength: 120, required: true },
  contentType: { type: String, enum: Object.keys(UPLOAD_TYPES), required: true },
  size: { type: Number, min: 1, max: UPLOAD_LIMITS.maxBytes, required: true },
  sha256: { type: String, match: /^[a-f0-9]{64}$/, required: true },
  storageKey: { type: String, required: true, unique: true, select: false }
}, { timestamps: true, versionKey: false });
schema.index({ ownerType: 1, ownerId: 1, _id: 1 });
export default mongoose.model('File', schema);
