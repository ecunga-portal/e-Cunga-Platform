import mongoose, { type InferSchemaType } from 'mongoose';

const portalMessageSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    companyId: { type: String, required: true, index: true },
    role: { type: String, required: true, index: true },
    userId: { type: String, ref: 'User', index: true },
    title: { type: String, required: true },
    body: { type: String, default: '' },
    from: { type: String, default: 'System' },
    scopeDepartment: { type: String, default: '' },
    scopeLocation: { type: String, default: '' },
    isRead: { type: Boolean, default: false },
  },
  { timestamps: true }
);

portalMessageSchema.index({ companyId: 1, createdAt: -1 });
portalMessageSchema.index({ userId: 1, createdAt: -1 });

export type PortalMessageRecord = InferSchemaType<typeof portalMessageSchema>;

export default mongoose.model('PortalMessage', portalMessageSchema);
