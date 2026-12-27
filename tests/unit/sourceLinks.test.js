/**
 * Unit tests: sourceLinks — Quellen-Chips und Quelldatei-Fenster.
 * Prüft Normalisierung der Trace-Quellen (files/items), Anzeige-URLs und den
 * obsidian://-Link (Vault-Präfix muss abgetrennt werden).
 * Copyright (c) 2026 Alexander Hubert — All Rights Reserved
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildSourceList,
  buildWebList,
  cleanFileTitle,
  fileStand,
  sourceLegend,
  classifyLink,
  linkifyAnswer,
  linkifyVaultPaths,
  looksLikeVaultFile,
  obsidianUrl,
  sourceFolder,
  sourceKey,
  sourcesForFile,
  setKnownVaults,
  shortLinkLabel,
  siteLabel,
  sourceFileUrl,
  sourceKind,
  sourceRelPath,
  sourceTitle,
  sourceVault,
  citedInText,
  isCitedPath,
  isCitedUrl,
} from "../../client/src/utils/sourceLinks.js";

const PDF = {
  path: "/ASI, BS. UWS, QM, EM/Umweltmanagement/Lagerung/Scheel_Sicherheitsschränke.pdf",
  title: "Scheel_Sicherheitsschränke.pdf",
  kind: "pdf",
  vault: "ASI, BS. UWS, QM, EM",
  full_text: true,
};

describe("sourceLinks", () => {
  it("kind aus Feld oder Endung", () => {
    assert.equal(sourceKind(PDF), "pdf");
    assert.equal(sourceKind({ path: "/V/notiz.md" }), "md");
    assert.equal(sourceKind({ path: "/V/scan.PDF" }), "pdf");
    assert.equal(sourceKind({ path: "/V/x", kind: "md" }), "md");
  });

  it("linkifiziert blanke Web-Domains (ohne Pfad) — Meldung Schwarmsuche", () => {
    const out = linkifyAnswer("Quelle: (WEB berliner-feuerwehr.de)");
    assert.ok(out.includes("]("), "Domain soll zum Link werden");
    assert.ok(/berliner-feuerwehr\.de/i.test(out));
  });

  it("hält Dateinamen von der Domain-Erkennung frei", () => {
    const out = linkifyAnswer("Siehe Verarbeitungslog.md und Bericht.pdf");
    assert.ok(!out.includes("]("), "Dateinamen dürfen keine Links werden");
  });

  it("räumt Zitier-Ballast weg (Klammern, Semikolon, WEB-Wort)", () => {
    const out = linkifyAnswer(
      "( WEB https://verbraucherzentrale.de ; WEB https://utopia.de )",
    );
    assert.ok(!out.includes("( ") && !out.includes(" )"), "Zitat-Klammern sollen weg");
    assert.ok(!out.includes(";"), "Semikolon soll weg");
    assert.ok(!/\bWEB\b/.test(out), "das WEB-Wort soll weg");
    assert.ok(out.includes(" · "), "Trenner bleibt");
  });

  it("lässt normale Klammerzusätze stehen", () => {
    const out = linkifyAnswer("Siehe (Kapitel 7) dazu — Werte (ca. 40 %) beachten");
    assert.ok(out.includes("(Kapitel 7)"));
    assert.ok(out.includes("(ca. 40 %)"));
  });

  it("title bevorzugt Feld, sonst Dateiname", () => {
    assert.equal(sourceTitle(PDF), "Scheel_Sicherheitsschränke.pdf");
    assert.equal(sourceTitle({ path: "/V/Ordner/notiz.md" }), "notiz.md");
  });

  it("vault und rel-Pfad", () => {
    assert.equal(sourceVault(PDF), "ASI, BS. UWS, QM, EM");
    assert.equal(sourceRelPath(PDF), "Umweltmanagement/Lagerung/Scheel_Sicherheitsschränke.pdf");
    assert.equal(sourceVault({ path: "/HSEQ Sync/Themen/PSA.md" }), "HSEQ Sync");
    assert.equal(sourceRelPath({ path: "/HSEQ Sync/Themen/PSA.md" }), "Themen/PSA.md");
  });

  it("buildSourceList: strukturierte files zuerst, dann übrige Treffer", () => {
    const list = buildSourceList({ files: [PDF], items: ["/andere.md"] });
    assert.equal(list.length, 2);
    assert.equal(list[0].kind, "pdf");
    assert.equal(list[0].title, "Scheel_Sicherheitsschränke.pdf");
    assert.equal(list[1].title, "andere.md");
  });

  it("buildSourceList: zweimal gelesene Datei nur ein Knopf", () => {
    const f = { path: "/V/Q/Gefährdungsbeurteilung.pdf", kind: "pdf" };
    const list = buildSourceList({
      files: [{ path: "/V/P/Belastung.pdf" }, f, { ...f }],
      items: ["/V/Q/Gefährdungsbeurteilung.pdf", "/V/R/P06.pdf"],
    });
    assert.deepEqual(list.map((x) => x.title), ["Belastung.pdf", "Gefährdungsbeurteilung.pdf", "P06.pdf"]);
  });

  it("buildSourceList: alle Treffer als Knopf, gelesene nicht doppelt", () => {
    // Retest 2026-12-12: „4 Quellen verwendet“, aber nur 2 Knöpfe.
    const read = ["/V/A/Unterweisungsmatrix.pdf", "/V/B/Pyrotechnik.pdf"];
    const list = buildSourceList({
      files: read.map((path) => ({ path, kind: "pdf" })),
      items: [...read, "/V/C/Kataster.pdf", "V/D/ADR_2019.pdf", "/V/A/Unterweisungsmatrix.pdf"],
    });
    assert.deepEqual(
      list.map((f) => f.title),
      ["Unterweisungsmatrix.pdf", "Pyrotechnik.pdf", "Kataster.pdf", "ADR_2019.pdf"],
    );
  });

  it("buildSourceList: Fallback auf items (alte Antworten)", () => {
    const list = buildSourceList({ items: ["/HSEQ Sync/Themen/PSA.md", "/V/a.pdf"] });
    assert.equal(list.length, 2);
    assert.equal(list[0].title, "PSA.md");
    assert.equal(list[0].kind, "md");
    assert.equal(list[1].kind, "pdf");
  });

  it("buildSourceList: leer und begrenzt", () => {
    assert.deepEqual(buildSourceList(null), []);
    assert.deepEqual(buildSourceList({ items: [] }), []);
    const many = { items: Array.from({ length: 20 }, (_, i) => `/V/f${i}.md`) };
    assert.equal(buildSourceList(many).length, 16);
    assert.equal(buildSourceList(many, 2).length, 2);
  });

  it("sourceFileUrl kodiert den Pfad", () => {
    const u = sourceFileUrl(PDF.path);
    assert.ok(u.startsWith("/api/vault/file?path="));
    assert.ok(!u.includes(" "), u);
    assert.ok(u.includes("%2C"), u); // Komma kodiert
  });

  it("obsidianUrl trennt das Vault-Präfix ab", () => {
    const u = obsidianUrl(PDF);
    assert.ok(u.startsWith("obsidian://open?vault=ASI%2C%20BS.%20UWS%2C%20QM%2C%20EM&file="), u);
    assert.ok(u.includes("Scheel_Sicherheitsschr%C3%A4nke.pdf"), u);
    assert.ok(!u.includes("vault=ASI%2C%20BS.%20UWS%2C%20QM%2C%20EM&file=ASI"), u);
  });

  it("obsidianUrl leer ohne Vault/Pfad", () => {
    assert.equal(obsidianUrl(null), "");
    assert.equal(obsidianUrl({ path: "" }), "");
    // Ohne Vault-Präfix ist kein verlässlicher Vault ableitbar → kein Link.
    assert.equal(obsidianUrl({ path: "/nurdatei.md", vault: "" }), "");
    // Mit explizitem Vault geht es auch ohne Präfix im Pfad.
    assert.equal(
      obsidianUrl({ path: "/nurdatei.md", vault: "Mein Vault" }),
      "obsidian://open?vault=Mein%20Vault&file=nurdatei.md",
    );
  });
});

describe("linkifyVaultPaths", () => {
  it("verlinkt Pfade mit Leerzeichen im Vault-Namen vollständig", () => {
    setKnownVaults(["ASI, BS. UWS, QM, EM", "HSEQ Sync"]);
    const out = linkifyVaultPaths(
      "Belegt in ASI, BS. UWS, QM, EM/Gesetzte und Verordnungen/DGUV_V_2.pdf hier.",
    );
    assert.ok(
      out.includes(
        "[DGUV_V_2.pdf](/api/vault/file?path=",
      ),
      out,
    );
    const href = out.match(/\]\((\/api\/vault\/file\?path=[^)]+)\)/)[1];
    assert.equal(
      classifyLink(href, "http://127.0.0.1:3847").path,
      "ASI, BS. UWS, QM, EM/Gesetzte und Verordnungen/DGUV_V_2.pdf",
    );
  });

  it("verlinkt mit führendem Slash und lässt URLs in Ruhe", () => {
    setKnownVaults(["HSEQ Sync"]);
    const out = linkifyVaultPaths(
      "Siehe /HSEQ Sync/Themen/PSA.md und https://example.com/a.pdf und foo/bar.md",
    );
    assert.ok(out.includes("[PSA.md](/api/vault/file?path="), out);
    assert.ok(out.includes("https://example.com/a.pdf"), out);
    assert.ok(!out.includes("(vaultopen:foo"), out);
  });

  it("verlinkt nicht ohne bekannte Vault-Namen (kein falscher Pfad)", () => {
    setKnownVaults([]);
    const text = "In ASI, BS. UWS, QM, EM/Umweltmanagement/AVV.pdf steht es.";
    assert.equal(linkifyVaultPaths(text), text);
  });

  it("lässt Code-Blöcke unangetastet", () => {
    setKnownVaults(["HSEQ Sync"]);
    const out = linkifyVaultPaths("```\n/HSEQ Sync/Themen/PSA.md\n```");
    assert.equal(out, "```\n/HSEQ Sync/Themen/PSA.md\n```");
  });
});

describe("linkifyAnswer", () => {
  it("macht URLs in Backticks klickbar, lässt gekürzte (…) in Ruhe", () => {
    const out = linkifyAnswer(
      "A: `vorschriften.bgn-branchenwissen.de/daten/dguv/2/anl2.htm` · B: `bghm.de/…/anlage-2`",
    );
    assert.ok(out.includes("](https://vorschriften.bgn-branchenwissen.de/daten/dguv/2/anl2.htm)"), out);
    // Sichtbar nur die Domain — der Pfad steckt im Link-Ziel, nicht im Text.
    assert.ok(out.includes("[vorschriften.bgn-branchenwissen.de](https://"), out);
    assert.ok(!out.includes("anl2.htm]"), out);
    assert.ok(out.includes("`bghm.de/…/anlage-2`"), out);
    // Meldung 2026-10-09: das Klammer-Ziel wurde aufgeloest und der Link blieb
    // als doppeltes Label ohne Ziel stehen — genau ein Link, kein Rest davor.
    assert.equal((out.match(/\]\(/g) || []).length, 1, out);
    assert.ok(!out.includes("] ["), out);
  });

  it("entpackt fertige Markdown-Links aus Backticks (Chip statt Code)", () => {
    const out = linkifyAnswer(
      "- `[Betriebsanweisung Leitern](https://collab.dvb.bayern/x/ba.pdf)`\n- `[Platzhalter](URL)`",
    );
    assert.ok(out.includes("- [Betriebsanweisung Leitern](https://collab.dvb.bayern/x/ba.pdf)"), out);
    assert.ok(!out.includes("`[Betriebsanweisung"), out);
    assert.ok(out.includes("`[Platzhalter](URL)`"), out);
    assert.equal((out.match(/\]\(https:/g) || []).length, 1, out);
  });

  it("macht nackte Domains und http-URLs klickbar", () => {
    const out = linkifyAnswer("Siehe bghm.de/abc.html und https://example.com/x.pdf");
    assert.ok(out.includes("[bghm.de](https://bghm.de/abc.html)"), out);
    assert.ok(out.includes("[example.com](https://example.com/x.pdf)"), out);
  });

  it("verlinkt nicht doppelt (kein verschachteltes Link-Ziel)", () => {
    const out = linkifyAnswer("X: https://a.de/b.html");
    assert.equal((out.match(/\]\(https:/g) || []).length, 1, out);
  });

  it("verlinkt den FAQ-Pfad mit Komma im Vault-Namen", () => {
    setKnownVaults(["ASI, BS. UWS, QM, EM"]);
    const out = linkifyAnswer(
      "Quelle: /ASI, BS. UWS, QM, EM/Arbeitssicherheit/faq_vorschr_2.pdf",
    );
    assert.ok(out.includes("[faq_vorschr_2.pdf](/api/vault/file?path="), out);
    const href = out.match(/\]\((\/api\/vault\/file\?path=[^)]+)\)/)[1];
    assert.equal(
      classifyLink(href, "http://127.0.0.1:3847").kind,
      "vault",
    );
  });

  it("macht Vault-Pfade in Backticks klickbar (Quelle: `/…/Datei.pdf`)", () => {
    setKnownVaults(["ASI, BS. UWS, QM, EM"]);
    const out = linkifyAnswer(
      "Quelle: `/ASI, BS. UWS, QM, EM/Arbeitssicherheit/Technische Regeln/TRGS-510.pdf`",
    );
    assert.ok(
      out.includes("[TRGS-510.pdf](/api/vault/file?path="),
      `Pfad im Code-Span soll zum Chip-Link werden: ${out}`,
    );
    assert.ok(!out.includes("`/ASI"), "kein Rest-Backtick, keine rohe Pfadzeile");
    const href = out.match(/\]\((\/api\/vault\/file\?path=[^)]+)\)/)[1];
    assert.equal(
      classifyLink(href, "http://127.0.0.1:3847").path,
      "/ASI, BS. UWS, QM, EM/Arbeitssicherheit/Technische Regeln/TRGS-510.pdf",
    );
  });

  it("loest den Pfad auch mit Vorspann im Code-Span auf", () => {
    setKnownVaults(["HSEQ Sync"]);
    const out = linkifyAnswer("`Quelle: /HSEQ Sync/Themen/PSA.md`");
    assert.ok(out.includes("[PSA.md](/api/vault/file?path="), out);
    assert.ok(out.includes("Quelle:"), "Vorspann bleibt lesbbarer Text");
    assert.ok(!out.includes("`"), "Code-Span ist aufgeloest");
  });

  it("laesst reine Dateinamen in Backticks als Code stehen", () => {
    setKnownVaults(["HSEQ Sync"]);
    const out = linkifyAnswer("Siehe `TRGS-510.pdf` und `README.md`");
    assert.equal(out, "Siehe `TRGS-510.pdf` und `README.md`");
  });

  it("verlinkt Code-Span-Pfade nicht ohne bekannte Vault-Namen", () => {
    setKnownVaults([]);
    const text = "Quelle: `/ASI, BS. UWS, QM, EM/Umweltmanagement/AVV.pdf`";
    assert.equal(linkifyAnswer(text), text);
  });
});

describe("classifyLink", () => {
  const origin = "http://127.0.0.1:3847";

  it("vaultopen und nackte Vault-Pfade", () => {
    const href = `vaultopen:${encodeURIComponent("/HSEQ Sync/Themen/PSA.md")}`;
    assert.deepEqual(classifyLink(href, origin), {
      kind: "vault",
      path: "/HSEQ Sync/Themen/PSA.md",
    });
    assert.equal(classifyLink("/HSEQ Sync/Themen/PSA.md", origin).kind, "vault");
    assert.equal(classifyLink("ASI, BS. UWS, QM, EM/a.pdf", origin).kind, "vault");
  });

  it("same-origin /api/vault/file und .pdf-Pfad → vault, nicht neues Glyph-Fenster", () => {
    const api = `${origin}/api/vault/file?path=${encodeURIComponent("/HSEQ Sync/a.pdf")}`;
    assert.deepEqual(classifyLink(api, origin), { kind: "vault", path: "/HSEQ Sync/a.pdf" });
    assert.equal(
      classifyLink(`${origin}/HSEQ%20Sync/Themen/PSA.md`, origin).kind,
      "vault",
    );
    assert.equal(classifyLink(`${origin}/docs/x.html`, origin).kind, "internal");
  });

  it("externe http(s) → web; obsidian bleibt", () => {
    assert.deepEqual(classifyLink("https://www.dguv.de/de/index.jsp", origin), {
      kind: "web",
      url: "https://www.dguv.de/de/index.jsp",
    });
    assert.equal(classifyLink("http://127.0.0.1:3847/chat", origin).kind, "internal");
    assert.equal(classifyLink("obsidian://open?vault=HSEQ%20Sync", origin).kind, "obsidian");
  });

  it("looksLikeVaultFile", () => {
    assert.equal(looksLikeVaultFile("/V/a.pdf"), true);
    assert.equal(looksLikeVaultFile("x.md#foo"), true);
    assert.equal(looksLikeVaultFile("https://a.de/b.html"), false);
  });

  it("Vault-Datei-href überlebt react-markdown (vaultopen: wird gestrichen)", async () => {
    const { defaultUrlTransform } = await import("react-markdown");
    const href = sourceFileUrl("/ASI, BS. UWS, QM, EM/Arbeitssicherheit/faq_vorschr_2.pdf");
    assert.equal(defaultUrlTransform(href), href);
    assert.equal(defaultUrlTransform("vaultopen:%2Fa.pdf"), "");
  });
});

describe("extractPdfPages query", () => {
  it("hängt format=pages an die File-URL", async () => {
    const { extractPdfPages } = await import("../../client/src/utils/pdfText.js");
    const seen = [];
    const orig = globalThis.fetch;
    globalThis.fetch = async (url) => {
      seen.push(String(url));
      return {
        ok: true,
        json: async () => ({ ok: true, pages: [{ page: 1, text: "Grundbetreuung" }] }),
      };
    };
    try {
      const pages = await extractPdfPages("/api/vault/file?path=%2FASI%2Ffaq.pdf");
      assert.equal(pages[0].text, "Grundbetreuung");
      assert.match(seen[0], /format=pages/);
      assert.match(seen[0], /\/api\/vault\/file\?/);
    } finally {
      globalThis.fetch = orig;
    }
  });
});

describe("shortLinkLabel", () => {
  it("kürzt Vault-Pfad auf Dateiname und URL auf host/…/last", () => {
    assert.equal(
      shortLinkLabel("/ASI, BS. UWS, QM, EM/Arbeitssicherheit/faq_vorschr_2.pdf"),
      "faq_vorschr_2.pdf",
    );
    assert.equal(shortLinkLabel("https://example.com/x.pdf"), "example.com/x.pdf");
    assert.equal(
      shortLinkLabel("https://www.dguv.de/de/praevention/vorschriften/index.jsp"),
      "dguv.de/…/index.jsp",
    );
  });
});

describe("buildWebList", () => {
  it("nimmt http-URLs, dedupliziert, begrenzt", () => {
    const list = buildWebList({
      items: [
        "https://dguv.de/a",
        { url: "https://dguv.de/a" },
        { link: "https://komnet.nrw.de/b" },
        "kein-url",
      ],
    });
    assert.equal(list.length, 2);
    assert.equal(list[0].kind, "web");
    assert.equal(list[0].url, "https://dguv.de/a");
    assert.equal(list[1].url, "https://komnet.nrw.de/b");
  });

  it("nimmt den Seitentitel aus files, wenn die Engine ihn liefert", () => {
    const list = buildWebList({
      files: [
        { url: "https://github.com/Knowledgator/GLiFormer", title: "GitHub - Knowledgator/GLiFormer" },
        { url: "https://exa.ai/docs", title: "Exa Docs" },
      ],
      items: ["https://github.com/Knowledgator/GLiFormer", "https://exa.ai/docs"],
    });
    assert.deepEqual(
      list.map((x) => x.title),
      ["GitHub - Knowledgator/GLiFormer", "Exa Docs"],
    );
  });

  it("faellt auf die Domain zurueck, wenn der Titel fehlt oder eine URL ist", () => {
    const list = buildWebList({
      files: [
        { url: "https://dguv.de/a", title: "" },
        { url: "https://exa.ai/docs", title: "https://exa.ai/docs" },
        { url: "https://komnet.nrw.de/b", title: "   " },
      ],
    });
    assert.deepEqual(
      list.map((x) => x.title),
      ["dguv.de", "exa.ai", "komnet.nrw.de"],
    );
  });

  it("kuerzt einen ueberlangen Titel", () => {
    const lang = "T".repeat(120);
    const list = buildWebList({ files: [{ url: "https://exa.ai/x", title: lang }] });
    assert.ok(list[0].title.length <= 60, String(list[0].title.length));
    assert.ok(list[0].title.endsWith("…"));
  });

  it("beschriftet Chips mit der Domain, nicht mit dem Pfad", () => {
    const list = buildWebList({
      items: [
        "https://www.dguv.de/de/praevention/vorschriften/index.jsp",
        "https://komnet.nrw.de/themen/laerm",
      ],
    });
    assert.deepEqual(
      list.map((x) => x.title),
      ["dguv.de", "komnet.nrw.de"],
    );
  });

  it("unterscheidet gleiche Domains nur dann mit kurzem Zusatz", () => {
    const list = buildWebList({
      items: [
        "https://github.com/Knowledgator/GLiFormer",
        "https://github.com/AbdelStark/awesome-typesafe",
        "https://exa.ai/docs",
      ],
    });
    assert.deepEqual(
      list.map((x) => x.title),
      ["github.com/GLiFormer", "github.com/awesome-typesafe", "exa.ai"],
    );
  });

  it("haelt den Zusatz kurz genug fuer einen Chip", () => {
    const list = buildWebList({
      items: [
        "https://example.com/ein-sehr-langer-dateiname-mit-viel-text.pdf",
        "https://example.com/zweiter-auch-langer-name-hier.pdf",
      ],
    });
    for (const x of list) assert.ok(x.title.length <= 30, x.title);
  });
});

describe("siteLabel", () => {
  it("gibt nur die Domain zurueck, ohne www", () => {
    assert.equal(siteLabel("https://www.dguv.de/de/praevention/index.jsp"), "dguv.de");
    assert.equal(siteLabel("https://example.com/x.pdf"), "example.com");
    assert.equal(siteLabel("http://sub.example.co.uk/a/b/c"), "sub.example.co.uk");
  });

  it("faellt bei Nicht-URLs auf den Dateinamen zurueck", () => {
    assert.equal(siteLabel("/ASI, BS. UWS/Arbeitssicherheit/faq_vorschr_2.pdf"), "faq_vorschr_2.pdf");
    assert.equal(siteLabel(""), "");
  });
});

describe("Quellen-Disziplin (Testbericht 2026-12-12)", () => {
  it("cleanFileTitle entfernt Session-Kennungen", () => {
    assert.equal(
      cleanFileTitle("Zwischenfall_Notfall_Katastrophe.pdf;jsessionid=105E4DEF876C575DB0353AD8D7B87CDC.pdf"),
      "Zwischenfall_Notfall_Katastrophe.pdf",
    );
    assert.equal(
      cleanFileTitle("BekBS-1113.pdf_jsessionid=C54497D4CE915EFF7141A7279BCF0886.1_cid333.pdf"),
      "BekBS-1113.pdf",
    );
    assert.equal(cleanFileTitle("Brandschutz 2020.pdf"), "Brandschutz 2020.pdf");
  });

  it("buildSourceList zeigt bis zu 16 Vault-Quellen", () => {
    const items = Array.from({ length: 10 }, (_, i) => `/V/f${i}.pdf`);
    assert.equal(buildSourceList({ items }).length, 10);
  });

  it("buildWebList trägt Stand und Quellenart weiter", () => {
    const list = buildWebList({
      files: [{ url: "https://www.baua.de/asr-a2-2", title: "ASR A2.2", stand: 2022, quelle: "amtlich" }],
    });
    assert.equal(list[0].stand, 2022);
    assert.equal(list[0].quelle, "amtlich");
  });
});

describe("Retest 2026-12-12: Stand und Trefferart der Vault-Knöpfe", () => {
  it("fileStand liest Jahr und Monat aus dem Dateinamen", () => {
    assert.equal(fileStand("/V/A/2022-02 Erfassung Checkliste.pdf"), "2022-02");
    assert.equal(fileStand("/V/A/Erfassung Checkliste.pdf"), "");
    assert.equal(fileStand("/V/A/DGUV Information_205-003.pdf"), "");
    assert.equal(fileStand("/V/A/Bericht_2020.pdf"), "2020");
  });

  it("buildSourceList setzt den Stand aus dem Namen", () => {
    const list = buildSourceList({
      files: [
        { path: "/V/A/2022-02 Erfassung Checkliste.pdf", treffer: "name" },
        { path: "/V/A/Erfassung Checkliste.pdf", full_text: true, treffer: "gelesen" },
      ],
    });
    assert.equal(list[0].stand, "2022-02");
    assert.equal(list[1].stand, undefined);
    assert.equal(list[0].treffer, "name");
  });

  it("sourceLegend erklärt nur vorkommende Marken", () => {
    assert.equal(sourceLegend([{ full_text: true }]), "✓ vollständig gelesen");
    assert.match(sourceLegend([{ treffer: "name" }, { full_text: true }]), /✓ vollständig gelesen · Name = /);
    assert.equal(sourceLegend([{ treffer: "auszug" }]), "");
  });
});

describe("citedInText — Leiste ohne Doppelungen", () => {
  it("erkennt Vault-Links und Web-Links im Text", () => {
    const text =
      "Siehe [BA Stapler](vaultopen:/Arbeit/BA/BA%20Stapler.pdf) und " +
      "[Quelle](https://example.org/seite/) sowie https://foo.test/a#x.";
    const c = citedInText(text);
    assert.equal(isCitedPath("/Arbeit/BA/BA Stapler.pdf", c), true);
    assert.equal(isCitedPath("/Arbeit/BA/BA Leiter.pdf", c), false);
    assert.equal(isCitedUrl("https://example.org/seite", c), true);
    assert.equal(isCitedUrl("https://foo.test/a", c), true);
    assert.equal(isCitedUrl("https://andere.test/", c), false);
  });

  it("leerer Text zitiert nichts", () => {
    const c = citedInText("");
    assert.deepEqual(c, { paths: [], urls: [] });
  });
});

describe("Fundort im Quellen-Fenster", () => {
  it("sourceFolder: Ordner ohne Vault und Dateiname", () => {
    assert.equal(sourceFolder({ path: "/Arbeit/BA/Geräte/BA Stapler.pdf" }), "BA/Geräte");
    assert.equal(sourceFolder({ path: "/Arbeit/Notiz.md" }), "");
    assert.equal(sourceFolder({ path: "/Notiz.md" }), "");
  });
});

describe("sourcesForFile — Liste auch für Links im Antworttext", () => {
  const messages = [
    { role: "assistant", trace: { sources: { vault: { items: ["/Arbeit/Alt.pdf"] } } } },
    { role: "user", text: "Frage" },
    {
      role: "assistant",
      trace: {
        sources: {
          vault: { files: [{ path: "/Arbeit/BA/Stapler.pdf", title: "Stapler.pdf" }] },
          web: [{ url: "https://example.org/seite/", title: "Seite" }],
        },
      },
    },
  ];

  it("findet die Antwort über Pfad oder Web-Adresse", () => {
    assert.equal(sourcesForFile(messages, { path: "Arbeit/BA/Stapler.pdf" }).length, 2);
    assert.equal(sourcesForFile(messages, { kind: "web", url: "https://example.org/seite" }).length, 2);
    assert.equal(sourcesForFile(messages, { path: "/Arbeit/Alt.pdf" }).length, 1);
  });

  it("Link nur im Antworttext: Liste der Antwort plus dieser Link", () => {
    const text = "Siehe [Regel](https://example.org/regel) und [BA](Stapler.pdf).";
    const mit = messages.map((m, i) => (i === 2 ? { ...m, text } : m));
    const web = sourcesForFile(mit, { kind: "web", url: "https://example.org/regel" });
    assert.deepEqual(web.map(sourceKey), [
      "https://example.org/regel",
      "arbeit/ba/stapler.pdf",
      "https://example.org/seite",
    ]);
    // Kurzer Pfad im Text, langer im Protokoll: eine Karte, nicht zwei.
    assert.equal(sourcesForFile(mit, { path: "Stapler.pdf" }).length, 2);
  });

  it("unbekannte Quelle: keine Liste", () => {
    assert.deepEqual(sourcesForFile(messages, { path: "/Arbeit/Neu.pdf" }), []);
    assert.deepEqual(sourcesForFile([], { path: "" }), []);
  });

  it("sourceKey ignoriert Schreibweise", () => {
    assert.equal(sourceKey({ path: "/Arbeit/BA%20Stapler.pdf" }), sourceKey({ path: "Arbeit/BA Stapler.pdf" }));
  });
});

describe("linkifyAnswer — kein Link im Link", () => {
  it("lässt Domains im Linktext in Ruhe", () => {
    const md = "den [Nachweis bei example.org](https://example.org/a/3.html).";
    assert.equal(linkifyAnswer(md), md);
    const klammer = "[Seite example.org](https://example.org/a_(b)) und Text";
    assert.equal(linkifyAnswer(klammer), klammer);
  });

  it("verlinkt daneben weiter", () => {
    assert.equal(
      linkifyAnswer("[A](https://example.org/a) und example.org"),
      "[A](https://example.org/a) und [example.org](https://example.org)",
    );
  });

  it("Backticks im Linktext", () => {
    assert.equal(linkifyAnswer("[`example.org`](https://example.org/a)"), "[example.org](https://example.org/a)");
  });
});

describe("classifyLink — kodierter Vault-Pfad aus der Antwort", () => {
  it("dekodiert %20 im Linkziel", () => {
    assert.deepEqual(classifyLink("/Arbeit,%20A/BA%20Stapler.pdf", "http://glyph.local"), {
      kind: "vault",
      path: "/Arbeit, A/BA Stapler.pdf",
    });
    assert.equal(classifyLink("/Arbeit/100%.pdf", "http://glyph.local").path, "/Arbeit/100%.pdf");
  });
});
