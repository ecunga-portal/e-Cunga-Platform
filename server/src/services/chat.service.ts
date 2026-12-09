import crypto from 'node:crypto';
import User from '../models/User.js';

/** Direct-message (chat) domain helpers: thread ids, previews, participant checks. */

export function makeThreadId(companyId: string, userA: string, userB: string) {
  const pair = [String(userA), String(userB)].sort().join('|');
  const h = crypto.createHash('sha256').update(`${companyId}|${pair}`).digest('hex').slice(0, 32);
  return `thr_${h}`;
}

export function snippetFromMessage(body: unknown, media?: readonly { resourceType?: string | null }[] | null) {
  if (body && String(body).trim()) {
    const t = String(body).trim();
    return t.length > 120 ? `${t.slice(0, 120)}…` : t;
  }
  if (media && media.length) {
    const r = media[0].resourceType || 'file';
    if (r === 'image') return 'Photo';
    if (r === 'video') return 'Video';
    return 'File';
  }
  return 'Message';
}

export async function loadNameMap(
  companyId: string,
  ids: readonly (string | null | undefined)[]
): Promise<Record<string, string>> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return {};
  const rows = await User.find({ companyId, _id: { $in: unique } })
    .select('fullName')
    .lean();
  return Object.fromEntries(rows.map((u) => [u._id, u.fullName || 'User']));
}

export function assertParticipant(thread: { participantIds: readonly string[] }, userId: unknown) {
  return thread.participantIds.includes(String(userId));
}
