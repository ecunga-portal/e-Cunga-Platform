import mongoose from 'mongoose';
import { errorMessage } from '../utils/errors.js';

export interface DatabaseStatus {
  connected: boolean;
  reason: string;
}

/**
 * Connects to MongoDB using MONGODB_URI. Never throws: when the URI is missing or the
 * connection fails the API starts in "demo mode" and DB-backed routes answer 503.
 */
export async function connectDatabase(): Promise<DatabaseStatus> {
  const mongoUri = process.env.MONGODB_URI?.trim();
  if (!mongoUri) {
    return { connected: false, reason: 'No MONGODB_URI provided. Running in demo mode.' };
  }

  try {
    await mongoose.connect(mongoUri, {
      serverSelectionTimeoutMS: 10000,
      socketTimeoutMS: 45000,
      connectTimeoutMS: 15000,
      maxPoolSize: 10,
      minPoolSize: 2,
      heartbeatFrequencyMS: 10000,
    });
    return { connected: true, reason: 'MongoDB connected.' };
  } catch (error) {
    return {
      connected: false,
      reason: `MongoDB unavailable. Running in demo mode. ${errorMessage(error)}`,
    };
  }
}

export function isDatabaseReady() {
  return mongoose.connection.readyState === 1;
}
