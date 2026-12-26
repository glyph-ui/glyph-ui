/**
 * SourceViewer — zitierte Quelle im Seitenfenster (Vault-PDF/Notiz oder Web).
 *
 * PDF: Seiten + Begriffsuche (Textlayer via pdfjs). Web: iframe oder
 * Textansicht. Vault: Fundort mit Ordnersuche. Chat bleibt, Esc/×.
 *
 * Rahmen (Kopf, Trenner, Übersicht, Suchzeile, Zoom) aus SplitPane.jsx, den
 * auch das Handbuch nutzt. Aufbau nach dem Figma-Entwurf: Trefferkarten links,
 * Werkzeugzeile, Lesebereich mit Papierblatt, Fußzeile mit Zoom.
 *
 * Copyright (c) 2026 Alexander Hubert · SPDX-License-Identifier: MIT
 */
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PaneFind, PaneZoom, SplitPane, useSplitPane } from "./SplitPane.jsx";
import { MarkdownBody } from "./MarkdownBody.jsx";
import {
  IconCheck,
  IconDocument,
  IconDownload,
  IconExpand,
  IconFolder,
  IconGlobe,
  IconSearch,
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

const PdfSheet = lazy(() =>
  import("./PdfSheet.jsx").then((m) => ({ default: m.PdfSheet })),
);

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
  const pane = useSplitPane();
  const { split, setListOpen, setMaxW } = pane;
  // Neue Antwort: Übersicht wieder zeigen, auch wenn sie zuvor zugeklappt war.
  useEffect(() => setListOpen(null), [list, setListOpen]);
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
    (isWebPdf ? import("./PdfSheet.jsx").then((m) => m.readPdfPages(pdfUrl)) : extractPdfPages(pdfUrl))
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
    pane.closeListIfNarrow();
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

  // Fundstellen im Dokument, PDF mit Seitenzahl.
  const passages = !query.trim()
    ? []
    : isPdf
      ? pdfHits.slice(0, 16).map((h, i) => ({ i, label: `S. ${h.page} · ${h.snippet}` }))
      : mdHits.slice(0, 12).map((m, i) => ({ i, label: snippetAround(text, m.start, m.end) }));

  return (
    <SplitPane
      pane={pane}
      open={open}
      onClose={onClose}
      title={title}
      kicker="Glyph / Recherche"
      ariaLabel="Quelldatei"
      noun="Quelle"
      side={side}
      mode={mode}
      list={hasList ? { count: picks.length, label: "Quellen dieser Antwort", what: "Quellen" } : null}
      aside={<SourceList picks={picks} current={current} onPick={pick} />}
    >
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
          <PaneFind
            query={query}
            onQuery={setQuery}
            count={hits.length}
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
        <Suspense fallback={<div className="source-loading">PDF wird geladen…</div>}>
          <PdfSheet url={pdfUrl} zoom={zoom} focusPage={pdfFocus} />
        </Suspense>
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
          <PaneZoom zoom={zoom} onZoom={setZoom} min={zoomMin} max={zoomMax} />
        ) : null}
      </footer>
    </SplitPane>
  );
}

export { SourceViewer };
