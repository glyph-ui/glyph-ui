/**
 * Texte der Befehlsliste aufbereiten.
 * Copyright (c) 2026 Alexander Hubert
 * SPDX-License-Identifier: LicenseRef-Proprietary
 */

/** YAML-Reste („>-“, „|“) und Zeilenumbrüche aus Beschreibungen entfernen. */
export function cleanDescription(text) {
  return String(text || "")
    .replace(/^\s*[>|][-+]?\s*/, "")
    .replace(/\s+/g, " ")
    .trim();
}

/*
  glyph-ui.com: kurze deutsche Texte ohne Fachbegriffe (Design-Runde 2026-12-19,
  vom Nutzer freigegeben). Ausgeblendet werden Werkzeuge für Code und Dateien
  sowie alles, was in die Wissenssammlung schreibt — die Web-Fläche liest nur.
*/
export const WEB_SKILL_TEXT = {
  "5-whys":
    "Ursachen finden: fünf Warum-Fragen führen zur eigentlichen Ursache eines Problems.",
  "5-whys-mirror":
    "Ursachen gemeinsam erkunden: Glyph fragt Schritt für Schritt nach und bietet Antworten zur Auswahl.",
  grilling:
    "Plan prüfen: Glyph stellt kritische Fragen, bis die Idee wirklich durchdacht ist.",
  "stop-slop": "Knapp schreiben: Kern zuerst, keine Floskeln, nichts Erfundenes.",
  pdf: "PDF auswerten: Text und Tabellen aus einer PDF herausziehen.",
  docx: "Word-Dokument: Bericht oder Brief als Word-Datei aufsetzen.",
  "optionen-vergleichen":
    "Optionen vergleichen: Glyph beleuchtet eine Frage aus 2–4 Blickwinkeln und fasst die Abwägung zusammen.",
};

