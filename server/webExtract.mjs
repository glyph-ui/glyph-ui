/**
 * webExtract — Web-Seite einordnen, Einbettbarkeit prüfen, Text herausziehen.
 *
 * Quellen-Fenster: Web-Quellen laufen im <iframe>. Seiten mit X-Frame-Options
 * oder CSP `frame-ancestors` verbieten das — der Browser zeigt dann nur den
 * durchgestrichenen Kreis („keine Anzeige“). Für solche Seiten holt glyph-ui
 * den Inhalt als lesbaren Text, damit die Quelle im Fenster sichtbar bleibt.
 *
 * Reine Helfer ohne I/O — server/index.js holt das HTML, hier wird geprüft und
 * gelesen. Copyright (c) 2026 Alexander Hubert — All Rights Reserved
 */

import { isIP } from "node:net";

const TITLE_RE = /<title[^>]*>([\s\S]*?)<\/title>/i;
const BLOCK_TAGS =
  /<(script|style|noscript|svg|iframe|template|object|canvas)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
const COMMENT_RE = /<!--[\s\S]*?-->/g;
const BREAK_CLOSE =
  /<\/(p|div|section|article|header|footer|nav|aside|li|h[1-6]|tr|blockquote|pre|figure|figcaption|table|ul|ol)\s*>/gi;
const BR_RE = /<br\s*\/?>/gi;
const TAG_RE = /<[^>]+>/g;
const NUM_ENT = /&#(x?)([0-9a-f]+);/gi;
const NAMED_ENT = /&(amp|lt|gt|quot|apos|nbsp);/gi;
const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

export const TEXT_CAP_DEFAULT = 60000;
export const HTML_CAP = 1500000;
export const PDF_CAP = 40 * 1024 * 1024;

/** PDF am Inhaltstyp; „octet-stream“ zählt nur mit .pdf im Pfad. */
export function isPdfResponse(type, url) {
  const t = String(type || "").toLowerCase();
  if (/application\/(?:x-)?pdf/.test(t)) return true;
  if (t && !/octet-stream|binary/.test(t)) return false;
  try {
    return /\.pdf$/i.test(new URL(String(url)).pathname);
  } catch {
    return false;
  }
}

/** Die Kennung steht laut Norm am Anfang, in der Praxis im ersten Kilobyte. */
export function looksLikePdf(buf) {
  return Buffer.from(buf || []).subarray(0, 1024).includes("%PDF-");
}

/** Antwort lesen und beim Limit abbrechen — Content-Length ist nur ein Hinweis. */
export async function readCapped(res, cap = PDF_CAP) {
  if (Number(res.headers.get("content-length")) > cap) {
    await res.body?.cancel().catch(() => {});
    throw new Error("Datei zu groß");
  }
  const parts = [];
  let size = 0;
  for await (const chunk of res.body || []) {
    size += chunk.length;
    if (size > cap) throw new Error("Datei zu groß");
    parts.push(chunk);
  }
  return Buffer.concat(parts);
}

/** HTML-Entities (häufige + numerische) zurück in Zeichen. */
export function decodeEntities(s) {
  return String(s ?? "")
    .replace(NUM_ENT, (_m, hex, code) => {
      try {
        return String.fromCodePoint(parseInt(code, hex ? 16 : 10));
      } catch {
        return "";
      }
    })
    .replace(NAMED_ENT, (_m, name) => NAMED[name] || "");
}

/**
 * Titel + lesbaren Text aus HTML. Tags raus, Blockenden als Absatz-Umbruch,
 * Skripte/Stiles/Störgrafik komplett draußen. Kein HTML im Ergebnis — die
 * Textansicht rendert deshalb gefahrlos.
 */
export function extractReadable(html) {
  const s = String(html ?? "");
  const m = TITLE_RE.exec(s);
  let body = s.replace(COMMENT_RE, " ").replace(BLOCK_TAGS, " ");
  body = body.replace(BR_RE, "\n").replace(BREAK_CLOSE, "\n").replace(TAG_RE, " ");
  body = decodeEntities(body).replace(/\u00a0/g, " ");
  const text = body
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const title = decodeEntities(m ? m[1] : "")
    .replace(/\s+/g, " ")
    .trim();
  return { title, text };
}

