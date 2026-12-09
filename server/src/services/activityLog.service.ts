import ActivityLog from '../models/ActivityLog.js';
import { errorMessage } from '../utils/errors.js';

export async function logActivity(
  companyId: string,
  userId: string,
  action: string,
  payload: Record<string, unknown> = {}
) {
  try {
    await ActivityLog.create({
      companyId,
      userId,
      action,
      payload,
    });
  } catch (error) {
    console.error('Failed to log activity:', errorMessage(error));
  }
}