/*
  Deutsche Kurztexte für alle Befehle und Skills (Desktop und Web). Ersetzen die
  englische oder gemischte Beschreibung aus Grok, Plugins und SKILL.md komplett.
  Auf glyph-ui.com hat WEB_SKILL_TEXT Vorrang. Unbekannte Namen behalten ihren
  Originaltext — neue Einträge hier ergänzen.
*/
export const GERMAN_TEXT = {
  // Ursachen, Prüfen, Schreiben
  "5-whys": WEB_SKILL_TEXT["5-whys"],
  "5-whys-mirror": WEB_SKILL_TEXT["5-whys-mirror"],
  grilling: WEB_SKILL_TEXT.grilling,
  "grill-with-docs":
    "Plan gegen Doku prüfen: kritische Fragen, dabei Begriffe und Entscheidungen festhalten.",
  "domain-modeling":
    "Fachbegriffe schärfen: Begriffe gegen das Glossar prüfen und Entscheidungen festhalten.",
  "stop-slop": WEB_SKILL_TEXT["stop-slop"],
  "optionen-vergleichen": WEB_SKILL_TEXT["optionen-vergleichen"],
  "subagent-arena":
    "Mehrere Blickwinkel: 2–4 unabhängige Agenten beantworten dieselbe Frage, danach eine Zusammenfassung.",
  "precise-task":
    "Präzise Aufgabe: zerlegt die Aufgabe, prüft bei Bedarf Doku und Vault und liefert nur die genaue Antwort.",
  merken: "Merken: eine Erkenntnis nach Vorlage in die Wissenssammlung eintragen, erst nach Ja.",
  "vault-ingest":
    "Quelle einarbeiten: eine PDF oder einen Text auswerten und in die Wissenssammlung übernehmen.",
  "einmal-job":
    "Fester Job: Arbeit einmal üben, danach läuft sie automatisch nach Zeitplan.",

  // Dateien
  docx: "Word-Dokument: Word-Dateien erstellen, lesen und bearbeiten.",
  pdf: "PDF: lesen, erstellen, zusammenführen, teilen, Texterkennung und Formulare ausfüllen.",
  pptx: "Präsentation: Foliensätze erstellen, lesen und bearbeiten.",

  // Recherche und Web
  "deep-research":
    "Tiefe Recherche: mehrere Agenten suchen parallel, prüfen Belege gegeneinander und schreiben einen Bericht mit Quellen.",
  "exa-search": "Exa-Recherche: gründliche Websuche, wenn eine einfache Suche nicht reicht.",
  "build-with-exa":
    "Mit Exa bauen: Exa-Schnittstellen für Suche, Inhalte und Antworten in Programme einbinden.",
  "tinyfish-research": "Web-Recherche: aktuelle Informationen suchen und Seiten lesen.",
  "tinyfish-web": "Web-Werkzeug wählen: das passende TinyFish-Werkzeug für eine Web-Aufgabe finden.",
  "tinyfish-automation":
    "Browser-Automatisierung: Websites bedienen, Formulare ausfüllen, Daten nach Klicks auslesen.",
  "tinyfish-authenticated":
    "Angemeldete Websites: Seiten automatisieren, auf denen du eingeloggt bist.",
  "tinyfish-browser":
    "Ferngesteuerter Browser: Chrome-Sitzung für eigene Skripte (Playwright, Puppeteer, Selenium).",

  // Code und Entwicklung
  "code-review":
    "Strenge Code-Prüfung: Wartbarkeit, Abstraktionen, zu große Dateien und verschachtelte Bedingungen.",
  review:
    "Änderungen prüfen: ein Prüf-Agent sieht sich offene Änderungen, einen Branch oder einen Pull Request an.",
  implement:
    "Umsetzen mit Prüfung: bauen, von 2–7 Prüfern prüfen lassen und nachbessern, bis nichts mehr offen ist.",
  design:
    "Design-Dokument: schreiben und prüfen lassen, bis beide Seiten zustimmen, mit Umsetzungsplan.",
  "execute-plan":
    "Plan umsetzen: Schritte aus einem Design-Dokument parallel umsetzen, prüfen und als Pull Requests bündeln.",
  "pr-babysit":
    "Pull Requests betreuen: CI-Fehler beheben, Kommentare abarbeiten, Konflikte lösen.",
  "tdd-intelligence": "Test zuerst: erst einen fehlschlagenden Test schreiben, dann umsetzen.",
  "frontend-ux-engineer":
    "Oberflächen gestalten: brauchbare Screens, Feinschliff, mobil tauglich, Zustände und Barrierefreiheit.",
  "build-with-ai":
    "KI in Apps einbauen: Anbieter und Schnittstelle für KI-Funktionen wählen und anbinden.",
  "threejs-frame-conventions":
    "3D-Spielcode: Regeln, damit Steuerung, Kamera und Kollision in Three.js zusammenpassen.",
  "game-assets":
    "Spielgrafik: Sprites, Animationen, Kacheln, Icons und 3D-Modelle erzeugen.",
  imagine: "Bilder und Videos: mit den Imagine-Werkzeugen erzeugen und bearbeiten.",

  // Skills, Workflows, Einrichtung
  "create-skill": "Skill anlegen: Schritt für Schritt einen neuen Skill erstellen.",
  "skill-design-principles":
    "Skills gut schreiben: knappe Grundsätze für das Verfassen und Überarbeiten von Skills.",
  "create-workflow":
    "Workflow anlegen: einen mehrstufigen Ablauf mit mehreren Agenten schreiben, testen und speichern.",
  workflow:
    "Workflows: gespeicherten Ablauf starten, Läufe anzeigen, pausieren, fortsetzen oder stoppen.",
  learn:
    "Einrichtung verbessern: aus eigenen Sitzungen lernen, Skills ergänzen oder ungenutzte entfernen.",
  "learn-traces":
    "Aus Sitzungen lernen: viele Sitzungen auswerten und Änderungen an Skills und Plugins vorschlagen.",
  "long-running-background-tasks":
    "Hintergrundaufgaben: Regeln für Aufgaben, die nach dem Start weiterlaufen (Jobs, CI, Server, lange Builds).",
  loop: "Wiederholen: einen Auftrag in festem Abstand immer wieder ausführen.",
  goal: "Ziel setzen: ein eigenständiges Ziel festlegen, verwalten oder den Stand prüfen.",
  plugins: "Plugins verwalten: auflisten, neu laden, vertrauen, hinzufügen oder entfernen.",
  "reload-plugins": "Plugins neu laden: Plugins von der Festplatte neu einlesen.",
  statusline: "Statuszeile einstellen.",
  "always-approve":
    "Ohne Nachfrage: schaltet um, ob vor Aktionen eine Freigabe abgefragt wird.",

  // Sitzung und Gedächtnis
  compact: "Verlauf verdichten: fasst das Gespräch zusammen und schafft Platz im Kontext.",
  context: "Kontext anzeigen: Füllstand des Kontextfensters und Sitzungsdaten.",
  "session-info": "Sitzungsinfo: Modell, Anzahl der Runden und Kontextnutzung.",
  memory: "Erinnerungen: gespeicherte Erinnerungen ansehen und verwalten.",
  dream: "Erinnerungen ordnen: neue Notizen in thematische Einträge zusammenführen.",
  flush: "Gedächtnis sichern: Gesprächsgedächtnis sofort auf die Festplatte schreiben.",
  feedback: "Rückmeldung: Feedback zur aktuellen Sitzung an Grok senden.",
  "resume-claude": "Sitzung übernehmen: Arbeit aus einer Claude-Code-Sitzung fortsetzen.",
  "resume-codex": "Sitzung übernehmen: Arbeit aus einer Codex-Sitzung fortsetzen.",
  "resume-cursor": "Sitzung übernehmen: Arbeit aus einer Cursor-Sitzung fortsetzen.",
};

