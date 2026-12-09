import mongoose, { type InferSchemaType } from 'mongoose';

/** Atomic sequence for auto-incrementing numeric IDs (e.g. user record numbers). */
const counterSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    seq: { type: Number, default: 0 },
  },
  { collection: 'counters' }
);

export type CounterRecord = InferSchemaType<typeof counterSchema>;

export default mongoose.model('Counter', counterSchema);
