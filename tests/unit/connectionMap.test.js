import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_SETTINGS,
  folderHeadsFor,
  servicesFor,
  folderMode,
  nodeOfHead,
  usesServices,
  connectionsOf,
  countByMode,
  curvePath,
  filterLinks,
  headOf,
  linksOf,
  mapLinks,
  rightWord,
  workflowsFor,
  shortPath,
  unlinkedFor,
} from "../../client/src/utils/connectionMap.js";

const items = [
  { id: "a", name: "A", heads: { grok: "rw", agent: "r", search: "r", swarm: "rw" } },
  { id: "b", name: "B", heads: { grok: "unbound", agent: "private" } },
  { id: "c", name: "C", heads: { grok: "rw", agent: "rw" }, enabled: false },
  { id: "d", name: "D", heads: { grok: "unbound", agent: "unbound" } },
];

describe("connectionMap", () => {
  it("liest die Verbindungen aus den Rechten je Zugang", () => {
    assert.deepEqual(connectionsOf(items), [
      { from: "grok", to: "a", mode: "rw" },
      { from: "agent", to: "a", mode: "r" },
      { from: "search", to: "a", mode: "r" },
      { from: "swarm", to: "a", mode: "rw" },
      { from: "agent", to: "b", mode: "private" },
    ]);
  });

  it("ausgeschaltete Ordner haben keine Verbindung", () => {
    assert.equal(linksOf(connectionsOf(items), "c").length, 0);
  });

  it("filtert und zählt nach Recht", () => {
    const links = connectionsOf(items);
    assert.equal(filterLinks(links, "all").length, 5);
    assert.deepEqual(filterLinks(links, "r").map((l) => `${l.from}:${l.to}`), ["agent:a", "search:a"]);
    assert.deepEqual(countByMode(links), { all: 5, rw: 2, r: 2, private: 1, call: 0 });
  });

  it("findet Ordner, die ein Zugang noch nicht hat", () => {
    const links = connectionsOf(items);
    assert.deepEqual(unlinkedFor(items, links, "grok").map((i) => i.id), ["b", "c", "d"]);
    assert.deepEqual(unlinkedFor(items, links, "agent").map((i) => i.id), ["c", "d"]);
  });

  it("Wörter, Pfade und Linien", () => {
    assert.equal(rightWord("rw"), "Schreiben");
    assert.equal(rightWord("unbound"), "Keine");
    assert.equal(shortPath("/Users/someone/Notes/X"), "~/Notes/X");
    assert.match(curvePath(0, 10, 200, 50), /^M0 10 C100 10, 100 50, 200 50$/);
  });

  it("Karte: Vault-Workflow trägt die Ordnerrechte von °_Agent", () => {
    const links = mapLinks(items);
    assert.ok(links.some((l) => l.from === "vault" && l.to === "a" && l.mode === "r"));
    assert.ok(!links.some((l) => l.from === "agent"));
    assert.equal(headOf("vault"), "agent");
    assert.equal(headOf("grok"), "grok");
  });

  it("Karte: Ausgangsstand — Search und Swarm rufen Exa und TinyFish auf, Write nichts", () => {
    const links = mapLinks(items).filter((l) => l.mode === "call");
    assert.deepEqual(
      links.map((l) => `${l.from}->${l.to}`),
      ["search->exa", "search->tinyfish", "swarm->exa", "swarm->tinyfish"],
    );
  });

  it("Karte: Dienste kommen aus den Einstellungen je Workflow", () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      search: { services: ["tinyfish"], model: "" },
      write: { services: ["exa"], model: "" },
      vault: { services: ["exa"], model: "" },
    };
    const calls = mapLinks(items, { settings }).filter((l) => l.mode === "call");
    assert.deepEqual(
      calls.map((l) => `${l.from}->${l.to}`),
      ["search->tinyfish", "write->exa", "swarm->exa", "swarm->tinyfish"],
    );
    assert.equal(usesServices("vault"), false);
  });

  it("Baukasten: Liste kommt vom Agent, gelöschte fehlen, eigene erscheinen", () => {
    const registry = {
      workflows: {
        search: { label: "Recherche", base: "search", services: [] },
        vault: { label: "Vault", base: "vault", services: [] },
        swarm: { label: "Swarm", base: "swarm", services: ["exa"] },
        "wf-audit-1a2b": { label: "Audit", base: "vault", description: "ISO-Audits", services: [] },
        "wf-recht-3c4d": { label: "Recht", base: "search", services: ["svc-dguv-9f9f", "exa"] },
      },
      order: ["wf-recht-3c4d", "search", "vault", "swarm", "wf-audit-1a2b"],
      services: { "svc-dguv-9f9f": { label: "DGUV", engine: "both", domains: ["dguv.de"] } },
      modules: [{ id: "vault", description: "Fundstellen" }],
    };
    const flows = workflowsFor({ registry });
    assert.deepEqual(flows.map((w) => w.id), ["wf-recht-3c4d", "search", "vault", "swarm", "wf-audit-1a2b"]);
    assert.equal(flows.find((w) => w.id === "search").label, "Recherche");
    assert.equal(flows.find((w) => w.id === "wf-audit-1a2b").note, "ISO-Audits");
    assert.equal(flows.find((w) => w.id === "vault").note, "Fundstellen");
    assert.deepEqual(workflowsFor({ registry, web: true }).map((w) => w.id), ["wf-recht-3c4d", "search", "swarm"]);
    assert.deepEqual(servicesFor(registry).map((x) => `${x.id}:${x.note}`), [
      "exa:Websuche",
      "tinyfish:Websuche",
      "svc-dguv-9f9f:dguv.de",
    ]);
    const folder = [{ id: "a", heads: { "wf-audit-1a2b": "r" } }];
    const links = mapLinks(folder, { registry });
    assert.ok(links.some((l) => l.from === "wf-audit-1a2b" && l.to === "a" && l.mode === "r"));
    assert.ok(links.some((l) => l.from === "wf-recht-3c4d" && l.to === "svc-dguv-9f9f" && l.mode === "call"));
    assert.equal(usesServices("wf-audit-1a2b", registry), false);
    assert.deepEqual(folderHeadsFor(registry), ["grok", "agent", "wf-recht-3c4d", "search", "swarm", "wf-audit-1a2b"]);
    assert.deepEqual(workflowsFor({ registry: { workflows: {}, order: [] } }), []);
  });

  it("Karte: jeder Workflow hat eigene Ordner", () => {
    const folder = mapLinks(items).filter((l) => l.mode !== "call");
    assert.ok(folder.some((l) => l.from === "search" && l.to === "a" && l.mode === "r"));
    assert.ok(folder.some((l) => l.from === "swarm" && l.to === "a" && l.mode === "rw"));
    assert.ok(!folder.some((l) => l.from === "write"));
    assert.equal(folderMode(items[0], "write"), "unbound");
    assert.equal(folderMode({ ...items[0], enabled: false }, "search"), "unbound");
    assert.equal(nodeOfHead("agent"), "vault");
  });

  it("Web: keine Ordner, kein Grok Build, kein Vault-Workflow", () => {
    const links = mapLinks(items, { web: true });
    assert.ok(links.every((l) => l.mode === "call"));
    assert.ok(!links.some((l) => l.from === "grok" || l.from === "vault"));
    assert.deepEqual(workflowsFor({ web: true }).map((w) => w.id), ["search", "write", "swarm"]);
  });
});
