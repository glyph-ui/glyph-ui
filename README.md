<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./client/public/wordmark-negativ.png">
    <img src="./client/public/wordmark-hell.png" alt="Glyph" width="360">
  </picture>
</p>

Glyph ist eine Chat-Oberfläche im Browser für den eigenen Rechner, gedacht für alle, die chatten, suchen und mit lokalen Dateien arbeiten wollen. Du bringst deine eigene KI oder deinen eigenen Agenten mit; Glyph selbst ist keine KI. Gespräche und Dateien bleiben auf deinem Computer. Was du schreibst, geht zum Antworten an den Anbieter, den du gewählt hast.

Ansehen kannst du Glyph unter [glyph-ui.com](https://glyph-ui.com). Die volle Oberfläche läuft lokal auf deinem Rechner.

Glyph ist unabhängig und inoffiziell. Es steht in keiner Verbindung zu Grok oder xAI und wird von xAI nicht unterstützt.

## Was Glyph kann

- **Chatten und mitlesen:** Die Antwort erscheint live, während sie entsteht.
- **Im Web suchen:** Fragen können mit aktuellen Quellen aus dem Netz beantwortet werden.
- **Texte formulieren:** Entwürfe, Zusammenfassungen und Überarbeitungen entstehen im Chat.
- **Eigene Notizen durchsuchen:** Lokale Notizen und dein Vault bleiben auf dem Rechner und können in die Antwort einfließen. Im Browser ist diese Suche gerade in der Überarbeitung und deshalb vorübergehend nicht verfügbar.
- **Mehrstufig recherchieren:** Eine Frage kann in mehreren Schritten geplant, gesucht und zusammengeführt werden.
- **Lokale Coding-Agenten einbinden:** Zum Beispiel die Grok-CLI auf deinem Rechner, damit der Agent Dateien lesen und im Arbeitsordner arbeiten kann.

Die Bedienung im Alltag steht im [Handbuch](./HANDBUCH.md).

## So geht es los

Voraussetzung: Node.js 22 oder neuer, auf dem Mac oder unter Windows.

1. Dieses Projekt holen: `git clone https://github.com/glyph-ui/glyph-ui.git` und in den Ordner `glyph-ui` wechseln.
2. Die benötigten Pakete installieren: `npm install`
3. Die Oberfläche bauen: `npm run build`
4. Glyph starten: `npm start` und im Browser [http://127.0.0.1:5174](http://127.0.0.1:5174) öffnen.
5. Die KI verbinden: in der App unter Anbindung einen API-Schlüssel hinterlegen, oder im Terminal `grok login`, wenn du die Grok-CLI nutzt.

## Lokal auf dem Mac vs. im Browser

Auf dem eigenen Rechner öffnest du Glyph unter [http://127.0.0.1:5174](http://127.0.0.1:5174). Das ist die volle lokale Ansicht: Chat, Agenten und Einstellungen bleiben bei dir.

Optional gibt es die Web-Ansicht unter [glyph-ui.com](https://glyph-ui.com). Sie läuft über denselben Rechner, ist mit einem Passwort geschützt und zeigt eine schlankere Chat-Fläche. Die lokale Ansicht bleibt die vollständige.

> **Hinweis zur Vault-Suche im Web:** Die Suche in eigenen Notizen wird gerade überarbeitet und ist in der Web-Ansicht deshalb vorübergehend nicht freigeschaltet. Lokal auf deinem Rechner bleibt sie wie gewohnt nutzbar.

## Gut zu wissen

- Glyph arbeitet lokal. Chats und Dateien bleiben auf deinem Computer; zum Antworten geht deine Nachricht an den gewählten KI-Anbieter.
- Auf dem Mac kann Glyph im Hintergrund mitlaufen: `npm run service:install`. Den Status siehst du mit `npm run service:status`, entfernen kannst du den Dienst mit `npm run service:uninstall`.
- Prüfen kannst du das Projekt mit `npm test` und `npm run lint`.
- Die Bedienung steht im [Handbuch](./HANDBUCH.md). Ports, Agenten, Anhänge, Umgebungsvariablen und Sicherheit stehen in [docs/TECHNIK.md](./docs/TECHNIK.md).

## Rechte & Lizenz

[Proprietär — Alle Rechte vorbehalten](./LICENSE), © 2026 Lx Hbrt (Alexander Hubert).

Glyph ist unabhängig und steht in keiner Verbindung zu xAI. „Grok“ und „Grok Build“ sind Marken der jeweiligen Rechteinhaber.
