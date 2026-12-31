import jwt, { type JwtPayload } from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET || 'ecunga-dev-secret';

/** Claims carried by every auth token issued by this API. */
export interface AuthTokenPayload extends JwtPayload {
  sub: string;
  role: string;
  companyId: string;
  email: string;
  /** Clerk only: the department chosen at sign-in, for this session. */
  departmentId?: string;
}

/** Anything that identifies a user: an AuthUser, a lean User record or a User document. */
interface TokenSubject {
  id?: unknown;
  _id?: unknown;
  role: string;
  companyId?: unknown;
  email: string;
  /** Clerk only: department chosen at sign-in. */
  departmentId?: string | null;
}

function tokenUserId(user: TokenSubject) {
  const raw = user.id != null ? user.id : user._id;
  return raw != null ? String(raw) : '';
}

export function signAuthToken(user: TokenSubject) {
  const sub = tokenUserId(user);
  if (!sub) {
    throw new Error('Cannot issue auth token: missing user id.');
  }
  const companyId = user.companyId != null ? String(user.companyId) : '';
  return jwt.sign(
    {
      sub,
      role: user.role,
      companyId,
      email: user.email,
      ...(user.role === 'clerk' && user.departmentId ? { departmentId: String(user.departmentId) } : {}),
    },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

/** Verifies the signature and expiry. Throws on an invalid token. */
export function verifyAuthToken(token: string): AuthTokenPayload {
  const payload = jwt.verify(token, JWT_SECRET);
  // Other tokens signed with the same secret (Google sign-up) carry a `purpose` and never sign anyone in.
  if (typeof payload === 'string' || payload.purpose) {
    throw new Error('Unexpected token payload.');
  }
  return payload as AuthTokenPayload;
}

const GOOGLE_SIGNUP = 'google-signup';

/**
 * Proof that Google verified this email, for someone who has no account yet.
 * Registration accepts it instead of a password; it expires after 30 minutes.
 */
export function signGoogleSignupToken(email: string, fullName: string) {
  return jwt.sign({ purpose: GOOGLE_SIGNUP, email, fullName }, JWT_SECRET, { expiresIn: '30m' });
}

const CLERK_DEPARTMENT = 'clerk-department';

/**
 * For a clerk who signed in with Google: proves who they are while they choose today's
 * department, in place of the password a password sign-in sends again. Expires after 15 minutes.
 */
export function signDepartmentChoiceToken(userId: string) {
  return jwt.sign({ purpose: CLERK_DEPARTMENT, sub: userId }, JWT_SECRET, { expiresIn: '15m' });
}

/** Returns the user id. Throws if the token is invalid, expired or of another kind. */
export function verifyDepartmentChoiceToken(token: string): string {
  const payload = jwt.verify(token, JWT_SECRET);
  if (typeof payload === 'string' || payload.purpose !== CLERK_DEPARTMENT || typeof payload.sub !== 'string') {
    throw new Error('Unexpected token payload.');
  }
  return payload.sub;
}

/** Returns the Google-verified email. Throws if the token is invalid, expired or of another kind. */
export function verifyGoogleSignupToken(token: string): string {
  const payload = jwt.verify(token, JWT_SECRET);
  if (typeof payload === 'string' || payload.purpose !== GOOGLE_SIGNUP || typeof payload.email !== 'string') {
    throw new Error('Unexpected token payload.');
  }
  return payload.email;
}
