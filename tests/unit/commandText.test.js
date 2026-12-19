import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanDescription, webSkills } from "../../client/src/utils/commandText.js";

test("Beschreibung: YAML-Rest und Umbrüche fallen weg", () => {
  assert.equal(cleanDescription(">-\nRun a reviewer\nagainst main"), "Run a reviewer against main");
  assert.equal(cleanDescription("|\n  Zeile eins\n  Zeile zwei"), "Zeile eins Zeile zwei");
  assert.equal(cleanDescription("Knapper Stil -> kurz"), "Knapper Stil -> kurz");
  assert.equal(cleanDescription(undefined), "");
});

test("glyph-ui.com: Werkzeuge ausgeblendet, deutsche Kurztexte", () => {
  const out = webSkills([
    { name: "5-whys", description: "Root Cause …", inputHint: "<Symptom>" },
    { name: "/review", description: ">- Run a reviewer" },
    { name: "merken", description: "Erkenntnis eintragen" },
    { name: "eigener-skill", description: "bleibt" },
  ]);
  assert.deepEqual(
    out.map((s) => s.name),
    ["5-whys", "eigener-skill"],
  );
  assert.match(out[0].description, /^Ursachen finden/);
  assert.equal(out[0].inputHint, undefined);
  assert.equal(out[1].description, "bleibt");
});

test("skillCallName: nur eigene Skills, auf dem Web nur freigegebene", async () => {
  const { skillCallName } = await import("../../client/src/utils/commandText.js");
  const skills = [
    { name: "5-whys", source: "user", customer: true },
    { name: "intern", source: "user" },
    { name: "pdf", source: "bundled", customer: true },
  ];
  assert.equal(skillCallName("/5-whys Drucker", skills, { web: true }), "5-whys");
  assert.equal(skillCallName("  /5-WHYS", skills, { web: true }), "5-whys");
  assert.equal(skillCallName("/intern x", skills, { web: true }), null);
  assert.equal(skillCallName("/intern x", skills), "intern");
  assert.equal(skillCallName("/pdf x", skills), null);
  assert.equal(skillCallName("Warum? /5-whys", skills), null);
  assert.equal(skillCallName("/5-whysx", skills), null);
});
