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
import { pauseSelection } from "../utils/pauseSelection.js";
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
  normalizeRegistry,
  ENGINES,
  folderHeadsFor,
  headOf,
  mapLinks,
  RIGHTS,
  rightWord,
  servicesFor,
  shortPath,
  usesServices,
  workflowsFor,
} from "../utils/connectionMap.js";
import {
  applyLiveStatus,
  buildModelsPatch,
  DIRECT_HOST_DEFAULT,
  hopFromModelId,
  hopRow,
  modelsForHead,
  ROUTER_HOST_OPENROUTER,
  ROUTER_HOST_ORCA,
} from "../utils/bindingsModels.js";

const FILTER_WORDS = {
  all: "Alle",
  rw: "Schreiben",
  r: "Lesen",
  private: "Privat",
  call: "Aufrufen",
};

/** Feste Ordnerköpfe; Workflows tragen ihren eigenen Namen. Vault = Rechte von °_Agent. */
const HEAD_LABELS = {
  grok: "Grok Build",
  agent: "Vault",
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
  site: "M10 14a3.5 3.5 0 0 0 5 0l3-3a3.5 3.5 0 0 0-5-5l-1 1M14 10a3.5 3.5 0 0 0-5 0l-3 3a3.5 3.5 0 0 0 5 5l1-1",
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
  const isCall = target?.kind === "service" || target?.kind === "workflow";
  const rights = isCall ? [CALL] : RIGHTS;
  const current = target && target.mode !== "unbound" ? target.mode : "";
  const mode = (rights.some((r) => r.mode === pref) && pref) || current || rights[0].mode;
  const folders = targets.filter((t) => !t.kind);
  const services = targets.filter((t) => t.kind === "service");
  const flows = targets.filter((t) => t.kind === "workflow");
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
            {flows.length ? <optgroup label="Workflows">{flows.map(option)}</optgroup> : null}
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

/** Rückfrage nach „Löschen“: Entfernen oder Behalten. */
function ConfirmRemove({ question, busy, onRemove, onKeep, confirmLabel = "Entfernen" }) {
  return (
    <div className="cmap-confirm">
      <span>{question}</span>
      <button type="button" className="cmap-btn is-danger" disabled={busy} onClick={() => void onRemove()}>
        {confirmLabel}
      </button>
      <button type="button" className="cmap-btn" onClick={onKeep}>
        Behalten
      </button>
    </div>
  );
}

/** „Löschen“ in der Zeile von Speichern/Abbrechen (rechts). */
function RemoveButton({ busy, onClick, label = "Löschen" }) {
  return (
    <button type="button" className="cmap-btn is-danger cmap-btn--end" disabled={busy} onClick={onClick}>
      {label}
    </button>
  );
}

const INSTRUCTION_HINT = "z. B. Antworte knapp, immer mit Fundstelle und Stand.";

/**
 * „Bearbeiten“ eines Workflows: Name, Beschreibung, Modell (leer = wie °_Agent),
 * Anweisung; Speichern, Abbrechen, Löschen in einer Zeile.
 */
function WorkflowForm({ workflow, agentModel, suggestions, busy, onSave, onRemove, onCancel }) {
  const [ask, setAsk] = useState(false);
  const [label, setLabel] = useState(workflow.label);
  const [desc, setDesc] = useState(workflow.description || "");
  const [model, setModel] = useState(workflow.model || "");
  const [text, setText] = useState(workflow.instructions || "");
  const clean = model.trim();
  const valid = !clean || clean.includes("/");
  const patch = {};
  if (label.trim() !== workflow.label) patch.label = label.trim();
  if (desc.trim() !== (workflow.description || "")) patch.description = desc.trim();
  if (clean !== (workflow.model || "")) patch.model = clean;
  if (text.trim() !== (workflow.instructions || "")) patch.instructions = text.trim();
  const dirty = Object.keys(patch).length > 0;
  return (
    <div className="cmap-form">
      <form
        className="cmap-subform"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid && dirty && !busy && label.trim()) void onSave(patch);
        }}
      >
        <label className="cmap-field">
          Name
          <input type="text" value={label} maxLength={40} onChange={(e) => setLabel(e.target.value)} />
        </label>
        <label className="cmap-field">
          Aufgabe
          <input
            type="text"
            value={desc}
            maxLength={300}
            onChange={(e) => setDesc(e.target.value)}
            placeholder="Was genau tut dieser Workflow? Danach wählt Glyph das Modell."
          />
        </label>
        <label className="cmap-field">
          Modell
          <input
            type="text"
            list="cmap-model-ideas"
            value={model}
            onChange={(e) => setModel(e.target.value)}
            spellCheck={false}
            autoComplete="off"
            placeholder={
              agentModel === "automatisch"
                ? "leer = automatisch"
                : agentModel
                  ? `leer = wie °_Agent (${agentModel})`
                  : "leer = wie °_Agent"
            }
          />
          <datalist id="cmap-model-ideas">
            {suggestions.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
          <span className={`cmap-hint${valid ? "" : " is-error"}`}>
            {valid ? "OpenRouter-Modell mit Schrägstrich, z. B. anbieter/modell." : "Bitte mit Schrägstrich angeben oder leeren."}
          </span>
        </label>
        <label className="cmap-field">
          Anweisung
          <textarea
            rows={3}
            value={text}
            maxLength={4000}
            onChange={(e) => setText(e.target.value)}
            placeholder={INSTRUCTION_HINT}
          />
          <span className="cmap-hint">Gilt für jede Antwort in diesem Workflow. Leer = keine.</span>
        </label>
        <div className="cmap-actions">
          <button type="submit" className="cmap-btn is-primary" disabled={busy || !valid || !dirty || !label.trim()}>
            Speichern
          </button>
          <button type="button" className="cmap-btn" onClick={onCancel}>
            Abbrechen
          </button>
          <RemoveButton busy={busy} onClick={() => setAsk(true)} />
        </div>
      </form>
      {ask ? (
        <ConfirmRemove
          busy={busy}
          onRemove={onRemove}
          onKeep={() => setAsk(false)}
          confirmLabel="Löschen"
          question={
            workflow.id === "vault"
              ? `${workflow.label} löschen? Er verschwindet aus Karte und Chat. Die Ordnerrechte von °_Agent bleiben, die Ordner auch.`
              : `${workflow.label} löschen? Seine Verbindungen zu Ordnern und Diensten gehen mit, die Ordner selbst bleiben.`
          }
        />
      ) : null}
    </div>
  );
}

