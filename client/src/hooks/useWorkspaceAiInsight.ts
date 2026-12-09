import { useCallback, useEffect, useState } from 'react';
import { ApiError, apiFetch, getToken } from '../api/client.ts';
import { useAuth } from '../context/AuthContext.tsx';

/** Mirrors `InsightSection` in the server's aiInsights service. */
export interface InsightSection {
  title: string;
  points?: string[];
}

export type InsightMetrics = Record<string, unknown>;

interface WorkspaceInsightResponse {
  body?: string | null;
  sections?: unknown;
  source?: string;
  refreshedAt?: string;
  cached?: boolean;
  metrics?: unknown;
}

function asMetrics(value: unknown): InsightMetrics | null {
  return value && typeof value === 'object' ? (value as InsightMetrics) : null;
}

/**
 * Fetches /api/insights/workspace (auth).
 * Returns structured sections (array) when Gemini returns JSON, plus a flat body string for fallback.
 * Empty body + source "disabled" when GEMINI_API_KEY is not set server-side.
 */
export function useWorkspaceAiInsight(scope: string | null | undefined, language: string) {
  const { user, bootstrapping } = useAuth();
  const [loading, setLoading] = useState(true);
  const [body, setBody] = useState<string | null>(null);
  const [sections, setSections] = useState<InsightSection[] | null>(null);
  const [source, setSource] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshedAt, setRefreshedAt] = useState<string | null>(null);
  const [cached, setCached] = useState(false);
  const [metrics, setMetrics] = useState<InsightMetrics | null>(null);

  const load = useCallback(async (opts: { refresh?: boolean } = {}) => {
    const bust = Boolean(opts.refresh);
    setLoading(true);
    setError(null);
    try {
      const q = new URLSearchParams({
        scope: String(scope || 'clerk'),
        language: language === 'kiny' ? 'kiny' : 'eng',
      });
      if (bust) q.set('refresh', '1');
      const data = await apiFetch<WorkspaceInsightResponse | null>(`/insights/workspace?${q}`);
      setBody(data?.body || null);
      setSections(Array.isArray(data?.sections) ? (data.sections as InsightSection[]) : null);
      setSource(data?.source || null);
      setRefreshedAt(data?.refreshedAt || null);
      setCached(Boolean(data?.cached));
      setMetrics(asMetrics(data?.metrics));
    } catch (e) {
      setBody(null);
      setSections(null);
      setSource('error');
      setError((e instanceof Error && e.message) || 'Failed');
      setRefreshedAt(null);
      setCached(false);
      setMetrics(e instanceof ApiError ? asMetrics(e.body?.metrics) : null);
    } finally {
      setLoading(false);
    }
  }, [scope, language]);

  useEffect(() => {
    if (bootstrapping || !user?.id || !getToken()) {
      setLoading(false);
      setBody(null);
      setSections(null);
      setSource(null);
      setError(null);
      return;
    }
    load();
  }, [load, bootstrapping, user?.id]);

  return {
    loading,
    body,
    sections,
    source,
    error,
    refreshedAt,
    cached,
    metrics,
    refresh: () => load({ refresh: true }),
    reload: load,
  };
}
