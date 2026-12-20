/**
 * Graph — Workflow-Anbindungen.
 * Links: Grok Build und °_Agent mit seinen Workflows (Search, Write, Vault,
 * Swarm). Rechts: Web-Dienste und Ordner. Linien zeigen Recht bzw. Aufruf.
 * Darunter das Einstellfeld: erst lesen, ändern über „Bearbeiten“.
 *
 * Auf glyph-ui.com (surface="web", nur Hauptzugang): ohne Ordner, ohne
 * Grok Build, ohne Schlüssel und ohne Änderungen.
 *
 * Copyright (c) 2026 Alexander Hubert
 * SPDX-License-Identifier: MIT
 */
import {
  Component,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useBindResource } from "../hooks/useBindResource.js";
import { filterBindItems, profileHeadId } from "../utils/lageLayout.js";
import { handleDialogTab } from "../utils/focusTrap.js";
import {
  clampZoom,
  GRAPH_VIEW_FIT,
  GRAPH_ZOOM_MAX,
  GRAPH_ZOOM_MIN,
  GRAPH_ZOOM_STEP,
  panBy,
  wheelFactor,
  zoomAt,
  zoomPercent,
} from "../utils/graphView.js";
import {
  ACCESS,
  connectionsOf,
  countByMode,
  curvePath,
  FILTERS,
  filterLinks,
  FOLDER_HEADS,
  headOf,
  mapLinks,
  RIGHTS,
  rightWord,
  SERVICES,
  shortPath,
  usesServices,
  workflowsFor,
} from "../utils/connectionMap.js";
import { AnbindungSheet } from "./AnbindungSheet.jsx";

const FILTER_WORDS = {
  all: "Alle",
  rw: "Schreiben",
  r: "Lesen",
  private: "Privat",
  call: "Aufrufen",
};

/** Wer einen Ordner nutzen kann (Ordnerköpfe) — Vault trägt die Rechte von °_Agent. */
const HEAD_LABELS = {
  grok: "Grok Build",
  agent: "Vault",
  search: "Search",
  write: "Write",
  swarm: "Swarm",
};

const CALL = ACCESS.find((a) => a.mode === "call");

/** Ordner bekommen einen eigenen Schlüsselraum, damit kein Ordner „search“ heißen kann. */
const fk = (id) => `f:${id}`;

function pathMatch(item, raw) {
  const p = String(item?.path || "");
  const name = String(item?.name || "");
  if (!raw) return false;
  if (p === raw || name === raw) return true;
  if (raw.startsWith("~") && p.endsWith(raw.slice(1))) return true;
  return p.endsWith(`/${raw}`) || p.endsWith(raw);
}

const ICON_PATHS = {
  grok: "M4 5.5h16v13H4zM8 10l2.5 2L8 14M12.5 15H16",
  agent: "M12 5.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z",
  search: "M15.5 10.5a5 5 0 1 1-10 0 5 5 0 0 1 10 0ZM14.2 14.2 19 19",
  write: "M5 19l1-4 9.5-9.5a2.1 2.1 0 0 1 3 3L9 18Zm8.5-11.5 3 3",
  vault: "M6 4.5h10.5a1.5 1.5 0 0 1 1.5 1.5v13.5H7.5A1.5 1.5 0 0 1 6 18V4.5ZM6 18a1.5 1.5 0 0 1 1.5-1.5H18M9.5 8h5",
  swarm: "M12 9.5v3m0 0-5 3.5m5-3.5 5 3.5M14 7.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM8 17.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm12 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z",
  exa: "M12 4.5a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15ZM4.5 12h15M12 4.5c2 2.2 3 4.7 3 7.5s-1 5.3-3 7.5c-2-2.2-3-4.7-3-7.5s1-5.3 3-7.5Z",
  tinyfish: "M4.5 6h15v12h-15zM4.5 9.5h15M7 7.8h.01M9 7.8h.01",
  folder: "M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z",
};

function NodeIcon({ name }) {
  return (
    <svg className="cmap-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={ICON_PATHS[name] || ICON_PATHS.folder} />
    </svg>
  );
}

/**
 * „+ Verbinden“: Ziel und Zugriffsrecht (wie im Figma-Entwurf).
 * Ist das Ziel schon verbunden, heißt der Knopf „Zugriff aktualisieren“.
 */
function LinkForm({ targets, fixedKey = "", busy, onSave, onCancel }) {
  const [to, setTo] = useState(fixedKey);
  const [pref, setPref] = useState("");
  const target = targets.find((t) => t.key === to);
  const isService = target?.kind === "service";
  const rights = isService ? [CALL] : RIGHTS;
  const current = target && target.mode !== "unbound" ? target.mode : "";
  const mode = (rights.some((r) => r.mode === pref) && pref) || current || rights[0].mode;
  const folders = targets.filter((t) => t.kind !== "service");
  const services = targets.filter((t) => t.kind === "service");
  const option = (t) => (
    <option key={t.key} value={t.key}>
      {t.label}
      {t.mode !== "unbound" ? ` · ${rightWord(t.mode)}` : ""}
    </option>
  );
  return (
    <form
      className="cmap-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (target && !busy) void onSave(target, mode);
      }}
    >
      {fixedKey ? null : (
        <label className="cmap-field">
          Ziel
          <select
            required
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
              setPref("");
            }}
          >
            <option value="">Ziel auswählen …</option>
            {services.length ? <optgroup label="Web-Dienste">{services.map(option)}</optgroup> : null}
            {folders.length ? <optgroup label="Ordner">{folders.map(option)}</optgroup> : null}
          </select>
        </label>
      )}
      <label className="cmap-field">
        Zugriffsrecht
        <select disabled={!target} value={target ? mode : ""} onChange={(e) => setPref(e.target.value)}>
          {!target ? <option value="">Zuerst Ziel auswählen</option> : null}
          {rights.map((r) => (
            <option key={r.mode} value={r.mode}>
              {r.word} – {r.hint}
            </option>
          ))}
        </select>
      </label>
      <div className="cmap-actions">
        <button
          type="submit"
          className="cmap-btn is-primary"
          disabled={busy || !target || mode === current}
        >
          {current ? "Zugriff aktualisieren" : "Verbindung speichern"}
        </button>
        {onCancel ? (
          <button type="button" className="cmap-btn" onClick={onCancel}>
            Abbrechen
          </button>
        ) : null}
      </div>
    </form>
  );
}

