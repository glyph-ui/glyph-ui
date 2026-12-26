/**
 * Impressum und Datenschutzhinweis für glyph-ui.com.
 *
 * Beide Seiten sind ohne Anmeldung erreichbar (/impressum, /datenschutz) und
 * werden auf dem Server als schlichtes HTML erzeugt. Name und Anschrift stehen
 * NICHT im Repo: Sie kommen aus ~/.glyph-ui/legal.json. Leere Felder werden
 * weggelassen.
 *
 * Inhalt beschreibt die tatsächlichen Datenwege der Web-Fläche, nur so weit
 * wie vorgeschrieben (Stand 12/2026):
 * Cloudflare (DNS, Tunnel, Mail-Weiterleitung an einen E-Mail-Anbieter, bewusst ohne Namen), Cookie glyph_web, OpenRouter →
 * Modelle wechselnder Anbieter (EU und Drittstaaten, bewusst ohne Namen), Websuche Exa + TinyFish, keine dauerhafte Speicherung
 * der Chats. Ändert sich ein Datenweg, muss dieser Text mitgezogen werden.
 *
 * Copyright (c) 2026 glyph-ui
 * SPDX-License-Identifier: MIT
 */

import fs from "node:fs/promises";

export const LEGAL_STAND = "Dezember 2026";
/**
 * Fassung der Nutzungsbedingungen. Die Anmeldeseite schickt sie mit, sobald
 * das Häkchen gesetzt ist; der Server lässt nur mit passender Fassung herein.
 * Bei wesentlichen Änderungen hochzählen (auch in client/src/utils/credit.js),
 * dann muss bei der nächsten Anmeldung neu zugestimmt werden.
 */
export const TERMS_VERSION = "2026-12";

/** Hat die Anmeldung der aktuellen Fassung zugestimmt? */
export function termsAccepted(body) {
  return String(body?.terms ?? "") === TERMS_VERSION;
}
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
 * Angaben aus legal.json säubern. Unbekannte Felder fallen weg, leere bleiben
 * leer und werden auf der Seite einfach weggelassen (kein Platzhalter).
 * stage "privat": privates Projekt im geschlossenen Kreis — die Seite sagt das
 * und nennt keine Paragrafen. Beim Angebot an alle Feld leeren oder entfernen.
 * @param {unknown} raw
 */
