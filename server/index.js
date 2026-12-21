/**
 * Glyph UI — bridge (Build Term for Grok via ACP):
 *   Browser  ←WebSocket→  this server  ←ACP stdio→  `grok agent`
 *
 * Copyright (c) 2026 Alexander Hubert
 * SPDX-License-Identifier: MIT
 *
 * Browser events (JSON):
 *   { type: "chat", text: "...", attachments?: AttachmentMeta[],
 *     vaultSearch?: boolean, vaultSelected?: VaultHit[] }
 *   { type: "deep_search", text: "...", attachments?: AttachmentMeta[] }
 *   { type: "fork", text?: "..." }        // ACP session/fork (+ optional directive)
 *   { type: "rewind", dropUserIndex: number } // Verlauf vor diesem User-Turn kappen
 *   { type: "skill_end" }                   // °_Agent: gewählten Ablauf beenden
 *   { type: "reset" }
 *   { type: "reconnect" }   // start/restart grok agent process
 *   { type: "disconnect" }  // quit agent (like /quit) — stay offline until reconnect
 *
 * AttachmentMeta (after POST /api/attachments):
 *   { id, name, mimeType, size, path, uri }
 *
 * Server → browser:
 *   { type: "status", connected, busy, reconnecting?, ... }
 *   { type: "assistant_chunk", text }
 *   { type: "draft_chunk", text }   // Zwischen-LLM / Entwürfe (°_Agent / ^_Code)
 *   { type: "thought_chunk", text }
 *   { type: "tool", title, status, kind?, toolCallId? }
 *   { type: "plan", entries: PlanEntry[], planId? }  // ACP agent plan (full replace)
 *   { type: "available_commands", commands: AvailableCommand[] }
 *   { type: "system", text }            // bridge notices (fork, deep search start, …)
 *   { type: "turn_done", stopReason? }
 *   { type: "error", message }
 */

import {
  readLegal,
  renderDatenschutz,
  renderImpressum,
  renderNutzungsbedingungen,
  termsAccepted,
} from "./legalPages.mjs";
import express from "express";
import { createServer } from "node:http";
import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import dns from "node:dns/promises";
import { pathToFileURL } from "node:url";

const execFileAsync = promisify(execFile);
import { Readable, Writable } from "node:stream";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";
import { startWsHeartbeat } from "./wsHeartbeat.mjs";
import { discardUploads } from "./discardUploads.mjs";
import { modelCatalog } from "./modelCatalog.mjs";
import { parseSeat, SeatHub, webSeatKey, isWebSeatKey } from "./seats.js";
import {
  WEB_AGENT_ID,
  WEB_COOKIE,
  WEB_SEAT,
  agentAllowedOnSeat,
  createWebGateBrake,
  defaultAgentIdForSeat,
  isWebAdminApi,
  isWebGateExempt,
  isWebOrigin,
  isWebRequest,
  normalizeRequestPath,
  grantWebAccess,
  parseCookie,
  parseStoredWebSessions,
  publicWebAccess,
  securityHeaders,
  serializeWebSessions,
  validateNewWebPassword,
  webClientKey,
  publicCwdForSeat,
  webSafeSkills,
  webSafeAgent,
  webSafeTrace,
  WEB_SESSION_TTL_S,
  sessionTtlS,
  WEB_SESSIONS_MAX,
  clearWebCookieHeader,
  webModelName,
} from "./webSurface.mjs";
import {
  filterHits as webFilterHits,
  filterVaults as webFilterVaults,
  isPathAllowed as webPathAllowed,
  loadWebScope,
} from "./webScope.mjs";
import {
  VAULT_FIND_TIMEOUT_MS,
  vaultFindProxyCatch,
} from "./vaultFindProxy.mjs";
import {
  HTML_CAP,
  capText,
  extractReadable,
  isEmbeddable,
  isPdfResponse,
  isPrivateHost,
  looksLikePdf,
  parsePageUrl,
  readCapped,
} from "./webExtract.mjs";
import {
  HSEQ_BUTTON_DEFAULT_JOB,
  HSEQ_BUTTON_JOBS,
  hseqAuthState,
  hseqCorsHeaders,
  hseqJobAllowed,
  hseqLogLine,
  hseqThrottled,
} from "./hseqButton.mjs";
import {
  HSEQ_TRIGGER_POLL_MS,
  formatHseqStatus,
  hseqStatusFile,
  hseqTriggerFile,
  hseqTriggerFresh,
  parseHseqTrigger,
} from "./hseqTrigger.mjs";
import * as acp from "@agentclientprotocol/sdk";
import {
  DEFAULT_AGENT_ID,
  buildAgentProfiles,
  publicAgent,
  publicAgents,
  resolveAgent,
} from "./agents.js";
import {
  commandsBroadcastPayload,
  normalizeAvailableCommands,
} from "./commands.js";
import { listSkillsForProfile, withWebExtraSkills } from "./skills.js";
import {
  planBroadcastPayload,
  planUpdateFromSession,
} from "./plan.js";
import {
  cleanupEmptySessions,
  closeSession,
  applyDiskRewind,
  getSession,
  getSessionForOpen,
  isSessionId,
  listSessions,
  readSessionContext,
  renameSession,
  resolveContextDefaults,
} from "./sessions.js";
import { buildActivity } from "./activity.js";
import { mergeToolFields, resolveToolDisplayTitle } from "./toolTitle.mjs";
import {
  cancelSystemText,
  resolveCancelStopReason,
  shouldDropAssistantChunk,
} from "./acpCancel.mjs";
import { getWikiRoot } from "./wiki-archive.js";
import {
  listVoices,
  speechToText,
  speechToTextLocal,
  textToSpeech,
  voiceStatus,
  clearApiKeyCache,
} from "./voice.js";
import {
  buildBindingsStatus,
  buildAgentPush,
  loadBindingsIntoEnv,
  updateBindings,
  pushModelsToAgent,
  probeModelOnAgent,
  resolveModelContextWindow,
  syncModelsIfMismatch,
  readBindingsFile,
  bindingsPath,
  isLoopbackAgentUrl,
} from "./bindings.js";
import {
  getGlyphRoot,
  glyphBuildLabel,
  readGlyphBuild,
  readGlyphVersion,
} from "../shared/meta.js";
import {
  canSwarm,
  deepResearchPrompt,
  parseForkResponse,
} from "../shared/composerActions.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = getGlyphRoot();
/** package.json version + git commit count (same sources as the Vite UI bake). */
const GLYPH_VERSION = readGlyphVersion();
const GLYPH_BUILD = readGlyphBuild();
const PORT = Number(process.env.PORT || 5174);
const WORK_CWD = process.env.GLYPH_UI_CWD || process.cwd();
/** Available ACP agents; the active one decides which binary gets spawned. */
const AGENT_PROFILES = buildAgentProfiles();
const STATE_DIR =
  process.env.GLYPH_UI_STATE_DIR ||
  path.join(os.homedir(), ".glyph-ui");
/** Load UI-saved API keys into process.env (does not override existing env). */
await loadBindingsIntoEnv(path.join(STATE_DIR, "bindings.json"));

/**
 * Ziel für Modell-/Key-Pushes. Nur Loopback — ein in bindings.json gesetzter
 * Fremd-Host darf keine Klartext-Keys bekommen. Leer = Push verweigern.
 */
function localAgentUrl(saved = null) {
  const raw =
    String(
      process.env.GLYPH_AGENT_URL || saved?.settings?.GLYPH_AGENT_URL || "",
    ).trim() || "http://127.0.0.1:18899";
  return isLoopbackAgentUrl(raw) ? raw : "";
}

const UPLOAD_DIR = path.join(STATE_DIR, "uploads");
const MAX_ATTACHMENT_BYTES = Number(
  process.env.GLYPH_UI_MAX_ATTACHMENT || 12 * 1024 * 1024,
);
const MAX_ATTACHMENTS_PER_MSG = 8;
/**
 * Drop files in uploads/ older than this (default 1h). °_Agent-Anhänge löscht
 * chat() schon nach dem Turn; die Frist fängt nur Liegengebliebenes ab
 * (nie abgeschickt, Grok-Profil, Fehler vor dem Senden).
 */
const UPLOAD_MAX_AGE_MS = Number(
  process.env.GLYPH_UPLOAD_MAX_AGE_MS || 60 * 60 * 1000,
);
const ALLOW_REMOTE =
  process.env.GLYPH_ALLOW_REMOTE === "1";
/** Vite dev UI port (proxies /api and /ws → bridge). */
const DEV_UI_PORT = 5173;
/**
 * Shared WS auth token (injected into served index.html; client sends on connect).
 * Rotates every process start unless GLYPH_WS_TOKEN is set.
 */
const WS_TOKEN =
  process.env.GLYPH_WS_TOKEN || crypto.randomBytes(32).toString("hex");
	
/**
 * Bind host: loopback only unless GLYPH_ALLOW_REMOTE=1.
 * The bridge is unauthenticated and can delete sessions + drive the agent.
 */
function resolveBindHost(raw) {
  const host = String(raw || "127.0.0.1").trim() || "127.0.0.1";
  const lower = host.toLowerCase();
  const loopback =
    lower === "127.0.0.1" ||
    lower === "localhost" ||
    lower === "::1" ||
    lower === "[::1]";
  const allInterfaces =
    lower === "0.0.0.0" || lower === "::" || lower === "[::]" || lower === "*";
  if (loopback) return host === "localhost" ? "127.0.0.1" : host;
  if (ALLOW_REMOTE) {
    console.warn(
      `[glyph] WARNING: binding to ${host} with GLYPH_ALLOW_REMOTE=1 — unauthenticated API is network-reachable`,
    );
    return host;
  }
  if (allInterfaces || !loopback) {
    console.error(
      `[glyph] Refusing to bind HOST=${host} (non-loopback). ` +
        `Use 127.0.0.1 or set GLYPH_ALLOW_REMOTE=1 if you really mean it.`,
    );
    process.exit(1);
  }
  return "127.0.0.1";
}

const HOST = resolveBindHost(process.env.HOST || "127.0.0.1");

function isLoopbackAddress(addr) {
  if (!addr) return false;
  const a = String(addr).replace(/^::ffff:/i, "");
  return a === "127.0.0.1" || a === "::1" || a === "localhost";
}

/**
 * Extra Origins (comma-separated), besides loopback and the Web-Fläche.
 *   GLYPH_WS_ORIGINS=https://other.example:5174
 */
