import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { startWsHeartbeat } from "../../server/wsHeartbeat.mjs";

class FakeWs extends EventEmitter {
  constructor() {
    super();
    this.pings = 0;
    this.terminated = false;
  }
  ping() {
    this.pings += 1;
  }
  terminate() {
    this.terminated = true;
  }
}

function setup() {
  const wss = new EventEmitter();
  wss.clients = new Set();
  let beat = null;
  let cleared = false;
  const stop = startWsHeartbeat(wss, {
    intervalMs: 30_000,
    setInterval: (fn, ms) => {
      assert.equal(ms, 30_000);
      beat = fn;
      return 1;
    },
    clearInterval: () => {
      cleared = true;
    },
  });
  const join = () => {
    const ws = new FakeWs();
    wss.clients.add(ws);
    wss.emit("connection", ws);
    return ws;
  };
  return { wss, join, beat: () => beat(), stop, isCleared: () => cleared };
}

test("pingt jeden Client bei jedem Schlag, solange er antwortet", () => {
  const h = setup();
  const ws = h.join();
  h.beat();
  ws.emit("pong");
  h.beat();
  ws.emit("pong");
  h.beat();
  assert.equal(ws.pings, 3);
  assert.equal(ws.terminated, false);
});

test("Client ohne Antwort wird beim nächsten Schlag geschlossen", () => {
  const h = setup();
  const dead = h.join();
  const ok = h.join();
  h.beat();
  ok.emit("pong");
  h.beat();
  assert.equal(dead.terminated, true);
  assert.equal(ok.terminated, false);
});

test("Server-Ende stoppt den Takt", () => {
  const h = setup();
  h.wss.emit("close");
  assert.equal(h.isCleared(), true);
});