export function normalizeLegal(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const pick = (k) => String(src[k] ?? "").trim();
  // Idempotent: readLegal säubert schon, die render*-Funktionen säubern noch
  // einmal — bereits gesäuberte Felder (postalCity, private) bleiben erhalten.
  const street = pick("street");
  const postalCity =
    [pick("postalCode"), pick("city")].filter(Boolean).join(" ") || pick("postalCity");
  return {
    name: pick("name"),
    street,
    postalCity,
    country: street || postalCity ? pick("country") || "Deutschland" : "",
    email: pick("email") || DEFAULT_EMAIL,
    phone: pick("phone"),
    private: pick("stage").toLowerCase() === "privat" || src.private === true,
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
  const lines = [l.name, l.street, l.postalCity, l.country].filter(Boolean).map(esc);
  return lines.length ? `<p>${lines.join("<br>")}</p>` : "";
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
nav{display:flex;flex-wrap:wrap;gap:10px 18px;font-size:.85rem;color:var(--muted);border-top:1px solid var(--line);margin-top:40px;padding-top:16px}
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
<nav><a href="/">Zurück zu glyph-ui</a><a href="/impressum">Impressum</a><a href="/datenschutz">Datenschutz</a><a href="/nutzungsbedingungen">Nutzungsbedingungen</a></nav>
</main>
</body>
</html>`;
}

/** Impressum: § 5 DDG / § 18 Abs. 1 MStV, im Stadium „privat“ ohne Paragrafen. */
export function renderImpressum(legal) {
  const l = normalizeLegal(legal);
  const intro = l.private
    ? `<div class="hinweis"><strong>Privates, nicht kommerzielles Projekt.</strong> glyph-ui ist ein Hobbyprojekt in Entwicklung und kein öffentlich angebotenes Produkt. Der Zugang ist passwortgeschützt und auf einzelne persönlich eingeladene Personen beschränkt. Es gibt keine Werbung und keine kostenpflichtigen Leistungen.</div>`
    : `<p class="stand">Angaben gemäß § 5 Digitale-Dienste-Gesetz (DDG) und § 18 Abs. 1 Medienstaatsvertrag (MStV)</p>`;
  const odr = l.private
    ? ""
    : `
<h2>Verbraucherstreitbeilegung</h2>
<p>Wir sind nicht bereit und nicht verpflichtet, an Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle teilzunehmen.</p>`;
  return page(
    "Impressum",
    `<h1>Impressum</h1>
${intro}
<h2>${l.private ? "Verantwortlich" : "Anbieter"}</h2>
${addressBlock(l)}
<h2>Kontakt</h2>
${contactBlock(l)}${odr}`,
  );
}

/**
 * Abschnitte mit „<h2>§ Titel“ fortlaufend nummerieren.
 * @param {string} html
 */
function numbered(html) {
  let n = 0;
  return html.replace(/<h2>§ /g, () => `<h2>${++n}. `);
}

/**
 * Datenschutzhinweis nach Art. 13 DSGVO — bewusst knapp: nur Pflichtangaben,
 * keine freiwilligen Zusagen, keine Angaben zur eigenen Infrastruktur.
 * Empfänger als Kategorien, damit ein Anbieterwechsel den Text nicht veralten lässt.
 */
export function renderDatenschutz(legal) {
  const l = normalizeLegal(legal);
  return page(
    "Datenschutz",
    numbered(`<h1>Datenschutzhinweis</h1>
<p class="stand">Stand: ${LEGAL_STAND}</p>

<div class="hinweis"><strong>Bitte geben Sie keine personenbezogenen Daten, Kundendaten oder Betriebsgeheimnisse in den Chat ein.</strong> Ihre Eingaben werden zur Beantwortung an externe Dienste übermittelt, teils außerhalb der EU.</div>

<h2>§ Verantwortlicher</h2>
${addressBlock(l)}
${contactBlock(l)}

<h2>§ Bereitstellung der Website</h2>
<p>Die Website wird über Cloudflare (Cloudflare, Inc., USA) bereitgestellt. Dabei werden technisch notwendige Verbindungsdaten verarbeitet, etwa IP-Adresse, Zeitpunkt und aufgerufene Adresse. Zum Schutz vor dem Erraten von Passwörtern speichern wir fehlgeschlagene Anmeldeversuche je IP-Adresse für höchstens zehn Minuten.</p>
<p>Rechtsgrundlage ist unser berechtigtes Interesse an einem sicheren Betrieb (Art. 6 Abs. 1 lit. f DSGVO). Cloudflare ist unter dem EU-US Data Privacy Framework zertifiziert (Art. 45 DSGVO).</p>

<h2>§ Anmeldung und Cookie</h2>
<p>Nach der Anmeldung setzen wir das technisch notwendige Cookie <code>glyph_web</code> mit einer zufälligen Sitzungskennung. Es gilt 30 Tage, beim Gastzugang 30 Minuten. Für diese Dauer speichern wir die Kennung auch bei uns. Einstellungen der Oberfläche und Ihre Zustimmung zu den Nutzungsbedingungen speichert die Seite nur in Ihrem Browser.</p>
<p>Rechtsgrundlage ist § 25 Abs. 2 Nr. 2 TDDDG sowie Art. 6 Abs. 1 lit. b DSGVO.</p>

<h2>§ Chat-Anfragen</h2>
<p>Für eine Antwort übermitteln wir Ihre Eingaben, den Gesprächsverlauf der laufenden Sitzung und angehängte Dateien an:</p>
<ul>
<li><strong>OpenRouter</strong> (OpenRouter, Inc., USA), das die Anfrage an ein Sprachmodell weiterleitet,</li>
<li><strong>Anbieter von Sprachmodellen</strong> mit Sitz innerhalb oder außerhalb der EU,</li>
<li><strong>Anbieter von Websuchdiensten</strong> mit Sitz in den USA; sie erhalten nur aus Ihrer Frage gebildete Suchbegriffe und aufzurufende Adressen.</li>
</ul>
<p>Welche Anbieter und Modelle genutzt werden, kann sich ändern. Welches Sprachmodell eine Antwort erzeugt hat, sehen Sie in den Schritten zu dieser Antwort. Je nach Anbieter wird Ihre Anfrage auch in Drittstaaten verarbeitet. Für Anbieter in den USA kann ein Angemessenheitsbeschluss (EU-US Data Privacy Framework) bestehen. <strong>Für andere Drittstaaten, etwa China, gibt es keinen Angemessenheitsbeschluss der EU-Kommission.</strong> Dort kann ein geringeres Datenschutzniveau bestehen, insbesondere können staatliche Stellen Zugriff verlangen, ohne dass Ihnen wirksame Rechtsbehelfe zur Verfügung stehen.</p>
<p>Rechtsgrundlage ist die Bereitstellung des von Ihnen genutzten Dienstes (Art. 6 Abs. 1 lit. b DSGVO). Wie lange diese Anbieter Daten aufbewahren, richtet sich nach deren Bedingungen.</p>

<h2>§ Speicherdauer bei uns</h2>
<p>Gesprächsinhalte speichern wir nicht über die laufende Sitzung hinaus. Angehängte Dateien löschen wir nach der Antwort, spätestens nach einer Stunde.</p>

<h2>§ Kontakt per E-Mail</h2>
<p>Wenn Sie an <a href="mailto:${esc(l.email)}">${esc(l.email)}</a> schreiben, leitet Cloudflare die Nachricht an das Postfach eines E-Mail-Anbieters weiter. Dabei kann eine Verarbeitung in den USA stattfinden; die Übermittlung stützt sich dann auf das EU-US Data Privacy Framework. Wir verwenden Ihre Angaben nur zur Bearbeitung Ihrer Anfrage (Art. 6 Abs. 1 lit. b bzw. f DSGVO) und löschen sie, wenn sie dafür nicht mehr gebraucht werden und keine Aufbewahrungspflicht besteht.</p>

<h2>§ Ihre Rechte</h2>
<p>Sie haben das Recht auf Auskunft (Art. 15 DSGVO), Berichtigung (Art. 16), Löschung (Art. 17), Einschränkung der Verarbeitung (Art. 18), Datenübertragbarkeit (Art. 20) und Widerspruch gegen Verarbeitungen auf Grundlage berechtigter Interessen (Art. 21). Wenden Sie sich dazu an die oben genannte Adresse.</p>
<p>Da wir Gesprächsinhalte nicht speichern und Sitzungen keiner Person zuordnen, betrifft das bei uns in der Regel nur E-Mails, die Sie uns geschickt haben. Einstellungen im Speicher Ihres Browsers können Sie jederzeit selbst löschen.</p>
<p>Sie können sich außerdem bei einer Datenschutz-Aufsichtsbehörde beschweren (Art. 77 DSGVO).</p>`),
  );
}

/**
 * Nutzungsbedingungen — bewusst knapp: schützt den Anbieter, ohne ihn selbst
 * zu binden. Vor dem Angebot an Kollegen fachlich prüfen lassen.
 */
export function renderNutzungsbedingungen(legal) {
  const l = normalizeLegal(legal);
  // Hobbyphase: kein Spendenabschnitt (Spendenaufruf = kommerzielles Merkmal).
  const support = l.private
    ? ""
    : `
<h2>§ Freiwillige Unterstützung</h2>
<p>Eine freiwillige Unterstützung über einen externen Zahlungsdienst ist eine Zuwendung ohne Gegenleistung und begründet keine Ansprüche. Eine Spendenquittung wird nicht ausgestellt.</p>
`;
  return page(
    "Nutzungsbedingungen",
    numbered(`<h1>Nutzungsbedingungen</h1>
<p class="stand">Stand: ${LEGAL_STAND}</p>

<h2>§ Geltung</h2>
<p>Diese Bedingungen gelten für die Nutzung von glyph-ui.com. Mit dem Häkchen bei der Anmeldung stimmen Sie ihnen zu. Anbieter ist die im <a href="/impressum">Impressum</a> genannte Person.</p>

<h2>§ Leistung und Zugang</h2>
<p>Die Nutzung ist kostenlos. Ein Anspruch auf Nutzung, Verfügbarkeit oder bestimmte Funktionen besteht nicht. Wir können das Angebot jederzeit und ohne Angabe von Gründen ändern, einschränken oder einstellen und Zugänge sperren. Ihr Zugang ist persönlich; geben Sie ihn nicht weiter.</p>

<h2>§ Ihre Eingaben</h2>
<p>Sie sind für Ihre Eingaben und Dateien selbst verantwortlich; wir prüfen sie nicht. Geben Sie keine personenbezogenen Daten anderer Personen, keine Kundendaten und keine Betriebs- oder Geschäftsgeheimnisse ein.</p>

<h2>§ Antworten</h2>
<p>Antworten werden von KI-Modellen erzeugt, können fehlerhaft sein und ersetzen keine fachliche oder rechtliche Beratung. Prüfen Sie sie vor jeder Verwendung.</p>
${support}
<h2>§ Haftung</h2>
<p>Wir haften unbeschränkt bei Vorsatz und grober Fahrlässigkeit, bei Verletzung von Leben, Körper oder Gesundheit sowie nach dem Produkthaftungsgesetz. Im Übrigen ist unsere Haftung ausgeschlossen, soweit gesetzlich zulässig.</p>

<h2>§ Änderungen</h2>
<p>Wir können diese Bedingungen ändern. Die geänderte Fassung gilt, sobald Sie ihr bei einer Anmeldung zugestimmt haben.</p>

<h2>§ Recht</h2>
<p>Es gilt deutsches Recht. Zwingende Verbraucherschutzvorschriften Ihres Aufenthaltsstaates bleiben unberührt.</p>`),
  );
}
