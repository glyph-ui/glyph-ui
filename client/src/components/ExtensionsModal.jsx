/**
 * Befehle & Skills — content for the shared right side drawer.
 * Copyright (c) 2026 Alexander Hubert
 * SPDX-License-Identifier: LicenseRef-Proprietary
 */
import { useEffect, useMemo, useRef, useState } from "react";
import {
  isInternalOpsCommand,
  rankCatalog,
  slashItemLabel,
  withoutHiddenAgentCommands,
} from "../utils/slash.js";
import { scrollChildIntoView } from "../utils/scrollChild.js";
import { cleanDescription } from "../utils/commandText.js";
import { IconSearch } from "./icons.jsx";
import { SideDrawer } from "./SideDrawer.jsx";
import "../commandsDrawer.css";

/*
  Aufbau nach dem Figma-Vorschlag (Design-Runde 2026-12-19):
  Kopf mit Titel und kurzer Zeile, Suche mit Lupe, Filter Alle/Befehle/Skills
  (nur wenn es beides gibt), Gruppen mit Anzahl, unten „Ausgewählt … ·
  Einfügen →“. Klick wählt aus; Einfügen, Enter oder Doppelklick setzt den
  Eintrag ins Chatfeld und schließt die Leiste.
*/

const FILTERS = ["Alle", "Befehle", "Skills"];