function originsFromEnvList() {
  const raw = process.env.GLYPH_WS_ORIGINS || "";
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Allowed browser Origins for WebSocket upgrades (prod UI + Vite dev UI). */
function allowedWsOrigins() {
  const origins = new Set([
    `http://localhost:${PORT}`,
    `http://127.0.0.1:${PORT}`,
    `http://localhost:${DEV_UI_PORT}`,
    `http://127.0.0.1:${DEV_UI_PORT}`,
  ]);
  for (const o of originsFromEnvList()) origins.add(o);
  return origins;
}

function isAllowedWsOrigin(origin) {
  if (!origin) return false;
  if (allowedWsOrigins().has(String(origin))) return true;
  return isWebOrigin(origin);
}

/**
 * Reject cross-origin browser pages and unauthenticated local clients.
 * Origin alone is not enough on localhost (any local process can omit/forge it);
 * the shared token from the served UI raises the bar for drive-by WS clients.
 */
/** token → issuedAt (ms). RAM-Spiegel von web-sessions.json. */
const webSessions = new Map();
let webPassword = "";
/**
 * Optionales Gast-Passwort. Leer = kein Gastzugang.
 *
 * Zwei getrennte Passwörter statt eines gemeinsamen: der Gast kommt herein und
 * darf chatten, aber keine Einstellungen ändern — insbesondere nicht das
 * Passwort. Mit nur einem Passwort war jeder Gast technisch der Hauptnutzer.
 * Gespeichert als eigene Datei (0600), gesetzt vom Hauptnutzer über die
 * Web-Fläche.
 */
let webGuestPassword = "";
const WEB_SESSIONS_FILE = path.join(STATE_DIR, "web-sessions.json");
/** Impressum-Angaben und Projektphase (nur lokal, nie im Repo). */
const LEGAL_FILE = path.join(STATE_DIR, "legal.json");
/** Env password cannot be changed from the Web-Fläche (would revert on restart). */
const webPasswordFromEnv = Boolean(
  String(process.env.GLYPH_WEB_PASSWORD || "").trim(),
);
const WEB_PASSWORD_FILE = path.join(STATE_DIR, "web-password");
const WEB_GUEST_PASSWORD_FILE = path.join(STATE_DIR, "web-password-guest");

async function loadWebPassword() {
  const fromEnv = String(process.env.GLYPH_WEB_PASSWORD || "").trim();
  if (fromEnv) {
    webPassword = fromEnv;
  } else {
    let existing = "";
    try {
      existing = String(await fs.readFile(WEB_PASSWORD_FILE, "utf8")).trim();
    } catch {
      /* create below */
    }
    if (existing) {
      webPassword = existing;
    } else {
      const generated = crypto.randomBytes(16).toString("hex");
      await fs.mkdir(STATE_DIR, { recursive: true });
      await fs.writeFile(WEB_PASSWORD_FILE, `${generated}\n`, { mode: 0o600 });
      webPassword = generated;
      console.warn(`[glyph] Web-Tor: Passwort in ${WEB_PASSWORD_FILE}`);
    }
  }
  // Gast-Passwort ist freiwillig; fehlt die Datei, gibt es keinen Gastzugang.
  try {
    const guest = String(await fs.readFile(WEB_GUEST_PASSWORD_FILE, "utf8")).trim();
    if (guest && guest !== webPassword) webGuestPassword = guest;
  } catch {
    /* kein Gastzugang */
  }
}

async function saveWebPassword(next) {
  await fs.mkdir(STATE_DIR, { recursive: true });
  await fs.writeFile(WEB_PASSWORD_FILE, `${next}\n`, { mode: 0o600 });
  webPassword = next;
}

/**
 * Gast-Passwort setzen oder löschen. Leerer Wert entfernt den Gastzugang.
 * Weigert sich, wenn das Gast-Passwort dem Haupt-Passwort entspricht — sonst
 * wäre die Rollentrennung wertlos.
 */
async function saveWebGuestPassword(next) {
  const clean = String(next || "").trim();
  await fs.mkdir(STATE_DIR, { recursive: true });
  if (!clean) {
    await fs.rm(WEB_GUEST_PASSWORD_FILE, { force: true });
    webGuestPassword = "";
    return;
  }
  if (clean === webPassword) {
    throw new Error("Gast-Passwort darf nicht dem Haupt-Passwort entsprechen");
  }
  await fs.writeFile(WEB_GUEST_PASSWORD_FILE, `${clean}\n`, { mode: 0o600 });
  webGuestPassword = clean;
}

async function loadWebSessions() {
  try {
    const raw = JSON.parse(await fs.readFile(WEB_SESSIONS_FILE, "utf8"));
    for (const row of parseStoredWebSessions(raw, Date.now())) {
      webSessions.set(row.token, {
        iat: row.iat,
        access: row.access || grantWebAccess({ source: "password" }).access,
      });
    }
  } catch {
    /* missing or unreadable — start empty */
  }
}

function sessionIat(row) {
  return typeof row === "number" ? row : Number(row?.iat) || 0;
}

async function persistWebSessions() {
  const entries = [...webSessions.entries()].map(([token, row]) => {
    const item = { token, iat: sessionIat(row) };
    if (row?.access?.opened) item.access = row.access;
    return item;
  });
  await fs.mkdir(STATE_DIR, { recursive: true });
  await fs.writeFile(WEB_SESSIONS_FILE, serializeWebSessions(entries), {
    mode: 0o600,
  });
}

/**
 * Web-Sitzung beendet → zugehörigen ACP-Sitz beenden und Prozess freigeben.
 * Ohne das blieben für jedes abgelaufene/evictete Login ein Bridge-Objekt und
 * ein glyph-agent-Kindprozess bis zum Serverende stehen.
 */
function stopWebSeat(token) {
  if (!token || !seats) return;
  const key = webSeatKey(token);
  const b = seats.remove(key);
  if (!b) return;
  Promise.resolve()
    .then(() => b.stop({ silent: true }))
    .catch(() => {
      /* Sitz war schon weg */
    });
}

function stopAllWebSeats() {
  if (!seats) return;
  for (const key of seats.keys()) {
    if (!isWebSeatKey(key)) continue;
    const b = seats.remove(key);
    if (b) {
      Promise.resolve()
        .then(() => b.stop({ silent: true }))
        .catch(() => {});
    }
  }
}

/** @returns {string[]} entfernte Token (fürs Beenden der Sitze) */
function trimWebSessions(now = Date.now()) {
  const removed = [];
  for (const [token, row] of webSessions) {
    // Gäste laufen nach 30 Minuten ab, der Hauptzugang nach 30 Tagen.
    if (now - sessionIat(row) >= sessionTtlS(row?.access) * 1000) {
      webSessions.delete(token);
      removed.push(token);
    }
  }
  if (webSessions.size <= WEB_SESSIONS_MAX) return removed;
  const sorted = [...webSessions.entries()].sort(
    (a, b) => sessionIat(a[1]) - sessionIat(b[1]),
  );
  while (webSessions.size > WEB_SESSIONS_MAX) {
    const oldest = sorted.shift();
    if (!oldest) break;
    webSessions.delete(oldest[0]);
    removed.push(oldest[0]);
  }
  return removed;
}

/** Regelmäßig abgelaufene Web-Sitzungen samt ACP-Prozessen einsammeln. */
const webSessionSweep = setInterval(() => {
  for (const token of trimWebSessions()) stopWebSeat(token);
}, 5 * 60 * 1000);
if (typeof webSessionSweep.unref === "function") webSessionSweep.unref();


function webSessionToken(req) {
  return parseCookie(req?.headers?.cookie, WEB_COOKIE);
}

function hasWebSession(req) {
  const token = webSessionToken(req);
  if (!token) return false;
  const row = webSessions.get(token);
  if (!row) return false;
  const iat = sessionIat(row);
  // Dauer hängt an der Rolle: Gäste 30 Minuten, Hauptzugang 30 Tage.
  if (Date.now() - iat >= sessionTtlS(row?.access) * 1000) {
    webSessions.delete(token);
    stopWebSeat(token);
    void persistWebSessions().catch(() => {});
    return false;
  }
  return true;
}

/**
 * Rolle der aktuellen Web-Sitzung: „owner" oder „guest" (leer = keine Sitzung).
 *
 * Alte Sitzungen aus der Zeit vor der Rollentrennung haben kein `role`-Feld.
 * Sie gelten als „owner", weil sie mit dem damals einzigen Passwort entstanden
 * sind — sonst würden bestehende Geräte nach dem Update ausgesperrt.
 */
function webSessionRole(req) {
  if (!hasWebSession(req)) return "";
  const token = webSessionToken(req);
  const access = webSessions.get(token)?.access;
  return access?.role === "guest" ? "guest" : "owner";
}

function issueWebSession(access) {
  const token = crypto.randomBytes(24).toString("hex");
  const grant = access?.opened
    ? access
    : grantWebAccess({ source: "password" }).access;
  webSessions.set(token, { iat: Date.now(), access: grant });
  for (const old of trimWebSessions()) stopWebSeat(old);
  void persistWebSessions().catch(() => {});
  return token;
}

/**
 * Sitzungs-Cookie. Die Lebensdauer richtet sich nach der Rolle: ein Gast-Cookie
 * verfällt nach 30 Minuten, das des Hauptzugangs nach 30 Tagen. Sonst würde der
 * Browser ein Gast-Cookie wochenlang mitschicken, auch wenn der Server die
 * Sitzung längst verworfen hat.
 */
function webCookieHeader(token, maxAgeSeconds = WEB_SESSION_TTL_S) {
  const parts = [
    `${WEB_COOKIE}=${encodeURIComponent(token)}`,
    "HttpOnly",
    "Path=/",
    "SameSite=Lax",
    `Max-Age=${Math.max(60, Math.floor(Number(maxAgeSeconds) || WEB_SESSION_TTL_S))}`,
  ];
  // Tunnel is HTTPS; local preview of seat=web stays on http.
  parts.push("Secure");
  return parts.join("; ");
}

function passwordsMatch(got, expected) {
  const a = Buffer.from(String(got || ""), "utf8");
  const b = Buffer.from(String(expected || ""), "utf8");
  if (a.length === 0 || b.length === 0 || a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

await loadWebPassword();
await loadWebSessions();

function verifyWsClient(info) {
  const req = info.req;
  const web = isWebRequest(req);
  const ip = req?.socket?.remoteAddress || "";
  if (!ALLOW_REMOTE && !web && !isLoopbackAddress(ip)) {
    console.warn(`[glyph] WS rejected: non-loopback ${ip || "(unknown)"}`);
    return false;
  }
  if (web && !hasWebSession(req)) {
    console.warn("[glyph] WS rejected: web gate");
    return false;
  }

  const origin = info.origin || req?.headers?.origin || "";
  if (!isAllowedWsOrigin(origin)) {
    console.warn(`[glyph] WS rejected: origin ${origin || "(none)"}`);
    return false;
  }

  let token = "";
  try {
    const host = info.req?.headers?.host || `127.0.0.1:${PORT}`;
    const url = new URL(info.req.url || "/ws", `http://${host}`);
    token = url.searchParams.get("token") || "";
  } catch {
    token = "";
  }
  // Constant-time compare when lengths match; reject early on empty/mismatch length.
  const expected = Buffer.from(WS_TOKEN, "utf8");
  const got = Buffer.from(String(token), "utf8");
  if (
    expected.length === 0 ||
    got.length !== expected.length ||
    !crypto.timingSafeEqual(got, expected)
  ) {
    console.warn("[glyph] WS rejected: invalid or missing token");
    return false;
  }
  return true;
}

function injectWsToken(html) {
  const inject = `<script>window.__GLYPH_WS_TOKEN__=${JSON.stringify(WS_TOKEN)};</script>`;
  if (html.includes("</head>")) {
    return html.replace("</head>", `${inject}\n</head>`);
  }
  return `${inject}\n${html}`;
}

async function sendIndexHtml(req, res) {
  const filePath = path.join(ROOT, "client/dist", "index.html");
  const raw = await fs.readFile(filePath, "utf8");
  res.setHeader("Cache-Control", "no-store");
  const gated = isWebRequest(req) && !hasWebSession(req);
  res.type("html").send(gated ? raw : injectWsToken(raw));
}

/** Safe single-segment filename for uploads. */
function sanitizeFilename(name) {
  const base = path.basename(String(name || "file")).replace(/[^\w.\- ()[\]]+/g, "_");
  const trimmed = base.trim() || "file";
  return trimmed.slice(0, 120);
}

function isPathInside(parent, child) {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

function isImageMime(mime) {
  return String(mime || "").toLowerCase().startsWith("image/");
}

function isTextyAttachment(mime, name) {
  const m = String(mime || "").toLowerCase();
  const n = String(name || "").toLowerCase();
  if (m.startsWith("text/")) return true;
  if (
    m.includes("json") ||
    m.includes("xml") ||
    m.includes("javascript") ||
    m.includes("typescript") ||
    m.includes("yaml") ||
    m.includes("x-sh") ||
    m === "application/x-ndjson"
  ) {
    return true;
  }
  return /\.(txt|md|markdown|json|jsonl|csv|tsv|ya?ml|xml|html?|css|js|jsx|ts|tsx|mjs|cjs|py|rb|go|rs|java|kt|swift|c|cc|cpp|h|hpp|cs|php|sh|bash|zsh|toml|ini|env|log|sql|graphql|r|lua|vim|diff|patch|dockerfile)$/i.test(
    n,
  );
}

/**
 * Build ACP ContentBlocks from text + saved attachments.
 * Images → image blocks; text files → embedded resource; others → resource_link (+ blob).
 */
async function buildPromptBlocks(text, attachments = []) {
  const prompt = [];
  const t = String(text || "").trim();
  const list = Array.isArray(attachments) ? attachments.slice(0, MAX_ATTACHMENTS_PER_MSG) : [];

  if (t) {
    prompt.push({ type: "text", text: t });
  } else if (list.length) {
    const names = list.map((a) => a.name || "Datei").join(", ");
    prompt.push({
      type: "text",
      text: `Anhang (${list.length}): ${names}`,
    });
  }

  for (const att of list) {
    const filePath = String(att.path || "");
    if (!filePath || !isPathInside(UPLOAD_DIR, filePath)) {
      throw new Error(`Anhang ungültig oder außerhalb Upload-Ordner: ${att.name || "?"}`);
    }
    let buf;
    try {
      buf = await fs.readFile(filePath);
    } catch {
      throw new Error(`Anhang nicht gefunden: ${att.name || filePath}`);
    }
    if (!buf.length) continue;
    if (buf.length > MAX_ATTACHMENT_BYTES) {
      throw new Error(`Anhang zu groß: ${att.name || "Datei"}`);
    }

    const mime = String(att.mimeType || "application/octet-stream");
    const name = String(att.name || path.basename(filePath));
    const uri = att.uri || pathToFileURL(filePath).href;

    if (isImageMime(mime)) {
      prompt.push({
        type: "image",
        mimeType: mime,
        data: buf.toString("base64"),
        uri,
      });
      continue;
    }

    if (isTextyAttachment(mime, name) && buf.length <= 2 * 1024 * 1024) {
      prompt.push({
        type: "resource",
        resource: {
          uri,
          mimeType: mime.startsWith("text/") || mime.includes("json")
            ? mime
            : "text/plain",
          text: buf.toString("utf8"),
        },
      });
      // Also link so the agent can re-open from disk if needed
      prompt.push({
        type: "resource_link",
        uri,
        name,
        mimeType: mime,
        size: buf.length,
        title: name,
      });
      continue;
    }

    // Binary / other: resource_link (baseline) + embedded blob when useful
    prompt.push({
      type: "resource_link",
      uri,
      name,
      mimeType: mime,
      size: buf.length,
      title: name,
      description: `Hochgeladen nach ${filePath}`,
    });
    if (buf.length <= 4 * 1024 * 1024) {
      prompt.push({
        type: "resource",
        resource: {
          uri,
          mimeType: mime,
          blob: buf.toString("base64"),
        },
      });
    }
  }

  if (!prompt.length) {
    throw new Error("Empty message");
  }
  return prompt;
}

const app = express();
const httpServer = createServer(app);

// Kein „X-Powered-By: Express“ — verrät nur, womit der Server läuft.
app.disable("x-powered-by");
app.use((req, res, next) => {
  for (const [k, v] of Object.entries(securityHeaders(isWebRequest(req)))) {
    res.setHeader(k, v);
  }
  next();
});

/** Filled after GrokBridge is defined. */
let seats;
function seatFromReq(req) {
  if (isWebRequest(req)) {
    // Web: pro Session-Token ein eigener Chat (Gerät getrennt).
    const token = webSessionToken(req);
    return webSeatKey(token);
  }
  return parseSeat(req.get("x-glyph-seat") || req.query?.seat);
}
function live(req) {
  return seats.get(seatFromReq(req));
}
const wss = new WebSocketServer({
  server: httpServer,
  path: "/ws",
  verifyClient: verifyWsClient,
});
// Ping alle 30 s: hält die Leitung über den Tunnel offen, räumt tote Clients ab.
startWsHeartbeat(wss);

// Default JSON body limit; large payloads use a route-local parser.
app.use((req, res, next) => {
  const p = normalizeRequestPath(req.path);
  if (p === "/api/stt" || p === "/api/attachments") return next();
  return express.json({ limit: "1mb" })(req, res, next);
});

/**
 * HSEQ-Knopf aus Obsidian — auch vom Arbeits-PC/Handy über glyph-ui.com.
 *
 * Steht bewusst VOR Web-Tor und Origin-Sperre: DataviewJS kann kein Gate-Cookie
 * senden und hat einen fremden Origin. Ersatz-Tor ist das Passwort des Web-Tors
 * im Header, Job-Liste fest, Drossel gegen Doppelklicks, Bremse gegen Raten.
 */
const hseqLastRun = new Map();
const hseqAuthFailures = new Map();

app.options("/api/hseq/run", (req, res) => {
  for (const [k, v] of Object.entries(hseqCorsHeaders(req.get("origin")))) {
    res.setHeader(k, v);
  }
  res.status(204).end();
});

app.post("/api/hseq/run", async (req, res) => {
  for (const [k, v] of Object.entries(hseqCorsHeaders(req.get("origin")))) {
    res.setHeader(k, v);
  }
  // Über den Tunnel kommt jede Anfrage von 127.0.0.1 — ohne die echte IP
  // teilten sich alle Besucher einen Fehlversuchs-Zähler.
  const client = webClientKey(req);
  res.on("finish", () => {
    console.log(
      hseqLogLine({
        origin: req.get("origin"),
        client,
        job: req.body?.job ?? HSEQ_BUTTON_DEFAULT_JOB,
        status: res.statusCode,
      }),
    );
  });

  const job =
    String(req.body?.job ?? HSEQ_BUTTON_DEFAULT_JOB).trim() ||
    HSEQ_BUTTON_DEFAULT_JOB;
  if (!hseqJobAllowed(job)) {
    res.status(400).json({
      ok: false,
      error: `Job nicht erlaubt: ${job}`,
      jobs: HSEQ_BUTTON_JOBS,
    });
    return;
  }

  const auth = hseqAuthState(hseqAuthFailures.get(client));
  if (auth.blocked) {
    res.status(429).json({
      ok: false,
      error: `zu viele Fehlversuche — ${Math.ceil(auth.remainingMs / 60000)} min warten`,
    });
    return;
  }
  if (!webPassword || !passwordsMatch(req.get("x-glyph-password"), webPassword)) {
    hseqAuthFailures.set(client, [...auth.recent, Date.now()]);
    res.status(401).json({ ok: false, error: "Passwort falsch" });
    return;
  }
  hseqAuthFailures.delete(client);

  const gate = hseqThrottled(hseqLastRun.get(job));
  if (gate.blocked) {
    res.status(429).json({
      ok: false,
      error: `läuft gerade — noch ${Math.ceil(gate.waitMs / 1000)} s`,
      waitMs: gate.waitMs,
    });
    return;
  }
  hseqLastRun.set(job, Date.now());

  try {
    const base = await glyphAgentBaseUrl();
    const r = await fetch(`${base}/recurring/${encodeURIComponent(job)}/run`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ force: true }),
      signal: AbortSignal.timeout(900000),
    });
    const json = await r.json().catch(() => ({}));
    res.status(r.ok ? 200 : 502).json(json);
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

/**
 * Sync-Auslöser: Der Knopf am Arbeits-PC schreibt nur eine Notiz in den Vault
 * (kein HTTP, kein Passwort, keine Firewall-Frage). Obsidian Sync trägt sie zum
 * Mac; hier wird sie gelesen und derselbe recurring-Job gestartet wie um 18:00.
 *
 * Stand (letzter Token) liegt auf Disk, damit ein Neustart nichts doppelt fährt.
 */
const HSEQ_TRIGGER_STATE_FILE = path.join(STATE_DIR, "hseq-trigger.json");

async function loadHseqTriggerState() {
  try {
    const raw = JSON.parse(await fs.readFile(HSEQ_TRIGGER_STATE_FILE, "utf8"));
    return {
      lastToken: String(raw?.lastToken || ""),
      lastRunAt: Number(raw?.lastRunAt) || 0,
    };
  } catch {
    return { lastToken: "", lastRunAt: 0 };
  }
}

async function saveHseqTriggerState(state) {
  try {
    await fs.mkdir(STATE_DIR, { recursive: true });
    await fs.writeFile(
      HSEQ_TRIGGER_STATE_FILE,
      `${JSON.stringify(state, null, 2)}\n`,
      { mode: 0o600 },
    );
  } catch (err) {
    console.error("[hseq] Trigger-Stand nicht speicherbar:", err);
  }
}

async function writeHseqStatus(file, status) {
  if (!file) return;
  try {
    await fs.writeFile(file, formatHseqStatus(status), "utf8");
  } catch (err) {
    console.error("[hseq] Status-Notiz nicht schreibbar:", err);
  }
}

function startHseqTriggerWatcher() {
  const triggerFile = hseqTriggerFile();
  if (!triggerFile) {
    console.log(
      "HSEQ-Funkauslöser  → aus (GLYPH_HSEQ_VAULT / GLYPH_HSEQ_TRIGGER_FILE nicht gesetzt)",
    );
    return;
  }
  const statusFile = hseqStatusFile(triggerFile);
  const pollMs = Math.max(
    2000,
    Number(process.env.GLYPH_HSEQ_POLL_MS || HSEQ_TRIGGER_POLL_MS),
  );
  let lastToken = "";
  let loaded = false;
  let busy = false;

  const tick = async () => {
    if (busy) return;
    if (!loaded) {
      lastToken = (await loadHseqTriggerState()).lastToken;
      loaded = true;
    }
    let text = "";
    try {
      text = await fs.readFile(triggerFile, "utf8");
    } catch {
      return; // noch nicht im Sync oder auf diesem Rechner kein Vault
    }
    const trigger = parseHseqTrigger(text);
    if (!hseqTriggerFresh(trigger, lastToken)) return;

    // Sofort merken: ein Lauf darf auch nach Neustart nicht doppelt starten.
    lastToken = trigger.token;
    await saveHseqTriggerState({ lastToken, lastRunAt: Date.now() });

    if (!hseqJobAllowed(trigger.job)) {
      await writeHseqStatus(statusFile, {
        ok: false,
        job: trigger.job,
        at: new Date().toISOString(),
        detail: `Job nicht erlaubt — erlaubt: ${HSEQ_BUTTON_JOBS.join(", ")}`,
      });
      return;
    }

    const gate = hseqThrottled(hseqLastRun.get(trigger.job));
    if (gate.blocked) {
      await writeHseqStatus(statusFile, {
        ok: false,
        job: trigger.job,
        at: new Date().toISOString(),
        detail: `läuft gerade — noch ${Math.ceil(gate.waitMs / 1000)} s`,
      });
      return;
    }
    hseqLastRun.set(trigger.job, Date.now());

    busy = true;
    console.log(`[hseq] Sync-Auslöser → ${trigger.job} (${trigger.token})`);
    try {
      const base = await glyphAgentBaseUrl();
      const r = await fetch(
        `${base}/recurring/${encodeURIComponent(trigger.job)}/run`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ force: true }),
          signal: AbortSignal.timeout(900000),
        },
      );
      const json = await r.json().catch(() => ({}));
      const res = (json.results && json.results[0]) || json;
      const detail = String(
        res?.answer || json?.answer || json?.error || `HTTP ${r.status}`,
      )
        .split("\n")[0]
        .slice(0, 240);
      await writeHseqStatus(statusFile, {
        ok: r.ok && json?.ok !== false,
        job: trigger.job,
        at: new Date().toISOString(),
        detail,
      });
      console.log(`[hseq] ${trigger.job} fertig → HTTP ${r.status}`);
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      await writeHseqStatus(statusFile, {
        ok: false,
        job: trigger.job,
        at: new Date().toISOString(),
        detail,
      });
      console.error(`[hseq] ${trigger.job} fehlgeschlagen:`, detail);
    } finally {
      busy = false;
    }
  };

  const timer = setInterval(() => void tick(), pollMs);
  if (typeof timer.unref === "function") timer.unref();
  console.log(`HSEQ-Funkauslöser  → ${triggerFile} (alle ${pollMs / 1000}s)`);
  void tick();
}

/**
 * glyph-ui.com: require the Web-Tor cookie. HTML/assets stay reachable so
 * the login surface can load. Tunnel source IP is loopback — Host decides.
 */
app.use((req, res, next) => {
  if (!isWebRequest(req)) return next();
  if (isWebGateExempt(req)) return next();
  if (hasWebSession(req)) return next();
  res.status(401).json({ error: "Web-Tor", gate: true });
});

app.use((req, res, next) => {
  if (!isWebRequest(req)) return next();
  if (!isWebAdminApi(req.path)) return next();
  res.status(403).json({ error: "Nur Admin-Fläche (Mac)" });
});

/**
 * Mutating API must come from loopback *and* an allowed Origin when present.
 * Loopback alone is not enough: a browser tab on this machine still has a
 * loopback source IP, so cross-site POSTs (CSRF) would otherwise succeed.
 * Same Origin allow-list as the WebSocket handshake / /api/ws-token.
 */
app.use((req, res, next) => {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") {
    return next();
  }
  if (!normalizeRequestPath(req.path).startsWith("/api")) return next();
  if (ALLOW_REMOTE) return next();
  const ip = req.socket?.remoteAddress || "";
  if (!isLoopbackAddress(ip)) {
    res.status(403).json({
      error: "Forbidden: mutating API is loopback-only (set GLYPH_ALLOW_REMOTE=1 to override)",
    });
    return;
  }
  // Browsers always send Origin on cross-origin POSTs; reject foreign sites.
  // Same-origin may omit Origin (e.g. some non-CORS paths) — allow those.
  const origin = req.get("origin") || "";
  if (origin && !isAllowedWsOrigin(origin)) {
    res.status(403).json({ error: "Forbidden: disallowed Origin" });
    return;
  }
  next();
});

/** Normalize client attachment meta; only paths under UPLOAD_DIR are accepted later. */
function normalizeAttachments(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, MAX_ATTACHMENTS_PER_MSG).map((a) => ({
    id: a?.id != null ? String(a.id) : "",
    name: sanitizeFilename(a?.name || "file"),
    mimeType: String(a?.mimeType || "application/octet-stream"),
    size: Number(a?.size) || 0,
    path: a?.path != null ? String(a.path) : "",
    uri: a?.uri != null ? String(a.uri) : undefined,
  }));
}

