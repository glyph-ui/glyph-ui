/**
 * Unit tests: Write-Karte (Text, Hinweise, Folgeaufträge).
 * Copyright (c) 2026 Alexander Hubert — All Rights Reserved
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { writeCardData, writeParagraphs } from "../../client/src/utils/writeCard.js";

const trace = (write) => ({ mode: "write", write });

describe("writeCardData", () => {
  it("shows text, notes and options for a finished Write answer", () => {
    const d = writeCardData({
      text: "  Sehr geehrte Frau [Name],\n\nvielen Dank.  ",
      trace: trace({ notes: ["Anrede auf Sie umgestellt."], options: ["Kürzer", "Auf Englisch"] }),
    });
    assert.deepEqual(d, {
      text: "Sehr geehrte Frau [Name],\n\nvielen Dank.",
      notes: ["Anrede auf Sie umgestellt."],
      options: ["Kürzer", "Auf Englisch"],
    });
  });

  it("no card while streaming", () => {
    assert.equal(
      writeCardData({ text: "x", streaming: true, trace: trace({ options: [] }) }),
      null,
    );
  });

  it("no card for other modes, missing trace or a question", () => {
    assert.equal(writeCardData({ text: "x", trace: { mode: "agent" } }), null);
    assert.equal(writeCardData({ text: "x" }), null);
    // Rückfrage der Engine: write = null → normale Antwort
    assert.equal(writeCardData({ text: "Welcher Text?", trace: { mode: "write", write: null } }), null);
  });

  it("caps notes at 3 and options at 5, drops empties", () => {
    const d = writeCardData({
      text: "Text",
      trace: trace({ notes: ["a", "", "b", "c", "d"], options: ["1", "2", " ", "3", "4", "5", "6"] }),
    });
    assert.deepEqual(d.notes, ["a", "b", "c"]);
    assert.deepEqual(d.options, ["1", "2", "3", "4", "5"]);
  });
});

describe("writeParagraphs", () => {
  it("splits at blank lines, keeps single line breaks", () => {
    assert.deepEqual(
      writeParagraphs("Sehr geehrter Herr [Name],\n\nText.\n\n\nMit freundlichen Grüßen\n[Name]\n"),
      ["Sehr geehrter Herr [Name],", "Text.", "Mit freundlichen Grüßen\n[Name]"],
    );
  });

  it("keeps list lines together", () => {
    assert.deepEqual(writeParagraphs("- a\n- b"), ["- a\n- b"]);
  });
});
