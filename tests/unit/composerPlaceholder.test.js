import assert from "node:assert/strict";
import { test } from "node:test";
import { actionPlaceholder } from "../../client/src/utils/composerPlaceholder.js";

const ACTIONS = ["vault", "deep-search", "swarm", "write", "fork"];

test("Handy: jeder Hinweis passt in eine Zeile", () => {
  for (const a of ACTIONS) {
    for (const hits of [false, true]) {
      const t = actionPlaceholder(a, { narrow: true, hits });
      assert.ok(t.length > 0 && t.length <= 30, `${a}: ${t}`);
    }
  }
});

test("Breit: ausführlicher Hinweis bleibt, normale Nachricht hat keinen eigenen", () => {
  assert.match(actionPlaceholder("write"), /optional mit Auftrag/);
  assert.match(actionPlaceholder("vault"), /Unterlagen suchen/);
  assert.match(actionPlaceholder("vault", { hits: true }), /Mit Auswahl senden/);
  assert.equal(actionPlaceholder("chat"), "");
});
