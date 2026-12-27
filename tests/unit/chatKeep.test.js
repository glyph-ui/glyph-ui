/**
 * Chat über ein Neuladen behalten.
 * Copyright (c) 2026 Alexander Hubert — All Rights Reserved
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { clearChat, hasKeptChat, loadChat, saveChat } from "../../client/src/utils/chatKeep.js";

function store(limit = Infinity) {
  const m = new Map();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => {
      if (v.length > limit) throw new Error("QuotaExceededError");
      m.set(k, v);
    },
    removeItem: (k) => m.delete(k),
  };
}
const chat = [
  { id: "1", role: "user", text: "Frage", attachments: [{ previewUrl: "data:image/png;base64,AA" }] },
  { id: "2", role: "assistant", text: "Antwort", streaming: true },
];

describe("chatKeep", () => {
  it("stellt den Chat derselben Sitzung wieder her", () => {
    const s = store();
    assert.equal(saveChat("s:1", chat, s), true);
    assert.equal(hasKeptChat(s), true);
    const back = loadChat("s:1", s);
    assert.deepEqual(back.map((m) => m.text), ["Frage", "Antwort"]);
    assert.equal(back[1].streaming, false);
    assert.equal(back[0].attachments[0].previewUrl, undefined);
  });

  it("andere Sitzung: verwerfen statt falschen Verlauf zeigen", () => {
    const s = store();
    saveChat("s:1", chat, s);
    assert.deepEqual(loadChat("s:2", s), []);
    assert.equal(hasKeptChat(s), false);
  });

  it("ohne Schlüssel (Web-Fläche) wird nichts abgelegt", () => {
    const s = store();
    assert.equal(saveChat("", chat, s), false);
    assert.equal(hasKeptChat(s), false);
  });

  it("volle oder kaputte Ablage stört nicht", () => {
    const s = store(10);
    assert.equal(saveChat("s:1", chat, s), false);
    const t = store();
    t.setItem("glyph-chat", "{kaputt");
    assert.deepEqual(loadChat("s:1", t), []);
    clearChat(null);
    assert.equal(hasKeptChat(null), false);
  });
});
