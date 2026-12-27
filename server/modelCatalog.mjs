/**
 * Modellkatalog von OpenRouter: Kontextfenster je Modell, automatisch.
 *
 * Der LVL-Balken soll das Fenster des Modells zeigen, das gerade antwortet,
 * ohne Handtabelle. OpenRouter liefert es öffentlich unter /models
 * (ohne Schlüssel, ohne Nutzerdaten). Einmal laden, 12 h im Speicher halten;
 * fällt der Abruf aus, bleibt der letzte Stand bzw. die Handtabelle.
 *
 * Copyright (c) 2026 Alexander Hubert
 * SPDX-License-Identifier: LicenseRef-Proprietary
 */

const TTL_MS = 12 * 60 * 60 * 1000;
const FAIL_RETRY_MS = 10 * 60 * 1000;

/**
 * @param {{ fetchImpl?: typeof fetch, baseUrl?: string, now?: () => number, timeoutMs?: number }} [opts]
 */
export function createModelCatalog(opts = {}) {
  const fetchImpl = opts.fetchImpl || globalThis.fetch;
  const now = opts.now || Date.now;
  const timeoutMs = opts.timeoutMs ?? 12000;
  /** @type {Map<string, { contextLength: number }>} */
  let byId = new Map();
  /** @type {number | null} */
  let loadedAt = null;
  /** @type {number | null} */
  let failedAt = null;
  /** @type {Promise<void> | null} */
  let inflight = null;

  function baseUrl() {
    return String(
      opts.baseUrl || process.env.OPENROUTER_URL || "https://openrouter.ai/api/v1",
    ).replace(/\/$/, "");
  }

  async function refresh() {
    if (!fetchImpl) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetchImpl(`${baseUrl()}/models`, {
        headers: { Accept: "application/json" },
        signal: ctrl.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const next = new Map();
      for (const m of Array.isArray(data?.data) ? data.data : []) {
        const id = String(m?.id || "").trim();
        const cl = Number(m?.context_length);
        if (id && Number.isFinite(cl) && cl > 0) {
          next.set(id, { contextLength: Math.round(cl) });
        }
      }
      if (next.size) {
        byId = next;
        loadedAt = now();
        failedAt = null;
      } else {
        failedAt = now();
      }
    } catch {
      failedAt = now();
    } finally {
      clearTimeout(t);
    }
  }

  function stale() {
    if (loadedAt != null && now() - loadedAt <= TTL_MS) return false;
    return failedAt == null || now() - failedAt > FAIL_RETRY_MS;
  }

  /**
   * Kontextfenster eines Modells oder null (unbekannt / offline).
   * @param {string} modelId z. B. "mistralai/mistral-5-nano"
   * @returns {Promise<number | null>}
   */
  async function contextLength(modelId) {
    const id = String(modelId || "").trim();
    if (!id) return null;
    if (stale()) {
      inflight ||= refresh().finally(() => {
        inflight = null;
      });
      await inflight;
    }
    return byId.get(id)?.contextLength ?? null;
  }

  return { contextLength };
}

export const modelCatalog = createModelCatalog();
