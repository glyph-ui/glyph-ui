/**
 * Inhalt und Suche des Handbuchs (Handbuch-Kapitel und Legende).
 *
 * Ein Kapitel besteht aus Blöcken: Text (`p`), Zwischentitel (`h`) oder Zeilen
 * (`rows`: [Name, Erklärung, Symbol?]). In Texten gelten **fett** und `Code`.
 * Handbuch = wie man etwas macht, Legende = was ein Symbol tut. Nichts doppelt.
 * tests/unit/handbook.test.js vergleicht Leiste und Sendearten mit dem Code.
 *
 * Copyright (c) 2026 Alexander Hubert · SPDX-License-Identifier: LicenseRef-Proprietary
 */
import { splitByQuery } from "./highlight.js";

export const KINDS = { guide: "Handbuch", legend: "Legende" };

export const CHAPTERS = [
  {
    id: "ask",
    kind: "guide",
    title: "Fragen stellen",
    blocks: [
      { p: "Rechts neben dem Mikrofon steht die **Sendeart**. Sie bestimmt, was mit deiner Nachricht passiert. Welche es gibt, hängt vom Zugang oben rechts ab." },
      { h: "Mit °_Agent" },
      {
        rows: [
          ["Search", "Sucht im Web und antwortet mit Quellen."],
          ["Write", "Formuliert deinen Text, ohne zu recherchieren. Das Ergebnis steht in einem Feld zum Kopieren, darunter Knöpfe wie „Kürzer“."],
          ["Vault", "Sucht in deinen angebundenen Ordnern. Findet sich dort nichts, sucht Glyph bei KomNet und DGUV weiter."],
          ["Swarm", "Für große Fragen: plant, sucht in mehreren Quellen und schreibt einen Bericht mit Belegen."],
        ],
      },
      { p: "Eigene Workflows aus dem Graph stehen im selben Menü." },
      { h: "Mit Grok Build" },
      {
        rows: [
          ["Chat", "Normale Nachricht. Grok Build liest und ändert Dateien im Workspace und führt Befehle aus."],
          ["Deep Search", "Gründliche Recherche in vielen Quellen."],
          ["Fork", "Zweigt vom Chat ab. Dein Text ist der Auftrag für den Abzweig."],
        ],
      },
      { p: "**Faustregel:** Antwort gesucht: Search. Text formulieren: Write. Fundstelle gesucht: Vault. Groß und mit Belegen: Swarm." },
    ],
  },
  {
    id: "sources",
    kind: "guide",
    title: "Quellen lesen",
    blocks: [
      { p: "Unter einer Antwort stehen ihre Quellen als Knöpfe. Ein Klick öffnet die Quelle rechts neben dem Chat, der Chat bleibt bedienbar." },
      {
        rows: [
          ["Übersicht", "Mehrere Quellen stehen links als Karten. Das Symbol im Kopf blendet sie ein und aus."],
          ["Suchen", "Das Suchfeld markiert den Begriff im Dokument, die Pfeile springen zum nächsten Treffer."],
          ["Breite", "Am Rand zwischen Chat und Quelle ziehen. Doppelklick gibt der Quelle die volle Breite."],
          ["Textansicht", "Zeigt den reinen Text, wenn eine Webseite leer bleibt."],
          ["Im Ordner suchen", "Klick auf den Fundort, dann nur in diesem Ordner weitersuchen."],
        ],
      },
      { p: "Nach einer Suche mit **Vault** steht über dem Eingabefeld „Wo weitersuchen?“. Dort Treffer ankreuzen und mit „Mit Auswahl erneut fragen“ genau dazu nachfragen." },
    ],
  },
  {
    id: "files",
    kind: "guide",
    title: "Dateien und Sprache",
    blocks: [
      { h: "Anhänge" },
      { p: "Über das Plus, per Ziehen in den Chat oder per Einfügen, auch Screenshots. Bis zu 8 Dateien je Nachricht, je höchstens 12 MB." },
      { p: "°_Agent liest Textdateien und Bilder bis 4 MB. Ein PDF als Anhang wertet er nicht aus; dafür liegt es besser in einem angebundenen Ordner." },
      { h: "Sprache" },
      { p: "**Diktieren:** Mikrofon antippen, sprechen, noch einmal antippen. Der Text landet im Eingabefeld, gesendet wird erst, wenn du es tust." },
      { p: "**Vorlesen:** Eine fertige Antwort anklicken, dann auf den Lautsprecher." },
    ],
  },
  {
    id: "running",
    kind: "guide",
    title: "Während der Antwort",
    blocks: [
      {
        rows: [
          ["Abbrechen", "Der Pfeil zum Senden wird zum Quadrat. Klick bei leerem Eingabefeld bricht ab."],
          ["Nachlegen", "Weiterschreiben und Enter: Die Nachricht wartet und geht danach von selbst raus. × nimmt sie wieder heraus."],
          ["Plan", "Arbeitet Glyph in Schritten, steht der Plan über dem Eingabefeld."],
          ["Neue Ausgabe", "Hochgescrollt? Der Knopf springt zurück ans Ende."],
          ["Länge", "Der Balken über dem Eingabefeld zeigt, wie voll der Chat ist. Ein langer Chat kostet mehr und wird ungenauer; für ein neues Thema besser einen neuen Chat beginnen."],
        ],
      },
      { p: "**Zurückspulen:** Eigene Nachricht anklicken und auf den Pfeil zurück. Sie und alles danach verschwinden aus dem Verlauf, Dateien bleiben unverändert." },
    ],
  },
  {
    id: "map",
    kind: "guide",
    title: "Verbindungen und Modelle",
    blocks: [
      { p: "Der **Graph** zeigt, welcher Workflow welche Dienste und Ordner nutzt. Kachel oder Linie anklicken, dann „Bearbeiten“ oder „+ Verbinden“. Neue Workflows, Web-Quellen und Ordner kommen über „+ Hinzufügen“ dazu." },
      { h: "Rechte auf Ordner" },
      {
        rows: [
          ["Lesen", "°_Agent liest den Ordner, ändert aber nichts."],
          ["Schreiben", "Liest und schreibt."],
          ["Privat", "Für °_Agent gesperrt. Für Grok Build ist das nur ein Hinweis, keine technische Sperre."],
        ],
      },
      { h: "Modellwahl" },
      { p: "**Automatisch:** Glyph wählt je Workflow das günstigste Modell, das für die Aufgabe gut genug ist. Was zählt, liest es aus der Beschreibung des Workflows; unter dem Feld steht „Daraus gelesen“." },
      { p: "Sinkt das Guthaben unter deine Grenze, nimmt Glyph kostenlose Modelle. Ein im Workflow eingetragenes Modell gilt immer." },
    ],
  },
  {
    id: "chats",
    kind: "guide",
    title: "Chats und Wissen",
    blocks: [
      { p: "**Grok Build** speichert seine Chats. Über die Lupe suchen, öffnen, umbenennen oder schließen. Schließen löscht den Chat von der Festplatte." },
      { p: "**°_Agent** hat keine Liste alter Chats. Neu laden behält den laufenden Chat, „Neuer Chat“ leert ihn." },
      { p: "**Wissen behalten:** `/merken` eingeben. Glyph zeigt eine Karte mit Aufgabe, Lösung und Beleg und schreibt sie erst nach deinem Ja ins Wiki." },
      { p: "Weitere Befehle: `/` im leeren Eingabefeld." },
    ],
  },
  {
    id: "trouble",
    kind: "guide",
    title: "Wenn etwas klemmt",
    blocks: [
      {
        rows: [
          ["Eingabefeld grau", "Keine Verbindung. Kettensymbol oben rechts anklicken."],
          ["Quadrat wird rot", "Seit Minuten keine Ausgabe. Abbrechen und die Nachricht noch einmal senden."],
          ["Grok antwortet nicht", "Im Terminal `grok login` ausführen, dann neu verbinden."],
          ["°_Agent antwortet nicht", "Im Graph steht unter °_Agent „bereit“ oder „nicht erreichbar“. Bei „nicht erreichbar“ läuft der Dienst glyph-agent nicht."],
          ["Hinweis „Dienst neu starten“", "Oberfläche und Dienst haben verschiedene Stände. Kommt nach einem Update kurz vor; bleibt er, den Dienst neu starten."],
          ["Anzeige hängt", "Unten in der Leiste „UI neu laden“."],
        ],
      },
    ],
  },
  {
    id: "setup",
    kind: "guide",
    title: "Einrichten",
    blocks: [
      { p: "Glyph ist selbst keine KI, sondern die Oberfläche für Grok Build und °_Agent. Es läuft auf deinem Rechner." },
      {
        rows: [
          ["Installieren", "Node.js 22 oder neuer, dann `npm install`, `npm run build` und `npm start`."],
          ["Öffnen", "`http://127.0.0.1:5174` im Browser."],
          ["Grok Build", "Einmal `grok login` im Terminal."],
          ["°_Agent", "Dienst glyph-agent starten. Im Graph °_Agent anklicken, „Bearbeiten“, Schlüssel für den Anbieter eintragen."],
          ["Sprache", "Braucht einen Schlüssel von xAI oder OpenRouter."],
        ],
      },
      { p: "Grok Build darf auf dem Rechner alles, was du darfst. Glyph deshalb nicht ungeschützt ins Netz stellen." },
    ],
  },
  {
    id: "rail",
    kind: "legend",
    title: "Linke Leiste",
    blocks: [
      {
        rows: [
          ["Suche & Sessions", "Gespeicherte Chats von Grok Build. Mit °_Agent ausgegraut.", "IconSearch"],
          ["Graph", "Verbindungen, Rechte und Modellwahl.", "IconLage"],
          ["Neuer Chat", "Leert den Chat und beginnt neu.", "IconCompose"],
          ["Befehle & Skills", "Liste zum Einfügen ins Eingabefeld. Gesendet wird nichts.", "IconCommands"],
          ["Wiki", "Öffnet das Inhaltsverzeichnis des Wikis.", "IconWiki"],
          ["Workspace", "Öffnet den Arbeitsordner im Finder.", "IconWorkspace"],
          ["Theme", "Hell oder dunkel.", "IconTheme"],
          ["UI neu laden", "Lädt die Oberfläche neu, der Chat bleibt.", "IconRefresh"],
          ["Handbuch", "Dieses Fenster.", "IconBook"],
        ],
      },
    ],
  },
  {
    id: "head",
    kind: "legend",
    title: "Kopfzeile",
    blocks: [
      {
        rows: [
          ["Zugang", "Grok Build oder °_Agent. Ein Wechsel startet die Verbindung neu."],
          ["Modell", "Klick öffnet die Einstellung im Graph."],
          ["Hybrid", "Nur °_Agent. **Direkt:** beim Anbieter selbst. **Fallback:** über einen Vermittler wie OpenRouter. **Hybrid:** direkt, zu Stoßzeiten über den Vermittler."],
          ["Verbunden", "Klick trennt die Verbindung.", "IconLink"],
          ["Offline", "Klick verbindet wieder.", "IconLinkOff"],
          ["Quelle", "Blendet die zuletzt geöffnete Quelle ein und aus.", "IconSplit"],
        ],
      },
    ],
  },
  {
    id: "messages",
    kind: "legend",
    title: "Eingabefeld und Nachrichten",
    blocks: [
      {
        rows: [
          ["Anhängen", "Dateien und Bilder.", "IconPlus"],
          ["Diktieren", "Starten und stoppen.", "IconMic"],
          ["Kopieren", "Erscheint nach Klick auf eine Nachricht.", "IconCopy"],
          ["Zurückspulen", "An eigenen Nachrichten.", "IconRewind"],
          ["Vorlesen", "An Antworten.", "IconSpeaker"],
        ],
      },
      { h: "In Fenstern neben dem Chat" },
      {
        rows: [
          ["Volle Breite", "Und wieder zurück.", "IconExpand"],
          ["Schließen", "Der Chat bekommt wieder die volle Breite.", "IconClose"],
        ],
      },
    ],
  },
  {
    id: "keys",
    kind: "legend",
    title: "Tasten",
    blocks: [
      {
        rows: [
          ["`Enter`", "Senden. Am Handy: neue Zeile."],
          ["`Shift` `Enter`", "Neue Zeile."],
          ["`↑`", "Im leeren Eingabefeld: frühere Nachrichten."],
          ["`/`", "Befehle und Skills."],
          ["`⌘` `K`", "Befehle und Skills, von überall."],
          ["`Esc`", "Leert das Eingabefeld oder schließt das Fenster."],
          ["`Esc` `Esc`", "Zurückspulen."],
        ],
      },
    ],
  },
];