/** „Bearbeiten“ eines Workflows: eigenes Modell (leer = Modell von °_Agent). */
function WorkflowForm({ value, agentModel, suggestions, busy, onSave, onCancel }) {
  const [model, setModel] = useState(value || "");
  const clean = model.trim();
  const valid = !clean || clean.includes("/");
  return (
    <form
      className="cmap-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid && !busy && clean !== (value || "")) void onSave(clean);
      }}
    >
      <label className="cmap-field">
        Modell
        <input
          type="text"
          list="cmap-model-ideas"
          value={model}
          onChange={(e) => setModel(e.target.value)}
          spellCheck={false}
          autoComplete="off"
          placeholder={agentModel ? `leer = wie °_Agent (${agentModel})` : "leer = wie °_Agent"}
        />
        <datalist id="cmap-model-ideas">
          {suggestions.map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>
      </label>
      <p className={`cmap-note${valid ? "" : " is-error"}`}>
        {valid
          ? "OpenRouter-Modell mit Schrägstrich, z. B. anbieter/modell. Das Ersatzmodell bleibt das von °_Agent."
          : "Bitte ein OpenRouter-Modell mit Schrägstrich angeben oder das Feld leeren."}
      </p>
      <div className="cmap-actions">
        <button type="submit" className="cmap-btn is-primary" disabled={busy || !valid || clean === (value || "")}>
          Speichern
        </button>
        <button type="button" className="cmap-btn" onClick={onCancel}>
          Abbrechen
        </button>
      </div>
    </form>
  );
}

/** „+ Ordner anbinden“ (oben): neuer Ordner mit Zugang und Recht. */
function AttachForm({ busy, onAttach, onCancel }) {
  const [raw, setRaw] = useState("");
  const [acc, setAcc] = useState("agent");
  const [mode, setMode] = useState("r");
  return (
    <form
      className="cmap-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const v = raw.trim();
        if (!v || busy) return;
        if (await onAttach(v, acc, mode)) setRaw("");
      }}
    >
      <label className="cmap-field">
        Ordner
        <input
          type="text"
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          disabled={busy}
          placeholder="Pfad, Name oder obsidian://"
        />
      </label>
      <label className="cmap-field">
        Zugang
        <select value={acc} onChange={(e) => setAcc(e.target.value)}>
          {FOLDER_HEADS.map((h) => (
            <option key={h} value={h}>
              {h === "agent" ? "Vault (°_Agent)" : HEAD_LABELS[h]}
            </option>
          ))}
        </select>
      </label>
      <label className="cmap-field">
        Zugriffsrecht
        <select value={mode} onChange={(e) => setMode(e.target.value)}>
          {RIGHTS.map((r) => (
            <option key={r.mode} value={r.mode}>
              {r.word} – {r.hint}
            </option>
          ))}
        </select>
      </label>
      <div className="cmap-actions">
        <button type="submit" className="cmap-btn is-primary" disabled={busy || !raw.trim()}>
          Ordner anbinden
        </button>
        <button type="button" className="cmap-btn" onClick={onCancel}>
          Abbrechen
        </button>
      </div>
    </form>
  );
}

/** „Bearbeiten“ eines Ordners: nur seine eigenen Eigenschaften. */
function FolderForm({ item, busy, onSave, onDetach, onCancel }) {
  const wasOn = item.enabled !== false;
  const [on, setOn] = useState(wasOn);
  const [first, setFirst] = useState(Boolean(item.primary));
  const [confirm, setConfirm] = useState(false);
  const changed = on !== wasOn || first !== Boolean(item.primary);
  return (
    <form
      className="cmap-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!changed || busy) return;
        void onSave({
          ...(on !== wasOn ? { enabled: on } : {}),
          ...(first && !item.primary ? { primary: true } : {}),
        });
      }}
    >
      <label className="cmap-check">
        <input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} />
        Eingeschaltet
      </label>
      <label className="cmap-check">
        <input
          type="checkbox"
          checked={first}
          disabled={Boolean(item.primary)}
          onChange={(e) => setFirst(e.target.checked)}
        />
        Zuerst nehmen
      </label>
      <div className="cmap-actions">
        <button type="submit" className="cmap-btn is-primary" disabled={busy || !changed}>
          Speichern
        </button>
        <button type="button" className="cmap-btn" onClick={onCancel}>
          Abbrechen
        </button>
      </div>
      {confirm ? (
        <p className="cmap-confirm">
          <span>Ordner aus Glyph entfernen? Die Dateien bleiben unberührt.</span>
          <button type="button" className="cmap-btn is-danger" disabled={busy} onClick={onDetach}>
            Entfernen
          </button>
          <button type="button" className="cmap-btn" onClick={() => setConfirm(false)}>
            Behalten
          </button>
        </p>
      ) : (
        <button type="button" className="cmap-textbtn is-danger" onClick={() => setConfirm(true)}>
          Ordner aus Glyph entfernen …
        </button>
      )}
    </form>
  );
}

