/**
 * Password gate for the public Web-Fläche (glyph-ui.com).
 * Copyright (c) 2026 Alexander Hubert
 * SPDX-License-Identifier: MIT
 */

import { useEffect, useRef, useState } from "react";
import {
  APP_CREDIT,
  CONTACT_EMAIL,
  TERMS_VERSION,
  rememberTerms,
  termsRemembered,
} from "../utils/credit.js";

export function WebGate({ onUnlocked, hint }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [capsOn, setCapsOn] = useState(false);
  // Einmal pro Browser und Fassung zustimmen; neue Fassung → wieder fragen.
  const [remembered] = useState(() => termsRemembered());
  const [accepted, setAccepted] = useState(remembered);
  const inputRef = useRef(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  function syncCaps(e) {
    try {
      setCapsOn(Boolean(e.getModifierState?.("CapsLock")));
    } catch {
      /* ignore */
    }
  }

  async function submit(e) {
    e.preventDefault();
    if (busy || !accepted) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/web-gate", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, terms: accepted ? TERMS_VERSION : "" }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.ok) {
        setError(json?.error || "Passwort falsch");
        setBusy(false);
        requestAnimationFrame(() => {
          inputRef.current?.focus();
          inputRef.current?.select?.();
        });
        return;
      }
      rememberTerms();
      onUnlocked?.();
      // Nach dem Login hart neu laden: die Seite VOR dem Tor lief mit altem
      // Bundle und ohne WS-Token — Search-Modus und „Im Vault
      // suchen" erschienen erst nach einem manuellen Refresh. Der Reload
      // liefert frisches index.html (mit Token) und den vollen Zustand.
      window.location.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Netzwerkfehler");
      setBusy(false);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }

  return (
    <main className="web-gate">
      <form className="web-gate-card" onSubmit={(e) => void submit(e)}>
        <h1 className="web-gate-logo">
          <span className="sr-only">Glyph</span>
          <img
            src="/wordmark-negativ.png"
            alt=""
            aria-hidden="true"
            className="web-gate-wordmark web-gate-wordmark--dark"
          />
          <img
            src="/wordmark-hell.png"
            alt=""
            aria-hidden="true"
            className="web-gate-wordmark web-gate-wordmark--light"
          />
        </h1>
        <p className="web-gate-kicker">
          {/* Punkt hängt links außerhalb: der Schriftzug selbst steht mittig. */}
          <span className="web-gate-kicker-text">
            <span className="web-gate-kicker-dot" aria-hidden="true">•</span>
            glyph-ui.com
          </span>
        </p>
        <div className="web-gate-divider" aria-hidden="true" />
        {/* Anmeldebereich mit feiner Goldkante (Design-Runde 2026-12-19). */}
        <div className="web-gate-panel">
        <h2 className="web-gate-title">Arbeitsbereich öffnen</h2>
        {hint ? <p className="web-gate-copy">{hint}</p> : null}
        <label className="web-gate-label web-gate-field">
          <span className="sr-only">Passwort</span>
          <svg
            className="web-gate-lock"
            aria-hidden="true"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M7 10V7a5 5 0 0 1 10 0v3M6 10h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2Zm6 4v3" />
          </svg>
          <input
            ref={inputRef}
            type="password"
            name="password"
            autoComplete="current-password"
            autoFocus
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (error) setError("");
            }}
            onKeyDown={syncCaps}
            onKeyUp={syncCaps}
            placeholder="Passwort"
            className={`web-gate-input${error ? " web-gate-input--error" : ""}`}
            aria-invalid={Boolean(error)}
            aria-describedby={
              error || capsOn ? "web-gate-field-hint" : undefined
            }
          />
        </label>
        {capsOn ? (
          <p id="web-gate-field-hint" className="web-gate-caps" role="status">
            Feststelltaste ist an
          </p>
        ) : null}
        {error ? (
          <p
            id={capsOn ? "web-gate-error" : "web-gate-field-hint"}
            className="web-gate-error"
            role="alert"
          >
            {error}
          </p>
        ) : null}
        {remembered ? (
          <p className="web-gate-terms web-gate-terms--done">
            Sie haben den{" "}
            <a href="/nutzungsbedingungen" target="_blank" rel="noopener">
              Nutzungsbedingungen
            </a>{" "}
            bereits zugestimmt.
          </p>
        ) : (
          <label className="web-gate-terms">
            <input
              type="checkbox"
              checked={accepted}
              onChange={(e) => {
                setAccepted(e.target.checked);
                if (error) setError("");
              }}
            />
            <span>
              Ich stimme den{" "}
              <a href="/nutzungsbedingungen" target="_blank" rel="noopener">
                Nutzungsbedingungen
              </a>{" "}
              zu und habe den{" "}
              <a href="/datenschutz" target="_blank" rel="noopener">
                Datenschutzhinweis
              </a>{" "}
              gelesen.
            </span>
          </label>
        )}
        <button
          type="submit"
          className="web-gate-submit"
          disabled={busy || !password || !accepted}
        >
          {busy ? (
            <img src="/glyph-quill-writing.svg" alt="" className="web-gate-spinner" />
          ) : (
            "Öffnen"
          )}
        </button>
        </div>
      </form>
      <p className="web-gate-foot">Zugang nur für berechtigte Personen</p>
      <p className="web-gate-foot web-gate-credit">
        {APP_CREDIT} ·{" "}
        <a className="web-gate-contact" href={`mailto:${CONTACT_EMAIL}`}>
          {CONTACT_EMAIL}
        </a>
      </p>
      {/* Nutzungsbedingungen und Datenschutz stehen schon im Zustimmungstext. */}
      <p className="web-gate-foot web-gate-legal">
        <a className="web-gate-contact" href="/impressum">
          Impressum
        </a>
      </p>
    </main>
  );
}
