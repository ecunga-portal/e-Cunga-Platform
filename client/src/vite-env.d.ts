/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base URL of the e-Cunga API. Falls back to the same-origin `/api` proxy when unset. */
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
