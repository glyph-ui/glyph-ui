import { test } from "node:test";
import assert from "node:assert/strict";
import {
  USD_TO_EUR,
  formatEuroCost,
  webMeterHint,
  webMeterLabel,
} from "../../client/src/utils/webMeter.js";

const usd = (eur) => eur / USD_TO_EUR;

test("Kosten in Euro: Cent mit Komma, ab 1 € in Euro", () => {
  assert.equal(formatEuroCost(0), "0,0 ct");
  assert.equal(formatEuroCost(usd(0.0004)), "< 0,1 ct");
  assert.equal(formatEuroCost(usd(0.004)), "0,4 ct");
  assert.equal(formatEuroCost(usd(0.12)), "12 ct");
  assert.equal(formatEuroCost(usd(1.234)), "1,23 €");
  assert.equal(formatEuroCost(NaN), "0,0 ct");
  assert.equal(formatEuroCost(-5), "0,0 ct");
});

test("Beschriftung ohne LVL und ohne Kürzel wie „c“", () => {
  const label = webMeterLabel({ used: 120000, window: 1048576, costUsd: usd(0.042) });
  assert.equal(label, "120k / 1M Tokens · 4,2 ct");
  assert.doesNotMatch(label, /LVL|\dc\b/);
});

test("Schätzung bekommt eine Tilde, leer nicht", () => {
  assert.match(webMeterLabel({ used: 5000, window: 1000000, estimated: true }), /^~5k/);
  assert.match(webMeterLabel({ used: 0, window: 1000000, estimated: true }), /^0 \//);
});

test("Hinweis erklärt Länge, Kosten und Neu beginnen in Klartext", () => {
  const hint = webMeterHint({ used: 800000, window: 1000000, costUsd: usd(0.2) });
  assert.match(hint, /80 %/);
  assert.match(hint, /20 ct/);
  assert.match(hint, /neu beginnen/);
});
