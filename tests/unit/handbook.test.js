/**
 * Handbuch: Inhalt passt zur Oberfläche, Suche zählt wie die Anzeige markiert.
 * Copyright (c) 2026 Alexander Hubert — All Rights Reserved
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CHAPTERS,
  KINDS,
  chapterTexts,
  countHits,
  findInChapters,
  textParts,
} from "../../client/src/utils/handbook.js";
import { composerModeOptions } from "../../shared/composerActions.mjs";

const src = join(dirname(fileURLToPath(import.meta.url)), "../../client/src");
const chapter = (id) => CHAPTERS.find((c) => c.id === id);
const rows = (c) => c.blocks.flatMap((b) => b.rows || []);

describe("Handbuch", () => {
  it("hat eindeutige Kapitel mit bekannter Art", () => {
    assert.equal(new Set(CHAPTERS.map((c) => c.id)).size, CHAPTERS.length);
    for (const c of CHAPTERS) {
      assert.ok(KINDS[c.kind], c.id);
      for (const b of c.blocks) assert.equal(["p", "h", "rows"].filter((k) => b[k]).length, 1, c.id);
    }
  });

  it("nennt genau die Sendearten, die das Menü anbietet", () => {
    const labels = (id) => composerModeOptions(id).map((o) => o.label);
    const [agent, grok] = chapter("ask").blocks.filter((b) => b.rows).map((b) => b.rows.map((r) => r[0]));
    assert.deepEqual([...agent].sort(), labels("glyph-agent").sort());
    assert.deepEqual([...grok].sort(), labels("grok").sort());
  });

  it("zeigt die Symbole der linken Leiste in ihrer Reihenfolge", () => {
    const app = readFileSync(join(src, "App.jsx"), "utf8");
    const from = app.indexOf('className="side-rail"');
    const rail = app.slice(from, app.indexOf("</aside>", from));
    const used = [...rail.matchAll(/<(Icon\w+) \/>/g)].map((m) => m[1]);
    assert.deepEqual(rows(chapter("rail")).map((r) => r[2]), used);
  });

  it("verwendet nur vorhandene Symbole", () => {
    const icons = readFileSync(join(src, "components/icons.jsx"), "utf8");
    for (const icon of CHAPTERS.flatMap(rows).map((r) => r[2]).filter(Boolean)) {
      assert.match(icons, new RegExp(`function ${icon}\\(`));
    }
  });

  it("zerlegt fett und Code ohne Reste der Auszeichnung", () => {
    assert.deepEqual(textParts("a **b** `c`"), [
      { text: "a ", tag: "" },
      { text: "b", tag: "strong" },
      { text: " ", tag: "" },
      { text: "c", tag: "code" },
    ]);
    for (const part of CHAPTERS.flatMap(chapterTexts).flatMap(textParts)) {
      assert.doesNotMatch(part.text, /\*\*|`/);
    }
  });

  it("findet Treffer über Kapitel hinweg, in Reihenfolge", () => {
    const hits = findInChapters(CHAPTERS, "VAULT");
    assert.ok(new Set(hits.map((h) => h.id)).size > 1);
    assert.equal(hits.length, CHAPTERS.reduce((n, c) => n + countHits(c, "vault"), 0));
    assert.deepEqual(hits.filter((h) => h.id === "ask").map((h) => h.n), [...Array(countHits(chapter("ask"), "vault")).keys()]);
    assert.deepEqual(findInChapters(CHAPTERS, "  "), []);
  });
});