/** Befehle/Skills mit deutschem Text (Desktop). Unbekannte bleiben unverändert. */
export function germanCommands(items) {
  return (items || []).map((s) => {
    const name = String(s?.name || "").replace(/^\//, "");
    const text = GERMAN_TEXT[name];
    return text ? { ...s, description: text } : s;
  });
}

export const WEB_HIDDEN_SKILLS = new Set([
  "review",
  "grill-with-docs",
  "merken",
  "vault-ingest",
]);

/** Skills für glyph-ui.com: Ausgeblendete weg, deutsche Kurztexte, keine Args-Zeile. */
export function webSkills(skills) {
  return (skills || [])
    .filter((s) => {
      const name = String(s?.name || "").replace(/^\//, "");
      return name && !WEB_HIDDEN_SKILLS.has(name);
    })
    .map((s) => {
      const name = String(s.name).replace(/^\//, "");
      const text = WEB_SKILL_TEXT[name] || GERMAN_TEXT[name];
      return text ? { ...s, description: text, inputHint: undefined } : s;
    });
}

/**
 * Startet diese Nachricht einen Ablauf (eigener Skill, „/name …“)? Spiegelt die
 * Regel der °_Agent-Brücke (server/skillExpand.mjs): nur Skills aus dem eigenen
 * Ordner, auf dem Web nur freigegebene. Liefert den Namen oder null.
 */
export function skillCallName(text, skills, { web = false } = {}) {
  const m = /^\s*\/([a-z0-9][a-z0-9_-]*)(?:\s|$)/i.exec(String(text || ""));
  if (!m) return null;
  const name = m[1].toLowerCase();
  const hit = (skills || []).find(
    (s) => String(s?.name || "").replace(/^\//, "").toLowerCase() === name,
  );
  if (!hit || hit.source !== "user") return null;
  if (web && hit.customer !== true) return null;
  return name;
}
