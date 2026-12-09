import mongoose, { type InferSchemaType } from 'mongoose';

const activityLogSchema = new mongoose.Schema(
  {
    companyId: { type: String, required: true, index: true },
    userId: { type: String, ref: 'User', required: true },
    action: { type: String, required: true },
    payload: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

activityLogSchema.index({ companyId: 1, createdAt: -1 });

export type ActivityLogRecord = InferSchemaType<typeof activityLogSchema>;

export default mongoose.model('ActivityLog', activityLogSchema);
