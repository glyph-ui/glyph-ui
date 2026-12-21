/**
 * SourceViewer — zitierte Quelle im Seitenfenster (Vault-PDF/Notiz oder Web).
 *
 * PDF: Seiten + Begriffsuche (Textlayer via pdfjs). Web: iframe oder
 * Textansicht. Vault: Fundort mit Ordnersuche. Chat bleibt, Esc/×.
 *
 * Breites Fenster: geteilte Ansicht — Chat links, Quelle rechts (Start 60 %),
 * der Trenner lässt sich ziehen oder mit ←/→ verschieben. Schmal: Vollbild
 * mit „Chat“ zurück. Aufbau nach dem Figma-Entwurf: Trefferkarten links,
 * Werkzeugzeile, Lesebereich mit Papierblatt, Fußzeile mit Zoom.
 *
 * Copyright (c) 2026 Alexander Hubert · SPDX-License-Identifier: MIT
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { pauseSelection } from "../utils/pauseSelection.js";
import "../sourcePane.css";
import { SideDrawer } from "./SideDrawer.jsx";
import { MarkdownBody } from "./MarkdownBody.jsx";
import {
  IconChevronLeft,
  IconChevronRight,
  IconCheck,
  IconClose,
  IconCollapse,
  IconDocument,
  IconDownload,
  IconExpand,
  IconFolder,
  IconGlobe,
  IconSearch,
  IconSplit,
} from "./icons.jsx";
import {
  obsidianUrl,
  shortLinkLabel,
  sourceFileUrl,
  sourceFolder,
  sourceKey,
  sourceKind,
  sourceKindLabel,
  sourceTitle,
  sourceVault,
} from "../utils/sourceLinks.js";
import { findInPages, findMatchOffsets, snippetAround } from "../utils/sourceFind.js";
import { extractPdfPages } from "../utils/pdfText.js";
import { openWebUrl } from "../utils/sourceOpen.js";
import { PdfSheet, readPdfPages } from "./PdfSheet.jsx";

function SourceFindBar({ query, onQuery, hits, index, onIndex, disabled, emptyHint }) {
  const n = hits.length;
  const label = !query.trim()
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
        placeholder="Im Dokument suchen"
        aria-label="Im Dokument suchen"
        autoComplete="off"
        enterKeyHint="search"
      />
      <span className="source-find-count" aria-live="polite">
        {label}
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

/** Ab dieser Breite teilt sich das Fenster; darunter liegt die Quelle darüber. */
const SPLIT_QUERY = "(min-width: 900px)";
const PCT_MIN = 30;
const PCT_MAX = 80;
const PCT_START = 60;
const clampPct = (n) => Math.round(Math.min(Math.max(n, PCT_MIN), PCT_MAX));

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

/** Ab dieser Fensterbreite stehen die Treffer als Spalte neben dem Dokument, */
const ROOMY_W = 620;
/** ab dieser als Kartenreihe darüber. Schmaler (Telefon): nur über das Symbol im Kopf. */
const STRIP_W = 440;

/** Zweite Zeile einer Trefferkarte: Herausgeber (Web) bzw. Ordner (Vault). */
function sourceOrigin(f) {
  if (sourceKind(f) === "web") {
    try {
      return new URL(f.url || f.path).hostname.replace(/^www\./, "");
    } catch {
      return "";
    }
  }
  return sourceFolder(f).split("/").pop() || sourceVault(f);
}

