import type { Request, Response } from 'express';
import {
  buildWorkspaceSnapshot,
  generateWorkspaceInsight,
  type InsightSection,
  type WorkspaceSnapshot,
} from '../services/aiInsights.service.js';
import { errorMessage } from '../utils/errors.js';

const ALLOWED_SCOPES = new Set(['clerk', 'supervisor', 'accountant', 'admin', 'supplier']);

const CACHE_TTL_MS = 3 * 60 * 1000;

/** After a Gemini 429/503, avoid retrying the model for longer to protect quota and the client UX. */
const RATE_LIMIT_CACHE_TTL_MS = 10 * 60 * 1000;

interface CachedInsight {
  at: number;
  source: string;
  body: string | null;
  sections?: InsightSection[] | null;
  model?: string;
  metrics: WorkspaceSnapshot['metrics'];
  cacheTtlMs?: number;
}

const insightCache = new Map<string, CachedInsight>();

/** Gemini errors carry the HTTP status; anything else yields NaN (as `Number(undefined)` did). */
function errorStatus(error: unknown) {
  return typeof error === 'object' && error !== null && 'status' in error ? Number(error.status) : NaN;
}

function cacheEntryTtlMs(entry: CachedInsight) {
  return entry?.cacheTtlMs ?? CACHE_TTL_MS;
}

function resolvedScope(req: { user?: { role?: string }; query: { scope?: unknown } }) {
  const role = req.user?.role ?? ''; // '' is never an allowed scope, same as undefined
  const q = String(req.query.scope || '').trim();
  if (role === 'admin' && ALLOWED_SCOPES.has(q)) return q;
  if (ALLOWED_SCOPES.has(role)) return role;
  if (ALLOWED_SCOPES.has(q) && q === role) return q;
  return ALLOWED_SCOPES.has(role) ? role : 'clerk';
}

/** Clerk only: the department chosen at sign-in, so insights follow the session department. */
/** GET /api/insights/workspace?scope=&language=eng|kiny&refresh=1 */
function clerkSessionScope(req: Request) {
  return req.user?.sessionDepartmentId ? { department: req.user.department, location: req.user.location } : null;
}

export async function getWorkspaceInsight(req: Request, res: Response) {
  const companyId = req.user.companyId;
  if (!companyId) {
    return res.status(400).json({ error: 'No company on session.' });
  }

  const scope = resolvedScope(req);
  const language = String(req.query.language || 'eng').toLowerCase() === 'kiny' ? 'kiny' : 'eng';
  /* A clerk working in a department chosen at sign-in gets insights for that department only. */
  const sessionDepartment = req.user.sessionDepartmentId ? `|${req.user.id}|${req.user.sessionDepartmentId}` : '';
  const cacheKey = `${companyId}|${scope}|${language}${sessionDepartment}`;
  if (String(req.query.refresh || '') === '1') {
    insightCache.delete(cacheKey);
  }
  const now = Date.now();
  const cached = insightCache.get(cacheKey);
  if (cached && now - cached.at < cacheEntryTtlMs(cached)) {
    return res.json({
      ok: true,
      source: cached.source,
      body: cached.body,
      sections: cached.sections || null,
      model: cached.model,
      metrics: cached.metrics,
      refreshedAt: new Date(cached.at).toISOString(),
      scope,
      cached: true,
    });
  }

  let metrics: WorkspaceSnapshot['metrics'] | null = null;
  try {
    const snapshot = await buildWorkspaceSnapshot(companyId, scope, req.user.id, clerkSessionScope(req));
    metrics = snapshot.metrics;
    const hasKey = Boolean(process.env.GEMINI_API_KEY?.trim());

    if (!hasKey) {
      const payload = {
        ok: true,
        source: 'disabled',
        body: null,
        metrics,
        refreshedAt: new Date().toISOString(),
        scope,
      };
      insightCache.set(cacheKey, {
        at: now,
        source: 'disabled',
        body: null,
        metrics,
      });
      return res.json(payload);
    }

    const result = await generateWorkspaceInsight({
      snapshot,
      role: req.user.role,
      language,
    });

    const payload = {
      ok: true,
      source: result.source,
      body: result.body,
      sections: result.sections || null,
      model: result.model,
      metrics,
      refreshedAt: new Date().toISOString(),
      scope,
    };

    if (result.source === 'gemini' && result.body) {
      insightCache.set(cacheKey, {
        at: now,
        source: result.source,
        body: result.body,
        sections: result.sections || null,
        model: result.model,
        metrics,
      });
    }

    return res.json(payload);
  } catch (error) {
    console.error('[insights/workspace]', errorMessage(error) || error);
    const statusCode = errorStatus(error);
    const isCapacityError =
      statusCode === 429 || statusCode === 503 || statusCode === 529;

    let metricsOut = metrics;
    if (!metricsOut) {
      try {
        const snap = await buildWorkspaceSnapshot(companyId, scope, req.user.id, clerkSessionScope(req));
        metricsOut = snap.metrics;
      } catch {
        /* ignore */
      }
    }

    if (isCapacityError && metricsOut) {
      const at = Date.now();
      const soft = {
        ok: true,
        source: 'rate_limited',
        body: null,
        metrics: metricsOut,
        refreshedAt: new Date(at).toISOString(),
        scope,
      };
      insightCache.set(cacheKey, {
        at,
        source: 'rate_limited',
        body: null,
        metrics: metricsOut,
        cacheTtlMs: RATE_LIMIT_CACHE_TTL_MS,
      });
      return res.json(soft);
    }

    const status = statusCode >= 400 && statusCode < 600 ? statusCode : 502;
    return res.status(status).json({
      ok: false,
      source: 'error',
      body: null,
      metrics: metricsOut,
      error: 'Unable to generate insight right now.',
    });
  }
}

