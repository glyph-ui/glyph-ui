/**
 * agentFlows — Workflows von °_Agent im Chat-Modusmenü.
 * Eingebaute Workflows sind die bekannten Modi (Search = "chat", Write, Vault,
 * Swarm); eigene Workflows (Kennung wf-…) kommen als eigene Modi dazu und
 * senden mit der Grundart ihres Ablaufs plus `workflow: <id>`.
 *
 * Copyright (c) 2026 Alexander Hubert
 * SPDX-License-Identifier: MIT
 */

/** Grundart → Sendemodus im Composer. */
export const FLOW_ACTION = { search: "chat", write: "write", vault: "vault", swarm: "swarm" };

const BASE_LABEL = { search: "Search", write: "Write", vault: "Vault", swarm: "Swarm" };

export function isCustomFlowId(id) {
  return /^wf-[a-z0-9-]{1,60}$/.test(String(id || ""));
}

/** Eigener, eingeschalteter Workflow zu einer Modus-Kennung, sonst null. */
export function customFlow(id, registry) {
  if (!isCustomFlowId(id)) return null;
  const w = registry?.workflows?.[id];
  return w && w.enabled !== false && FLOW_ACTION[w.base] ? { id, ...w } : null;
}

/** Sendemodus, mit dem der gewählte Modus wirklich läuft. */
export function effectiveAction(sendAction, registry) {
  const flow = customFlow(sendAction, registry);
  if (flow) return FLOW_ACTION[flow.base];
  return isCustomFlowId(sendAction) ? "chat" : sendAction;
}

/** Ist ein eingebauter Modus ausgeblendet? */
export function builtinHidden(action, registry) {
  const id = Object.keys(FLOW_ACTION).find((k) => FLOW_ACTION[k] === action);
  return Boolean(id && registry?.workflows?.[id] && registry.workflows[id].enabled === false);
}

/**
 * Modusliste für °_Agent nach der Reihenfolge der Workflows: ausgeblendete
 * fehlen, eigene kommen dazu. Andere Modi (Deep Search, Fork) bleiben hinten.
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
  for (const id of order) {
    const w = registry.workflows[id];
    if (!w || w.enabled === false) continue;
    if (FLOW_ACTION[id] && !isCustomFlowId(id)) {
      const o = byAction.get(FLOW_ACTION[id]);
      if (o) out.push(o);
    } else if (custom && customFlow(id, registry)) {
      out.push({ id, label: w.label });
    }
  }
  if (!out.length && byAction.get("chat")) out.push(byAction.get("chat"));
  for (const o of baseOptions) if (!flowActions.has(o.id)) out.push(o);
  return out;
}

/** Hinweis unter dem Modusknopf für einen eigenen Workflow. */
export function customFlowHint(flow) {
  if (!flow) return "";
  return `Eigener Workflow · arbeitet wie ${BASE_LABEL[flow.base] || flow.base}`;
}