/** Neuer Workflow: „Arbeitet wie“, Name, Beschreibung, Anweisung. */
function NewWorkflowForm({ modules, busy, onCreate, onCancel }) {
  const [label, setLabel] = useState("");
  const [base, setBase] = useState(modules[0]?.id || "search");
  const [desc, setDesc] = useState("");
  const [text, setText] = useState("");
  const note = modules.find((b) => b.id === base)?.note || "";
  return (
    <div className="cmap-form">
      <form
        className="cmap-subform"
        onSubmit={(e) => {
          e.preventDefault();
          if (label.trim() && !busy) {
            void onCreate({ label: label.trim(), base, description: desc.trim(), instructions: text.trim() });
          }
        }}
      >
        <label className="cmap-field">
          Arbeitet wie
          <select value={base} onChange={(e) => setBase(e.target.value)}>
            {modules.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label}
              </option>
            ))}
          </select>
          <span className="cmap-hint">{note}</span>
        </label>
        <label className="cmap-field">
          Name
          <input
            type="text"
            value={label}
            maxLength={40}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="z. B. Audit-Recherche"
            autoFocus
          />
        </label>
        <label className="cmap-field">
          Aufgabe
          <input
            type="text"
            value={desc}
            maxLength={300}
            onChange={(e) => setDesc(e.target.value)}
            placeholder="Was genau tut dieser Workflow? Danach wählt Glyph das Modell."
          />
        </label>
        <label className="cmap-field">
          Anweisung (optional)
          <textarea rows={3} value={text} maxLength={4000} onChange={(e) => setText(e.target.value)} placeholder={INSTRUCTION_HINT} />
        </label>
        <p className="cmap-note is-soft">
          Danach verbindest du Ordner und Web-Dienste und wählst bei Bedarf ein eigenes Modell. Der Workflow
          erscheint im Chat unter den Modi.
        </p>
        <div className="cmap-actions">
          <button type="submit" className="cmap-btn is-primary" disabled={busy || !label.trim()}>
            Workflow anlegen
          </button>
          <button type="button" className="cmap-btn" onClick={onCancel}>
            Abbrechen
          </button>
        </div>
      </form>
    </div>
  );
}

/** Eigene Web-Quelle: Name, Websites, Suchmaschine; neu auch gleich verbinden. */
function SourceForm({ source, flows, busy, onSave, onRemove, onCancel }) {
  const [ask, setAsk] = useState(false);
  const [label, setLabel] = useState(source?.label || "");
  const [sites, setSites] = useState((source?.domains || []).join("\n"));
  const [engine, setEngine] = useState(source?.engine || "both");
  const [pick, setPick] = useState(() => new Set());
  const domains = sites
    .split(/[\s,;]+/)
    .map((d) => d.trim())
    .filter(Boolean);
  const isNew = !source;
  const dirty =
    isNew ||
    label.trim() !== source.label ||
    engine !== source.engine ||
    domains.join(",") !== source.domains.join(",");
  return (
    <div className="cmap-form">
      <form
        className="cmap-subform"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy && label.trim() && domains.length && dirty) {
            void onSave({ label: label.trim(), domains, engine, ...(isNew ? { workflows: [...pick] } : {}) });
          }
        }}
      >
        <label className="cmap-field">
          Name
          <input
            type="text"
            value={label}
            maxLength={40}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="z. B. DGUV und BAuA"
            autoFocus={isNew}
          />
        </label>
        <label className="cmap-field">
          Websites
          <textarea
            rows={3}
            value={sites}
            onChange={(e) => setSites(e.target.value)}
            spellCheck={false}
            placeholder={"dguv.de\nbaua.de"}
          />
          <span className="cmap-hint">Eine je Zeile. Gesucht wird nur auf diesen Seiten.</span>
        </label>
        <label className="cmap-field">
          Suche über
          <select value={engine} onChange={(e) => setEngine(e.target.value)}>
            {ENGINES.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </select>
        </label>
        {isNew && flows.length ? (
          <fieldset className="cmap-fieldset">
            <legend>Gleich verbinden mit</legend>
            {flows.map((w) => (
              <label key={w.id} className="cmap-check">
                <input
                  type="checkbox"
                  checked={pick.has(w.id)}
                  onChange={(e) =>
                    setPick((cur) => {
                      const next = new Set(cur);
                      if (e.target.checked) next.add(w.id);
                      else next.delete(w.id);
                      return next;
                    })
                  }
                />
                {w.label}
              </label>
            ))}
          </fieldset>
        ) : null}
        <div className="cmap-actions">
          <button type="submit" className="cmap-btn is-primary" disabled={busy || !label.trim() || !domains.length || !dirty}>
            {isNew ? "Quelle anlegen" : "Speichern"}
          </button>
          <button type="button" className="cmap-btn" onClick={onCancel}>
            Abbrechen
          </button>
          {onRemove ? <RemoveButton busy={busy} onClick={() => setAsk(true)} /> : null}
        </div>
      </form>
      {onRemove && ask ? (
        <ConfirmRemove
          busy={busy}
          onRemove={onRemove}
          onKeep={() => setAsk(false)}
          confirmLabel="Löschen"
          question={`${source.label} löschen? Alle Workflows verlieren diese Quelle.`}
        />
      ) : null}
    </div>
  );
}

