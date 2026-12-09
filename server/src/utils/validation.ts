/** Small, dependency-free input validators shared by controllers. */

export function isNonEmptyString(v: unknown, max: number): v is string {
  if (typeof v !== 'string') return false;
  const t = v.trim();
  return t.length > 0 && t.length <= max;
}

export function isValidEmail(email: unknown): email is string {
  if (typeof email !== 'string') return false;
  const trimmed = email.trim();
  return trimmed.length > 0 && 
         trimmed.length <= 254 && 
         /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

export function isBlank(value: unknown) {
  return !String(value || '').trim();
}
