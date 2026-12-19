import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseSkillCall,
  resolveSkillCall,
  skillBody,
} from "../../server/skillExpand.mjs";

const skills = [
  { name: "5-whys", path: "/s/5-whys/SKILL.md", source: "user", customer: true },
  { name: "intern", path: "/s/intern/SKILL.md", source: "user" },
  { name: "merken", path: "/s/merken/SKILL.md", source: "user", customer: true },
  { name: "docx", path: "/b/docx/SKILL.md", source: "bundled", customer: true },
];
const files = {
  "/s/5-whys/SKILL.md": "---\nname: 5-whys\n---\n# 5 Whys\nFünfmal warum fragen.",
  "/s/intern/SKILL.md": "Intern",
  "/s/merken/SKILL.md": "Merken",
  "/b/docx/SKILL.md": "Docx",
};
const readFile = async (p) => files[p];
const blocked = ["merken"];

test("Slash-Aufruf erkennen", () => {
  assert.deepEqual(parseSkillCall("/5-whys Drucker streikt"), { name: "5-whys", rest: "Drucker streikt" });
  assert.deepEqual(parseSkillCall("  /Grilling"), { name: "grilling", rest: "" });
  assert.equal(parseSkillCall("Hallo /5-whys"), null);
  assert.equal(parseSkillCall("/"), null);
});

test("Frontmatter fällt weg", () => {
  assert.equal(skillBody(files["/s/5-whys/SKILL.md"]), "# 5 Whys\nFünfmal warum fragen.");
});

test("Eigener Skill: Anleitung getrennt, Nachricht bleibt die Frage", async () => {
  const out = await resolveSkillCall("/5-whys Drucker streikt", skills, { web: true, blocked, readFile });
  assert.equal(out.name, "5-whys");
  assert.equal(out.text, "# 5 Whys\nFünfmal warum fragen.");
  assert.equal(out.message, "Drucker streikt");
  const bare = await resolveSkillCall("/5-whys", skills, { web: true, blocked, readFile });
  assert.equal(bare.message, "Starte den Ablauf /5-whys.");
});

test("Web: gesperrt, nicht freigegeben oder Bundled wird nicht aufgelöst", async () => {
  for (const text of ["/merken x", "/intern x", "/docx x", "/gibtsnicht x", "normal"]) {
    assert.equal(await resolveSkillCall(text, skills, { web: true, blocked, readFile }), null);
  }
});

test("Desktop: eigene Skills auch ohne Freigabe, Bundled nie", async () => {
  assert.equal((await resolveSkillCall("/intern", skills, { readFile }))?.name, "intern");
  assert.equal(await resolveSkillCall("/docx", skills, { readFile }), null);
});
