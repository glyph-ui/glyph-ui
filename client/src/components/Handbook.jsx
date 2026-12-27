/**
 * Handbook — Handbuch und Legende im selben Fenster wie eine Quelle:
 * Kapitel als Karten, Suchzeile, Papierblatt, Zoom. Öffnet links, weil das
 * Symbol unten in der linken Leiste sitzt.
 *
 * Copyright (c) 2026 Alexander Hubert · SPDX-License-Identifier: LicenseRef-Proprietary
 */
import { useEffect, useMemo, useRef, useState } from "react";
import "../handbook.css";
import { APP_CREDIT, LEGAL_LINKS } from "../utils/credit.js";
import { splitByQuery } from "../utils/highlight.js";
import { CHAPTERS, KINDS, countHits, findInChapters, textParts } from "../utils/handbook.js";
import { PaneFind, PaneZoom, SplitPane, useSplitPane } from "./SplitPane.jsx";
import * as Icons from "./icons.jsx";

const SCOPES = [["all", "Alle"], ...Object.entries(KINDS)];
const inScope = (scope) => (scope === "all" ? CHAPTERS : CHAPTERS.filter((c) => c.kind === scope));

function KindIcon({ kind, size }) {
  return kind === "legend" ? <Icons.IconWiki size={size} /> : <Icons.IconBook size={size} />;
}

/** Text mit **fett**, `Code` und markierten Treffern. */
function Rich({ text, query }) {
  return textParts(text).map((part, i) => {
    const Tag = part.tag || "span";
    return (
      <Tag key={i}>
        {splitByQuery(part.text, query).map((s, j) =>
          s.hit ? (
            <mark className="source-mark" key={j}>
              {s.text}
            </mark>
          ) : (
            s.text
          ),
        )}
      </Tag>
    );
  });
}