/** Trefferliste links: Karten, bei gemischten Quellen mit Filter. */
function SourceList({ picks, current, onPick }) {
  const [scope, setScope] = useState("all");
  const listRef = useRef(null);
  useEffect(() => {
    listRef.current
      ?.querySelector(".source-card.is-on")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [current]);
  const nWeb = picks.filter((f) => sourceKind(f) === "web").length;
  const mixed = nWeb > 0 && nWeb < picks.length;
  const shown = !mixed || scope === "all"
    ? picks
    : picks.filter((f) => (sourceKind(f) === "web") === (scope === "web"));
  return (
    <aside className="source-aside" aria-label="Quellen">
      {mixed ? (
        <div className="source-scopes" role="group" aria-label="Quellentyp">
          {[
            ["all", "Alle"],
            ["web", "Web"],
            ["vault", "Vault"],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={scope === id ? "is-on" : ""}
              aria-pressed={scope === id}
              onClick={() => setScope(id)}
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}
      <ul className="source-cards" ref={listRef}>
        {shown.map((f) => {
          const k = sourceKind(f);
          const on = sourceKey(f) === current;
          return (
            <li key={sourceKey(f)}>
              <button
                type="button"
                className={`source-card${on ? " is-on" : ""}`}
                aria-current={on ? "true" : undefined}
                onClick={() => onPick(f)}
                title={String(f.url || f.path || "")}
              >
                <span className="source-card-kind">
                  {k === "web" ? <IconGlobe size={14} /> : <IconDocument size={14} />}
                  {KIND_NAME[k] || sourceKindLabel(k)}
                </span>
                <span className="source-card-title">{sourceTitle(f) || sourceOrigin(f)}</span>
                <span className="source-card-origin">{sourceOrigin(f)}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}

const KIND_NAME = { web: "Web", md: "Notiz", text: "Text", docx: "Word", xlsx: "Excel", pptx: "PowerPoint" };

function SourceViewer({
  file,
  open,
  onClose,
  side = "right",
  mode = "overlay",
  list = [],
  onPick,
  onSearchFolder,
  /** Nur am Mac: Dort liegen die Vaults, und dort öffnet sich Obsidian. */
  inObsidian = false,
}) {
  const split = useSplitWidth();
  /** Trefferspalte: null = automatisch (offen, wenn genug Platz ist). */
  const [listOpen, setListOpen] = useState(null);
  const [shell, setShell] = useState(null);
  const [shellW, setShellW] = useState(0);
  const roomy = shellW >= ROOMY_W;
  const strip = !roomy && shellW >= STRIP_W;
  // Neue Antwort: Übersicht wieder zeigen, auch wenn sie zuvor zugeklappt war.
  useEffect(() => setListOpen(null), [list]);
  useEffect(() => {
    if (!shell) return undefined;
    const measure = () => setShellW(shell.offsetWidth);
    measure();
    if (typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(shell);
    return () => ro.disconnect();
  }, [shell]);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [pdfPages, setPdfPages] = useState(null);
  const [pdfErr, setPdfErr] = useState("");
  const [webPage, setWebPage] = useState(null);
  const [webErr, setWebErr] = useState("");
  const [textAnsicht, setTextAnsicht] = useState(false);
  const [webReload, setWebReload] = useState(0);
  const [query, setQuery] = useState("");
  const [hitIndex, setHitIndex] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [saveErr, setSaveErr] = useState("");
  const [saved, setSaved] = useState(false);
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
  // Anteil der Quelle an der Fensterbreite (Prozent), wie zuletzt gezogen.
  const [pct, setPct] = useState(() => {
    try {
      const n = Number(sessionStorage.getItem("glyph-source-pct"));
      return n >= PCT_MIN && n <= PCT_MAX ? n : PCT_START;
    } catch {
      return PCT_START;
    }
  });
  const textRef = useRef(null);

  const kind = sourceKind(file);
  const isWeb = kind === "web";
  // Office-/Textdateien: der Agent extrahiert den Text (docx/xlsx/pptx/txt).
  const isDoc = kind === "docx" || kind === "xlsx" || kind === "pptx" || kind === "text";
  const path = String(file?.path || "");
  const url = String(file?.url || (isWeb ? path : ""));
  const fileUrl = path && !isWeb ? sourceFileUrl(path) : "";
  // Web-PDF: im <iframe> bliebe es weiß, deshalb wie ein Vault-PDF zeigen.
  const isWebPdf = isWeb && Boolean(webPage?.pdf);
  const isPdf = kind === "pdf" || isWebPdf;
  const pdfUrl = isWebPdf ? `/api/web/pdf?url=${encodeURIComponent(url)}` : isPdf ? fileUrl : "";
  /** Adresse endet auf .pdf: nicht erst ein leeres <iframe> zeigen. */
  const pdfByName = isWeb && /\.pdf(?:[?#]|$)/i.test(url);

  useEffect(() => {
    setText("");
    setError("");
    setPdfPages(null);
    setPdfErr("");
    setWebPage(null);
    setWebErr("");
    setTextAnsicht(false);
    setQuery("");
    setHitIndex(0);
    setZoom(100);
    setSaveErr("");
    setSaved(false);
  }, [open, path, url, fileUrl]);

  // Web: verbietet die Seite die Einbettung (X-Frame-Options / frame-ancestors),
  // zeigt der Browser im <iframe> nur den Block-Kreis — dann greift die
  // Textansicht (derselbe Abruf nennt Text und Einbettbarkeit).
  useEffect(() => {
    if (!open || !isWeb || !url) return undefined;
    let alive = true;
    fetch(`/api/web/page?url=${encodeURIComponent(url)}`)
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!alive) return;
        if (!r.ok || j?.ok === false) {
          setWebErr(j?.error || `Seite nicht prüfbar (HTTP ${r.status})`);
          return;
        }
        setWebPage(j);
      })
      .catch((e) => {
        if (alive) setWebErr(e?.message || String(e));
      });
    return () => {
      alive = false;
    };
  }, [open, isWeb, url, webReload]);

  const webBlocked = Boolean(webPage && webPage.embeddable === false);
  const showText = !isWebPdf && (webBlocked || textAnsicht || pdfByName);

  useEffect(() => {
    if (!open || !path || isPdf || isWeb) return undefined;
    let alive = true;
    const url = isDoc ? `${fileUrl}&format=text` : fileUrl;
    fetch(url)
      .then(async (r) => {
        if (r.ok) {
          if (!isDoc) return r.text();
          const j = await r.json().catch(() => ({}));
          if (j?.ok === false) throw new Error(j.error || "Text nicht extrahierbar");
          return String(j?.text || "");
        }
        const j = await r.json().catch(() => ({}));
        throw new Error(j.error || `Datei nicht ladbar (HTTP ${r.status})`);
      })
      .then((t) => {
        if (alive) setText(t);
      })
      .catch((e) => {
        if (alive) setError(String(e?.message || e));
      });
    return () => {
      alive = false;
    };
  }, [open, path, isPdf, isWeb, isDoc, fileUrl]);

  useEffect(() => {
    if (!open || !isPdf || !pdfUrl) return undefined;
    let alive = true;
    (isWebPdf ? readPdfPages(pdfUrl) : extractPdfPages(pdfUrl))
      .then((pages) => {
        if (alive) setPdfPages(pages);
      })
      .catch((e) => {
        if (alive) setPdfErr(String(e?.message || e));
      });
    return () => {
      alive = false;
    };
  }, [open, isPdf, isWebPdf, pdfUrl]);

  const pdfHits = useMemo(
    () => (isPdf && pdfPages ? findInPages(pdfPages, query) : []),
    [isPdf, pdfPages, query],
  );
  const mdHits = useMemo(
    () => (!isPdf && !isWeb ? findMatchOffsets(text, query) : []),
    [isPdf, isWeb, text, query],
  );
  const hits = isPdf ? pdfHits : mdHits;
  const pdfNoText =
    isPdf && Array.isArray(pdfPages) && pdfPages.every((p) => !p.text);

  useEffect(() => {
    setHitIndex(0);
  }, [query, path, url]);

  const pdfFocus = isPdf && pdfHits.length
    ? pdfHits[Math.min(hitIndex, pdfHits.length - 1)]?.page || 0
    : 0;

  useEffect(() => {
    if (isPdf || isWeb || !query.trim() || !mdHits.length || !textRef.current) return;
    const marks = textRef.current.querySelectorAll("mark.source-mark");
    const el = marks[Math.min(hitIndex, marks.length - 1)];
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [isPdf, isWeb, query, hitIndex, mdHits.length, text]);

  const vault = sourceVault(file);
  const obsidian = inObsidian && !isWeb ? obsidianUrl(file) : "";
  const folder = !isWeb ? sourceFolder(file) : "";
  const place =
    !isWeb && (vault || folder) ? (
      <>
        <IconFolder size={15} />
        <span className="source-place-path" title={[vault, folder].filter(Boolean).join("/")}>
          {[vault, ...folder.split("/")].filter(Boolean).join(" / ")}
        </span>
      </>
    ) : null;
  const current = sourceKey(file);
  const picks = Array.isArray(list) ? list.filter((f) => sourceKey(f)) : [];
  const hasList = picks.length > 1;
  const showList = hasList && (listOpen ?? (roomy || strip));
  const pages = isPdf && Array.isArray(pdfPages) ? pdfPages.length : 0;
  const chip = [
    isWebPdf ? "PDF" : KIND_NAME[kind] || sourceKindLabel(kind),
    isWeb && !isWebPdf ? (showText ? "Textansicht" : "") : pages ? `${pages} ${pages === 1 ? "Seite" : "Seiten"}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  // Eingebettete Webseiten lassen sich von außen nicht vergrößern.
  const canZoom = !isWeb || isWebPdf || showText;
  const [zoomMin, zoomMax] = isPdf ? [50, 250] : [75, 200];
  const paperStyle = { fontSize: `${zoom / 100}em` };
  const footNote = isWebPdf
    ? sourceOrigin(file)
    : isWeb
      ? webBlocked
        ? "Die Seite erlaubt keine Einbettung — hier als Text."
        : showText
          ? "Nur Text. Die ganze Seite zeigt „Website öffnen“."
          : webErr
            ? "Seite nicht prüfbar. Bleibt sie leer: „Textansicht“."
            : "Bleibt die Seite leer: „Textansicht“."
      : path.split("/").pop() || "";

  const pick = (f) => {
    onPick?.(f);
    if (!roomy && !strip) setListOpen(false);
  };
  const searchFolder = () => {
    setMaxW(false);
    if (!split) onClose?.();
    onSearchFolder?.(`/${[vault, folder].filter(Boolean).join("/")}`);
  };
  const title = sourceTitle(file) || shortLinkLabel(url) || "Quelle";
  const canFind = !isWeb || isWebPdf;
  const saveUrl = isWebPdf ? pdfUrl : fileUrl;
  const pdfLoading = isPdf && pdfPages === null && !pdfErr;
  const findDisabled = isPdf && (pdfNoText || pdfErr || pdfLoading);

  // Herunterladen für beide Vault-Arten über denselben Proxy-URL: PDF als
  // Blob-Download (application/pdf), Notiz als Textdatei. `a.download` regelt
  // den Dateinamen; der Browser legt die Datei in den Downloads-Ordner.
  const saveSource = useCallback(async () => {
    if (!saveUrl) return;
    setSaveErr("");
    setSaved(false);
    try {
      const r = await fetch(saveUrl);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const blob = await r.blob();
      const file = isWebPdf ? path.split(/[?#]/)[0] : path;
      let name = file.split(/[/\\]/).pop() || "dokument";
      const lower = name.toLowerCase();
      if (isPdf && !lower.endsWith(".pdf")) name = `${name}.pdf`;
      if (!isPdf && !lower.endsWith(".md")) name = `${name}.md`;
      const href = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = href;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(href);
      setSaved(true);
      window.setTimeout(() => setSaved(false), 2400);
    } catch {
      setSaveErr("Herunterladen fehlgeschlagen");
    }
  }, [saveUrl, isPdf, isWebPdf, path]);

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
      let last = null;
      const onMove = (ev) => {
        // Erst echtes Ziehen verlässt die volle Breite (Doppelklick nicht).
        setMaxW(false);
        last = clampPct(((window.innerWidth - ev.clientX) / window.innerWidth) * 100);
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
    [keepPct],
  );

  // Tastatur am Trenner: ← Quelle breiter, → schmaler, Enter = volle Breite.
  const onResizeKey = useCallback(
    (e) => {
      const step = e.shiftKey ? 10 : 5;
      let next = null;
      if (e.key === "ArrowLeft") next = pct + step;
      else if (e.key === "ArrowRight") next = pct - step;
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
    [pct, keepPct],
  );

  // Fundstellen im Dokument, PDF mit Seitenzahl.
  const passages = !query.trim()
    ? []
    : isPdf
      ? pdfHits.slice(0, 16).map((h, i) => ({ i, label: `S. ${h.page} · ${h.snippet}` }))
      : mdHits.slice(0, 12).map((m, i) => ({ i, label: snippetAround(text, m.start, m.end) }));

  return (
    <SideDrawer
      open={open}
      onClose={onClose}
      title={title}
      kicker="Glyph / Recherche"
      side={side}
      mode={mode}
      className={`source-viewer source-viewer--sized${maxW ? " source-viewer--wide" : ""}${
        split ? " is-split" : ""
      }`}
      ariaLabel="Quelldatei"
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
        hasList ? (
          <button
            type="button"
            className="source-pill"
            aria-expanded={showList}
            aria-label={`Quellen dieser Antwort (${picks.length})`}
            onClick={() => setListOpen(!showList)}
            title={showList ? "Übersicht ausblenden" : "Übersicht der Quellen einblenden"}
          >
            <IconSplit size={18} side="left" />
            <span className="source-pill-n">{picks.length}</span>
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
            aria-label={split ? "Quelle schließen" : "Fenster schließen"}
            title={split ? "Quelle schließen (Esc) — Chat wieder volle Breite" : "Fenster schließen (Esc)"}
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
        {showList ? <SourceList picks={picks} current={current} onPick={pick} /> : null}
        <div className="source-doc">
          <div className="source-bar">
            <div className="source-bar-row">
              <span className="source-badge">
                {isWeb ? <IconGlobe size={14} /> : <IconDocument size={14} />}
                {chip}
              </span>
              <div className="source-bar-actions">
                {isWeb && !webBlocked && !isWebPdf && !pdfByName ? (
                  <button
                    type="button"
                    className="source-btn"
                    aria-pressed={showText}
                    onClick={() => {
                      setTextAnsicht((v) => !v);
                      if (!webPage) setWebReload((n) => n + 1);
                    }}
                  >
                    {showText ? <IconExpand size={15} /> : <IconDocument size={15} />}
                    <span>{showText ? "Webseite" : "Textansicht"}</span>
                  </button>
                ) : null}
                {isWeb && url ? (
                  <button
                    type="button"
                    className={`source-btn${isWebPdf ? "" : " is-main"}`}
                    onClick={() => openWebUrl(url)}
                  >
                    <IconGlobe size={15} />
                    <span>Website öffnen</span>
                  </button>
                ) : null}
                {obsidian ? (
                  <a className="source-btn" href={obsidian} title="Datei in Obsidian öffnen">
                    <span>Obsidian</span>
                  </a>
                ) : null}
                {!isWeb || isWebPdf ? (
                  <button
                    type="button"
                    className="source-btn is-main"
                    onClick={saveSource}
                    title="In den Downloads-Ordner"
                  >
                    {saved ? <IconCheck size={15} /> : <IconDownload size={15} />}
                    <span>{saved ? "Gespeichert" : "Herunterladen"}</span>
                  </button>
                ) : null}
              </div>
            </div>
            {canFind ? (
              <SourceFindBar
                query={query}
                onQuery={setQuery}
                hits={hits}
                index={hitIndex}
                onIndex={setHitIndex}
                disabled={findDisabled}
                emptyHint={
                  pdfLoading ? "lädt …" : pdfErr ? "Text nicht lesbar" : pdfNoText ? "Scan — kein Text" : ""
                }
              />
            ) : null}
            {saveErr ? <p className="source-error">{saveErr}</p> : null}
          </div>

          {place && onSearchFolder ? (
            <details className="source-place">
              <summary>{place}</summary>
              <div className="source-place-actions">
                <button type="button" className="source-btn" onClick={searchFolder}>
                  <IconSearch size={15} />
                  <span>Im Ordner suchen</span>
                </button>
              </div>
            </details>
          ) : place ? (
            <div className="source-place source-place--plain">{place}</div>
          ) : null}

          {isPdf ? (
            <PdfSheet url={pdfUrl} zoom={zoom} focusPage={pdfFocus} />
          ) : isWeb && !showText ? (
            <iframe
              className="source-frame"
              src={url}
              title={title}
              sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
              referrerPolicy="no-referrer"
            />
          ) : (
            <div className="source-read" ref={textRef} tabIndex={0} role="region" aria-label="Lesebereich">
              <article className="source-paper" style={paperStyle}>
                <p className="source-paper-origin">
                  {isWeb ? <IconGlobe size={15} /> : <IconDocument size={15} />}
                  {isWeb ? sourceOrigin({ kind: "web", url: webPage?.url || url }) : vault || "Vault"}
                </p>
                <h3 className="source-paper-title">{title}</h3>
                <div className="source-paper-text">
                  {isWeb ? (
                    webPage?.text ? (
                      webPage.text.split(/\n{2,}/).map((para, i) => (
                        <p className="source-web-p" key={`p${i}`}>
                          {para}
                        </p>
                      ))
                    ) : (
                      <p>{webErr ? `Kein Text ladbar — ${webErr}.` : "Lädt …"}</p>
                    )
                  ) : error ? (
                    <p>{error}</p>
                  ) : (
                    <MarkdownBody text={text || "lädt …"} highlight={query} />
                  )}
                </div>
              </article>
            </div>
          )}

          {passages.length > 1 ? (
            <details className="source-passages">
              <summary>
                Fundstellen <span className="source-pill-n">{hits.length}</span>
              </summary>
              <ol>
                {passages.map((h) => (
                  <li key={h.i}>
                    <button
                      type="button"
                      className={h.i === hitIndex ? "is-on" : ""}
                      onClick={() => setHitIndex(h.i)}
                    >
                      {h.label}
                    </button>
                  </li>
                ))}
              </ol>
            </details>
          ) : null}

          <footer className="source-foot">
            <span className="source-foot-note" title={footNote}>
              {footNote}
            </span>
            {canZoom ? (
              <div className="source-zoom" role="group" aria-label="Größe">
                <button
                  type="button"
                  disabled={zoom <= zoomMin}
                  onClick={() => setZoom((z) => Math.max(zoomMin, z - 25))}
                  aria-label="Kleiner"
                >
                  −
                </button>
                <button
                  type="button"
                  className="source-zoom-n"
                  onClick={() => setZoom(100)}
                  aria-label={`${zoom} Prozent, zurücksetzen`}
                  title="Auf 100 % zurücksetzen"
                >
                  {zoom} %
                </button>
                <button
                  type="button"
                  disabled={zoom >= zoomMax}
                  onClick={() => setZoom((z) => Math.min(zoomMax, z + 25))}
                  aria-label="Größer"
                >
                  +
                </button>
              </div>
            ) : null}
          </footer>
        </div>
      </div>
    </SideDrawer>
  );
}

export { SourceViewer };
