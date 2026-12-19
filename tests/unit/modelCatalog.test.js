import { test } from "node:test";
import assert from "node:assert/strict";
import { createModelCatalog } from "../../server/modelCatalog.mjs";

function fakeFetch(list, calls) {
  return async (url) => {
    calls.push(url);
    return { ok: true, json: async () => ({ data: list }) };
  };
}

const LIST = [
  { id: "mistralai/mistral-5-nano", context_length: 1048576 },
  { id: "deepseek/deepseek-v4.1-flash-1214", context_length: 1048576 },
  { id: "broken/model", context_length: "x" },
];

test("liefert das Kontextfenster des Modells aus dem Katalog", async () => {
  const calls = [];
  const cat = createModelCatalog({ fetchImpl: fakeFetch(LIST, calls), baseUrl: "https://or.test/v1" });
  assert.equal(await cat.contextLength("mistralai/mistral-5-nano"), 1048576);
  assert.equal(await cat.contextLength("unbekannt/modell"), null);
  assert.equal(await cat.contextLength("broken/model"), null);
  assert.deepEqual(calls, ["https://or.test/v1/models"]);
});

test("lädt erst nach 12 Stunden neu", async () => {
  const calls = [];
  let t = 0;
  const cat = createModelCatalog({ fetchImpl: fakeFetch(LIST, calls), now: () => t });
  await cat.contextLength("mistralai/mistral-5-nano");
  t += 11 * 60 * 60 * 1000;
  await cat.contextLength("mistralai/mistral-5-nano");
  assert.equal(calls.length, 1);
  t += 2 * 60 * 60 * 1000;
  await cat.contextLength("mistralai/mistral-5-nano");
  assert.equal(calls.length, 2);
});

test("offline: null, und kein Dauerfeuer auf OpenRouter", async () => {
  let n = 0;
  let t = 0;
  const cat = createModelCatalog({
    fetchImpl: async () => {
      n += 1;
      throw new Error("offline");
    },
    now: () => t,
  });
  assert.equal(await cat.contextLength("mistralai/mistral-5-nano"), null);
  assert.equal(await cat.contextLength("mistralai/mistral-5-nano"), null);
  assert.equal(n, 1);
  t += 11 * 60 * 1000;
  await cat.contextLength("mistralai/mistral-5-nano");
  assert.equal(n, 2);
});