function Block({ block, query }) {
  if (block.h) {
    return (
      <h4 className="book-h">
        <Rich text={block.h} query={query} />
      </h4>
    );
  }
  if (block.p) {
    return (
      <p className="book-p">
        <Rich text={block.p} query={query} />
      </p>
    );
  }
  const icons = block.rows.some((r) => r[2]);
  return (
    <dl className={`book-rows${icons ? " has-icons" : ""}`}>
      {block.rows.map(([name, text, icon]) => {
        const Icon = icon ? Icons[icon] : null;
        return (
          <div className="book-row" key={name}>
            {icons ? <span className="book-icon">{Icon ? <Icon size={18} /> : null}</span> : null}
            <dt>
              <Rich text={name} query={query} />
            </dt>
            <dd>
              <Rich text={text} query={query} />
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

function ChapterList({ chapters, scope, onScope, current, onPick, query }) {
  const listRef = useRef(null);
  useEffect(() => {
    listRef.current
      ?.querySelector(".source-card.is-on")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [current]);
  return (
    <aside className="source-aside" aria-label="Kapitel">
      <div className="source-scopes" role="group" aria-label="Bereich">
        {SCOPES.map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={scope === id ? "is-on" : ""}
            aria-pressed={scope === id}
            onClick={() => onScope(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <ul className="source-cards" ref={listRef}>
        {chapters.map((c) => {
          const on = c.id === current;
          const n = countHits(c, query);
          return (
            <li key={c.id}>
              <button
                type="button"
                className={`source-card${on ? " is-on" : ""}`}
                aria-current={on ? "true" : undefined}
                onClick={() => onPick(c.id)}
              >
                <span className="source-card-kind">
                  <KindIcon kind={c.kind} size={14} />
                  {KINDS[c.kind]}
                </span>
                <span className="source-card-title">{c.title}</span>
                {n ? <span className="source-card-origin">{n} Treffer</span> : null}
              </button>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}

function Handbook({ open, onClose, side = "left", mode = "overlay" }) {
  const pane = useSplitPane();
  const [scope, setScope] = useState("all");
  const [chapterId, setChapterId] = useState(CHAPTERS[0].id);
  const [query, setQuery] = useState("");
  const [hitIndex, setHitIndex] = useState(0);
  const [zoom, setZoom] = useState(100);
  const readRef = useRef(null);

  const chapters = useMemo(() => inScope(scope), [scope]);
  const hits = useMemo(() => findInChapters(chapters, query), [chapters, query]);
  const chapter = CHAPTERS.find((c) => c.id === chapterId) || CHAPTERS[0];
  const shown = hits.length ? chapters.filter((c) => hits.some((h) => h.id === c.id)) : chapters;

  const goToHit = (i, list = hits) => {
    setHitIndex(i);
    if (list[i]) setChapterId(list[i].id);
  };
  /** Kapitel öffnen; bei laufender Suche zählt der erste Treffer darin. */
  const openChapter = (id, list = hits) => {
    setChapterId(id);
    setHitIndex(Math.max(0, list.findIndex((h) => h.id === id)));
  };
  // Neuer Begriff: im offenen Kapitel bleiben, wenn er dort vorkommt.
  const search = (q) => {
    setQuery(q);
    const next = findInChapters(chapters, q);
    goToHit(Math.max(0, next.findIndex((h) => h.id === chapterId)), next);
  };
  const changeScope = (id) => {
    setScope(id);
    const next = inScope(id);
    const found = findInChapters(next, query);
    const stay = next.some((c) => c.id === chapterId) && (!found.length || found.some((h) => h.id === chapterId));
    openChapter(stay ? chapterId : found[0]?.id || next[0].id, found);
  };

  const mark = hits[hitIndex]?.id === chapterId ? hits[hitIndex].n : -1;
  useEffect(() => {
    if (mark < 0) {
      readRef.current?.scrollTo({ top: 0 });
      return;
    }
    const marks = readRef.current?.querySelectorAll("mark.source-mark") || [];
    marks.forEach((el, i) => el.classList.toggle("source-mark--on", i === mark));
    marks[mark]?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [mark, chapterId, query]);

  return (
    <SplitPane
      pane={pane}
      open={open}
      onClose={onClose}
      title="Handbuch"
      kicker="Glyph / Hilfe"
      ariaLabel="Handbuch und Legende"
      noun="Handbuch"
      side={side}
      mode={mode}
      className="handbook"
      list={{ count: shown.length, label: "Kapitel", what: "Kapitel" }}
      aside={
        <ChapterList
          chapters={shown}
          scope={scope}
          onScope={changeScope}
          current={chapterId}
          onPick={(id) => {
            openChapter(id);
            pane.closeListIfNarrow();
          }}
          query={query}
        />
      }
    >
      <div className="source-bar">
        <PaneFind
          query={query}
          onQuery={search}
          count={hits.length}
          index={hitIndex}
          onIndex={goToHit}
          label="Im Handbuch suchen"
        />
      </div>
      <div className="source-read" ref={readRef} tabIndex={0} role="region" aria-label="Lesebereich">
        <article className="source-paper" style={{ fontSize: `${zoom / 100}em` }}>
          <p className="source-paper-origin">
            <KindIcon kind={chapter.kind} size={15} />
            {KINDS[chapter.kind]}
          </p>
          <h3 className="source-paper-title">
            <Rich text={chapter.title} query={query} />
          </h3>
          <div className="source-paper-text">
            {chapter.blocks.map((b, i) => (
              <Block key={`${chapter.id}-${i}`} block={b} query={query} />
            ))}
          </div>
        </article>
      </div>
      <footer className="source-foot">
        <span className="source-foot-note">
          {APP_CREDIT}
          {LEGAL_LINKS.map((l) => (
            <span key={l.href}>
              {" · "}
              <a className="app-credit-link" href={l.href} target="_blank" rel="noopener noreferrer">
                {l.label}
              </a>
            </span>
          ))}
        </span>
        <PaneZoom zoom={zoom} onZoom={setZoom} />
      </footer>
    </SplitPane>
  );
}

export { Handbook };
