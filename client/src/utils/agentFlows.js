/**
 * agentFlows — Workflows von °_Agent im Chat-Modusmenü (Baukasten).
 * Die Workflows der Startbelegung (search, write, vault, swarm) laufen über die
 * bekannten Modi (Search = "chat", Write, Vault, Swarm), tragen aber ihren
 * Namen aus dem Baukasten. Eigene Workflows (wf-…) senden mit dem Modus ihres
 * Bausteins plus `workflow: <id>`. Gelöschte fehlen; ohne Search bleibt
 * „°_Agent“ als allgemeiner Modus.
 *
 * Copyright (c) 2026 Alexander Hubert
 * SPDX-License-Identifier: LicenseRef-Proprietary
 */

/** Baustein → Sendemodus im Composer. */
export const FLOW_ACTION = { search: "chat", write: "write", vault: "vault", swarm: "swarm" };

const MODULE_LABEL = { search: "Search", write: "Write", vault: "Vault", swarm: "Swarm" };

export function isCustomFlowId(id) {
  return /^wf-[a-z0-9-]{1,60}$/.test(String(id || ""));
}

/** Eigener Workflow zu einer Modus-Kennung, sonst null. */
export function customFlow(id, registry) {
  if (!isCustomFlowId(id)) return null;
  const w = registry?.workflows?.[id];
  return w && FLOW_ACTION[w.base] ? { id, ...w } : null;
}

/** Sendemodus, mit dem der gewählte Modus wirklich läuft. */
export function effectiveAction(sendAction, registry) {
  const flow = customFlow(sendAction, registry);
  if (flow) return FLOW_ACTION[flow.base];
  return isCustomFlowId(sendAction) ? "chat" : sendAction;
}

/** Workflow der Startbelegung zu einem Modus (search für "chat" …). */
function seedIdOf(action) {
  return Object.keys(FLOW_ACTION).find((k) => FLOW_ACTION[k] === action) || "";
}

/** Ist der Workflow der Startbelegung zu diesem Modus gelöscht? */
export function seedMissing(action, registry) {
  const id = seedIdOf(action);
  return Boolean(id && registry?.workflows && !registry.workflows[id]);
}

/** Ohne Search-Workflow antwortet der Grundmodus als °_Agent allgemein. */
export function generalChat(registry) {
  return Boolean(registry?.workflows && !registry.workflows.search);
}

/** Anzeigename eines Modus aus dem Baukasten (umbenannte Workflows). */
export function flowLabel(sendAction, registry) {
  const flow = customFlow(sendAction, registry);
  if (flow) return flow.label;
  if (sendAction === "chat" && generalChat(registry)) return "°_Agent";
  const id = seedIdOf(sendAction);
  return (id && registry?.workflows?.[id]?.label) || "";
}

/**
 * Modusliste für °_Agent in der Reihenfolge des Baukastens. Andere Modi
 * (Deep Search, Fork) bleiben hinten.
 * @param {{id:string,label:string}[]} baseOptions
 * @param {object|null} registry
 * @param {{ custom?: boolean }} [opts] custom: eigene Workflows zeigen (nur Mac)
 */
export function agentModeOptions(baseOptions, registry, { custom = true } = {}) {
  if (!registry?.workflows) return baseOptions;
  const byAction = new Map(baseOptions.map((o) => [o.id, o]));
  const flowActions = new Set(Object.values(FLOW_ACTION));
  const order = Array.isArray(registry.order) ? registry.order : Object.keys(registry.workflows);
  const out = [];
  if (generalChat(registry) && byAction.get("chat")) out.push({ id: "chat", label: "°_Agent" });
  for (const id of order) {
    const w = registry.workflows[id];
    if (!w) continue;
    if (FLOW_ACTION[id] && !isCustomFlowId(id)) {
      const o = byAction.get(FLOW_ACTION[id]);
      if (o) out.push({ ...o, label: w.label || o.label });
    } else if (custom && customFlow(id, registry)) {
      out.push({ id, label: w.label });
    }
  }
  for (const o of baseOptions) if (!flowActions.has(o.id)) out.push(o);
  return out;
}

/** Hinweis unter dem Modusknopf für einen Workflow aus dem Baukasten. */
export function customFlowHint(flow) {
  if (!flow) return "";
  return flow.description || `Workflow · arbeitet wie ${MODULE_LABEL[flow.base] || flow.base}`;
}
