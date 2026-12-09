import mongoose, { type InferSchemaType } from 'mongoose';

const consumptionSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    companyId: { type: String, required: true, index: true },
    itemId: { type: String, required: true },
    itemName: { type: String, required: true },
    quantity: { type: Number, required: true },
    unit: { type: String, default: 'units' },
    location: { type: String, default: '' },
    department: { type: String, default: '' },
    clerkId: { type: String, ref: 'User', required: true },
    purpose: { type: String, default: '' },
    /** Distinguishes chargeable bills from operational usage logs (both reduce on-hand). */
    consumptionKind: { type: String, enum: ['usage', 'bill', 'general'], default: 'general' },
    relatedRequisitionId: { type: String, default: '' },
  },
  { timestamps: true }
);

consumptionSchema.index({ companyId: 1, createdAt: -1 });

export type ConsumptionRecord = InferSchemaType<typeof consumptionSchema>;

export default mongoose.model('Consumption', consumptionSchema);
