/**
 * Copyright (c) 2026 Alexander Hubert
 * SPDX-License-Identifier: MIT
 */

import test from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_AGENT_ID,
  buildAgentProfiles,
  findAgent,
  parseArgs,
  publicAgent,
  publicAgents,
  resolveAgent,
  resolveClaudeCommand,
} from "../../server/agents.js";

test("parseArgs", async (t) => {
  await t.test("empty input yields no args", () => {
    assert.deepEqual(parseArgs(undefined), []);
    assert.deepEqual(parseArgs("   "), []);
  });

  await t.test("splits on whitespace", () => {
    assert.deepEqual(parseArgs("--a --b c"), ["--a", "--b", "c"]);
  });

  await t.test("keeps quoted segments together", () => {
    assert.deepEqual(parseArgs('--dir "my folder" --x'), [
      "--dir",
      "my folder",
      "--x",
    ]);
    assert.deepEqual(parseArgs("--dir 'a b'"), ["--dir", "a b"]);
  });
});

test("resolveClaudeCommand (legacy helper)", async (t) => {
  await t.test("explicit binary wins", () => {
    const r = resolveClaudeCommand({
      GLYPH_CLAUDE_BIN: "/opt/acp",
      GLYPH_CLAUDE_ARGS: "--verbose",
      PATH: "",
    });
    assert.equal(r.bin, "/opt/acp");
    assert.deepEqual(r.args, ["--verbose"]);
    assert.equal(r.via, "env");
  });

  await t.test("falls back to npx when not on PATH", () => {
    const r = resolveClaudeCommand({ PATH: "/nonexistent-dir-xyz" });
    assert.equal(r.bin, "npx");
    assert.equal(r.via, "npx");
    assert.ok(r.args.includes("@agentclientprotocol/claude-agent-acp"));
    assert.equal(r.args[0], "-y");
  });
});

test("buildAgentProfiles", async (t) => {
  const profiles = buildAgentProfiles({ PATH: "/nonexistent-dir-xyz" });

  await t.test("offers two profiles: grok, glyph-agent", () => {
    assert.deepEqual(
      profiles.map((p) => p.id),
      ["grok", "glyph-agent"],
    );
  });

  await t.test("grok argv: ACP stdio mit mittlerem Denkaufwand", () => {
    const grok = findAgent(profiles, "grok");
    assert.deepEqual(grok.args, [
      "agent",
      "--always-approve",
      "--no-leader",
      "--reasoning-effort",
      "medium",
      "stdio",
    ]);
  });

  await t.test("honours GROK_BIN", () => {
    const custom = buildAgentProfiles({
      GROK_BIN: "/usr/local/bin/grok",
      PATH: "",
    });
    assert.equal(findAgent(custom, "grok").bin, "/usr/local/bin/grok");
  });

  await t.test("^_tick ist entfernt (Routinen: Engine + AgentHub)", () => {
    assert.equal(findAgent(profiles, "_tick"), null);
  });

  await t.test("capabilities per profile", () => {
    assert.deepEqual(findAgent(profiles, "grok").capabilities, {
      deepSearch: true,
      swarm: false,
      activity: true,
      sessionList: true,
      sessionHistory: true,
      routines: false,
    });
    assert.deepEqual(findAgent(profiles, "glyph-agent").capabilities, {
      deepSearch: false,
      swarm: true,
      activity: false,
      sessionList: false,
      sessionHistory: true,
      routines: false,
    });
    assert.equal(findAgent(profiles, "glyph-agent").env?.GLYPH_AGENT_MODE, "agent");
  });
});

test("resolveAgent", async (t) => {
  const profiles = buildAgentProfiles({ PATH: "" });

  await t.test("returns the requested profile", () => {
    assert.equal(resolveAgent(profiles, "glyph-agent").id, "glyph-agent");
  });

  await t.test("legacy code/tick ids fall back to the default profile", () => {
    for (const id of ["claude", "code", "_code", "^_Code", "_tick", "^_tick", "tick"]) {
      assert.equal(resolveAgent(profiles, id).id, DEFAULT_AGENT_ID, id);
    }
  });

  await t.test("maps Grok Build to grok", () => {
    assert.equal(resolveAgent(profiles, "Grok Build").id, "grok");
    assert.equal(resolveAgent(profiles, "grok-build").id, "grok");
  });

  await t.test("maps °_Agent / legacy -_Agent / agent aliases to glyph-agent", () => {
    assert.equal(resolveAgent(profiles, "°_Agent").id, "glyph-agent");
    assert.equal(resolveAgent(profiles, "-_Agent").id, "glyph-agent");
    assert.equal(resolveAgent(profiles, "_agent").id, "glyph-agent");
    assert.equal(resolveAgent(profiles, "agent").id, "glyph-agent");
  });

  await t.test("unknown or missing id falls back to the default", () => {
    assert.equal(resolveAgent(profiles, "gpt").id, DEFAULT_AGENT_ID);
    assert.equal(resolveAgent(profiles, undefined).id, DEFAULT_AGENT_ID);
    assert.equal(resolveAgent(profiles, "").id, DEFAULT_AGENT_ID);
  });

  await t.test("findAgent stays strict so callers can reject bad input", () => {
    assert.equal(findAgent(profiles, "gpt"), null);
    assert.equal(findAgent(profiles, "claude"), null);
  });
});

test("publicAgent", async (t) => {
  const profiles = buildAgentProfiles({ PATH: "/nonexistent-dir-xyz" });

  await t.test("flattens command for the header tooltip", () => {
    const wire = publicAgent(findAgent(profiles, "glyph-agent"));
    assert.equal(wire.id, "glyph-agent");
    assert.ok(wire.command.includes("glyph-agent-acp"));
    assert.equal(typeof wire.hint, "string");
    assert.ok(!wire.hint.toLowerCase().includes("mail"));
  });

  await t.test("Grok Build is the public label for grok", () => {
    const wire = publicAgent(findAgent(profiles, "grok"));
    assert.equal(wire.id, "grok");
    assert.equal(wire.label, "Grok Build");
  });

  await t.test("°_Agent is the public label for glyph-agent", () => {
    const wire = publicAgent(findAgent(profiles, "glyph-agent"));
    assert.equal(wire.id, "glyph-agent");
    assert.equal(wire.label, "°_Agent");
  });

  await t.test("copies capabilities instead of sharing them", () => {
    const profile = findAgent(profiles, "grok");
    const wire = publicAgent(profile);
    wire.capabilities.deepSearch = false;
    assert.equal(profile.capabilities.deepSearch, true);
  });

  await t.test("null profile is tolerated", () => {
    assert.equal(publicAgent(null), null);
    assert.deepEqual(publicAgents(null), []);
  });
});