function IconArrowRight({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M5 12h14m-5-5 5 5-5 5"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * @param {object} props
 * @param {boolean} props.open
 * @param {() => void} props.onClose
 * @param {Array<{ name: string, description?: string, inputHint?: string, kind?: string, source?: string }>} props.skills
 * @param {Array<{ name: string, description?: string, inputHint?: string }>} props.agentCommands
 * @param {string | null} [props.skillsHint]
 * @param {boolean} [props.loading]
 * @param {string} [props.error]
 * @param {(item: { name: string, kind: string }, opts?: { close?: boolean }) => void} props.onPick
 * @param {string} [props.initialQuery]  seed filter (e.g. from composer `/query`)
 * @param {"left"|"right"} [props.side]
 * @param {"push"|"overlay"} [props.mode]
 * @param {boolean} [props.internalHidden]
 */
function ExtensionsModal({
  open,
  onClose,
  skills = [],
  agentCommands = [],
  skillsHint = null,
  loading = false,
  error = "",
  onPick,
  initialQuery = "",
  side = "right",
  mode = "overlay",
  internalHidden = false,
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("Alle");
  const [selectedKey, setSelectedKey] = useState("");
  const searchRef = useRef(null);
  const listRef = useRef(null);
  const rowRefs = useRef(new Map());
  const scrollOnSelect = useRef(false);

  const skillItems = useMemo(
    () =>
      (skills || []).map((s) => ({
        ...s,
        kind: "skill",
        name: String(s.name || "").replace(/^\//, ""),
      })),
    [skills],
  );

  const commandItems = useMemo(
    () =>
      withoutHiddenAgentCommands(
        (agentCommands || []).map((c) => ({
          ...c,
          kind: c.kind === "ui" ? "ui" : "command",
          name: String(c.name || "").replace(/^\//, ""),
        })),
      ).filter(
        (c) =>
          c.kind !== "ui" &&
          c.action !== "reload" &&
          (!internalHidden || !isInternalOpsCommand(c.name)),
      ),
    [agentCommands, internalHidden],
  );

  // „/“ ist der gewohnte Auslöser — als Filter-Eingabe soll es nichts wegfiltern.
  const normQuery = query.replace(/^[/\s]+/, "");
  const groups = useMemo(() => {
    const ranked = rankCatalog(skillItems, commandItems, normQuery);
    const out = [
      { label: "Befehle", entries: ranked.filter((i) => i.kind !== "skill") },
      { label: "Skills", entries: ranked.filter((i) => i.kind === "skill") },
    ];
    return out.filter(
      (g) => g.entries.length > 0 && (filter === "Alle" || filter === g.label),
    );
  }, [skillItems, commandItems, normQuery, filter]);

  const items = useMemo(() => groups.flatMap((g) => g.entries), [groups]);
  const keyOf = (item) => `${item.kind}:${item.name}`;
  const selected =
    items.find((i) => keyOf(i) === selectedKey) || items[0] || null;
  const showFilters = skillItems.length > 0 && commandItems.length > 0;
  const filterEmpty = items.length === 0 && !loading && (Boolean(normQuery) || filter !== "Alle");

  useEffect(() => {
    if (!open) return;
    setQuery(String(initialQuery || "").replace(/^[/\s]+/, ""));
    setFilter("Alle");
    setSelectedKey("");
    requestAnimationFrame(() => {
      if (listRef.current) listRef.current.scrollTop = 0;
    });
    // Seed once per open — further typing stays in the filter field
    // eslint-disable-next-line react-hooks/exhaustive-deps -- initialQuery at open
  }, [open]);

  useEffect(() => {
    if (!open || !scrollOnSelect.current || !selected) return;
    scrollOnSelect.current = false;
    scrollChildIntoView(listRef.current, rowRefs.current.get(keyOf(selected)), {
      block: "nearest",
    });
  }, [open, selected]);

  const insert = (item) => {
    if (!item) return;
    onPick?.(item, { close: true });
    onClose?.();
  };

  const move = (dir, focusRow = false) => {
    if (!items.length) return;
    const cur = selected ? items.findIndex((i) => keyOf(i) === keyOf(selected)) : -1;
    const next = items[(cur + dir + items.length) % items.length];
    scrollOnSelect.current = true;
    setSelectedKey(keyOf(next));
    if (focusRow) requestAnimationFrame(() => rowRefs.current.get(keyOf(next))?.focus());
  };

  const onKeys = (e, fromRow = false) => {
    if (e.nativeEvent?.isComposing) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      move(e.key === "ArrowDown" ? 1 : -1, fromRow);
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      insert(selected);
    }
  };

  const footer = (
    <>
      <div className="cmd-foot-row">
        <div className="cmd-foot-picked">
          <span>{selected ? "Ausgewählt" : "Keine Auswahl"}</span>
          {selected ? <code>{slashItemLabel(selected)}</code> : null}
        </div>
        <button
          type="button"
          className="cmd-insert"
          disabled={!selected}
          onClick={() => insert(selected)}
        >
          Einfügen <IconArrowRight size={15} />
        </button>
      </div>
      <p className="cmd-foot-keys" aria-hidden="true">
        <span><kbd>↑ ↓</kbd> wählen</span>
        <span><kbd>Enter</kbd> einfügen</span>
        <span><kbd>Esc</kbd> schließen</span>
      </p>
    </>
  );

  return (
    <SideDrawer
      open={open}
      onClose={onClose}
      title="Befehle & Skills"
      className="app-drawer--cmd"
      ariaLabel="Befehle und Skills"
      initialFocusRef={searchRef}
      side={side}
      mode={mode}
      closeIcon
      meta="Auswählen, ins Chatfeld einfügen und dort bearbeiten oder senden."
      footer={footer}
    >
      <div className="cmd-search">
        <span className="cmd-search-icon" aria-hidden="true">
          <IconSearch size={17} />
        </span>
        <input
          ref={searchRef}
          type="search"
          placeholder="Name oder Stichwort suchen …"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setSelectedKey("");
          }}
          aria-label="Befehle und Skills suchen"
          aria-describedby="cmd-keys-help"
          onKeyDown={(e) => onKeys(e)}
        />
      </div>
      <p id="cmd-keys-help" className="sr-only">
        Pfeiltasten wählen einen Eintrag, Enter fügt ihn ins Chatfeld ein, Escape
        schließt die Leiste.
      </p>

      {showFilters ? (
        <div className="cmd-filters" role="group" aria-label="Nach Typ filtern">
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              className={filter === f ? "is-on" : ""}
              onClick={() => {
                setFilter(f);
                setSelectedKey("");
              }}
            >
              {f}
            </button>
          ))}
        </div>
      ) : null}

      {error ? <p className="overview-hint overview-hint--error">{error}</p> : null}
      {loading ? <p className="overview-hint">Skills werden geladen…</p> : null}
      {!loading && skillsHint && skillItems.length === 0 ? (
        <p className="overview-hint">{skillsHint}</p>
      ) : null}

      <div ref={listRef} className="cmd-list">
        <p role="status" className="sr-only">
          {items.length} Treffer
        </p>
        {filterEmpty ? (
          <div className="cmd-empty">
            <p className="cmd-empty-title">Keine Treffer</p>
            <p>Versuche ein anderes Stichwort oder setze die Filter zurück.</p>
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setFilter("Alle");
                setSelectedKey("");
                requestAnimationFrame(() => searchRef.current?.focus());
              }}
            >
              Filter zurücksetzen
            </button>
          </div>
        ) : items.length === 0 && !loading ? (
          <p className="cmd-empty">
            Keine Einträge
            {commandItems.length === 0 && skillItems.length === 0
              ? " — sie erscheinen nach der Verbindung."
              : ""}
          </p>
        ) : (
          groups.map((g) => (
            <section key={g.label} className="cmd-group" aria-label={g.label}>
              <h3 className="cmd-group-head">
                {g.label}
                <span className="cmd-count">{g.entries.length}</span>
              </h3>
              <ul>
                {g.entries.map((item) => {
                  const key = keyOf(item);
                  const active = selected && keyOf(selected) === key;
                  const desc = cleanDescription(item.description);
                  return (
                    <li key={key}>
                      <button
                        type="button"
                        className={`cmd-row${active ? " is-selected" : ""}`}
                        aria-pressed={Boolean(active)}
                        ref={(el) => {
                          if (el) rowRefs.current.set(key, el);
                          else rowRefs.current.delete(key);
                        }}
                        onClick={() => setSelectedKey(key)}
                        onDoubleClick={() => insert(item)}
                        onKeyDown={(e) => onKeys(e, true)}
                      >
                        <span className="cmd-row-text">
                          <code>{slashItemLabel(item)}</code>
                          {desc ? <span className="cmd-row-desc">{desc}</span> : null}
                        </span>
                        {active ? (
                          <span className="cmd-row-arrow">
                            <IconArrowRight size={16} />
                          </span>
                        ) : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
      </div>
    </SideDrawer>
  );
}

export { ExtensionsModal };