export function ConnectionMap({
  open,
  onClose,
  focus = "",
  activeProfile = "",
  working = false,
  surface = "desk",
}) {
  const web = surface === "web";
  const vaults = useBindResource({ apiBase: "/api/vaults", listKey: "vaults", autoload: false });
  const [bindings, setBindings] = useState(null);
  const [models, setModels] = useState({ model: "", fallback: "" });
  /** Dienste + Modell je Workflow (glyph-agent /workflows). */
  const [wfSettings, setWfSettings] = useState(null);
  const [wfBusy, setWfBusy] = useState(false);
  const [loadErr, setLoadErr] = useState("");
  /** {type:"grok"|"agent"|"wf"|"svc"|"folder", id} oder {type:"link", from, to} (Knotenschlüssel) */
  const [sel, setSel] = useState(null);
  /** Figma: null | "edit" (Bearbeiten) | "connect" (+ Verbinden) | "new" (Ordner anbinden) */
  const [editor, setEditor] = useState(null);
  const [feedback, setFeedback] = useState("");
  const [hoverId, setHoverId] = useState(null);
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [view, setView] = useState(GRAPH_VIEW_FIT);
  const [maximized, setMaximized] = useState(false);
  const [geo, setGeo] = useState({ w: 0, h: 0, pts: {} });

  const stageRef = useRef(null);
  const closeRef = useRef(null);
  const viewportRef = useRef(null);
  const contentRef = useRef(null);
  const cardEls = useRef(new Map());
  const gestureRef = useRef({ pointers: new Map(), moved: false, pinch: 0 });
  const selRef = useRef(sel);
  const editorRef = useRef(editor);
  useEffect(() => {
    selRef.current = sel;
    editorRef.current = editor;
  }, [sel, editor]);

  const currentAcc = profileHeadId(activeProfile);
  const busy = vaults.busy || wfBusy;

  const pick = useCallback((next) => {
    setSel(next);
    setEditor(null);
    setFeedback("");
  }, []);

  const loadAll = useCallback(async () => {
    setLoadErr("");
    try {
      const res = await fetch("/api/web/anbindungen", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setModels({ model: data.model || "", fallback: data.fallback || "" });
        if (web && data.workflows) setWfSettings(data.workflows);
      }
    } catch {
      /* Modellname ist nur Anzeige */
    }
    if (web) return;
    void vaults.refresh();
    try {
      const res = await fetch("/api/workflows", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setWfSettings(data.workflows || null);
    } catch (e) {
      setLoadErr(`Workflow-Einstellungen: ${e.message || String(e)}`);
    }
    try {
      const res = await fetch("/api/bindings", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setBindings(data);
    } catch (e) {
      setLoadErr(e.message || String(e));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [web]);

  useEffect(() => {
    if (!open) return;
    void loadAll();
    setView(GRAPH_VIEW_FIT);
    setMaximized(false);
    setFilter("all");
    setQuery("");
  }, [open, loadAll]);

  useEffect(() => {
    if (!open) return;
    if (focus === "grok" && !web) pick({ type: "grok", id: "grok" });
    else if (focus === "agent" || focus === "vaults" || focus === "bindings") {
      pick({ type: "agent", id: "agent" });
      if (focus === "bindings" && !web) setEditor("edit");
    } else pick(null);
  }, [open, focus, web, pick]);

  // ── Daten ──────────────────────────────────────────────────────────
  const items = useMemo(() => (web ? [] : vaults.items), [web, vaults.items]);
  const workflows = useMemo(() => workflowsFor({ web }), [web]);
  const shown = useMemo(() => {
    const list = filterBindItems(items, { query, kind: "vault" });
    return [...list].sort((a, b) => (a.enabled === false) - (b.enabled === false));
  }, [items, query]);
  const shownIds = useMemo(() => new Set(shown.map((it) => fk(it.id))), [shown]);
  const folderLinks = useMemo(() => connectionsOf(items), [items]);
  /** Alle Linien mit Knotenschlüsseln (Ordner als f:…). */
  const allLinks = useMemo(
    () =>
      mapLinks(items, { web, settings: wfSettings }).map((l) =>
        l.mode === "call" ? l : { ...l, to: fk(l.to) },
      ),
    [items, web, wfSettings],
  );
  const links = useMemo(
    () =>
      filterLinks(allLinks, filter).filter((l) => l.mode === "call" || shownIds.has(l.to)),
    [allLinks, filter, shownIds],
  );
  const counts = useMemo(() => countByMode(allLinks), [allLinks]);
  const byId = useMemo(() => new Map(items.map((it) => [it.id, it])), [items]);

  const profiles = bindings?.profiles || {};
  const accLive = (id) =>
    Boolean((id === "grok" ? profiles.grok : profiles["glyph-agent"])?.ok);

  const labelOf = (key) => {
    if (key === "grok") return "Grok Build";
    if (key === "agent") return "°_Agent";
    const w = workflows.find((x) => x.id === key);
    if (w) return w.label;
    const s = SERVICES.find((x) => x.id === key);
    if (s) return s.label;
    if (key.startsWith("f:")) {
      const it = byId.get(key.slice(2));
      return it?.name || shortPath(it?.path) || key.slice(2);
    }
    return key;
  };

  /** Ordnerrecht eines Zugangs ("grok" | "agent") auf einen Ordner. */
  const modeOf = (head, folderId) =>
    folderLinks.find((l) => l.from === head && l.to === folderId)?.mode || "unbound";

  // Hervorhebung: Auswahl vor Hover. °_Agent leuchtet mit allen Workflows.
  const focusKey = sel
    ? sel.type === "link"
      ? `${sel.from}->${sel.to}`
      : sel.type === "folder"
        ? fk(sel.id)
        : sel.id
    : hoverId;
  const related = useMemo(() => {
    if (!focusKey) return null;
    const set = new Set([focusKey]);
    if (focusKey.includes("->")) {
      const [a, b] = focusKey.split("->");
      set.add(a).add(b);
      return set;
    }
    const roots = focusKey === "agent" ? ["agent", ...workflows.map((w) => w.id)] : [focusKey];
    for (const r of roots) {
      set.add(r);
      for (const l of links) {
        if (l.from === r || l.to === r) set.add(l.from).add(l.to).add(`${l.from}->${l.to}`);
      }
    }
    return set;
  }, [focusKey, links, workflows]);
  const dimClass = (key) => (related ? (related.has(key) ? " is-hot" : " is-dim") : "");

  // ── Linien messen (in ungezoomten Pixeln des Inhalts) ─────────────
  const setCardRef = useCallback(
    (key) => (el) => {
      if (el) cardEls.current.set(key, el);
      else cardEls.current.delete(key);
    },
    [],
  );

  const measure = useCallback(() => {
    const c = contentRef.current;
    if (!c) return;
    const pts = {};
    for (const [key, el] of cardEls.current) {
      let x = 0;
      let y = 0;
      let n = el;
      while (n && n !== c) {
        x += n.offsetLeft;
        y += n.offsetTop;
        n = n.offsetParent;
      }
      pts[key] = { l: x, r: x + el.offsetWidth, y: y + el.offsetHeight / 2 };
    }
    setGeo({ w: c.offsetWidth, h: c.offsetHeight, pts });
  }, []);

  useLayoutEffect(() => {
    if (open) measure();
  }, [open, measure, shown, links, maximized, bindings, models]);

  useEffect(() => {
    const c = contentRef.current;
    if (!open || !c || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(() => measure());
    ro.observe(c);
    return () => ro.disconnect();
  }, [open, measure]);

  // ── Zoom & Verschieben ────────────────────────────────────────────
  const fitView = useCallback(() => {
    const vp = viewportRef.current;
    const c = contentRef.current;
    if (!vp || !c || !c.offsetHeight) return GRAPH_VIEW_FIT;
    const z = clampZoom(
      Math.min(1, (vp.clientHeight - 8) / c.offsetHeight, vp.clientWidth / c.offsetWidth),
    );
    return { z, x: (Math.min(vp.clientWidth, c.offsetWidth) - c.offsetWidth * z) / 2, y: 0 };
  }, []);

  useEffect(() => {
    if (!open || (vaults.loading && !web)) return undefined;
    // Nach dem Layout einpassen (Feld und Karte stehen dann).
    const raf = requestAnimationFrame(() => setView(fitView()));
    return () => cancelAnimationFrame(raf);
  }, [open, vaults.loading, web, fitView, maximized]);

  const fromOrigin = useCallback((clientX, clientY) => {
    const vp = viewportRef.current;
    const c = contentRef.current;
    if (!vp || !c) return { dx: 0, dy: 0 };
    const r = vp.getBoundingClientRect();
    return { dx: clientX - (r.left + c.offsetLeft), dy: clientY - (r.top + c.offsetTop) };
  }, []);

  // Mausrad verschiebt, Strg/⌘ + Rad bzw. Trackpad-Pinch zoomt.
  useEffect(() => {
    const vp = viewportRef.current;
    if (!open || !vp) return undefined;
    const onWheel = (e) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const at = fromOrigin(e.clientX, e.clientY);
        setView((v) => zoomAt(v, wheelFactor(e.deltaY, e.deltaMode), at));
        return;
      }
      const k = e.deltaMode === 1 ? 16 : 1;
      setView((v) => panBy(v, -e.deltaX * k, -e.deltaY * k));
    };
    vp.addEventListener("wheel", onWheel, { passive: false });
    return () => vp.removeEventListener("wheel", onWheel);
  }, [open, fromOrigin]);

  function onPointerDown(e) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (e.target instanceof Element && e.target.closest(".cmap-card, .cmap-hit, button, input, select, a")) {
      return;
    }
    const g = gestureRef.current;
    if (g.pointers.size === 0) g.moved = false;
    g.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (g.pointers.size === 2) {
      const [a, b] = [...g.pointers.values()];
      g.pinch = Math.hypot(a.x - b.x, a.y - b.y);
    }
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  }

  function onPointerMove(e) {
    const g = gestureRef.current;
    const last = g.pointers.get(e.pointerId);
    if (!last) return;
    const dx = e.clientX - last.x;
    const dy = e.clientY - last.y;
    g.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (g.pointers.size >= 2) {
      const [a, b] = [...g.pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (g.pinch > 0 && dist > 0) {
        const at = fromOrigin((a.x + b.x) / 2, (a.y + b.y) / 2);
        const f = dist / g.pinch;
        setView((v) => zoomAt(v, f, at));
      }
      g.pinch = dist;
      g.moved = true;
      return;
    }
    if (!g.moved && Math.hypot(dx, dy) < 2) return;
    g.moved = true;
    setView((v) => panBy(v, dx, dy));
  }

  function onPointerUp(e) {
    const g = gestureRef.current;
    const wasTap = g.pointers.has(e.pointerId) && !g.moved && g.pointers.size === 1;
    g.pointers.delete(e.pointerId);
    if (g.pointers.size < 2) g.pinch = 0;
    if (wasTap) pick(null);
  }

  // ── Tastatur ──────────────────────────────────────────────────────
  useEffect(() => {
    if (!open) return undefined;
    const prev = document.activeElement;
    requestAnimationFrame(() => closeRef.current?.focus());
    const onKey = (e) => {
      if (handleDialogTab(stageRef.current, e)) return;
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || "");
      if (!typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (e.key === "+" || e.key === "=") {
          e.preventDefault();
          setView((v) => zoomAt(v, GRAPH_ZOOM_STEP));
          return;
        }
        if (e.key === "-" || e.key === "_") {
          e.preventDefault();
          setView((v) => zoomAt(v, 1 / GRAPH_ZOOM_STEP));
          return;
        }
        if (e.key === "0") {
          e.preventDefault();
          setView(fitView());
          return;
        }
      }
      if (e.key !== "Escape") return;
      e.preventDefault();
      if (editorRef.current) {
        setEditor(null);
        return;
      }
      if (selRef.current) {
        pick(null);
        return;
      }
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (prev && typeof prev.focus === "function") {
        try {
          prev.focus();
        } catch {
          /* ignore */
        }
      }
    };
  }, [open, onClose, fitView, pick]);

  // ── Aktionen (nur Mac) ────────────────────────────────────────────
  const setRight = (folderId, head, mode) =>
    vaults.patch(folderId, { heads: { [head]: mode } });

  /** Dienste oder Modell eines Workflows ändern (glyph-agent /workflows). */
  async function patchWorkflow(wfId, body) {
    setWfBusy(true);
    setLoadErr("");
    try {
      const res = await fetch(`/api/workflows/${encodeURIComponent(wfId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setWfSettings(data.workflows || null);
      return true;
    } catch (e) {
      setLoadErr(e.message || String(e));
      return false;
    } finally {
      setWfBusy(false);
    }
  }

  const servicesOf = (wfId) => wfSettings?.[wfId]?.services || [];

  function setService(wfId, svcId, on) {
    const now = servicesOf(wfId);
    const next = on ? [...new Set([...now, svcId])] : now.filter((x) => x !== svcId);
    return patchWorkflow(wfId, { services: next });
  }

  async function attachNew(raw, head, mode) {
    const existing = items.find((it) => pathMatch(it, raw));
    if (existing) return setRight(existing.id, head, mode);
    return vaults.attach(raw, mode, { head });
  }

  if (!open) return null;

  const err = loadErr || (web ? "" : vaults.error);
  const panelOpen = !maximized;
  const modelLine = models.model
    ? `Modell: ${models.model}${models.fallback ? ` · Ersatz: ${models.fallback}` : ""}`
    : "";

  // ── Einstellfeld wie im Figma-Entwurf: höchstens „Bearbeiten“ und
  //    „+ Verbinden“, darunter „Verbindungen (n)“ mit × je Eintrag.
  //    Bausteine als Funktionen, nicht als Komponenten: sonst würden
  //    Formulare bei jedem Hover neu aufgebaut. ──────────────────────
  const folderTargets = (head) =>
    items
      .filter((it) => it.enabled !== false)
      .map((it) => ({ key: it.id, label: it.name || shortPath(it.path), mode: modeOf(head, it.id) }));

  /** Dienste, die ein Workflow noch nicht aufruft. */
  const serviceTargets = (wfId) =>
    usesServices(wfId)
      ? SERVICES.filter((x) => !servicesOf(wfId).includes(x.id)).map((x) => ({
          key: `svc:${x.id}`,
          id: x.id,
          label: x.label,
          mode: "unbound",
          kind: "service",
        }))
      : [];

  async function saveRight(folderId, head, mode, message) {
    const ok = await setRight(folderId, head, mode);
    if (ok) {
      setEditor(null);
      setFeedback(message);
    }
    return ok;
  }

  function toggle(which) {
    setFeedback("");
    setEditor((cur) => (cur === which ? null : which));
  }

  function buttons({ edit = false, connect = false }) {
    if (web || (!edit && !connect)) return null;
    return (
      <div className="cmap-actions">
        {edit ? (
          <button type="button" className="cmap-btn" aria-expanded={editor === "edit"} onClick={() => toggle("edit")}>
            Bearbeiten
          </button>
        ) : null}
        {connect ? (
          <button
            type="button"
            className="cmap-btn is-primary"
            aria-expanded={editor === "connect"}
            onClick={() => toggle("connect")}
          >
            + Verbinden
          </button>
        ) : null}
      </div>
    );
  }

  /** „+ Verbinden“ für Grok Build oder einen Workflow: Dienste und Ordner. */
  function connectForm(nodeId) {
    if (web || editor !== "connect") return null;
    const head = headOf(nodeId);
    return (
      <LinkForm
        key={`${sel?.type}:${sel?.id}`}
        targets={[...serviceTargets(nodeId), ...folderTargets(head)]}
        busy={busy}
        onSave={async (t, m) => {
          if (t.kind === "service") {
            const ok = await setService(nodeId, t.id, true);
            if (ok) {
              setEditor(null);
              setFeedback("Verbindung gespeichert.");
            }
            return ok;
          }
          return saveRight(t.key, head, m, t.mode !== "unbound" ? "Zugriff aktualisiert." : "Verbindung gespeichert.");
        }}
      />
    );
  }

  const feedbackLine = (
    <p role="status" className={feedback ? "cmap-feedback" : "cmap-sr"}>
      {feedback}
    </p>
  );

  /** „Verbindungen (n)“ eines Knotens; × trennt eine Ordnerverbindung (nur Mac). */
  function linkList(nodeKey, hint = "") {
    const mine = allLinks.filter((l) => l.from === nodeKey || l.to === nodeKey);
    return (
      <div className="cmap-panel-links">
        <p className="cmap-h4">Verbindungen ({mine.length})</p>
        {hint ? <p className="cmap-note">{hint}</p> : null}
        {mine.length ? (
          <ul className="cmap-list">
            {mine.map((l) => {
              const other = l.from === nodeKey ? l.to : l.from;
              const removable = !web;
              return (
                <li key={`${l.from}->${l.to}`}>
                  <button
                    type="button"
                    className="cmap-link-row"
                    onClick={() => pick({ type: "link", from: l.from, to: l.to })}
                  >
                    <strong>{labelOf(other)}</strong>
                    <span className={`cmap-access is-${l.mode}`}>
                      {l.to === nodeKey ? "Von " : ""}
                      {rightWord(l.mode)}
                    </span>
                  </button>
                  {removable ? (
                    <button
                      type="button"
                      className="cmap-x"
                      disabled={busy}
                      aria-label={`Verbindung mit ${labelOf(other)} entfernen`}
                      title="Verbindung entfernen"
                      onClick={async () => {
                        const ok =
                          l.mode === "call"
                            ? await setService(l.from, l.to, false)
                            : await setRight(l.to.slice(2), headOf(l.from), "unbound");
                        if (ok) {
                          setFeedback(`Verbindung ${labelOf(l.from)} → ${labelOf(l.to)} entfernt (war ${rightWord(l.mode)}).`);
                        }
                      }}
                    >
                      ×
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="cmap-note">Noch keine Verbindungen.</p>
        )}
      </div>
    );
  }

  function renderPanel() {
    if (editor === "new" && !web) {
      return (
        <div className="cmap-panel-main">
          <p className="cmap-kicker">Neuer Ordner</p>
          <h3>Ordner anbinden</h3>
          <AttachForm
            busy={busy}
            onCancel={() => setEditor(null)}
            onAttach={async (raw, head, mode) => {
              const ok = await attachNew(raw, head, mode);
              if (ok) {
                setEditor(null);
                setFeedback("Ordner angebunden.");
              }
              return ok;
            }}
          />
        </div>
      );
    }

    if (sel?.type === "link") {
      const folderLink = sel.to.startsWith("f:");
      const head = headOf(sel.from);
      const folderId = folderLink ? sel.to.slice(2) : "";
      const mode = folderLink
        ? modeOf(head, folderId)
        : allLinks.find((l) => l.from === sel.from && l.to === sel.to)?.mode || "unbound";
      return (
        <div className="cmap-panel-main">
          <p className="cmap-kicker">Verbindung</p>
          <h3>
            {labelOf(sel.from)}
            <span className="cmap-arrow" aria-hidden="true">→</span>
            {labelOf(sel.to)}
          </h3>
          <p className={`cmap-sub cmap-access is-${mode}`}>
            {rightWord(mode)} · {ACCESS.find((a) => a.mode === mode)?.hint || "keine Verbindung"}
          </p>
          {sel.from === "vault" ? (
            <p className="cmap-note">Das Recht gilt für °_Agent und damit für den Vault-Workflow.</p>
          ) : null}
          {folderLink && !web && editor === "edit" ? (
            <LinkForm
              key={`${sel.from}->${sel.to}`}
              fixedKey={folderId}
              targets={[{ key: folderId, label: labelOf(sel.to), mode }]}
              busy={busy}
              onCancel={() => setEditor(null)}
              onSave={(t, m) => saveRight(folderId, head, m, "Zugriff aktualisiert.")}
            />
          ) : (
            buttons({ edit: folderLink })
          )}
          {feedbackLine}
        </div>
      );
    }

    if (sel?.type === "grok") {
      const oauth = profiles.grok?.checks?.find((c) => c.id === "oauth");
      return (
        <>
          <div className="cmap-panel-main">
            <p className="cmap-kicker">Zugang</p>
            <h3>Grok Build</h3>
            <p className="cmap-sub">
              {accLive("grok") ? "bereit" : "nicht erreichbar"}
              {currentAcc === "grok" ? " · aktiv im Chat" : ""}
            </p>
            {oauth?.ok ? null : (
              <p className="cmap-note">
                Anmeldung fehlt — im Terminal: <code>grok login</code>
              </p>
            )}
            {buttons({ connect: true })}
            {connectForm("grok")}
            {feedbackLine}
          </div>
          {linkList("grok")}
        </>
      );
    }

    if (sel?.type === "agent") {
      return (
        <>
          <div className="cmap-panel-main">
            <p className="cmap-kicker">Zugang</p>
            <h3>°_Agent</h3>
            <p className="cmap-sub">{modelLine || "Modell unbekannt"}</p>
            <p className="cmap-note">
              Workflows ohne eigenes Modell nutzen dieses Modell.
              {web ? "" : " Ordner und Dienste verbindest du beim jeweiligen Workflow; Vault nutzt die Ordnerrechte von °_Agent."}
            </p>
            {!web && editor === "edit" ? (
              <div className="cmap-setup">
                <AnbindungSheet absorb="agent" bindings={bindings} onBindingsChange={setBindings} />
                <div className="cmap-actions">
                  <button type="button" className="cmap-btn" onClick={() => setEditor(null)}>
                    Fertig
                  </button>
                </div>
              </div>
            ) : (
              buttons({ edit: true })
            )}
            {feedbackLine}
          </div>
          <div className="cmap-panel-links">
            <p className="cmap-h4">Workflows ({workflows.length})</p>
            <ul className="cmap-list">
              {workflows.map((w) => (
                <li key={w.id}>
                  <button type="button" className="cmap-link-row" onClick={() => pick({ type: "wf", id: w.id })}>
                    <strong>{w.label}</strong>
                    <span>{w.note}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </>
      );
    }

    if (sel?.type === "wf") {
      const w = workflows.find((x) => x.id === sel.id);
      if (!w) return null;
      const own = wfSettings?.[w.id]?.model || "";
      const suggestions = [bindings?.models?.shared?.primary, bindings?.models?.shared?.fallback].filter(
        (m) => typeof m === "string" && m.includes("/"),
      );
      return (
        <>
          <div className="cmap-panel-main">
            <p className="cmap-kicker">Workflow von °_Agent</p>
            <h3>{w.label}</h3>
            <p className="cmap-sub">
              {own ? `Modell: ${own}` : `Modell wie °_Agent${models.model ? ` (${models.model})` : ""}`}
            </p>
            <p className="cmap-note">{w.note}</p>
            {!web && editor === "edit" ? (
              <WorkflowForm
                key={w.id}
                value={own}
                agentModel={models.model}
                suggestions={suggestions}
                busy={busy}
                onCancel={() => setEditor(null)}
                onSave={async (model) => {
                  if (await patchWorkflow(w.id, { model })) {
                    setEditor(null);
                    setFeedback(model ? "Eigenes Modell gespeichert." : "Nutzt wieder das Modell von °_Agent.");
                  }
                }}
              />
            ) : (
              buttons({ edit: true, connect: true })
            )}
            {editor === "connect" ? connectForm(w.id) : null}
            {feedbackLine}
          </div>
          {linkList(w.id, w.agentRights ? "Es gelten die Ordnerrechte von °_Agent." : "")}
        </>
      );
    }

    if (sel?.type === "svc") {
      const s = SERVICES.find((x) => x.id === sel.id);
      return (
        <>
          <div className="cmap-panel-main">
            <p className="cmap-kicker">Web-Dienst</p>
            <h3>{s?.label}</h3>
            <p className="cmap-sub">{s?.note}</p>
            <p className="cmap-note">
              {(() => {
                const by = workflows.filter((w) => allLinks.some((l) => l.from === w.id && l.to === sel.id));
                return by.length
                  ? `Wird aufgerufen von: ${by.map((w) => w.label).join(", ")}.`
                  : "Kein Workflow ruft diesen Dienst auf.";
              })()}
            </p>
          </div>
          {linkList(sel.id)}
        </>
      );
    }

    if (sel?.type === "folder") {
      const it = byId.get(sel.id);
      if (!it) return null;
      const on = it.enabled !== false;
      return (
        <>
          <div className="cmap-panel-main">
            <p className="cmap-kicker">Ordner</p>
            <h3 title={it.path}>
              {it.primary ? <span className="cmap-star">★ </span> : null}
              {it.name || shortPath(it.path)}
            </h3>
            <p className="cmap-sub">
              {shortPath(it.path)}
              {it.obsidian_uri ? (
                <>
                  {" · "}
                  <a className="cmap-textlink" href={it.obsidian_uri}>
                    In Obsidian öffnen
                  </a>
                </>
              ) : null}
            </p>
            {!on ? <p className="cmap-note">Ausgeschaltet — kein Zugang sieht diesen Ordner.</p> : null}
            {editor === "edit" ? (
              <FolderForm
                key={it.id}
                item={it}
                busy={busy}
                onCancel={() => setEditor(null)}
                onSave={async (body) => {
                  const ok = await vaults.patch(it.id, body);
                  if (ok) {
                    setEditor(null);
                    setFeedback("Änderungen übernommen.");
                  }
                }}
                onDetach={async () => {
                  if (await vaults.detach(it.id)) pick(null);
                }}
              />
            ) : (
              buttons({ edit: true })
            )}
            {feedbackLine}
          </div>
          {linkList(fk(it.id))}
        </>
      );
    }

    // Übersicht
    return (
      <>
        <div className="cmap-panel-main">
          <p className="cmap-kicker">Übersicht</p>
          <h3>Workflow-Anbindungen</h3>
          {modelLine ? <p className="cmap-sub">{modelLine}</p> : null}
          <p className="cmap-note">
            {web
              ? "Welche Dienste die Workflows von °_Agent nutzen. Ändern geht vorerst nur in der App."
              : `${allLinks.length} Verbindungen. Kachel oder Linie wählen, dann „Bearbeiten“ oder „+ Verbinden“.`}
          </p>
          {feedbackLine}
        </div>
        <div className="cmap-panel-links">
          <p className="cmap-h4">Linien</p>
          <ul className="cmap-legend">
            {ACCESS.filter((a) => !web || a.mode === "call").map((a) => (
              <li key={a.mode} className={`is-${a.mode}`}>
                <strong>{a.word}</strong> {a.hint}
              </li>
            ))}
          </ul>
        </div>
      </>
    );
  }

  // ── Karte ─────────────────────────────────────────────────────────
  function card(key, type, label, sub, icon, extra = "") {
    const picked =
      Boolean(sel) && sel.type === type && (type === "folder" ? fk(sel.id) === key : sel.id === key);
    return (
      <button
        key={key}
        ref={setCardRef(key)}
        type="button"
        className={`cmap-card cmap-card--${type}${picked ? " is-picked" : ""}${dimClass(key)}${extra}`}
        aria-pressed={picked}
        aria-label={label}
        onMouseEnter={() => setHoverId(key)}
        onMouseLeave={() => setHoverId((h) => (h === key ? null : h))}
        onClick={() => pick(picked ? null : { type, id: type === "folder" ? key.slice(2) : key })}
      >
        <NodeIcon name={icon} />
        <span className="cmap-card-text">
          <strong>{label}</strong>
          {sub ? <small>{sub}</small> : null}
        </span>
      </button>
    );
  }

  const visibleFilters = FILTERS.filter((f) => f === "all" || counts[f] > 0);

  return (
    <div
      ref={stageRef}
      className={`lage-stage cmap${panelOpen ? " has-panel" : ""}${web ? " is-web" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label="Anbindungen"
    >
      <header className="cmap-head">
        <h2 className="cmap-title">Verbindungen</h2>
        <p className="cmap-count" role="status">
          {links.length} von {allLinks.length}
        </p>
        <div className="cmap-filters" role="group" aria-label="Nach Zugriffsart filtern">
          {visibleFilters.map((f) => (
            <button
              key={f}
              type="button"
              className={`cmap-filter is-${f}${filter === f ? " is-on" : ""}`}
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
            >
              {FILTER_WORDS[f]}
            </button>
          ))}
        </div>
        {!web && items.length >= 6 ? (
          <input
            type="search"
            className="cmap-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ordner suchen"
            aria-label="Ordner suchen"
          />
        ) : null}
        <div className="cmap-head-actions">
          {!web ? (
            <button
              type="button"
              className="cmap-btn is-primary"
              aria-expanded={editor === "new"}
              onClick={() => {
                setSel(null);
                setFeedback("");
                setMaximized(false);
                setEditor((cur) => (cur === "new" ? null : "new"));
              }}
            >
              + Ordner anbinden
            </button>
          ) : null}
          <button ref={closeRef} type="button" className="cmap-btn" onClick={onClose}>
            Schließen
          </button>
        </div>
      </header>

      {err ? (
        <p className="lage-alert" role="alert">
          {err}
        </p>
      ) : null}

      <div className="cmap-body">
        <div
          ref={viewportRef}
          className="cmap-viewport"
          style={{
            backgroundSize: `${19 * view.z}px ${19 * view.z}px`,
            backgroundPosition: `${view.x}px ${view.y}px`,
          }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <div
            ref={contentRef}
            className={`cmap-content${vaults.loading && !web ? " is-loading" : ""}`}
            style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }}
          >
            <svg
              className="cmap-lines"
              width={geo.w}
              height={geo.h}
              viewBox={`0 0 ${geo.w || 1} ${geo.h || 1}`}
              aria-hidden="true"
            >
              {links.map((l) => {
                const a = geo.pts[l.from];
                const b = geo.pts[l.to];
                if (!a || !b) return null;
                const key = `${l.from}->${l.to}`;
                const d = curvePath(a.r, a.y, b.l, b.y);
                return (
                  <g key={key}>
                    <path className={`cmap-line is-${l.mode}${dimClass(key)}`} d={d} />
                    <path
                      className="cmap-hit"
                      d={d}
                      onMouseEnter={() => setHoverId(key)}
                      onMouseLeave={() => setHoverId((h) => (h === key ? null : h))}
                      onClick={() => pick({ type: "link", from: l.from, to: l.to })}
                    />
                  </g>
                );
              })}
            </svg>

            <section className="cmap-col cmap-col--left" aria-label="Zugänge und Workflows">
              <p className="cmap-col-head">Workflows</p>
              {!web
                ? card(
                    "grok",
                    "grok",
                    "Grok Build",
                    `${accLive("grok") ? "bereit" : "nicht erreichbar"}${currentAcc === "grok" ? " · im Chat" : ""}`,
                    "grok",
                    currentAcc === "grok" && working ? " is-working" : "",
                  )
                : null}
              <div className="cmap-group">
                {card(
                  "agent",
                  "agent",
                  "°_Agent",
                  web
                    ? models.model
                    : `${accLive("agent") ? "bereit" : "nicht erreichbar"}${models.model ? ` · ${models.model}` : ""}`,
                  "agent",
                  currentAcc === "agent" && working ? " is-working" : "",
                )}
                <div className="cmap-group-items">
                  {workflows.map((w) => card(w.id, "wf", w.label, wfSettings?.[w.id]?.model || "", w.id))}
                </div>
              </div>
            </section>

            <section className="cmap-col cmap-col--right" aria-label="Ressourcen">
              <p className="cmap-col-head">Web-Dienste</p>
              {SERVICES.map((s) => card(s.id, "svc", s.label, s.note, s.id))}
              {!web ? (
                <>
                  <p className="cmap-col-head cmap-col-head--gap">
                    Ordner {query ? `(${shown.length} von ${items.length})` : `(${items.length})`}
                  </p>
                  {vaults.loading && !items.length ? <p className="cmap-note">Lädt …</p> : null}
                  {!vaults.loading && !shown.length ? (
                    <p className="cmap-note">{query ? "Kein Ordner passt." : "Noch kein Ordner angebunden."}</p>
                  ) : null}
                  {shown.map((it) => {
                    const on = it.enabled !== false;
                    const key = fk(it.id);
                    const off = !on || (filter !== "all" && !links.some((l) => l.to === key));
                    const parts = FOLDER_HEADS.map((h) => {
                      const m = modeOf(h, it.id);
                      return m === "unbound" ? null : `${HEAD_LABELS[h]}: ${rightWord(m)}`;
                    }).filter(Boolean);
                    return card(
                      key,
                      "folder",
                      `${it.primary ? "★ " : ""}${it.name || shortPath(it.path)}`,
                      !on ? "ausgeschaltet" : parts.length ? parts.join(" · ") : "nicht verbunden",
                      "folder",
                      off ? " is-off" : "",
                    );
                  })}
                </>
              ) : null}
            </section>
          </div>

          <div className="cmap-zoom" role="group" aria-label="Kartengröße">
            <button
              type="button"
              className="cmap-btn"
              aria-label="Verkleinern"
              title="Verkleinern (−)"
              disabled={view.z <= GRAPH_ZOOM_MIN}
              onClick={() => setView((v) => zoomAt(v, 1 / GRAPH_ZOOM_STEP))}
            >
              −
            </button>
            <button
              type="button"
              className="cmap-btn cmap-fit"
              aria-label={`Karte einpassen, aktuell ${zoomPercent(view.z)}`}
              title="Einpassen (0)"
              onClick={() => setView(fitView())}
            >
              Einpassen · {zoomPercent(view.z)}
            </button>
            <button
              type="button"
              className="cmap-btn"
              aria-label="Vergrößern"
              title="Vergrößern (+)"
              disabled={view.z >= GRAPH_ZOOM_MAX}
              onClick={() => setView((v) => zoomAt(v, GRAPH_ZOOM_STEP))}
            >
              +
            </button>
            <button
              type="button"
              className="cmap-btn"
              aria-expanded={!maximized}
              onClick={() => setMaximized((m) => !m)}
            >
              {maximized ? "Details zeigen" : "Karte maximieren"}
            </button>
          </div>
        </div>

        {panelOpen ? (
          <aside className="cmap-panel" aria-label="Details zur Auswahl">
            <PanelCatch>{renderPanel()}</PanelCatch>
          </aside>
        ) : null}
      </div>
    </div>
  );
}

class PanelCatch extends Component {
  constructor(props) {
    super(props);
    this.state = { err: "" };
  }
  static getDerivedStateFromError(err) {
    return { err: err?.message || String(err) };
  }
  render() {
    if (this.state.err) {
      return (
        <p className="lage-alert" role="alert">
          {this.state.err}
        </p>
      );
    }
    return this.props.children;
  }
}

export class GraphGuard extends Component {
  constructor(props) {
    super(props);
    this.state = { err: "" };
  }
  static getDerivedStateFromError(err) {
    return { err: err?.message || String(err) };
  }
  render() {
    if (this.state.err) {
      return (
        <div className="lage-stage" role="alertdialog" aria-modal="true" aria-label="Graph-Fehler">
          <button type="button" className="lage-close" onClick={this.props.onClose}>
            Schließen
          </button>
          <p className="lage-alert" role="alert">
            {this.state.err}
          </p>
          <button type="button" className="lage-link lage-guard-retry" onClick={() => this.setState({ err: "" })}>
            Nochmal
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export function GraphModal(props) {
  return (
    <GraphGuard onClose={props.onClose}>
      <ConnectionMap {...props} />
    </GraphGuard>
  );
}
