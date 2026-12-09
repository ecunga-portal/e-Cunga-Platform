/**
 * Fallback when the API is offline: no fabricated threads, directory entries, or attachments.
 * With MongoDB, messaging uses LiveMessagingPanel and workspace users from the API.
 */

export function getPortalThreads(): never[] {
  return [];
}

export function getPortalAttachments(): never[] {
  return [];
}

export const DIRECTORY: Record<'supervisors' | 'clerks' | 'accountants' | 'suppliers', never[]> = {
  supervisors: [],
  clerks: [],
  accountants: [],
  suppliers: [],
};
