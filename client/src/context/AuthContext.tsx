import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { apiFetch, apiPostFormWithProgress, getToken, readStoredUser, setSession } from '../api/client.ts';
import { isValidRole } from '../constants/rbac.ts';
import type { SessionUser } from '../types/user.ts';

interface AuthResponse {
  token?: string;
  user?: SessionUser;
}

/** A department of the clerk's own company, offered at sign-in. */
export interface SignInDepartment {
  id: string;
  name: string;
  location: string;
}

/** Returned by POST /auth/login when a clerk must choose a department before the session starts. */
export interface DepartmentChoice {
  requiresDepartment: true;
  companyName: string;
  assignedDepartment: string;
  departments: SignInDepartment[];
}

export interface LoginCredentials {
  email?: string;
  password?: string;
  /** Clerk who signed in with Google: proves who they are, in place of email and password. */
  departmentToken?: string;
  /** Clerk only: id of the department chosen at sign-in. */
  departmentId?: string;
}

export interface PendingRegistration {
  pendingApproval: true;
  message?: string;
  companyName?: string;
  email?: string;
  role?: string;
}

type RegisterResponse = AuthResponse & Partial<Omit<PendingRegistration, 'pendingApproval'>> & {
  pendingApproval?: boolean;
};

/** Fields sent to `POST /auth/register`; a `File` logo switches the request to multipart. */
export type RegisterPayload = Record<string, string | File | null | undefined>;

export interface ProfilePatch {
  fullName?: string;
  logoUrl?: string;
  [key: string]: unknown;
}

interface PasswordChange {
  currentPassword: string;
  newPassword: string;
}

export interface PasswordOtpResponse {
  message?: string;
  sent?: boolean;
}

export interface AuthContextValue {
  user: SessionUser | null;
  bootstrapping: boolean;
  /** Resolves to a department choice when a clerk has to pick a department first (no session yet). */
  login: (credentials: LoginCredentials) => Promise<SessionUser | DepartmentChoice>;
  /** With a logo file, `onUploadProgress` reports the upload (0–100). */
  register: (
    payload: RegisterPayload,
    options?: { onUploadProgress?: (percent: number) => void },
  ) => Promise<SessionUser | PendingRegistration>;
  logout: () => void;
  updateProfile: (patch: ProfilePatch) => Promise<SessionUser>;
  changePassword: (change: PasswordChange & { otp: string }) => Promise<void>;
  requestPasswordOtp: (change: PasswordChange) => Promise<PasswordOtpResponse | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function normalizeUser(user: SessionUser): SessionUser {
  return { ...user, canApproveRegistrations: Boolean(user.canApproveRegistrations) };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(() => readStoredUser());
  const [bootstrapping, setBootstrapping] = useState(() => Boolean(getToken()));

  useEffect(() => {
    const token = getToken();
    if (!token) {
      setUser(null);
      setBootstrapping(false);
      // Wake up the backend API from cold sleep in the background
      apiFetch('/health').catch(() => {});
      return;
    }
    let cancelled = false;
    // Fire health ping immediately so Render wakes in parallel with auth/me
    apiFetch('/health').catch(() => {});
    (async () => {
      setBootstrapping(true);
      try {
        const data = await apiFetch<AuthResponse | null>('/auth/me');
        if (cancelled) return;
        if (data?.user && isValidRole(data.user.role)) {
          const next = normalizeUser(data.user);
          setUser(next);
          setSession(token, next);
        } else {
          setSession(null, null);
          setUser(null);
        }
      } catch {
        if (!cancelled) {
          setSession(null, null);
          setUser(null);
        }
      } finally {
        if (!cancelled) setBootstrapping(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback<AuthContextValue['login']>(async (credentials) => {
    const data = await apiFetch<(AuthResponse & Partial<DepartmentChoice>) | null>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(credentials),
    });
    if (data?.requiresDepartment && Array.isArray(data.departments)) {
      return {
        requiresDepartment: true,
        companyName: data.companyName || '',
        assignedDepartment: data.assignedDepartment || '',
        departments: data.departments,
      };
    }
    if (!data?.token || !data?.user) throw new Error('Invalid login response');
    const next = normalizeUser(data.user);
    setSession(data.token, next);
    setUser(next);
    return next;
  }, []);

  const register = useCallback<AuthContextValue['register']>(async (payload, options) => {
    const isFile = payload.logo instanceof File;
    let body: FormData | string;
    const headers: Record<string, string> = {};

    if (isFile) {
      const form = new FormData();
      Object.entries(payload).forEach(([key, value]) => {
        if (value !== undefined && value !== null) {
          form.append(key, value);
        }
      });
      body = form;
      // Do NOT set Content-Type header; browser handles boundary
    } else {
      body = JSON.stringify(payload);
      headers['Content-Type'] = 'application/json';
    }

    const data =
      body instanceof FormData && options?.onUploadProgress
        ? await apiPostFormWithProgress<RegisterResponse | null>('/auth/register', body, options.onUploadProgress)
        : await apiFetch<RegisterResponse | null>('/auth/register', {
            method: 'POST',
            headers,
            body,
          });

    if (data?.pendingApproval) {
      return {
        pendingApproval: true,
        message: data.message,
        companyName: data.companyName,
        email: data.email,
        role: data.role,
      };
    }
    if (!data?.token || !data?.user) throw new Error('Invalid register response');
    const next = normalizeUser(data.user);
    setSession(data.token, next);
    setUser(next);
    return next;
  }, []);

  const logout = useCallback(() => {
    setSession(null, null);
    setUser(null);
  }, []);

  const updateProfile = useCallback<AuthContextValue['updateProfile']>(async (patch) => {
    const data = await apiFetch<AuthResponse | null>('/auth/me', { method: 'PATCH', body: JSON.stringify(patch) });
    if (!data?.user || !isValidRole(data.user.role)) throw new Error('Invalid profile response');
    const next = normalizeUser(data.user);
    const token = getToken();
    if (token) setSession(token, next);
    setUser(next);
    return next;
  }, []);

  const changePassword = useCallback<AuthContextValue['changePassword']>(async ({ currentPassword, newPassword, otp }) => {
    await apiFetch('/auth/me/password', {
      method: 'PATCH',
      body: JSON.stringify({ currentPassword, newPassword, otp }),
    });
  }, []);

  const requestPasswordOtp = useCallback<AuthContextValue['requestPasswordOtp']>(async ({ currentPassword, newPassword }) => {
    return await apiFetch<PasswordOtpResponse | null>('/auth/me/password-otp', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ user, bootstrapping, login, register, logout, updateProfile, changePassword, requestPasswordOtp }),
    [user, bootstrapping, login, register, logout, updateProfile, changePassword, requestPasswordOtp]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
