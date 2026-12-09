import mongoose, { type InferSchemaType } from 'mongoose';

const stockItemSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    companyId: { type: String, required: true, index: true },
    name: { type: String, required: true },
    sku: { type: String, default: '' },
    category: { type: String, default: 'Uncategorized' },
    subcategory: { type: String, default: '' },
    unit: { type: String, default: 'units' },
    quantity: { type: Number, default: 0 },
    minThreshold: { type: Number, default: 0 },
    maxThreshold: { type: Number, default: 0 },
    expiryDate: { type: String, default: '' },
    batchNumber: { type: String, default: '' },
    location: { type: String, default: '' },
    /** Department / cost centre — often set by supervisor when registering stock. */
    department: { type: String, default: '' },
    ownerId: { type: String, ref: 'User', required: true },
  },
  { timestamps: true }
);

export type StockItemRecord = InferSchemaType<typeof stockItemSchema>;

export default mongoose.model('StockItem', stockItemSchema);