async function ensureUploadDir() {
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
}

/**
 * Delete stale attachment files under UPLOAD_DIR (mtime older than maxAgeMs).
 * Safe: only unlinks regular files directly inside UPLOAD_DIR.
 * @param {{ maxAgeMs?: number }} [opts]
 * @returns {Promise<{ removed: number, freedBytes: number }>}
 */
async function cleanupUploads({ maxAgeMs = UPLOAD_MAX_AGE_MS } = {}) {
  let removed = 0;
  let freedBytes = 0;
  let entries;
  try {
    entries = await fs.readdir(UPLOAD_DIR, { withFileTypes: true });
  } catch {
    return { removed: 0, freedBytes: 0 };
  }
  const age = Number.isFinite(maxAgeMs) && maxAgeMs > 0 ? maxAgeMs : UPLOAD_MAX_AGE_MS;
  const cutoff = Date.now() - age;
  for (const ent of entries) {
    if (!ent.isFile() || ent.name.startsWith(".")) continue;
    const full = path.join(UPLOAD_DIR, ent.name);
    if (!isPathInside(UPLOAD_DIR, full)) continue;
    try {
      const st = await fs.stat(full);
      if (st.mtimeMs > cutoff) continue;
      await fs.unlink(full);
      removed += 1;
      freedBytes += st.size;
    } catch {
      /* race / permission — skip */
    }
  }
  return { removed, freedBytes };
}

/**
 * Save one base64 payload under UPLOAD_DIR.
 * @returns {Promise<{ id: string, name: string, mimeType: string, size: number, path: string, uri: string }>}
 */
async function saveAttachmentFile({ name, mimeType, dataBase64 }) {
  const safeName = sanitizeFilename(name || "file");
  const mime = String(mimeType || "application/octet-stream");
  if (!dataBase64 || typeof dataBase64 !== "string") {
    throw Object.assign(new Error(`dataBase64 fehlt: ${safeName}`), { status: 400 });
  }
  // Strip optional data-URL prefix
  const b64 = dataBase64.includes(",")
    ? dataBase64.slice(dataBase64.indexOf(",") + 1)
    : dataBase64;
  let buf;
  try {
    buf = Buffer.from(b64, "base64");
  } catch {
    throw Object.assign(new Error(`Base64 ungültig: ${safeName}`), { status: 400 });
  }
  if (!buf.length) {
    throw Object.assign(new Error(`Leere Datei: ${safeName}`), { status: 400 });
  }
  if (buf.length > MAX_ATTACHMENT_BYTES) {
    throw Object.assign(
      new Error(
        `Zu groß: ${safeName} (max ${Math.round(MAX_ATTACHMENT_BYTES / (1024 * 1024))} MB)`,
      ),
      { status: 413 },
    );
  }

  await ensureUploadDir();
  const id = crypto.randomUUID();
  const ext = path.extname(safeName);
  const stored = `${id}${ext || ""}`;
  const filePath = path.join(UPLOAD_DIR, stored);
  if (!isPathInside(UPLOAD_DIR, filePath)) {
    throw Object.assign(new Error("Ungültiger Speicherpfad"), { status: 400 });
  }
  await fs.writeFile(filePath, buf);
  // Opportunistic sweep so long-lived LaunchAgent processes still honor TTL
  // without waiting for the next hourly interval / process restart.
  void cleanupUploads().catch(() => {});
  return {
    id,
    name: safeName,
    mimeType: mime,
    size: buf.length,
    path: filePath,
    uri: pathToFileURL(filePath).href,
  };
}

// API routes are registered below BEFORE static — do not move static above them.
app.get("/api/health", async (req, res) => {
  const b = seats ? live(req) : null;
  const web = Boolean(
    (b && isWebSeatKey(b.seat)) || isWebRequest(req),
  );
  const agent = publicAgent(b?.agentProfile?.() || null);
  const allAgents = publicAgents(AGENT_PROFILES);
  const agents = web
    ? allAgents
        .filter((a) => agentAllowedOnSeat(WEB_SEAT, a.id))
        .map((a) => webSafeAgent(a))
    : allAgents;
  const payload = {
    ok: true,
    version: GLYPH_VERSION,
    build: GLYPH_BUILD,
    // Interne Adresse nur für die Admin-Fläche.
    host: web ? "" : HOST,
    port: web ? null : PORT,
    connected: Boolean(b?.connected),
    reconnecting: Boolean(b?.starting),
    sessionId: b?.sessionId || null,
    seat: b ? (isWebSeatKey(b.seat) ? WEB_SEAT : b.seat) : web ? WEB_SEAT : "desk",
    surface: web ? "web" : "admin",
    cwd: web ? "" : WORK_CWD,
    agent: web
      ? webSafeAgent(
          agent && !agentAllowedOnSeat(WEB_SEAT, agent.id)
            ? publicAgent(
                AGENT_PROFILES.find((p) => p.id === WEB_AGENT_ID) || null,
              )
            : agent,
        )
      : agent,
    agents,
    maxAttachmentBytes: MAX_ATTACHMENT_BYTES,
    maxAttachmentsPerMsg: MAX_ATTACHMENTS_PER_MSG,
  };
  if (!web) {
    payload.root = ROOT;
    payload.seats = seats
      ? seats.all().map((x) => ({
          seat: x.seat,
          connected: Boolean(x.connected),
          sessionId: x.sessionId || null,
          agent: publicAgent(x.agentProfile?.() || null)?.id || null,
        }))
      : [];
    payload.wikiRoot = getWikiRoot();
    payload.uploads = UPLOAD_DIR;
  } else {
    // Web-Fläche: keine Modellnamen (Retest 2026-12-12). Die Kopfzeile zeigt
    // dort nur „°_Agent“ statt „Grok Build (CLI)“ — siehe refreshModelHud.
    payload.models = null;
  }
  res.json(payload);
});

app.get("/api/web-gate", async (req, res) => {
  const web = isWebRequest(req);
  const open = web ? hasWebSession(req) : true;
  res.setHeader("Cache-Control", "no-store");
  // Hobbyphase (legal.json stage "privat"): Web zeigt keinen Spendenaufruf —
  // der zählt laut Medienanstalten als kommerzielles Merkmal.
  const legal = await readLegal(LEGAL_FILE);
  const body = {
    required: web,
    ok: open,
    seat: web ? WEB_SEAT : parseSeat(req.get("x-glyph-seat") || req.query?.seat),
    privateStage: legal.private,
  };
  if (web && open) {
    const row = webSessions.get(webSessionToken(req));
    body.access = publicWebAccess(
      row?.access || grantWebAccess({ source: "password" }).access,
    );
  }
  res.json(body);
});

/** Fehlversuche am Web-Tor (nur Speicher, Neustart setzt zurück). */
const webGateBrake = createWebGateBrake();

app.post("/api/web-gate", (req, res) => {
  if (!isWebRequest(req)) {
    res.json({ ok: true, required: false });
    return;
  }
  const origin = req.get("origin") || "";
  if (origin && !isAllowedWsOrigin(origin)) {
    res.status(403).json({ error: "Forbidden", gate: true });
    return;
  }
  const gateKey = webClientKey(req);
  const brake = webGateBrake.check(gateKey);
  if (brake.blocked) {
    const min = Math.max(1, Math.ceil(brake.waitMs / 60000));
    res.setHeader("Retry-After", String(Math.ceil(brake.waitMs / 1000)));
    res.status(429).json({
      error: `Zu viele Fehlversuche — bitte ${min} min warten`,
      gate: true,
    });
    return;
  }
  // Ohne Zustimmung zu den Nutzungsbedingungen kein Zugang (zählt nicht als
  // Fehlversuch; gespeichert wird dazu nichts).
  if (!termsAccepted(req.body)) {
    res.status(400).json({
      error: "Bitte den Nutzungsbedingungen zustimmen",
      gate: true,
      terms: true,
    });
    return;
  }
  // Haupt-Passwort zuerst, dann Gast. Beide öffnen die Tür, aber mit
  // unterschiedlicher Rolle: nur „owner" darf Einstellungen ändern.
  let role = "";
  if (passwordsMatch(req.body?.password, webPassword)) {
    role = "owner";
  } else if (webGuestPassword && passwordsMatch(req.body?.password, webGuestPassword)) {
    role = "guest";
  }
  if (!role) {
    webGateBrake.fail(gateKey);
    res.status(401).json({ error: "Passwort falsch", gate: true });
    return;
  }
  webGateBrake.reset(gateKey);
  const grant = grantWebAccess({ source: "password", role });
  const token = issueWebSession(grant.access);
  res.setHeader("Set-Cookie", webCookieHeader(token, sessionTtlS(grant.access)));
  res.json({
    ok: true,
    required: true,
    access: publicWebAccess(grant.access),
  });
});

/**
 * Abmelden auf diesem Gerät: Sitzung löschen, Chat-Sitz beenden, Cookie leeren.
 * Andere Geräte bleiben angemeldet.
 */
app.post("/api/web-gate/logout", (req, res) => {
  if (!isWebRequest(req)) {
    res.json({ ok: true, required: false });
    return;
  }
  const origin = req.get("origin") || "";
  if (origin && !isAllowedWsOrigin(origin)) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  const token = webSessionToken(req);
  if (token && webSessions.delete(token)) {
    stopWebSeat(token);
    void persistWebSessions().catch(() => {});
  }
  res.setHeader("Set-Cookie", clearWebCookieHeader());
  res.json({ ok: true });
});

app.post("/api/web-gate/password", async (req, res) => {
  if (!isWebRequest(req)) {
    res.status(403).json({ error: "Nur auf der Web-Fläche" });
    return;
  }
  if (!hasWebSession(req)) {
    res.status(401).json({ error: "Web-Tor", gate: true });
    return;
  }
  // Rollenprüfung: ein Gast darf den Zugang nicht übernehmen. Ohne diese
  // Sperre war jeder, der das (gemeinsame) Passwort kannte, damit auch der
  // Hauptnutzer — er konnte das Passwort neu setzen und alle aussperren.
  if (webSessionRole(req) !== "owner") {
    res.status(403).json({ error: "Nur der Hauptzugang darf das Passwort ändern" });
    return;
  }
  if (webPasswordFromEnv) {
    res.status(409).json({
      error: "Passwort kommt aus GLYPH_WEB_PASSWORD — Env auf dem Mac entfernen, dann in der Web-UI ändern",
    });
    return;
  }
  const origin = req.get("origin") || "";
  if (origin && !isAllowedWsOrigin(origin)) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  if (!passwordsMatch(req.body?.current, webPassword)) {
    res.status(401).json({ error: "Aktuelles Passwort falsch" });
    return;
  }
  const check = validateNewWebPassword(req.body?.next, webPassword);
  if (!check.ok) {
    res.status(400).json({ error: check.error });
    return;
  }
  try {
    await saveWebPassword(check.password);
    // Ein Gast-Passwort, das dem neuen Haupt-Passwort entspricht, wäre keine
    // Trennung mehr — dann lieber den Gastzugang schließen.
    if (webGuestPassword === webPassword) {
      await saveWebGuestPassword("");
    }
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : String(err),
    });
    return;
  }
  webSessions.clear();
  stopAllWebSeats();
  await persistWebSessions();
  const ownerAccess = grantWebAccess({ source: "password", role: "owner" }).access;
  const token = issueWebSession(ownerAccess);
  res.setHeader("Set-Cookie", webCookieHeader(token, sessionTtlS(ownerAccess)));
  res.json({ ok: true });
});

/**
 * Gastzugang verwalten — nur der Hauptzugang.
 * GET  /api/web-gate/guest  → { enabled }
 * POST /api/web-gate/guest  { password } → setzt oder löscht (leer) den Gastzugang
 */
/**
 * Anbindungen (Graph) auf glyph-ui.com: nur der Hauptzugang, nur lesbare
 * Modellnamen. Keine Ordner, keine Schlüssel, kein Grok Build — die liefert
 * diese Route bewusst nicht. Am Mac (keine Web-Anfrage) gilt die Admin-Fläche.
 */
app.get("/api/web/anbindungen", async (req, res) => {
  if (isWebRequest(req)) {
    if (!hasWebSession(req)) {
      res.status(401).json({ error: "Web-Tor", gate: true });
      return;
    }
    if (webSessionRole(req) !== "owner") {
      res.status(403).json({ error: "Nur der Hauptzugang" });
      return;
    }
  }
  let model = "";
  let fallback = "";
  try {
    const file = await readBindingsFile(bindingsPath(STATE_DIR));
    const shared = file?.models?.shared || {};
    model = webModelName(shared.primary) || "";
    fallback = webModelName(shared.fallback) || "";
  } catch {
    /* nur Anzeige */
  }
  // Workflows mit Diensten und Modellnamen — ohne Ordner, ohne Anweisungen,
  // ohne Website-Listen (die bleiben auf dem Mac).
  let workflows = null;
  let order = null;
  let services = null;
  try {
    const base = await glyphAgentBaseUrl();
    const r = await fetch(`${base}/workflows`, { signal: AbortSignal.timeout(5000) });
    const json = await r.json().catch(() => ({}));
    if (r.ok && json.workflows && typeof json.workflows === "object") {
      workflows = {};
      for (const [id, w] of Object.entries(json.workflows)) {
        workflows[id] = {
          label: String(w?.label || id).slice(0, 40),
          base: String(w?.base || ""),
          description: String(w?.description || "").slice(0, 300),
          services: Array.isArray(w?.services) ? w.services.filter((s) => typeof s === "string") : [],
          model: webModelName(w?.model) || "",
        };
      }
      order = Array.isArray(json.order) ? json.order.filter((x) => typeof x === "string") : null;
      services = {};
      for (const [id, s] of Object.entries(json.services || {})) {
        services[id] = { label: String(s?.label || id).slice(0, 40), custom: !["exa", "tinyfish"].includes(id) };
      }
    }
  } catch {
    workflows = null;
  }
  res.json({ model, fallback, workflows, order, services });
});


app.get("/api/web-gate/guest", (req, res) => {
  if (!isWebRequest(req)) {
    res.status(403).json({ error: "Nur auf der Web-Fläche" });
    return;
  }
  if (!hasWebSession(req)) {
    res.status(401).json({ error: "Web-Tor", gate: true });
    return;
  }
  const owner = webSessionRole(req) === "owner";
  res.json({ enabled: Boolean(webGuestPassword), owner });
});

app.post("/api/web-gate/guest", async (req, res) => {
  if (!isWebRequest(req)) {
    res.status(403).json({ error: "Nur auf der Web-Fläche" });
    return;
  }
  if (!hasWebSession(req)) {
    res.status(401).json({ error: "Web-Tor", gate: true });
    return;
  }
  if (webSessionRole(req) !== "owner") {
    res.status(403).json({ error: "Nur der Hauptzugang darf den Gastzugang ändern" });
    return;
  }
  const origin = req.get("origin") || "";
  if (origin && !isAllowedWsOrigin(origin)) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  // Kein zweites Passwort-Abfragen: wer hier ankommt, hat bereits eine gültige
  // Hauptzugangs-Sitzung (oben geprüft). Das Gast-Passwort ist ein schwächerer
  // Zugang und sperrt niemanden aus — eine zusätzliche Abfrage war reine
  // Schikane und hat nur verwirrt („oben das aktuelle Passwort eintragen?").
  // Beim ÄNDERN des eigenen Passworts bleibt die Abfrage Pflicht, weil das
  // alle Sitzungen ungültig macht.
  const next = String(req.body?.password || "").trim();
  if (next && next.length < 4) {
    res.status(400).json({ error: "Das Gast-Passwort braucht mindestens 4 Zeichen" });
    return;
  }
  try {
    await saveWebGuestPassword(next);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : String(err),
    });
    return;
  }
  res.json({ ok: true, enabled: Boolean(webGuestPassword) });
});

/**
 * Profile-dependent skills for Extensions-Modal / Slash-Popup.
 * Query: ?profile=grok|claude|glyph-agent (default: active bridge agent or grok)
 */
