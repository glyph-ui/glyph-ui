/**
 * connectionMap — Daten der Verbindungsansicht (Graph): wer greift worauf zu.
 * Reine Funktionen, testbar ohne DOM.
 *
 * Links: Grok Build und °_Agent mit den Workflows Search, Write, Vault, Swarm.
 * Rechts: Web-Dienste und Ordner. Recht je Paar aus item.heads:
 * rw = Schreiben, r = Lesen, private = Privat, unbound = keine Verbindung.
 *
 * Copyright (c) 2026 Alexander Hubert
 * SPDX-License-Identifier: MIT
 */
import { bindsOf, HEAD_IDS } from "./lageLayout.js";

export const ACCESSORS = [
  { id: "grok", label: "Grok Build", profile: "grok" },
  { id: "agent", label: "°_Agent", profile: "glyph-agent" },
];

/** Rechte in Anzeige-Reihenfolge. `unbound` = keine Verbindung. */
export const RIGHTS = [
  { mode: "rw", word: "Schreiben", hint: "liest und schreibt" },
  { mode: "r", word: "Lesen", hint: "liest, ändert nichts" },
  { mode: "private", word: "Privat", hint: "gesperrt" },
];

/** Zugriffsarten auf der Karte: Ordnerrechte plus „Aufrufen“ für Dienste. */
export const ACCESS = [
  ...RIGHTS,
  { mode: "call", word: "Aufrufen", hint: "nutzt den Dienst" },
];

export const FILTERS = ["all", "rw", "r", "private", "call"];

/**
 * Workflows von °_Agent (glyph-agent core/workflow_scope.py). Jeder hat eigene
 * Ordner (Kopf search/write/swarm in den Ordnerrechten), eigene Web-Dienste
 * und optional ein eigenes Modell. Vault nutzt die Ordnerrechte von °_Agent.
 */
export const WORKFLOWS = [
  { id: "search", label: "Search", note: "Sucht im Web und in den angebundenen Ordnern." },
  { id: "write", label: "Write", note: "Formuliert Texte; angebundene Ordner und Dienste liefern Material." },
  { id: "vault", label: "Vault", note: "Durchsucht die Ordner mit den Rechten von °_Agent.", agentRights: true },
  { id: "swarm", label: "Swarm", note: "Plant Suchanfragen, sucht und fasst mit Quellen zusammen." },
];

export const SERVICES = [
  { id: "exa", label: "Exa", note: "Websuche" },
  { id: "tinyfish", label: "TinyFish", note: "Websuche" },
];

/** Ausgangsstand wie im Agent, falls die Einstellungen (noch) nicht geladen sind. */
export const DEFAULT_SETTINGS = {
  search: { services: ["exa", "tinyfish"], model: "" },
  write: { services: [], model: "" },
  vault: { services: [], model: "" },
  swarm: { services: ["exa", "tinyfish"], model: "" },
};

/** Ordnerköpfe in den Rechten eines Ordners. */
export const FOLDER_HEADS = ["grok", "agent", "search", "write", "swarm"];

/** Knoten auf der Karte → Ordnerkopf (Vault nutzt °_Agent). */
export function headOf(fromId) {
  return fromId === "vault" ? "agent" : fromId;
}

/** Ordnerkopf → Knoten auf der Karte. */
export function nodeOfHead(head) {
  return head === "agent" ? "vault" : head;
}

/** Kann dieser Workflow Web-Dienste nutzen? (Vault nicht.) */
export function usesServices(wfId) {
  return WORKFLOWS.some((w) => w.id === wfId && !w.agentRights);
}

function settingsOf(settings, wfId) {
  return (settings && settings[wfId]) || DEFAULT_SETTINGS[wfId] || { services: [], model: "" };
}

/**
 * Alle Linien der Karte.
 * @param {Array<object>} items Ordner
 * @param {{ web?: boolean, settings?: object }} [opts] web: ohne Ordner, ohne Grok Build, ohne Vault
 */
export function mapLinks(items, { web = false, settings = null } = {}) {
  const out = [];
  if (!web) {
    for (const l of connectionsOf(items)) out.push({ ...l, from: nodeOfHead(l.from) });
  }
  for (const w of workflowsFor({ web })) {
    if (!usesServices(w.id)) continue;
    for (const svc of SERVICES) {
      if (settingsOf(settings, w.id).services.includes(svc.id)) {
        out.push({ from: w.id, to: svc.id, mode: "call" });
      }
    }
  }
  return out;
}

/** Workflows je Fläche: auf dem Web ohne Vault. */
export function workflowsFor({ web = false } = {}) {
  return WORKFLOWS.filter((w) => !(web && w.agentRights));
}

/** @param {string} mode */
export function rightWord(mode) {
  return ACCESS.find((r) => r.mode === mode)?.word || "Keine";
}

/**
 * Alle bestehenden Verbindungen Zugang → Ordner.
 * @param {Array<object>} items Ordner (Vaults)
 * @returns {Array<{from: string, to: string, mode: string}>}
 */
export function connectionsOf(items) {
  const out = [];
  for (const item of Array.isArray(items) ? items : []) {
    if (!item?.id) continue;
    for (const head of FOLDER_HEADS) {
      const mode = folderMode(item, head);
      if (mode !== "unbound") out.push({ from: head, to: item.id, mode });
    }
  }
  return out;
}

/** Recht eines Ordnerkopfs auf einen Ordner (ausgeschaltet = keins). */
export function folderMode(item, head) {
  if (!item || item.enabled === false) return "unbound";
  if (HEAD_IDS.includes(head)) return bindsOf(item, "vault")[head] || "unbound";
  const m = item.heads?.[head];
  return RIGHTS.some((r) => r.mode === m) ? m : "unbound";
}

/** @param {Array<{mode:string}>} links @param {string} filter */
export function filterLinks(links, filter = "all") {
  if (!filter || filter === "all") return links;
  return links.filter((l) => l.mode === filter);
}

/** Verbindungen eines Knotens (Zugang oder Ordner). */
export function linksOf(links, id) {
  return links.filter((l) => l.from === id || l.to === id);
}

/** Zähler für die Filterknöpfe. */
export function countByMode(links) {
  const c = { all: links.length, rw: 0, r: 0, private: 0, call: 0 };
  for (const l of links) if (l.mode in c) c[l.mode] += 1;
  return c;
}

/**
 * Ordner, die ein Zugang noch nicht hat — Ziele für „Verbinden“.
 * @param {Array<object>} items
 * @param {Array<{from:string,to:string}>} links
 * @param {string} accessorId
 */
export function unlinkedFor(items, links, accessorId) {
  const have = new Set(links.filter((l) => l.from === accessorId).map((l) => l.to));
  return (Array.isArray(items) ? items : []).filter((it) => it?.id && !have.has(it.id));
}

/**
 * Kurvenpfad zwischen zwei Ankerpunkten (rechts am Zugang → links am Ordner).
 * @returns {string}
 */
export function curvePath(x1, y1, x2, y2) {
  const dx = Math.max(24, (x2 - x1) / 2);
  return `M${x1} ${y1} C${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}

/** „~/…“ statt /Users/<name>/… */
export function shortPath(p) {
  const s = String(p || "");
  if (s.startsWith("/Users/")) {
    const slash = s.indexOf("/", 7);
    if (slash > 0) return `~${s.slice(slash)}`;
  }
  return s;
}
