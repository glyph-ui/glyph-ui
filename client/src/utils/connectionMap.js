/**
 * connectionMap — Daten der Verbindungsansicht (Graph): wer greift worauf zu.
 * Reine Funktionen, testbar ohne DOM.
 *
 * Links: Grok Build und °_Agent mit seinen Workflows (eingebaute und eigene).
 * Rechts: Web-Dienste (Exa, TinyFish, eigene Quellen) und Ordner. Recht je Paar aus item.heads:
 * rw = Schreiben, r = Lesen, private = Privat, unbound = keine Verbindung.
 *
 * Copyright (c) 2026 Alexander Hubert
 * SPDX-License-Identifier: LicenseRef-Proprietary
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
 * Bausteine (glyph-agent core/workflow_scope.py MODULES): die vier Abläufe im
 * Code. Ein Workflow wird aus einem Baustein zusammengesteckt und hat eigenen
 * Namen, eigene Beschreibung, eigene Ordner (Kopf = seine Kennung), eigene
 * Dienste, eigenes Modell und eine Anweisung. Jeder Workflow ist löschbar.
 */
export const BASES = [
  { id: "search", label: "Search", note: "Sucht im Web und in angebundenen Ordnern und antwortet mit Quellen." },
  { id: "write", label: "Write", note: "Formuliert Texte wie E-Mails, Berichte oder Notizen; Ordner und Dienste liefern Material." },
  { id: "vault", label: "Vault", note: "Durchsucht Ordner und zeigt Fundstellen, die man in die nächste Frage mitnehmen kann." },
  { id: "swarm", label: "Swarm", note: "Plant Suchanfragen, sucht in mehreren Quellen und schreibt einen Bericht mit Belegen." },
];

/** Startbelegung (solange der Agent nichts anderes meldet). */
const SEED_DESCRIPTIONS = {
  search:
    "Fragen mit Websuche beantworten: mehrere Suchen, Seiten lesen, Antwort auf Deutsch mit Belegen, nichts erfinden.",
  write:
    "Vorgegebenen Text auf Deutsch umformulieren oder als Brief oder E-Mail fassen, Anweisungen genau befolgen; keine Recherche, keine Werkzeuge, keine neuen Fakten.",
  vault:
    "In eigenen Ordnern suchen, lange PDFs lesen, Fundstellen wörtlich und genau wiedergeben, nichts erfinden.",
  swarm:
    "Große Recherche in mehreren Schritten: planen, viele Quellen suchen und lesen, Ergebnisse zusammenführen, jede Aussage belegt.",
};

export const WORKFLOWS = BASES.map((b) => ({
  ...b,
  base: b.id,
  description: SEED_DESCRIPTIONS[b.id],
  agentRights: b.id === "vault",
}));

export const SERVICES = [
  { id: "exa", label: "Exa", note: "Websuche" },
  { id: "tinyfish", label: "TinyFish", note: "Websuche" },
];

export const ENGINES = [
  { id: "both", label: "Exa und TinyFish" },
  { id: "exa", label: "Exa" },
  { id: "tinyfish", label: "TinyFish" },
];

/** Startbelegung der Dienste je Workflow. */
export const DEFAULT_SETTINGS = {
  search: { services: ["exa", "tinyfish"], model: "" },
  write: { services: [], model: "" },
  vault: { services: [], model: "" },
  swarm: { services: ["exa", "tinyfish"], model: "" },
};

function entryOf(id, w, seed = false) {
  return {
    label: String(w?.label || (seed ? BASES.find((b) => b.id === id)?.label : id) || id),
    base: w?.base || id,
    description: typeof w?.description === "string" ? w.description : seed ? SEED_DESCRIPTIONS[id] || "" : "",
    services: Array.isArray(w?.services) ? w.services : seed ? DEFAULT_SETTINGS[id]?.services || [] : [],
    model: typeof w?.model === "string" ? w.model : "",
    instructions: typeof w?.instructions === "string" ? w.instructions : "",
  };
}

/**
 * Baukasten wie vom Agent (GET /workflows): { workflows, order, services }.
 * Ohne Antwort gilt die Startbelegung. Ein reines { id: {services, model} }
 * (ältere Antwort) wird auf die Startbelegung gelegt.
 */
