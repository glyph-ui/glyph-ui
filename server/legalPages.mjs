/**
 * Impressum und Datenschutzhinweis für glyph-ui.com.
 *
 * Beide Seiten sind ohne Anmeldung erreichbar (/impressum, /datenschutz) und
 * werden auf dem Server als schlichtes HTML erzeugt. Name und Anschrift stehen
 * NICHT im Repo: Sie kommen aus ~/.glyph-ui/legal.json. Leere Felder werden
 * weggelassen.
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
${contactBlock(l)}
<h2>Hinweis zum Angebot</h2>
<p>glyph-ui ist ein Recherche- und Schreibassistent. Die Antworten werden von KI-Modellen erzeugt und können Fehler enthalten; sie ersetzen keine fachliche oder rechtliche Prüfung.</p>${odr}`,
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
<p>Die Seite enthält Links zu Angeboten anderer Anbieter, etwa zu Quellen in den Antworten. Erst wenn Sie einen solchen Link anklicken, werden Daten an den jeweiligen Anbieter übertragen; dann gelten dessen Datenschutzbestimmungen.</p>

<h2>9. Ihre Rechte</h2>
<p>Sie haben das Recht auf Auskunft (Art. 15 DSGVO), Berichtigung (Art. 16), Löschung (Art. 17), Einschränkung der Verarbeitung (Art. 18), Datenübertragbarkeit (Art. 20) und Widerspruch gegen Verarbeitungen auf Grundlage berechtigter Interessen (Art. 21). Wenden Sie sich dazu an die oben genannte Adresse.</p>
<p>Da wir Gesprächsinhalte nicht speichern und Sitzungen keiner Person zuordnen, betrifft das bei uns in der Regel nur E-Mails, die Sie uns geschickt haben. Einstellungen im Speicher Ihres Browsers können Sie jederzeit selbst löschen.</p>
<p>Sie können sich außerdem bei einer Datenschutz-Aufsichtsbehörde beschweren (Art. 77 DSGVO), insbesondere in dem Bundesland, in dem Sie wohnen oder arbeiten.</p>`,
  );
}

/** Nutzungsbedingungen (Entwurf, vor dem Angebot an alle fachlich prüfen lassen). */
export function renderNutzungsbedingungen(legal) {
  const l = normalizeLegal(legal);
  // Hobbyphase: kein Spendenabschnitt (Spendenaufruf = kommerzielles Merkmal).
  const support = l.private
    ? ""
    : `<h2>§ Freiwillige Unterstützung</h2>
<p>Sie können glyph-ui freiwillig über einen externen Zahlungsdienst unterstützen. Die Unterstützung ist eine freiwillige Zuwendung ohne Gegenleistung. Sie begründet keinen Anspruch auf Nutzung, Verfügbarkeit, Funktionen oder Support und ändert nichts daran, dass das Angebot unentgeltlich ist. Eine Zuwendungsbestätigung für das Finanzamt (Spendenquittung) können wir nicht ausstellen. Für die Zahlung gelten die Bedingungen und der Datenschutzhinweis des Zahlungsdienstes.</p>

`;
  let n = 0;
  const html = `<h1>Nutzungsbedingungen</h1>
<p class="stand">Stand: ${LEGAL_STAND}</p>

<div class="hinweis"><strong>Geben Sie keine personenbezogenen Daten, Kundendaten oder Betriebsgeheimnisse ein.</strong> Antworten stammen von KI-Modellen und müssen vor jeder Verwendung geprüft werden.</div>

<h2>§ Geltung</h2>
<p>Diese Bedingungen gelten für die Nutzung von glyph-ui.com. Mit dem Häkchen bei der Anmeldung stimmen Sie ihnen zu. Anbieter ist die im <a href="/impressum">Impressum</a> genannte Person. Wie wir mit Daten umgehen, steht im <a href="/datenschutz">Datenschutzhinweis</a>.</p>

<h2>§ Leistung</h2>
<p>glyph-ui ist ein Recherche- und Schreibassistent. Die Nutzung ist kostenlos. Es besteht kein Anspruch auf Nutzung, auf eine bestimmte Verfügbarkeit, auf bestimmte Funktionen oder auf bestimmte KI-Modelle. Wir können das Angebot jederzeit ändern, einschränken oder einstellen.</p>

<h2>§ Zugang</h2>
<p>Ihr Zugang ist persönlich. Geben Sie Ihr Passwort nicht weiter. Wir können Zugänge jederzeit sperren, insbesondere bei einem Verstoß gegen diese Bedingungen oder bei Missbrauch.</p>

<h2>§ Ihre Eingaben</h2>
<p>Sie sind für Ihre Eingaben und hochgeladenen Dateien selbst verantwortlich. Bitte geben Sie insbesondere nicht ein:</p>
<ul>
<li>personenbezogene Daten anderer Personen, etwa von Beschäftigten, Kunden oder Patienten,</li>
<li>Kundendaten, Betriebs- und Geschäftsgeheimnisse oder vertrauliche Unterlagen,</li>
<li>Gesundheitsdaten und andere besonders schützenswerte Angaben,</li>
<li>Inhalte, deren Weitergabe gegen Gesetze, Verträge oder Rechte Dritter verstößt.</li>
</ul>
<p>Nutzen Sie glyph-ui für Ihre berufliche Tätigkeit, klären Sie vorher mit Ihrem Arbeitgeber, ob und wofür Sie den Dienst verwenden dürfen. Unzulässig sind außerdem automatisierte Massenabfragen, Versuche, Schutzmaßnahmen zu umgehen, und jede Nutzung, die den Betrieb stört.</p>

<h2>§ Antworten</h2>
<p>Antworten werden von KI-Modellen erzeugt. Sie können falsch, unvollständig oder veraltet sein, auch wenn sie Quellen nennen. Sie sind keine Rechts-, Steuer-, Medizin- oder Sicherheitsberatung und ersetzen keine fachliche Prüfung. Maßgeblich sind stets die geltenden Gesetze, Vorschriften und Regeln selbst, etwa im Arbeitsschutz. Prüfen Sie jede Antwort, bevor Sie sie verwenden oder weitergeben.</p>

<h2>§ Rechte an Inhalten</h2>
<p>Wir beanspruchen keine Rechte an Ihren Eingaben oder an den Antworten. Verwenden Sie Antworten, achten Sie selbst auf Rechte Dritter, etwa an zitierten Texten.</p>

${support}<h2>§ Haftung</h2>
<p>Wir haften unbeschränkt bei Vorsatz und grober Fahrlässigkeit, bei Verletzung von Leben, Körper oder Gesundheit sowie nach dem Produkthaftungsgesetz. Im Übrigen ist unsere Haftung ausgeschlossen, soweit gesetzlich zulässig. Das gilt insbesondere für Schäden, die aus der Verwendung von Antworten oder aus Eingaben entstehen, die nach Abschnitt 4 nicht hätten erfolgen sollen.</p>

<h2>§ Änderungen</h2>
<p>Wir können diese Bedingungen ändern. Es gilt die jeweils hier veröffentlichte Fassung. Bei wesentlichen Änderungen bitten wir Sie bei der nächsten Anmeldung, der neuen Fassung zuzustimmen.</p>

<h2>§ Recht</h2>
<p>Es gilt deutsches Recht. Zwingende Verbraucherschutzvorschriften des Staates, in dem Sie Ihren gewöhnlichen Aufenthalt haben, bleiben unberührt.</p>`;
  return page("Nutzungsbedingungen", html.replace(/<h2>§ /g, () => `<h2>${++n}. `));
}
