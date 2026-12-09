import mongoose, { type InferSchemaType } from 'mongoose';

const passwordResetSchema = new mongoose.Schema(
  {
    userId: { type: String, ref: 'User', required: true },
    tokenHash: { type: String, required: true, index: true },
    expiresAt: { type: Date, required: true },
    used: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export type PasswordResetRecord = InferSchemaType<typeof passwordResetSchema>;

export default mongoose.model('PasswordReset', passwordResetSchema);
