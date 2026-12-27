/**
 * Copyright (c) 2026 Alexander Hubert
 * SPDX-License-Identifier: LicenseRef-Proprietary
 */

/**
 * Write-Antwort als Karte: fertiger Text zum Kopieren, Hinweise, Folgeaufträge.
 *
 * Die Engine liefert den reinen Text als Antwort und Hinweise/Optionen im
 * Trace (`trace.mode === "write"`, `trace.write`). Fehlt der Trace (z. B. nach
 * dem Neuladen einer gespeicherten Session), bleibt es eine normale Antwort.
 *
 * @param {{ text?: string, streaming?: boolean, trace?: any } | null | undefined} m
 * @returns {{ text: string, notes: string[], options: string[] } | null}
 */
export function writeCardData(m) {
  if (!m || m.streaming) return null;
  const tr = m.trace;
  if (!tr || tr.mode !== "write" || !tr.write || typeof tr.write !== "object") {
    return null;
  }
  const text = String(m.text || "").trim();
  if (!text) return null;
  const clean = (list, max) =>
    (Array.isArray(list) ? list : [])
      .map((x) => String(x || "").trim())
      .filter(Boolean)
      .slice(0, max);
  return {
    text,
    notes: clean(tr.write.notes, 3),
    options: clean(tr.write.options, 5),
  };
}

/**
 * Absätze an Leerzeilen trennen; einfache Zeilenumbrüche (Anrede, Gruß,
 * Aufzählung) bleiben im Absatz erhalten. Kopiert wird der Originaltext.
 * @param {string} text
 * @returns {string[]}
 */
export function writeParagraphs(text) {
  return String(text || "")
    .split(/\n\s*\n/)
    .map((p) => p.replace(/^\n+|\n+$/g, ""))
    .filter((p) => p.trim());
}
