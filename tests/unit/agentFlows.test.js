/**
 * Eigene Workflows im Chat-Modusmenü.
 * Copyright (c) 2026 Alexander Hubert
 * SPDX-License-Identifier: MIT
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  agentModeOptions,
  builtinHidden,
  customFlow,
  effectiveAction,
} from "../../client/src/utils/agentFlows.js";

const base = [
  { id: "chat", label: "Search" },
  { id: "write", label: "Write" },
  { id: "vault", label: "Vault" },
  { id: "swarm", label: "Swarm" },
];

const registry = {
  workflows: {
    search: { base: "search", builtin: true, enabled: true },
    write: { base: "write", builtin: true, enabled: false },
    vault: { base: "vault", builtin: true, enabled: true },
    swarm: { base: "swarm", builtin: true, enabled: true },
    "wf-audit-1a2b": { label: "Audit", base: "vault", enabled: true },
    "wf-alt-9f9f": { label: "Alt", base: "search", enabled: false },
  },
  order: ["search", "wf-audit-1a2b", "write", "vault", "swarm", "wf-alt-9f9f"],
};

describe("agentFlows", () => {
  it("Menü folgt Reihenfolge, ohne Ausgeblendete, mit eigenen", () => {
    assert.deepEqual(
      agentModeOptions(base, registry).map((o) => o.id),
      ["chat", "wf-audit-1a2b", "vault", "swarm"],
    );
    assert.deepEqual(
      agentModeOptions(base, registry, { custom: false }).map((o) => o.id),
      ["chat", "vault", "swarm"],
    );
    assert.deepEqual(agentModeOptions(base, null), base);
  });

  it("eigener Workflow sendet mit seiner Grundart", () => {
    assert.equal(effectiveAction("wf-audit-1a2b", registry), "vault");
    assert.equal(effectiveAction("wf-alt-9f9f", registry), "chat");
    assert.equal(effectiveAction("swarm", registry), "swarm");
    assert.equal(customFlow("wf-alt-9f9f", registry), null);
    assert.equal(customFlow("wf-audit-1a2b", registry).label, "Audit");
    assert.equal(builtinHidden("write", registry), true);
    assert.equal(builtinHidden("vault", registry), false);
  });
});