/** „+ Hinzufügen“: was soll neu dazukommen? */
function AddChooser({ onChoose }) {
  const choices = [
    { id: "newwf", label: "Workflow", note: "Neuer Workflow mit Name, Ordnern, Diensten, Modell und Anweisung." },
    { id: "newsvc", label: "Web-Quelle", note: "Suche nur auf bestimmten Websites, z. B. Behörden oder Normen." },
    { id: "new", label: "Ordner", note: "Ordner anbinden und einem Workflow oder Grok Build freigeben." },
  ];
  return (
    <ul className="cmap-providers cmap-choices">
      {choices.map((c) => (
        <li key={c.id}>
          <button type="button" className="cmap-choice" onClick={() => onChoose(c.id)}>
            <strong>{c.label}</strong>
            <span>{c.note}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** PUT /api/bindings; gibt { data } oder { error } zurück. */
async function putBindings(body) {
  try {
    const res = await fetch("/api/bindings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { error: data.error || `HTTP ${res.status}` };
    if (data?.modelsApply) {
      const live = applyLiveStatus(data.modelsApply);
      if (!live.ok) return { data, error: live.text };
    }
    return { data };
  } catch (e) {
    return { error: e.message || String(e) };
  }
}

const viaWord = (modelId) => (hopFromModelId(modelId) === "direct" ? "direkt" : "über Router");

/** Ein Anbieter (Direkt oder Router): Adresse und Schlüssel, eingeklappt als eine Zeile. */
function ProviderRow({ hop, bindings, busy, onPut }) {
  const row = hopRow(bindings, hop);
  const [open, setOpen] = useState(false);
  const [host, setHost] = useState(row.host);
  const [key, setKey] = useState("");
  const [ask, setAsk] = useState(false);
  const isRouter = hop === "router";
  const label = isRouter ? "Router" : "Direkt";
  const dirty = host.trim() !== row.host || Boolean(key.trim());

  if (!open) {
    return (
      <li className="cmap-provider">
        <div>
          <strong>{label}</strong>
          <span>
            {row.hostShort} · {row.keySet ? `Schlüssel ${row.masked}` : "kein Schlüssel"}
          </span>
        </div>
        <button
          type="button"
          className="cmap-btn"
          onClick={() => {
            setHost(row.host);
            setKey("");
            setAsk(false);
            setOpen(true);
          }}
        >
          Ändern
        </button>
      </li>
    );
  }

  return (
    <li className="cmap-provider is-open">
      <form
        className="cmap-subform"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!dirty || busy) return;
          const body = {};
          if (host.trim() !== row.host) body[row.urlId] = host.trim();
          if (key.trim()) body[row.keyId] = key.trim();
          if (await onPut(body, `${label} gespeichert.`)) {
            setKey("");
            setOpen(false);
          }
        }}
      >
        <strong>{label}</strong>
        <label className="cmap-field">
          Adresse
          <input
            type="url"
            list={isRouter ? "cmap-router-hosts" : undefined}
            value={host}
            spellCheck={false}
            autoComplete="off"
            placeholder={isRouter ? ROUTER_HOST_OPENROUTER : DIRECT_HOST_DEFAULT}
            onChange={(e) => setHost(e.target.value)}
          />
          {isRouter ? (
            <datalist id="cmap-router-hosts">
              <option value={ROUTER_HOST_OPENROUTER}>OpenRouter</option>
              <option value={ROUTER_HOST_ORCA}>Orca</option>
            </datalist>
          ) : null}
        </label>
        <label className="cmap-field">
          Schlüssel
          <input
            type="password"
            value={key}
            autoComplete="off"
            placeholder={row.keySet ? `${row.masked} – leer lassen = behalten` : "Schlüssel eintragen"}
            onChange={(e) => setKey(e.target.value)}
          />
        </label>
        <div className="cmap-actions">
          <button type="submit" className="cmap-btn is-primary" disabled={busy || !dirty}>
            Speichern
          </button>
          <button type="button" className="cmap-btn" onClick={() => setOpen(false)}>
            Abbrechen
          </button>
          {row.keySet ? <RemoveButton busy={busy} onClick={() => setAsk(true)} /> : null}
        </div>
        {ask ? (
          <div className="cmap-confirm">
            <span>Schlüssel für {label} löschen? Ohne Schlüssel antwortet dieser Weg nicht mehr.</span>
            <button
              type="button"
              className="cmap-btn is-danger"
              disabled={busy}
              onClick={async () => {
                if (await onPut({ [row.keyId]: "" }, `Schlüssel für ${label} entfernt.`)) setOpen(false);
              }}
            >
              Löschen
            </button>
            <button type="button" className="cmap-btn" onClick={() => setAsk(false)}>
              Behalten
            </button>
          </div>
        ) : null}
      </form>
    </li>
  );
}

/**
 * „Bearbeiten“ bei °_Agent: Modell und Ersatzmodell, darunter die beiden
 * Anbieter als Zeilen. Gleicher Aufbau wie bei den Workflows.
 */
/** Modell-Scout (glyph-agent /scout) über die Bridge; gibt { data } oder { error } zurück. */
async function callScout(method, path = "", body) {
  try {
    const res = await fetch(`/api/scout${path}`, {
      method,
      cache: "no-store",
      ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) return { error: data.error || `HTTP ${res.status}` };
    return { data };
  } catch (e) {
    return { error: e.message || String(e) };
  }
}

const CAP_WORDS = { sparsam: "Sparsam", normal: "Normal", grosszuegig: "Großzügig" };
const BASE_WORDS = { search: "Search", write: "Write", vault: "Vault", swarm: "Swarm" };
const usd = (n) => String(n).replace(".", ",");
/** Preis wie bei OpenRouter: 2 Nachkommastellen, kleine Beträge 3. */
const price = (n) => Number(n || 0).toFixed(Number(n) >= 0.1 ? 2 : 3);


/** Kurzzeile für °_Agent: „Modellwahl: automatisch · Sparsam“. */
export function scoutLine(scout) {
  const s = scout?.settings;
  if (!s) return "";
  if (s.mode !== "auto") return "Modellwahl: manuell";
  const st = scout.budget?.state;
  const free =
    st === "empty"
      ? " · Guthaben leer: kostenlose Modelle"
      : st === "cap"
        ? " · Monatsgrenze erreicht: kostenlose Modelle"
        : st === "reserve"
          ? " · Guthaben unter der Grenze: kostenlose Modelle"
          : "";
  return `Modellwahl: automatisch · ${CAP_WORDS[s.cap] || s.cap}${free}`;
}

/** Automatische Wahl für eine Workflow-Art (oder null). */
export function scoutPick(scout, base) {
  if (scout?.settings?.mode !== "auto") return null;
  return scout?.choices?.[base] || scout?.choices?.search || null;
}

function scoutAge(ts) {
  if (!ts) return "noch nicht abgeglichen";
  const min = Math.max(0, Math.round((Date.now() / 1000 - ts) / 60));
  return min < 1 ? "gerade abgeglichen" : min < 90 ? `abgeglichen vor ${min} Min.` : `abgeglichen vor ${Math.round(min / 60)} Std.`;
}

/** Modellwahl: Automatisch/Manuell, Kostenrahmen, Monatsgrenze, Entscheider. */
function ScoutForm({ scout, onScout }) {
  const s = scout?.settings || {};
  const auto = s.mode === "auto";
  const savedMonthly = s.monthly ? usd(s.monthly) : "";
  const savedLow = s.reserve_low ? usd(s.reserve_low) : "";
  const savedHigh = s.reserve_high ? usd(s.reserve_high) : "";
  const [cap, setCap] = useState(s.cap || "sparsam");
  const [monthly, setMonthly] = useState(savedMonthly);
  const [low, setLow] = useState(savedLow);
  const [high, setHigh] = useState(savedHigh);
  const [decider, setDecider] = useState(s.decider !== false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const dirty =
    cap !== (s.cap || "sparsam") ||
    monthly.trim() !== savedMonthly ||
    low.trim() !== savedLow ||
    high.trim() !== savedHigh ||
    decider !== (s.decider !== false);

  async function send(method, path, body, message) {
    setBusy(true);
    setErr("");
    setOk("");
    const r = await callScout(method, path, body);
    setBusy(false);
    if (r.error) {
      setErr(r.error);
      return;
    }
    onScout?.(r.data);
    setOk(message);
  }

  if (!scout) {
    return <p className="cmap-note is-soft">Modellwahl wird geladen …</p>;
  }
  const picks = Object.entries(BASE_WORDS).filter(([b]) => scout.choices?.[b]);
  return (
    <form
      className="cmap-subform"
      onSubmit={(e) => {
        e.preventDefault();
        if (!dirty || busy) return;
        void send(
          "PATCH",
          "",
          { cap, monthly: monthly.trim() || null, reserve_low: low.trim() || 0, reserve_high: high.trim() || 0, decider },
          "Gespeichert.",
        );
      }}
    >
      <div className="cmap-seg" role="group" aria-label="Modellwahl">
        <button
          type="button"
          className={`cmap-btn${auto ? " is-primary" : ""}`}
          aria-pressed={auto}
          disabled={busy}
          onClick={() => !auto && void send("PATCH", "", { mode: "auto" }, "Automatik an.")}
        >
          Automatisch
        </button>
        <button
          type="button"
          className={`cmap-btn${auto ? "" : " is-primary"}`}
          aria-pressed={!auto}
          disabled={busy}
          onClick={() => auto && void send("PATCH", "", { mode: "manual" }, "Feste Modelle gelten.")}
        >
          Manuell
        </button>
      </div>
      {auto ? (
        <>
          <label className="cmap-field">
            Kostenrahmen
            <select value={cap} onChange={(e) => setCap(e.target.value)}>
              {(scout.caps || []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label} – bis {usd(c.usd_per_million)} $ je Mio. Token
                </option>
              ))}
            </select>
          </label>
          <label className="cmap-field">
            Monatsgrenze in $
            <input
              type="text"
              inputMode="decimal"
              value={monthly}
              spellCheck={false}
              autoComplete="off"
              placeholder="keine – nur das Guthaben zählt"
              onChange={(e) => setMonthly(e.target.value)}
            />
          </label>
          <div className="cmap-field-pair">
            <label className="cmap-field">
              Kostenlos unter $
              <input
                type="text"
                inputMode="decimal"
                value={low}
                spellCheck={false}
                autoComplete="off"
                placeholder="aus"
                onChange={(e) => setLow(e.target.value)}
              />
            </label>
            <label className="cmap-field">
              Bezahlt wieder ab $
              <input
                type="text"
                inputMode="decimal"
                value={high}
                spellCheck={false}
                autoComplete="off"
                placeholder="aus"
                onChange={(e) => setHigh(e.target.value)}
              />
            </label>
          </div>
          <label className="cmap-check">
            <input type="checkbox" checked={decider} onChange={(e) => setDecider(e.target.checked)} />
            Schwierigkeit vorab einschätzen lassen{scout.decider ? ` (${scout.decider.split("/").pop()})` : ""}
          </label>
          {picks.length ? (
            <ul className="cmap-scout-picks">
              {picks.map(([b, word]) => {
                const c = scout.choices[b];
                return (
                  <li key={b}>
                    <strong>{word}</strong>
                    <span>{c.model}</span>
                    <span>
                      {c.free
                        ? "kostenlos"
                        : `${usd(price(c.in_per_m))} / ${usd(price(c.out_per_m))} $ je Mio. Token (Eingabe / Ausgabe)`}
                    </span>

                  </li>
                );
              })}
            </ul>
          ) : null}
          <p className="cmap-note is-soft">
            {scoutAge(scout.last_run)}
            {scout.model_count ? ` · ${scout.model_count} Modelle geprüft` : ""}
            {scout.budget?.balance_now != null ? ` · Guthaben ${usd(Number(scout.budget.balance_now).toFixed(2))} $` : ""}
            {scout.budget?.usage_monthly != null ? ` · diesen Monat ${usd(Number(scout.budget.usage_monthly).toFixed(2))} $` : ""}
          </p>
          {scout.last_error ? <p className="cmap-note is-error">{scout.last_error}</p> : null}
          <div className="cmap-actions">
            <button type="submit" className="cmap-btn is-primary" disabled={busy || !dirty}>
              Speichern
            </button>
            <button
              type="button"
              className="cmap-btn"
              disabled={busy}
              onClick={() => void send("POST", "/refresh", null, "Abgeglichen.")}
            >
              Jetzt abgleichen
            </button>
          </div>
        </>
      ) : (
        <p className="cmap-note is-soft">
          Automatisch: °_Agent wählt je Workflow selbst, beginnt beim günstigsten brauchbaren Modell und nimmt bei
          leerem Guthaben kostenlose. Ein im Workflow eingetragenes Modell gilt immer.
        </p>
      )}
      {err ? (
        <p className="cmap-note is-error" role="alert">
          {err}
        </p>
      ) : null}
      {ok ? (
        <p className="cmap-feedback" role="status">
          {ok}
        </p>
      ) : null}
    </form>
  );
}

function AgentForm({ bindings, onBindingsChange, scout, onScout, onDone, onCancel }) {
  const shown = modelsForHead(bindings, "agent");
  const [primary, setPrimary] = useState(shown.primary);
  const [fallback, setFallback] = useState(shown.fallback);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const p = primary.trim();
  const fb = fallback.trim();
  const dirty = p !== shown.primary || fb !== String(shown.fallback || "").trim();

  async function put(body, message) {
    setBusy(true);
    setErr("");
    setOk("");
    const r = await putBindings(body);
    setBusy(false);
    if (r.data) onBindingsChange?.(r.data);
    if (r.error) {
      setErr(r.error);
      return false;
    }
    setOk(message);
    return true;
  }

  async function test() {
    setBusy(true);
    setErr("");
    setOk("");
    try {
      const hop = hopFromModelId(p) === "direct" ? "direct" : "openrouter";
      const res = await fetch("/api/models/probe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: p, hop }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) throw new Error(data.error || `HTTP ${res.status}`);
      setOk(`Test ok: ${p} antwortet (${viaWord(p)}).`);
    } catch (e) {
      setErr(`Test fehlgeschlagen: ${e.message || String(e)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="cmap-form">
      <p className="cmap-h4">Modellwahl</p>
      <ScoutForm scout={scout} onScout={onScout} />

      <p className="cmap-h4 cmap-form-sep">{scout?.settings?.mode === "auto" ? "Feste Modelle (wenn die Automatik nichts findet)" : "Feste Modelle"}</p>
      <form
        className="cmap-subform"
        onSubmit={async (e) => {
          e.preventDefault();
          const patch = buildModelsPatch({ absorb: "agent", primary: p, fallback: fb });
          if (!patch) {
            setErr("Bitte ein Modell eintragen.");
            return;
          }
          if (await put(patch, "Modell gespeichert.")) onDone?.("Modell von °_Agent gespeichert.");
        }}
      >
        <label className="cmap-field">
          Modell
          <input
            type="text"
            value={primary}
            spellCheck={false}
            autoComplete="off"
            placeholder="anbieter/modell"
            onChange={(e) => setPrimary(e.target.value)}
          />
          {p ? <span className="cmap-hint">läuft {viaWord(p)}</span> : null}
        </label>
        <label className="cmap-field">
          Ersatzmodell
          <input
            type="text"
            value={fallback}
            spellCheck={false}
            autoComplete="off"
            placeholder="springt ein, wenn das Modell nicht antwortet"
            onChange={(e) => setFallback(e.target.value)}
          />
          {fb ? <span className="cmap-hint">läuft {viaWord(fb)}</span> : null}
        </label>
        <p className="cmap-note is-soft">Mit Schrägstrich über den Router, ohne direkt beim Anbieter.</p>
        <div className="cmap-actions">
          <button type="submit" className="cmap-btn is-primary" disabled={busy || !p || !dirty}>
            Speichern
          </button>
          <button type="button" className="cmap-btn" disabled={busy || !p} onClick={() => void test()}>
            Testen
          </button>
          <button type="button" className="cmap-btn" onClick={onCancel}>
            Abbrechen
          </button>
        </div>
      </form>

      <p className="cmap-h4 cmap-form-sep">Anbieter</p>
      <ul className="cmap-providers">
        <ProviderRow hop="direct" bindings={bindings} busy={busy} onPut={put} />
        <ProviderRow hop="router" bindings={bindings} busy={busy} onPut={put} />
      </ul>

      {err ? (
        <p className="cmap-note is-error" role="alert">
          {err}
        </p>
      ) : null}
      {ok ? (
        <p className="cmap-feedback" role="status">
          {ok}
        </p>
      ) : null}
    </div>
  );
}

/** „+ Ordner anbinden“ (oben): neuer Ordner mit Zugang und Recht. */
function AttachForm({ heads, busy, onAttach, onCancel }) {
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
          {heads.map((h) => (
            <option key={h.id} value={h.id}>
              {h.label}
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
function FolderForm({ item, agentReads = true, busy, onSave, onDetach, onCancel }) {
  const [first, setFirst] = useState(Boolean(item.primary));
  const [confirm, setConfirm] = useState(false);
  /* „Zuerst nehmen“ nur, wo °_Agent den Ordner lesen darf; sonst gibt es nichts zu speichern. */
  const canFirst = agentReads && !item.primary;
  return (
    <form
      className="cmap-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!first || !canFirst || busy) return;
        void onSave({ primary: true });
      }}
    >
      {canFirst ? (
        <label className="cmap-check">
          <input type="checkbox" checked={first} onChange={(e) => setFirst(e.target.checked)} />
          Zuerst nehmen
        </label>
      ) : null}
      <div className="cmap-actions">
        {canFirst ? (
          <button type="submit" className="cmap-btn is-primary" disabled={busy || !first}>
            Speichern
          </button>
        ) : null}
        <button type="button" className="cmap-btn" onClick={onCancel}>
          Abbrechen
        </button>
        <RemoveButton busy={busy} label="Entfernen" onClick={() => setConfirm(true)} />
      </div>
      {confirm ? (
        <ConfirmRemove
          busy={busy}
          onRemove={onDetach}
          onKeep={() => setConfirm(false)}
          question="Ordner von der Karte nehmen? Alle seine Verbindungen gehen, die Dateien bleiben unberührt."
        />
      ) : null}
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
  /** Modell-Scout: Automatik/Manuell und aktuelle Wahl (nur Mac). */
  const [scout, setScout] = useState(null);
  /** Dienste + Modell je Workflow (glyph-agent /workflows). */
  const [wfSettings, setWfSettings] = useState(null);
  const [wfBusy, setWfBusy] = useState(false);
  /** Ordner, dessen letzte Verbindung gerade getrennt wurde (Angebot: von der Karte nehmen). */
  const [orphan, setOrphan] = useState(null);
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
  const panelRef = useRef(null);

  /*
   * Steht links ein Formular-Kasten, beginnt rechts der erste Verbindungs-
   * Kasten auf derselben Oberkante; „Verbindungen (n)“ steht darüber.
   */
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return undefined;
    const align = () => {
      const main = panel.querySelector(":scope > .cmap-panel-main");
      const links = panel.querySelector(":scope > .cmap-panel-links");
      const form = main?.querySelector(":scope > .cmap-form");
      if (!links) return;
      links.style.paddingTop = "";
      const sideBySide = main && Math.abs(main.getBoundingClientRect().top - links.getBoundingClientRect().top) < 2;
      const box = links.querySelector(".cmap-list, .cmap-note");
      if (!form || !sideBySide || !box) return;
      const formTop = form.getBoundingClientRect().top - main.getBoundingClientRect().top;
      const boxTop = box.getBoundingClientRect().top - links.getBoundingClientRect().top;
      links.style.paddingTop = `${Math.max(0, Math.round(formTop - boxTop))}px`;
    };
    align();
    const ro = new ResizeObserver(align);
    ro.observe(panel);
    const main = panel.querySelector(":scope > .cmap-panel-main");
    if (main) ro.observe(main);
    return () => ro.disconnect();
  });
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
    setOrphan(null);
  }, []);

  const loadAll = useCallback(async () => {
    setLoadErr("");
    try {
      const res = await fetch("/api/web/anbindungen", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setModels({ model: data.model || "", fallback: data.fallback || "" });
        if (web && data.workflows) setWfSettings({ workflows: data.workflows, order: data.order, services: data.services });
      }
    } catch {
      /* Modellname ist nur Anzeige */
    }
    if (web) return;
    void vaults.refresh();
    void callScout("GET").then((r) => {
      if (r.data) setScout(r.data);
    });
    try {
      const res = await fetch("/api/workflows", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setWfSettings(data);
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
  const workflows = useMemo(() => workflowsFor({ web, registry: wfSettings }), [web, wfSettings]);
  const modules = useMemo(() => normalizeRegistry(wfSettings).modules, [wfSettings]);

  const services = useMemo(() => servicesFor(wfSettings), [wfSettings]);
  const folderHeads = useMemo(() => folderHeadsFor(wfSettings), [wfSettings]);
  const headLabel = (h) => HEAD_LABELS[h] || workflows.find((w) => w.id === h)?.label || h;
  const shown = useMemo(() => {
    const list = filterBindItems(items, { query, kind: "vault" });
    return [...list].sort((a, b) => (a.enabled === false) - (b.enabled === false));
  }, [items, query]);
  const shownIds = useMemo(() => new Set(shown.map((it) => fk(it.id))), [shown]);
  const folderLinks = useMemo(() => connectionsOf(items, folderHeads), [items, folderHeads]);
  /** Alle Linien mit Knotenschlüsseln (Ordner als f:…). */
  const allLinks = useMemo(
    () =>
      mapLinks(items, { web, registry: wfSettings }).map((l) =>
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
    const s = services.find((x) => x.id === key);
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
    pauseSelection();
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
      setWfSettings(data);
      announceWorkflows();
      return true;
    } catch (e) {
      setLoadErr(e.message || String(e));
      return false;
    } finally {
      setWfBusy(false);
    }
  }

  /** Chat-Modusliste neu laden lassen (App hört auf dieses Ereignis). */
  function announceWorkflows() {
    try {
      window.dispatchEvent(new CustomEvent("glyph:workflows-changed"));
    } catch {
      /* ignore */
    }
  }

  /** Anlegen/Ändern/Löschen von Workflows und Web-Quellen; liefert die Antwort oder null. */
  async function callRegistry(path, method, body) {
    setWfBusy(true);
    setLoadErr("");
    try {
      const res = await fetch(path, {
        method,
        headers: { "Content-Type": "application/json" },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setWfSettings(data);
      announceWorkflows();
      return data;
    } catch (e) {
      setLoadErr(e.message || String(e));
      return null;
    } finally {
      setWfBusy(false);
    }
  }

  const servicesOf = (wfId) => wfSettings?.workflows?.[wfId]?.services || [];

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
    usesServices(wfId, wfSettings)
      ? services.filter((x) => !servicesOf(wfId).includes(x.id)).map((x) => ({
          key: `svc:${x.id}`,
          id: x.id,
          label: x.label,
          mode: "unbound",
          kind: "service",
        }))
      : [];

  /** Workflows, die einen Dienst noch nicht aufrufen (für + Verbinden am Dienst). */
  const flowTargets = (svcId) =>
    workflows
      .filter((w) => w.base !== "vault" && !servicesOf(w.id).includes(svcId))
      .map((w) => ({ key: `wf:${w.id}`, id: w.id, label: w.label, mode: "unbound", kind: "workflow" }));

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
    <>
      <p role="status" className={feedback ? "cmap-feedback" : "cmap-sr"}>
        {feedback}
      </p>
      {orphan && !web ? (
        <div className="cmap-confirm">
          <span>
            {orphan.label} hat keine Verbindung mehr. Von der Karte nehmen? Die Dateien bleiben unberührt.
          </span>
          <button
            type="button"
            className="cmap-btn is-danger"
            disabled={busy}
            onClick={async () => {
              const gone = orphan;
              if (await vaults.detach(gone.id)) {
                setOrphan(null);
                if (sel?.type === "folder" && sel.id === gone.id) setSel(null);
                setFeedback(`${gone.label} von der Karte genommen.`);
              }
            }}
          >
            Von der Karte nehmen
          </button>
          <button type="button" className="cmap-btn" onClick={() => setOrphan(null)}>
            Behalten
          </button>
        </div>
      ) : null}
    </>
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
                      aria-label={`Verbindung mit ${labelOf(other)} trennen`}
                      title="Verbindung trennen"
                      onClick={async () => {
                        const isFolder = l.to.startsWith("f:");
                        const last =
                          isFolder && !allLinks.some((x) => x.to === l.to && x.from !== l.from);
                        const ok =
                          l.mode === "call"
                            ? await setService(l.from, l.to, false)
                            : await setRight(l.to.slice(2), headOf(l.from), "unbound");
                        if (ok) {
                          setFeedback(`Verbindung ${labelOf(l.from)} → ${labelOf(l.to)} getrennt (war ${rightWord(l.mode)}).`);
                          setOrphan(last ? { id: l.to.slice(2), label: labelOf(l.to) } : null);
                        }
                      }}
                    >
                      <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true" focusable="false">
                        <path d="M2 2 8 8M8 2 2 8" />
                      </svg>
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
    if (editor === "add" && !web) {
      return (
        <div className="cmap-panel-main">
          <p className="cmap-kicker">Hinzufügen</p>
          <h3>Was soll dazukommen?</h3>
          <AddChooser onChoose={(id) => setEditor(id)} />
        </div>
      );
    }

    if (editor === "newwf" && !web) {
      return (
        <div className="cmap-panel-main">
          <p className="cmap-kicker">Neuer Workflow</p>
          <h3>Workflow anlegen</h3>
          <NewWorkflowForm
            modules={modules}
            busy={busy}
            onCancel={() => setEditor(null)}
            onCreate={async (spec) => {
              const data = await callRegistry("/api/workflows", "POST", spec);
              if (data?.id) {
                setEditor(null);
                setSel({ type: "wf", id: data.id });
                setFeedback("Workflow angelegt. Jetzt Ordner und Dienste verbinden.");
              }
            }}
          />
        </div>
      );
    }

    if (editor === "newsvc" && !web) {
      return (
        <div className="cmap-panel-main">
          <p className="cmap-kicker">Neue Web-Quelle</p>
          <h3>Quelle anlegen</h3>
          <SourceForm
            flows={workflows.filter((w) => w.base !== "vault")}
            busy={busy}
            onCancel={() => setEditor(null)}
            onSave={async (spec) => {
              const data = await callRegistry("/api/websources", "POST", spec);
              if (data?.id) {
                setEditor(null);
                setSel({ type: "svc", id: data.id });
                setFeedback("Quelle angelegt.");
              }
            }}
          />
        </div>
      );
    }

    if (editor === "new" && !web) {
      return (
        <div className="cmap-panel-main">
          <p className="cmap-kicker">Neuer Ordner</p>
          <h3>Ordner anbinden</h3>
          <AttachForm
            heads={folderHeads.map((h) => ({
              id: h,
              label: h === "agent" ? "Vault (°_Agent)" : headLabel(h),
            }))}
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
            <p className="cmap-sub">
              {!web && scout?.settings?.mode === "auto" ? scoutLine(scout) : modelLine || "Modell unbekannt"}
            </p>
            <p className="cmap-note">
              {!web && scout?.settings?.mode === "auto"
                ? "Workflows ohne eigenes Modell bekommen ihr Modell automatisch."
                : "Workflows ohne eigenes Modell nutzen dieses Modell."}
              {web ? "" : " Ordner und Dienste verbindest du beim jeweiligen Workflow; Vault nutzt die Ordnerrechte von °_Agent."}
            </p>
            {!web && editor === "edit" ? (
              <AgentForm
                bindings={bindings}
                onBindingsChange={setBindings}
                scout={scout}
                onScout={setScout}
                onCancel={() => setEditor(null)}
                onDone={(msg) => {
                  setEditor(null);
                  setFeedback(msg);
                }}
              />
            ) : (
              buttons({ edit: true })
            )}
            {feedbackLine}
          </div>
          <div className="cmap-panel-links">
            <p className="cmap-h4">Workflows ({workflows.length})</p>
            {workflows.length ? (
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
            ) : (
              <p className="cmap-note">Kein Workflow. Im Chat antwortet °_Agent dann allgemein.</p>
            )}
          </div>
        </>
      );
    }

    if (sel?.type === "wf") {
      const w = workflows.find((x) => x.id === sel.id);
      if (!w) return null;
      const own = w.model || "";
      const baseLabel = w.moduleLabel;
      const suggestions = [bindings?.models?.shared?.primary, bindings?.models?.shared?.fallback].filter(
        (m) => typeof m === "string" && m.includes("/"),
      );
      return (
        <>
          <div className="cmap-panel-main">
            <p className="cmap-kicker">{w.label === baseLabel ? "Workflow" : `Workflow · arbeitet wie ${baseLabel}`}</p>
            <h3>{w.label}</h3>
            <p className="cmap-sub">
              {own
                ? `Modell: ${own}`
                : !web && scoutPick(scout, w.base)
                  ? `Modell: automatisch (${scoutPick(scout, w.base).model})`
                  : `Modell wie °_Agent${models.model ? ` (${models.model})` : ""}`}
            </p>
            <p className="cmap-note">{w.note}</p>
            {!web && w.instructions && editor !== "edit" ? (
              <p className="cmap-note is-soft cmap-quote">Anweisung: {w.instructions}</p>
            ) : null}
            {!web && editor === "edit" ? (
              <WorkflowForm
                key={w.id}
                workflow={w}
                agentModel={!web && scoutPick(scout, w.base) ? "automatisch" : models.model}
                suggestions={suggestions}
                busy={busy}
                onCancel={() => setEditor(null)}
                onSave={async (patch) => {
                  if (await patchWorkflow(w.id, patch)) {
                    setEditor(null);
                    setFeedback("Änderungen übernommen.");
                  }
                }}
                onRemove={async () => {
                  if (await callRegistry(`/api/workflows/${encodeURIComponent(w.id)}`, "DELETE")) {
                    setEditor(null);
                    setSel(null);
                    setFeedback(`${w.label} gelöscht.`);
                  }
                }}
              />
            ) : (
              buttons({ edit: true, connect: true })
            )}
            {editor === "connect" ? connectForm(w.id) : null}
            {feedbackLine}
          </div>
          {linkList(
            w.id,
            w.agentRights
              ? "Es gelten die Ordnerrechte von °_Agent."
              : w.base === "vault"
                ? "Sucht nur in den hier verbundenen Ordnern."
                : "",
          )}
        </>
      );
    }

    if (sel?.type === "svc") {
      const sv = services.find((x) => x.id === sel.id);
      if (!sv) return null;
      return (
        <>
          <div className="cmap-panel-main">
            <p className="cmap-kicker">{sv.custom ? "Eigene Web-Quelle" : "Web-Dienst"}</p>
            <h3>{sv.label}</h3>
            <p className="cmap-sub">
              {sv.custom
                ? `${sv.domains.join(", ")} · über ${ENGINES.find((x) => x.id === sv.engine)?.label || sv.engine}`
                : sv.note}
            </p>
            {!web && editor === "edit" && sv.custom ? (
              <SourceForm
                key={sv.id}
                source={sv}
                flows={[]}
                busy={busy}
                onCancel={() => setEditor(null)}
                onSave={async (patch) => {
                  if (await callRegistry(`/api/websources/${encodeURIComponent(sv.id)}`, "PATCH", patch)) {
                    setEditor(null);
                    setFeedback("Änderungen übernommen.");
                  }
                }}
                onRemove={async () => {
                  if (await callRegistry(`/api/websources/${encodeURIComponent(sv.id)}`, "DELETE")) {
                    setEditor(null);
                    setSel(null);
                    setFeedback(`${sv.label} gelöscht.`);
                  }
                }}
              />
            ) : (
              buttons({ edit: sv.custom, connect: true })
            )}
            {!web && editor === "connect" ? (
              <LinkForm
                key={`svc:${sv.id}`}
                targets={flowTargets(sv.id)}
                busy={busy}
                onSave={async (t) => {
                  if (await setService(t.id, sv.id, true)) {
                    setEditor(null);
                    setFeedback("Verbindung gespeichert.");
                  }
                }}
              />
            ) : null}
            {!sv.custom && !web ? (
              <p className="cmap-note is-soft">Fest eingebaut. Trennen geht je Workflow mit ×.</p>
            ) : null}
            {feedbackLine}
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
                agentReads={folderLinks.some(
                  (l) => l.to === it.id && l.from !== "grok" && (l.mode === "r" || l.mode === "rw"),
                )}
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
              aria-expanded={["add", "new", "newwf", "newsvc"].includes(editor)}
              onClick={() => {
                setSel(null);
                setFeedback("");
                setMaximized(false);
                setEditor((cur) => (["add", "new", "newwf", "newsvc"].includes(cur) ? null : "add"));
              }}
            >
              + Hinzufügen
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
                    : `${accLive("agent") ? "bereit" : "nicht erreichbar"}${
                        scout?.settings?.mode === "auto" ? " · automatisch" : models.model ? ` · ${models.model}` : ""
                      }`,
                  "agent",
                  currentAcc === "agent" && working ? " is-working" : "",
                )}
                <div className="cmap-group-items">
                  {workflows.map((w) =>
                    card(
                      w.id,
                      "wf",
                      w.label,
                      [w.label !== w.moduleLabel ? w.moduleLabel : "", w.model].filter(Boolean).join(" · "),
                      w.base,
                    ),
                  )}
                  {!web ? (
                    <button type="button" className="cmap-addtile" onClick={() => { setSel(null); setFeedback(""); setMaximized(false); setEditor("newwf"); }}>
                      + Workflow
                    </button>
                  ) : null}
                </div>
              </div>
            </section>

            <section className="cmap-col cmap-col--right" aria-label="Ressourcen">
              <p className="cmap-col-head">Web-Dienste</p>
              {services.map((x) => card(x.id, "svc", x.label, x.note, x.custom ? "site" : x.id))}
              {!web ? (
                <button type="button" className="cmap-addtile" onClick={() => { setSel(null); setFeedback(""); setMaximized(false); setEditor("newsvc"); }}>
                  + Web-Quelle
                </button>
              ) : null}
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
                    const parts = folderHeads.map((h) => {
                      const m = modeOf(h, it.id);
                      return m === "unbound" ? null : `${headLabel(h)}: ${rightWord(m)}`;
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
          <aside ref={panelRef} className="cmap-panel" aria-label="Details zur Auswahl">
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
