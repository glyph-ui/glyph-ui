/**
 * SplitPane — gemeinsamer Rahmen für Fenster neben dem Chat
 * (Quellen-Fenster, Handbuch): Kopf, Trenner, Übersicht links, Suchzeile, Zoom.
 *
 * Breites Fenster: geteilte Ansicht, der Trenner lässt sich ziehen oder mit
 * den Pfeiltasten verschieben. Schmal: Vollbild mit „Chat“ zurück.
 * Gestaltung in sourcePane.css; die linke Seite ergänzt handbook.css.
 *
 * Copyright (c) 2026 Alexander Hubert · SPDX-License-Identifier: LicenseRef-Proprietary
 */
import { useCallback, useEffect, useState } from "react";
import { pauseSelection } from "../utils/pauseSelection.js";
import "../sourcePane.css";
import { SideDrawer } from "./SideDrawer.jsx";
import {
  IconChevronLeft,
  IconChevronRight,
  IconClose,
  IconCollapse,
  IconExpand,
  IconSplit,
} from "./icons.jsx";

/** Ab dieser Breite teilt sich das Fenster; darunter liegt es über dem Chat. */
const SPLIT_QUERY = "(min-width: 900px)";
const PCT_MIN = 30;
const PCT_MAX = 80;
const PCT_START = 60;
const clampPct = (n) => Math.round(Math.min(Math.max(n, PCT_MIN), PCT_MAX));

/** Ab dieser Fensterbreite steht die Übersicht als Spalte neben dem Dokument, */
const ROOMY_W = 620;
/** ab dieser als Kartenreihe darüber. Schmaler (Telefon): nur über das Symbol im Kopf. */
const STRIP_W = 440;

