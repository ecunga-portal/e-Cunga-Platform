import type { getMongoUserById } from '../services/auth.service.js';

/** The signed-in user, exactly as `requireAuth` loads it (profile + resolved permissions). */
export type AuthUser = NonNullable<Awaited<ReturnType<typeof getMongoUserById>>>;

declare global {
  namespace Express {
    interface Request {
      /**
       * Set by `requireAuth`. Typed as always present because nearly every route sits behind
       * `requireAuth`; public routes must not read it (or must use `req.user?.`).
       */
      user: AuthUser;
    }
  }
}
