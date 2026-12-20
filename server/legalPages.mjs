/**
 * Impressum und Datenschutzhinweis für glyph-ui.com.
 *
 * Beide Seiten sind ohne Anmeldung erreichbar (/impressum, /datenschutz) und
 * werden auf dem Server als schlichtes HTML erzeugt. Name und Anschrift stehen
 * NICHT im Repo: Sie kommen aus ~/.glyph-ui/legal.json. Fehlt dort etwas,
 * erscheint ein sichtbarer Platzhalter.
 *
 * Inhalt beschreibt die tatsächlichen Datenwege der Web-Fläche (Stand 12/2026):
 * Cloudflare (DNS, Tunnel, Mail-Weiterleitung an einen E-Mail-Anbieter, bewusst ohne Namen), Cookie glyph_web, OpenRouter →
 * Modelle wechselnder Anbieter (EU und Drittstaaten, bewusst ohne Namen), Websuche Exa + TinyFish, keine dauerhafte Speicherung
 * der Chats. Ändert sich ein Datenweg, muss dieser Text mitgezogen werden.
 *
 * Copyright (c) 2026 glyph-ui
 * SPDX-License-Identifier: MIT
 */

import fs from "node:fs/promises";

export const LEGAL_STAND = "Dezember 2026";
export const LEGAL_PLACEHOLDER = "[wird ergänzt]";
const DEFAULT_EMAIL = "kontakt@glyph-ui.com";

/** HTML-Sonderzeichen maskieren. */
export function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Angaben aus legal.json säubern. Unbekannte Felder fallen weg, leere werden
 * zum Platzhalter (außer Telefon: das ist freiwillig).
 * @param {unknown} raw
 */
export function normalizeLegal(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const pick = (k) => String(src[k] ?? "").trim();
  const email = pick("email") || DEFAULT_EMAIL;
  return {
    name: pick("name") || LEGAL_PLACEHOLDER,
    street: pick("street") || LEGAL_PLACEHOLDER,
    postalCity:
      [pick("postalCode"), pick("city")].filter(Boolean).join(" ") || LEGAL_PLACEHOLDER,
    country: pick("country") || "Deutschland",
    email,
    phone: pick("phone"),
  };
}

/** legal.json lesen; fehlt sie oder ist kaputt, gibt es nur Platzhalter. */
export async function readLegal(file) {
  try {
    return normalizeLegal(JSON.parse(await fs.readFile(file, "utf8")));
  } catch {
    return normalizeLegal({});
  }
}

function addressBlock(l) {
  return `<p>${esc(l.name)}<br>${esc(l.street)}<br>${esc(l.postalCity)}<br>${esc(l.country)}</p>`;
}

function contactBlock(l) {
  const mail = `E-Mail: <a href="mailto:${esc(l.email)}">${esc(l.email)}</a>`;
  return `<p>${mail}${l.phone ? `<br>Telefon: ${esc(l.phone)}` : ""}</p>`;
}

const STYLE = `
:root{color-scheme:dark light;--bg:#0e0e10;--text:#e8e6e1;--muted:#9a978f;--gold:#c9a227;--line:#2a2a2e}
@media (prefers-color-scheme:light){:root{--bg:#faf9f6;--text:#1d1c1a;--muted:#6b6860;--gold:#9a7a12;--line:#e2dfd6}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:16px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
main{max-width:720px;margin:0 auto;padding:48px 24px 64px}
h1{font-size:1.6rem;margin:0 0 4px}
h2{font-size:1.05rem;margin:32px 0 8px;color:var(--gold)}
p,li{margin:0 0 10px}
ul{padding-left:20px}
a{color:inherit;text-decoration:underline;text-decoration-color:var(--gold);text-underline-offset:3px}
.stand{color:var(--muted);font-size:.85rem;margin-bottom:24px}
.hinweis{border:1px solid var(--gold);border-radius:6px;padding:12px 14px;margin:16px 0}
nav{display:flex;gap:18px;font-size:.85rem;color:var(--muted);border-top:1px solid var(--line);margin-top:40px;padding-top:16px}
`;

function page(title, body) {
  return `<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(title)} · glyph-ui</title>
<link rel="icon" href="/favicon.ico">
<style>${STYLE}</style>
</head>
<body>
<main>
${body}
<nav><a href="/">Zurück zu glyph-ui</a><a href="/impressum">Impressum</a><a href="/datenschutz">Datenschutz</a></nav>
</main>
</body>
</html>`;
}