function useSplitWidth() {
  const [wide, setWide] = useState(
    () => typeof window !== "undefined" && Boolean(window.matchMedia?.(SPLIT_QUERY).matches),
  );
  useEffect(() => {
    const mq = window.matchMedia?.(SPLIT_QUERY);
    if (!mq) return undefined;
    const on = () => setWide(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return wide;
}

/** Breite, volle Breite und Übersicht eines Fensters neben dem Chat. */
function useSplitPane() {
  const split = useSplitWidth();
  /** Übersicht: null = automatisch (offen, wenn genug Platz ist). */
  const [listOpen, setListOpen] = useState(null);
  const [shell, setShell] = useState(null);
  const [shellW, setShellW] = useState(0);
  const roomy = shellW >= ROOMY_W;
  const strip = !roomy && shellW >= STRIP_W;
  useEffect(() => {
    if (!shell) return undefined;
    const measure = () => setShellW(shell.offsetWidth);
    measure();
    if (typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(shell);
    return () => ro.disconnect();
  }, [shell]);
  const [maxW, setMaxW] = useState(() => {
    try {
      if (typeof window !== "undefined" && window.matchMedia("(max-width: 720px)").matches) {
        return false;
      }
      return sessionStorage.getItem("glyph-source-max") === "1";
    } catch {
      return false;
    }
  });
  // Anteil an der Fensterbreite (Prozent), wie zuletzt gezogen.
  const [pct, setPct] = useState(() => {
    try {
      const n = Number(sessionStorage.getItem("glyph-source-pct"));
      return n >= PCT_MIN && n <= PCT_MAX ? n : PCT_START;
    } catch {
      return PCT_START;
    }
  });
  /** Nach der Auswahl einer Karte: am Telefon verdeckt die Übersicht das Dokument. */
  const closeListIfNarrow = () => {
    if (!roomy && !strip) setListOpen(false);
  };
  return {
    split,
    roomy,
    strip,
    setShell,
    showList: listOpen ?? (roomy || strip),
    setListOpen,
    closeListIfNarrow,
    maxW,
    setMaxW,
    pct,
    setPct,
  };
}

/**
 * @param {object} props
 * @param {ReturnType<typeof useSplitPane>} props.pane
 * @param {"left"|"right"} [props.side]  Seite des Fensters; der Trenner liegt am Chat
 * @param {string} props.noun  Wort für „… schließen“ (Quelle, Handbuch)
 * @param {{ count: number, label: string, what: string } | null} [props.list]
 * @param {import("react").ReactNode} [props.aside]  Übersicht (Karten)
 */
function SplitPane({
  pane,
  open,
  onClose,
  title,
  kicker,
  ariaLabel,
  noun,
  side = "right",
  mode = "overlay",
  className = "",
  list = null,
  aside = null,
  children,
}) {
  const { split, roomy, strip, setShell, showList, setListOpen, maxW, setMaxW, pct, setPct } = pane;
  const left = side === "left";

  const keepPct = useCallback((n) => {
    try {
      sessionStorage.setItem("glyph-source-pct", String(n));
    } catch {
      /* private mode */
    }
  }, []);

  const onResizePointerDown = useCallback(
    (e) => {
      if (e.button !== 0) return;
      // Zeiger festhalten: sonst schluckt eine eingebettete Webseite (iframe)
      // die Bewegung, sobald der Zeiger über sie gerät.
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* ältere Browser */
      }
      pauseSelection("is-resizing");
      const start = left ? e.currentTarget.parentElement.getBoundingClientRect().left : 0;
      let last = null;
      const onMove = (ev) => {
        // Erst echtes Ziehen verlässt die volle Breite (Doppelklick nicht).
        setMaxW(false);
        const px = left ? ev.clientX - start : window.innerWidth - ev.clientX;
        last = clampPct((px / window.innerWidth) * 100);
        setPct(last);
      };
      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
        if (last != null) keepPct(last);
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    },
    [keepPct, left, setMaxW, setPct],
  );

  // Tastatur am Trenner: Pfeil zum Chat = breiter, zurück = schmaler,
  // Enter = volle Breite.
  const onResizeKey = useCallback(
    (e) => {
      const step = e.shiftKey ? 10 : 5;
      let next = null;
      if (e.key === (left ? "ArrowRight" : "ArrowLeft")) next = pct + step;
      else if (e.key === (left ? "ArrowLeft" : "ArrowRight")) next = pct - step;
      else if (e.key === "Home") next = PCT_MAX;
      else if (e.key === "End") next = PCT_MIN;
      else if (e.key === "Enter") {
        e.preventDefault();
        setMaxW((v) => !v);
        return;
      }
      if (next == null) return;
      e.preventDefault();
      setMaxW(false);
      const n = clampPct(next);
      setPct(n);
      keepPct(n);
    },
    [pct, keepPct, left, setMaxW, setPct],
  );

  return (
    <SideDrawer
      open={open}
      onClose={onClose}
      title={title}
      kicker={kicker}
      side={side}
      mode={mode}
      className={`source-viewer source-viewer--sized${maxW ? " source-viewer--wide" : ""}${
        split ? " is-split" : ""
      }${className ? ` ${className}` : ""}`}
      ariaLabel={ariaLabel}
      closeLabel=""
      modeless={split}
      style={{ "--source-pct": `${pct}%` }}
      gutter={
        <div
          className="source-resize"
          role="separator"
          tabIndex={0}
          aria-orientation="vertical"
          aria-valuemin={PCT_MIN}
          aria-valuemax={PCT_MAX}
          aria-valuenow={maxW ? PCT_MAX : pct}
          aria-label="Trenner — ziehen oder mit Pfeiltasten verschieben, Doppelklick für volle Breite"
          title="Ziehen oder ←/→ ändert die Breite · Doppelklick = volle Breite"
          onPointerDown={onResizePointerDown}
          onMouseDown={(e) => e.preventDefault()}
          onKeyDown={onResizeKey}
          onDoubleClick={() => setMaxW((v) => !v)}
        />
      }
      headLead={
        list ? (
          <button
            type="button"
            className="source-pill"
            aria-expanded={showList}
            aria-label={`${list.label} (${list.count})`}
            onClick={() => setListOpen(!showList)}
            title={showList ? "Übersicht ausblenden" : `Übersicht der ${list.what} einblenden`}
          >
            <IconSplit size={18} side="left" />
            <span className="source-pill-n">{list.count}</span>
          </button>
        ) : null
      }
      headExtra={
        <div className="source-open-row">
          <button
            type="button"
            className="source-icon-btn source-max-btn"
            onClick={() => setMaxW((v) => !v)}
            aria-pressed={maxW}
            aria-label={maxW ? "Zurück zur Fensterbreite" : "Volle Breite"}
            title={
              maxW
                ? "Zurück zur Fensterbreite"
                : "Volle Breite (auch: Doppelklick auf die Kante)"
            }
          >
            {maxW ? <IconCollapse size={17} /> : <IconExpand size={17} />}
          </button>
          <button
            type="button"
            className="source-icon-btn source-icon-btn--close"
            onClick={onClose}
            aria-label={split ? `${noun} schließen` : "Fenster schließen"}
            title={split ? `${noun} schließen (Esc) — Chat wieder volle Breite` : "Fenster schließen (Esc)"}
          >
            <IconClose size={17} />
          </button>
          <button type="button" className="source-back" onClick={onClose}>
            <IconChevronLeft size={16} />
            <span>Chat</span>
          </button>
        </div>
      }
    >
      <div className={`source-shell${roomy ? " is-roomy" : strip ? " is-strip" : ""}`} ref={setShell}>
        {list && showList ? aside : null}
        <div className="source-doc">{children}</div>
      </div>
    </SideDrawer>
  );
}

/** Suchzeile mit Trefferzahl und Sprung zum vorigen/nächsten Treffer. */
function PaneFind({ query, onQuery, count, index, onIndex, disabled, emptyHint, label = "Im Dokument suchen" }) {
  const n = count;
  const state = !query.trim()
    ? ""
    : disabled
      ? emptyHint || ""
      : n
        ? `${Math.min(index, n - 1) + 1} / ${n}`
        : "keine Treffer";

  return (
    <form
      className="source-find"
      onSubmit={(e) => {
        e.preventDefault();
        if (n) onIndex((index + 1) % n);
      }}
    >
      <input
        type="search"
        className="source-find-input"
        value={query}
        onChange={(e) => onQuery(e.target.value)}
        placeholder={label}
        aria-label={label}
        autoComplete="off"
        enterKeyHint="search"
      />
      <span className="source-find-count" aria-live="polite">
        {state}
      </span>
      <button
        type="button"
        className="ghost source-find-nav"
        disabled={!n}
        onClick={() => onIndex((index - 1 + n) % n)}
        aria-label="Vorheriger Treffer"
        title="Vorheriger Treffer"
      >
        <IconChevronLeft size={16} />
      </button>
      <button
        type="submit"
        className="ghost source-find-nav"
        disabled={!n}
        onClick={(e) => {
          // Submit-Button: Enter im Feld springt weiter; Klick ebenso.
          e.preventDefault();
          if (n) onIndex((index + 1) % n);
        }}
        aria-label="Nächster Treffer"
        title="Nächster Treffer"
      >
        <IconChevronRight size={16} />
      </button>
    </form>
  );
}

/** Größe des Dokuments in 25-%-Schritten. */
function PaneZoom({ zoom, onZoom, min = 75, max = 200 }) {
  return (
    <div className="source-zoom" role="group" aria-label="Größe">
      <button
        type="button"
        disabled={zoom <= min}
        onClick={() => onZoom((z) => Math.max(min, z - 25))}
        aria-label="Kleiner"
      >
        −
      </button>
      <button
        type="button"
        className="source-zoom-n"
        onClick={() => onZoom(100)}
        aria-label={`${zoom} Prozent, zurücksetzen`}
        title="Auf 100 % zurücksetzen"
      >
        {zoom} %
      </button>
      <button
        type="button"
        disabled={zoom >= max}
        onClick={() => onZoom((z) => Math.min(max, z + 25))}
        aria-label="Größer"
      >
        +
      </button>
    </div>
  );
}

export { PaneFind, PaneZoom, SplitPane, useSplitPane };
