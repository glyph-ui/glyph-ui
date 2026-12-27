/**
 * Workflows aus dem Baukasten im Chat-Modusmenü.
 * Copyright (c) 2026 Alexander Hubert
 * SPDX-License-Identifier: LicenseRef-Proprietary
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  agentModeOptions,
  customFlow,
  effectiveAction,
  flowLabel,
  generalChat,
  seedMissing,
} from "../../client/src/utils/agentFlows.js";

const base = [
  { id: "chat", label: "Search" },
  { id: "write", label: "Write" },
  { id: "vault", label: "Vault" },
  { id: "swarm", label: "Swarm" },
];

const registry = {
  workflows: {
    search: { label: "Recherche", base: "search" },
    vault: { label: "Vault", base: "vault" },
    swarm: { label: "Swarm", base: "swarm" },
    "wf-audit-1a2b": { label: "Audit", base: "vault", description: "ISO-Audits" },
  },
  order: ["search", "wf-audit-1a2b", "vault", "swarm"],
};

describe("agentFlows", () => {
  it("Menü folgt dem Baukasten: Reihenfolge, Namen, gelöschte fehlen", () => {
    assert.deepEqual(
      agentModeOptions(base, registry).map((o) => `${o.id}:${o.label}`),
      ["chat:Recherche", "wf-audit-1a2b:Audit", "vault:Vault", "swarm:Swarm"],
    );
    assert.deepEqual(
      agentModeOptions(base, registry, { custom: false }).map((o) => o.id),
      ["chat", "vault", "swarm"],
    );
    assert.deepEqual(agentModeOptions(base, null), base);
  });

  it("ohne Search bleibt °_Agent allgemein", () => {
    const none = { workflows: {}, order: [] };
    assert.deepEqual(agentModeOptions(base, none).map((o) => `${o.id}:${o.label}`), ["chat:°_Agent"]);
    assert.equal(generalChat(none), true);
    assert.equal(flowLabel("chat", none), "°_Agent");
    assert.equal(generalChat(registry), false);
  });

  it("eigener Workflow sendet mit dem Modus seines Bausteins", () => {
    assert.equal(effectiveAction("wf-audit-1a2b", registry), "vault");
    assert.equal(effectiveAction("wf-gibts-nicht", registry), "chat");
    assert.equal(effectiveAction("swarm", registry), "swarm");
    assert.equal(customFlow("wf-audit-1a2b", registry).label, "Audit");
    assert.equal(flowLabel("chat", registry), "Recherche");
    assert.equal(seedMissing("write", registry), true);
    assert.equal(seedMissing("vault", registry), false);
  });
});
