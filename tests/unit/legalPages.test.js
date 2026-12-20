/**
 * Unit tests: Impressum und Datenschutzhinweis.
 * Copyright (c) 2026 glyph-ui — MIT License
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import {
  LEGAL_PLACEHOLDER,
  esc,
  normalizeLegal,
  readLegal,
  renderDatenschutz,
  renderImpressum,
} from "../../server/legalPages.mjs";
import { isWebGateExempt } from "../../server/webSurface.mjs";

const SAMPLE = {
  name: "Erika Muster",
  street: "Beispielweg 1",
  postalCode: "12345",
  city: "Musterstadt",
  email: "kontakt@glyph-ui.com",
};

describe("normalizeLegal", () => {
  it("fills missing fields with a visible placeholder", () => {
    const l = normalizeLegal({});
    assert.equal(l.name, LEGAL_PLACEHOLDER);
    assert.equal(l.street, LEGAL_PLACEHOLDER);
    assert.equal(l.postalCity, LEGAL_PLACEHOLDER);
    assert.equal(l.email, "kontakt@glyph-ui.com");
    assert.equal(l.phone, "");
  });

  it("joins postal code and city", () => {
    assert.equal(normalizeLegal(SAMPLE).postalCity, "12345 Musterstadt");
  });
});

describe("readLegal", () => {
  it("falls back to placeholders when the file is missing", async () => {
    const l = await readLegal(path.join(os.tmpdir(), "glyph-legal-missing.json"));
    assert.equal(l.name, LEGAL_PLACEHOLDER);
  });
});

describe("renderImpressum", () => {
  it("shows name, address and contact", () => {
    const html = renderImpressum(SAMPLE);
    assert.match(html, /§ 5 Digitale-Dienste-Gesetz/);
    assert.match(html, /Erika Muster<br>Beispielweg 1<br>12345 Musterstadt/);
    assert.match(html, /mailto:kontakt@glyph-ui\.com/);
    assert.doesNotMatch(html, /Telefon/);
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
    for (const name of ["Cloudflare", "OpenRouter", "Exa", "TinyFish"]) {
      assert.ok(html.includes(name), name);
    }
    assert.match(html, /glyph_web/);
    assert.match(html, /keinen Angemessenheitsbeschluss/);
    assert.match(html, /Drittstaaten verarbeitet, darunter Staaten ohne Angemessenheitsbeschluss/);
    // Modellnamen wechseln: der Hinweis nennt nur Herkunftsländer.
    assert.doesNotMatch(html, /Mistral|DeepSeek/);
    assert.match(html, /Postfach eines E-Mail-Anbieters/);
    assert.match(html, /in der Regel nur E-Mails/);
    assert.match(html, /Art\. 77 DSGVO/);
  });
});

describe("legal pages bypass the password gate", () => {
  it("/impressum and /datenschutz are exempt", () => {
    assert.equal(isWebGateExempt({ method: "GET", path: "/impressum" }), true);
    assert.equal(isWebGateExempt({ method: "GET", path: "/datenschutz" }), true);
  });
});

describe("esc", () => {
  it("masks quotes and ampersands", () => {
    assert.equal(esc(`a&"'`), "a&amp;&quot;&#39;");
  });
});