/** Textlänge deckeln, mit ehrlichem Hinweis am Ende. */
export function capText(text, max = TEXT_CAP_DEFAULT) {
  const s = String(text ?? "");
  return s.length <= max ? s : `${s.slice(0, max)}\n\n[… Auszug — vollständig im Browser]`;
}

/**
 * Darf die Seite in unser <iframe>? Antwort-Header entscheiden:
 * X-Frame-Options (außer allowall) oder CSP frame-ancestors ohne * sperren.
 */
export function isEmbeddable(headers) {
  // Header-Zugriff egal wie geschrieben (Headers-Objekt oder schlichtes Objekt).
  const get = (name) => {
    if (typeof headers?.get === "function") return headers.get(name);
    if (!headers || typeof headers !== "object") return null;
    const lower = String(name).toLowerCase();
    for (const k of Object.keys(headers)) {
      if (String(k).toLowerCase() === lower) return headers[k];
    }
    return null;
  };
  const xfo = String(get("x-frame-options") || "")
    .trim()
    .toLowerCase();
  if (xfo && !xfo.includes("allowall")) return false;
  const csp = String(get("content-security-policy") || "").toLowerCase();
  const m = csp.match(/frame-ancestors\s+([^;]*)/);
  if (m) {
    const src = m[1].trim();
    if (!src || src.includes("'none'")) return false;
    if (!src.split(/\s+/).includes("*")) return false;
  }
  return true;
}

/** Grundschutz gegen SSRF: lokale/dienstinterne Hosts nicht anfassen. */
export function isPrivateHost(hostname) {
  let h = String(hostname || "")
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, "");
  if (h.endsWith(".")) h = h.slice(0, -1);
  if (!h) return true;
  if (
    h === "localhost" ||
    h.endsWith(".localhost") ||
    h.endsWith(".local") ||
    h.endsWith(".internal")
  ) {
    return true;
  }

  // IPv4-mapped/compatible IPv6 auf IPv4 zurückführen: [::ffff:127.0.0.1]
  // und [::ffff:7f00:1] waren vorher beide "öffentlich".
  const mapped = h.match(/^::(?:ffff:)?(.+)$/);
  if (mapped) {
    const tail = mapped[1];
    if (tail.includes(".")) return isPrivateHost(tail);
    const groups = tail.split(":");
    if (groups.length === 2) {
      const hi = parseInt(groups[0], 16);
      const lo = parseInt(groups[1], 16);
      if (Number.isFinite(hi) && Number.isFinite(lo)) {
        return isPrivateHost(
          [hi >> 8, hi & 255, lo >> 8, lo & 255].join("."),
        );
      }
    }
  }

  if (isIP(h) === 6) {
    if (h === "::1" || h === "::") return true;
    // ULA (fc00::/7), Link-Local (fe80::/10), Multicast (ff00::/8)
    if (/^f[cd]/.test(h)) return true;
    if (/^fe[89ab]/.test(h)) return true;
    if (/^ff/.test(h)) return true;
    return false;
  }

  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) {
    // Ganzzahlige IPv4-Schreibweise (http://2130706433/).
    if (/^\d+$/.test(h)) {
      const n = Number(h);
      if (Number.isFinite(n) && n >= 0 && n <= 0xffffffff) {
        return isPrivateHost(
          [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join("."),
        );
      }
    }
    return false;
  }
  const a = Number(m[1]);
  const b = Number(m[2]);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}

/** URL für den Seitenabruf prüfen: nur http/https, keine lokalen Ziele. */
export function parsePageUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return { ok: false, error: "url fehlt" };
  let u;
  try {
    u = new URL(s);
  } catch {
    return { ok: false, error: "URL ungültig" };
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") {
    return { ok: false, error: "nur http/https" };
  }
  if (isPrivateHost(u.hostname)) {
    return { ok: false, error: "lokale Adressen sind gesperrt" };
  }
  return { ok: true, url: u.toString() };
}
