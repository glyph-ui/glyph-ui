/**
 * SourceChips — Quellen einer Antwort als anklickbare Chips.
 *
 * Datenquelle ist der effektive Server-Trace (`trace.sources.vault.files`, vom
 * Agenten mit Pfad/Titel/Art befüllt). Fehlt die Struktur (ältere Antworten),
 * wird auf `items` (Pfad-Strings) zurückgefallen — dann ohne Volltext-Marke.
 *
 * Copyright (c) 2026 Alexander Hubert · SPDX-License-Identifier: MIT
 */
import {
  buildSourceList,
  buildWebList,
  citedInText,
  isCitedPath,
  isCitedUrl,
  sourceKindLabel,
  sourceLegend,
} from "../utils/sourceLinks.js";
import { openVaultSource } from "../utils/sourceOpen.js";

function SourceChips({ sources, web, text, onOpen }) {
  // Was der Text schon als Link zeigt, steht hier nicht noch einmal.
  const cited = citedInText(text);
  const allVault = buildSourceList(sources);
  const allWeb = buildWebList(web);
  const list = allVault.filter((f) => !isCitedPath(f.path, cited));
  const webs = allWeb.filter((w) => !isCitedUrl(w.url, cited));
  if (!list.length && !webs.length) return null;

  // Das Quellen-Fenster bekommt alle Quellen der Antwort (auch die im Text
  // verlinkten) — dort lassen sie sich ohne Zurück zum Chat durchblättern.
  const all = [
    ...allVault,
    ...allWeb.map((w) => ({ kind: "web", url: w.url, path: w.url, title: w.title })),
  ];
  const openFile = (f) => {
    if (typeof onOpen === "function") onOpen(f, all);
    else openVaultSource(f);
  };

  const vaultChips = list.map((f) => (
    <button
      key={f.path}
      type="button"
      className="source-chip"
      title={`${f.path} — öffnen${f.full_text ? " · vollständig gelesen" : ""}${
        f.treffer === "name" ? " · nur Dateiname gefunden" : ""
      }${f.stand ? ` · Stand ${f.stand}` : ""}${f.error ? ` · ${f.error}` : ""}`}
      onClick={() => openFile(f)}
    >
      <span className={`source-chip-kind source-chip-kind--${f.kind}`} aria-hidden="true">
        {sourceKindLabel(f.kind)}
      </span>
      <span className="source-chip-name">{f.title}</span>
      {f.stand ? <span className="source-chip-stand">{f.stand}</span> : null}
      {f.full_text ? (
        <span className="source-chip-full" title="vollständig gelesen">
          ✓
        </span>
      ) : f.treffer === "name" ? (
        <span className="source-chip-full" title="nur Dateiname gefunden">
          Name
        </span>
      ) : null}
    </button>
  ));

  const webChips = webs.map((w) => (
    <button
      key={w.url}
      type="button"
      className="source-chip"
      title={`${w.url}${w.stand ? ` · Stand ${w.stand}` : ""}${
        w.quelle === "sekundär" ? " · Sekundärquelle" : ""
      } — in Glyph öffnen`}
      onClick={() => openFile({ kind: "web", url: w.url, path: w.url, title: w.title })}
    >
      <span className="source-chip-kind source-chip-kind--web" aria-hidden="true">
        WEB
      </span>
      <span className="source-chip-name">{w.title}</span>
      {w.stand ? <span className="source-chip-stand">{w.stand}</span> : null}
    </button>
  ));

  const legend = sourceLegend(list);

  return (
    <>
      <div className="source-chips" role="group" aria-label="Quellen" data-testid="source-chips">
        {vaultChips}
        {webChips}
      </div>
      {legend ? <p className="source-chips-legend">{legend}</p> : null}
    </>
  );
}

export { SourceChips };
