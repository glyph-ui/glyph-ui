/**
 * Unit tests: Impressum und Datenschutzhinweis.
 * Copyright (c) 2026 glyph-ui — All Rights Reserved
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import {
  esc,
  normalizeLegal,
  readLegal,
  renderDatenschutz,
  renderImpressum,
  renderNutzungsbedingungen,
  TERMS_VERSION,
  termsAccepted,
} from "../../server/legalPages.mjs";
import { isWebGateExempt } from "../../server/webSurface.mjs";
import {
  TERMS_VERSION as CLIENT_TERMS_VERSION,
  rememberTerms,
  termsRemembered,
} from "../../client/src/utils/credit.js";

const SAMPLE = {
  name: "Erika Muster",
  street: "Beispielweg 1",
  postalCode: "12345",
  city: "Musterstadt",
  email: "kontakt@glyph-ui.com",
};

describe("normalizeLegal", () => {
  it("leaves missing fields empty instead of showing a placeholder", () => {
    const l = normalizeLegal({});
    assert.equal(l.name, "");
    assert.equal(l.street, "");
    assert.equal(l.postalCity, "");
    assert.equal(l.country, "");
    assert.equal(l.email, "kontakt@glyph-ui.com");
    assert.equal(l.private, false);
  });

  it("joins postal code and city and adds the country only with an address", () => {
    const l = normalizeLegal(SAMPLE);
    assert.equal(l.postalCity, "12345 Musterstadt");
    assert.equal(l.country, "Deutschland");
    assert.equal(normalizeLegal({ name: "X" }).country, "");
  });
});

describe("normalizeLegal twice (readLegal, then render)", () => {
  it("keeps address and private stage", () => {
    const once = normalizeLegal({ ...SAMPLE, stage: "privat" });
    const twice = normalizeLegal(once);
    assert.equal(twice.postalCity, "12345 Musterstadt");
    assert.equal(twice.private, true);
    assert.match(renderImpressum(once), /Privates, nicht kommerzielles Projekt/);
    assert.match(renderImpressum(once), /12345 Musterstadt/);
  });
});

describe("readLegal", () => {
  it("falls back to empty fields when the file is missing", async () => {
    const l = await readLegal(path.join(os.tmpdir(), "glyph-legal-missing.json"));
    assert.equal(l.name, "");
  });
});

describe("renderImpressum", () => {
  it("shows name, address and contact", () => {
    const html = renderImpressum(SAMPLE);
    assert.match(html, /§ 5 Digitale-Dienste-Gesetz/);
    assert.match(html, /Erika Muster<br>Beispielweg 1<br>12345 Musterstadt/);
    assert.match(html, /mailto:kontakt@glyph-ui\.com/);
    assert.doesNotMatch(html, /Telefon/);
    assert.match(html, /§ 18 Abs\. 1 Medienstaatsvertrag/);
    assert.match(html, /Verbraucherstreitbeilegung/);
  });

  it("private stage: no placeholder, no paragraphs, clear private note", () => {
    const html = renderImpressum({ name: "Erika Muster", stage: "privat" });
    assert.match(html, /Privates, nicht kommerzielles Projekt/);
    assert.match(html, /<p>Erika Muster<\/p>/);
    assert.doesNotMatch(html, /wird ergänzt|§ 5|Verbraucherstreitbeilegung|Deutschland/);
  });

  it("escapes HTML in the stored values", () => {
    const html = renderImpressum({ ...SAMPLE, name: "<script>x</script>" });
    assert.doesNotMatch(html, /<script>x/);
    assert.match(html, /&lt;script&gt;x/);
  });
});

describe("renderDatenschutz", () => {
  it("names every service the web surface actually uses", () => {
    const html = renderDatenschutz(SAMPLE);
    for (const name of ["Cloudflare", "OpenRouter", "Anbieter von Sprachmodellen", "Anbieter von Websuchdiensten"]) {
      assert.ok(html.includes(name), name);
    }
    assert.match(html, /glyph_web/);
    assert.match(html, /keinen Angemessenheitsbeschluss/);
    assert.match(html, /Für andere Drittstaaten, etwa China, gibt es keinen Angemessenheitsbeschluss/);
    // Modellnamen wechseln: der Hinweis nennt nur Herkunftsländer.
    assert.doesNotMatch(html, /Mistral|DeepSeek/);
    assert.match(html, /Postfach eines E-Mail-Anbieters/);
    assert.match(html, /in der Regel nur E-Mails/);
    assert.match(html, /Art\. 77 DSGVO/);
    assert.doesNotMatch(html, /Ko-fi|Spende/);
    // Bewusst knapp: keine Infrastruktur, keine freiwilligen Zusagen.
    assert.doesNotMatch(html, /Rechner des Anbieters|Inhaber oder Gast|Tracking|Art\. 22|Protokolle/);
    // Gastzugang läuft nach 30 Minuten ab — muss im Text stehen (WEB_GUEST_SESSION_TTL_S).
    assert.match(html, /beim Gastzugang 30 Minuten/);
    assert.match(html, /Welches Sprachmodell eine Antwort erzeugt hat, sehen Sie in den Schritten/);
  });
});

describe("renderNutzungsbedingungen", () => {
  it("covers inputs, AI answers, donations and the liability limits", () => {
    const html = renderNutzungsbedingungen();
    assert.match(html, /Ihre Eingaben/);
    // Was jemand eingibt, verantwortet er selbst — keine Vorgaben zur Nutzung.
    assert.doesNotMatch(html, /Arbeitgeber|beruflich/);
    assert.match(html, /ohne Angabe von Gründen/);
    assert.match(html, /wir prüfen sie nicht/);
    assert.match(html, /Zuwendung ohne Gegenleistung/);
    assert.match(html, /keine Zuwendungsbestätigung|Spendenquittung/);
    assert.match(html, /Vorsatz und grober Fahrlässigkeit/);
    assert.match(html, /Leben, Körper oder Gesundheit/);
    assert.match(html, /href="\/nutzungsbedingungen"/);
    assert.match(html, /<h2>8\. Recht<\/h2>/);
    assert.doesNotMatch(html, /Rechte an Inhalten|Massenabfragen/);
  });

  it("private stage: no donation section, sections renumbered", () => {
    const html = renderNutzungsbedingungen({ stage: "privat" });
    assert.doesNotMatch(html, /Unterstützung|Zuwendung|Spendenquittung/);
    assert.match(html, /<h2>5\. Haftung<\/h2>/);
    assert.match(html, /<h2>7\. Recht<\/h2>/);
    assert.match(html, /<h2>3\. Ihre Eingaben<\/h2>/);
  });
});

describe("legal pages bypass the password gate", () => {
  it("/impressum and /datenschutz are exempt", () => {
    assert.equal(isWebGateExempt({ method: "GET", path: "/impressum" }), true);
    assert.equal(isWebGateExempt({ method: "GET", path: "/datenschutz" }), true);
    assert.equal(isWebGateExempt({ method: "GET", path: "/nutzungsbedingungen" }), true);
  });
});

describe("esc", () => {
  it("masks quotes and ampersands", () => {
    assert.equal(esc(`a&"'`), "a&amp;&quot;&#39;");
  });
});

describe("termsAccepted", () => {
  it("only the current version opens the gate", () => {
    assert.equal(termsAccepted({ terms: TERMS_VERSION }), true);
    assert.equal(termsAccepted({ terms: "" }), false);
    assert.equal(termsAccepted({ terms: "2020-01" }), false);
    assert.equal(termsAccepted({}), false);
    assert.equal(termsAccepted(undefined), false);
  });

  it("client and server agree on the version", () => {
    assert.equal(CLIENT_TERMS_VERSION, TERMS_VERSION);
  });
});

describe("remembered consent", () => {
  const mem = () => {
    const m = new Map();
    return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v) };
  };

  it("asks once per browser and version", () => {
    const st = mem();
    assert.equal(termsRemembered(st), false);
    rememberTerms(st);
    assert.equal(termsRemembered(st), true);
  });

  it("asks again after a new version", () => {
    const st = mem();
    st.setItem("gbt-terms", "2020-01");
    assert.equal(termsRemembered(st), false);
  });

  it("survives a blocked storage", () => {
    const broken = { getItem() { throw new Error("x"); }, setItem() { throw new Error("x"); } };
    assert.equal(termsRemembered(broken), false);
    assert.doesNotThrow(() => rememberTerms(broken));
  });
});
