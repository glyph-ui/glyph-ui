/**
 * Unit tests: in-place UI reload.
 * Copyright (c) 2026 Alexander Hubert — All Rights Reserved
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { hardReloadUi, stripReloadParam } from "../../client/src/utils/reloadUi.js";

describe("hardReloadUi", () => {
  it("cache-busts same origin without logout", () => {
    const loc = {
      href: "http://127.0.0.1:5174/chat?seat=web",
      replaced: "",
      replace(url) { this.replaced = String(url); },
    };
    hardReloadUi(loc);
    const u = new URL(loc.replaced);
    assert.equal(u.origin, "http://127.0.0.1:5174");
    assert.equal(u.pathname, "/chat");
    assert.equal(u.searchParams.get("seat"), "web");
    assert.ok(u.searchParams.get("_r"));
    assert.equal(u.searchParams.has("logout"), false);
  });
});

describe("stripReloadParam", () => {
  it("nimmt _r aus der Adresse, behält den Rest", () => {
    let shown = "";
    const hist = { state: null, replaceState(_s, _t, url) { shown = url; } };
    const changed = stripReloadParam({ href: "https://glyph-ui.com/?seat=web&_r=1797690716132#x" }, hist);
    assert.equal(changed, true);
    assert.equal(shown, "/?seat=web#x");
  });

  it("ohne _r passiert nichts", () => {
    let called = false;
    const hist = { state: null, replaceState() { called = true; } };
    assert.equal(stripReloadParam({ href: "https://glyph-ui.com/" }, hist), false);
    assert.equal(called, false);
  });
});