/** Impressum nach § 5 DDG. */
export function renderImpressum(legal) {
  const l = normalizeLegal(legal);
  return page(
    "Impressum",
    `<h1>Impressum</h1>
<p class="stand">Angaben gemäß § 5 Digitale-Dienste-Gesetz (DDG)</p>
<h2>Anbieter</h2>
${addressBlock(l)}
<h2>Kontakt</h2>
${contactBlock(l)}
<h2>Hinweis zum Angebot</h2>
<p>glyph-ui ist ein Recherche- und Schreibassistent. Die Antworten werden von KI-Modellen erzeugt und können Fehler enthalten; sie ersetzen keine fachliche oder rechtliche Prüfung.</p>
<h2>Verbraucherstreitbeilegung</h2>
<p>Wir sind nicht bereit und nicht verpflichtet, an Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle teilzunehmen.</p>`,
  );
}

/** Datenschutzhinweis nach Art. 13 DSGVO. */
export function renderDatenschutz(legal) {
  const l = normalizeLegal(legal);
  return page(
    "Datenschutz",
    `<h1>Datenschutzhinweis</h1>
<p class="stand">Stand: ${LEGAL_STAND}</p>

<div class="hinweis"><strong>Bitte geben Sie keine personenbezogenen Daten, Kundendaten oder Betriebsgeheimnisse in den Chat ein.</strong> Ihre Eingaben werden zur Beantwortung an externe KI- und Suchdienste übermittelt, teils außerhalb der EU (siehe Abschnitt 5).</div>

<h2>1. Verantwortlicher</h2>
${addressBlock(l)}
${contactBlock(l)}

<h2>2. Überblick</h2>
<p>glyph-ui.com ist ein Recherche- und Schreibassistent. Es gibt keine Werbung, kein Tracking und keine Analysewerkzeuge. Ihre Eingaben werden nicht zum Erstellen von Nutzerprofilen verwendet. Eine automatisierte Entscheidungsfindung im Sinne von Art. 22 DSGVO findet nicht statt.</p>

<h2>3. Aufruf der Website und Cloudflare</h2>
<p>Die Website läuft auf einem Rechner des Anbieters in Deutschland und ist über den Dienst Cloudflare erreichbar (Cloudflare, Inc., 101 Townsend St., San Francisco, CA 94107, USA). Cloudflare übernimmt die Namensauflösung (DNS), die verschlüsselte Verbindung und den Schutz vor Angriffen. Dabei verarbeitet Cloudflare technisch notwendige Verbindungsdaten wie Ihre IP-Adresse, Zeitpunkt des Abrufs, aufgerufene Adresse und Angaben zum Browser.</p>
<p>Rechtsgrundlage ist unser berechtigtes Interesse an einem sicheren und erreichbaren Angebot (Art. 6 Abs. 1 lit. f DSGVO). Cloudflare ist unter dem EU-US Data Privacy Framework zertifiziert; die Übermittlung in die USA stützt sich auf den Angemessenheitsbeschluss der EU-Kommission (Art. 45 DSGVO). Wir selbst speichern keine IP-Adressen dauerhaft. Zum Schutz vor dem Erraten des Passworts merken wir uns fehlgeschlagene Anmeldeversuche je IP-Adresse für zehn Minuten im Arbeitsspeicher.</p>

<h2>4. Anmeldung, Cookie und Speicher im Browser</h2>
<p>Nach der Anmeldung mit Passwort setzen wir ein technisch notwendiges Cookie namens <code>glyph_web</code>. Es enthält nur eine zufällige Sitzungskennung und gilt 30 Tage (Gastzugang: 30 Minuten). Auf dem Server speichern wir dazu die Kennung, den Zeitpunkt der Anmeldung und die Zugangsart (Inhaber oder Gast), aber keine IP-Adresse und keinen Namen. Nach Ablauf wird der Eintrag entfernt.</p>
<p>Außerdem legt die Seite im Speicher Ihres Browsers Einstellungen ab, etwa Hell- oder Dunkeldarstellung und den zuletzt gewählten Modus. Diese Angaben verlassen Ihr Gerät nicht.</p>
<p>Rechtsgrundlage ist § 25 Abs. 2 Nr. 2 TDDDG (unbedingt erforderlich für den gewünschten Dienst) sowie Art. 6 Abs. 1 lit. b DSGVO.</p>

<h2>5. Chat-Anfragen, KI-Modelle und Websuche</h2>
<p>Damit eine Antwort entstehen kann, übermitteln wir Ihre Eingabe, den bisherigen Gesprächsverlauf der laufenden Sitzung und angehängte Dateien an folgende Dienste:</p>
<ul>
<li><strong>OpenRouter</strong> (OpenRouter, Inc., USA) vermittelt die Anfrage an ein Sprachmodell. Welches Modell antwortet, wählen wir nach Verfügbarkeit, Qualität und Kosten aus; die Auswahl kann sich jederzeit ändern, auch während einer Sitzung, wenn ein Modell nicht antwortet.</li>
<li><strong>Anbieter von Sprachmodellen</strong> betreiben die Modelle, an die OpenRouter die Anfrage weitergibt. Sie können ihren Sitz innerhalb oder außerhalb der EU haben. Je nach gewähltem Modell wird Ihre Anfrage daher auch in Drittstaaten verarbeitet, darunter Staaten ohne Angemessenheitsbeschluss der EU-Kommission wie China.</li>
<li><strong>Exa</strong> (Exa Labs, Inc., USA) und <strong>TinyFish</strong> (TinyFish, Inc., USA) führen Websuchen aus und lesen Webseiten. An sie gehen aus Ihrer Frage gebildete Suchbegriffe und aufzurufende Adressen, nicht der ganze Gesprächsverlauf.</li>
</ul>
<p>Rechtsgrundlage ist die Bereitstellung des von Ihnen genutzten Dienstes (Art. 6 Abs. 1 lit. b DSGVO). Für Anbieter in den USA kann ein Angemessenheitsbeschluss (EU-US Data Privacy Framework) bestehen. <strong>Für andere Drittstaaten, etwa China, gibt es keinen Angemessenheitsbeschluss der EU-Kommission.</strong> Dort kann ein geringeres Datenschutzniveau bestehen, insbesondere können staatliche Stellen Zugriff verlangen, ohne dass Ihnen wirksame Rechtsbehelfe zur Verfügung stehen. Geben Sie deshalb keine personenbezogenen oder vertraulichen Inhalte ein.</p>
<p>Wie lange die genannten Dienste Daten aufbewahren, richtet sich nach deren eigenen Bedingungen.</p>

<h2>6. Speicherdauer bei uns</h2>
<p>Gesprächsverläufe werden auf unserem Rechner nur für die laufende Sitzung im Arbeitsspeicher gehalten und nicht dauerhaft gespeichert. Mit dem Neustart des Dienstes oder einer neuen Sitzung sind sie gelöscht. Angehängte Dateien werden nach der Antwort gelöscht, spätestens nach einer Stunde. Die Protokolle des Dienstes enthalten Fehlermeldungen, aber keine Inhalte Ihrer Fragen.</p>

<h2>7. Kontakt per E-Mail</h2>
<p>Wenn Sie an <a href="mailto:${esc(l.email)}">${esc(l.email)}</a> schreiben, leitet Cloudflare (siehe Abschnitt 3) die Nachricht an das Postfach eines E-Mail-Anbieters weiter. Dabei kann eine Verarbeitung in den USA stattfinden; die Übermittlung stützt sich dann auf das EU-US Data Privacy Framework. Wir verwenden Ihre Angaben nur, um Ihre Anfrage zu beantworten (Art. 6 Abs. 1 lit. b bzw. f DSGVO), und löschen sie, wenn sie dafür nicht mehr gebraucht werden und keine Aufbewahrungspflicht besteht.</p>

<h2>8. Links zu anderen Seiten</h2>
<p>Die Seite enthält Links, etwa zur Spendenplattform Ko-fi. Erst wenn Sie einen solchen Link anklicken, werden Daten an den jeweiligen Anbieter übertragen; dann gelten dessen Datenschutzbestimmungen.</p>

<h2>9. Ihre Rechte</h2>
<p>Sie haben das Recht auf Auskunft (Art. 15 DSGVO), Berichtigung (Art. 16), Löschung (Art. 17), Einschränkung der Verarbeitung (Art. 18), Datenübertragbarkeit (Art. 20) und Widerspruch gegen Verarbeitungen auf Grundlage berechtigter Interessen (Art. 21). Wenden Sie sich dazu an die oben genannte Adresse.</p>
<p>Da wir Gesprächsinhalte nicht speichern und Sitzungen keiner Person zuordnen, betrifft das bei uns in der Regel nur E-Mails, die Sie uns geschickt haben. Einstellungen im Speicher Ihres Browsers können Sie jederzeit selbst löschen.</p>
<p>Sie können sich außerdem bei einer Datenschutz-Aufsichtsbehörde beschweren (Art. 77 DSGVO), insbesondere in dem Bundesland, in dem Sie wohnen oder arbeiten.</p>`,
  );
}
