import type { SessionUser } from '../types/user.ts';

const TOKEN_KEY = 'ecunga_token';
const USER_KEY = 'ecunga_user';

/** Error payload shape the API sends on non-2xx responses. */
export interface ApiErrorBody {
  error?: string;
  code?: string;
  hint?: string;
  [key: string]: unknown;
}

/** Thrown by `apiFetch` / `apiUploadMedia` for non-2xx responses. */
export class ApiError extends Error {
  readonly status: number;
  readonly body: ApiErrorBody | null;

  constructor(message: string, status: number, body: ApiErrorBody | null = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

export type ApiFetchOptions = Omit<RequestInit, 'headers'> & {
  headers?: Record<string, string>;
};

/** Production (Netlify): set VITE_API_URL to Render API origin, e.g. https://e-cunga-platform-b6so.onrender.com — no trailing slash. */
function apiOrigin(): string {
  const raw: unknown = import.meta.env.VITE_API_URL;
  if (typeof raw !== 'string' || !raw.trim()) return '';
  const base = raw.replace(/\/+$/, '');
  if (import.meta.env.DEV && /^https?:\/\/(127\.0\.0\.1|localhost):5000$/i.test(base)) {
    return '';
  }
  return base;
}

/** Resolve `/api/...` or `http(s)://...` for fetch. */
export function resolveApiUrl(path: string): string {
  if (typeof path !== 'string') return '/api';
  if (/^https?:\/\//i.test(path)) return path;
  const suffix = path.startsWith('/api') ? path : `/api${path.startsWith('/') ? path : `/${path}`}`;
  const origin = apiOrigin();
  if (!origin) return suffix;
  return `${origin}${suffix}`;
}

export function getToken(): string | null {
  return sessionStorage.getItem(TOKEN_KEY);
}

export function setSession(token: string | null, user: SessionUser | null): void {
  if (token) sessionStorage.setItem(TOKEN_KEY, token);
  else sessionStorage.removeItem(TOKEN_KEY);
  if (user) sessionStorage.setItem(USER_KEY, JSON.stringify(user));
  else sessionStorage.removeItem(USER_KEY);
}

export function readStoredUser(): SessionUser | null {
  try {
    const raw = sessionStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as SessionUser) : null;
  } catch {
    return null;
  }
}

/** Parse a response body; non-JSON text becomes `{ error: text }`. */
function parseBody(text: string): unknown {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return { error: text || 'Invalid response' };
  }
}

function errorBody(data: unknown): ApiErrorBody | null {
  return data && typeof data === 'object' ? (data as ApiErrorBody) : null;
}

export async function apiFetch<T = unknown>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = { ...(options.headers || {}) };
  if (!headers['Content-Type'] && options.body && typeof options.body === 'string') {
    headers['Content-Type'] = 'application/json';
  }
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(resolveApiUrl(path), {
    ...options,
    headers,
  });

  const data = parseBody(await res.text());

  if (!res.ok) {
    const body = errorBody(data);
    throw new ApiError(body?.error || res.statusText || 'Request failed', res.status, body);
  }
  return data as T;
}

function parseUploadResponse<T>(xhr: XMLHttpRequest): T {
  const data = parseBody(xhr.responseText || '');
  if (xhr.status < 200 || xhr.status >= 300) {
    throw new ApiError(errorBody(data)?.error || xhr.statusText || 'Upload failed', xhr.status);
  }
  return data as T;
}

/**
 * POST a multipart form and report upload progress (0–100). Use it when the form carries
 * a file worth showing progress for; otherwise `apiFetch` is enough.
 */
export function apiPostFormWithProgress<T = unknown>(
  path: string,
  form: FormData,
  onProgress: (percent: number) => void,
): Promise<T> {
  const token = getToken();
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', resolveApiUrl(path));
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onload = () => {
      const data = parseBody(xhr.responseText || '');
      if (xhr.status < 200 || xhr.status >= 300) {
        const body = errorBody(data);
        reject(new ApiError(body?.error || xhr.statusText || 'Request failed', xhr.status, body));
        return;
      }
      resolve(data as T);
    };
    xhr.onerror = () => reject(new Error('Network error. Check your connection and try again.'));
    xhr.send(form);
  });
}

/** Mirrors the 201 body of `POST /api/media/upload`. */
export interface UploadedMedia {
  url: string;
  secure_url: string;
  publicId: string;
  resourceType: string;
  format: string;
  bytes: number;
  originalName: string;
}

interface UploadOptions {
  onProgress?: (percent: number) => void;
}

/** Multipart upload to `/api/media/upload` (Cloudinary). Optional `onProgress(0–100)`. */
export function apiUploadMedia(file: Blob, options: UploadOptions = {}): Promise<UploadedMedia> {
  const { onProgress } = options;
  const token = getToken();
  const url = resolveApiUrl('/media/upload');

  if (typeof onProgress === 'function') {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', url);
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) {
          onProgress(Math.round((event.loaded / event.total) * 100));
        }
      };
      xhr.onload = () => {
        try {
          resolve(parseUploadResponse<UploadedMedia>(xhr));
        } catch (err) {
          reject(err);
        }
      };
      xhr.onerror = () => reject(new Error('Upload failed — network error'));
      xhr.onabort = () => reject(new Error('Upload cancelled'));
      const fd = new FormData();
      fd.append('file', file);
      xhr.send(fd);
    });
  }

  const fd = new FormData();
  fd.append('file', file);
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  return fetch(url, { method: 'POST', headers, body: fd }).then(async (res) => {
    const data = parseBody(await res.text());
    if (!res.ok) {
      throw new ApiError(errorBody(data)?.error || res.statusText || 'Upload failed', res.status);
    }
    return data as UploadedMedia;
  });
}

// ── Proactive server warm-up ─────────────────────────────────────────────────
// Fire a lightweight health ping as soon as this module loads (before any
// component mounts) so Render's free-tier service wakes up immediately.
if (typeof window !== 'undefined') {
  // Use keepalive:true so the ping completes even if the page navigates away
  fetch(`${apiOrigin()}/api/health`, { method: 'GET', keepalive: true })
    .catch(() => { /* silent — only purpose is to wake the server */ });
}
