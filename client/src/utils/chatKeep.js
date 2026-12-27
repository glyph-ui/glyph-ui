/**
 * Chat über ein Neuladen der Seite behalten (nur Admin-Fläche).
 * Der Server nennt je Agent-Sitzung einen Schlüssel. Nur wenn er noch passt,
 * kennt der Agent den Verlauf auch — sonst wird die Ablage verworfen.
 * Liegt in sessionStorage: endet mit dem Tab.
 * Copyright (c) 2026 Alexander Hubert — All Rights Reserved
 */
const SLOT = "glyph-chat";
const MAX_CHARS = 3_000_000;

function defaultStore() {
  try {
    return globalThis.sessionStorage || null;
  } catch {
    return null;
  }
}

/** Vorschaubilder (Data-URLs) sprengen die Ablage. */
const slim = (_k, v) => (typeof v === "string" && /^(?:data|blob):/.test(v) ? undefined : v);

export function clearChat(store = defaultStore()) {
  try {
    store?.removeItem(SLOT);
  } catch {
    /* ohne Ablage */
  }
}

export function saveChat(key, messages, store = defaultStore()) {
  if (!key || !store || !Array.isArray(messages) || !messages.length) return false;
  try {
    const raw = JSON.stringify({ key, messages }, slim);
    if (raw.length > MAX_CHARS) {
      clearChat(store);
      return false;
    }
    store.setItem(SLOT, raw);
    return true;
  } catch {
    // Voll: lieber nichts als ein alter Stand.
    clearChat(store);
    return false;
  }
}

/** Verlauf zur laufenden Sitzung; passt der Schlüssel nicht, wird geleert. */
export function loadChat(key, store = defaultStore()) {
  if (!key || !store) return [];
  try {
    const j = JSON.parse(store.getItem(SLOT) || "null");
    if (!j) return [];
    if (j.key !== key || !Array.isArray(j.messages)) {
      clearChat(store);
      return [];
    }
    return j.messages.map((m) => ({ ...m, streaming: false }));
  } catch {
    clearChat(store);
    return [];
  }
}

export function hasKeptChat(store = defaultStore()) {
  try {
    return Boolean(store?.getItem(SLOT));
  } catch {
    return false;
  }
}
