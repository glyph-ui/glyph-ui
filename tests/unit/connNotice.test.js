import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createOfflineNotice,
  OFFLINE_NOTICE,
} from "../../client/src/utils/connNotice.js";

function fakeTimers() {
  const pending = new Map();
  let id = 0;
  return {
    setTimer: (fn, ms) => {
      id += 1;
      pending.set(id, { fn, ms });
      return id;
    },
    clearTimer: (t) => pending.delete(t),
    fire() {
      for (const [k, { fn }] of [...pending]) {
        pending.delete(k);
        fn();
      }
    },
    pending,
  };
}

test("kurzer Abriss: kein Hinweis, wenn die Verbindung vor Ablauf zurück ist", () => {
  const t = fakeTimers();
  const shown = [];
  const n = createOfflineNotice({ show: (x) => shown.push(x), hide: () => {}, ...t });
  n.lost();
  n.restored();
  t.fire();
  assert.deepEqual(shown, []);
  assert.equal(t.pending.size, 0);
});

test("langer Abriss: Hinweis in Alltagssprache, ohne Technikbegriff", () => {
  const t = fakeTimers();
  const shown = [];
  const n = createOfflineNotice({ show: (x) => shown.push(x), hide: () => {}, ...t });
  n.lost();
  assert.equal([...t.pending.values()][0].ms, 10_000);
  t.fire();
  assert.deepEqual(shown, [OFFLINE_NOTICE]);
  assert.doesNotMatch(OFFLINE_NOTICE, /websocket|token|socket/i);
});

test("mehrere Abrisse hintereinander zählen einmal", () => {
  const t = fakeTimers();
  const shown = [];
  const n = createOfflineNotice({ show: (x) => shown.push(x), hide: () => {}, ...t });
  n.lost();
  n.lost();
  assert.equal(t.pending.size, 1);
  t.fire();
  n.lost();
  assert.equal(t.pending.size, 0);
  assert.equal(shown.length, 1);
});

test("Verbindung zurück: Hinweis wird ausgeblendet", () => {
  const t = fakeTimers();
  const hidden = [];
  const n = createOfflineNotice({ show: () => {}, hide: (x) => hidden.push(x), ...t });
  n.lost();
  t.fire();
  n.restored();
  n.restored();
  assert.deepEqual(hidden, [OFFLINE_NOTICE]);
});