export function normalizeRegistry(raw) {
  const reg = raw && typeof raw === "object" ? raw : {};
  const fromAgent = reg.workflows && typeof reg.workflows === "object";
  const workflows = {};
  if (fromAgent) {
    for (const [id, w] of Object.entries(reg.workflows)) {
      if (!w || !BASES.some((b) => b.id === (w.base || id))) continue;
      workflows[id] = entryOf(id, w);
    }
  } else {
    for (const b of BASES) workflows[b.id] = entryOf(b.id, reg[b.id], true);
  }
  const order = (Array.isArray(reg.order) ? reg.order : []).filter((id) => workflows[id]);
  for (const id of Object.keys(workflows)) if (!order.includes(id)) order.push(id);
  const services = {};
  for (const sv of SERVICES) services[sv.id] = { label: sv.label, engine: sv.id, domains: [], custom: false };
  for (const [id, sv] of Object.entries(reg.services && typeof reg.services === "object" ? reg.services : {})) {
    if (services[id] || !/^svc-/.test(id)) continue;
    services[id] = {
      label: String(sv?.label || id),
      engine: sv?.engine || "both",
      domains: Array.isArray(sv?.domains) ? sv.domains : [],
      custom: true,
    };
  }
  const modules = BASES.map((b) => {
    const m = Array.isArray(reg.modules) ? reg.modules.find((x) => x?.id === b.id) : null;
    return { ...b, note: m?.description || b.note };
  });
  return { workflows, order, services, modules };
}

/** Knoten auf der Karte → Ordnerkopf (der eingebaute Vault nutzt °_Agent). */
export function headOf(fromId) {
  return fromId === "vault" ? "agent" : fromId;
}

/** Ordnerkopf → Knoten auf der Karte. */
export function nodeOfHead(head) {
  return head === "agent" ? "vault" : head;
}

/**
 * Workflows in Reihenfolge, je Fläche: auf dem Web ohne Vault-Baustein.
 * @param {{ web?: boolean, registry?: object }} [opts]
 */
export function workflowsFor({ web = false, registry = null } = {}) {
  const reg = normalizeRegistry(registry);
  const out = [];
  for (const id of reg.order) {
    const w = reg.workflows[id];
    if (!w || (web && w.base === "vault")) continue;
    const mod = reg.modules.find((b) => b.id === w.base);
    out.push({
      id,
      ...w,
      moduleLabel: mod?.label || w.base,
      note: w.description || mod?.note || "",
      agentRights: id === "vault",
    });
  }
  return out;
}

/** Web-Dienste: Exa, TinyFish und eigene Quellen (Website-Listen). */
export function servicesFor(registry = null) {
  const reg = normalizeRegistry(registry);
  return Object.entries(reg.services).map(([id, s]) => ({
    id,
    ...s,
    note: s.custom ? s.domains.join(", ") || "Websites" : "Websuche",
  }));
}

/** Ordnerköpfe: Grok Build, °_Agent und jeder Workflow („vault“ der Startbelegung nutzt °_Agent). */
export function folderHeadsFor(registry = null) {
  return ["grok", "agent", ...workflowsFor({ registry }).map((w) => w.id).filter((id) => id !== "vault")];
}

/** Standard-Ordnerköpfe (eingebaute Workflows). */
export const FOLDER_HEADS = folderHeadsFor(null);

/** Kann dieser Workflow Web-Dienste nutzen? (Grundart Vault nicht.) */
export function usesServices(wfId, registry = null) {
  const w = normalizeRegistry(registry).workflows[wfId];
  return Boolean(w) && w.base !== "vault";
}

/**
 * Alle Linien der Karte.
 * @param {Array<object>} items Ordner
 * @param {{ web?: boolean, registry?: object, settings?: object }} [opts]
 *   web: ohne Ordner, ohne Grok Build, ohne Vault · settings: Kurzform (nur Workflows)
 */
export function mapLinks(items, { web = false, registry = null, settings = null } = {}) {
  const reg = normalizeRegistry(registry || settings);
  const out = [];
  if (!web) {
    for (const l of connectionsOf(items, folderHeadsFor(reg))) out.push({ ...l, from: nodeOfHead(l.from) });
  }
  const services = Object.keys(reg.services);
  for (const w of workflowsFor({ web, registry: reg })) {
    if (w.base === "vault") continue;
    for (const sid of services) {
      if (w.services.includes(sid)) out.push({ from: w.id, to: sid, mode: "call" });
    }
  }
  return out;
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
export function connectionsOf(items, heads = FOLDER_HEADS) {
  const out = [];
  for (const item of Array.isArray(items) ? items : []) {
    if (!item?.id) continue;
    for (const head of heads) {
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