app.get("/api/skills", async (req, res) => {
  try {
    const activeId = live(req)?.agentProfile?.()?.id;
    const profile = String(
      req.query.profile || activeId || DEFAULT_AGENT_ID || "grok",
    ).trim();
    let result = await listSkillsForProfile(profile, {
      home: os.homedir(),
      cwd: WORK_CWD,
      env: process.env,
    });
    // glyph-ui.com: docx / pdf / review liegen nur im Grok-Bundled-Bestand
    // und fehlen sonst im °_Agent-Katalog. Schreibtisch bleibt ohne sie.
    if (isWebRequest(req)) {
      result = await withWebExtraSkills(result, { home: os.homedir() });
    }
    /**
     * Gäste auf der Web-Fläche: nur ausdrücklich freigegebene Skills
     * (`customer: true`) und keine absoluten Pfade. Das Feld wurde bisher
     * geparst, aber nirgends durchgesetzt — Gäste sahen Betriebs-Skills inkl.
     * Home-Pfaden. Der Hauptzugang behält die volle Palette.
     */
    if (isWebRequest(req)) {
      // Keine lokalen Pfade auf der Web-Fläche, auch nicht für den Hauptzugang.
      result = webSafeSkills(result, { guest: webSessionRole(req) === "guest" });
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

/**
 * Upload chat attachments (JSON + base64 — same style as /api/stt, no multer).
 * Body: { files: [{ name, mimeType, dataBase64 }] } or a single file object.
 * Response: { attachments: AttachmentMeta[] }
 */
const ATTACH_JSON_LIMIT = `${Math.ceil((MAX_ATTACHMENT_BYTES * MAX_ATTACHMENTS_PER_MSG * 1.4) / (1024 * 1024)) + 2}mb`;
app.post(
  "/api/attachments",
  express.json({ limit: ATTACH_JSON_LIMIT }),
  async (req, res) => {
    try {
      const body = req.body || {};
      const rawFiles = Array.isArray(body.files)
        ? body.files
        : body.dataBase64 || body.data
          ? [body]
          : [];
      if (!rawFiles.length) {
        res.status(400).json({ error: "Keine Dateien (files[] oder dataBase64)" });
        return;
      }
      if (rawFiles.length > MAX_ATTACHMENTS_PER_MSG) {
        res.status(400).json({
          error: `Maximal ${MAX_ATTACHMENTS_PER_MSG} Anhänge pro Upload`,
        });
        return;
      }

      const attachments = [];
      for (const f of rawFiles) {
        attachments.push(
          await saveAttachmentFile({
            name: f?.name,
            mimeType: f?.mimeType || f?.type,
            dataBase64: f?.dataBase64 || f?.data,
          }),
        );
      }
      res.json({ attachments });
    } catch (err) {
      const status = err?.status || 500;
      res.status(status).json({
        error: err instanceof Error ? err.message : String(err),
      });
    }
  },
);

/**
 * WS token for the UI when index.html is not served by this process (Vite dev).
 * Loopback + allowed Origin only — same bar as the WebSocket handshake itself.
 */
app.get("/api/ws-token", (req, res) => {
  if (isWebRequest(req)) {
    if (!hasWebSession(req)) {
      res.status(401).json({ error: "Web-Tor", gate: true });
      return;
    }
  } else if (!ALLOW_REMOTE && !isLoopbackAddress(req.socket?.remoteAddress || "")) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  const origin = req.get("origin") || "";
  // Same-origin navigations may omit Origin; require it when present to be allowed.
  if (origin && !isAllowedWsOrigin(origin)) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  res.setHeader("Cache-Control", "no-store");
  res.json({ token: WS_TOKEN });
});

/** Open a path (macOS `open` / Windows / xdg). Multiple strategies for robustness. */
async function openInOs(targetPath, { reveal = false } = {}) {
  const p = String(targetPath || "");
  if (!p) throw new Error("Pfad fehlt");
  if (process.platform === "darwin") {
    if (reveal) {
      await execFileAsync("open", ["-R", p]);
    } else {
      await execFileAsync("open", [p]);
    }
  } else if (process.platform === "win32") {
    await execFileAsync("explorer", [p]);
  } else {
    await execFileAsync("xdg-open", [p]);
  }
  return { ok: true, path: p };
}

/**
 * Open wiki entry: prefer Obsidian URI → .md file → reveal in Finder.
 */
async function openWikiEntry() {
  const { promises: fs } = await import("node:fs");
  const wikiRoot = getWikiRoot();
  const candidates = [
    path.join(wikiRoot, "WIKI.md"),
    path.join(wikiRoot, "index.md"),
    wikiRoot,
  ];
  let target = wikiRoot;
  for (const c of candidates) {
    try {
      await fs.access(c);
      target = c;
      break;
    } catch {
      /* try next */
    }
  }

  const attempts = [];
  const vaultName = path.basename(wikiRoot);

  // 1) Obsidian deep-link (best for “Wiki modern”)
  if (process.platform === "darwin") {
    try {
      let rel = path.relative(wikiRoot, target);
      if (rel && !rel.startsWith("..")) {
        // Obsidian file param: path without .md, use /
        rel = rel.split(path.sep).join("/");
        if (rel.toLowerCase().endsWith(".md")) rel = rel.slice(0, -3);
        const uri = `obsidian://open?vault=${encodeURIComponent(vaultName)}&file=${encodeURIComponent(rel)}`;
        await execFileAsync("open", [uri]);
        return {
          ok: true,
          path: target,
          opened: target,
          via: "obsidian-uri",
          uri,
          wikiRoot,
        };
      }
    } catch (err) {
      attempts.push(
        `obsidian: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    // 2) open -a Obsidian with the file/vault
    try {
      await execFileAsync("open", ["-a", "Obsidian", target]);
      return {
        ok: true,
        path: target,
        opened: target,
        via: "obsidian-app",
        wikiRoot,
      };
    } catch (err) {
      attempts.push(
        `obsidian-app: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  // 3) Default handler for .md / folder
  try {
    await openInOs(target);
    return {
      ok: true,
      path: target,
      opened: target,
      via: "open",
      wikiRoot,
    };
  } catch (err) {
    attempts.push(`open: ${err instanceof Error ? err.message : String(err)}`);
  }

  // 4) Reveal in Finder so the user at least sees the file
  if (process.platform === "darwin") {
    try {
      await openInOs(target, { reveal: true });
      return {
        ok: true,
        path: target,
        opened: target,
        via: "reveal",
        wikiRoot,
        note: "In Finder gezeigt (keine App zum Öffnen gefunden)",
      };
    } catch (err) {
      attempts.push(
        `reveal: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  throw new Error(
    `Wiki konnte nicht geöffnet werden (${target}). ${attempts.join(" · ")}`,
  );
}

app.post("/api/wiki/open", async (_req, res) => {
  try {
    const result = await openWikiEntry();
    res.json(result);
  } catch (err) {
    console.error("[wiki/open]", err);
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

// GET deliberately omitted: opening apps is a side effect (CSRF via localhost).

app.post("/api/workspace/open", async (_req, res) => {
  try {
    const result = await openInOs(WORK_CWD);
    res.json({ ...result, cwd: WORK_CWD });
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

app.post("/api/bridge/cancel", async (req, res) => {
  try {
    const result = await live(req).cancelTurn();
    res.json(result);
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

/**
 * Start/restart the local `grok agent` process (no Terminal needed).
 * Safe to call while offline or already connected (force restart).
 */
/**
 * Switch the active ACP agent (grok | claude) and restart into it.
 * Body: { id: "claude" }
 */
app.post("/api/bridge/agent", async (req, res) => {
  try {
    const result = await live(req).switchAgent(req.body?.id);
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status = /unbekannter agent/i.test(message)
      ? 400
      : /wartet|warten|arbeitet/i.test(message)
        ? 409
        : 500;
    const b = live(req);
    res.status(status).json({
      ok: false,
      error: message,
      agent: b?.publicProfile?.() ?? null,
      connected: Boolean(b?.connected),
    });
  }
});

app.post("/api/bridge/reconnect", async (req, res) => {
  try {
    const result = await live(req).reconnect();
    res.json(result);
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      connected: Boolean(live(req)?.connected),
    });
  }
});

/**
 * Stop the local `grok agent` (equivalent to /quit in the TUI).
 * Bridge HTTP/WS stays up; agent goes offline until reconnect.
 */
app.post("/api/bridge/disconnect", async (req, res) => {
  try {
    const result = await live(req).disconnect();
    res.json(result);
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      connected: Boolean(live(req)?.connected),
    });
  }
});

/**
 * List sessions only — never deletes.
 * Empty-shell cleanup is POST /api/sessions/cleanup-empty (explicit).
 */
app.get("/api/sessions", async (req, res) => {
  try {
    const data = await listSessions();
    res.json({
      ...data,
      activeSessionId: live(req).sessionId || null,
      wikiRoot: getWikiRoot(),
      cleaned: null,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

/**
 * Explicit empty-session cleanup (no wiki). Never run from GET/list.
 * Body optional: { confirm: true } required so accidental POSTs are safe.
 */
app.post("/api/sessions/cleanup-empty", async (req, res) => {
  try {
    if (req.body?.confirm !== true) {
      res.status(400).json({
        error: "Bestätigung fehlt: body { confirm: true } erforderlich",
      });
      return;
    }
    const result = await cleanupEmptySessions({
      protectId: seats.all().map((b) => b.sessionId).filter(Boolean),
      deleteDisk: true,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

/**
 * Activity heatmap (Claude-Code-style calendar) from local session events.
 * Query: ?weeks=20 (4–52)
 */
app.get("/api/activity", async (req, res) => {
  try {
    const weeks = Number(req.query.weeks) || 20;
    const data = await buildActivity({ weeks });
    res.json(data);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

/** Resolve glyph-agent base URL (bindings or env). */
async function glyphAgentBaseUrl() {
  try {
    const file = await readBindingsFile(bindingsPath(STATE_DIR));
    return (
      String(
        process.env.GLYPH_AGENT_URL || file.settings?.GLYPH_AGENT_URL || "",
      ).trim() || "http://127.0.0.1:18899"
    );
  } catch {
    return (
      String(process.env.GLYPH_AGENT_URL || "").trim() || "http://127.0.0.1:18899"
    );
  }
}

/**
 * Shared proxy for glyph-agent bind registries (vaults / workspaces).
 * POST 30s; GET/PATCH/DELETE 15s. Engine 400 only on POST/PATCH; else 502.
 * Body forwarded on POST/PATCH/DELETE (DELETE pins needs `{path}`).
 */
function proxyAgent(
  prefix,
  { postTimeout = 30000, otherTimeout = 15000, extra = [], filterGet = null } = {},
) {
  const pass400 = (method) => method === "POST" || method === "PATCH";
  const timeoutOf = (method) => (method === "POST" ? postTimeout : otherTimeout);
  const withBody = (method) =>
    method === "POST" || method === "PATCH" || method === "DELETE";

  async function forward(req, res, relPath, method) {
    try {
      const base = await glyphAgentBaseUrl();
      const init = {
        method,
        signal: AbortSignal.timeout(timeoutOf(method)),
      };
      if (withBody(method)) {
        init.headers = { "Content-Type": "application/json" };
        init.body = JSON.stringify(req.body || {});
      }
      const r = await fetch(`${base}${relPath}`, init);
      const json = await r.json().catch(() => ({}));
      if (!r.ok && r.status === 404 && (!json.error || json.error === "Not found")) {
        res.status(502).json({
          ok: false,
          error: `${prefix}: Endpoint fehlt (glyph-agent neu starten).`,
        });
        return;
      }
      const status = r.ok
        ? 200
        : pass400(method) && r.status === 400
          ? 400
          : 502;
      res.status(status).json(status === 200 && filterGet ? filterGet(json, req) : json);
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  app.get(`/api/${prefix}`, (req, res) =>
    forward(req, res, `/${prefix}`, "GET"),
  );
  app.post(`/api/${prefix}`, (req, res) =>
    forward(req, res, `/${prefix}`, "POST"),
  );
  app.patch(`/api/${prefix}/:id`, (req, res) =>
    forward(
      req,
      res,
      `/${prefix}/${encodeURIComponent(req.params.id)}`,
      "PATCH",
    ),
  );
  app.delete(`/api/${prefix}/:id`, (req, res) =>
    forward(
      req,
      res,
      `/${prefix}/${encodeURIComponent(req.params.id)}`,
      "DELETE",
    ),
  );
  for (const name of extra) {
    app.post(`/api/${prefix}/:id/${name}`, (req, res) =>
      forward(
        req,
        res,
        `/${prefix}/${encodeURIComponent(req.params.id)}/${name}`,
        "POST",
      ),
    );
    app.delete(`/api/${prefix}/:id/${name}`, (req, res) =>
      forward(
        req,
        res,
        `/${prefix}/${encodeURIComponent(req.params.id)}/${name}`,
        "DELETE",
      ),
    );
  }
}

/**
 * Kabelsalat — Vault-Registry (glyph-agent /vaults → ~/.glyph/vaults.json).
 */
proxyAgent("vaults", {
  extra: ["pins"],
  // Web-Flaeche: nur freigegebene Sammlungen zeigen, keine Pfade (2026-10-03).
  filterGet: (json, req) =>
    isWebRequest(req) ? webFilterVaults(json, loadWebScope(STATE_DIR)) : json,
});

/**
 * Workflow-Anbindungen (glyph-agent /workflows → ~/.glyph/workflows.json):
 * Web-Dienste und Modell je °_Agent-Workflow. Nur Mac (WEB_ADMIN_PREFIXES).
 */
proxyAgent("workflows");
/** Eigene Web-Quellen (Website-Listen) für Workflows. Nur Mac. */
proxyAgent("websources");

/**
 * Modell-Scout (glyph-agent /scout): Automatik/Manuell, Kostenrahmen,
 * Monatsgrenze, aktuelle Wahl je Workflow. Nur Mac (WEB_ADMIN_PREFIXES).
 */
async function forwardScout(req, res, relPath, method, timeoutMs) {
  try {
    const base = await glyphAgentBaseUrl();
    const init = { method, signal: AbortSignal.timeout(timeoutMs) };
    if (method !== "GET") {
      init.headers = { "Content-Type": "application/json" };
      init.body = JSON.stringify(req.body || {});
    }
    const r = await fetch(`${base}${relPath}`, init);
    const json = await r.json().catch(() => ({}));
    if (r.status === 404 && (!json.error || json.error === "Not found")) {
      res.status(502).json({ ok: false, error: "Modellwahl: Endpoint fehlt (glyph-agent neu starten)." });
      return;
    }
    res.status(r.ok ? 200 : r.status === 400 ? 400 : 502).json(json);
  } catch (err) {
    res.status(502).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
  }
}
app.get("/api/scout", (req, res) => forwardScout(req, res, "/scout", "GET", 15000));
app.patch("/api/scout", (req, res) => forwardScout(req, res, "/scout", "PATCH", 60000));
app.post("/api/scout/refresh", (req, res) => forwardScout(req, res, "/scout/refresh", "POST", 60000));

/**
 * Manuelle Ordner-Suche (°_Agent): POST /api/vault/find → glyph-agent /vault/find
 */
app.post("/api/vault/find", async (req, res) => {
  try {
    const base = await glyphAgentBaseUrl();
    // glyph-ui.com: Agent schwärzt die Treffer dauerhaft (surface vom Server gesetzt,
    // nicht vom Browser — ein Web-Client kann sich nicht als Desktop ausgeben).
    const findBody = { ...(req.body || {}), surface: isWebRequest(req) ? "web" : "desk" };
    // Eigene Workflows (eigene Ordner) nur am Mac.
    if (isWebRequest(req) || typeof findBody.workflow !== "string") delete findBody.workflow;
    const r = await fetch(`${base}/vault/find`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(findBody),
      signal: AbortSignal.timeout(VAULT_FIND_TIMEOUT_MS),
    });
    const json = await r.json().catch(() => ({}));
    if (r.ok) {
      // Web-Flaeche: Freigabe serverseitig (Pruefung 2026-10-03) — nur
      // erlaubte Sammlungen/Ordner, Namen in Auszuegen maskiert. Admin sieht alles.
      if (isWebRequest(req)) {
        json.hits = webFilterHits(json.hits, loadWebScope(STATE_DIR));
      }
      res.status(200).json(json);
      return;
    }
    const status = r.status === 400 || r.status === 404 ? r.status : 502;
    res.status(status).json({
      ok: false,
      hits: [],
      ...json,
      error:
        json.error ||
        (r.status === 404
          ? "Vault-Suche: Endpoint fehlt (glyph-agent neu starten)."
          : `Suche fehlgeschlagen (HTTP ${r.status})`),
    });
  } catch (err) {
    const fail = vaultFindProxyCatch(err);
    res.status(fail.status).json(fail.body);
  }
});

/**
 * Kabelsalat — Workspace-Registry (^_Code /workspaces → ~/.glyph/workspaces.json).
 */
proxyAgent("workspaces");

/**
 * Quelldatei anzeigen: GET /api/vault/file?path=… → glyph-agent /vault/file.
 * Roh durchgereicht (PDF-Bytes), Scope prüft der Agent.
 */
app.get("/api/vault/file", async (req, res) => {
  const p = String(req.query?.path || "").trim();
  if (!p) {
    res.status(400).json({ ok: false, error: "path fehlt" });
    return;
  }
  // Web-Flaeche: nur freigegebene Pfade (2026-10-03). Der Agent prueft zusaetzlich
  // Privat/Blocklisten; die Mandanten-Freigabe gilt hier.
  if (isWebRequest(req) && !webPathAllowed(p, loadWebScope(STATE_DIR))) {
    res.status(404).json({ ok: false, error: "nicht freigegeben" });
    return;
  }
  const format = String(req.query?.format || "").trim().toLowerCase();
  try {
    const base = await glyphAgentBaseUrl();
    const qs = new URLSearchParams({ path: p });
    if (format) qs.set("format", format);
    // glyph-ui.com: nie das Original — der Agent liefert eine geschwärzte Textfassung.
    if (isWebRequest(req)) qs.set("surface", "web");
    const r = await fetch(`${base}/vault/file?${qs.toString()}`, {
      signal: AbortSignal.timeout(isWebRequest(req) ? 60000 : 30000),
    });
    if (format === "pages" || format === "text") {
      const j = await r.json().catch(() => ({}));
      res.status(r.ok ? 200 : r.status === 403 || r.status === 404 ? r.status : 502).json(j);
      return;
    }
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      res
        .status(r.status === 403 || r.status === 404 ? r.status : 502)
        .json({ ok: false, error: j.error || `Datei nicht ladbar (HTTP ${r.status})` });
      return;
    }
    const buf = Buffer.from(await r.arrayBuffer());
    res.setHeader(
      "Content-Type",
      r.headers.get("content-type") || "application/octet-stream",
    );
    res.setHeader("Content-Length", String(buf.length));
    res.setHeader("Cache-Control", "private, max-age=60");
    res.status(200).end(buf);
  } catch (err) {
    res.status(502).json({ ok: false, error: `Datei nicht ladbar: ${err?.message || err}` });
  }
});

/**
 * Web-Quelle lesen: GET /api/web/page?url=…
 * Prüft, ob sich die Seite im <iframe> zeigen lässt (X-Frame-Options /
 * frame-ancestors) und liefert den Inhalt als lesbaren Text. Das ist der
 * Fallback für Seiten, die die Einbettung verbieten — dort zeigt der Browser
 * sonst nur den durchgestrichenen Kreis („keine Anzeige“).
 */
const webPageCache = new Map();
const WEB_PAGE_TTL_MS = 5 * 60 * 1000;
const WEB_PAGE_CACHE_MAX = 32;

/** Abruf mit Umleitungsprüfung: jedes Ziel muss die URL-Sperre passieren. */
/**
 * DNS-Rebinding-Schutz: Namen, die auf interne Adressen zeigen, sind ebenso
 * gesperrt wie literale IPs. Prüft jede Adresse des Namens.
 */
async function resolvesToPrivateHost(hostname) {
  const host = String(hostname || "").replace(/^\[|\]$/g, "");
  if (!host || isPrivateHost(host)) return true;
  // Literale IPs hat isPrivateHost schon beantwortet.
  try {
    const rows = await dns.lookup(host, { all: true, verbatim: true });
    return rows.some((row) => isPrivateHost(row.address));
  } catch {
    // Nicht auflösbar → fetch scheitert ohnehin; nicht als privat werten.
    return false;
  }
}

async function assertPublicPageUrl(raw) {
  const parsed = parsePageUrl(raw);
  if (!parsed.ok) return parsed;
  const host = new URL(parsed.url).hostname;
  if (await resolvesToPrivateHost(host)) {
    return { ok: false, error: "lokale Adressen sind gesperrt" };
  }
  return parsed;
}

async function fetchWebPage(startUrl) {
  let url = startUrl;
  for (let hop = 0; hop < 5; hop += 1) {
    const parsed = await assertPublicPageUrl(url);
    if (!parsed.ok) throw new Error(parsed.error);
    const r = await fetch(parsed.url, {
      redirect: "manual",
      signal: AbortSignal.timeout(12000),
      headers: {
        accept: "text/html,application/xhtml+xml,application/pdf",
        "user-agent": "Mozilla/5.0 (Macintosh; Glyph-Quellenfenster)",
      },
    });
    if ([301, 302, 303, 307, 308].includes(r.status)) {
      const loc = r.headers.get("location");
      if (!loc) return r;
      url = new URL(loc, parsed.url).toString();
      continue;
    }
    return r;
  }
  throw new Error("zu viele Umleitungen");
}

app.get("/api/web/page", async (req, res) => {
  const parsed = parsePageUrl(String(req.query?.url || ""));
  if (!parsed.ok) {
    res.status(400).json({ ok: false, error: parsed.error });
    return;
  }
  const hit = webPageCache.get(parsed.url);
  if (hit && Date.now() - hit.at < WEB_PAGE_TTL_MS) {
    res.json(hit.payload);
    return;
  }
  try {
    const r = await fetchWebPage(parsed.url);
    if (!r.ok) {
      res.status(502).json({ ok: false, error: `Seite nicht ladbar (HTTP ${r.status})` });
      return;
    }
    const type = String(r.headers.get("content-type") || "");
    if (isPdfResponse(type, r.url || parsed.url)) {
      await r.body?.cancel().catch(() => {});
      res.json({ ok: true, url: r.url || parsed.url, pdf: true });
      return;
    }
    if (type && !/text\/html|application\/xhtml/i.test(type)) {
      res
        .status(415)
        .json({ ok: false, error: `Keine HTML-Seite (${type.split(";")[0]})` });
      return;
    }
    const raw = await r.text();
    const { title, text } = extractReadable(raw.slice(0, HTML_CAP));
    const payload = {
      ok: true,
      url: r.url || parsed.url,
      title,
      text: capText(text),
      embeddable: isEmbeddable(r.headers),
    };
    if (webPageCache.size >= WEB_PAGE_CACHE_MAX) {
      webPageCache.delete(webPageCache.keys().next().value);
    }
    webPageCache.set(parsed.url, { at: Date.now(), payload });
    res.json(payload);
  } catch (err) {
    res.status(502).json({ ok: false, error: `Seite nicht ladbar: ${err?.message || err}` });
  }
});

/**
 * PDF aus dem Web: GET /api/web/pdf?url=…
 * Der Browser zeigt PDFs im abgeschotteten <iframe> nicht an (weiße Fläche).
 * Glyph holt sie deshalb selbst — gleiche Adress-Sperre wie /api/web/page,
 * nur echte PDFs, mit Größenlimit.
 */
app.get("/api/web/pdf", async (req, res) => {
  const parsed = parsePageUrl(String(req.query?.url || ""));
  if (!parsed.ok) {
    res.status(400).json({ ok: false, error: parsed.error });
    return;
  }
  try {
    const r = await fetchWebPage(parsed.url);
    if (!r.ok || !isPdfResponse(r.headers.get("content-type"), r.url || parsed.url)) {
      await r.body?.cancel().catch(() => {});
      res
        .status(r.ok ? 415 : 502)
        .json({ ok: false, error: r.ok ? "kein PDF" : `PDF nicht ladbar (HTTP ${r.status})` });
      return;
    }
    const buf = await readCapped(r);
    if (!looksLikePdf(buf)) {
      res.status(415).json({ ok: false, error: "kein PDF" });
      return;
    }
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "sandbox");
    res.setHeader("Cache-Control", "private, max-age=300");
    res.end(buf);
  } catch (err) {
    res.status(502).json({ ok: false, error: `PDF nicht ladbar: ${err?.message || err}` });
  }
});

/**
 * Such-Index-Status: GET /api/search-status — Stand/Frische des Vault-Index
 * (glyph-agent/logs/vault_index.status.json, geschrieben von
 * glyph-agent/scripts/vault_index_refresh.py). Zeigt die UI als Altershinweis.
 */
const VAULT_INDEX_STATUS_FILE = path.join(
  process.env.GLYPH_AGENT_ROOT || "/Users/lxndrhbrt/glyph-agent",
  "logs",
  "vault_index.status.json",
);

app.get("/api/search-status", async (_req, res) => {
  try {
    const raw = await fs.readFile(VAULT_INDEX_STATUS_FILE, "utf8");
    res.json({ ok: true, index: JSON.parse(raw) });
  } catch {
    res.json({ ok: true, index: null });
  }
});

app.get("/api/code/grants", async (_req, res) => {
  try {
    const base = await glyphAgentBaseUrl();
    const r = await fetch(`${base}/code/grants`, {
      signal: AbortSignal.timeout(10000),
    });
    const json = await r.json().catch(() => ({}));
    res.status(r.ok ? 200 : 502).json(json);
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

app.post("/api/code/grants/close-task", async (_req, res) => {
  try {
    const base = await glyphAgentBaseUrl();
    const r = await fetch(`${base}/code/grants/close-task`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
      signal: AbortSignal.timeout(10000),
    });
    const json = await r.json().catch(() => ({}));
    res.status(r.ok ? 200 : 502).json(json);
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

app.post("/api/code/grants/:id/revoke", async (req, res) => {
  try {
    const base = await glyphAgentBaseUrl();
    const id = encodeURIComponent(req.params.id);
    const r = await fetch(`${base}/code/grants/${id}/revoke`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
      signal: AbortSignal.timeout(10000),
    });
    const json = await r.json().catch(() => ({}));
    res.status(r.ok ? 200 : 502).json(json);
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

/** Gemeinsame, manuell übergebene Aufgaben (SoT: ~/.glyph/tasks.json). */
proxyAgent("tasks");
app.get("/api/tasks/:id/prompt", async (req, res) => {
  try {
    const base = await glyphAgentBaseUrl();
    const id = encodeURIComponent(String(req.params.id || ""));
    const r = await fetch(`${base}/tasks/${id}/prompt`, {
      signal: AbortSignal.timeout(15000),
    });
    const json = await r.json().catch(() => ({}));
    if (!r.ok && r.status === 404 && (!json.error || json.error === "Not found")) {
      res.status(502).json({
        ok: false,
        error: "tasks: Endpoint fehlt (glyph-agent neu starten).",
      });
      return;
    }
    res.status(r.ok ? 200 : r.status === 404 ? 404 : 502).json(json);
  } catch (err) {
    res.status(502).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
  }
});

/**
 * Proxy Routine-Lage (glyph-agent /routines/overview) — ^_tick im Plan-Tab:
 * Zähler offener To-dos/Aufgaben + Job-Ordner (Daily/Inbox/Blocked/Done).
 */
app.get("/api/routines/overview", async (_req, res) => {
  try {
    const base = await glyphAgentBaseUrl();
    const r = await fetch(`${base}/routines/overview`, {
      signal: AbortSignal.timeout(15000),
    });
    const json = await r.json().catch(() => ({}));
    res.status(r.ok ? 200 : 502).json(json);
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

/**
 * Proxy againkehrende To-dos (glyph-agent /recurring).
 * Plan-Tab in der UI — keine OpenClaw-Cron-Doppelbuchhaltung.
 */
app.get("/api/recurring", async (_req, res) => {
  try {
    const base = await glyphAgentBaseUrl();
    const r = await fetch(`${base}/recurring`, {
      signal: AbortSignal.timeout(15000),
    });
    const json = await r.json().catch(() => ({}));
    res.status(r.ok ? 200 : 502).json(json);
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

app.get("/api/recurring/events", async (req, res) => {
  try {
    const base = await glyphAgentBaseUrl();
    const after = String(req.query.after || "");
    const q = after ? `?after=${encodeURIComponent(after)}` : "";
    const r = await fetch(`${base}/recurring/events${q}`, {
      signal: AbortSignal.timeout(10000),
    });
    const json = await r.json().catch(() => ({}));
    res.status(r.ok ? 200 : 502).json(json);
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

app.post("/api/recurring", async (req, res) => {
  try {
    const base = await glyphAgentBaseUrl();
    const r = await fetch(`${base}/recurring`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req.body || {}),
      signal: AbortSignal.timeout(15000),
    });
    const json = await r.json().catch(() => ({}));
    res.status(r.ok ? 200 : r.status === 400 ? 400 : 502).json(json);
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

app.patch("/api/recurring/:id", async (req, res) => {
  try {
    const base = await glyphAgentBaseUrl();
    const id = encodeURIComponent(String(req.params.id || ""));
    const r = await fetch(`${base}/recurring/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req.body || {}),
      signal: AbortSignal.timeout(15000),
    });
    const json = await r.json().catch(() => ({}));
    res.status(r.ok ? 200 : r.status === 400 ? 400 : 502).json(json);
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

app.delete("/api/recurring/:id", async (req, res) => {
  try {
    const base = await glyphAgentBaseUrl();
    const id = encodeURIComponent(String(req.params.id || ""));
    const r = await fetch(`${base}/recurring/${id}`, {
      method: "DELETE",
      signal: AbortSignal.timeout(15000),
    });
    const json = await r.json().catch(() => ({}));
    res.status(r.ok ? 200 : 404).json(json);
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

app.post("/api/recurring/:id/run", async (req, res) => {
  try {
    const base = await glyphAgentBaseUrl();
    const id = encodeURIComponent(String(req.params.id || ""));
    const r = await fetch(`${base}/recurring/${id}/run`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req.body || { force: true }),
      signal: AbortSignal.timeout(900000),
    });
    const json = await r.json().catch(() => ({}));
    res.status(r.ok ? 200 : 502).json(json);
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

app.post("/api/recurring/:id/pause", async (req, res) => {
  try {
    const base = await glyphAgentBaseUrl();
    const id = encodeURIComponent(String(req.params.id || ""));
    const r = await fetch(`${base}/recurring/${id}/pause`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req.body || { paused: true }),
      signal: AbortSignal.timeout(15000),
    });
    const json = await r.json().catch(() => ({}));
    res.status(r.ok ? 200 : 502).json(json);
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

/**
 * Voice STT/TTS — xAI primary, OpenRouter fallback (same OR key as chat).
 * Docs: https://docs.x.ai/developers/model-capabilities/audio/voice
 *       https://openrouter.ai/docs/guides/overview/multimodal/tts
 */
app.get("/api/voice/status", async (_req, res) => {
  try {
    res.json(await voiceStatus());
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

/**
 * Connection bindings: OAuth/key status + local secret store (~/.glyph-ui/bindings.json).
 * GET never returns raw secrets. PUT accepts DIRECT_API_KEY, DIRECT_API_URL,
 * OPENROUTER_API_KEY, OPENROUTER_URL, XAI_API_KEY, GLYPH_AGENT_URL
 * (empty string clears).
 */
app.get("/api/bindings", async (_req, res) => {
  try {
    res.json(
      await buildBindingsStatus({
        stateDir: STATE_DIR,
        env: process.env,
      }),
    );
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

app.put("/api/bindings", async (req, res) => {
  try {
    const body = req.body || {};
    // Die Engine ist lokal. Ein fremder Agent-Host würde beim Push die
    // hinterlegten Keys mitnehmen — deshalb hier hart ablehnen.
    if (
      Object.prototype.hasOwnProperty.call(body, "GLYPH_AGENT_URL") &&
      String(body.GLYPH_AGENT_URL || "").trim() &&
      !isLoopbackAgentUrl(body.GLYPH_AGENT_URL)
    ) {
      res.status(400).json({
        error:
          "GLYPH_AGENT_URL muss lokal sein (http://127.0.0.1, http://localhost oder http://[::1]).",
      });
      return;
    }
    // Optional contextWindow fill for shared primary on save
    if (body.models?.shared?.primary && !body.models.shared.contextWindow) {
      try {
        const win = await resolveModelContextWindow(body.models.shared.primary, {
          cached: body.models.shared.contextWindow,
        });
        body.models.shared.contextWindow = win.window;
      } catch {
        /* keep without window */
      }
    }
    if (body.models?.code?.primary && !body.models.code.contextWindow) {
      try {
        const win = await resolveModelContextWindow(body.models.code.primary);
        body.models.code.contextWindow = win.window;
      } catch {
        /* ignore */
      }
    }
    const saved = await updateBindings(body, {
      stateDir: STATE_DIR,
      env: process.env,
    });
    clearApiKeyCache();

    let modelsApply = null;
    const agentUrl = localAgentUrl(saved);
    const plan = buildAgentPush(saved, body);
    if (plan.push) {
      modelsApply = agentUrl
        ? await pushModelsToAgent(agentUrl, plan.models, {
            direct: plan.direct,
            provider: plan.provider,
            kind: plan.kind,
          })
        : {
            ok: false,
            applied: false,
            error:
              "GLYPH_AGENT_URL ist nicht lokal — Key-Push verweigert (nur 127.0.0.1/localhost/[::1]).",
          };
    }

    res.json(
      await buildBindingsStatus({
        stateDir: STATE_DIR,
        env: process.env,
        modelsApply,
      }),
    );
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

/**
 * Apply bindings models to running glyph-agent (or sync if mismatch).
 * POST { } empty → sync from file if mismatch; or { models } to push explicit.
 */
app.post("/api/models/apply", async (req, res) => {
  try {
    const body = req.body || {};
    if (body.models) {
      const file = await readBindingsFile(bindingsPath(STATE_DIR));
      const models = body.models;
      const agentUrl = localAgentUrl(file);
      if (!agentUrl) {
        res.status(400).json({
          ok: false,
          applied: false,
          error:
            "GLYPH_AGENT_URL ist nicht lokal — Key-Push verweigert (nur 127.0.0.1/localhost/[::1]).",
        });
        return;
      }
      const push = await pushModelsToAgent(agentUrl, models);
      res.status(push.ok ? 200 : 502).json(push);
      return;
    }
    const result = await syncModelsIfMismatch({
      stateDir: STATE_DIR,
      env: process.env,
    });
    res.status(result.ok || result.skipped ? 200 : 502).json(result);
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

/**
 * Probe model via glyph-agent (production key/URL). Body: { model }
 */
app.post("/api/models/probe", async (req, res) => {
  try {
    const model = String(req.body?.model || req.body?.primary || "").trim();
    if (!model) {
      res.status(400).json({ ok: false, error: "model fehlt" });
      return;
    }
    const file = await readBindingsFile(bindingsPath(STATE_DIR));
    const agentUrl =
      String(
        process.env.GLYPH_AGENT_URL || file.settings?.GLYPH_AGENT_URL || "",
      ).trim() || "http://127.0.0.1:18899";
    const hop = String(req.body?.hop || "").trim() || undefined;
    const result = await probeModelOnAgent(agentUrl, model, hop ? { hop } : {});
    if (result.ok && result.context_length) {
      /* client may cache */
    } else if (result.ok) {
      const win = await resolveModelContextWindow(model);
      result.context_length = win.window;
      result.context_source = win.source;
    }
    res.status(result.ok ? 200 : 502).json(result);
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

app.get("/api/tts/voices", async (_req, res) => {
  try {
    res.json(await listVoices());
  } catch (err) {
    const status = err?.status || 500;
    res.status(status).json({
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

/** Speech → text (JSON body with base64 audio — no multer needed). */
app.post(
  "/api/stt",
  express.json({ limit: "30mb" }),
  async (req, res) => {
    try {
      const {
        audioBase64,
        mimeType = "audio/webm",
        language,
        filename,
        interim = false,
      } = req.body || {};
      if (!audioBase64 || typeof audioBase64 !== "string") {
        res.status(400).json({ error: "audioBase64 fehlt" });
        return;
      }
      const buffer = Buffer.from(audioBase64, "base64");
      if (!buffer.length) {
        res.status(400).json({ error: "Leeres Audio" });
        return;
      }
      if (buffer.length > 25 * 1024 * 1024) {
        res.status(413).json({ error: "Audio zu groß (max ~25 MB)" });
        return;
      }
      // Live-Zwischenstand beim Diktieren: nur lokal (whisper.cpp), nie Cloud —
      // sonst wäre jede Runde (alle ~1,5 s) ein bezahlter Aufruf.
      const stt = interim === true ? speechToTextLocal : speechToText;
      const result = await stt(buffer, {
        mimeType: String(mimeType || "audio/webm"),
        language: language ? String(language) : undefined,
        filename: filename ? String(filename) : undefined,
      });
      res.json(result);
    } catch (err) {
      const status = err?.status || 500;
      res.status(status).json({
        error: err instanceof Error ? err.message : String(err),
        detail: err?.detail || undefined,
      });
    }
  },
);

/** Text → speech (returns raw audio/mpeg). */
app.post("/api/tts", async (req, res) => {
  try {
    const { text, voice_id, voiceId, language, speed } = req.body || {};
    const result = await textToSpeech(String(text || ""), {
      voiceId: voiceId || voice_id,
      language: language ? String(language) : undefined,
      speed,
    });
    res.setHeader("Content-Type", result.contentType);
    res.setHeader("Cache-Control", "no-store");
    res.send(result.buffer);
  } catch (err) {
    const status = err?.status || 500;
    res.status(status).json({
      error: err instanceof Error ? err.message : String(err),
      detail: err?.detail || undefined,
    });
  }
});

app.get("/api/sessions/:id", async (req, res) => {
  try {
    if (!isSessionId(req.params.id)) {
      res.status(400).json({ error: "Invalid session id" });
      return;
    }
    const session = await getSession(req.params.id);
    if (!session) {
      res.status(404).json({ error: "Session not found" });
      return;
    }
    res.json({ session, activeSessionId: live(req).sessionId || null });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

/**
 * Manual title (TUI /rename). Body: { title: string }
 */
app.patch("/api/sessions/:id", async (req, res) => {
  try {
    if (!isSessionId(req.params.id)) {
      res.status(400).json({ error: "Invalid session id" });
      return;
    }
    const result = await renameSession(req.params.id, req.body?.title);
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status = /not found/i.test(message)
      ? 404
      : /titel|invalid/i.test(message)
        ? 400
        : 500;
    res.status(status).json({ error: message });
  }
});

/**
 * LVL-UP context meter: used/window for the active or named session.
 * Grok: signals.json ground truth. Others: window map + estimated used (client).
 * Query: ?sessionId=&profile=&model=
 */
app.get("/api/context", async (req, res) => {
  try {
    const b = live(req);
    const profile = String(
      req.query.profile || b?.agentProfile?.()?.id || DEFAULT_AGENT_ID || "grok",
    ).trim();
    // Prefer explicit query sessionId. Only fall back to the live seat
    // session when the *active* profile is grok — a leftover grok UUID must
    // not pin the LVL window at 500k after switching to glyph-agent / claude.
    const bridgeProfile = String(b?.agentProfile?.()?.id || "").trim();
    const bridgeSid = String(b?.sessionId || "").trim();
    const querySid = String(req.query.sessionId || "").trim();
    let sessionId = querySid;
    if (!sessionId && bridgeSid && (profile === "grok" || bridgeProfile === profile)) {
      sessionId = bridgeSid;
    }
    // Effective model: query → Anbindung Direct-Primary → OpenRouter-Reserve
    let modelHint = String(req.query.model || "").trim();
    if (!modelHint) {
      try {
        const file = await readBindingsFile(bindingsPath(STATE_DIR));
        const models = file?.models;
        if ((profile === "_tick" || profile === "_code" || profile === "code") && models?.code?.primary) {
          modelHint = String(models.code.primary).trim();
        } else if (models?.shared?.primary) {
          modelHint = String(models.shared.primary).trim();
        }
      } catch {
        /* bindings optional */
      }
    }
    if (!modelHint && profile === "glyph-agent") {
      modelHint = String(process.env.OPENROUTER_MODEL || "").trim();
    }

    let ctx = null;
    if (sessionId && isSessionId(sessionId)) {
      ctx = await readSessionContext(sessionId, { profile, modelHint });
    }
    if (!ctx) {
      ctx = await resolveContextDefaults({ profile, modelHint });
      if (sessionId) ctx = { ...ctx, sessionId };
    }
    // Cloud-Modelle (°_Agent): Fenster automatisch aus dem OpenRouter-Katalog,
    // passend zum Modell, das gerade antwortet (auch dem Ersatzmodell).
    // Die Handtabelle bleibt nur Rückfall, wenn der Katalog nicht erreichbar ist.
    if (profile !== "grok") {
      const id = String(ctx.model || modelHint || "").trim();
      if (id.includes("/")) {
        const cl = await modelCatalog.contextLength(id);
        if (cl) ctx = { ...ctx, window: cl, source: "openrouter" };
      }
    }

    res.json({
      ok: true,
      ...ctx,
      profile,
      activeSessionId: b?.sessionId || null,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

/**
 * Open session in chat: load disk transcript + try ACP session/load so chat continues there.
 * Body unused; GET would also work, but POST signals "activate".
 */
app.post("/api/sessions/:id/open", async (req, res) => {
  try {
    if (!isSessionId(req.params.id)) {
      res.status(400).json({ error: "Invalid session id" });
      return;
    }
    const owner = seats.findBySession(req.params.id);
    const mine = live(req);
    if (owner && owner.seat !== mine.seat) {
      res.status(409).json({
        error: `Session läuft auf Sitz ${owner.seat}`,
        seat: owner.seat,
      });
      return;
    }
    const result = await mine.openSession(req.params.id);
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status = /not found/i.test(message)
      ? 404
      : /not connected|busy|invalid/i.test(message)
        ? 400
        : 500;
    res.status(status).json({ error: message });
  }
});

/**
 * Close session (UI: Lupe → Schließen).
 * Body: { deleteDisk: true }. writeWiki ist tot (400) — Persistenz /merken.
 */
app.post("/api/sessions/:id/close", async (req, res) => {
  try {
    if (!isSessionId(req.params.id)) {
      res.status(400).json({ error: "Invalid session id" });
      return;
    }
    // Explicit flags only — empty/missing body must not default to disk wipe.
    const deleteDisk = req.body?.deleteDisk === true;
    const writeWiki = req.body?.writeWiki === true;
    if (writeWiki) {
      res.status(400).json({
        error: "Wiki-Archiv tot — Persistenz nur /merken",
      });
      return;
    }
    if (!deleteDisk) {
      res.status(400).json({
        error: "Nichts zu tun: setze deleteDisk explizit auf true",
      });
      return;
    }
    const result = await closeSession(req.params.id, {
      deleteDisk,
      writeWiki: false,
      protectId: seats.all().map((x) => x.sessionId).filter(Boolean),
    });
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status = /not found/i.test(message)
      ? 404
      : /aktive chat-session|invalid session|nichts zu tun|refusing to delete/i.test(
            message,
          )
        ? 400
        : 500;
    res.status(status).json({ error: message });
  }
});

/**
 * Session-ID für In-Memory-Verlauf (ACP session/history): UUID oder Adapter-IDs.
 * isSessionId (sessions.js) bleibt für Disk-Endpunkte.
 */
const SAFE_SESSION_ID_RE = /^[A-Za-z0-9-]{1,64}$/;
function isLiveSessionId(id) {
  if (typeof id !== "string" || !id.trim() || id.length > 64) return false;
  if (isSessionId(id)) return true;
  return SAFE_SESSION_ID_RE.test(id);
}

/**
 * Aktiven In-Memory-Verlauf einer Session abrufen (ACP session/history).
 * Kein serverseitiger Puffer; der Adapter liefert store.messages.
 */
app.get("/api/sessions/:id/history", async (req, res) => {
  try {
    if (!isLiveSessionId(req.params.id)) {
      res.status(400).json({ error: "Ungültige Session-ID" });
      return;
    }
    /**
     * Nur der eigene Sitz darf seinen Verlauf lesen. Vorher suchte die Route
     * über ALLE Sitze: Adapter vergeben IDs pro Prozess (`glyph-agent-1` …),
     * deshalb kollidierten zwei Web-Gäste und Gast B konnte A's Chat lesen.
     */
    const histBridge = live(req);
    if (!histBridge || !histBridge.connected) {
      res.status(503).json({ error: "Kein aktiver Agent verbunden" });
      return;
    }
    if (histBridge.sessionId !== req.params.id) {
      res.status(404).json({ error: "Session gehört nicht zu diesem Sitz" });
      return;
    }
    const result = await histBridge.getSessionHistory(req.params.id);
    const messages = Array.isArray(result?.messages) ? result.messages : [];
    res.json({ ok: true, sessionId: req.params.id, messages });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const status = /unbekannte|beendet|nicht.*support|unknown/i.test(msg) ? 404 : 500;
    res.status(status).json({ error: msg });
  }
});

/** Tool kinds that should finish cleanly rather than hard-abort mid-flight. */
const CRITICAL_TOOL_KINDS = new Set(["edit", "delete", "move", "execute"]);

/** Pull a short preview string from an ACP toolCall for the permission modal. */
function extractPermissionPreview(toolCall) {
  if (!toolCall || typeof toolCall !== "object") return "";
  const parts = [];
  if (toolCall.rawInput && typeof toolCall.rawInput === "object") {
    try {
      parts.push(JSON.stringify(toolCall.rawInput, null, 2).slice(0, 2000));
    } catch {
      /* ignore */
    }
  }
  const content = toolCall.content;
  if (Array.isArray(content)) {
    for (const block of content) {
      const text =
        block?.content?.text ||
        block?.text ||
        (typeof block?.content === "string" ? block.content : "");
      if (text) parts.push(String(text).slice(0, 2500));
    }
  }
  return parts.join("\n").slice(0, 4000);
}

class GrokBridge {
  constructor(opts = {}) {
    // web:<token>-Seats (Geräte-Sessions) behalten ihren Key — parseSeat
    // würde sie auf 'desk' normalisieren. Nur desk/phone/web normalisieren.
    const rawSeat = String(opts.seat || "").trim().toLowerCase();
    this.seat = rawSeat.startsWith("web:") ? rawSeat : parseSeat(rawSeat);
    this.connected = false;
    this.sessionId = null;
    /**
     * Active ACP agent profile id. Switching spawns a different binary —
     * Glyph never talks to a model API, so this is the only "provider" knob.
     * Web-Sitz is locked to °_Agent.
     */
    this.agentId = resolveAgent(
      AGENT_PROFILES,
      defaultAgentIdForSeat(this.seat, process.env.GLYPH_AGENT),
    ).id;
    this.process = null;
    this.connection = null;
    this.busy = false;
    this.starting = false;
    this.stopping = false;
    /** Soft-cancel in progress (session/cancel sent, waiting for prompt to return). */
    this.cancelling = false;
    /** Active tool calls for the current turn: id → { title, kind, status }. */
    this.activeTools = new Map();
    /** Watchdog timer when cancel is slow / tools must finish. */
    this.cancelWatchdog = null;
    this.clients = new Set();
    this.stderrTail = [];
    this.loadSessionSupported = false;
    /** While true, ignore session update streams (e.g. during session/load replay). */
    this.suppressUpdates = false;
    /**
     * Current ACP execution plan (clientCapabilities.plan).
     * Full-replace on each plan / plan_update; null when none.
     * @type {{ planId: string | null, entries: Array<{ content: string, status: string, priority: string }> } | null}
     */
    this.plan = null;
    /**
     * Latest availableCommands from the agent (sessionUpdate).
     * @type {Array<{ name: string, description: string, inputHint: string }>}
     */
    this.availableCommands = [];
    /**
     * Pending ACP permission request (for ^_Code Write/Shell).
     * { id, resolve, params, timer }
     * @type {null | { id: string, resolve: Function, params: object, timer: NodeJS.Timeout }}
     */
    this.pendingPermission = null;
  }

  /** Currently selected agent profile (never null — resolveAgent falls back). */
  agentProfile() {
    return resolveAgent(AGENT_PROFILES, this.agentId);
  }

  /** Profil für den Browser — auf Web-Sitzen ohne Startbefehl (Host-Pfad). */
  publicProfile(profile = this.agentProfile()) {
    const pub = publicAgent(profile);
    return isWebSeatKey(this.seat) ? webSafeAgent(pub) : pub;
  }

  /**
   * Interactive permission for ^_Code (never auto-approve shell/write).
   * Broadcasts to browser; waits for permission_response or timeout/cancel.
   */
  /**
   * Payload der offenen Freigabe (oder null). Wird auch beim (Re-)Connect
   * gesendet, damit ein Reload die wartende Freigabe nicht verliert.
   */
  permissionPayload() {
    const p = this.pendingPermission;
    if (!p) return null;
    const toolCall = p.params?.toolCall || {};
    const options = Array.isArray(p.params?.options) ? p.params.options : [];
    const raw =
      toolCall.rawInput && typeof toolCall.rawInput === "object"
        ? toolCall.rawInput
        : {};
    const grant =
      raw._grant && typeof raw._grant === "object" ? raw._grant : null;
    return {
      type: "permission_request",
      id: p.id,
      sessionId: p.params?.sessionId || this.sessionId,
      title: toolCall.title || toolCall.toolCallId || "Aktion freigeben",
      kind: toolCall.kind || "other",
      preview: extractPermissionPreview(toolCall),
      options: options.map((o) => ({
        optionId: o.optionId,
        name: o.name || o.optionId,
        kind: o.kind || "allow_once",
      })),
      grant,
    };
  }

  /**
   * Interactive permission for ^_Code (never auto-approve shell/write).
   * Broadcasts to browser; waits for permission_response or timeout/cancel.
   */
  askBrowserPermission(params) {
    return new Promise((resolve) => {
      // Cancel any previous waiter
      if (this.pendingPermission) {
        try {
          clearTimeout(this.pendingPermission.timer);
          this.pendingPermission.resolve({
            outcome: { outcome: "cancelled" },
          });
        } catch {
          /* ignore */
        }
        this.pendingPermission = null;
      }
      const id = `perm-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const timer = setTimeout(() => {
        if (this.pendingPermission?.id === id) {
          this.pendingPermission = null;
          this.broadcast({ type: "permission_dismiss", id });
          resolve({ outcome: { outcome: "cancelled" } });
        }
      }, 5 * 60 * 1000);
      this.pendingPermission = { id, resolve, params, timer };
      const payload = this.permissionPayload();
      if (payload) this.broadcast(payload);
    });
  }

  resolveBrowserPermission(id, optionId) {
    if (!this.pendingPermission || this.pendingPermission.id !== id) {
      return false;
    }
    clearTimeout(this.pendingPermission.timer);
    const resolve = this.pendingPermission.resolve;
    this.pendingPermission = null;
    this.broadcast({ type: "permission_dismiss", id });
    if (!optionId || optionId === "cancelled") {
      resolve({ outcome: { outcome: "cancelled" } });
    } else {
      resolve({
        outcome: { outcome: "selected", optionId: String(optionId) },
      });
    }
    return true;
  }

  /**
   * Kennung des laufenden Gesprächs: Die Oberfläche stellt den Chat nach dem
   * Neuladen nur wieder her, wenn der Agent den Verlauf noch kennt. Die
   * Session-Nummer allein beginnt nach jedem Agent-Start von vorn. Nicht für
   * die Web-Fläche — dort wird kein Chat im Browser abgelegt.
   */
  chatKey() {
    if (!this.sessionId || isWebSeatKey(this.seat)) return "";
    return `${this.sessionId}:${this.chatRun || ""}`;
  }

  statusPayload(extra = {}) {
    return {
      type: "status",
      connected: this.connected,
      sessionId: this.sessionId,
      seat: this.seat,
      chatKey: this.chatKey(),
      busy: this.busy || this.starting,
      cancelling: this.cancelling,
      reconnecting: this.starting,
      cwd: publicCwdForSeat(this.seat, WORK_CWD),
      agent: this.publicProfile(),
      ...extra,
    };
  }

  /** Apply plan state and fan out to browsers. */
  setPlan(entries, planId = null) {
    const list = Array.isArray(entries) ? entries : [];
    if (!list.length) {
      this.plan = null;
      this.broadcast(planBroadcastPayload([]));
      return;
    }
    this.plan = {
      planId: planId != null ? String(planId) : this.plan?.planId || null,
      entries: list,
    };
    this.broadcast(
      planBroadcastPayload(this.plan.entries, this.plan.planId),
    );
  }

  clearPlan({ broadcast = true } = {}) {
    this.plan = null;
    if (broadcast) {
      this.broadcast(planBroadcastPayload([]));
    }
  }

  setAvailableCommands(raw, { broadcast = true } = {}) {
    this.availableCommands = normalizeAvailableCommands(raw);
    if (broadcast) {
      this.broadcast(commandsBroadcastPayload(this.availableCommands));
    }
  }

  clearAvailableCommands({ broadcast = true } = {}) {
    this.availableCommands = [];
    if (broadcast) {
      this.broadcast(commandsBroadcastPayload([]));
    }
  }

  clearCancelWatchdog() {
    if (this.cancelWatchdog) {
      clearTimeout(this.cancelWatchdog);
      this.cancelWatchdog = null;
    }
  }

  /** End cancel bookkeeping when the prompt turn actually finishes. */
  endCancelState(stopReason) {
    const wasCancelling = this.cancelling;
    this.clearCancelWatchdog();
    this.cancelling = false;
    this.activeTools.clear();

    const text = cancelSystemText(stopReason, wasCancelling);
    if (text) {
      this.broadcast({ type: "system", text });
    }
  }

  /** Critical in-flight tools that should not be hard-killed mid-write/exec. */
  criticalToolsInFlight() {
    const list = [];
    for (const t of this.activeTools.values()) {
      const kind = String(t.kind || "").toLowerCase();
      const st = String(t.status || "").toLowerCase();
      if (st === "completed" || st === "failed" || st === "cancelled") continue;
      if (CRITICAL_TOOL_KINDS.has(kind)) list.push(t);
    }
    return list;
  }

  broadcast(payload) {
    const data = JSON.stringify(payload);
    for (const ws of this.clients) {
      if (ws.readyState === 1) ws.send(data);
    }
  }

  addClient(ws) {
    this.clients.add(ws);
    ws.send(JSON.stringify(this.statusPayload()));
    // Catch up late joiners with the live plan (if any)
    if (this.plan?.entries?.length) {
      ws.send(
        JSON.stringify(
          planBroadcastPayload(this.plan.entries, this.plan.planId),
        ),
      );
    }
    if (this.availableCommands.length) {
      ws.send(
        JSON.stringify(commandsBroadcastPayload(this.availableCommands)),
      );
    }
    // Offene Freigabe nach Reload/Reconnect erneut vorlegen — der Agent wartet
    // sonst bis zum 5-Minuten-Timeout ohne Dialog.
    const pendingPermission = this.permissionPayload();
    if (pendingPermission) {
      ws.send(JSON.stringify(pendingPermission));
    }
  }

  removeClient(ws) {
    this.clients.delete(ws);
  }

  /**
   * Spawn + initialize `grok agent` via ACP.
   * Safe to call only when process is cleared (use reconnect() otherwise).
   */
  async start() {
    if (this.connected) return { ok: true, already: true };
    if (this.process) {
      throw new Error("Grok process still running — use reconnect()");
    }

    // Binary + args come from the active profile (see server/agents.js).
    // env: Profile-spezifische Env-Variablen (z.B. OPENROUTER_API_KEY) auf
    // process.env legen; profile.env überschreibt bei Kollision.
    const profile = this.agentProfile();
    const childEnv = {
      ...process.env,
      NO_COLOR: "1",
      ...(profile.env || {}),
      // glyph-ui.com-Sitze: glyph-agent schwärzt Namen/Firmen dauerhaft und
      // hält sich an web-scope.json (auch im Chat). Desktop bleibt "desk".
      GLYPH_SURFACE: isWebSeatKey(this.seat) ? "web" : "desk",
    };
    const child = spawn(profile.bin, profile.args, {
      env: childEnv,
      stdio: ["pipe", "pipe", "pipe"],
      cwd: WORK_CWD,
    });
    this.process = child;
    this.stderrTail = [];

    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk) => {
      this.stderrTail.push(...chunk.split("\n").filter(Boolean));
      this.stderrTail = this.stderrTail.slice(-30);
    });
    child.on("exit", (code, signal) => {
      this.handleDisconnect(
        `${profile.label} exited (${signal || code || "unknown"})`,
      );
    });
    child.on("error", (err) => {
      // ENOENT here usually means the agent binary is missing — name it.
      this.handleDisconnect(
        `${profile.label} konnte nicht gestartet werden (${profile.bin}): ${err.message}`,
      );
    });

    try {
      const stream = acp.ndJsonStream(
        Writable.toWeb(child.stdin),
        Readable.toWeb(child.stdout),
      );

      const clientApp = acp
        .client({ name: "grok-build-terminal" })
        .onRequest(acp.methods.client.session.requestPermission, async ({ params }) => {
          // ACP: after session/cancel, pending permissions MUST be cancelled
          if (this.cancelling) {
            return { outcome: { outcome: "cancelled" } };
          }
          // ^_Code: Write/Shell immer interaktiv in Glyph bestätigen (nie auto-approve).
          // Grok/Build: always-approve (CLI-Äquivalent --always-approve).
          const profileId = this.agentId;
          if (profileId === "_tick" || profileId === "_code" || profileId === "code") {
            return await this.askBrowserPermission(params || {});
          }
          return {
            outcome: { outcome: "selected", optionId: "allow-once" },
          };
        })
        .onNotification(acp.methods.client.session.update, ({ params }) => {
          this.onSessionUpdate(params);
        });

      const connection = clientApp.connect(stream);
      this.connection = connection;

      const initialized = await connection.agent.request(
        acp.methods.agent.initialize,
        {
          protocolVersion: acp.PROTOCOL_VERSION,
          clientCapabilities: {
            terminal: false,
            plan: {},
            session: {},
          },
          clientInfo: {
            name: "glyph",
            title: "Glyph UI",
            version: GLYPH_VERSION,
          },
        },
      );

      this.loadSessionSupported = Boolean(
        initialized.agentCapabilities?.loadSession,
      );

      if (initialized.authMethods?.length) {
        const preferred =
          typeof initialized._meta?.defaultAuthMethodId === "string"
            ? initialized._meta.defaultAuthMethodId
            : "";
        const method =
          initialized.authMethods.find((m) => m.id === preferred) ||
          initialized.authMethods.find((m) => m.id === "cached_token") ||
          initialized.authMethods[0];
        await connection.agent.request(acp.methods.agent.authenticate, {
          methodId: method.id,
        });
      }

      await this.createSession();
      this.connected = true;
      this.broadcast(
        this.statusPayload({
          busy: false,
          reconnecting: false,
          // Eigenes Feld: `agent` ist das Profil-Objekt. Stand hier der Titel
          // als Text, verlor der Client nach dem Login das °_Agent-Profil
          // (Startseite „Chat" statt „Search" bis zum Neuladen).
          agentTitle:
            initialized.agentInfo?.title ||
            initialized.agentInfo?.name ||
            "Grok Build",
        }),
      );

      // OpenRouter model hot-apply when Code/Agent connects and bindings differ
      const profileId = this.agentId || this.agentProfile?.()?.id;
      if (profileId === "_tick" || profileId === "_code" || profileId === "glyph-agent") {
        void syncModelsIfMismatch({
          stateDir: STATE_DIR,
          env: process.env,
        }).catch(() => {});
      }

      void connection.closed.then(() => {
        this.handleDisconnect("ACP channel closed");
      });

      return { ok: true, sessionId: this.sessionId };
    } catch (err) {
      // Failed mid-start: tear down child without treating as user-facing disconnect spam mid-reconnect
      await this.stop({ silent: true });
      throw err;
    }
  }

  /**
   * Kill any running agent and start a fresh one.
   * Used from UI when status shows offline (connect) or for force restart.
   */
  /**
   * Switch the active ACP agent and restart into it.
   *
   * A switch is a full restart: different binary, different session store.
   * The new session id differs, so the UI drops the old transcript on its
   * own (same invariant as any reconnect).
   *
   * @param {string} id
   */
  async switchAgent(id) {
    const next = resolveAgent(AGENT_PROFILES, id);
    if (!next || next.id !== String(id)) {
      throw new Error(`Unbekannter Agent: ${id}`);
    }
    if (!agentAllowedOnSeat(this.seat, next.id)) {
      throw new Error("Web-Fläche: nur °_Agent");
    }
    if (this.starting) {
      throw new Error("Verbindung wird gerade aufgebaut — bitte warten");
    }
    if (next.id === this.agentId) {
      return {
        ok: true,
        already: true,
        agent: this.publicProfile(next),
        connected: this.connected,
      };
    }
    if (this.busy) {
      throw new Error("Agent arbeitet noch — erst abbrechen oder warten");
    }

    this.agentId = next.id;
    this.clearPlan({ broadcast: true });
    this.setAvailableCommands([]);
    this.broadcast({
      type: "system",
      text: `Agent gewechselt → ${next.label}. Neue Session, kein gemeinsamer Verlauf.`,
    });

    const result = await this.reconnect();
    return { ...result, agent: this.publicProfile() };
  }

  async reconnect() {
    if (this.starting) {
      return {
        ok: false,
        error: "Reconnect läuft bereits",
        connected: this.connected,
      };
    }

    this.starting = true;
    this.busy = true;
    this.broadcast(this.statusPayload({ reconnecting: true }));

    try {
      await this.stop({ silent: true });
      // brief settle so OS releases stdio / portless child handles
      await new Promise((r) => setTimeout(r, 200));
      const result = await this.start();
      return {
        ok: true,
        connected: this.connected,
        sessionId: this.sessionId,
        ...result,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const detail = this.stderrTail.at(-1);
      const full =
        detail && !message.includes(detail) ? `${message} — ${detail}` : message;
      this.broadcast({ type: "error", message: full });
      this.broadcast(this.statusPayload({ reconnecting: false, busy: false }));
      throw new Error(full);
    } finally {
      this.starting = false;
      // Reconnect ends any prior turn; busy only for live prompts
      this.busy = false;
      this.broadcast(this.statusPayload());
    }
  }

  /**
   * Quit the agent process (like TUI `/quit`). Leaves the UI bridge running offline.
   */
  async disconnect() {
    if (this.starting) {
      return {
        ok: false,
        error: "Verbindung wird gerade aufgebaut — bitte warten",
        connected: this.connected,
      };
    }
    if (!this.connected && !this.process) {
      this.broadcast(this.statusPayload());
      return { ok: true, connected: false, already: true };
    }

    await this.stop({ silent: false });
    return { ok: true, connected: false, sessionId: null };
  }

  async createSession() {
    const result = await this.connection.agent.request(
      acp.methods.agent.session.new,
      {
        cwd: WORK_CWD,
        mcpServers: [],
        _meta: { yoloMode: true },
      },
    );
    this.sessionId = result.sessionId;
    this.chatRun = crypto.randomUUID();
    // New ACP session → drop prior plan (not part of the new turn)
    this.clearPlan({ broadcast: true });
    return result;
  }

  /**
   * Aktiven In-Memory-Verlauf einer Session über die custom ACP-Methode
   * session/history abrufen (kein serverseitiger Puffer; der Adapter besitzt
   * den Verlauf). Liefert { messages: [...] } oder wirft bei unbekannter Session.
   */
  async getSessionHistory(sessionId) {
    if (!this.connection) throw new Error("Keine Adapter-Verbindung.");
    const result = await this.connection.agent.request(
      "session.history",
      { sessionId },
    );
    return result;
  }

  onSessionUpdate(params) {
    if (this.suppressUpdates) return;

    const update = params?.update || params;
    const kind = update?.sessionUpdate;
    if (!kind) return;

    // Effective server trace via ACP _meta (glyph-agent adapter) or legacy
    // agent_message_complete (pre-fix). Prefer _meta — complete is not in schema.
    const glyphMeta =
      params?._meta?.glyph ||
      update?._meta?.glyph ||
      update?.message?.metadata ||
      null;
    if (glyphMeta?.trace && typeof glyphMeta.trace === "object") {
      this.broadcast({
        type: "assistant_meta",
        trace: isWebSeatKey(this.seat) ? webSafeTrace(glyphMeta.trace) : glyphMeta.trace,
      });
    }
    // ^_Code hard-stop after failed write/shell — red banner with real reason
    if (glyphMeta?.hardError) {
      this.broadcast({
        type: "error",
        message: String(glyphMeta.hardError).slice(0, 800),
      });
    }

    if (kind === "agent_message_chunk") {
      const text = update.content?.text || update.text || "";
      if (!text) return;
      // Live-Tool-/Denk-Stufen (von glyph-agent-adapter) vom normalen Antworttext
      // trennen: ⏺STEP⏺... = Stufe beginnt, ⏹STEP⏹... = Ergebnis derselben Stufe.
      // ⏺DRAFT⏺ / ⏺DRAFT+⏺ = Zwischen-LLM (Protokoll · Entwürfe), nie Primär.
      const STEP_START = "⏺STEP⏺";
      const STEP_END = "⏹STEP⏹";
      const DRAFT_START = "⏺DRAFT⏺";
      const DRAFT_CONT = "⏺DRAFT+⏺";
      const FILE_MARK = "⏺FILE⏺";
      if (text.startsWith(FILE_MARK)) {
        try {
          const file = JSON.parse(text.slice(FILE_MARK.length));
          if (file && file.data && file.name) {
            this.broadcast({ type: "chat_file", file });
          }
        } catch {
          /* unlesbarer Datei-Marker */
        }
        return;
      }
      if (text.startsWith(STEP_START)) {
        this.broadcast({ type: "step_chunk", phase: "start", text: text.slice(STEP_START.length) });
        return;
      }
      if (text.startsWith(STEP_END)) {
        this.broadcast({ type: "step_chunk", phase: "end", text: text.slice(STEP_END.length) });
        return;
      }
      if (text.startsWith(DRAFT_START)) {
        this.broadcast({ type: "draft_chunk", text: text.slice(DRAFT_START.length), cont: false });
        return;
      }
      if (text.startsWith(DRAFT_CONT)) {
        this.broadcast({ type: "draft_chunk", text: text.slice(DRAFT_CONT.length), cont: true });
        return;
      }
      // User clicked Abbrechen: never append a late final answer as success.
      if (shouldDropAssistantChunk(text, this.cancelling)) return;
      this.broadcast({ type: "assistant_chunk", text });
      return;
    }
    // Legacy: ignore invalid agent_message_complete if it ever reaches here
    // (SDK usually rejects it before this handler).
    if (kind === "agent_message_complete") {
      return;
    }
    if (kind === "agent_thought_chunk") {
      const text = update.content?.text || update.text || "";
      if (text) this.broadcast({ type: "thought_chunk", text });
      return;
    }
    if (kind === "tool_call" || kind === "tool_call_update") {
      const toolCallId = update.toolCallId || "";
      const status =
        update.status || (kind === "tool_call" ? "pending" : "in_progress");
      const prev = toolCallId
        ? this.activeTools.get(toolCallId) || {}
        : {};
      // Prefer title → name → kind/path — never dump opaque call-… UUIDs in the UI
      const title = resolveToolDisplayTitle(update, prev);
      const toolKind = update.kind || prev.kind || "";
      const fields = mergeToolFields(update, prev);

      if (toolCallId) {
        const done =
          status === "completed" ||
          status === "failed" ||
          status === "cancelled";
        if (done) {
          this.activeTools.delete(toolCallId);
        } else {
          this.activeTools.set(toolCallId, {
            title,
            kind: toolKind,
            status,
            ...fields,
          });
        }
      }

      this.broadcast({
        type: "tool",
        title,
        status,
        kind: toolKind,
        toolCallId,
        name: fields.name,
        rawInput: fields.rawInput,
        rawOutput: fields.rawOutput,
        content: fields.content,
        locations: fields.locations,
      });
      return;
    }

    // ACP agent plan — declared in clientCapabilities.plan; must not be dropped
    if (kind === "plan" || kind === "plan_update" || kind === "plan_removed") {
      const parsed = planUpdateFromSession(update);
      if (!parsed) return;
      if (parsed.remove) {
        // Only clear if this removal matches the active plan (or no id)
        if (
          !parsed.planId ||
          !this.plan?.planId ||
          parsed.planId === this.plan.planId
        ) {
          this.clearPlan();
        }
        return;
      }
      this.setPlan(parsed.entries, parsed.planId);
      return;
    }

    // Live slash-command catalog from the agent (replaces static UI lists)
    if (kind === "available_commands_update") {
      this.setAvailableCommands(update.availableCommands);
    }
  }

  /**
   * Open a disk session: always return transcript for UI.
   * If agent is connected and supports loadSession, resume live context too.
   */
  async openSession(sessionId) {
    if (!isSessionId(sessionId)) {
      throw new Error("Invalid session id");
    }
    if (this.busy || this.starting) {
      throw new Error("Grok ist gerade beschäftigt — bitte warten");
    }

    const session = await getSessionForOpen(sessionId);
    if (!session) {
      throw new Error("Session not found");
    }

    const messages = (session.turns || session.transcriptPreview || []).map(
      (t, i) => ({
        id: `hist-${sessionId}-${i}`,
        role: t.role === "user" ? "user" : "assistant",
        text: t.text,
        streaming: false,
      }),
    );

    let live = false;
    let liveError = null;

    // Already the active agent session — just show disk history, keep sessionId.
    if (this.connected && this.sessionId === sessionId) {
      live = true;
      this.broadcast(
        this.statusPayload({
          openedSessionId: sessionId,
          opened: true,
          reset: true,
        }),
      );
      return {
        ok: true,
        session: {
          id: session.id,
          title: session.title,
          cwd: session.cwd,
          model: session.model,
          truncated: session.truncated,
        },
        messages,
        sessionId: this.sessionId,
        live,
        liveError,
      };
    }

    if (this.connected && this.connection && this.loadSessionSupported) {
      this.suppressUpdates = true;
      try {
        await this.connection.agent.request(acp.methods.agent.session.load, {
          sessionId,
          cwd: session.cwd || WORK_CWD,
          mcpServers: [],
          _meta: { yoloMode: true },
        });
        this.sessionId = sessionId;
        live = true;
      } catch (err) {
        liveError = err instanceof Error ? err.message : String(err);
        live = false;
      } finally {
        this.suppressUpdates = false;
      }
    } else if (this.connected && this.connection && !this.loadSessionSupported) {
      liveError =
        "Agent unterstützt session/load nicht — Verlauf geladen, Chat bleibt in der aktuellen Live-Session";
    } else if (!this.connected) {
      liveError =
        "Grok offline — Verlauf geladen; zum Weiterschreiben erst verbinden";
    }

    this.broadcast(
      this.statusPayload({
        openedSessionId: sessionId,
        opened: true,
        reset: true,
        live,
        liveError,
      }),
    );

    return {
      ok: true,
      session: {
        id: session.id,
        title: session.title,
        cwd: session.cwd,
        model: session.model,
        truncated: session.truncated,
      },
      messages,
      // Always the agent’s live id (unchanged when load fails). Client must not
      // treat a failed open as a session switch — see handleOpenSession.
      sessionId: this.sessionId,
      live,
      liveError,
    };
  }

  /**
   * @param {string} text
   * @param {Array<{ id?: string, name?: string, mimeType?: string, size?: number, path?: string, uri?: string }>} [attachments]
   */
  async chat(text, attachments = [], opts = {}) {
    if (!this.connected || !this.connection || !this.sessionId) {
      throw new Error("Grok is not connected yet");
    }
    if (this.busy) throw new Error("A turn is already running");

    const normalized = normalizeAttachments(attachments);
    const prompt = await buildPromptBlocks(text, normalized);

    this.busy = true;
    this.cancelling = false;
    this.clearCancelWatchdog();
    this.activeTools.clear();
    this.broadcast(this.statusPayload({ busy: true, cancelling: false }));

    let stopReason = "end_turn";
    let failed = null;
    let result = null;
    try {
      const glyph = {};
      const isAgent =
        this.agentId === "glyph-agent" || this.agentId === "agent";
      if (isAgent) {
        // NUR setzen, wenn die UI es ausdrücklich mitschickt. Fehlt das Flag, nutzt
        // die Engine die automatische Vault-Suche (B+). Ein erzwungenes `false`
        // hier hat den Vault stillschweigend abgeschaltet (Web-Modus statt Doku).
        if (typeof opts.vaultSearch === "boolean") {
          glyph.vaultSearch = opts.vaultSearch;
        }
        if (Array.isArray(opts.vaultSelected)) {
          glyph.vaultSelected = opts.vaultSelected;
        }
        // Write: nur formulieren, keine Suche (Engine zweigt vor dem Tool-Loop ab).
        if (opts.write === true) glyph.write = true;
        // Gewählter Workflow (eingebaut oder eigen): Ordner, Dienste, Modell, Anweisung.
        if (typeof opts.workflow === "string" && /^[a-z0-9-]{1,80}$/.test(opts.workflow)) {
          glyph.workflow = opts.workflow;
        }
      }
      if (opts.swarm === true) glyph.swarm = true;
      result = await this.connection.agent.request(
        acp.methods.agent.session.prompt,
        {
          sessionId: this.sessionId,
          prompt,
          ...(Object.keys(glyph).length ? { _meta: { glyph } } : {}),
        },
      );
      stopReason = result?.stopReason || "end_turn";
    } catch (err) {
      failed = err;
      // ACP: cancelled prompts sometimes surface as errors from SDK/tools
      const msg = err instanceof Error ? err.message : String(err);
      if (this.cancelling || /cancel/i.test(msg)) {
        stopReason = "cancelled";
        failed = null; // not a user-facing error
      } else {
        stopReason = "error";
      }
    } finally {
      // Always end the turn for the UI so the follow-up queue can drain
      // (even when the agent request throws). Wait until HERE before idle —
      // never mark idle just because cancel was requested.
      // If user cancelled but agent returned end_turn (cloud already in flight),
      // still mark cancelled so UI does not treat it as success.
      stopReason = resolveCancelStopReason(this.cancelling, stopReason);
      this.endCancelState(stopReason);
      this.busy = false;
      const turnUsage = result?.usage;
      const totalTokens = Number(turnUsage?.totalTokens);
      this.broadcast({
        type: "turn_done",
        stopReason,
        ...(Number.isFinite(totalTokens) && totalTokens > 0
          ? {
              usage: {
                totalTokens,
                inputTokens: Number(turnUsage.inputTokens) || 0,
                outputTokens: Number(turnUsage.outputTokens) || 0,
                costUsd: Math.max(0, Number(turnUsage.costUsd) || 0),
              },
            }
          : {}),
      });
      this.broadcast(this.statusPayload({ busy: false, cancelling: false }));
      // °_Agent: Anhänge stecken im Prompt, Folgefragen brauchen die Datei nicht.
      if (this.agentId === "glyph-agent" || this.agentId === "agent") {
        void discardUploads(UPLOAD_DIR, normalized).catch(() => {});
      }
    }
    if (failed) throw failed;
  }

  /**
   * Deep Search — Grok ACP intercepts `/deep-research` in session/prompt
   * (slash_exec). Not a pager-only command. Other profiles have no host.
   * @param {string} query
   * @param {Array} [attachments]
   */
  async deepSearch(query, attachments = []) {
    if (this.agentId !== "grok") {
      throw new Error(
        "Deep Search nur im Grok-Profil (TUI /deep-research).",
      );
    }
    const q = String(query || "").trim();
    const atts = normalizeAttachments(attachments);
    if (!q && !atts.length) throw new Error("Deep Search braucht eine Query");
    const prompt = deepResearchPrompt(q);
    this.broadcast({
      type: "system",
      text: "Deep Search gestartet. Der Bericht kommt in diesen Chat, sobald die Recherche fertig ist.",
    });
    await this.chat(prompt, atts);
  }

  /**
   * Swarm — °_Agent / ^_Code Engine (Planer → Suche → Synthese).
   * Grok bleibt bei Deep Search.
   * @param {string} query
   * @param {Array} [attachments]
   */
  async swarm(query, attachments = [], opts = {}) {
    if (!canSwarm(this.agentId)) {
      throw new Error(
        "Swarm läuft über °_Agent und ^_Code (Grok: Deep Search).",
      );
    }
    const q = String(query || "").trim();
    const atts = normalizeAttachments(attachments);
    if (!q && !atts.length) throw new Error("Swarm braucht ein Thema");
    this.broadcast({
      type: "system",
      text: "Swarm gestartet. Bericht kommt in diesen Chat.",
    });
    await this.chat(q, atts, { swarm: true, workflow: opts.workflow });
  }

  /**
   * Fork current session (Grok `x.ai/session/fork`, else ACP `session/fork`).
   * Optional directive is the first prompt in the new session.
   * Slash-as-prompt is not a fallback — that leaves Glyph on the old session.
   */
  async forkSession(directive = "") {
    if (!this.connected || !this.connection || !this.sessionId) {
      throw new Error("Agent ist noch nicht verbunden");
    }
    if (this.busy) throw new Error("A turn is already running");

    const sourceId = this.sessionId;
    const params = {
      sessionId: sourceId,
      sourceSessionId: sourceId,
      cwd: WORK_CWD,
      mcpServers: [],
      _meta: { yoloMode: true, noWorktree: true },
    };

    const tryRequest = async (method) => {
      try {
        return {
          method,
          result: await this.connection.agent.request(method, params),
        };
      } catch (err) {
        const code = err?.code ?? err?.data?.code;
        const msg = String(err?.message || err || "");
        const missing =
          code === -32601 ||
          /method not found|unknown method|not implemented|unrecognized/i.test(
            msg,
          );
        if (missing) return null;
        throw err;
      }
    };

    const hit =
      (await tryRequest("x.ai/session/fork")) ||
      (await tryRequest(acp.methods.agent.session.fork));
    if (!hit) {
      throw new Error(
        "Fork: Agent bietet weder x.ai/session/fork noch session/fork.",
      );
    }

    const newId = parseForkResponse(hit.result);
    if (!newId) {
      throw new Error("Fork fehlgeschlagen: keine neue sessionId");
    }

    this.sessionId = newId;
    this.clearPlan({ broadcast: true });
    this.clearAvailableCommands({ broadcast: true });
    this.broadcast(
      this.statusPayload({
        forked: true,
        sourceSessionId: sourceId,
        sessionId: newId,
      }),
    );
    this.broadcast({
      type: "system",
      text: `Session geforkt → ${newId.slice(0, 8)}… (Quelle ${sourceId.slice(0, 8)}…)`,
    });

    const d = String(directive || "").trim();
    if (d) {
      await this.chat(d);
    } else {
      this.broadcast({ type: "turn_done", stopReason: "fork" });
    }

    return {
      ok: true,
      via: hit.method,
      sourceSessionId: sourceId,
      sessionId: newId,
    };
  }

  /**
   * Rewind: drop the chosen user turn and everything after.
   * Files on disk stay. Grok: ACP method or disk+session/load.
   * °_Agent / ^_Code: session.rewind on the adapter.
   */
  async rewindTurn(dropUserIndex) {
    const drop = Number(dropUserIndex);
    if (!Number.isInteger(drop) || drop < 0) {
      throw new Error("dropUserIndex ungültig");
    }
    if (this.busy) throw new Error("Agent arbeitet noch — erst abbrechen oder warten");

    const sessionId = this.sessionId;
    const profile = this.agentId;
    let via = "ui";

    const tryRequest = async (method, params) => {
      if (!this.connection?.agent?.request) return null;
      try {
        return await this.connection.agent.request(method, params);
      } catch (err) {
        const code = err?.code ?? err?.data?.code;
        const msg = String(err?.message || err || "");
        const missing =
          code === -32601 ||
          /method not found|unknown method|not implemented|unrecognized/i.test(
            msg,
          );
        if (missing) return null;
        throw err;
      }
    };

    if (this.connected && this.connection && sessionId) {
      const params = { sessionId, dropUserIndex: drop, promptIndex: drop };
      const grok = await tryRequest("x.ai/rewind", params);
      if (grok) {
        via = "x.ai/rewind";
      } else {
        const grokApply = await tryRequest("x.ai/rewind/apply", params);
        if (grokApply) via = "x.ai/rewind/apply";
        else {
          const local = await tryRequest("session.rewind", params);
          if (local) via = "session.rewind";
        }
      }
    }

    if (
      via === "ui" &&
      profile === "grok" &&
      sessionId &&
      isSessionId(sessionId)
    ) {
      await applyDiskRewind(sessionId, drop);
      via = "disk";
      if (this.connected && this.connection && this.loadSessionSupported) {
        this.suppressUpdates = true;
        try {
          await this.connection.agent.request(acp.methods.agent.session.load, {
            sessionId,
            cwd: WORK_CWD,
            mcpServers: [],
            _meta: { yoloMode: true },
          });
          via = "disk+load";
        } catch {
          /* disk truncated; live context may still hold later turns */
        } finally {
          this.suppressUpdates = false;
        }
      }
    }

    if (via === "ui" && profile !== "grok") {
      throw new Error("Rewind: Adapter ohne session.rewind — Agent nicht verbunden?");
    }

    this.clearPlan({ broadcast: true });
    this.broadcast({
      type: "rewind_result",
      ok: true,
      dropUserIndex: drop,
      via,
      sessionId: sessionId || null,
    });
    this.broadcast({
      type: "system",
      text:
        via === "ui"
          ? `Rewind · Turn ${drop} (nur Anzeige).`
          : `Rewind · Turn ${drop} weg (${via}). Dateien bleiben.`,
    });
    return { ok: true, dropUserIndex: drop, via, sessionId };
  }

  /**
   * °_Agent: gewählten Ablauf (Slash-Skill) beenden — die Anleitung geht ab
   * der nächsten Nachricht nicht mehr mit (session.skillEnd im Adapter).
   */
  async endSkill() {
    let ended = null;
    if (this.connected && this.connection?.agent?.request && this.sessionId) {
      try {
        const res = await this.connection.agent.request("session.skillEnd", {
          sessionId: this.sessionId,
        });
        ended = res?.ended ?? null;
      } catch {
        /* Adapter ohne skillEnd (Grok): nichts aktiv */
      }
    }
    this.broadcast({ type: "skill_ended", ended });
    return { ok: true, ended };
  }

  /**
   * Cancel the current prompt turn (ACP session/cancel).
   *
   * Soft cancel only — never kills the agent process mid-tool (that could
   * corrupt writes). Critical tools finish; UI stays busy until turn_done.
   */
  async cancelTurn() {
    if (!this.connected || !this.connection || !this.sessionId) {
      throw new Error("Grok is not connected");
    }
    // Offene ^_Code-Genehmigung verwerfen
    if (this.pendingPermission) {
      this.resolveBrowserPermission(this.pendingPermission.id, "cancelled");
    }
    if (!this.busy) {
      return { ok: true, cancelled: false, reason: "not_busy" };
    }
    if (this.cancelling) {
      return {
        ok: true,
        cancelled: true,
        reason: "already_cancelling",
        method: "pending",
      };
    }

    const sessionId = this.sessionId;
    const agent = this.connection.agent;
    let method = "none";
    const critical = this.criticalToolsInFlight();

    try {
      // ClientContext.notify → session/cancel (notification, not request)
      if (agent && typeof agent.notify === "function") {
        method = "agent.notify";
        await agent.notify(acp.methods.agent.session.cancel, { sessionId });
      } else if (agent && typeof agent.cancel === "function") {
        method = "agent.cancel";
        await agent.cancel({ sessionId });
      } else if (typeof this.connection.sendNotification === "function") {
        method = "connection.sendNotification";
        await this.connection.sendNotification(
          acp.methods.agent.session.cancel,
          { sessionId },
        );
      } else {
        throw new Error("No ACP cancel path on connection");
      }

      this.cancelling = true;

      if (critical.length > 0) {
        const names = critical
          .map((t) => t.title || t.kind || "Werkzeug")
          .slice(0, 3)
          .join(", ");
        this.broadcast({
          type: "system",
          text: `Abbruch angefordert — warte kurz auf laufendes Werkzeug (${names}), danach Stopp.`,
        });
      } else {
        this.broadcast({
          type: "system",
          text: "Abbruch angefordert…",
        });
      }

      this.broadcast(
        this.statusPayload({
          busy: true,
          cancelling: true,
        }),
      );

      // If the agent is slow to honour cancel, explain — do NOT fake idle.
      this.clearCancelWatchdog();
      this.cancelWatchdog = setTimeout(() => {
        if (!this.busy || !this.cancelling) return;
        const stillCritical = this.criticalToolsInFlight();
        this.broadcast({
          type: "system",
          text: stillCritical.length
            ? "Abbruch wartet noch auf Tool-Ende — bitte kurz warten."
            : "Abbruch dauert länger als erwartet — Turn wird als abgebrochen markiert, sobald der Agent antwortet.",
        });
        this.broadcast(this.statusPayload({ busy: true, cancelling: true }));
      }, 8000);

      return {
        ok: true,
        cancelled: true,
        method,
        deferred: critical.length > 0,
        criticalTools: critical.map((t) => t.title || t.kind),
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error("[cancelTurn]", method, message);
      this.cancelling = false;
      this.clearCancelWatchdog();
      throw new Error(`Cancel failed (${method}): ${message}`);
    }
  }

  async reset() {
    if (!this.connection) throw new Error("Not connected");
    await this.createSession();
    this.clearPlan({ broadcast: true });
    // Commands usually re-arrive after session/new; clear so the UI does not
    // show a catalog from the previous session until the agent refreshes it.
    this.clearAvailableCommands({ broadcast: true });
    this.broadcast({
      type: "status",
      connected: true,
      sessionId: this.sessionId,
      chatKey: this.chatKey(),
      busy: false,
      cwd: WORK_CWD,
      reset: true,
    });
  }

  handleDisconnect(message) {
    // Intentional stop/reconnect: clear quietly (exit event may race)
    if (this.stopping) {
      this.connected = false;
      this.sessionId = null;
      this.connection = null;
      this.process = null;
      this.busy = false;
      this.cancelling = false;
      this.clearCancelWatchdog();
      this.activeTools.clear();
      this.clearPlan({ broadcast: false });
      this.clearAvailableCommands({ broadcast: false });
      return;
    }

    const detail = this.stderrTail.at(-1);
    const full =
      detail && !message.includes(detail) ? `${message} — ${detail}` : message;
    this.connected = false;
    this.busy = false;
    this.cancelling = false;
    this.clearCancelWatchdog();
    this.activeTools.clear();
    this.clearPlan({ broadcast: true });
    this.clearAvailableCommands({ broadcast: true });
    this.sessionId = null;
    this.connection = null;
    if (
      this.process &&
      this.process.exitCode === null &&
      this.process.signalCode === null
    ) {
      try {
        this.process.kill("SIGTERM");
      } catch {
        /* ignore */
      }
    }
    this.process = null;
    this.broadcast({ type: "error", message: full });
    this.broadcast(this.statusPayload());
  }

  async stop({ silent = false } = {}) {
    this.stopping = true;
    const child = this.process;
    this.connection = null;
    this.connected = false;
    this.sessionId = null;
    this.busy = false;
    this.cancelling = false;
    this.clearCancelWatchdog();
    this.activeTools.clear();
    this.process = null;

    if (child && child.exitCode === null && child.signalCode === null) {
      try {
        child.kill("SIGTERM");
      } catch {
        /* ignore */
      }
      // Wait briefly for clean exit; escalate if needed
      await new Promise((resolve) => {
        const t = setTimeout(() => {
          try {
            if (child.exitCode === null && child.signalCode === null) {
              child.kill("SIGKILL");
            }
          } catch {
            /* ignore */
          }
          resolve();
        }, 800);
        child.once("exit", () => {
          clearTimeout(t);
          resolve();
        });
      });
    }

    this.stopping = false;
    if (!silent) {
      this.broadcast(this.statusPayload());
    }
  }
}

seats = new SeatHub((seat) => new GrokBridge({ seat }));

wss.on("connection", (ws, req) => {
  const webConn = isWebRequest(req);
  let seat = "desk";
  try {
    if (webConn) {
      seat = webSeatKey(webSessionToken(req));
    } else {
      const host = req?.headers?.host || `127.0.0.1:${PORT}`;
      const url = new URL(req.url || "/ws", `http://${host}`);
      seat = parseSeat(url.searchParams.get("seat"));
    }
  } catch {
    seat = isWebRequest(req) ? webSeatKey(webSessionToken(req)) : "desk";
  }
  const b = seats.get(seat);
  if (
    (seat === "phone" || isWebSeatKey(seat)) &&
    !b.connected &&
    !b.starting &&
    !b.process
  ) {
    b.start().catch((err) => {
      console.error(`Failed to start ${seat} seat:`, err);
    });
  }
  b.addClient(ws);

  ws.on("message", async (raw) => {
    // Web-Sitzungen können ablaufen oder per Passwortwechsel widerrufen werden,
    // ohne dass der Socket schließt. Deshalb vor jeder Nachricht neu prüfen.
    if (webConn && !hasWebSession(req)) {
      try {
        ws.close(4401, "web session expired");
      } catch {
        /* schon zu */
      }
      return;
    }
    let msg;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      ws.send(JSON.stringify({ type: "error", message: "Invalid JSON" }));
      return;
    }

    try {
      if (msg.type === "chat") {
        await b.chat(msg.text || "", normalizeAttachments(msg.attachments), {
          vaultSearch: msg.vaultSearch,
          vaultSelected: msg.vaultSelected,
          write: msg.write === true,
          workflow: msg.workflow,
        });
      } else if (msg.type === "deep_search" || msg.type === "deep-search") {
        await b.deepSearch(
          msg.text || msg.query || "",
          normalizeAttachments(msg.attachments),
        );
      } else if (msg.type === "swarm") {
        await b.swarm(
          msg.text || msg.query || "",
          normalizeAttachments(msg.attachments),
          { workflow: msg.workflow },
        );
      } else if (msg.type === "fork") {
        const result = await b.forkSession(msg.text || msg.directive || "");
        ws.send(JSON.stringify({ type: "fork_result", ...result }));
      } else if (msg.type === "rewind") {
        const result = await b.rewindTurn(msg.dropUserIndex);
        ws.send(JSON.stringify({ type: "rewind_ack", ...result }));
      } else if (msg.type === "skill_end") {
        await b.endSkill();
      } else if (msg.type === "reset") {
        await b.reset();
      } else if (msg.type === "cancel" || msg.type === "stop") {
        await b.cancelTurn();
      } else if (msg.type === "reconnect") {
        await b.reconnect();
      } else if (msg.type === "disconnect" || msg.type === "quit") {
        await b.disconnect();
      } else if (msg.type === "ping") {
        ws.send(JSON.stringify({ type: "pong" }));
      } else if (msg.type === "permission_response") {
        const ok = b.resolveBrowserPermission(
          msg.id,
          msg.optionId || (msg.allow ? "allow-once" : "reject-once"),
        );
        ws.send(
          JSON.stringify({
            type: "permission_ack",
            id: msg.id,
            ok,
          }),
        );
      }
    } catch (err) {
      ws.send(
        JSON.stringify({
          type: "error",
          message: err instanceof Error ? err.message : String(err),
        }),
      );
    }
  });

  ws.on("close", () => b.removeClient(ws));
});

// Impressum, Datenschutz, Nutzungsbedingungen: ohne Anmeldung erreichbar (keine /api-Pfade,
// also vom Web-Tor ausgenommen). Name/Anschrift aus ~/.glyph-ui/legal.json.
app.get(["/impressum", "/datenschutz", "/nutzungsbedingungen"], async (req, res, next) => {
  try {
    const legal = await readLegal(LEGAL_FILE);
    const html =
      req.path === "/impressum"
        ? renderImpressum(legal)
        : req.path === "/datenschutz"
          ? renderDatenschutz(legal)
          : renderNutzungsbedingungen(legal);
    res.setHeader("Cache-Control", "no-store");
    res.type("html").send(html);
  } catch (err) {
    next(err);
  }
});

// Static UI after all API routes (POST /api/* must not be swallowed).
// index: false — SPA HTML goes through sendIndexHtml so the WS token is injected.
app.use(express.static(path.join(ROOT, "client/dist"), { index: false }));
// Repo-Doku statisch ausliefern (z. B. docs/glyph-profile-diagrams.html) für die Buch-Taste.
app.use("/docs", express.static(path.join(ROOT, "docs"), { index: false }));
// SPA fallback for client-side routes (GET only)
app.get(/.*/, (req, res, next) => {
  const p = normalizeRequestPath(req.path);
  if (p.startsWith("/api") || p.startsWith("/ws")) return next();
  // Fehlende Teile eines alten Builds: ehrliches 404 statt der Startseite.
  if (p.startsWith("/assets/")) return next();
  sendIndexHtml(req, res).catch((err) => next(err));
});

// Listen first so Dock / health checks work even while the agent is connecting.
httpServer.on("error", (err) => {
  if (err && err.code === "EADDRINUSE") {
    console.error(
      `Port ${HOST}:${PORT} already in use — stop the other process or change PORT.`,
    );
    process.exit(1);
  }
  console.error("HTTP server error:", err);
  process.exit(1);
});

httpServer.listen(PORT, HOST, () => {
  console.log(
    `Glyph bridge → http://${HOST === "127.0.0.1" ? "localhost" : HOST}:${PORT}`,
  );
  console.log(
    `Build              → ${glyphBuildLabel(GLYPH_BUILD) || `#${GLYPH_BUILD}`} · v${GLYPH_VERSION}`,
  );
  console.log(
    `WebSocket          → ws://${HOST === "127.0.0.1" ? "localhost" : HOST}:${PORT}/ws`,
  );
  console.log(`Working directory  → ${WORK_CWD}`);
  console.log(`Uploads            → ${UPLOAD_DIR}`);
  console.log(`Grok connected     → ${seats.get("desk").connected}`);

  // Re-push OpenRouter models from bindings if agent is up but drifted
  // (agent restart loses hot-apply; bindings.json is source of truth).
  void syncModelsIfMismatch({
    stateDir: STATE_DIR,
    env: process.env,
  })
    .then((r) => {
      if (r?.applied) console.log("Models sync         → applied to glyph-agent");
      else if (r?.reason === "in_sync") console.log("Models sync         → in sync");
      else if (r?.reason === "agent_down")
        console.log("Models sync         → agent offline (apply on connect)");
    })
    .catch(() => {});

  // Ein Engine-Neustart verliert das Hot-Apply: die Engine fällt auf ihre
  // .env-Defaults zurueck (z. B. ein anderes Modell). Deshalb regelmaessig
  // gegen bindings.json pruefen — bindings.json ist die Wahrheit.
  const modelSyncTimer = setInterval(() => {
    void syncModelsIfMismatch({ stateDir: STATE_DIR, env: process.env }).catch(
      () => {},
    );
  }, 60 * 1000);
  if (typeof modelSyncTimer.unref === "function") modelSyncTimer.unref();

  // Ensure upload dir exists so the first attachment does not race mkdir.
  const logUploadCleanup = (r) => {
    if (r?.removed > 0) {
      console.log(
        `Uploads cleanup     → removed ${r.removed} file(s), freed ${r.freedBytes} B`,
      );
    }
  };
  ensureUploadDir()
    .then(() => cleanupUploads())
    .then(logUploadCleanup)
    .catch((err) => {
      console.error("Could not create/cleanup upload dir:", err);
    });

  // LaunchAgent KeepAlive can keep this process up for weeks — re-sweep hourly
  // so the 24h maxAge actually applies without a reboot. unref: don't block exit.
  const uploadCleanupTimer = setInterval(() => {
    void cleanupUploads()
      .then(logUploadCleanup)
      .catch((err) => console.error("Uploads cleanup failed:", err));
  }, 60 * 60 * 1000);
  if (typeof uploadCleanupTimer.unref === "function") {
    uploadCleanupTimer.unref();
  }

  // Obsidian-Sync-Auslöser (Arbeits-PC → Mac) parallel zum 18:00-Job.
  startHseqTriggerWatcher();

  // Connect ACP agent after the UI is already reachable.
  seats.get("desk").start().catch((err) => {
    console.error("Failed to start Grok bridge:", err);
    console.error(
      "Is `grok` on PATH and authenticated? Try: grok doctor / grok login",
    );
  });
});

async function shutdown() {
  await Promise.all(seats.all().map((b) => b.stop()));
  httpServer.close();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