/**
 * **fett** und `Code` in Stücke zerlegen.
 * @returns {{ text: string, tag: "" | "strong" | "code" }[]}
 */
export function textParts(text) {
  return String(text || "")
    .split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
    .filter(Boolean)
    .map((part) => {
      if (part.startsWith("**")) return { text: part.slice(2, -2), tag: "strong" };
      if (part.length > 2 && part.startsWith("`")) return { text: part.slice(1, -1), tag: "code" };
      return { text: part, tag: "" };
    });
}

/** Alle Texte eines Kapitels in Lesereihenfolge, wie das Fenster sie zeigt. */
export function chapterTexts(chapter) {
  return [
    chapter.title,
    ...chapter.blocks.flatMap((b) => (b.rows ? b.rows.flatMap(([name, text]) => [name, text]) : [b.h || b.p])),
  ];
}

/** Zahl der Markierungen, die das Kapitel zu `query` zeigt. */
export function countHits(chapter, query) {
  if (!String(query || "").trim()) return 0;
  return chapterTexts(chapter)
    .flatMap(textParts)
    .reduce((n, part) => n + splitByQuery(part.text, query).filter((s) => s.hit).length, 0);
}

/**
 * Treffer über mehrere Kapitel, in Reihenfolge.
 * @returns {{ id: string, n: number }[]}  n = Nummer der Markierung im Kapitel
 */
export function findInChapters(chapters, query) {
  return chapters.flatMap((c) => Array.from({ length: countHits(c, query) }, (_, n) => ({ id: c.id, n })));
}
