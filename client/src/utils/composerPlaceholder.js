/**
 * Hinweistext im leeren Eingabefeld.
 * Schmal (Handy): kurz genug für eine Zeile — längere Texte brachen um und
 * wurden in der zweiten Zeile angeschnitten.
 * Copyright (c) 2026 Alexander Hubert
 * SPDX-License-Identifier: LicenseRef-Proprietary
 */

const WIDE = {
  vaultHits: "Treffer in der Leiste anwählen · Mit Auswahl senden",
  vault: "Wonach soll ich in den Unterlagen suchen?",
  "deep-search": "Deep Search Query… z. B. Compare Postgres 17 vs MySQL 9",
  swarm: "Thema eingeben — Swarm sucht und belegt mit Quellen",
  write: "Text oder Stichpunkte einfügen — optional mit Auftrag, z. B. „als E-Mail“",
  fork: "Optional: Directive für den Fork… (leer = nur Session branchen)",
};

const NARROW = {
  vaultHits: "Treffer anwählen, dann senden",
  vault: "In den Unterlagen suchen …",
  "deep-search": "Thema für Deep Search …",
  swarm: "Thema für Swarm …",
  write: "Text oder Stichpunkte …",
  fork: "Auftrag für den Fork …",
};

/** Text je Sendeart; leer = normale Nachricht. */
export function actionPlaceholder(action, { narrow = false, hits = false } = {}) {
  const key = action === "vault" && hits ? "vaultHits" : action;
  return (narrow ? NARROW : WIDE)[key] || "";
}