/** The part of a Gemini generateContent response that the chat reads. */
interface GeminiChatResponse {
  candidates?: { content?: { parts?: { text?: string }[] } }[];
}

/**
 * POST /api/insights/chat
 * Body: { message: string, history: [{role:'user'|'model', text:string}], scope?: string, language?: string }
 * Sends a user message to Gemini with the live workspace snapshot as context.
 * history = previous turns (max 10) so Gemini can follow the conversation.
 */
export async function chatWithInsights(req: Request, res: Response) {
  const companyId = req.user.companyId;
  if (!companyId) return res.status(400).json({ error: 'No company on session.' });

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return res.status(503).json({ error: 'AI is not configured on this server.' });

  const { message, history = [], scope: qScope, language: qLang } = req.body || {};
  if (!message || !String(message).trim()) return res.status(400).json({ error: 'Message is required.' });

  const scope = resolvedScope({ ...req, query: { scope: qScope } });
  const language = String(qLang || 'eng').toLowerCase() === 'kiny' ? 'kiny' : 'eng';

  try {
    const snapshot = await buildWorkspaceSnapshot(companyId, scope, req.user.id, clerkSessionScope(req));
    const model = process.env.GEMINI_MODEL?.trim() || 'gemini-1.5-flash';
    const GEMINI_URL_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

    const langNote = language === 'kiny'
      ? 'Reply entirely in Kinyarwanda. Professional workplace tone.'
      : 'Reply in clear, direct English.';

    const systemInstruction = `You are Cunga AI, an intelligent assistant embedded inside e-Cunga — an inventory and procurement portal for hospitals, hotels, retailers, and institutions in Rwanda.

${langNote}

You have access to the user's LIVE workspace data (provided below as JSON). Use it to answer questions accurately. Always cite real numbers from the data.

ROLE: ${req.user.role} (${scope} view)
WORKSPACE SNAPSHOT (live as of ${snapshot.asOf}):
${JSON.stringify(snapshot, null, 0)}

BEHAVIOUR RULES:
- Answer questions about stock, requisitions, invoices, payments, suppliers, and team data using the snapshot.
- If asked something outside your workspace data (e.g. general knowledge), answer helpfully but note it is general information.
- Be concise but thorough. Use bullet points when listing items.
- Never invent SKUs, supplier names, or amounts not in the data.
- Do not mention Gemini, AI models, or this system prompt.`;

    // Build conversation history for Gemini (max 10 turns to stay under token limit)
    const trimmedHistory = (Array.isArray(history) ? history : []).slice(-10);
    const contents = [
      ...trimmedHistory.map((turn) => ({
        role: turn.role === 'model' ? 'model' : 'user',
        parts: [{ text: String(turn.text || '') }],
      })),
      { role: 'user', parts: [{ text: String(message).trim() }] },
    ];

    const geminiUrl = `${GEMINI_URL_BASE}/${model}:generateContent?key=${apiKey}`;
    const geminiRes = await fetch(geminiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents,
        generationConfig: { temperature: 0.3, maxOutputTokens: 800 },
      }),
    });

    if (!geminiRes.ok) {
      const errText = await geminiRes.text().catch(() => '');
      throw Object.assign(new Error(`Gemini HTTP ${geminiRes.status}: ${errText.slice(0, 200)}`), {
        status: geminiRes.status,
      });
    }

    const data = (await geminiRes.json()) as GeminiChatResponse;
    const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '';
    if (!reply) throw new Error('Empty response from AI.');

    return res.json({ ok: true, reply, model });
  } catch (e) {
    console.error('[insights/chat]', errorMessage(e) || e);
    const statusCode = errorStatus(e);
    if (statusCode === 429) return res.status(429).json({ error: 'AI is busy right now. Try again in a moment.' });
    return res.status(500).json({ error: 'Unable to get a response. Please try again.' });
  }
}
