/**
 * Copyright (c) 2026 Alexander Hubert
 * SPDX-License-Identifier: LicenseRef-Proprietary
 */

import { useEffect, useRef, useState } from "react";
import "./WriteCard.css";
import { writeParagraphs as paragraphs } from "../utils/writeCard.js";

/**
 * Write-Ergebnis: Text im Feld mit Kopier-Knopf, darunter Hinweise und
 * anklickbare Folgeaufträge („Kürzer“, „Förmlicher“ …).
 *
 * @param {{
 *   text: string,
 *   notes?: string[],
 *   options?: string[],
 *   onOption?: (label: string) => void,
 *   disabled?: boolean,
 * }} props
 */
export default function WriteCard({ text, notes = [], options = [], onOption, disabled = false }) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef(null);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const copy = async (e) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="write-card">
      <div className="write-card-box">
        <div className="write-card-text" tabIndex={0} aria-label="Formulierter Text">
          {/* Knopf fließt rechts oben mit, der Text läuft darum herum. */}
          <button
            type="button"
            className={`write-card-copy${copied ? " is-copied" : ""}`}
            onClick={copy}
            aria-label="Text kopieren"
          >
            {copied ? "Kopiert" : "Kopieren"}
          </button>
          {paragraphs(text).map((p, i) => (
            <p key={i} className="write-card-p">
              {p}
            </p>
          ))}
        </div>
      </div>
      {notes.length ? (
        <ul className="write-card-notes">
          {notes.map((n, i) => (
            <li key={i}>{n}</li>
          ))}
        </ul>
      ) : null}
      {options.length && onOption ? (
        <div className="write-card-options" role="group" aria-label="Text weiter bearbeiten">
          {options.map((o) => (
            <button
              key={o}
              type="button"
              className="write-card-option"
              disabled={disabled}
              onClick={(e) => {
                e.stopPropagation();
                onOption(o);
              }}
            >
              {o}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
