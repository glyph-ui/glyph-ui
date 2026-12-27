/**
 * sourceLinks — reine Helfer für Quellen-Chips und das Quelldatei-Fenster.
 *
 * Der Agent liefert Quellen strukturiert im Trace (`sources.vault.files`); ältere
 * Antworten haben nur `items` (Pfad-Strings). Beide Formen werden hier vereinheitlicht,
 * dazu die URLs fürs Anzeigen (Proxy) und Öffnen (Obsidian).
 *
 * Copyright (c) 2026 Alexander Hubert — All Rights Reserved
 */

const MAX_CHIPS = 6;
/** Vault-Knöpfe: so viele, wie die Antwort zitiert (Text, Knöpfe und Zahl gleich). */
const MAX_VAULT_CHIPS = 16;

/** "pdf" | "md" | "web" — aus `kind`, sonst aus URL/Endung. */
export function sourceKind(file) {
  const k = String(file?.kind || "").toLowerCase();
  if (["pdf", "md", "web", "docx", "xlsx", "pptx", "text"].includes(k)) return k;
  const loc = String(file?.url || file?.path || "");
  if (/^https?:\/\//i.test(loc)) return "web";
  const low = loc.split("?")[0].toLowerCase();
  if (low.endsWith(".pdf")) return "pdf";
  if (low.endsWith(".docx") || low.endsWith(".doc")) return "docx";
  if (low.endsWith(".xlsx") || low.endsWith(".xls")) return "xlsx";
  if (low.endsWith(".pptx") || low.endsWith(".ppt")) return "pptx";
  if (low.endsWith(".txt") || low.endsWith(".csv") || low.endsWith(".rtf")) return "text";
  return "md";
}

/**
 * Kurzes Anzeige-Label: Dateiname bzw. host/…/datei — nicht die volle URL.
 * @param {string} url
 * @param {number} [max]
 */
export function shortLinkLabel(url, max = 36) {
  const raw = String(url || "").trim();
  if (!raw) return "";
  if (!/^https?:\/\//i.test(raw) && looksLikeVaultFile(raw)) {
    return raw.split("/").pop() || raw;
  }
  try {
    const abs = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    const u = new URL(abs);
    const host = u.host.replace(/^www\./i, "");
    const segs = u.pathname.split("/").filter(Boolean);
    const last = segs.length ? decodeURIComponent(segs[segs.length - 1]) : "";
    let s = !last ? host : segs.length === 1 ? `${host}/${last}` : `${host}/…/${last}`;
    if (s.length > max) {
      const keepLast = last.length > 22 ? `${last.slice(0, 20)}…` : last;
      const hostRoom = Math.max(12, max - keepLast.length - 4);
      const h = host.length > hostRoom ? `${host.slice(0, hostRoom - 1)}…` : host;
      s = keepLast ? `${h}/…/${keepLast}` : `${h}…`;
    }
    return s;
  } catch {
    return raw.length > max ? `${raw.slice(0, max - 1)}…` : raw;
  }
}

/**
 * Anzeigewort fuer einen Web-Link: nur die Domain, z. B. `dguv.de`.
 *
 * Warum nicht `shortLinkLabel`: das baute `host/…/letzter-pfadteil` und blieb
 * damit lang, ohne etwas zu erklaeren — der Pfad steht vollstaendig im Tooltip
 * und im Vorschaufenster, dem Link folgen kann man dort ebenfalls. Im Chat
 * genuegt das Wort.
 *
 * Nicht-URLs (Vault-Pfade) bekommen wie bisher den Dateinamen.
 */
export function siteLabel(url) {
  const raw = String(url || "").trim();
  if (!raw) return "";
  if (!/^https?:\/\//i.test(raw)) return shortLinkLabel(raw);
  try {
    const host = new URL(raw).host.replace(/^www\./i, "");
    return host || shortLinkLabel(raw);
  } catch {
    return shortLinkLabel(raw);
  }
}

/** Letztes Pfadsegment, hart gekuerzt — nur zur Unterscheidung gleicher Domains. */
function tailSlug(url) {
  try {
    const segs = new URL(url).pathname.split("/").filter(Boolean);
    const last = decodeURIComponent(segs[segs.length - 1] || "");
    if (!last) return "";
    return last.length > 18 ? `${last.slice(0, 17)}…` : last;
  } catch {
    return "";
  }
}

/**
 * Seitentitel fuer den Chip. Leer, wenn keiner geliefert wurde oder der
 * "Titel" selbst nur eine URL ist — dann faellt die Anzeige auf die Domain
 * zurueck. Gekuerzt, weil ein Titel sonst eine ganze Zeile fuellt; der volle
 * Text steht im Tooltip und im Vorschaufenster.
 */
function usableTitle(raw, max = 60) {
  const t = String(raw || "").replace(/\s+/g, " ").trim();
  if (!t || /^https?:\/\//i.test(t)) return "";
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

/**
 * Titel setzen, wo noch keiner steht: Domain als Rueckfall, und nur wenn
 * dieselbe Domain mehrfach vorkommt mit kurzem Zusatz, damit die Chips
 * unterscheidbar bleiben. Echte Seitentitel bleiben unangetastet.
 */
function withSiteLabels(list) {
  const counts = new Map();
  for (const it of list) {
    if (it.title) continue;
    const base = siteLabel(it.url);
    counts.set(base, (counts.get(base) || 0) + 1);
  }
  return list.map((it) => {
    if (it.title) return it;
    const base = siteLabel(it.url);
    if ((counts.get(base) || 0) < 2) return { ...it, title: base };
    const slug = tailSlug(it.url);
    return { ...it, title: slug ? `${base}/${slug}` : base };
  });
}

/** Dateiname / Kurz-URL als Anzeigetext. */
export function sourceTitle(file) {
  if (sourceKind(file) === "web") {
    const t = String(file?.title || "").trim();
    if (t && !/^https?:\/\//i.test(t) && t.length <= 40) return t;
    return shortLinkLabel(file?.url || file?.path || t);
  }
  const t = cleanFileTitle(String(file?.title || "").trim());
  if (t) return t;
  const p = String(file?.path || "");
  return cleanFileTitle(p.split("/").pop() || p);
}

/**
 * Session-Kennungen aus Download-Dateinamen nur in der Anzeige entfernen:
 * „Notfall.pdf;jsessionid=105E….pdf“ → „Notfall.pdf“.
 */
export function cleanFileTitle(name) {
  let t = String(name || "");
  t = t.replace(
    /[;_-]?(?:jsessionid|phpsessid)[=_-]?[A-Za-z0-9!-]*(?:\.(?!(?:pdf|docx?|xlsx?|pptx?|md|txt|csv)\b)[A-Za-z0-9]+)*/gi,
    "",
  );
  t = t.replace(/_cid\d+/g, "").replace(/(\.[A-Za-z0-9]{2,4})\1$/i, "$1");
  return t.trim() || String(name || "");
}

/** Vault-Name aus dem kanonischen Pfad (/Vault/rel) — oder aus `file.vault`. */
export function sourceVault(file) {
  const v = String(file?.vault || "").trim();
  if (v) return v;
  const rest = String(file?.path || "").replace(/^\/+/, "");
  return rest.includes("/") ? rest.split("/", 1)[0] : "";
}

/** Pfad relativ zum Vault (ohne Vault-Präfix) — für obsidian://. */
export function sourceRelPath(file) {
  const rest = String(file?.path || "").replace(/^\/+/, "");
  const vault = sourceVault(file);
  if (vault && rest.startsWith(`${vault}/`)) return rest.slice(vault.length + 1);
  return rest;
}

/**
 * Trefferliste für die Chips: erst die strukturierten `files` (gelesene Dateien),
 * dann die übrigen `items` (Treffer). Früher verdrängten `files` die `items`:
 * „4 Quellen verwendet“, aber nur 2 Knöpfe (Retest 2026-12-12).
 * @returns {Array<{path: string, title: string, kind: string, full_text?: boolean}>}
 */
export function buildSourceList(sources, limit = MAX_VAULT_CHIPS) {
  const files = Array.isArray(sources?.files) ? sources.files : [];
  const items = Array.isArray(sources?.items) ? sources.items : [];
  const key = (p) => String(p || "").replace(/\\/g, "/").replace(/^\/+/, "");
  const seen = new Set();
  const read = files.filter((f) => {
    const k = key(f?.path);
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const extra = items
    .filter((p) => typeof p === "string" && p && !seen.has(key(p)) && (seen.add(key(p)), true))
    .map((p) => ({ path: p, title: String(p).split("/").pop(), kind: sourceKind({ path: p }) }));
  const raw = [...read, ...extra];
  return raw
    .filter((f) => f && f.path)
    .slice(0, Math.max(0, limit))
    .map((f) => {
      const stand = f.stand || fileStand(f.path);
      return { ...f, title: sourceTitle(f), kind: sourceKind(f), ...(stand ? { stand } : {}) };
    });
}

/**
 * Stand aus dem Dateinamen („2022-02 Erfassung Checkliste …“ → „2022-02“).
 * Zwei fast gleichnamige Fassungen im Vault sind so am Knopf unterscheidbar
 * (Retest 2026-12-12, Punkt 2). Leer, wenn der Name kein Jahr trägt.
 */
export function fileStand(path) {
  const name = String(path || "").split("/").pop() || "";
  const m = name.match(/(?:^|[\s_(-])((?:19[89]|20[0-4])\d)(?:[-_.](0[1-9]|1[0-2]))?(?=$|[\s_).-])/);
  if (!m) return "";
  return m[2] ? `${m[1]}-${m[2]}` : m[1];
}

/** Zeichenerklärung unter den Knöpfen — nur die Marken, die vorkommen. */
export function sourceLegend(list) {
  const parts = [];
  if ((list || []).some((f) => f?.full_text)) parts.push("✓ vollständig gelesen");
  if ((list || []).some((f) => f?.treffer === "name")) {
    parts.push("Name = nur der Dateiname passt, Inhalt nicht gelesen");
  }
  return parts.join(" · ");
}

/** Proxy-URL zum Anzeigen der Datei (Agent prüft den Vault-Scope). */
export function sourceFileUrl(path) {
  return `/api/vault/file?path=${encodeURIComponent(String(path || ""))}`;
}

/** obsidian://open?vault=<Vault>&file=<rel> — leer, wenn nicht ableitbar. */
export function obsidianUrl(file) {
  const vault = sourceVault(file);
  const rel = sourceRelPath(file);
  if (!vault || !rel) return "";
  return `obsidian://open?vault=${encodeURIComponent(vault)}&file=${encodeURIComponent(rel)}`;
}

/** Ordner der Datei im Vault (ohne Vault und Dateiname), "" im Wurzelordner. */
export function sourceFolder(file) {
  const rel = sourceRelPath(file);
  const i = rel.lastIndexOf("/");
  return i > 0 ? rel.slice(0, i) : "";
}

/** Präfix für Links, die MarkdownBody als öffnenden Button rendert. */
export const VAULT_OPEN_SCHEME = "vaultopen:";

/** Pfad aus einem vaultopen:-href zurückgewinnen. */
export function pathFromOpenHref(href) {
  const h = String(href || "");
  if (!h.startsWith(VAULT_OPEN_SCHEME)) return "";
  try {
    return decodeURIComponent(h.slice(VAULT_OPEN_SCHEME.length));
  } catch {
    return "";
  }
}

const VAULT_FILE_RE = /\.(pdf|md)(?:$|[?#])/i;
// Office-/Textdateien: nur mit Slash davor (sonst wäre jedes ".txt" im
// Fließtext eine Quelldatei).
const VAULT_DOC_RE = /\/.*\.(docx?|xlsx?|pptx?|pptm|txt|csv|rtf|odt|ods)(?:$|[?#])/i;

/** PDF/Markdown-/Office-Pfad — auch mit Query/Hash. */
export function looksLikeVaultFile(path) {
  const p = String(path || "").split("?")[0].split("#")[0];
  return VAULT_FILE_RE.test(p) || VAULT_DOC_RE.test(p);
}

/**
 * Kürzel für die Quellen-Chips (PDF, DOCX, XLSX, PPTX, TXT, MD).
 * @param {string} kind
 */
export function sourceKindLabel(kind) {
  const k = String(kind || "").toLowerCase();
  if (k === "pdf") return "PDF";
  if (k === "docx") return "DOCX";
  if (k === "xlsx") return "XLSX";
  if (k === "pptx") return "PPTX";
  if (k === "text") return "TXT";
  if (k === "web") return "WEB";
  return "MD";
}

/**
 * Vault-Pfade aus einem Antworttext ziehen (z. B. die "Quellen:"-Liste, die
 * das Modell als Text schreibt). Nur Pfade, deren erster Ordnersegment ein
 * bekannter Vault ist — sonst wären Unix-Pfade (/etc/hosts) Treffer.
 *
 * @param {string} text
 * @param {number} [limit]
 * @returns {string[]}
 */
export function extractVaultPaths(text, limit = 8) {
  const raw = String(text || "");
  if (!raw) return [];
  const vaults = knownVaults();
  const out = [];
  for (const m of raw.match(/\/[^\s"'<>|]+/g) || []) {
    const p = m.replace(/[.,;:!?)]+$/, "");
    if (!looksLikeVaultFile(p)) continue;
    const first = p.replace(/^\/+/, "").split("/")[0];
    if (!first) continue;
    if (vaults.length && !vaults.includes(first)) continue;
    if (!out.includes(p)) out.push(p);
    if (out.length >= limit) break;
  }
  return out;
}

function _decodePath(p) {
  const s = String(p || "");
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/**
 * Web-URLs aus dem Trace fuer die Chip-Leiste.
 *
 * `sources.web.files` traegt den Seitentitel (die Engine liefert ihn seit
 * Kurzem mit), `items` nur die URL — Antworten von vorher haben noch keine
 * files, die fallen auf die Domain zurueck.
 * @returns {Array<{url: string, title: string, kind: "web"}>}
 */
export function buildWebList(web, limit = MAX_CHIPS) {
  const files = Array.isArray(web?.files) ? web.files : [];
  const items = Array.isArray(web?.items) ? web.items : Array.isArray(web) ? web : [];
  const rows = files.length
    ? files
    : items.map((it) =>
        typeof it === "string" ? { url: it } : { url: it?.url || it?.link },
      );
  const out = [];
  const seen = new Set();
  const cap = Math.max(0, limit);
  if (cap > 0) {
    for (const r of rows) {
      const url = String(r?.url || "");
      if (!/^https?:\/\//i.test(url) || seen.has(url)) continue;
      seen.add(url);
      const stand = Number(r?.stand);
      out.push({
        url,
        title: usableTitle(r?.title),
        kind: "web",
        ...(Number.isFinite(stand) && stand > 1900 ? { stand } : {}),
        ...(r?.quelle ? { quelle: String(r.quelle) } : {}),
      });
      if (out.length >= cap) break;
    }
  }
  return withSiteLabels(out);
}

/**
 * Wohin ein Markdown-href gehört — nie die Glyph-Session selbst.
 *
 * @param {string} href
 * @param {string} [origin]  z. B. location.origin; in Tests setzen
 * @returns {{ kind: "vault"|"web"|"obsidian"|"internal"|"hash", path?: string, url?: string }}
 */
export function classifyLink(href, origin = "") {
  const h = String(href || "").trim();
  if (!h) return { kind: "internal" };
  if (h.startsWith("#")) return { kind: "hash" };
  if (h.startsWith(VAULT_OPEN_SCHEME)) {
    const path = pathFromOpenHref(h);
    return path ? { kind: "vault", path } : { kind: "internal" };
  }
  if (/^obsidian:/i.test(h)) return { kind: "obsidian", url: h };
  if (/^(mailto|tel):/i.test(h)) return { kind: "web", url: h };

  // Kein Schema: Vault-Datei mit Leerzeichen im Pfad, sonst intern.
  if (!/^[a-z][a-z0-9+.-]*:/i.test(h)) {
    // Linkziele kommen kodiert an („%20“); sonst würde der Pfad doppelt kodiert.
    if (looksLikeVaultFile(h)) return { kind: "vault", path: _decodePath(h) };
    if (h.startsWith("/api/vault/file")) {
      try {
        const u = new URL(h, "http://glyph.local");
        const path = u.searchParams.get("path") || "";
        return path ? { kind: "vault", path } : { kind: "internal" };
      } catch {
        return { kind: "internal" };
      }
    }
  }

  const base =
    origin ||
    (typeof globalThis !== "undefined" && globalThis.location && globalThis.location.origin) ||
    "http://glyph.local";

  try {
    const u = new URL(h, base.endsWith("/") ? base : `${base}/`);
    if (u.protocol === "obsidian:") return { kind: "obsidian", url: h };

    if (u.pathname === "/api/vault/file") {
      const path = u.searchParams.get("path") || "";
      return path ? { kind: "vault", path } : { kind: "internal" };
    }

    const same = u.origin === new URL(base).origin;
    const filePath = _decodePath(u.pathname || "");

    if (looksLikeVaultFile(filePath) && (same || u.protocol === "file:")) {
      return { kind: "vault", path: filePath };
    }

    if (u.protocol === "http:" || u.protocol === "https:") {
      if (same) return { kind: "internal" };
      return { kind: "web", url: u.href };
    }
  } catch {
    /* fall through */
  }

  if (looksLikeVaultFile(h)) return { kind: "vault", path: h };
  return { kind: "internal" };
}

/**
 * Welche Quellen der Antworttext schon selbst verlinkt (Markdown-Links, Pfade, URLs).
 * Die Leiste unter der Antwort zeigt nur, was im Text nicht vorkommt — sonst stünde
 * jede Quelle doppelt da.
 * @param {string} text
 * @returns {{ paths: string[], urls: string[] }}
 */
export function citedInText(text) {
  const raw = String(text || "");
  const paths = new Set();
  const urls = new Set();
  const take = (href) => {
    const hit = classifyLink(href, "http://glyph.local");
    if (hit.kind === "vault" && hit.path) paths.add(_normPath(hit.path));
    else if (hit.kind === "web" && hit.url) urls.add(_normUrl(hit.url));
  };
  for (const m of raw.matchAll(/\]\(\s*<?([^)>]+?)>?\s*(?:"[^"]*")?\)/g)) take(m[1]);
  for (const m of raw.matchAll(/https?:\/\/[^\s<>()"']+/g)) take(m[0].replace(/[.,;:!?]+$/, ""));
  for (const p of extractVaultPaths(raw, 64)) paths.add(_normPath(p));
  return { paths: [...paths], urls: [...urls] };
}

function _normPath(p) {
  return _decodePath(p).replace(/^\/+/, "").toLowerCase();
}

function _normUrl(u) {
  try {
    const x = new URL(u);
    x.hash = "";
    return x.href.replace(/\/$/, "").toLowerCase();
  } catch {
    return String(u || "").toLowerCase();
  }
}

/** Steht diese Vault-Datei schon im Text? Pfade vergleichen bis zum gemeinsamen Ende. */
export function isCitedPath(path, cited) {
  const p = _normPath(path);
  if (!p) return false;
  return (cited?.paths || []).some((c) => c === p || c.endsWith(`/${p}`) || p.endsWith(`/${c}`));
}

/** Steht diese Web-Adresse schon im Text? */
export function isCitedUrl(url, cited) {
  return (cited?.urls || []).includes(_normUrl(url));
}

/** Vergleichsschlüssel einer Quelle — Schreibweise von Pfad/URL egal. */
export function sourceKey(file) {
  if (sourceKind(file) === "web") return _normUrl(file?.url || file?.path || "");
  return _normPath(file?.path || "");
}

/** Alle Quellen einer Antwort (Vault, dann Web) — auch die im Text verlinkten. */
export function answerSources(sources, web) {
  return [
    ...buildSourceList(sources),
    ...buildWebList(web).map((w) => ({ kind: "web", url: w.url, path: w.url, title: w.title })),
  ];
}

/**
 * Quellen der Antwort, zu der eine angeklickte Quelle gehört (jüngste zuerst).
 * Links im Antworttext bringen selbst keine Liste mit. Steht der Link nur im
 * Text, nicht im Protokoll, kommt er vorn in die Liste der Antwort.
 */
export function sourcesForFile(messages, file) {
  const key = sourceKey(file);
  if (!key) return [];
  for (let i = (messages || []).length - 1; i >= 0; i -= 1) {
    const src = messages[i]?.trace?.sources;
    if (!src) continue;
    const list = answerSources(src.vault, src.web || (Array.isArray(src) ? src : undefined));
    if (list.some((f) => sourceKey(f) === key)) return list;
    const web = sourceKind(file) === "web";
    const cited = citedInText(messages[i].text);
    if (web ? cited.urls.includes(key) : cited.paths.includes(key)) {
      // Dieselbe Datei mit kürzerem oder längerem Pfad nicht doppelt zeigen.
      const rest = web ? list : list.filter((f) => !isCitedPath(f.path, { paths: [key] }));
      return [file, ...rest];
    }
  }
  return [];
}

// --- Vault-Namen (enthalten Leerzeichen → Anker statt Whitespace-Grenze) ---
let _vaults = [];
let _vaultsVersion = 0;
const _vaultSubs = new Set();

/** Bekannte Vault-Namen setzen (aus /api/vaults). Nötig für Pfade mit Leerzeichen. */
export function setKnownVaults(list) {
  _vaults = (Array.isArray(list) ? list : [])
    .map((v) => String(v || "").trim())
    .filter(Boolean);
  _vaultsVersion += 1;
  for (const fn of _vaultSubs) {
    try {
      fn();
    } catch {
      /* egal */
    }
  }
}

export function knownVaults() {
  return _vaults.slice();
}

/** Für useSyncExternalStore: MarkdownBody rendert neu, sobald die Namen da sind. */
export function subscribeVaults(fn) {
  _vaultSubs.add(fn);
  return () => _vaultSubs.delete(fn);
}

export function vaultsVersion() {
  return _vaultsVersion;
}

function _escRe(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// --- Web-URLs (das Modell schreibt sie oft in Backticks oder nackt) ---

function _urlHref(t) {
  if (/^https?:\/\//i.test(t)) return t;
  return `https://${t}`;
}

function _looksUrl(t) {
  if (!t || t.includes("…")) return false;
  return /^(?:https?:\/\/|www\.|[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)[^\s]*\.[a-z]{2,}(?:\/|$)/i.test(t);
}

/** `` `bghm.de/…` `` und `` `kuvb.de/file.pdf` `` → echte Links (gekürzte mit „…" nicht). */
function _linkifyInlineCode(part) {
  return part.replace(/`([^`\n]+)`/g, (m, inner) => {
    const t = inner.trim();
    // Fertiger Markdown-Link in Backticks: nur die Backticks entfernen, sonst
    // bleibt er Code statt Chip (Meldung 2026-10-31, Search-Antwort).
    if (/^\[[^\]\n]+\]\((?:https?:\/\/|www\.|\/)[^)\s]+\)$/i.test(t)) return t;
    if (_looksUrl(t)) {
      const href = _urlHref(t);
      return `[${siteLabel(href)}](${href})`;
    }
    // Vault-Pfad (evtl. mit Vorspann wie „Quelle: ") → Chip-Link statt Code.
    // Das Modell schreibt Quellen fast immer als `` `/Vault/…/Datei.pdf` ``;
    // nur URLs aufzulösen ließ genau diese Treffer unklickbar (Meldung 2026-10-09).
    const linkified = _linkifyVault(t);
    return linkified === t ? m : linkified;
  });
}

/** Nackte Domains/URLs (ohne Backticks) → echte Links; überspringt Link-Ziele. */
/** Web-Endungen für blanke Domains (ohne Pfad) — schützt „x.md" vor Domain-Ergebnis. */
const BARE_TLDS =
  "de|com|org|net|eu|info|biz|online|site|shop|io|ai|ch|at|nl|dk|se|no|pl|fr|es|it|cz|uk|us|gov|edu";

const URL_ISH =
  /^((?:https?:\/\/|www\.)?[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.[a-z]{2,}\/?\S*)$/i;

/**
 * Zitier-Ballast der Schwarm-Synthese entfernen (Meldung 2026-10-02):
 * „( WEB a.de ; WEB b.de )" wird zu „a.de · b.de". Nur reine URL-Gruppen in
 * Klammern werden aufgelöst — normale Klammerzusätze („(Kapitel 7)") bleiben.
 */
function _tidyCitations(part) {
  let out = part.replace(/\bWEB\s+(?=((?:https?:\/\/|www\.)?[a-z0-9][a-z0-9-]*\.))/gi, "");
  // (?<!\]): das Klammer-Ziel eines Markdown-Links (`[Text](URL)`) nie anfassen —
  // sonst wird der Link aufgelöst und bleibt als doppelter Text ohne Ziel stehen
  // (Meldung 2026-10-09: „Quelle: `bghm.de/…`" ergab `[bghm.de] [bghm.de](…)`).
  out = out.replace(/(?<!\])\(([^()]+)\)/g, (m, inner) => {
    const pieces = inner
      .split(/[;,]/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!pieces.length) return m;
    if (!pieces.every((s) => URL_ISH.test(s))) return m;
    return ` ${pieces.join(" · ")} `;
  });
  return out;
}

function _autolinkWeb(part) {
  const wrap = (m, t) => {
    if (t.includes("…")) return m;
    // bereits erzeugtes Link-Ziel oder Link-Text → nicht doppelt umschließen
    if (m[0] === "(" || m[0] === "]") return m;
    const prefix = m.slice(0, m.length - t.length);
    const href = _urlHref(t);
    return `${prefix}[${siteLabel(href)}](${href})`;
  };
  // Mit Pfad (beliebige Endung) …
  const rePath =
    /(?:^|[\s(„"“»>*])((?:https?:\/\/|www\.)?[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.(?:[a-z0-9-]+\.)*[a-z]{2,}\/[^\s)"'`<>]*)/gi;
  // … und blanke Domains: nur bekannte Web-Endungen, damit Dateinamen
  // („Verarbeitungslog.md") nie zur Domain werden. Nutzer-Meldung 2026-10-02:
  // „berliner-feuerwehr.de" ohne Schrägstrich blieb Text statt Knopf.
  const reBare = new RegExp(
    `(?:^|[\\s(„"“»>*])((?:https?:\\/\\/|www\\.)?[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\\.(?:${BARE_TLDS}))(?![a-z0-9-])`,
    "gi",
  );
  return part.replace(rePath, wrap).replace(reBare, wrap);
}

function _linkifyVault(part) {
  if (!_vaults.length || !part.includes(".")) return part;
  const alt = _vaults
    .slice()
    .sort((a, b) => b.length - a.length)
    .map(_escRe)
    .join("|");
  // Office-/Textdateien mitlinken — die Betriebsanweisung liegt als .docx da,
  // sonst blieb "Pfad: /Vault/… .docx" ein nicht klickbarer Code-Span.
  const re = new RegExp(
    `(?:^|[\\s(„"“»>*])((?:\\/)?(?:${alt})\\/[^\\n)"'\`|<>*]+?\\.(?:pdf|md|docx?|xlsx?|pptx?|pptm?|txt|csv|rtf|odt|ods))`,
    "gi",
  );
  return part.replace(re, (match, path) => {
    const prefix = match.slice(0, match.length - path.length);
    // Relative /api/…-URL: react-markdown streicht unbekannte Schemas (vaultopen:).
    return `${prefix}[${sourceTitle({ path })}](${sourceFileUrl(path)})`;
  });
}

/**
 * Wendet `fn` nur neben fertigen Markdown-Links an. Eine Domain im Linktext
 * („[Nachweis bei dejure.org](…)“) wurde sonst selbst zum Link, und die
 * äußeren Klammern blieben als Text stehen.
 */
function _outsideLinks(part, fn) {
  return part
    .split(/(\[[^[\]\n]*\]\([^()\s]*(?:\([^()\s]*\)[^()\s]*)*\))/)
    .map((s, i) => (i % 2 === 1 ? s : fn(s)))
    .join("");
}

/**
 * Macht Quellen im Antworttext klickbar: URLs in Backticks, nackte Domains und
 * Vault-Pfade. Code-Blöcke (```) bleiben unangetastet.
 */
export function linkifyAnswer(text) {
  const src = String(text ?? "");
  if (!src) return src;
  const parts = src.split(/(```[\s\S]*?```)/);
  return parts
    .map((part, i) => {
      if (i % 2 === 1) return part; // Fenced-Codeblock
      // „[`a.de`](URL)“: Backticks im Linktext ergäben einen Link im Link.
      let p = part.replace(/\[`([^`\]\n]+)`\]\(/g, "[$1](");
      p = _linkifyInlineCode(p);
      p = _tidyCitations(p);
      p = _outsideLinks(p, _autolinkWeb);
      p = _outsideLinks(p, _linkifyVault);
      return p;
    })
    .join("");
}

/**
 * Vault-Pfade anklickbar (Nur-Vault-Variante, abwärtskompatibel für Tests).
 * Code-Blöcke bleiben unangetastet, URLs werden übersprungen.
 */
export function linkifyVaultPaths(text) {
  const src = String(text ?? "");
  if (!src || !/\.(pdf|md|docx?|xlsx?|pptx?|txt|csv|rtf)/i.test(src)) {
    return src;
  }
  const parts = src.split(/(```[\s\S]*?```)/);
  return parts.map((part, i) => (i % 2 === 1 ? part : _linkifyVault(part))).join("");
}
