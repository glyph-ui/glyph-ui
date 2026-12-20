import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  clampZoom,
  GRAPH_ZOOM_MAX,
  GRAPH_ZOOM_MIN,
  panBy,
  wheelFactor,
  zoomAt,
  zoomPercent,
} from "../../client/src/utils/graphView.js";

describe("graphView", () => {
  it("begrenzt den Zoom", () => {
    assert.equal(clampZoom(10), GRAPH_ZOOM_MAX);
    assert.equal(clampZoom(0.01), GRAPH_ZOOM_MIN);
    assert.equal(clampZoom(NaN), 1);
    assert.equal(clampZoom(1.5), 1.5);
  });

  it("zoomt um die Mitte ohne Verschiebung", () => {
    const v = zoomAt({ z: 1, x: 0, y: 0 }, 2);
    assert.deepEqual(v, { z: 2, x: 0, y: 0 });
  });

  it("hält den Punkt unter dem Zeiger fest", () => {
    const start = { z: 1, x: 10, y: -20 };
    const at = { dx: 100, dy: 50 };
    const v = zoomAt(start, 2, at);
    // Weltpunkt unter dem Zeiger vorher und nachher gleich.
    const before = { x: (at.dx - start.x) / start.z, y: (at.dy - start.y) / start.z };
    const after = { x: (at.dx - v.x) / v.z, y: (at.dy - v.y) / v.z };
    assert.ok(Math.abs(before.x - after.x) < 1e-9);
    assert.ok(Math.abs(before.y - after.y) < 1e-9);
  });

  it("ändert an der Grenze nichts", () => {
    const v = { z: GRAPH_ZOOM_MAX, x: 5, y: 5 };
    assert.equal(zoomAt(v, 2), v);
  });

  it("verschiebt", () => {
    assert.deepEqual(panBy({ z: 2, x: 1, y: 1 }, 4, -3), { z: 2, x: 5, y: -2 });
  });

  it("Mausrad: hoch vergrößert, runter verkleinert, sanft begrenzt", () => {
    assert.ok(wheelFactor(-100) > 1);
    assert.ok(wheelFactor(100) < 1);
    assert.equal(wheelFactor(0), 1);
    assert.equal(wheelFactor(-10000), wheelFactor(-120));
    assert.ok(wheelFactor(-3, 1) > 1);
  });

  it("zeigt Prozent", () => {
    assert.equal(zoomPercent(1), "100 %");
    assert.equal(zoomPercent(1.5625), "156 %");
  });
});
