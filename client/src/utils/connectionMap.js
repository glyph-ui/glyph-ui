/**
 * connectionMap — Daten der Verbindungsansicht (Graph): wer greift worauf zu.
 * Reine Funktionen, testbar ohne DOM.
 *
 * Links: Grok Build und °_Agent mit seinen Workflows (eingebaute und eigene).
 * Rechts: Web-Dienste (Exa, TinyFish, eigene Quellen) und Ordner. Recht je Paar aus item.heads:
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
 * Grundarten der Workflows von °_Agent (glyph-agent core/workflow_scope.py).
 * Eingebaut gibt es je Grundart einen Workflow; eigene Workflows bauen auf
 * einer Grundart auf und haben eigenen Namen, eigene Ordner (Kopf = ihre
 * Kennung), eigene Dienste, eigenes Modell und eine eigene Anweisung.
 */
export const BASES = [
  { id: "search", label: "Search", note: "Sucht im Web und in den angebundenen Ordnern." },
  { id: "write", label: "Write", note: "Formuliert Texte; angebundene Ordner und Dienste liefern Material." },
  { id: "vault", label: "Vault", note: "Durchsucht Ordner und zeigt Fundstellen." },
  { id: "swarm", label: "Swarm", note: "Plant Suchanfragen, sucht und fasst mit Quellen zusammen." },
];

/** Eingebaute Workflows (Kompatibilität). Vault nutzt die Ordnerrechte von °_Agent. */
export const WORKFLOWS = BASES.map((b) => ({ ...b, base: b.id, builtin: true, agentRights: b.id === "vault" }));
WORKFLOWS[2] = { ...WORKFLOWS[2], note: "Durchsucht die Ordner mit den Rechten von °_Agent." };

export const SERVICES = [
  { id: "exa", label: "Exa", note: "Websuche" },
  { id: "tinyfish", label: "TinyFish", note: "Websuche" },
];

export const ENGINES = [
  { id: "both", label: "Exa und TinyFish" },
  { id: "exa", label: "Exa" },
  { id: "tinyfish", label: "TinyFish" },
];

/** Ausgangsstand wie im Agent, falls die Einstellungen (noch) nicht geladen sind. */
export const DEFAULT_SETTINGS = {
  search: { services: ["exa", "tinyfish"], model: "" },
  write: { services: [], model: "" },
  vault: { services: [], model: "" },
  swarm: { services: ["exa", "tinyfish"], model: "" },
};

/**
 * Registry wie vom Agent (GET /workflows): { workflows, order, services }.
 * Fehlendes wird mit dem Ausgangsstand gefüllt. Ein reines
 * { id: {services, model} }-Objekt (ältere Antwort) wird übernommen.
 */
export function normalizeRegistry(raw) {
  const reg = raw && typeof raw === "object" ? raw : {};
  const looksOld = !reg.workflows && Object.keys(reg).some((k) => DEFAULT_SETTINGS[k]);
  const src = looksOld ? reg : reg.workflows && typeof reg.workflows === "object" ? reg.workflows : {};
  const workflows = {};
  for (const b of BASES) {
    const w = src[b.id] || {};
    workflows[b.id] = {
      label: b.label,
      base: b.id,
      builtin: true,
      enabled: w.enabled !== false,
      services: Array.isArray(w.services) ? w.services : DEFAULT_SETTINGS[b.id].services,
      model: typeof w.model === "string" ? w.model : "",
      instructions: typeof w.instructions === "string" ? w.instructions : "",
    };
  }
  for (const [id, w] of Object.entries(src)) {
    if (workflows[id] || !/^wf-/.test(id) || !w || !BASES.some((b) => b.id === w.base)) continue;
    workflows[id] = {
      label: String(w.label || id),
      base: w.base,
      builtin: false,
      enabled: w.enabled !== false,
      services: Array.isArray(w.services) ? w.services : [],
      model: typeof w.model === "string" ? w.model : "",
      instructions: typeof w.instructions === "string" ? w.instructions : "",
    };
  }
  const order = (Array.isArray(reg.order) ? reg.order : []).filter((id) => workflows[id]);
  for (const id of Object.keys(workflows)) if (!order.includes(id)) order.push(id);
  const services = {};
  for (const s of SERVICES) services[s.id] = { label: s.label, engine: s.id, domains: [], custom: false };
  for (const [id, sv] of Object.entries(reg.services && typeof reg.services === "object" ? reg.services : {})) {
    if (services[id] || !/^svc-/.test(id)) continue;
    services[id] = {
      label: String(sv?.label || id),
      engine: sv?.engine || "both",
      domains: Array.isArray(sv?.domains) ? sv.domains : [],
      custom: true,
    };
  }
  return { workflows, order, services };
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
 * Workflows in Reihenfolge, je Fläche: auf dem Web ohne Vault-Grundart.
 * @param {{ web?: boolean, registry?: object, all?: boolean }} [opts] all: auch ausgeblendete
 */
export function workflowsFor({ web = false, registry = null, all = false } = {}) {
  const reg = normalizeRegistry(registry);
  const out = [];
  for (const id of reg.order) {
    const w = reg.workflows[id];
    if (!w || (!all && !w.enabled)) continue;
    if (web && w.base === "vault") continue;
    const base = BASES.find((b) => b.id === w.base);
    out.push({
      id,
      ...w,
      note: id === "vault" ? WORKFLOWS[2].note : base?.note || "",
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

/** Ordnerköpfe: Grok Build, °_Agent (Vault) und jeder Workflow außer dem eingebauten Vault. */
export function folderHeadsFor(registry = null, { all = false } = {}) {
  return ["grok", "agent", ...workflowsFor({ registry, all }).map((w) => w.id).filter((id) => id !== "vault")];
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
