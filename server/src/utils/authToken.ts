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
  if (typeof payload === 'string') {
    throw new Error('Unexpected token payload.');
  }
  return payload as AuthTokenPayload;
}
