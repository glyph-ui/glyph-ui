/**
 * Texte der Befehlsliste aufbereiten.
 * Copyright (c) 2026 Alexander Hubert
 * SPDX-License-Identifier: MIT
 */

/** YAML-Reste („>-“, „|“) und Zeilenumbrüche aus Beschreibungen entfernen. */
export function cleanDescription(text) {
  return String(text || "")
    .replace(/^\s*[>|][-+]?\s*/, "")
    .replace(/\s+/g, " ")
    .trim();
}

/*
  glyph-ui.com: kurze deutsche Texte ohne Fachbegriffe (Design-Runde 2026-12-19,
  vom Nutzer freigegeben). Ausgeblendet werden Werkzeuge für Code und Dateien
  sowie alles, was in die Wissenssammlung schreibt — die Web-Fläche liest nur.
*/
export const WEB_SKILL_TEXT = {
  "5-whys":
    "Ursachen finden: fünf Warum-Fragen führen zur eigentlichen Ursache eines Problems.",
  "5-whys-mirror":
    "Ursachen gemeinsam erkunden: Glyph fragt Schritt für Schritt nach und bietet Antworten zur Auswahl.",
  grilling:
    "Plan prüfen: Glyph stellt kritische Fragen, bis die Idee wirklich durchdacht ist.",
  "stop-slop": "Knapp schreiben: Kern zuerst, keine Floskeln, nichts Erfundenes.",
  pdf: "PDF auswerten: Text und Tabellen aus einer PDF herausziehen.",
  docx: "Word-Dokument: Bericht oder Brief als Word-Datei aufsetzen.",
  "optionen-vergleichen":
    "Optionen vergleichen: Glyph beleuchtet eine Frage aus 2–4 Blickwinkeln und fasst die Abwägung zusammen.",
};

export const WEB_HIDDEN_SKILLS = new Set([
  "review",
  "grill-with-docs",
  "merken",
  "vault-ingest",
]);

/** Skills für glyph-ui.com: Ausgeblendete weg, deutsche Kurztexte, keine Args-Zeile. */
export function webSkills(skills) {
  return (skills || [])
    .filter((s) => {
      const name = String(s?.name || "").replace(/^\//, "");
      return name && !WEB_HIDDEN_SKILLS.has(name);
    })
    .map((s) => {
      const name = String(s.name).replace(/^\//, "");
      const text = WEB_SKILL_TEXT[name];
      return text ? { ...s, description: text, inputHint: undefined } : s;
    });
}

/**
 * Startet diese Nachricht einen Ablauf (eigener Skill, „/name …“)? Spiegelt die
 * Regel der °_Agent-Brücke (server/skillExpand.mjs): nur Skills aus dem eigenen
 * Ordner, auf dem Web nur freigegebene. Liefert den Namen oder null.
 */
export function skillCallName(text, skills, { web = false } = {}) {
  const m = /^\s*\/([a-z0-9][a-z0-9_-]*)(?:\s|$)/i.exec(String(text || ""));
  if (!m) return null;
  const name = m[1].toLowerCase();
  const hit = (skills || []).find(
    (s) => String(s?.name || "").replace(/^\//, "").toLowerCase() === name,
  );
  if (!hit || hit.source !== "user") return null;
  if (web && hit.customer !== true) return null;
  return name;
}
