import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { KinyMaintenanceModal } from './KinyMaintenanceModal.tsx';
import { TRANSLATIONS } from './translations.ts';

const STORAGE_KEY = 'ecunga-language';

export type Language = keyof typeof TRANSLATIONS;

export type TranslateVars = Record<string, string | number | null | undefined>;

/** Dotted paths whose translation is a list of strings (e.g. pricing bullet points). */
type ListKeys<T, Prefix extends string = ''> = {
  [K in keyof T & string]: T[K] extends readonly string[]
    ? `${Prefix}${K}`
    : T[K] extends object
      ? ListKeys<T[K], `${Prefix}${K}.`>
      : never;
}[keyof T & string];

export type TranslationListKey = ListKeys<typeof TRANSLATIONS.eng>;

/** Looks up a dotted key, falling back to English and then to the key itself. */
export interface Translate {
  (key: TranslationListKey): string[];
  (key: string, vars?: TranslateVars): string;
}

export interface I18nContextValue {
  language: Language;
  setLanguage: (next: string) => void;
  t: Translate;
}

const I18nContext = createContext<I18nContextValue | null>(null);

function getNested(obj: unknown, path: string): unknown {
  if (!obj || !path) return undefined;
  return path.split('.').reduce<unknown>(
    (acc, key) =>
      acc && typeof acc === 'object' && (acc as Record<string, unknown>)[key] !== undefined
        ? (acc as Record<string, unknown>)[key]
        : undefined,
    obj
  );
}

function interpolate(template: unknown, vars?: TranslateVars): unknown {
  if (!vars || typeof template !== 'string') return template;
  return template.replace(/\{(\w+)\}/g, (_, name: string) => (vars[name] !== undefined && vars[name] !== null ? String(vars[name]) : ''));
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [kinyMaintenanceOpen, setKinyMaintenanceOpen] = useState(false);
  const [language, setLanguageInternal] = useState<Language>(() => {
    if (typeof window === 'undefined') return 'eng';
    const stored = window.localStorage.getItem(STORAGE_KEY);
    // Kinyarwanda copy is not complete — default to English (migrate saved `kiny`).
    if (stored === 'kiny') return 'eng';
    return stored === 'eng' ? 'eng' : 'eng';
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(STORAGE_KEY, language);
  }, [language]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.localStorage.getItem(STORAGE_KEY) === 'kiny') {
      window.localStorage.setItem(STORAGE_KEY, 'eng');
    }
  }, []);

  const setLanguage = useCallback((next: string) => {
    if (next === 'kiny') {
      setKinyMaintenanceOpen(true);
      return;
    }
    if (next === 'eng') {
      setLanguageInternal('eng');
    }
  }, []);

  const dismissKinyMaintenance = useCallback(() => setKinyMaintenanceOpen(false), []);

  const t = useCallback(
    // Translation files are plain data, so the overloads are asserted rather than inferred.
    ((key: string, vars?: TranslateVars) => {
      const bundle = TRANSLATIONS[language] || TRANSLATIONS.eng;
      let str = getNested(bundle, key);
      if (str === undefined || str === null) {
        str = getNested(TRANSLATIONS.eng, key);
      }
      if (str === undefined || str === null) return key;
      return interpolate(str, vars);
    }) as Translate,
    [language]
  );

  const value = useMemo<I18nContextValue>(() => ({ language, setLanguage, t }), [language, setLanguage, t]);
  return (
    <I18nContext.Provider value={value}>
      {children}
      <KinyMaintenanceModal open={kinyMaintenanceOpen} onClose={dismissKinyMaintenance} t={t} />
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used within I18nProvider');
  }
  return ctx;
}
