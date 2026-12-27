/**
 * Slash-Skills für °_Agent: Anleitung (SKILL.md) an die Nachricht hängen.
 *
 * Befund 2026-12-19: °_Agent bekam bei „/5-whys …“ nur diesen Text — die
 * Skill-Anleitung wurde nie mitgeschickt (Grok liest Skills selbst, °_Agent
 * nicht). Jetzt hängt die ACP-Brücke die Anleitung an, und zwar nur für
 * eigene Skills (`source: "user"`): Grok-Bundled-Skills beschreiben Werkzeuge,
 * die °_Agent nicht hat. Auf der Web-Fläche zusätzlich nur freigegebene
 * (`customer: true`) und nie gesperrte Skills.
 *
 * Copyright (c) 2026 Alexander Hubert — All Rights Reserved
 */
import fs from "node:fs/promises";

const MAX_BODY = 6000;

/** „/name rest“ → { name, rest }; sonst null. */
export function parseSkillCall(text) {
  const m = /^\s*\/([a-z0-9][a-z0-9_-]*)(?:\s+([\s\S]*))?$/i.exec(String(text || ""));
  if (!m) return null;
  return { name: m[1].toLowerCase(), rest: String(m[2] || "").trim() };
}

/** Frontmatter entfernen, kürzen. */
export function skillBody(markdown) {
  let s = String(markdown || "").replace(/^\uFEFF/, "");
  if (s.startsWith("---")) {
    const end = s.indexOf("\n---", 3);
    if (end >= 0) s = s.slice(end + 4);
  }
  s = s.trim();
  return s.length > MAX_BODY ? `${s.slice(0, MAX_BODY).trimEnd()}\n…` : s;
}

/**
 * Darf dieser Skill angehängt werden?
 * @param {{ name?: string, source?: string, customer?: boolean } | null | undefined} skill
 * @param {{ web?: boolean, blocked?: Iterable<string> }} [opts]
 */
export function skillExpandable(skill, { web = false, blocked = [] } = {}) {
  if (!skill || skill.source !== "user") return false;
  if (!web) return true;
  const name = String(skill.name || "").replace(/^\//, "");
  if (new Set(blocked).has(name)) return false;
  return skill.customer === true;
}

/**
 * „/name …“ auflösen: Anleitung + Resttext. Die Anleitung geht als eigenes
 * Feld `skill` an glyph-agent (System-Prompt), nicht in die Nachricht — sonst
 * sucht die Websuche nach der Anleitung (Live-Test 2026-12-19).
 *
 * @param {string} text  Nachricht des Nutzers
 * @param {Array<{ name: string, path?: string, source?: string, customer?: boolean }>} skills
 * @param {{ web?: boolean, blocked?: Iterable<string>, readFile?: (p: string) => Promise<string> }} [opts]
 * @returns {Promise<{ name: string, text: string, message: string } | null>}
 */
export async function resolveSkillCall(text, skills, opts = {}) {
  const call = parseSkillCall(text);
  if (!call) return null;
  const skill = (skills || []).find(
    (s) => String(s?.name || "").replace(/^\//, "").toLowerCase() === call.name,
  );
  if (!skillExpandable(skill, opts) || !skill.path) return null;
  const read = opts.readFile || ((p) => fs.readFile(p, "utf8"));
  let body = "";
  try {
    body = skillBody(await read(skill.path));
  } catch {
    return null;
  }
  if (!body) return null;
  return {
    name: call.name,
    text: body,
    message: call.rest || `Starte den Ablauf /${call.name}.`,
  };
}
