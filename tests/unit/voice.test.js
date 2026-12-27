/**
 * Unit tests: client voice helpers (Node built-in test runner).
 * Copyright (c) 2026 Alexander Hubert — All Rights Reserved
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { textForSpeech, joinDictation } from "../../client/src/utils/voice.js";
import { cleanWhisperText } from "../../server/voice.js";

describe("textForSpeech", () => {
  it("returns empty for empty input", () => {
    assert.equal(textForSpeech(""), "");
    assert.equal(textForSpeech(null), "");
    assert.equal(textForSpeech(undefined), "");
  });

  it("strips fenced code blocks", () => {
    const out = textForSpeech("Vorher\n```js\nconst x = 1;\n```\nNachher");
    assert.match(out, /Vorher/);
    assert.match(out, /Nachher/);
    assert.doesNotMatch(out, /const x/);
  });

  it("unwraps inline code and links", () => {
    assert.equal(textForSpeech("Siehe `foo` und [docs](https://x.ai)"), "Siehe foo und docs");
  });

  it("strips markdown emphasis and headings", () => {
    const out = textForSpeech("## Titel\n**fett** und *kursiv*");
    assert.equal(out, "Titel\nfett und kursiv");
  });

  it("collapses excess blank lines", () => {
    const out = textForSpeech("a\n\n\n\nb");
    assert.equal(out, "a\n\nb");
  });
});

describe("joinDictation (Live-Diktat)", () => {
  it("leeres Feld → nur Diktat", () => {
    assert.equal(joinDictation("", " Hallo Welt "), "Hallo Welt");
  });
  it("hängt mit einem Leerzeichen an den Text vor der Aufnahme", () => {
    assert.equal(joinDictation("Notiz:  ", "Termin Freitag"), "Notiz: Termin Freitag");
  });
  it("Zwischenstände ersetzen sich, Basis bleibt", () => {
    const base = "Bitte";
    assert.equal(joinDictation(base, "prüfe die"), "Bitte prüfe die");
    assert.equal(joinDictation(base, "prüfe die Lagerhalle"), "Bitte prüfe die Lagerhalle");
  });
  it("leeres Diktat → Basis unverändert", () => {
    assert.equal(joinDictation("Text ", ""), "Text ");
  });
});

describe("cleanWhisperText", () => {
  it("behält echten Text, entfernt Logzeilen", () => {
    assert.equal(
      cleanWhisperText("whisper_init: x\n[00:00.000 --> 00:02.000] Hallo zusammen.\nWie geht's?\n"),
      "Wie geht's?",
    );
    assert.equal(cleanWhisperText(" Bitte prüfe das.\n"), "Bitte prüfe das.");
  });
  it("entfernt Phantomsätze bei Stille", () => {
    for (const t of [
      "Untertitel im Auftrag des ZDF, 2017",
      "Untertitelung des ZDF für funk, 2017",
      "Vielen Dank fürs Zuschauen!",
      "(Musik)",
      "*Applaus*",
      "Untertitel der Amara.org-Community",
    ]) {
      assert.equal(cleanWhisperText(`${t}\n`), "", t);
    }
  });
  it("lässt normale Sätze mit „Dank“ stehen", () => {
    assert.equal(cleanWhisperText("Vielen Dank für die Unterlagen.\n"), "Vielen Dank für die Unterlagen.");
  });
});
