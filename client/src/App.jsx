/**
 * Glyph UI — ACP browser UI (Grok Build, ^_Code, °_Agent)
 * Copyright (c) 2026 Alexander Hubert
 * SPDX-License-Identifier: MIT
 */
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ErrorBoundary } from "./components/ErrorBoundary.jsx";
import { UpdateNotice } from "./components/UpdateNotice.jsx";
import { clearChat, loadChat, saveChat } from "./utils/chatKeep.js";

import { AssistantText } from "./components/AssistantText.jsx";
import { AssistantMeta } from "./components/AssistantMeta.jsx";
import { SourceChips } from "./components/SourceChips.jsx";
import { SourceViewer } from "./components/SourceViewer.jsx";
import { onOpenVaultSource } from "./utils/sourceOpen.js";
import { setKnownVaults, sourcesForFile } from "./utils/sourceLinks.js";
import { PlanBar } from "./components/PlanBar.jsx";
import { ContextLvlBar } from "./components/ContextLvlBar.jsx";
import { CommandOverview } from "./components/CommandOverview.jsx";
import { ExtensionsModal } from "./components/ExtensionsModal.jsx";
import { PromptHistoryPopup } from "./components/PromptHistoryPopup.jsx";
import { RewindPicker } from "./components/RewindPicker.jsx";
import { SlashHighlightedText } from "./components/SlashHighlightedText.jsx";
import { VaultSearchHits } from "./components/VaultSearchHits.jsx";
import { TaskHandoffDialog } from "./components/TaskHandoffDialog.jsx";
import { ImageLightbox } from "./components/ImageLightbox.jsx";
import {
  findSlashHighlightRanges,
  insertSlashCommand,
  isDuplicateSlashInsert,
  isHiddenAgentCommand,
  isUiReloadItem,
  isUiReloadSlash,
  rankCatalog,
  shouldOpenSkillsFromComposer,
  slashTokenAt,
  withUiReloadCommand,
} from "./utils/slash.js";
import { hardReloadUi } from "./utils/reloadUi.js";
import { webMeterHint, webMeterLabel } from "./utils/webMeter.js";
import { germanCommands, skillCallName, webSkills } from "./utils/commandText.js";
import { providerErrorSummary } from "./utils/providerError.js";
import { applyComposerMirrorMetrics } from "./utils/composerMirror.js";
import { scrollChildIntoView } from "./utils/scrollChild.js";
import {
  canFork,
  canSwarm,
  composerActionLabel,
  composerModeOptions,
  isAgentHead,
  resolveComposerAction,
} from "./utils/composerActions.js";
import {
  agentModeOptions,
  customFlow,
  customFlowHint,
  effectiveAction,
  flowLabel,
  generalChat,
  isCustomFlowId,
  seedMissing,
} from "./utils/agentFlows.js";
import {
  IconSearch,
  IconCompose,
  IconCommands,
  IconLage,
  IconBook,
  IconCalendar,
  IconWiki,
  IconWorkspace,
  IconTheme,
  IconMic,
  IconPlus,
  IconSpeaker,
  IconSpeakerOff,
  IconCopy,
  IconCheck,
  IconRefresh,
  IconSplit,
  IconHeart,
  IconKey,
  IconLogout,
  IconLink,
  IconLinkOff,
  IconRewind,
  IconDocument,
} from "./components/icons.jsx";
import { useWorkingSeconds } from "./hooks/useWorkingSeconds.js";
import {
  MAX_ATTACHMENTS_PER_MSG,
  dataTransferHasFiles,
  filesFromDataTransfer,
  formatBytes,
  isImageMime,
  revokeAttachmentPreviews,
  toWireAttachments,
  uploadAttachmentFiles,
} from "./utils/attachments.js";
import { invalidateWsToken, wsUrl } from "./utils/format.js";
import { createOfflineNotice } from "./utils/connNotice.js";
import { writeCardData } from "./utils/writeCard.js";
import WriteCard from "./components/WriteCard.jsx";
import { resolveSeat, seatFetch } from "./utils/seat.js";
import { surfaceHeaderControls, webLogout } from "./utils/webSurface.js";
import { DONATE_URL } from "./utils/donate.js";
import { modelHudText, shortModelLabel } from "./utils/assistantTrace.js";
import {
  contextFillRatio,
  estimateTokensFromTexts,
  goldFillRatio,
  isModelCompatibleWithProfile,
  PROFILE_DEFAULT_WINDOWS,
  PROMPT_OVERHEAD_TOKENS,
  packCharge,
  packMeter,
  resolveContextWindow,
  scrollMetrics,
  withPromptOverhead,
} from "./utils/contextMeter.js";
import { ToolCard } from "./components/ToolCard.jsx";
import { ChatFileDrawer } from "./components/ChatFileDrawer.jsx";
import { PermissionDialog } from "./components/PermissionDialog.jsx";
import { WebGate } from "./components/WebGate.jsx";
import { WebPasswordDialog } from "./components/WebPasswordDialog.jsx";
import { ActiveTaskBar } from "./components/ActiveTaskBar.jsx";
import ProviderSwitch from "./components/ProviderSwitch.jsx";
import { GRANT_DEMO_REQ, TASK_DEMO } from "./utils/codeGrants.js";
import {
  TRANSCRIPT_WINDOW,
  formatToolText,
  priorUserMessage,
  transcriptWindow,
  upsertToolMessage,
} from "./utils/messages.js";
import {
  isCloudModelProfile,
  modelHudFromBindings,
} from "./utils/bindingsModels.js";
import {
  isToolRunning,
  isToolTerminal,
  TOOLCARD_DEMO_MESSAGES,
} from "./utils/toolCard.js";
import { normalizeClientPlanEntries } from "./utils/plan.js";
import { loadPersistedQueue, persistQueue } from "./utils/queue.js";
import {
  loadPromptHistory,
  pushPromptHistory,
  stepPromptHistory,
} from "./utils/promptHistory.js";
import {
  rewindPointsFromMessages,
  sliceMessagesBeforeUser,
} from "./utils/rewind.js";
import {
  saveVaultSearchOn,
  defaultSelectedIds,
  selectedHits,
  normalizePreviewPayload,
  toWireSelected,
  vaultFindHttpError,
} from "./utils/vaultSearch.js";
import { LageFallback } from "./components/LageFallback.jsx";
import {
  pickRecorderMime,
  textForSpeech,
  speakWithBrowser,
  joinDictation,
  DICTATION_INTERIM_MS,
  DICTATION_INTERIM_MIN_BYTES,
} from "./utils/voice.js";
import {
  GLYPH_BUILD,
  GLYPH_BUILD_LABEL,
  GLYPH_BUILD_STAMP,
  GLYPH_VERSION,
  glyphBuildLabel,
} from "./version.js";

const GraphModal = lazyPart(() =>
  import("./components/ConnectionMap.jsx").then((m) => ({ default: m.GraphModal })),
);
const CommandLegend = lazyPart(() =>
  import("./components/CommandLegend.jsx").then((m) => ({
    default: m.CommandLegend,
  })),
);
const ActivityCalendar = lazyPart(() =>
  import("./components/ActivityCalendar.jsx").then((m) => ({
    default: m.ActivityCalendar,
  })),
);

/** Fehlt ein Teil nach einem Update: Hinweis statt Absturz, der Chat bleibt. */
function lazyPart(load) {
  return lazy(() => load().catch(() => ({ default: UpdateNotice })));
}

/** Busy + no thought/answer/tool for this long → snack “overate” (X_X). */
const SNACK_STALE_MS = 120_000;
/** Grok context poll while a turn is running (signals.json lag). */
const CONTEXT_POLL_MS = 8_000;


/** Discreet bubble clock (de-DE, local Europe/Berlin via browser zone). */
function formatMsgClock(at) {
  if (at == null || at === "") return "";
  try {
    const d = typeof at === "number" ? new Date(at) : new Date(String(at));
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

/** Selbstdarstellung für glyph-ui.com — feste Festlegung, kein Modellaufruf. */
const ABOUT_GLYPH = `**Glyph** ist dein Recherche-Assistent – ein Kollege, der erst nachschlägt und dann antwortet.

**Was Glyph für dich tut**:

- **Fachfragen beantworten (Search)** – Glyph recherchiert im Internet und antwortet mit Quellenlinks. Deine Unterlagen sieht Glyph dabei nicht.
- **Texte formulieren (Write)** – E-Mails, Berichte, Notizen: Glyph glättet deinen Text oder baut ihn nach Auftrag um, ohne Recherche und ohne etwas dazuzuerfinden.
- **Fundstellen liefern (Vault)** – durchsucht die freigegebene Wissenssammlung (PDFs, Word-Vorlagen, Notizen) und zeigt dir, wo es steht. Jede Fundstelle ist anklickbar.
- **Große Aufgaben (Swarm)** – plant, sucht in mehreren Quellen und liefert das Ergebnis mit Fundstellen.

**Gut zu wissen:** Glyph liest nur, es ändert und speichert nichts. Bitte keine Personen- oder Firmendaten eingeben.

Kurz gesagt: kein typischer Chatbot, sondern ein Searchbot.`;

/** Kurzhinweis zum Knopf „Im Vault suchen“ — feste Festlegung. */
const VAULT_HINT_TEXT = `**Im Vault suchen** ist aktiv.
Tippe deine Frage unten ein und sende ab — Glyph sucht dann in den angeschlossenen Wissenssammlungen und zeigt dir die Fundstellen zum Anklicken. Eine Fundstelle kannst du mit in die nächste Frage nehmen.`;

/** Sendearten für glyph-ui.com — feste Festlegung, kein Modellaufruf. */
const SEND_MODES_HELP = `Drei Arten, wie du mit Glyph arbeiten kannst — kurz erklärt:

**Chat** — das normale Gespräch.
Du stellst eine Frage, er antwortet. Wie ein Kollege, den man kurz etwas fragt. Für Erklärungen, kurze Nachfragen, Formulierungen. Im Zweifel immer Chat — das ist der Standard, du kannst nichts falsch machen.

**Vault** — die Suche in den angeschlossenen Wissenssammlungen.
Glyph sucht für dich — Auditberichte, Vorlagen, Notizen, PDFs — und zeigt die Fundstellen als Liste. Jede Fundstelle ist anklickbar, du landest direkt im Dokument. Und du kannst eine Fundstelle mit in die nächste Frage nehmen: dann bezieht er seine Antwort genau auf diese Stelle.

**Swarm** — für große Aufgaben, die belegt sein müssen.
Glyph plant, sucht in mehreren Quellen und liefert das Ergebnis mit Fundstellen. Bei mehrstufigen Aufgaben siehst du zuerst den Plan und bestätigst ihn — erst dann arbeitet er los. Berichte, Texte und Zusammenfassungen schreibt er für dich.

Faustregel: klein und schnell → Chat, in den Wissenssammlungen → Vault, groß oder belegt → Swarm.`;

/** Sendearten auf °_Agent — Search ist die Beschriftung, die Aktion bleibt Chat. */
const SEND_MODES_HELP_AGENT = `Vier Arten, mit Glyph zu arbeiten:

**Search** – die normale Frage.
Glyph recherchiert im Internet und antwortet mit Quellenlinks. Deine Unterlagen sieht Glyph dabei nicht – dafür gibt es Vault.

**Write** – Texte formulieren.
Text oder Stichpunkte einfügen, gern mit Auftrag wie „als E-Mail“ oder „als kurzer Bericht“. Glyph formuliert, ohne zu recherchieren, und erfindet nichts dazu. Der fertige Text steht in einem Feld zum Kopieren, darunter Knöpfe wie „Kürzer“ oder „Förmlicher“.

**Vault** – die Suche in deinen Wissenssammlungen.
Glyph durchsucht Auditberichte, Vorlagen, Notizen und PDFs und zeigt die Fundstellen als Liste. Jede Fundstelle ist anklickbar, du landest direkt im Dokument. Und du kannst eine Fundstelle mit in die nächste Frage nehmen: dann bezieht Glyph die Antwort genau auf diese Stelle.

**Swarm** – für große Aufgaben, die belegt sein müssen.
Glyph plant, sucht in mehreren Quellen und liefert das Ergebnis mit Fundstellen.

Faustregel: Antwort gesucht → Search · Text formulieren → Write · Fundstelle gesucht → Vault · groß und belegpflichtig → Swarm.`;

const COMPOSER_MODE_HELP = {
  chat: "Normale Nachricht an Glyph",
  "deep-search": "Hintergrund-Recherche mit Quellen",
  fork: "Session branchen — Text = optionale Directive",
  swarm: "Planer, Suche und Synthese mit Quellen",
  vault: "Arbeits-Vault beim Senden, Treffer in der Leiste",
  write: "Glyph formuliert deinen Text, ohne Recherche",
};

/** Hint under the mode button. °_Agent's base mode is Search, same id as Chat. */
function composerModeHint(action, agentId) {
  if ((!action || action === "chat") && isAgentHead(agentId)) {
    return "Glyph recherchiert im Web, antwortet mit Quellen";
  }
  return COMPOSER_MODE_HELP[action] || COMPOSER_MODE_HELP.chat;
}

function AppInner() {
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  /** Follow-up messages parked while Grok is working (TUI-style queue). */
  const [queue, setQueue] = useState(() => loadPersistedQueue());
  const queueRef = useRef(null);
  if (queueRef.current === null) {
    queueRef.current = queue;
  }
  /** Mirror busy/streaming so drain logic does not rely on stale closures. */
  const busyRef = useRef(false);
  const streamingRef = useRef(false);
  const drainTimerRef = useRef(null);
  /** Effektiver Server-Trace für die letzte Antwort (Provider/Modell/Tool-Status). */
  const traceRef = useRef(null);
  const drainingRef = useRef(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [sessionId, setSessionId] = useState(null);
  const [seat, setSeat] = useState(() => resolveSeat());
  const webSurface = seat === "web";
  const headerControls = surfaceHeaderControls(seat);
  const [webUnlocked, setWebUnlocked] = useState(() => seat !== "web");
  const [packAccess, setPackAccess] = useState(null);
  const [packUsed, setPackUsed] = useState(0);
  const packAccessRef = useRef(null);
  packAccessRef.current = packAccess;
  /**
   * Rolle dieser Sitzung: „owner" (Haupt-Passwort) oder „guest".
   * Kommt vom Web-Tor (/api/web-gate → access.role). Nur der Hauptzugang darf
   * Einstellungen ändern; ohne Sitzung gilt „owner", damit die Admin-Fläche
   * (kein Web-Tor) unverändert bleibt.
   */
  const webRole = webSurface
    ? packAccess?.role === "guest"
      ? "guest"
      : "owner"
    : "owner";

  /**
   * Zugang/Rolle neu laden. Nötig, sobald sich die Anmeldung ändert — beim
   * ersten Rendern ist packAccess noch null (Tor geschlossen), und vorher galt
   * dann „owner". Ein Gast hat dadurch den Schlüssel gesehen und den
   * Passwort-Dialog geöffnet bekommen, obwohl er nichts ändern darf.
   */
  const refreshWebAccess = useCallback(async () => {
    try {
      const r = await fetch("/api/web-gate", {
        credentials: "same-origin",
        cache: "no-store",
      });
      const j = await r.json().catch(() => ({}));
      setPackAccess(j?.access?.opened ? j.access : null);
      return j;
    } catch {
      return null;
    }
  }, []);
  const chargedPack = webSurface ? packCharge(packAccess, packUsed) : 0;
  const packBlockedRef = useRef(false);
  packBlockedRef.current = webSurface && packMeter(chargedPack).blocked;
  useEffect(() => {
    try {
      localStorage.removeItem("glyph-pack-used");
    } catch {
      /* alter Zähler ohne Aufladen darf nicht bleiben */
    }
  }, []);
  const [webGateHint, setWebGateHint] = useState("");
  /** Hobbyphase: auf dem Web kein Spendenknopf (bis die Antwort da ist: aus). */
  const [privateStage, setPrivateStage] = useState(true);
  const [webPasswordOpen, setWebPasswordOpen] = useState(false);
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("web-surface", webSurface);
    return () => root.classList.remove("web-surface");
  }, [webSurface]);
  useEffect(() => {
    if (seat !== "web") {
      setWebUnlocked(true);
      return undefined;
    }
    let cancelled = false;
    fetch("/api/web-gate", { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (cancelled) return;
        setWebUnlocked(Boolean(j?.ok) || j?.required === false);
        setPackAccess(j?.access?.opened ? j.access : null);
        setPrivateStage(j?.privateStage === true);
      })
      .catch(() => {
        if (!cancelled) setWebUnlocked(false);
      });
    return () => {
      cancelled = true;
    };
  }, [seat]);  /** Ausgewählter Beleg für eine gemeinsame Kopf-zu-Kopf-Aufgabe. `?handoff=demo`. */
  const [taskHandoff, setTaskHandoff] = useState(() => {
    if (typeof window === "undefined") return null;
    try {
      return new URLSearchParams(window.location.search).get("handoff") === "demo"
        ? {
            message: { text: "Apfel sitzt über dem Kopf." },
            userMessage: { text: "Bitte den Apfel-Button verschieben" },
          }
        : null;
    } catch {
      return null;
    }
  });
  const [cwd, setCwd] = useState("");
  /**
   * Active ACP agent + the catalog to switch between. Capabilities decide
   * which grok-only controls stay usable (Deep Search, sessions, calendar).
   */
  const [agent, setAgent] = useState(null);
  const [agents, setAgents] = useState([]);
  const [agentSwitching, setAgentSwitching] = useState(false);
  /** Model badge (Code/Agent): profile primary, overridden by this session's last trace. */
  const [modelHud, setModelHud] = useState(null);
  /** ^_Code: Write/Shell-Freigabe aus dem Bridge-Server (`?grant=demo`). */
  const [permissionReq, setPermissionReq] = useState(() => {
    if (typeof window === "undefined") return null;
    try {
      return new URLSearchParams(window.location.search).get("grant") === "demo"
        ? GRANT_DEMO_REQ
        : null;
    } catch {
      return null;
    }
  });
  /** ^_Code: aktiver Task-Grant (Arbeitsleiste). `?task=demo`. */
  const [activeTask, setActiveTask] = useState(() => {
    if (typeof window === "undefined") return null;
    try {
      return new URLSearchParams(window.location.search).get("task") === "demo"
        ? TASK_DEMO
        : null;
    } catch {
      return null;
    }
  });
  const refreshActiveTaskRef = useRef(() => {});
  const [messages, setMessages] = useState([]);
  /** Extra older transcript rows mounted beyond TRANSCRIPT_WINDOW. */
  const [transcriptRevealed, setTranscriptRevealed] = useState(0);
  useEffect(() => {
    setTranscriptRevealed(0);
  }, [sessionId]);
  const [input, setInput] = useState("");
  const inputRef = useRef("");
  inputRef.current = input;
  const resizeComposerRef = useRef(null);
  const [error, setError] = useState("");
  /** Ready attachments for the next send (after POST /api/attachments). */
  const [pendingAttachments, setPendingAttachments] = useState([]);
  /** Vergrößertes Bild aus der Chat-Bubble (Lightbox). */
  const [zoomedImage, setZoomedImage] = useState(null);
  const [attachBusy, setAttachBusy] = useState(false);
  /** Visual drop target on the message list (drag counter avoids flicker). */
  const [dropActive, setDropActive] = useState(false);
  const dropDepthRef = useRef(0);
  /** ACP execution plan (agent todo list) — slim bar above composer. */
  const [planEntries, setPlanEntries] = useState([]);
  const [planCollapsed, setPlanCollapsed] = useState(false);
  /** × an der Plan-Leiste: Leiste aus, Einträge bleiben unter Kalender → Tab Plan. */
  const [planBarHidden, setPlanBarHidden] = useState(false);
  const [rewindOpen, setRewindOpen] = useState(false);
  const [rewindBusy, setRewindBusy] = useState(false);
  const rewindEscAtRef = useRef(0);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyItems, setHistoryItems] = useState([]);
  const [historyIndex, setHistoryIndex] = useState(null);
  const historyDraftRef = useRef("");
  /** Live slash catalog from available_commands_update. */
  const [agentCommands, setAgentCommands] = useState([]);
  /** Flash "copied" on message action button. */
  const [copiedId, setCopiedId] = useState(null);
  const copiedTimerRef = useRef(null);
  /** Message id whose copy/speak actions are revealed (tap-to-show). */
  const [actionsMsgId, setActionsMsgId] = useState(null);
  /** Composer action: chat | deep-search | fork | swarm | vault | write. */
  const [sendAction, setSendAction] = useState(() => {
    try {
      const v = localStorage.getItem("gbt-action");
      if (
        v === "deep-search" ||
        v === "fork" ||
        v === "chat" ||
        v === "swarm" ||
        v === "vault" ||
        v === "write" ||
        isCustomFlowId(v)
      ) {
        return v;
      }
    } catch {
      /* ignore */
    }
    return "chat";
  });
  /** Workflows von °_Agent (eingebaut + eigene) aus glyph-agent /workflows (nur Mac). */
  const [agentFlows, setAgentFlows] = useState(null);
  /** Modus, mit dem gesendet wird (eigener Workflow → seine Grundart). */
  const flowAction = effectiveAction(sendAction, agentFlows);
  const activeFlow = customFlow(sendAction, agentFlows);
  const activeFlowRef = useRef(null);
  activeFlowRef.current = activeFlow;
  /** Compact mode dropdown. Gesperrte Modi fehlen. Vault nur bei °_Agent. */
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const modeMenuRef = useRef(null);
  const fileInputRef = useRef(null);
  /** °_Agent: Ordner-Suche, Modus Vault. An = Allowlist-Hubs. */
  const [vaultHits, setVaultHits] = useState(null);
  const [vaultHitOn, setVaultHitOn] = useState(() => new Set());
  const [vaultSearchBusy, setVaultSearchBusy] = useState(false);
  /** Aktueller Ordner-Scope der Trefferliste (leer = ganze Arbeits-Vault). */
  const [vaultScope, setVaultScope] = useState("");
  /** Treffer-Leiste ist bewusst zu — der Nutzer klappt sie bei Bedarf auf. */
  const [vaultHitsOpen, setVaultHitsOpen] = useState(false);
  const [vaultSearchError, setVaultSearchError] = useState("");
  const runVaultSearchRef = useRef(null);
  const vaultSearchAbortRef = useRef(null);
  const vaultLastPickedRef = useRef([]);
  /** Letzte Frage im Vault-Modus (Basis fuer "Im Ordner suchen"). */
  const vaultLastQueryRef = useRef("");
  const vaultLastPickedQueryRef = useRef("");
  const isAgentProfile =
    agent?.id === "glyph-agent" || agent?.id === "agent";
  const isGrokProfile = agent?.id === "grok" || !agent?.id;
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem("gbt-theme") === "light" ? "light" : "dark";
    } catch {
      return "dark";
    }
  });
  const [wikiRoot, setWikiRoot] = useState("");
  /** Bridge meta from /api/health (version, build, host, port, root). */
  const [bridgeMeta, setBridgeMeta] = useState(null);
  const [showLage, setShowLage] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      const q = new URLSearchParams(window.location.search);
      return (
        q.has("graph") ||
        q.has("lage") ||
        q.get("buch") === "graph" ||
        q.get("buch") === "lage"
      );
    } catch {
      return false;
    }
  });
  const [lageFocus, setLageFocus] = useState(() => {
    if (typeof window === "undefined") return "";
    try {
      const q = new URLSearchParams(window.location.search);
      return q.get("graph") || q.get("lage") || "";
    } catch {
      return "";
    }
  });
  const [legendTab, setLegendTab] = useState(() => {
    if (typeof window === "undefined") return "handbook";
    try {
      const t = new URLSearchParams(window.location.search).get("buch") || "";
      if (
        t === "vaults" ||
        t === "workspaces" ||
        t === "bindings" ||
        t === "handbook" ||
        t === "legend"
      ) {
        return t;
      }
    } catch {
      /* ignore */
    }
    return "handbook";
  });
  /** P6: content drawer — null | skills | plan | book | search (XOR; Graph closes). */
  const [drawer, setDrawer] = useState(() => {
    if (typeof window === "undefined") return null;
    try {
      const q = new URLSearchParams(window.location.search);
      if (q.has("plan") || q.has("cal")) return "plan";
      const b = q.get("buch");
      if (b && b !== "lage" && b !== "graph") return "book";
      if (q.has("sessions") || q.has("suche") || q.has("search")) return "search";
    } catch {
      /* ignore */
    }
    return null;
  });
  const openDrawer = useCallback((kind, opts = {}) => {
    if (
      kind !== "skills" &&
      kind !== "plan" &&
      kind !== "book" &&
      kind !== "search"
    ) {
      return;
    }
    setShowLage(false);
    setSlashOpen(false);
    if (kind === "skills") {
      setSlashQuery(
        opts.query != null ? String(opts.query) : "",
      );
    }
    if (kind === "book" && opts.tab) {
      setLegendTab(opts.tab);
    }
    composerRef.current?.blur?.();
    setDrawer(kind);
  }, []);
  const closeDrawer = useCallback(() => setDrawer(null), []);
  const showExtensions = drawer === "skills";
  const showCalendar = drawer === "plan";
  const showBook = drawer === "book";
  const showSearch = drawer === "search";
  /** Desk: left beside rail; Web: forced overlay-right (no chat squash). */
  const drawerSide = webSurface ? "right" : "left";
  const drawerMode = "overlay";
  /** Zitierte Quelldatei im Trennfenster (null = geschlossen). */
  const [sourceFile, setSourceFileRaw] = useState(null);
  /** Alle Quellen der Antwort, aus der die offene Quelle stammt. */
  const [sourceList, setSourceList] = useState([]);
  const messagesRef = useRef(messages);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  // Neuladen (Update, Fehler, „UI neu laden“): Chat der laufenden Sitzung
  // zurückholen. Nur Admin-Fläche — das Web bekommt keinen Schlüssel.
  const [chatKey, setChatKey] = useState("");
  const chatKeptRef = useRef(false);
  useEffect(() => {
    if (!chatKey || messagesRef.current.length) return;
    const kept = loadChat(chatKey);
    if (kept.length) setMessages(kept);
  }, [chatKey]);
  useEffect(() => {
    if (!chatKey) return undefined;
    if (!messages.length) {
      if (chatKeptRef.current) clearChat();
      chatKeptRef.current = false;
      return undefined;
    }
    chatKeptRef.current = true;
    const save = () => saveChat(chatKey, messages);
    const timer = window.setTimeout(save, 400);
    window.addEventListener("pagehide", save);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pagehide", save);
    };
  }, [chatKey, messages]);
  /** Zuletzt offene Quelle — das Kopf-Symbol blendet sie wieder ein. */
  const [lastSource, setLastSource] = useState(null);
  const [chatFile, setChatFile] = useState(null);
  const chatFileUrls = useRef(new Set());
  const setSourceFile = useCallback((f, list) => {
    setSourceFileRaw(f || null);
    if (!f) return;
    // Link im Antworttext bringt keine Liste mit: die der Antwort nehmen.
    const next = Array.isArray(list) ? list : sourcesForFile(messagesRef.current, f);
    setSourceList(next);
    setLastSource({ file: f, list: next });
  }, []);
  const pickSource = useCallback((f) => {
    setSourceFileRaw(f || null);
    if (f) setLastSource((prev) => ({ file: f, list: prev?.list || [] }));
  }, []);
  const closeSource = useCallback(() => setSourceFileRaw(null), []);
  const toggleSource = useCallback(() => {
    if (sourceFile) {
      setSourceFileRaw(null);
      return;
    }
    if (lastSource?.file) {
      setSourceList(lastSource.list || []);
      setSourceFileRaw(lastSource.file);
    }
  }, [sourceFile, lastSource]);

  useEffect(() => {
    const live = new Set();
    for (const m of messages) {
      for (const f of m.chatFiles || []) {
        if (f.url) live.add(f.url);
      }
    }
    for (const url of chatFileUrls.current) {
      if (!live.has(url)) URL.revokeObjectURL(url);
    }
    chatFileUrls.current = live;
    if (chatFile && !live.has(chatFile.url)) setChatFile(null);
  }, [messages, chatFile]);
  // Pfade im Antworttext (MarkdownBody) öffnen dasselbe Fenster.
  useEffect(() => onOpenVaultSource(setSourceFile), [setSourceFile]);
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    try {
      const src = new URLSearchParams(window.location.search).get("source");
      if (src === "web") {
        setSourceFile({
          kind: "web",
          url: "https://example.com/",
          title: "example.com",
        });
      } else if (src === "md") {
        setSourceFile({
          kind: "md",
          path: "/memory-wiki/concepts/preview.md",
          title: "Betriebsanweisung Drehmaschine",
          vault: "memory-wiki",
        });
      }
    } catch {
      /* */
    }
    return undefined;
  }, [setSourceFile]);
  // Vault-Namen einmal laden: Pfade mit Leerzeichen („ASI, BS. UWS, QM, EM/…")
  // lassen sich nur damit sicher im Antworttext erkennen.
  useEffect(() => {
    let alive = true;
    fetch("/api/vaults")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!alive || !d) return;
        const names = (Array.isArray(d.vaults) ? d.vaults : [])
          .map((v) => (typeof v === "string" ? v : v?.name))
          .filter(Boolean);
        setKnownVaults(names);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  const [skills, setSkills] = useState([]);
  /** °_Agent: gewählter Ablauf (/5-whys …), gilt bis „Beenden“ oder Neu beginnen. */
  const [activeSkill, setActiveSkill] = useState(null);
  const skillsRef = useRef([]);
  skillsRef.current = skills;
  const webSurfaceRef = useRef(webSurface);
  webSurfaceRef.current = webSurface;
  const [skillsHint, setSkillsHint] = useState(null);
  const [skillsLoading, setSkillsLoading] = useState(false);
  const [skillsError, setSkillsError] = useState("");
  /** Request-Generation: langsame Antwort eines alten Profils darf neues nicht überschreiben. */
  const skillsReqRef = useRef(0);
  /** Slash-Popup state (Composer „/“ token). */
  const [slashOpen, setSlashOpen] = useState(false);
  const [slashQuery, setSlashQuery] = useState("");
  const [slashIndex, setSlashIndex] = useState(0);
  const composerRef = useRef(null);
  /** Eingabebereich (Footer) — auf dem Handy festgepinnt, Höhe wird gemessen. */
  const composerDockRef = useRef(null);
  const [cancelling, setCancelling] = useState(false);
  const cancellingRef = useRef(false);
  /**
   * Hang signal: busy but no thought/answer/tool chunks for a while.
   * Snack goes "stuffed" (X eyes) — user restarts; we don't auto-kill.
   */
  const lastActivityRef = useRef(Date.now());
  const [snackStuffed, setSnackStuffed] = useState(false);

  /**
   * LVL-UP context meter (sticky above messages).
   * Server: grok signals ground truth; else window map + client estimate.
   */
  const [contextInfo, setContextInfo] = useState(() => {
    const r = resolveContextWindow("", "grok");
    return {
      used: null,
      window: r.window,
      model: "",
      softCapPercent: 80,
      estimated: true,
      source: r.source,
    };
  });
  const [scrollHud, setScrollHud] = useState({
    scrollRatio: 1,
    hasOverflow: false,
  });
  /**
   * Tatsächliche Kosten dieses Gesprächs (OpenRouter `usage.cost`, US-Dollar).
   * Lebt nur im offenen Chat; nichts wird gespeichert. Leerer Chat → 0.
   */
  const [chatCostUsd, setChatCostUsd] = useState(0);

  /**
   * Lokales Modell (27B): Zustand + echtes Kontextfenster.
   * Steht hier oben, weil der LVL-Balken weiter unten damit rechnet.
   */

  // —— Voice (xAI primary · OpenRouter fallback) ——
  const [voiceAvailable, setVoiceAvailable] = useState(false);
  const [voiceHint, setVoiceHint] = useState("");
  const [voiceId, setVoiceId] = useState(() => {
    try {
      return localStorage.getItem("gbt-voice-id") || "de-DE-ConradNeural";
    } catch {
      return "de-DE-ConradNeural";
    }
  });
  const [sttLanguage] = useState(() => {
    try {
      return localStorage.getItem("gbt-stt-lang") || "de";
    } catch {
      return "de";
    }
  });
  const [ttsLanguage] = useState(() => {
    try {
      return localStorage.getItem("gbt-tts-lang") || "de";
    } catch {
      return "de";
    }
  });
  const [recording, setRecording] = useState(false);
  const [sttBusy, setSttBusy] = useState(false);
  const [speakingId, setSpeakingId] = useState(null);
  const [ttsBusyId, setTtsBusyId] = useState(null);
  const mediaRecorderRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const audioChunksRef = useRef([]);
  // Live-Diktat: Text vor der Aufnahme, Zwischenstand-Takt und -Zustand.
  const dictationBaseRef = useRef(null);
  const interimTimerRef = useRef(null);
  const interimBusyRef = useRef(false);
  const interimSeqRef = useRef(0);
  const interimLastSizeRef = useRef(0);
  const interimOffRef = useRef(false);
  const [interimShown, setInterimShown] = useState(false);
  const ttsAudioRef = useRef(null);
  const ttsUrlRef = useRef(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("gbt-theme", theme);
    } catch {
      /* ignore */
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem("gbt-action", sendAction);
    } catch {
      /* ignore */
    }
  }, [sendAction]);

  // Survive window refresh: keep Warteschlange in localStorage
  useEffect(() => {
    persistQueue(queue);
  }, [queue]);

  useEffect(() => {
    const loadHealth = () => {
      seatFetch("/api/health")
        .then((r) => r.json())
        .then((j) => {
          if (j.wikiRoot) setWikiRoot(j.wikiRoot);
          if (j.cwd) setCwd(j.cwd);
          if (j.agent) setAgent(j.agent);
          if (Array.isArray(j.agents)) setAgents(j.agents);
          setBridgeMeta({
            version: j.version != null ? String(j.version) : "?",
            build: Number(j.build) || 0,
            host: j.host || "127.0.0.1",
            port: Number(j.port) || 5174,
            root: j.root ? String(j.root) : "",
          });
        })
        .catch(() => {});
    };
    loadHealth();
    // Re-check when returning to the tab (e.g. after service:install).
    const onVis = () => {
      if (document.visibilityState === "visible") loadHealth();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
    // Nach dem Web-Login neu laden: vor dem Tor kennt der Server die Sitzung
    // nicht und liefert kein °_Agent-Profil — die Startseite zeigte dann
    // „Chat" statt „Search" bis zum nächsten Neuladen.
  }, [webUnlocked]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/voice/status");
        const j = await res.json();
        if (cancelled) return;
        setVoiceAvailable(Boolean(j.available));
        const providerHint =
          j.provider === "openrouter"
            ? "OpenRouter Voice"
            : j.provider === "xai"
              ? "xAI Voice"
              : "";
        setVoiceHint(
          j.hint ||
            (providerHint
              ? `${providerHint}${j.source ? ` · ${j.source}` : ""}`
              : ""),
        );
        if (j.available) {
          try {
            // Migration (2026-08-30): alte Defaults (eve/Katja) → Conrad.
            try {
              const cur = localStorage.getItem("gbt-voice-id");
              if (cur === "eve" || cur === "de-DE-KatjaNeural") {
                localStorage.setItem("gbt-voice-id", "de-DE-ConradNeural");
              }
            } catch {
              /* ignore */
            }
            const vr = await fetch("/api/tts/voices");
            const vj = await vr.json();
            if (!cancelled && Array.isArray(vj.voices) && vj.voices.length) {
              const ids = new Set(vj.voices.map((v) => v.voice_id));
              setVoiceId((cur) => {
                if (ids.has(cur)) return cur;
                const def = j.defaults?.voiceId;
                if (def && ids.has(def)) return def;
                return vj.voices[0].voice_id;
              });
            } else if (j.defaults?.voiceId && !localStorage.getItem("gbt-voice-id")) {
              setVoiceId(j.defaults.voiceId);
            }
          } catch {
            if (j.defaults?.voiceId && !localStorage.getItem("gbt-voice-id")) {
              setVoiceId(j.defaults.voiceId);
            }
          }
        }
      } catch {
        if (!cancelled) {
          setVoiceAvailable(false);
          setVoiceHint("Voice-Status nicht erreichbar.");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem("gbt-voice-id", voiceId);
    } catch {
      /* ignore */
    }
  }, [voiceId]);

  useEffect(() => {
    return () => {
      try {
        mediaRecorderRef.current?.stop();
      } catch {
        /* ignore */
      }
      mediaStreamRef.current?.getTracks?.().forEach((t) => t.stop());
      if (ttsAudioRef.current) {
        ttsAudioRef.current.pause();
        ttsAudioRef.current = null;
      }
      if (ttsUrlRef.current) {
        URL.revokeObjectURL(ttsUrlRef.current);
        ttsUrlRef.current = null;
      }
    };
  }, []);

  const stopTts = useCallback(() => {
    if (ttsAudioRef.current) {
      try {
        ttsAudioRef.current.pause();
      } catch {
        /* ignore */
      }
      ttsAudioRef.current = null;
    }
    if (ttsUrlRef.current) {
      URL.revokeObjectURL(ttsUrlRef.current);
      ttsUrlRef.current = null;
    }
    // Browser-Speech-Fallback stoppen
    try {
      window.speechSynthesis?.cancel();
    } catch {
      /* ignore */
    }
    setSpeakingId(null);
    setTtsBusyId(null);
  }, []);

  const copyMessage = useCallback(async (id, rawText) => {
    const text = String(rawText || "").trim();
    if (!text) {
      setError("Nichts zum Kopieren.");
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      setCopiedId(id);
      copiedTimerRef.current = setTimeout(() => {
        setCopiedId((cur) => (cur === id ? null : cur));
        copiedTimerRef.current = null;
      }, 1600);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Kopieren fehlgeschlagen",
      );
    }
  }, []);

  useEffect(
    () => () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    },
    [],
  );

  /** Close message action bar when tapping outside that message. */
  useEffect(() => {
    if (!actionsMsgId) return undefined;
    const onPointerDown = (e) => {
      const t = e.target;
      if (!(t instanceof Element)) return;
      if (t.closest(`[data-msg-id="${CSS.escape(String(actionsMsgId))}"]`)) {
        return;
      }
      setActionsMsgId(null);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [actionsMsgId]);

  const revealMessageActions = useCallback((id, e) => {
    // Keep open when using action buttons / links inside the message
    if (e?.target instanceof Element) {
      if (e.target.closest("button, a, input, textarea, select, label")) {
        return;
      }
    }
    // 2nd click of a double-click = text selection, not action toggle
    if (e?.detail != null && e.detail > 1) return;
    // Don't steal a text selection gesture
    try {
      const sel = window.getSelection?.();
      if (sel && !sel.isCollapsed && String(sel).trim()) return;
    } catch {
      /* ignore */
    }
    // Open only — never toggle closed on re-click (that hopped the layout
    // and made double-click copy impossible). Close = click outside.
    setActionsMsgId(id);
  }, []);

  const speakText = useCallback(
    async (id, rawText) => {
      if (speakingId === id) {
        stopTts();
        return;
      }
      stopTts();
      const spoken = textForSpeech(rawText);
      if (!spoken) {
        setError("Nichts zum Vorlesen.");
        return;
      }
      setTtsBusyId(id);
      setError("");
      try {
        const res = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: spoken,
            voice_id: voiceId,
            language: ttsLanguage,
          }),
        });
        if (!res.ok) {
          let msg = `TTS ${res.status}`;
          try {
            const j = await res.json();
            if (j.error) msg = j.error;
          } catch {
            /* binary error body unlikely */
          }
          throw new Error(msg);
        }
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        ttsUrlRef.current = url;
        const audio = new Audio(url);
        ttsAudioRef.current = audio;
        audio.onended = () => {
          stopTts();
        };
        audio.onerror = () => {
          setError("Audio-Wiedergabe fehlgeschlagen.");
          stopTts();
        };
        setSpeakingId(id);
        setTtsBusyId(null);
        await audio.play();
      } catch (err) {
        // Browser-Speech-Fallback: Wenn der Server kein Audio liefern kann
        // (kein Key, macOS nicht erreichbar — z. B. Handy), liest der Browser
        // selbst vor (Web Speech API). Offline, kostenlos, sofort.
        if (speakWithBrowser(spoken, () => stopTts())) {
          setSpeakingId(id);
          setTtsBusyId(null);
          return;
        }
        setTtsBusyId(null);
        setSpeakingId(null);
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    [speakingId, stopTts, voiceId, ttsLanguage],
  );

  const blobToBase64 = useCallback((blob) => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result || "");
        const i = dataUrl.indexOf(",");
        resolve(i >= 0 ? dataUrl.slice(i + 1) : dataUrl);
      };
      reader.onerror = () => reject(new Error("Audio lesen fehlgeschlagen"));
      reader.readAsDataURL(blob);
    });
  }, []);

  const stopInterim = useCallback(() => {
    if (interimTimerRef.current) clearInterval(interimTimerRef.current);
    interimTimerRef.current = null;
    // Antworten, die nach dem Stopp eintreffen, verwerfen.
    interimSeqRef.current += 1;
    interimLastSizeRef.current = 0;
  }, []);

  useEffect(() => () => {
    if (interimTimerRef.current) clearInterval(interimTimerRef.current);
  }, []);

  /** Zwischenstand während der Aufnahme: nur lokal (interim:true), nie Cloud. */
  const sendInterim = useCallback(
    async (seq, type) => {
      if (interimBusyRef.current || interimOffRef.current) return;
      const chunks = audioChunksRef.current;
      if (!chunks.length) return;
      const blob = new Blob(chunks, { type });
      if (blob.size < DICTATION_INTERIM_MIN_BYTES) return;
      if (blob.size === interimLastSizeRef.current) return;
      interimBusyRef.current = true;
      interimLastSizeRef.current = blob.size;
      try {
        const audioBase64 = await blobToBase64(blob);
        const res = await fetch("/api/stt", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            audioBase64,
            mimeType: type,
            language: sttLanguage,
            interim: true,
          }),
        });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) {
          // whisper.cpp fehlt → keine Zwischenstände mehr versuchen.
          if (res.status === 503) interimOffRef.current = true;
          return;
        }
        if (seq !== interimSeqRef.current) return;
        const text = String(j.text || "").trim();
        if (!text) return;
        setInput(joinDictation(dictationBaseRef.current ?? "", text));
        setInterimShown(true);
        requestAnimationFrame(() => resizeComposerRef.current?.());
      } catch {
        /* Zwischenstand ist optional — Endfassung kommt beim Stopp */
      } finally {
        interimBusyRef.current = false;
      }
    },
    [blobToBase64, sttLanguage],
  );

  const finishRecording = useCallback(
    async (blob, mimeType) => {
      setSttBusy(true);
      setError("");
      const base = dictationBaseRef.current;
      try {
        const audioBase64 = await blobToBase64(blob);
        const res = await fetch("/api/stt", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            audioBase64,
            mimeType: mimeType || blob.type || "audio/webm",
            language: sttLanguage,
          }),
        });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(j.error || `STT ${res.status}`);
        }
        const text = String(j.text || "").trim();
        if (!text) {
          if (base != null) setInput(base);
          setError("Keine Sprache erkannt.");
          return;
        }
        if (base != null) setInput(joinDictation(base, text));
        else setInput((prev) => joinDictation(prev, text));
      } catch (err) {
        // Zwischenstand (falls da) bleibt im Feld stehen.
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        dictationBaseRef.current = null;
        setInterimShown(false);
        setSttBusy(false);
        requestAnimationFrame(() => resizeComposerRef.current?.());
      }
    },
    [blobToBase64, sttLanguage],
  );

  const stopRecording = useCallback(() => {
    stopInterim();
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== "inactive") {
      try {
        rec.stop();
      } catch {
        /* ignore */
      }
    }
    setRecording(false);
  }, [stopInterim]);

  const startRecording = useCallback(async () => {
    if (sttBusy || recording) return;
    if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setError("Mikrofon wird von diesem Browser nicht unterstützt.");
      return;
    }
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          channelCount: 1,
        },
      });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];
      const mime = pickRecorderMime();
      const rec = mime
        ? new MediaRecorder(stream, { mimeType: mime })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = rec;
      rec.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) audioChunksRef.current.push(e.data);
      };
      rec.onerror = () => {
        stopInterim();
        dictationBaseRef.current = null;
        setInterimShown(false);
        setError("Aufnahme-Fehler.");
        setRecording(false);
        stream.getTracks().forEach((t) => t.stop());
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        mediaRecorderRef.current = null;
        const type = rec.mimeType || mime || "audio/webm";
        const blob = new Blob(audioChunksRef.current, { type });
        audioChunksRef.current = [];
        if (blob.size < 200) {
          if (dictationBaseRef.current != null) setInput(dictationBaseRef.current);
          dictationBaseRef.current = null;
          setInterimShown(false);
          setError("Aufnahme zu kurz — bitte länger sprechen.");
          return;
        }
        void finishRecording(blob, type);
      };
      rec.start(200);
      dictationBaseRef.current = inputRef.current;
      interimLastSizeRef.current = 0;
      const seq = ++interimSeqRef.current;
      const type = rec.mimeType || mime || "audio/webm";
      interimTimerRef.current = setInterval(() => {
        void sendInterim(seq, type);
      }, DICTATION_INTERIM_MS);
      setRecording(true);
    } catch (err) {
      const name = err && typeof err === "object" ? err.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setError(
          "Mikrofon-Zugriff verweigert. In den Browser-/Systemeinstellungen erlauben.",
        );
      } else {
        setError(err instanceof Error ? err.message : String(err));
      }
      setRecording(false);
    }
  }, [finishRecording, recording, sendInterim, stopInterim, sttBusy]);

  const toggleRecording = useCallback(() => {
    if (recording) stopRecording();
    else void startRecording();
  }, [recording, startRecording, stopRecording]);

  const wsRef = useRef(null);
  const listRef = useRef(null);
  const pendingOlderScrollRef = useRef(null);
  /** Inner content wrapper — ResizeObserver keeps stick-to-bottom while streaming grows. */
  const messagesContentRef = useRef(null);
  const assistantBuf = useRef("");
  const thoughtBuf = useRef("");
  // Live-Tool-/Denk-Stufen der laufenden Antwort: Array von {id, start, result}.
  const stepsRef = useRef([]);
  /** Zwischen-LLM-Entwürfe (Protokoll · Entwürfe), nie Primärspur. */
  const draftsRef = useRef([]);
  const draftBuf = useRef("");
  /**
   * Sticky bottom:
   * 1) While pinned → every update/size change scrolls to latest output.
   * 2) Scroll up (wheel / snack / keys) → unpin, stay put, show "Neue Ausgabe".
   * 3) Click "Neue Ausgabe" (or scroll back to end) → re-pin and follow again.
   */
  const stickToBottomRef = useRef(true);
  /** Ignore programmatic scrollTop writes so they don't flip pin state. */
  const programmaticScrollRef = useRef(false);
  const SCROLL_PIN_PX = 64;
  const [pinnedToBottom, setPinnedToBottom] = useState(true);
  const [hasNewBelow, setHasNewBelow] = useState(false);

  /** Last answer sits on the composer edge — overlay buttons need a scroll nudge. */
  useLayoutEffect(() => {
    if (!actionsMsgId) return;
    const list = listRef.current;
    if (!list) return;
    const msg = list.querySelector(
      `[data-msg-id="${CSS.escape(String(actionsMsgId))}"]`,
    );
    const bar = msg?.querySelector(".msg-bottom-actions");
    if (!bar) return;
    const listBox = list.getBoundingClientRect();
    const barBox = bar.getBoundingClientRect();
    const pad = 8;
    let delta = 0;
    if (barBox.bottom > listBox.bottom - pad) {
      delta = barBox.bottom - listBox.bottom + pad;
    } else if (barBox.top < listBox.top + pad) {
      delta = barBox.top - listBox.top - pad;
    }
    if (!delta) return;
    programmaticScrollRef.current = true;
    list.scrollTop += delta;
    requestAnimationFrame(() => {
      programmaticScrollRef.current = false;
    });
  }, [actionsMsgId]);

  const isNearBottom = useCallback((el) => {
    if (!el) return true;
    // No overflow → treat as bottom (nothing to fight over)
    if (el.scrollHeight <= el.clientHeight + 4) return true;
    return el.scrollHeight - el.scrollTop - el.clientHeight <= SCROLL_PIN_PX;
  }, []);

  const setPinned = useCallback((pinned) => {
    stickToBottomRef.current = pinned;
    setPinnedToBottom(pinned);
    if (pinned) setHasNewBelow(false);
  }, []);

  /** Jump viewport to end (used when pinned or force). */
  const jumpToEnd = useCallback(() => {
    const el = listRef.current;
    if (!el) return;
    programmaticScrollRef.current = true;
    el.scrollTop = el.scrollHeight;
    // Clear flag after scroll events from this write have flushed
    requestAnimationFrame(() => {
      programmaticScrollRef.current = false;
    });
  }, []);

  /** New turn: show the start of this message, don't follow the stream to the end. */
  const scrollTurnStart = useCallback(
    (msgId) => {
      const run = () => {
        const list = listRef.current;
        if (!list || !msgId) return;
        const msg = list.querySelector(
          `[data-msg-id="${CSS.escape(String(msgId))}"]`,
        );
        if (!msg) return;
        programmaticScrollRef.current = true;
        setPinned(false);
        scrollChildIntoView(list, msg, { block: "start", pad: 12 });
        requestAnimationFrame(() => {
          programmaticScrollRef.current = false;
        });
      };
      requestAnimationFrame(() => {
        run();
        requestAnimationFrame(run);
      });
    },
    [setPinned],
  );

  /**
   * @param {boolean | { force?: boolean }} [opts]
   * force=true: re-pin + follow (send / session open / "Neue Ausgabe").
   * otherwise: only scroll if currently pinned; else flag "Neue Ausgabe".
   */
  const scrollToBottom = useCallback(
    (opts = false) => {
      const force = opts === true || opts?.force === true;
      const run = () => {
        const el = listRef.current;
        if (!el) return;
        if (force) {
          setPinned(true);
          jumpToEnd();
          return;
        }
        if (!stickToBottomRef.current) {
          // Reading older content — leave viewport, offer jump
          if (!isNearBottom(el)) setHasNewBelow(true);
          return;
        }
        jumpToEnd();
      };
      // Double rAF: after React paint so scrollHeight includes new nodes
      requestAnimationFrame(() => {
        run();
        requestAnimationFrame(run);
      });
    },
    [isNearBottom, setPinned, jumpToEnd],
  );

  // Track pin from user scroll + feed LVL bar (gold shrinks when scrolling up).
  // webUnlocked: vor dem Web-Tor ist <main> nicht gemountet — ohne die Dep
  // liefe der Effekt nach dem Login nie erneut (Scroll/Unpin bliebe tot).
  useEffect(() => {
    const el = listRef.current;
    if (!el) return undefined;

    const onScroll = () => {
      setScrollHud(scrollMetrics(el));
      // Don't treat our own stick-scroll as "user left the bottom"
      if (programmaticScrollRef.current) return;
      const near = isNearBottom(el);
      if (near) {
        setPinned(true);
      } else {
        setPinned(false);
      }
    };

    // Wheel / touch / keys: unpin immediately on upward intent
    const onWheel = (e) => {
      if (e.deltaY < 0) setPinned(false);
    };
    const onKeyDown = (e) => {
      if (
        e.key === "PageUp" ||
        e.key === "Home" ||
        (e.key === "ArrowUp" && !e.altKey)
      ) {
        setPinned(false);
      }
    };

    el.addEventListener("scroll", onScroll, { passive: true });
    el.addEventListener("wheel", onWheel, { passive: true });
    el.addEventListener("keydown", onKeyDown);
    onScroll();
    return () => {
      el.removeEventListener("scroll", onScroll);
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("keydown", onKeyDown);
    };
  }, [isNearBottom, setPinned, webUnlocked]);

  // While pinned: keep glued when content height grows (streaming markdown, tools)
  useEffect(() => {
    const el = listRef.current;
    const content = messagesContentRef.current;
    if (!el || !content) return undefined;

    const onGrow = () => {
      if (stickToBottomRef.current) {
        jumpToEnd();
      } else if (!isNearBottom(el)) {
        setHasNewBelow(true);
      }
    };

    const ro = new ResizeObserver(onGrow);
    ro.observe(content);
    return () => ro.disconnect();
  }, [isNearBottom, jumpToEnd, webUnlocked]);

  const upsertStreaming = useCallback(
    (role, text, { replaceLast = false } = {}) => {
      // Snapshots bei Aufrufzeit: React führt Updater erst beim Flush aus —
      // nach finalizeStreaming wären Ref-Zugriffe im Updater bereits geleert
      // (Protokoll-Streifen verschwand nach der Ausgabe).
      const stepsSnapshot = [...stepsRef.current];
      const draftsSnapshot = [...draftsRef.current];
      setMessages((prev) => {
        const next = [...prev];
        // Nicht nur die LETZTE Zeile: ein tool-/system-Event kann zwischen
        // zwei Chunks eingefügt worden sein. Sonst entstünde eine zweite
        // Assistant-Zeile mit dem kompletten bisherigen Text (Duplikat).
        let idx = -1;
        if (replaceLast) {
          for (let i = next.length - 1; i >= 0; i -= 1) {
            if (next[i]?.role === role && next[i].streaming) {
              idx = i;
              break;
            }
          }
        }
        if (idx >= 0) {
          next[idx] = {
            ...next[idx],
            text,
            // Primär-Update: Steps/Drafts der laufenden Runde mitnehmen
            ...(role === "assistant"
              ? {
                  steps: stepsSnapshot,
                  drafts: draftsSnapshot,
                }
              : {}),
          };
          return next;
        }
        next.push({
          id: `${role}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          role,
          text,
          streaming: true,
          ...(role === "assistant"
            ? {
                steps: stepsSnapshot,
                drafts: draftsSnapshot,
                protocolCollapsed: false,
              }
            : {}),
        });
        return next;
      });
      // Soft: only if still pinned to bottom
      scrollToBottom();
    },
    [scrollToBottom],
  );

  const finalizeStreaming = useCallback(() => {
    streamingRef.current = false;
    // Vollständige Runde sichern, bevor die Refs geleert werden — fängt
    // verlorene Stufen vorhergehender Updater ab (siehe upsertStreaming).
    const stepsSnapshot = [...stepsRef.current];
    const draftsSnapshot = [...draftsRef.current];
    const traceSnapshot = traceRef.current;
    setMessages((prev) =>
      prev.map((m) =>
        m.streaming
          ? {
              ...m,
              streaming: false,
              // Q8: Protokoll nach Fertig zugeklappt
              protocolCollapsed: true,
              // Nur die Assistant-Spur erbt die Runden-Stufen (kein Doppel-Protokoll).
              ...(m.role === "assistant"
                ? {
                    steps: m.steps?.length ? m.steps : stepsSnapshot,
                    drafts: m.drafts?.length ? m.drafts : draftsSnapshot,
                  }
                : {}),
              ...(traceSnapshot ? { trace: traceSnapshot } : {}),
            }
          : m,
      ),
    );
    assistantBuf.current = "";
    thoughtBuf.current = "";
    draftBuf.current = "";
    draftsRef.current = [];
    stepsRef.current = []; // Live-Stufen gehören zur abgeschlossenen Antwort-Runde
    traceRef.current = null; // Trace nur an die letzte Message anhängen
  }, []);

  // Aktualisiert die laufende (letzte) Assistant-Message mit den Live-Stufen.
  const upsertStreamingSteps = useCallback(() => {
    // Snapshots bei Aufrufzeit — Updater laufen später (siehe upsertStreaming).
    const steps = [...stepsRef.current];
    const drafts = [...draftsRef.current];
    const text = assistantBuf.current || "";
    setMessages((prev) => {
      const next = [...prev];
      let idx = -1;
      for (let i = next.length - 1; i >= 0; i -= 1) {
        if (next[i]?.role === "assistant" && next[i].streaming) {
          idx = i;
          break;
        }
      }
      if (idx >= 0) {
        next[idx] = { ...next[idx], steps, drafts };
        return next;
      }
      // Keine laufende Assistant-Message (z.B. Stufen vor erstem Text): neue anlegen.
      next.push({
        id: `assistant-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        role: "assistant",
        text,
        steps,
        drafts,
        streaming: true,
        protocolCollapsed: false,
        at: Date.now(),
      });
      return next;
    });
    scrollToBottom();
  }, [scrollToBottom]);

  /** Hängt Zwischen-LLM-Entwürfe an die laufende Assistant-Message (Protokoll). */
  const upsertStreamingDrafts = useCallback(() => {
    // Snapshots bei Aufrufzeit — Updater laufen später (siehe upsertStreaming).
    const drafts = [...draftsRef.current];
    const steps = [...stepsRef.current];
    const text = assistantBuf.current || "";
    setMessages((prev) => {
      const next = [...prev];
      let idx = -1;
      for (let i = next.length - 1; i >= 0; i -= 1) {
        if (next[i]?.role === "assistant" && next[i].streaming) {
          idx = i;
          break;
        }
      }
      if (idx >= 0) {
        next[idx] = { ...next[idx], drafts, steps };
        return next;
      }
      next.push({
        id: `assistant-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        role: "assistant",
        text,
        steps,
        drafts,
        streaming: true,
        protocolCollapsed: false,
        at: Date.now(),
      });
      return next;
    });
    scrollToBottom();
  }, [scrollToBottom]);

  /**
   * Pop the next parked follow-up and send it once the agent is idle.
   * Safe to call multiple times; no-ops while a turn is still in flight.
   */
  const tryDrainQueue = useCallback(() => {
    if (drainingRef.current) return;
    if (busyRef.current || streamingRef.current) return;
    const next = queueRef.current[0];
    if (!next) return;
    if (!wsRef.current || wsRef.current.readyState !== 1) return;

    drainingRef.current = true;
    // Mark busy immediately so a second drain cannot double-send
    busyRef.current = true;
    queueRef.current = queueRef.current.slice(1);
    setQueue([...queueRef.current]);
    try {
      dispatchQueuedRef.current?.(next);
    } catch (err) {
      // Put the item back if dispatch exploded before send
      queueRef.current = [next, ...queueRef.current];
      setQueue([...queueRef.current]);
      busyRef.current = false;
      setBusy(false);
      console.error("[queue drain]", err);
    } finally {
      // Allow the next drain after this turn ends
      window.setTimeout(() => {
        drainingRef.current = false;
      }, 100);
    }
  }, []);

  const scheduleDrainQueue = useCallback(() => {
    if (drainTimerRef.current) {
      window.clearTimeout(drainTimerRef.current);
    }
    // Short delay so status/turn_done state settles and server busy clears
    drainTimerRef.current = window.setTimeout(() => {
      drainTimerRef.current = null;
      tryDrainQueue();
    }, 80);
  }, [tryDrainQueue]);

  useEffect(() => {
    if (webSurface && !webUnlocked) return undefined;
    let closed = false;
    let retryTimer;
    let ws;
    let connecting = false;
    // Kurze Abrisse heilt die Neuverbindung selbst — Hinweis erst nach 10 s.
    const offlineNotice = createOfflineNotice({
      show: (text) => setError(text),
      hide: (text) => setError((prev) => (prev === text ? "" : prev)),
    });

    const connect = async () => {
      if (closed || connecting) return;
      const st = ws?.readyState;
      if (st === WebSocket.OPEN || st === WebSocket.CONNECTING) return;
      connecting = true;
      let url;
      try {
        url = await wsUrl();
      } catch (err) {
        connecting = false;
        setConnected(false);
        if (err && err.gate) {
          setWebGateHint(
            "Die Sitzung war weg. Passwort nochmal, dann geht's weiter.",
          );
          setWebUnlocked(false);
          return;
        }
        // Server/Tunnel gerade nicht erreichbar: still weiter versuchen.
        offlineNotice.lost();
        if (!closed) {
          retryTimer = setTimeout(() => {
            void connect();
          }, 1500);
        }
        return;
      }
      connecting = false;
      if (closed) return;

      const sock = new WebSocket(url);
      ws = sock;
      wsRef.current = sock;

      ws.onopen = () => {
        offlineNotice.restored();
        setError("");
      };
      ws.onclose = () => {
        // Schon durch eine neuere Verbindung ersetzt (Sofort-Neuverbindung).
        if (sock !== ws) return;
        setConnected(false);
        busyRef.current = false;
        setBusy(false);
        setReconnecting(false);
        // Ein Turn kann während des Abrisses enden — turn_done kommt dann nie.
        // Ohne Finalisierung bleibt die letzte Zeile streaming:true und
        // isWorking dauerhaft wahr (Senden hängt in der Queue).
        if (!closed) finalizeStreaming();
        // Token rotates every server process start; drop the injected/cached
        // value so the next connect reloads /api/ws-token instead of looping 401s.
        invalidateWsToken();
        if (!closed) {
          offlineNotice.lost();
          retryTimer = setTimeout(() => {
            void connect();
          }, 1500);
        }
      };
      // Kein eigener Kasten: onclose folgt immer und kümmert sich.
      ws.onerror = () => {};

      ws.onmessage = (ev) => {
        let msg;
        try {
          msg = JSON.parse(ev.data);
        } catch {
          return;
        }

        if (msg.type === "status") {
          setConnected(Boolean(msg.connected));
          const nextBusy = Boolean(msg.busy);
          const wasBusy = busyRef.current;
          busyRef.current = nextBusy;
          // Keep working UI sticky while a turn is in flight:
          // only clear busy when server says false (or on turn_done / error).
          setBusy(nextBusy);
          if (typeof msg.cancelling === "boolean") {
            setCancelling(msg.cancelling);
          }
          setReconnecting(Boolean(msg.reconnecting));
          setSessionId(msg.sessionId || null);
          if (typeof msg.chatKey === "string") setChatKey(msg.chatKey);
          if (msg.seat === "desk" || msg.seat === "phone" || msg.seat === "web") {
            setSeat(msg.seat);
          }
          // Nur ein echtes Profil übernehmen — ein Titel-Text ohne id machte
          // aus °_Agent wieder „Chat".
          if (msg.agent && typeof msg.agent === "object" && msg.agent.id) {
            setAgent(msg.agent);
          }
          if (msg.cwd) setCwd(msg.cwd);
          if (msg.connected) setError("");
          // "opened" reset is handled by onOpenSession with transcript;
          // only clear on plain Neue-Session reset.
          if (msg.reset) {
            if (!msg.opened) {
              setMessages([]);
              assistantBuf.current = "";
              thoughtBuf.current = "";
              draftBuf.current = "";
              draftsRef.current = [];
              stepsRef.current = [];
              busyRef.current = false;
              setBusy(false);
              setCancelling(false);
              queueRef.current = [];
              setQueue([]);
            }
            // New session or opened history: plan is turn-scoped
            setPlanEntries([]);
            setPlanBarHidden(false);
            setPlanCollapsed(false);
            if (!msg.opened) {
              setAgentCommands([]);
              return;
            }
          }
          // Server became idle without turn_done (or after it) → drain queue
          // Never drain while cancelling is still true (busy should stay true).
          if (wasBusy && !nextBusy && !msg.cancelling) {
            setCancelling(false);
            scheduleDrainQueue();
          }
          return;
        }

        if (msg.type === "assistant_meta") {
          // Effektiver Server-Trace (Provider/Modell/Tool-Status) für die letzte Antwort.
          if (msg.trace && typeof msg.trace === "object") {
            traceRef.current = msg.trace;
          }
          return;
        }

        if (msg.type === "assistant_chunk") {
          busyRef.current = true;
          streamingRef.current = true;
          setBusy(true);
          lastActivityRef.current = Date.now();
          setSnackStuffed(false);
          assistantBuf.current += msg.text || "";
          upsertStreaming("assistant", assistantBuf.current, {
            replaceLast: true,
          });
          return;
        }

        if (msg.type === "thought_chunk") {
          busyRef.current = true;
          streamingRef.current = true;
          setBusy(true);
          lastActivityRef.current = Date.now();
          setSnackStuffed(false);
          thoughtBuf.current += msg.text || "";
          upsertStreaming("thought", thoughtBuf.current, { replaceLast: true });
          return;
        }

        if (msg.type === "step_chunk") {
          // Live-Tool-/Denk-Stufe: „start“ öffnet Block, „end“ hängt Ergebnis an.
          busyRef.current = true;
          streamingRef.current = true;
          setBusy(true);
          lastActivityRef.current = Date.now();
          setSnackStuffed(false);
          const text = msg.text || "";
          if (msg.phase === "start") {
            stepsRef.current.push({ id: `step-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, start: text, result: "" });
          } else {
            // Ergebnis an letzte offene Stufe anhängen (sonst als eigene Zeile).
            const steps = [...stepsRef.current];
            if (steps.length && !steps[steps.length - 1].result) {
              steps[steps.length - 1] = { ...steps[steps.length - 1], result: text };
            } else {
              steps.push({ id: `step-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, start: "", result: text });
            }
            stepsRef.current = steps;
          }
          upsertStreamingSteps();
          return;
        }

        if (msg.type === "chat_file" && msg.file?.data && msg.file?.name) {
          busyRef.current = true;
          streamingRef.current = true;
          setBusy(true);
          lastActivityRef.current = Date.now();
          let url = "";
          try {
            const bin = atob(msg.file.data);
            const bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
            url = URL.createObjectURL(new Blob([bytes], { type: msg.file.mime || "application/octet-stream" }));
          } catch {
            return;
          }
          const entry = {
            id: `chat-file-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            title: msg.file.title || msg.file.name,
            name: msg.file.name,
            mime: msg.file.mime || "",
            text: msg.file.text || "",
            url,
          };
          // Snapshots bei Aufrufzeit — Updater laufen später (siehe upsertStreaming).
          const chatSteps = [...stepsRef.current];
          const chatDrafts = [...draftsRef.current];
          setMessages((prev) => {
            const next = [...prev];
            const last = next[next.length - 1];
            if (last && last.role === "assistant" && last.streaming) {
              next[next.length - 1] = {
                ...last,
                chatFiles: [...(last.chatFiles || []), entry],
              };
              return next;
            }
            next.push({
              id: `assistant-${entry.id}`,
              role: "assistant",
              text: "",
              streaming: true,
              steps: chatSteps,
              drafts: chatDrafts,
              protocolCollapsed: false,
              chatFiles: [entry],
            });
            return next;
          });
          return;
        }

        if (msg.type === "draft_chunk") {
          // Zwischen-LLM → Protokoll · Entwürfe (nie Primärspur).
          busyRef.current = true;
          streamingRef.current = true;
          setBusy(true);
          lastActivityRef.current = Date.now();
          setSnackStuffed(false);
          const piece = msg.text || "";
          if (msg.cont && draftsRef.current.length) {
            const last = draftsRef.current[draftsRef.current.length - 1];
            draftsRef.current = [
              ...draftsRef.current.slice(0, -1),
              {
                ...last,
                text: (last.text || "") + piece,
              },
            ];
          } else {
            draftsRef.current = [
              ...draftsRef.current,
              {
                id: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                text: piece,
              },
            ];
          }
          draftBuf.current = draftsRef.current.map((d) => d.text).join("\n\n");
          upsertStreamingDrafts();
          return;
        }

        if (msg.type === "system") {
          lastActivityRef.current = Date.now();
          setSnackStuffed(false);
          setMessages((prev) => [
            ...prev,
            {
              id: `sys-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              role: "system",
              text: msg.text || "",
              streaming: false,
            },
          ]);
          scrollToBottom();
          return;
        }

        if (msg.type === "tool") {
          // tool_call + tool_call_update share toolCallId — upsert one row
          // (same pattern as upsertStreaming) instead of appending duplicates.
          busyRef.current = true;
          setBusy(true);
          lastActivityRef.current = Date.now();
          setSnackStuffed(false);
          setMessages((prev) => upsertToolMessage(prev, msg));
          scrollToBottom();
          return;
        }

        if (msg.type === "plan") {
          // Full-replace ACP plan (classic plan + plan_update items)
          lastActivityRef.current = Date.now();
          setSnackStuffed(false);
          setPlanEntries(normalizeClientPlanEntries(msg.entries));
          setPlanBarHidden(false);
          return;
        }

        if (msg.type === "skill_ended") {
          setActiveSkill(null);
          return;
        }

        if (msg.type === "rewind_result") {
          setRewindBusy(false);
          setRewindOpen(false);
          if (msg.ok) {
            const drop = Number(msg.dropUserIndex);
            setMessages((prev) => sliceMessagesBeforeUser(prev, drop));
            setPlanEntries([]);
          }
          return;
        }

        if (msg.type === "available_commands") {
          const list = Array.isArray(msg.commands) ? msg.commands : [];
          setAgentCommands(
            list
              .filter((c) => c && c.name && !isHiddenAgentCommand(c.name))
              .map((c) => ({
                name: String(c.name),
                description: String(c.description || ""),
                inputHint: String(c.inputHint || ""),
              })),
          );
          return;
        }

        if (msg.type === "fork_result" && msg.sessionId) {
          setSessionId(msg.sessionId);
        }

        if (msg.type === "turn_done") {
          const addedCost = Number(msg.usage?.costUsd);
          if (Number.isFinite(addedCost) && addedCost > 0) {
            setChatCostUsd((prev) => (Number(prev) || 0) + addedCost);
          }
          const added = Number(msg.usage?.totalTokens);
          if (
            webSurface &&
            packAccessRef.current?.source === "aufladen" &&
            Number.isFinite(added) &&
            added > 0
          ) {
            setPackUsed((prev) => (Number(prev) || 0) + added);
          }
          finalizeStreaming();
          busyRef.current = false;
          setBusy(false);
          setCancelling(false);
          lastActivityRef.current = Date.now();
          setSnackStuffed(false);
          void refreshActiveTaskRef.current();
          // Auto-send next parked follow-up only after the turn truly ended
          scheduleDrainQueue();
          return;
        }

        if (msg.type === "permission_request") {
          setPermissionReq({
            id: msg.id,
            title: msg.title || "Aktion freigeben",
            kind: msg.kind || "other",
            preview: msg.preview || "",
            options: Array.isArray(msg.options) ? msg.options : [],
            grant: msg.grant || null,
          });
          return;
        }
        if (msg.type === "permission_dismiss") {
          setPermissionReq((prev) =>
            prev && prev.id === msg.id ? null : prev,
          );
          return;
        }
        if (msg.type === "permission_ack" && msg.ok === false) {
          setError(
            "Freigabe abgelaufen oder nicht mehr offen — die Aktion wurde abgebrochen.",
          );
          return;
        }
        if (msg.type === "error") {
          setError(msg.message || "Unbekannter Fehler");
          finalizeStreaming();
          busyRef.current = false;
          setBusy(false);
          setRewindBusy(false);
          setCancelling(false);
          lastActivityRef.current = Date.now();
          setSnackStuffed(false);
          // Still drain so the queue does not stall after a failed turn
          scheduleDrainQueue();
        }
      };
    };

    // Tab wieder vorn oder Netz wieder da: nicht auf den Retry-Takt warten.
    const reconnectNow = () => {
      if (closed || connecting) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        return;
      }
      // Nur wenn der alte Socket ganz zu ist (onclose ist dann schon gelaufen).
      if (ws && ws.readyState !== WebSocket.CLOSED) return;
      clearTimeout(retryTimer);
      void connect();
    };
    document.addEventListener("visibilitychange", reconnectNow);
    window.addEventListener("online", reconnectNow);

    void connect();
    return () => {
      closed = true;
      clearTimeout(retryTimer);
      offlineNotice.dispose();
      document.removeEventListener("visibilitychange", reconnectNow);
      window.removeEventListener("online", reconnectNow);
      if (drainTimerRef.current) {
        window.clearTimeout(drainTimerRef.current);
        drainTimerRef.current = null;
      }
      ws?.close();
    };
  }, [
    finalizeStreaming,
    scheduleDrainQueue,
    scrollToBottom,
    upsertStreaming,
    upsertStreamingDrafts,
    upsertStreamingSteps,
    webSurface,
    webUnlocked,
  ]);

  const clearPendingAttachments = useCallback(() => {
    setPendingAttachments((prev) => {
      revokeAttachmentPreviews(prev);
      return [];
    });
  }, []);

  const removePendingAttachment = useCallback((id) => {
    setPendingAttachments((prev) => {
      const victim = prev.find((a) => a.id === id);
      if (victim) revokeAttachmentPreviews([victim]);
      return prev.filter((a) => a.id !== id);
    });
  }, []);

  /** Paste / drop → POST /api/attachments → pending chips. */
  const addFiles = useCallback(async (fileList) => {
    const files = Array.isArray(fileList)
      ? fileList
      : Array.from(fileList || []).filter(Boolean);
    if (!files.length) return;
    if (attachBusy) return;

    setAttachBusy(true);
    setError("");
    try {
      const result = await uploadAttachmentFiles(files, {
        alreadyCount: pendingAttachments.length,
        maxCount: MAX_ATTACHMENTS_PER_MSG,
      });
      setPendingAttachments((prev) =>
        [...prev, ...result.attachments].slice(0, MAX_ATTACHMENTS_PER_MSG),
      );
      if (result.truncated) {
        setError(
          `Maximal ${MAX_ATTACHMENTS_PER_MSG} Anhänge — restliche Dateien ignoriert`,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setAttachBusy(false);
    }
  }, [attachBusy, pendingAttachments.length]);

  const onMessagesDragEnter = useCallback((e) => {
    if (!dataTransferHasFiles(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    dropDepthRef.current += 1;
    setDropActive(true);
  }, []);

  const onMessagesDragLeave = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    dropDepthRef.current = Math.max(0, dropDepthRef.current - 1);
    if (dropDepthRef.current === 0) setDropActive(false);
  }, []);

  const onMessagesDragOver = useCallback((e) => {
    if (!dataTransferHasFiles(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "copy";
  }, []);

  const onMessagesDrop = useCallback(
    (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropDepthRef.current = 0;
      setDropActive(false);
      const files = filesFromDataTransfer(e.dataTransfer);
      if (files.length) void addFiles(files);
    },
    [addFiles],
  );

  /** Composer is the intuitive drop zone — same accept path as the transcript. */
  const onComposerDragOver = useCallback((e) => {
    if (!dataTransferHasFiles(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "copy";
  }, []);

  const onComposerDrop = useCallback(
    (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropDepthRef.current = 0;
      setDropActive(false);
      const files = filesFromDataTransfer(e.dataTransfer);
      if (files.length) void addFiles(files);
    },
    [addFiles],
  );

  // Keep previews revocable on unmount without re-binding every change
  const pendingAttachmentsRef = useRef(pendingAttachments);
  pendingAttachmentsRef.current = pendingAttachments;
  useEffect(
    () => () => {
      revokeAttachmentPreviews(pendingAttachmentsRef.current);
    },
    [],
  );

  /**
   * Window guard: prevent the browser from navigating to a dropped file
   * (Safari Web App has no URL bar — a miss outside .messages is fatal).
   * Real drop targets stopPropagation so they stay the only handlers.
   */
  useEffect(() => {
    const blockNav = (e) => {
      if (!dataTransferHasFiles(e.dataTransfer)) return;
      e.preventDefault();
    };
    window.addEventListener("dragover", blockNav);
    window.addEventListener("drop", blockNav);
    return () => {
      window.removeEventListener("dragover", blockNav);
      window.removeEventListener("drop", blockNav);
    };
  }, []);

  /**
   * Document paste: Screenshot → switch to app → ⌘V works even when focus
   * is on the transcript (not only the composer textarea). Skip other inputs.
   */
  useEffect(() => {
    const onDocPaste = (e) => {
      const files = filesFromDataTransfer(e.clipboardData);
      if (!files.length) return;

      const el = e.target;
      if (el instanceof HTMLElement) {
        const tag = el.tagName;
        // Session search, selects, etc. keep native paste
        if (tag === "INPUT" || tag === "SELECT") return;
        // Foreign textareas (modals) — only our composer accepts file paste
        if (tag === "TEXTAREA" && !el.closest(".composer-box")) return;
        if (el.isContentEditable && !el.closest(".composer-box")) return;
      }

      e.preventDefault();
      void addFiles(files);
    };
    document.addEventListener("paste", onDocPaste);
    return () => document.removeEventListener("paste", onDocPaste);
  }, [addFiles]);

  /** Send a prepared payload to the agent (live turn). */
  const dispatchPayload = useCallback(
    ({ text, action, displayText, attachments, vaultSearch, vaultSelected, write, workflow }) => {
      if (!wsRef.current || wsRef.current.readyState !== 1) return;

      const wire =
        action === "fork" ? [] : toWireAttachments(attachments || []);
      // Vorschau nur fürs UI an die Nachricht hängen — nicht über den Socket
      // schicken (Data-URLs können mehrere MB groß sein).
      const previewByKey = new Map(
        (attachments || [])
          .filter((a) => a?.previewUrl)
          .map((a) => [String(a.id || a.path || a.name), a.previewUrl]),
      );
      const shown =
        action === "fork"
          ? []
          : wire.map((w) => {
              const previewUrl = previewByKey.get(
                String(w.id || w.path || w.name),
              );
              return previewUrl ? { ...w, previewUrl } : w;
            });

      const userId = `user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setMessages((prev) => [
        ...prev,
        {
          id: userId,
          role: "user",
          text: displayText,
          streaming: false,
          at: Date.now(),
          ...(shown.length ? { attachments: shown } : {}),
        },
      ]);
      assistantBuf.current = "";
      thoughtBuf.current = "";
      draftBuf.current = "";
      draftsRef.current = [];
      stepsRef.current = [];
      setError("");
      lastActivityRef.current = Date.now();
      setSnackStuffed(false);
      busyRef.current = true;
      streamingRef.current = false;
      setBusy(true);
      setCancelling(false);
      if (action === "chat" && text) {
        const nextHist = pushPromptHistory(agent?.id || "grok", text);
        setHistoryItems(nextHist);
        setHistoryOpen(false);
        setHistoryIndex(null);
      }
      // Read the new turn from the top; streaming must not yank to the end.
      scrollTurnStart(userId);

      if (action === "deep-search") {
        wsRef.current.send(
          JSON.stringify({
            type: "deep_search",
            text,
            ...(wire.length ? { attachments: wire } : {}),
          }),
        );
      } else if (action === "swarm") {
        wsRef.current.send(
          JSON.stringify({
            type: "swarm",
            text,
            ...(wire.length ? { attachments: wire } : {}),
            ...(workflow ? { workflow } : {}),
          }),
        );
      } else if (action === "fork") {
        wsRef.current.send(JSON.stringify({ type: "fork", text }));
      } else {
        const vault =
          typeof vaultSearch === "boolean"
            ? {
                vaultSearch,
                ...(Array.isArray(vaultSelected)
                  ? { vaultSelected }
                  : {}),
              }
            : {};
        wsRef.current.send(
          JSON.stringify({
            type: "chat",
            text,
            ...(wire.length ? { attachments: wire } : {}),
            ...(write === true ? { write: true } : vault),
            ...(workflow ? { workflow } : {}),
          }),
        );
        if (agent?.id === "glyph-agent" || agent?.id === "agent") {
          const started = skillCallName(text, skillsRef.current, {
            web: webSurfaceRef.current,
          });
          if (started) setActiveSkill(started);
        }
      }
    },
    [scrollTurnStart, agent?.id],
  );

  const endSkill = useCallback(() => {
    setActiveSkill(null);
    if (wsRef.current && wsRef.current.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: "skill_end" }));
    }
  }, []);

  // Neu beginnen / neue Sitzung: kein Ablauf mehr aktiv.
  useEffect(() => {
    if (messages.length === 0) setActiveSkill(null);
  }, [messages.length]);

  const dispatchQueuedRef = useRef(dispatchPayload);
  dispatchQueuedRef.current = dispatchPayload;

  const buildDisplayText = useCallback((action, text, _attachments = []) => {
    // Anhänge stehen als Chips/Vorschaubilder in der Bubble — die alte
    // „📎 name“-Zeile im Text war doppelt und wirkte unruhig.
    if (action === "deep-search") {
      return text ? `🔍 Deep Search: ${text}` : "🔍 Deep Search";
    }
    if (action === "swarm") return text ? `Swarm: ${text}` : "Swarm";
    if (action === "fork") {
      return text ? `⑂ Fork: ${text}` : "⑂ Fork (Session branchen)";
    }
    return text || "";
  }, []);

  const refreshActiveTask = useCallback(async () => {
    if (typeof window !== "undefined") {
      try {
        if (new URLSearchParams(window.location.search).get("task") === "demo") {
          setActiveTask(TASK_DEMO);
          return;
        }
      } catch {
        /* ignore */
      }
    }
    const id = agent?.id;
    if (id !== "_tick" && id !== "tick" && id !== "_code" && id !== "code") {
      setActiveTask(null);
      return;
    }
    try {
      const r = await fetch("/api/code/grants");
      const json = await r.json().catch(() => ({}));
      setActiveTask(json?.active_task || null);
    } catch {
      /* Grant-Leiste ist Best effort */
    }
  }, [agent?.id]);
  refreshActiveTaskRef.current = refreshActiveTask;

  useEffect(() => {
    void refreshActiveTask();
  }, [refreshActiveTask]);

  const revokeActiveTask = useCallback(async () => {
    const gid = activeTask?.grant_id;
    if (gid === "demo") {
      setActiveTask(null);
      return;
    }
    try {
      if (gid) {
        await fetch(`/api/code/grants/${encodeURIComponent(gid)}/revoke`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        });
      } else {
        await fetch("/api/code/grants/close-task", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        });
      }
    } catch {
      /* ignore */
    }
    setActiveTask(null);
    void refreshActiveTask();
  }, [activeTask?.grant_id, refreshActiveTask]);

  const respondPermission = useCallback((optionId) => {
    const req = permissionReq;
    if (!req) return;
    if (req.id === "grant-demo") {
      setPermissionReq(null);
      return;
    }
    const ws = wsRef.current;
    if (ws?.readyState !== 1) {
      // Nicht stillschweigend schließen: der Agent wartet sonst bis zum
      // Timeout, und der Nutzer glaubt, er hätte geantwortet.
      setError("Keine Verbindung — Freigabe nicht gesendet. Bitte kurz warten und erneut bestätigen.");
      return;
    }
    ws.send(
      JSON.stringify({
        type: "permission_response",
        id: req.id,
        optionId,
      }),
    );
    setPermissionReq(null);
  }, [permissionReq]);

  const abortVaultSearch = useCallback(() => {
    vaultSearchAbortRef.current?.abort();
    vaultSearchAbortRef.current = null;
    setVaultSearchBusy(false);
    setVaultHits(null);
    setVaultHitOn(new Set());
    setVaultSearchError("");
    vaultLastPickedRef.current = [];
    vaultLastPickedQueryRef.current = "";
  }, []);

  const runVaultSearch = useCallback(async (query, folder = "") => {
    const q = String(query || "").trim();
    if (!q) return;
    const scope = String(folder || "").trim();
    vaultSearchAbortRef.current?.abort();
    const ac = new AbortController();
    vaultSearchAbortRef.current = ac;
    setVaultSearchBusy(true);
    setVaultSearchError("");
    setVaultScope(scope);
    setVaultHits({ query: q, hits: [], status: "pending", folder: scope });
    setVaultHitOn(new Set());
    try {
      const res = await seatFetch("/api/vault/find", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          query: q,
          ...(scope ? { folder: scope } : {}),
          // Eigener Vault-Workflow: nur seine Ordner.
          ...(activeFlowRef.current ? { workflow: activeFlowRef.current.id } : {}),
        }),
        signal: ac.signal,
      });
      const json = await res.json().catch(() => ({}));
      if (ac.signal.aborted) return;
      if (!res.ok || json.ok === false) {
        throw new Error(json.error || vaultFindHttpError(res.status));
      }
      const preview = normalizePreviewPayload(json, q);
      setVaultHits({ ...preview, folder: scope });
      setVaultHitOn(defaultSelectedIds(preview.hits));
    } catch (err) {
      if (ac.signal.aborted || err?.name === "AbortError") return;
      setVaultSearchError(err instanceof Error ? err.message : String(err));
      setVaultHits({ query: q, hits: [], status: "error", folder: scope });
      setVaultHitOn(new Set());
    } finally {
      if (vaultSearchAbortRef.current === ac) {
        setVaultSearchBusy(false);
        vaultSearchAbortRef.current = null;
      }
    }
  }, []);
  runVaultSearchRef.current = runVaultSearch;

  runVaultSearchRef.current = runVaultSearch;

  /** "Im Ordner suchen": die letzte Frage im Ordner erneut suchen. */
  const searchInVaultFolder = useCallback(
    (folder) => {
      const q = String(vaultLastQueryRef.current || "").trim();
      if (!q) {
        setError("Keine Frage vorhanden — erst eine Frage stellen.");
        return;
      }
      void runVaultSearch(q, folder);
    },
    [runVaultSearch],
  );

  /** „Im Ordner suchen“ im Quellen-Fenster: letzte Frage, nur dieser Ordner. */
  const searchSourceFolder = useCallback(
    (folder) => {
      if (!String(vaultLastQueryRef.current || "").trim()) {
        const last = [...messagesRef.current]
          .reverse()
          .find((m) => m.role === "user" && String(m.text || "").trim());
        if (last) vaultLastQueryRef.current = String(last.text).trim();
      }
      setVaultHitsOpen(true);
      searchInVaultFolder(folder);
    },
    [searchInVaultFolder],
  );

  const send = useCallback((explicitText) => {
    // Optional explicit text avoids stale closure when callers setInput then send
    // in the same tick (e.g. empty-state starter chips).
    const text = (
      typeof explicitText === "string" ? explicitText : input
    ).trim();
    if (attachBusy) return;
    if (packBlockedRef.current) {
      setError("Guthaben leer. 512k Token sind verbraucht.");
      return;
    }
    if (text && isUiReloadSlash(text)) {
      hardReloadUi();
      return;
    }
    if (!text && vaultSearchBusy && flowAction !== "fork") {
      abortVaultSearch();
      return;
    }

    if (flowAction === "chat" && text) {
      if (/^\/(?:rewind|undo)(?:\s|$)/i.test(text)) {
        setInput("");
        setRewindOpen(true);
        return;
      }
      const renameMatch = text.match(/^\/(?:rename|title)\s+(.+)$/i);
      if (renameMatch) {
        const sid = String(sessionId || "");
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sid)) {
          setError("Umbenennen nur für Grok-Sessions auf Disk.");
          return;
        }
        setInput("");
        void seatFetch(`/api/sessions/${sid}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: renameMatch[1].trim() }),
        })
          .then(async (res) => {
            const json = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(json.error || "Umbenennen fehlgeschlagen");
            setMessages((prev) => [
              ...prev,
              {
                id: `sys-rename-${Date.now()}`,
                role: "system",
                text: `Titel: ${json.title || renameMatch[1].trim()}`,
                streaming: false,
              },
            ]);
          })
          .catch((err) => {
            setError(err instanceof Error ? err.message : String(err));
          });
        return;
      }
    }

    if (!connected || !wsRef.current) return;

    const resolved = resolveComposerAction(flowAction, text);
    const action = resolved.action;
    const body = resolved.text;

    // Fork may run without a directive; chat & deep-search need text and/or files.
    // Anhang-Metadaten inkl. Vorschaubild (nur UI). Der Wire-Form entsteht
    // später in dispatchPayload — dort wird previewUrl abgeschnitten.
    const atts =
      action === "fork"
        ? []
        : pendingAttachments.filter((a) => a && a.path);
    if (action !== "fork" && !body && !atts.length) return;

    if (action === "deep-search" && agent?.id && agent.id !== "grok") {
      setError(
        `Deep Search ist nur im grok-Profil verfügbar (aktiv: ${agent.label || "Agent"})`,
      );
      return;
    }
    if (action === "swarm" && agent?.id && !canSwarm(agent.id)) {
      setError(
        "Swarm ist mit diesem Profil nicht verfügbar — bitte zu °_Agent wechseln.",
      );
      return;
    }
    if (action === "fork" && agent?.id && !canFork(agent.id)) {
      setError(
        `Fork läuft über ^_Code und Grok Build (aktiv: ${agent.label || "Agent"})`,
      );
      return;
    }

    const vaultMode =
      isAgentProfile && action === "chat" && flowAction === "vault";
    const writeMode = isAgentProfile && action === "chat" && resolved.write === true;
    let vaultSelected = [];
    if (vaultMode) {
      // Antwort zuerst: die Engine sucht den Vault im Precheck automatisch.
      // Die Treffer-Auswahl ist nur noch eine optionale Vertiefung nach der
      // Antwort (Büroklammer-/Suchknopf an der Nachricht), kein Senden-Blocker.
      const live = toWireSelected(
        selectedHits(vaultHits?.hits || [], vaultHitOn),
      );
      vaultSelected = live.length ? live : vaultLastPickedRef.current;
    }

    const displayText = buildDisplayText(action, body, atts);
    const flowId = isAgentProfile && activeFlow && (action === "chat" || action === "swarm") ? activeFlow.id : "";
    const payload = {
      id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text: body,
      action,
      displayText,
      ...(flowId ? { workflow: flowId } : {}),
      ...(atts.length ? { attachments: atts } : {}),
      ...(writeMode
        ? { write: true }
        : vaultMode
        ? {
            vaultSearch: true,
            ...(vaultSelected.length ? { vaultSelected } : {}),
          }
        : isAgentProfile && action === "chat" && !generalChat(agentFlows)
          ? { vaultSearch: false }
          : {}),
    };

    // While Grok is working: park in queue (TUI-style wait area)
    if (busy || messages.some((m) => m.streaming)) {
      // Vorschaubilder (Data-URLs) gehören nicht in den localStorage.
      const parked = {
        ...payload,
        ...(payload.attachments?.length
          ? {
              attachments: payload.attachments.map(
                ({ previewUrl: _previewUrl, ...rest }) => rest,
              ),
            }
          : {}),
      };
      queueRef.current = [...queueRef.current, parked];
      setQueue([...queueRef.current]);
      setInput("");
      clearPendingAttachments();
      if (vaultMode) {
        setVaultHits(null);
        setVaultHitOn(new Set());
      }
      requestAnimationFrame(() => scrollToBottom());
      return;
    }

    setInput("");
    clearPendingAttachments();
    if (vaultMode) {
      // Suche laeuft parallel zur Antwort: die Treffer kommen in der
      // Arbeitsleiste, die Antwort steht sofort daneben. Erst danach kann
      // gezielt in einem Ordner weitergesucht werden.
      vaultLastQueryRef.current = body;
      setVaultHitsOpen(false);
      setVaultHits(null);
      setVaultHitOn(new Set());
      setVaultScope("");
      void runVaultSearch(body);
    }
    if (action === "fork") setSendAction("chat");
    dispatchPayload(payload);
  }, [
    attachBusy,
    agent,
    busy,
    clearPendingAttachments,
    connected,
    input,
    isAgentProfile,
    sessionId,
    messages,
    pendingAttachments,
    scrollToBottom,
    flowAction,
    activeFlow,
    agentFlows,
    buildDisplayText,
    dispatchPayload,
    vaultSearchBusy,
    vaultHits,
    vaultHitOn,
    abortVaultSearch,
    runVaultSearch,
  ]);

  /**
   * Klick auf einen Folgeauftrag unter einer Write-Karte („Kürzer“ …).
   * Geht immer als Write-Turn raus, egal welcher Modus gerade gewählt ist,
   * und lässt den Text im Eingabefeld stehen.
   */
  const sendWriteOption = useCallback(
    (label) => {
      const text = String(label || "").trim();
      if (!text || !connected || !wsRef.current || !isAgentProfile) return;
      const payload = {
        id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        text,
        action: "chat",
        displayText: text,
        write: true,
      };
      if (busy || messages.some((m) => m.streaming)) {
        queueRef.current = [...queueRef.current, payload];
        setQueue([...queueRef.current]);
        requestAnimationFrame(() => scrollToBottom());
        return;
      }
      dispatchPayload(payload);
    },
    [busy, connected, dispatchPayload, isAgentProfile, messages, scrollToBottom],
  );

  const rewindPoints = useMemo(
    () => rewindPointsFromMessages(messages),
    [messages],
  );

  const requestRewind = useCallback(
    (dropUserIndex, restoreText = "") => {
      if (!connected || !wsRef.current || wsRef.current.readyState !== 1) return;
      if (busy || rewindBusy) return;
      const drop = Number(dropUserIndex);
      if (!Number.isInteger(drop) || drop < 0) return;
      setRewindBusy(true);
      setRewindOpen(false);
      if (restoreText) setInput(restoreText);
      wsRef.current.send(
        JSON.stringify({ type: "rewind", dropUserIndex: drop }),
      );
    },
    [busy, connected, rewindBusy],
  );

  const sendCompact = useCallback(() => {
    if (!connected || busy) return;
    dispatchPayload({
      text: "/compact",
      action: "chat",
      displayText: "/compact",
    });
  }, [busy, connected, dispatchPayload]);

  const approvePlan = useCallback(() => {
    if (!connected || busy) return;
    dispatchPayload({
      text: "Setze den Plan um.",
      action: "chat",
      displayText: "Setze den Plan um.",
    });
  }, [busy, connected, dispatchPayload]);

  /** „Übernehmen": markierte Treffer sofort als Agent-Kontext senden. */
  const sendVaultSelection = useCallback(() => {
    const picked = toWireSelected(
      selectedHits(vaultHits?.hits || [], vaultHitOn),
    );
    if (picked.length === 0) return;
    vaultLastPickedRef.current = picked;
    const text = String(vaultHits?.query || input.trim());
    vaultLastPickedQueryRef.current = text;
    const payload = {
      id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text,
      action: "chat",
      displayText: text,
      vaultSearch: true,
      vaultSelected: picked,
    };
    setVaultHits(null);
    setVaultHitOn(new Set());
    if (input.trim() === String(vaultHits?.query || "").trim()) setInput("");
    if (busy || messages.some((m) => m.streaming)) {
      queueRef.current = [...queueRef.current, payload];
      setQueue([...queueRef.current]);
      return;
    }
    dispatchPayload(payload);
  }, [
    busy,
    messages,
    input,
    vaultHits,
    vaultHitOn,
    dispatchPayload,
  ]);

  const removeQueued = useCallback((id) => {
    queueRef.current = queueRef.current.filter((q) => q.id !== id);
    setQueue([...queueRef.current]);
  }, []);

  const clearQueue = useCallback(() => {
    queueRef.current = [];
    setQueue([]);
  }, []);

  /**
   * Soft-cancel the live turn via ACP session/cancel.
   * UI stays in "cancelling" until the server emits turn_done — never fake idle
   * while the agent is still working in the background.
   */
  const cancelTurn = useCallback(async () => {
    if (vaultSearchBusy || vaultSearchAbortRef.current) {
      abortVaultSearch();
      if (
        !busy &&
        !streamingRef.current &&
        !busyRef.current &&
        !messages.some((m) => m.streaming)
      ) {
        return;
      }
    }
    // Sync latch — pointerdown+click / canvas+button can double-fire before re-render
    if (cancelling || cancellingRef.current) return;
    // Allow stop while streaming / working chrome even if busy flag lagged
    // (SnackBoard Abbruch must work whenever the busy face is showing)
    if (
      !busy &&
      !streamingRef.current &&
      !busyRef.current &&
      !messages.some((m) => m.streaming)
    ) {
      return;
    }

    cancellingRef.current = true;
    setCancelling(true);
    setError("");
    // Keep working chrome until server confirms turn end
    busyRef.current = true;
    setBusy(true);
    // ACP: client SHOULD mark non-finished tools as cancelled when stopping
    setMessages((prev) =>
      prev.map((m) => {
        if (m.role !== "tool" || m.streaming) return m;
        if (isToolTerminal(m.status)) return m;
        const t = m.text || "";
        if (/·\s*(completed|failed|cancelled)\s*$/i.test(t)) return m;
        if (
          isToolRunning(m.status) ||
          /·\s*(pending|in_progress|running)\s*$/i.test(t)
        ) {
          return {
            ...m,
            status: "cancelled",
            text: formatToolText(
              { title: m.title, status: "cancelled", kind: m.kind },
              t,
            ),
          };
        }
        return m;
      }),
    );

    try {
      // Prefer HTTP so cancel is reliable even if WS message handler is blocked
      // on an in-flight chat await (server still accepts cancel in parallel).
      const res = await seatFetch("/api/bridge/cancel", { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || "Abbruch fehlgeschlagen");
      }
      if (json.cancelled === false && json.reason === "not_busy") {
        // Server already idle — clean local stream state
        busyRef.current = false;
        setBusy(false);
        cancellingRef.current = false;
        setCancelling(false);
        finalizeStreaming();
        scheduleDrainQueue();
        return;
      }
      // Stay in cancelling/busy until turn_done / status.busy=false.
      // Server sends system messages for deferred (critical tool) cancels.
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      // Cancel request failed — do NOT pretend work stopped; leave busy if server still works
      cancellingRef.current = false;
      setCancelling(false);
      // Fall back: try WS cancel once more without clearing busy
      try {
        if (wsRef.current?.readyState === 1) {
          wsRef.current.send(JSON.stringify({ type: "cancel" }));
          cancellingRef.current = true;
          setCancelling(true);
        }
      } catch {
        /* ignore */
      }
    }
  }, [
    abortVaultSearch,
    busy,
    cancelling,
    finalizeStreaming,
    messages,
    scheduleDrainQueue,
    vaultSearchBusy,
  ]);

  const openWiki = useCallback(async () => {
    setError("");
    try {
      // Relative URL — works for localhost:5173 and :5174 Safari Web App
      const res = await fetch("/api/wiki/open", {
        method: "POST",
        headers: { Accept: "application/json" },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) {
        throw new Error(
          json.error ||
            `Wiki konnte nicht geöffnet werden (HTTP ${res.status})`,
        );
      }
      // Soft confirmation in sub line via temporary banner only on note
      if (json.note) {
        setError(""); // success with reveal fallback — no red error
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  const openWorkspace = useCallback(async () => {
    setError("");
    try {
      const res = await fetch("/api/workspace/open", {
        method: "POST",
        headers: { Accept: "application/json" },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) {
        throw new Error(
          json.error ||
            `Workspace konnte nicht geöffnet werden (HTTP ${res.status})`,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((t) => (t === "dark" ? "light" : "dark"));
  }, []);

  const reset = useCallback(() => {
    if (!wsRef.current || busy) return;
    wsRef.current.send(JSON.stringify({ type: "reset" }));
    setMessages([]);
    setError("");
    setBusy(false);
    queueRef.current = [];
    setQueue([]);
  }, [busy]);

  /**
   * Start local `grok agent` via bridge (HTTP — works even if agent is dead).
   * No terminal command needed. Status updates also arrive over WebSocket.
   *
   * Invariant: the on-screen transcript must belong to the live sessionId.
   * Reconnect after /quit or offline archive browse returns a new id — clear
   * the stale view so the next send is not framed by a conversation the agent
   * no longer has.
   */
  const reconnectGrok = useCallback(async () => {
    if (reconnecting) return;
    setReconnecting(true);
    setError("");
    try {
      const res = await seatFetch("/api/bridge/reconnect", { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) {
        throw new Error(json.error || "Grok konnte nicht gestartet werden");
      }
      if (json.connected) {
        const nextId = json.sessionId || null;
        setConnected(true);
        setSessionId(nextId);
        setError("");
        if (nextId !== sessionId) {
          setMessages([]);
          assistantBuf.current = "";
          thoughtBuf.current = "";
          draftBuf.current = "";
          draftsRef.current = [];
          stepsRef.current = [];
        }
      } else {
        throw new Error(json.error || "Grok ist nach dem Start noch offline");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setConnected(false);
    } finally {
      setReconnecting(false);
    }
  }, [reconnecting, sessionId]);

  /**
   * Quit local `grok agent` (like TUI /quit). Bridge stays up; status → offline.
   */
  const disconnectGrok = useCallback(async () => {
    if (reconnecting || !connected) return;
    setReconnecting(true);
    setError("");
    try {
      const res = await seatFetch("/api/bridge/disconnect", { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) {
        throw new Error(json.error || "Grok konnte nicht beendet werden");
      }
      setConnected(false);
      setBusy(false);
      setSessionId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setReconnecting(false);
    }
  }, [connected, reconnecting]);

  /**
   * Switch the ACP agent (Grok ↔ Claude ↔ glyph-agent). The bridge restarts
   * into the other binary, so this always yields a fresh session — the
   * transcript is dropped for the same reason reconnect drops it.
   */
  const switchAgent = useCallback(
    async (id) => {
      if (!id || agentSwitching || id === agent?.id) return;
      setAgentSwitching(true);
      setError("");
      try {
        const res = await seatFetch("/api/bridge/agent", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || json.ok === false) {
          throw new Error(json.error || "Agentwechsel fehlgeschlagen");
        }
        if (json.agent) setAgent(json.agent);
        if (!json.already) {
          setMessages([]);
          assistantBuf.current = "";
          thoughtBuf.current = "";
          draftBuf.current = "";
          draftsRef.current = [];
          stepsRef.current = [];
          queueRef.current = [];
          setQueue([]);
          // Fresh bridge session after agent switch — drop previous id so
          // /api/context cannot re-read a leftover grok signals.json (500k).
          setSessionId(null);
          // Drop sticky model from previous profile so LVL window follows the
          // new profile default (e.g. glyph-agent → 256k, not leftover grok 500k).
          traceRef.current = null;
          const r = resolveContextWindow("", id);
          setContextInfo({
            used: null,
            window: r.window,
            model: "",
            softCapPercent: 80,
            estimated: true,
            source: r.source,
          });
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setAgentSwitching(false);
      }
    },
    [agent, agentSwitching],
  );

  /** Offline → connect; verbunden → /quit (offline). */
  const toggleGrokConnection = useCallback(() => {
    if (connected) return disconnectGrok();
    return reconnectGrok();
  }, [connected, disconnectGrok, reconnectGrok]);

  /**
   * After Overview confirm (Enter / double-click / Öffnen):
   * show disk transcript; adopt sessionId only when live resume worked.
   *
   * Wrong-session trap: if session/load fails while we are still connected,
   * the agent stays on the old live sessionId. Replacing the transcript with
   * another session’s history would make the next send hit the wrong chat —
   * so on liveError while connected we only surface the banner.
   * Offline browse still shows disk history (read-only until reconnect).
   */
  const handleOpenSession = useCallback(
    (payload) => {
      if (payload?.liveError) {
        setError(payload.liveError);
      } else {
        setError("");
      }

      const liveOk = Boolean(payload?.live);
      if (!liveOk && connected) {
        // Keep current transcript + live sessionId; do not pretend we switched.
        return;
      }

      const list = Array.isArray(payload?.messages) ? payload.messages : [];
      setMessages(
        list.map((m, i) => ({
          id: m.id || `hist-${i}`,
          role: m.role === "user" ? "user" : "assistant",
          text: m.text || "",
          streaming: false,
          ...(m.at != null ? { at: m.at } : m.createdAt != null ? { at: m.createdAt } : {}),
        })),
      );
      assistantBuf.current = "";
      thoughtBuf.current = "";
      draftBuf.current = "";
      draftsRef.current = [];
      stepsRef.current = [];
      // Pin live id only after a successful session/load (or already-active open).
      if (liveOk && payload?.sessionId) {
        setSessionId(payload.sessionId);
      } else if (!liveOk && payload?.session?.id) {
        // Offline archive view — show which disk session is on screen.
        // Reconnect will clear this transcript when a new live id appears.
        setSessionId(payload.session.id);
      }
      if (payload?.session?.cwd) setCwd(payload.session.cwd);
      scrollToBottom({ force: true });
    },
    [scrollToBottom, connected],
  );

  const snackDemo = useMemo(() => {
    if (typeof window === "undefined") return false;
    try {
      const v = new URLSearchParams(window.location.search).get("snack");
      return v === "stuffed" || v === "ko" || v === "1";
    } catch {
      return false;
    }
  }, []);

  const toolCardDemo = useMemo(() => {
    if (typeof window === "undefined") return false;
    try {
      return new URLSearchParams(window.location.search).get("toolcard") === "demo";
    } catch {
      return false;
    }
  }, []);

  const visibleMessages = toolCardDemo ? TOOLCARD_DEMO_MESSAGES : messages;
  const transcript = useMemo(
    () => transcriptWindow(visibleMessages, transcriptRevealed),
    [visibleMessages, transcriptRevealed],
  );

  const revealOlderMessages = useCallback(() => {
    const el = listRef.current;
    pendingOlderScrollRef.current = el ? el.scrollHeight : null;
    setTranscriptRevealed((n) => n + TRANSCRIPT_WINDOW);
  }, []);

  useLayoutEffect(() => {
    const prev = pendingOlderScrollRef.current;
    if (prev == null) return;
    pendingOlderScrollRef.current = null;
    const el = listRef.current;
    if (!el) return;
    programmaticScrollRef.current = true;
    el.scrollTop += el.scrollHeight - prev;
    requestAnimationFrame(() => {
      programmaticScrollRef.current = false;
    });
  }, [transcriptRevealed]);

  /**
   * Deep Search nur Grok, Fork nur ^_Code und Grok, Swarm nur °_Agent und ^_Code.
   * Was der Kopf nicht kann, steht nicht im Menü.
   */
  const caps = agent?.capabilities;
  const canDeepSearch = caps ? Boolean(caps.deepSearch) : true;
  const canSwarmAction = caps ? Boolean(caps.swarm) : true;
  // Fork: ^_Code und Grok Build — im °_Agent gesperrt (keine Session-Übersicht).
  const canForkAction = canFork(agent?.id);
  // Session-Lupe (persistent) nur bei sessionList:true (Grok); Aktivität nur bei activity:true.
  const canBrowseSessions = caps ? Boolean(caps.sessionList) : true;
  const canSeeActivity = caps ? Boolean(caps.activity) : true;
  /** Routine-Lage (Job-Ordner, offene To-dos/Aufgaben): nur Köpfe mit der Fähigkeit. */
  const canSeeRoutines = caps ? Boolean(caps.routines) : false;
  const agentLabel = agent?.label || "Agent";
  /**
   * Kopfzeile: der aktive Kopf — klar benannt (Grok / Code / Agent).
   * Keine Rollen-Sprech-Reste wie „Build Term for …" (Meldung 2026-10-03).
   */
  const productTerm = useMemo(() => {
    const id = agent?.id || "";
    if (id === "_tick" || id === "tick") return "Tick";
    if (id === "_code" || id === "code" || id === "claude") return "Code";
    if (id === "glyph-agent" || id === "agent") return "Agent";
    return "Grok";
  }, [agent?.id]);
  const unavailableFor = useCallback(
    (what) => `${what} ist nur im grok-Profil verfügbar (aktiv: ${agentLabel})`,
    [agentLabel],
  );
  /** Tooltip for the agent picker: command + why some controls are greyed. */
  const agentPickTitle = useMemo(() => {
    if (!agent) return "Agent wählen";
    const lines = [`Agent: ${agent.label}`];
    if (agent.command) lines.push(agent.command);
    if (agent.hint) lines.push(agent.hint);
    if (agentSwitching) lines.push("Wechsel läuft…");
    return lines.join("\n");
  }, [agent, agentSwitching]);

  // A persisted "deep-search" choice must not survive a switch to an agent
  // that cannot run it — fall back to plain chat.
  useEffect(() => {
    if (!canDeepSearch && flowAction === "deep-search") {
      setSendAction("chat");
    }
    if (!canSwarmAction && flowAction === "swarm") {
      setSendAction("chat");
    }
    if (!canForkAction && flowAction === "fork") {
      setSendAction("chat");
    }
    if (!isAgentProfile && (flowAction === "vault" || flowAction === "write")) {
      setSendAction("chat");
    }
    // Eigener Workflow gelöscht/ausgeblendet oder eingebauter Modus ausgeblendet.
    if (isCustomFlowId(sendAction) && (!isAgentProfile || (agentFlows && !activeFlow))) {
      setSendAction("chat");
    } else if (isAgentProfile && sendAction !== "chat" && seedMissing(sendAction, agentFlows)) {
      setSendAction("chat");
    }
  }, [canDeepSearch, canSwarmAction, canForkAction, isAgentProfile, sendAction, flowAction, agentFlows, activeFlow]);

  // Workflows von °_Agent laden (nur Mac): Modusmenü folgt Karte und Agent.
  useEffect(() => {
    if (webSurface || !isAgentProfile) return undefined;
    let alive = true;
    const load = async () => {
      try {
        const res = await fetch("/api/workflows", { cache: "no-store" });
        const data = await res.json().catch(() => ({}));
        if (alive && res.ok && data.workflows) setAgentFlows(data);
      } catch {
        /* Menü bleibt bei den eingebauten Modi */
      }
    };
    void load();
    window.addEventListener("glyph:workflows-changed", load);
    return () => {
      alive = false;
      window.removeEventListener("glyph:workflows-changed", load);
    };
  }, [webSurface, isAgentProfile]);

  // Same for panels that are open when the agent changes under them.
  // Kalender-Panel bleibt offen (Tab Plan gilt für alle Profile; Aktivität ggf. deaktiviert).
  useEffect(() => {
    if (!canBrowseSessions && drawer === "search") setDrawer(null);
  }, [canBrowseSessions, drawer]);

  // Working UI: server busy OR any in-flight stream (thought / answer / tools)
  const isWorking = useMemo(
    () => busy || vaultSearchBusy || messages.some((m) => m.streaming),
    [busy, messages, vaultSearchBusy],
  );
  const sendPointerArmedRef = useRef(false);
  /** Letzter Send-Impuls — schützt vor Doppel-Tap, der den Turn cancelt. */
  const sendTapAtRef = useRef(0);
  const onSendButton = useCallback(() => {
    const canQueue =
      input.trim() ||
      flowAction === "fork" ||
      (pendingAttachments.length > 0 && flowAction !== "fork");
    if (isWorking) {
      if (canQueue) {
        sendTapAtRef.current = Date.now();
        send();
        return;
      }
      // Zweiter Tap direkt nach dem Senden: der Composer ist inzwischen leer
      // und isWorking true — ohne Sperre würde dieser Tap den gerade
      // gestarteten Turn canceln.
      if (Date.now() - sendTapAtRef.current < 800) return;
      if (!cancelling) void cancelTurn();
      return;
    }
    if (snackDemo) return;
    sendTapAtRef.current = Date.now();
    send();
  }, [
    cancelling,
    cancelTurn,
    input,
    isWorking,
    pendingAttachments.length,
    send,
    flowAction,
    snackDemo,
  ]);
  /** Demo forces the working send face so the stuffed board is visible. */
  const showWorking = isWorking || snackDemo;
  const showStuffed = snackStuffed || snackDemo;

  // Last assistant-trace model (this session). Not the configured primary→reserve pair.
  const lastTraceModel = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i]?.trace?.model;
      if (m) return String(m);
    }
    if (traceRef.current?.model) return String(traceRef.current.model);
    return "";
  }, [messages]);

  // Effective model for window map (last assistant trace beats session signals)
  const effectiveModel = lastTraceModel || contextInfo.model || "";

  const meterWindow = contextInfo.window;

  /**
   * Unsichtbarer Prompt-Anteil (System-Prompt + Precheck + Werkzeuge).
   * Erst ab der ersten Nachricht: ein leeres Fenster zeigt 0 %, danach die
   * reale Last. Bei Grok (CLI) gibt es diesen Prompt-Aufbau nicht.
   */
  const meterOverhead =
    messages.length === 0
      ? 0
      : isCloudModelProfile(agent?.id || "")
        ? PROMPT_OVERHEAD_TOKENS.cloud
        : 0;
  const grokHudText = useMemo(() => {
    const short = shortModelLabel(effectiveModel);
    return short === "—" ? "CLI" : short;
  }, [effectiveModel]);

  // Client-side used estimate when server has no signals (claude / glyph-agent / new chat)
  const estimatedUsed = useMemo(() => {
    return estimateTokensFromTexts(
      messages.map((m) => m.text).filter(Boolean),
    );
  }, [messages]);

  const contextFill = useMemo(() => {
    const base =
      contextInfo.estimated || contextInfo.used == null
        ? estimatedUsed
        : contextInfo.used;
    // Unsichtbarer Prompt-Anteil mitrechnen (siehe meterOverhead oben).
    const withOverhead = withPromptOverhead(base, meterOverhead);
    return contextFillRatio(withOverhead, meterWindow);
  }, [contextInfo, estimatedUsed, meterWindow, meterOverhead]);

  // Neuer/leerer Chat: Kosten wieder bei 0.
  useEffect(() => {
    if (messages.length === 0) setChatCostUsd(0);
  }, [messages.length]);

  const goldFill = useMemo(
    () =>
      goldFillRatio(contextFill, scrollHud.scrollRatio, scrollHud.hasOverflow),
    [contextFill, scrollHud],
  );

  const displayUsed = useMemo(() => {
    if (contextInfo.estimated || contextInfo.used == null) return estimatedUsed;
    return contextInfo.used;
  }, [contextInfo, estimatedUsed]);

  const meterUsed = useMemo(
    () => withPromptOverhead(displayUsed, meterOverhead),
    [displayUsed, meterOverhead],
  );

  // ~ when used is client-estimated (no signals) — window may still be exact
  const displayEstimated =
    Boolean(contextInfo.estimated) || contextInfo.used == null;

  // Fetch context used/window (grok signals or map defaults)
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const params = new URLSearchParams();
        if (sessionId) params.set("sessionId", sessionId);
        if (agent?.id) params.set("profile", agent.id);
        // Prefer live trace; never send a foreign sticky model from a prior
        // profile (e.g. grok-4.5 while on glyph-agent).
        const profileId = agent?.id || "grok";
        let modelHint =
          (traceRef.current && traceRef.current.model) || contextInfo.model || "";
        if (
          modelHint &&
          !isModelCompatibleWithProfile(modelHint, profileId)
        ) {
          modelHint = "";
        }
        if (modelHint) params.set("model", String(modelHint));
        const res = await seatFetch(`/api/context?${params.toString()}`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const j = await res.json();
        if (cancelled || !j?.ok) return;
        const fallbackWin =
          PROFILE_DEFAULT_WINDOWS[profileId] ??
          resolveContextWindow("", profileId).window;
        const serverModel = String(j.model || "");
        const nextModel =
          serverModel && isModelCompatibleWithProfile(serverModel, profileId)
            ? serverModel
            : modelHint || profileId;
        setContextInfo({
          used: j.used != null ? Number(j.used) : null,
          window: Number(j.window) || fallbackWin,
          model: nextModel,
          softCapPercent: Number(j.softCapPercent) || 80,
          estimated: Boolean(j.estimated),
          source: String(j.source || "default"),
        });
      } catch {
        /* ignore — keep last known */
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- contextInfo.model intentionally not a dep (write target)
  }, [sessionId, agent?.id, isWorking, messages.length]);

  // Poll grok signals while tools run (context grows without turn_done)
  useEffect(() => {
    if (!isWorking || agent?.id !== "grok") return undefined;
    const id = window.setInterval(() => {
      const params = new URLSearchParams();
      if (sessionId) params.set("sessionId", sessionId);
      params.set("profile", "grok");
      void fetch(`/api/context?${params.toString()}`, { cache: "no-store" })
        .then((r) => r.json())
        .then((j) => {
          if (!j?.ok) return;
          const fallbackWin =
            PROFILE_DEFAULT_WINDOWS.grok ??
            resolveContextWindow("", "grok").window;
          setContextInfo({
            used: j.used != null ? Number(j.used) : null,
            window: Number(j.window) || fallbackWin,
            model: String(j.model || ""),
            softCapPercent: Number(j.softCapPercent) || 80,
            estimated: Boolean(j.estimated),
            source: String(j.source || "default"),
          });
        })
        .catch(() => {});
    }, CONTEXT_POLL_MS);
    return () => window.clearInterval(id);
  }, [isWorking, agent?.id, sessionId]);

  // Re-measure scroll HUD when transcript size changes
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    requestAnimationFrame(() => setScrollHud(scrollMetrics(el)));
  }, [messages.length, isWorking, webUnlocked]);

  // Wiederkehrende To-dos: Systemzeile im Chat wenn UI offen (Q20=B)
  const recurringEventsAfterRef = useRef("");
  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      try {
        const after = recurringEventsAfterRef.current;
        const q = after ? `?after=${encodeURIComponent(after)}` : "";
        const res = await fetch(`/api/recurring/events${q}`);
        const j = await res.json().catch(() => ({}));
        if (!res.ok || cancelled) return;
        const events = Array.isArray(j.events) ? j.events : [];
        if (!events.length) return;
        // Erster Poll: nur Cursor setzen, keine Flut alter Events
        if (!recurringEventsAfterRef.current) {
          const last = events[events.length - 1];
          recurringEventsAfterRef.current = String(last.ts || "");
          return;
        }
        for (const ev of events) {
          if (ev.ts) recurringEventsAfterRef.current = String(ev.ts);
          if (ev.type !== "run") continue;
          const title = String(ev.title || ev.id || "To-do");
          const ok = Boolean(ev.ok);
          const preview = String(ev.preview || "").trim();
          const line = ok
            ? `To-do fertig: ${title}${preview ? ` — ${preview.slice(0, 160)}` : ""}`
            : `To-do Fehler: ${title}${preview ? ` — ${preview.slice(0, 160)}` : ""}`;
          setMessages((prev) => [
            ...prev,
            {
              id: `recurring-${ev.ts || Date.now()}-${ev.id || ""}`,
              role: "system",
              text: line,
            },
          ]);
        }
      } catch {
        /* offline ok */
      }
    };
    void poll();
    const id = window.setInterval(poll, 20000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, []);

  // Keep streaming mirror in sync (e.g. after history load / finalize)
  useEffect(() => {
    streamingRef.current = messages.some((m) => m.streaming);
  }, [messages]);

  useEffect(() => {
    cancellingRef.current = cancelling;
  }, [cancelling]);

  // Reset activity clock when a turn starts so we don't flash stuffed immediately
  useEffect(() => {
    if (snackDemo) return undefined;
    if (isWorking) {
      lastActivityRef.current = Date.now();
      setSnackStuffed(false);
    } else {
      setSnackStuffed(false);
    }
    return undefined;
  }, [isWorking, snackDemo]);

  // Poll: busy + silent too long → stuffed snack (X_X overate)
  useEffect(() => {
    if (snackDemo || !isWorking) return undefined;
    const id = window.setInterval(() => {
      if (Date.now() - lastActivityRef.current >= SNACK_STALE_MS) {
        setSnackStuffed(true);
      }
    }, 2000);
    return () => window.clearInterval(id);
  }, [isWorking, snackDemo]);

  // Safety net: if idle with parked items, drain (covers missed turn_done)
  useEffect(() => {
    if (!isWorking && queue.length > 0 && connected) {
      scheduleDrainQueue();
    }
  }, [isWorking, queue.length, connected, scheduleDrainQueue]);

  const prevSessionRef = useRef(sessionId);
  useEffect(() => {
    const on = isAgentProfile && flowAction === "vault";
    if (!isAgentProfile) {
      setVaultHits(null);
      setVaultHitOn(new Set());
      setVaultSearchError("");
      vaultLastPickedRef.current = [];
      vaultLastPickedQueryRef.current = "";
      return;
    }
    const prev = prevSessionRef.current;
    prevSessionRef.current = sessionId;
    saveVaultSearchOn(sessionId, on);
    if (prev && sessionId && prev !== sessionId) {
      vaultLastPickedRef.current = [];
      vaultLastPickedQueryRef.current = "";
      setVaultHits(null);
      setVaultHitOn(new Set());
      setVaultSearchError("");
    }
  }, [sessionId, isAgentProfile, sendAction, flowAction]);
  const workingSeconds = useWorkingSeconds(showWorking);

  /** Session, paths, and build — only in the subtitle tooltip (quiet by default). */
  const headerTooltip = useMemo(() => {
    const lines = [];
    lines.push(
      seat === "phone" ? "Sitz: Handy" : seat === "web" ? "Sitz: Web" : "Sitz: Schreibtisch",
    );
    if (sessionId) lines.push(`Session ${sessionId}`);
    // Web-Fläche: keine lokalen Pfade und keine interne Adresse — der Ordner
    // enthält den Benutzernamen des Host-Rechners.
    if (cwd && !webSurface) lines.push(cwd);
    lines.push(
      GLYPH_BUILD_LABEL
        ? `UI ${GLYPH_BUILD_LABEL} · v${GLYPH_VERSION}${GLYPH_BUILD_STAMP ? ` · Build ${GLYPH_BUILD_STAMP}` : ""}`
        : `UI v${GLYPH_VERSION}`,
    );
    if (bridgeMeta) {
      const bridgeMark = glyphBuildLabel(bridgeMeta.build);
      lines.push(
        bridgeMark
          ? `Bridge ${bridgeMark} · v${bridgeMeta.version}`
          : `Bridge v${bridgeMeta.version}`,
      );
      if (!webSurface) {
        lines.push(`${bridgeMeta.host}:${bridgeMeta.port}`);
        if (bridgeMeta.root) lines.push(bridgeMeta.root);
      }
    }
    if (modelHud?.label && !webSurface) lines.push(`Model: ${modelHud.label}`);
    return lines.length ? lines.join("\n") : undefined;
  }, [seat, sessionId, cwd, bridgeMeta, modelHud, webSurface]);

  /** Siehe skillsReqRef — HUD-Antworten verschiedener Profile dürfen sich nicht überholen. */
  const hudReqRef = useRef(0);
  const refreshModelHud = useCallback(async () => {
    const profileId = agent?.id || "";
    const req = ++hudReqRef.current;
    // Web-Fläche: /api/bindings ist dort gesperrt (403) — die Modellnamen
    // liefert /api/health. Sonst blieb „Grok Build (CLI)“ vom Laden stehen.
    if (webSurface) {
      try {
        const res = await seatFetch("/api/health", { cache: "no-store" });
        const j = await res.json().catch(() => ({}));
        if (req !== hudReqRef.current || !res.ok) return;
        setModelHud(
          j.models
            ? modelHudFromBindings({ models: j.models }, profileId || "glyph-agent")
            : { kind: "agent", label: "°_Agent", mismatch: false },
        );
      } catch {
        /* ignore */
      }
      return;
    }
    if (!isCloudModelProfile(profileId)) {
      setModelHud({
        kind: "grok",
        label: "Grok Build (CLI)",
        mismatch: false,
      });
      return;
    }
    try {
      const res = await fetch("/api/bindings", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (req !== hudReqRef.current) return;
      if (!res.ok) return;
      setModelHud(modelHudFromBindings(data, profileId));
    } catch {
      /* ignore */
    }
  }, [agent?.id, webSurface]);

  /** Read-only poll for the model pill. Writes: connect, Graph-save, mismatch-Klick. */
  useEffect(() => {
    if (!webSurface && !isCloudModelProfile(agent?.id || "")) {
      setModelHud({
        kind: "grok",
        label: "Grok Build (CLI)",
        mismatch: false,
      });
      return undefined;
    }
    void refreshModelHud();
    const id = window.setInterval(() => void refreshModelHud(), 15000);
    return () => window.clearInterval(id);
  }, [agent?.id, refreshModelHud, webSurface]);

  /** Apply saved models when the agent connects — not every poll. */
  useEffect(() => {
    if (!connected || !isCloudModelProfile(agent?.id || "")) return undefined;
    let cancelled = false;
    (async () => {
      await fetch("/api/models/apply", { method: "POST" }).catch(() => {});
      if (!cancelled) void refreshModelHud();
    })();
    return () => {
      cancelled = true;
    };
  }, [agent?.id, connected, refreshModelHud]);

  /**
   * Provider-Wechsel im Header.
   * Setzt NUR den Modus — die Modell-Paare bleiben unangetastet. Der Nutzer
   * entscheidet selbst, welches Modell Primary/Reserve ist (Anbindung/Graph).
   * Ein automatischer Tausch war der Fehler: „Fallback" hat glm zum Primary
   * gemacht, obwohl DeepSeek Flash gewollt war.
   */
  const handleProviderChange = useCallback(
    async (mode) => {
      const kind =
        agent?.id === "_tick" || agent?.id === "_code" ? "code" : "agent";
      try {
        await fetch("/api/bindings", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ provider: mode, kind }),
        });
      } catch {
        /* ignore */
      }
      void refreshModelHud();
    },
    [agent?.id, refreshModelHud],
  );

  /** Stale UI vs running bridge — only then surface a banner. */
  const buildMismatch = Boolean(
    bridgeMeta &&
      GLYPH_BUILD > 0 &&
      bridgeMeta.build > 0 &&
      GLYPH_BUILD !== bridgeMeta.build,
  );

  // Bridge neuer als die geladene Seite: der Tab hält ein altes Bundle. Einmal
  // je Bridge-Build selbst neu laden (sessionStorage verhindert eine Schleife).
  useEffect(() => {
    if (!buildMismatch || !(bridgeMeta.build > GLYPH_BUILD)) return;
    const key = `glyph-reloaded-for-${bridgeMeta.build}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      return;
    }
    window.location.reload();
  }, [buildMismatch, bridgeMeta?.build]);

  // glyph-ui.com: ab 640 px steht „/ Befehle“ als Knopf in der Eingabezeile
  // (wie im Figma-Vorschlag) — dann nicht noch einmal im Platzhalter.
  const [slashHintShown, setSlashHintShown] = useState(
    () =>
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(min-width: 640px)").matches,
  );
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return undefined;
    const mq = window.matchMedia("(min-width: 640px)");
    const on = () => setSlashHintShown(mq.matches);
    on();
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);

  const composerPlaceholder = useMemo(() => {
    if (!connected) {
      return `Offline — tippen ok · / für Skills · senden nach ${agentLabel}-Verbindung`;
    }
    if (cancelling) {
      return `Abbruch… ${workingSeconds}s — warte auf sicheres Turn-Ende`;
    }
    if (showStuffed) {
      return snackDemo
        ? `DEMO: Glyph got lost… in space — ?snack=stuffed · weg: URL ohne param`
        : `Glyph got lost… in space · ${workingSeconds}s still — tippen = Stopp · dann neu`;
    }
    if (isWorking) {
      // Short on purpose: stop/queue is the round button + empty Enter — no reminder spam
      return `${agentLabel} work… ${workingSeconds}s`;
    }
    if (isAgentProfile && vaultSearchBusy) {
      return "Suche im Vault…";
    }
    if (flowAction === "vault" && vaultHits) {
      return "Treffer in der Leiste anwählen · Mit Auswahl senden";
    }
    if (flowAction === "vault") {
      return "Vault… Arbeitsordner, Treffer in der Leiste";
    }
    if (flowAction === "deep-search") {
      return "Deep Search Query… z. B. Compare Postgres 17 vs MySQL 9";
    }
    if (flowAction === "swarm") {
      return "Thema eingeben — Swarm sucht und belegt mit Quellen";
    }
    if (flowAction === "write") {
      return "Text oder Stichpunkte einfügen — optional mit Auftrag, z. B. „als E-Mail“";
    }
    if (flowAction === "fork") {
      return "Optional: Directive für den Fork… (leer = nur Session branchen)";
    }
    // Keep short: attach hints live in the empty state; long copy wraps badly on phones
    if (webSurface && slashHintShown) return "Nachricht an Glyph …";
    return "Nachricht an Glyph …  ·  / für Befehle";
  }, [
    webSurface,
    slashHintShown,
    connected,
    isWorking,
    showStuffed,
    snackDemo,
    cancelling,
    flowAction,
    workingSeconds,
    agentLabel,
    isAgentProfile,
    vaultSearchBusy,
    vaultHits,
  ]);

  // Profile-dependent skills (offline-capable disk scan on the bridge)
  const loadSkills = useCallback(async (profileId) => {
    const id = profileId || "grok";
    const req = ++skillsReqRef.current;
    setSkillsLoading(true);
    setSkillsError("");
    try {
      const res = await fetch(`/api/skills?profile=${encodeURIComponent(id)}`);
      const json = await res.json();
      if (req !== skillsReqRef.current) return;
      if (!res.ok) throw new Error(json.error || "Skills laden fehlgeschlagen");
      setSkills(Array.isArray(json.skills) ? json.skills : []);
      setSkillsHint(json.hint || null);
    } catch (err) {
      if (req !== skillsReqRef.current) return;
      setSkills([]);
      setSkillsHint(null);
      setSkillsError(err instanceof Error ? err.message : String(err));
    } finally {
      if (req === skillsReqRef.current) setSkillsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSkills(agent?.id || "grok");
  }, [agent?.id, loadSkills]);

  // Prompt-History ist pro Profil gespeichert — der In-Memory-Stand darf beim
  // Kopfwechsel nicht den alten Verlauf anbieten.
  useEffect(() => {
    setHistoryItems([]);
    setHistoryOpen(false);
    setHistoryIndex(null);
  }, [agent?.id]);

  const skillCatalog = useMemo(
    () =>
      (skills || []).map((s) => ({
        ...s,
        kind: "skill",
        name: String(s.name || "").replace(/^\//, ""),
      })),
    [skills],
  );

  const commandCatalog = useMemo(
    () =>
      withUiReloadCommand(
        (agentCommands || []).map((c) => ({
          ...c,
          kind: c.kind === "ui" ? "ui" : "command",
          name: String(c.name || "").replace(/^\//, ""),
        })),
      ),
    [agentCommands],
  );

  const slashItems = useMemo(
    () => rankCatalog(skillCatalog, commandCatalog, slashQuery),
    [skillCatalog, commandCatalog, slashQuery],
  );

  const composerSlashHl = useMemo(
    () => findSlashHighlightRanges(input, skillCatalog, commandCatalog).length > 0,
    [input, skillCatalog, commandCatalog],
  );

  useEffect(() => {
    if (!slashOpen) return;
    if (slashItems.length === 0) {
      setSlashIndex(0);
      return;
    }
    setSlashIndex((i) => Math.min(Math.max(0, i), slashItems.length - 1));
  }, [slashOpen, slashItems.length, slashQuery]);

  /** 1-line default; grow *up* (toolbar stays put) to CSS --composer-max-h.
   *  Overlay metrics copy from the textarea (applyComposerMirrorMetrics).
   *  Empty value: force min-height — iOS Safari scrollHeight grows with a
   *  wrapped placeholder and balloons the empty composer (narrow phones). */
  const resizeComposer = useCallback(() => {
    const ta = composerRef.current;
    if (!ta) return;
    const mirror = ta.previousElementSibling?.classList?.contains(
      "composer-highlight",
    )
      ? ta.previousElementSibling
      : null;

    const wrap = ta.closest(".composer-input-wrap");
    const minVar = wrap
      ? getComputedStyle(wrap).getPropertyValue("--composer-min-h").trim()
      : "";
    const rootFs = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const minH = minVar.endsWith("rem")
      ? parseFloat(minVar) * rootFs
      : parseFloat(minVar) || rootFs * 2.25;
    const maxCss = parseFloat(getComputedStyle(ta).maxHeight);
    const maxH = Number.isFinite(maxCss) && maxCss > 0 ? maxCss : 448;

    ta.style.height = "auto";
    ta.style.minHeight = "";

    const empty = ta.value.length === 0;
    const h = empty
      ? minH
      : Math.min(Math.max(ta.scrollHeight, minH), maxH);
    ta.style.height = `${h}px`;
    ta.style.minHeight = `${h}px`;

    if (mirror) applyComposerMirrorMetrics(ta, mirror);
  }, []);
  resizeComposerRef.current = resizeComposer;

  useLayoutEffect(() => {
    resizeComposer();
  }, [input, resizeComposer, webUnlocked]);

  /* Handy (glyph-ui.com): Der Eingabebereich ist unten festgepinnt. Seine echte
     Höhe (Hinweiszeile, Token-Leiste, mehrzeilige Eingabe) wird als
     --web-dock-h gesetzt, damit der Chat genau darüber endet und die letzte
     Zeile einer Antwort nicht unter dem Eingabefeld verschwindet. */
  useEffect(() => {
    if (!webSurface) return undefined;
    const el = composerDockRef.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const root = document.documentElement;
    const apply = () => {
      root.style.setProperty("--web-dock-h", `${Math.ceil(el.getBoundingClientRect().height)}px`);
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.style.removeProperty("--web-dock-h");
    };
  }, [webSurface, webUnlocked]);

  /* Keep mirror width in sync when the composer pane is resized. */
  useEffect(() => {
    const ta = composerRef.current;
    if (!ta || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      resizeComposer();
    });
    ro.observe(ta);
    return () => ro.disconnect();
  }, [resizeComposer, webUnlocked]);

  /* Close mode menu on outside click / Escape. */
  useEffect(() => {
    if (!modeMenuOpen) return;
    const onDown = (e) => {
      if (modeMenuRef.current && !modeMenuRef.current.contains(e.target)) {
        setModeMenuOpen(false);
      }
    };
    const onKey = (e) => {
      if (e.key === "Escape") setModeMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [modeMenuOpen]);

  const applySlashInsert = useCallback(
    (itemOrName) => {
      const item =
        itemOrName && typeof itemOrName === "object"
          ? itemOrName
          : { name: itemOrName };
      const name = String(item.name || "").replace(/^\//, "");
      if (isUiReloadItem(item) || isUiReloadSlash("/" + name)) {
        hardReloadUi();
        return;
      }
      const el = composerRef.current;
      const cursor =
        el && typeof el.selectionStart === "number"
          ? el.selectionStart
          : input.length;
      const result = insertSlashCommand(input, cursor, name);
      if (!result) return;
      setInput(result.text);
      setSlashOpen(false);
      setSlashQuery("");
      requestAnimationFrame(() => {
        const ta = composerRef.current;
        if (!ta) return;
        ta.focus();
        try {
          ta.setSelectionRange(result.cursor, result.cursor);
        } catch {
          /* ignore */
        }
        resizeComposer();
      });
    },
    [input, resizeComposer],
  );

  const syncSlashFromComposer = useCallback((text, cursor, { typing = false } = {}) => {
    const token = slashTokenAt(text, cursor);
    if (!token) {
      setSlashOpen(false);
      setSlashQuery("");
      return;
    }
    if (drawer === "skills") {
      setSlashQuery(token.query);
      return;
    }
    if (
      !shouldOpenSkillsFromComposer(text, cursor, {
        typing,
        skills: skillCatalog,
        commands: commandCatalog,
      })
    ) {
      return;
    }
    openDrawer("skills", { query: token.query });
  }, [openDrawer, drawer, skillCatalog, commandCatalog]);

  // Cmd/Ctrl+K → Extensions-Modal
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && (e.key === "k" || e.key === "K")) {
        // Don't steal when typing in non-composer fields with explicit handling
        e.preventDefault();
        openDrawer("skills");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openDrawer]);

  // Keep Snack mounted briefly after work ends so Kopf←Snack morph can play
  const [snackAlive, setSnackAlive] = useState(false);
  useEffect(() => {
    if (showWorking) {
      setSnackAlive(true);
      return undefined;
    }
    if (!snackAlive) return undefined;
    const t = setTimeout(() => setSnackAlive(false), 780);
    return () => clearTimeout(t);
  }, [showWorking, snackAlive]);

  // Fehler: Augen weg — App.setError kennt die Raupe nicht, also über error-State.
  const errorSeenRef = useRef("");
  const [snakeEyesAway, setSnakeEyesAway] = useState(false);
  useEffect(() => {
    if (error && error !== errorSeenRef.current && !showWorking) {
      errorSeenRef.current = error;
      setSnakeEyesAway(true);
      const t = setTimeout(() => setSnakeEyesAway(false), 1600);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [error, showWorking]);


  if (webSurface && !webUnlocked) {
    return (
      <WebGate
        hint={webGateHint}
        onUnlocked={() => {
          setWebGateHint("");
          setWebUnlocked(true);
          // Ohne dieses Nachladen bliebe packAccess null und webRole "owner".
          void refreshWebAccess();
        }}
      />
    );
  }

  return (
    <div
      className={`app${webSurface ? " app--web" : ""}${drawer ? " app--drawer-open" : ""}${drawer ? ` app--drawer-${drawerSide}` : ""}`}
      data-drawer={drawer || ""}
    >
      {webSurface ? null : (
      <aside
        className="side-rail"
        aria-label="Hauptaktionen"
      >
        <button
          type="button"
          className="side-rail-btn"
          onClick={() => (showCalendar ? closeDrawer() : openDrawer("plan"))}
          title="Plan & Aktivität — wiederkehrende To-dos + Heatmap"
          aria-label="Plan und Aktivität"
          aria-pressed={showCalendar}
        >
          <IconCalendar />
        </button>
        <button
          type="button"
          className="side-rail-btn"
          onClick={() =>
            showSearch ? closeDrawer() : openDrawer("search")
          }
          disabled={!canBrowseSessions}
          title={
            canBrowseSessions
              ? "Suche & Sessions"
              : unavailableFor("Die Sessions-Übersicht")
          }
          aria-label="Suche und Sessions"
          aria-pressed={showSearch}
        >
          <IconSearch />
        </button>
        <button
          type="button"
          className={`side-rail-btn${showLage ? " side-rail-btn--plan-open" : ""}`}
          onClick={() => {
            setDrawer(null);
            setShowLage((v) => !v);
            setLageFocus("");
          }}
          title="Graph — Glyph, Grok, Agent, Code"
          aria-label="Graph öffnen"
          aria-pressed={showLage}
          onMouseEnter={() => {
            void import("./components/ConnectionMap.jsx");
          }}
        >
          <IconLage />
        </button>
        <span className="side-rail-sep" aria-hidden="true" title="Chat" />
        <button
          type="button"
          className="side-rail-btn"
          onClick={reset}
          disabled={!connected || busy}
          title="Neuer Chat"
          aria-label="Neuer Chat"
        >
          <IconCompose />
        </button>
        <span className="side-rail-sep" aria-hidden="true" title="Tools" />
        <button
          type="button"
          className="side-rail-btn"
          onClick={() => (showExtensions ? closeDrawer() : openDrawer("skills"))}
          title="Befehle & Skills (⌘/Ctrl+K)"
          aria-label="Befehle und Skills"
          aria-pressed={showExtensions}
        >
          <IconCommands />
        </button>
        <span className="side-rail-sep" aria-hidden="true" title="Workspace" />
        <button
          type="button"
          className="side-rail-btn"
          onClick={() => void openWiki()}
          title={
            wikiRoot
              ? `Wiki · Index (.md)\n${wikiRoot}`
              : "Wiki · Index (.md) öffnen"
          }
          aria-label="Wiki Index öffnen"
        >
          <IconWiki />
        </button>
        <button
          type="button"
          className="side-rail-btn"
          onClick={() => void openWorkspace()}
          title={cwd ? `Workspace\n${cwd}` : "Workspace"}
          aria-label="Workspace"
        >
          <IconWorkspace />
        </button>
        <span className="side-rail-sep" aria-hidden="true" title="System" />
        <button
          type="button"
          className="side-rail-btn"
          onClick={toggleTheme}
          title={theme === "dark" ? "Theme: Hell" : "Theme: Dunkel"}
          aria-label="Theme umschalten"
        >
          <IconTheme />
        </button>
        <button
          type="button"
          className="side-rail-btn"
          onClick={() => hardReloadUi()}
          title="UI neu laden (statt ⌘⇧R)"
          aria-label="UI neu laden"
        >
          <IconRefresh />
        </button>
        <span className="side-rail-spacer" aria-hidden="true" />
        <button
          type="button"
          className="side-rail-btn side-rail-btn--book"
          onClick={() =>
            showBook
              ? closeDrawer()
              : openDrawer("book", { tab: "handbook" })
          }
          title="Kurzhandbuch · UI-Legende"
          aria-label="Kurzhandbuch öffnen"
          aria-pressed={showBook}
        >
          <IconBook />
        </button>
      </aside>
      )}

      <div
        className="app-main"
        inert={showLage ? true : undefined}
        aria-hidden={showLage || undefined}
      >
        <header className="top">
          <div>
            <h1>
              <img
                src="/wordmark-negativ.png"
                alt="Glyph"
                className="app-wordmark app-wordmark--dark"
              />
              <img
                src="/wordmark-hell.png"
                alt="Glyph"
                className="app-wordmark app-wordmark--light"
              />
              {webSurface || GLYPH_BUILD <= 0 ? null : (
                <span
                  className={`app-build${buildMismatch ? " app-build--drift" : ""}`}
                  title={headerTooltip}
                >
                  {GLYPH_BUILD_LABEL}
                </span>
              )}
              <span className="sub sub--inline" title={headerTooltip}>
                {webSurface
                  ? seat === "phone"
                    ? "Handy"
                    : null
                  : `${productTerm} · ACP${seat === "phone" ? " · Handy" : ""}`}
              </span>
            </h1>
          </div>
          <div className="top-actions">
            {webSurface ? (
              <>
                <div className="top-actions-groups" role="group" aria-label="Header-Aktionen">
                  {/* Kein eigener „Neuer Chat" auf der Web-Fläche: „UI neu laden"
                      führt zum selben Effekt (Chat neu) — doppelt hatte keinen
                      Mehrwert (Meldung 2026-10-24). Desk behält den Stift. */}
                  <div className="top-actions-group" data-group="tools" title="Tools">
                    <button
                      type="button"
                      className="pill pill-btn pill-btn--icon"
                      onClick={() => openDrawer("skills")}
                      data-tip="Befehle"
                      aria-label="Befehle"
                    >
                      <IconCommands size={18} />
                    </button>
                  </div>
                  <div className="top-actions-group top-actions-group--system" data-group="system" title="System">
                    <button
                      type="button"
                      className="pill pill-btn pill-btn--icon"
                      onClick={toggleTheme}
                      data-tip="Hell/Dunkel"
                      aria-label="Hell/Dunkel"
                    >
                      <IconTheme size={18} />
                    </button>
                    {/* Nur der Hauptzugang sieht den Schlüssel: ein Gast darf
                        den Zugang nicht ändern — sonst könnte er das Passwort
                        neu setzen und alle anderen aussperren. */}
                    {/* Anbindungen (Graph): nur Hauptzugang; der Gast sieht den
                        Knopf nicht, der Server sperrt die Daten zusätzlich. */}
                    {webRole === "owner" ? (
                      <button
                        type="button"
                        className="pill pill-btn pill-btn--icon"
                        onClick={() => {
                          setLageFocus("");
                          setShowLage(true);
                        }}
                        onMouseEnter={() => {
                          void import("./components/ConnectionMap.jsx");
                        }}
                        data-tip="Anbindungen"
                        aria-label="Anbindungen"
                      >
                        <IconLage size={18} />
                      </button>
                    ) : null}
                    {webRole === "owner" ? (
                      <button
                        type="button"
                        className="pill pill-btn pill-btn--icon"
                        onClick={() => setWebPasswordOpen(true)}
                        data-tip="Kennwort"
                        aria-label="Kennwort und Gastzugang"
                      >
                        <IconKey size={18} />
                      </button>
                    ) : null}
                    {headerControls.reload ? (
                      <button
                        type="button"
                        className="pill pill-btn pill-btn--icon"
                        onClick={() => hardReloadUi()}
                        data-tip="Neu beginnen"
                        aria-label="Neu beginnen (Seite neu laden)"
                      >
                        <IconRefresh size={18} />
                      </button>
                    ) : null}
                    {headerControls.logout ? (
                      <button
                        type="button"
                        className="pill pill-btn pill-btn--icon"
                        onClick={() => {
                          void webLogout().finally(() => window.location.reload());
                        }}
                        data-tip="Abmelden"
                        aria-label="Abmelden"
                      >
                        <IconLogout size={18} />
                      </button>
                    ) : null}
                  </div>
                  {webSurface && privateStage ? null : (
                  <div
                    className="top-actions-group top-actions-group--support"
                    data-group="support"
                    title="Unterstützen"
                  >
                    <a
                      className="pill pill-btn pill-btn--icon pill-btn--donate"
                      href={DONATE_URL}
                      target="_blank"
                      rel="noreferrer"
                      data-tip="Spenden"
                      aria-label="Spenden (Ko-fi öffnet in einem neuen Tab)"
                    >
                      <IconHeart size={18} />
                    </a>
                  </div>
                  )}
                </div>
                {/*
                 * Hier stand ein „···"-Menü mit Neuer Chat / Befehle & Skills /
                 * Theme / Aufladen / UI neu laden. Es war per CSS dauerhaft
                 * ausgeblendet (.top-actions-more-wrap { display: none; }, auch
                 * unter 640 px) und wiederholte außerdem jeden Knopf, der
                 * daneben schon steht. Entfernt: toter Code, der beim Lesen nur
                 * den Eindruck erweckt, es gäbe zwei Wege zum selben Ziel.
                 */}
              </>
            ) : null}
            {!webSurface && agents.length > 1 ? (
              <label className="agent-pick" title={agentPickTitle}>
                <span className="sr-only">Agent</span>
                <select
                  className="agent-pick-select"
                  value={agent?.id || ""}
                  disabled={agentSwitching || reconnecting || isWorking}
                  onChange={(e) => void switchAgent(e.target.value)}
                  aria-label="Agent wählen"
                >
                  {agents.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {!webSurface && modelHud?.label ? (
              <button
                type="button"
                className={`model-hud${modelHud.mismatch ? " model-hud--mismatch" : ""}${
                  modelHud.kind === "grok" ? " model-hud--muted" : ""
                }`}
                title={
                  modelHud.kind === "grok"
                    ? "Graph — Grok Build / Anbindung"
                    : modelHud.mismatch
                      ? `Gespeichert ≠ aktiv: ${modelHud.label} — Graph`
                      : `${modelHud.label} — Graph`
                }
                onClick={() => {
                  if (
                    modelHud.mismatch &&
                    isCloudModelProfile(agent?.id || "")
                  ) {
                    void fetch("/api/models/apply", { method: "POST" })
                      .then(() => refreshModelHud())
                      .catch(() => {});
                  }
                  setLageFocus(
                    modelHud.kind === "grok"
                      ? "grok"
                      : agent?.id === "_tick" || agent?.id === "_code"
                        ? "code"
                        : "agent",
                  );
                  setDrawer(null);
                  setShowLage(true);
                }}
              >
                <span className="model-hud-text">
                  {modelHud.kind === "grok"
                    ? grokHudText
                    : modelHud.primary
                      ? modelHudText(
                          modelHud.primary,
                          modelHud.fallback,
                          lastTraceModel,
                          modelHud.liveLabel,
                        )
                      : "Model"}
                  {modelHud.mismatch ? " ⚠" : ""}
                </span>
              </button>
            ) : null}
            {!webSurface &&
            isCloudModelProfile(agent?.id || "") &&
            modelHud?.kind !== "grok" ? (
              <ProviderSwitch
                provider={modelHud?.provider || "hybrid"}
                isPeak={Boolean(modelHud?.isPeak)}
                mismatch={Boolean(modelHud?.mismatch)}
                disabled={isWorking || agentSwitching}
                cloudOk={modelHud?.cloudOk !== false}
                onChange={(mode) => void handleProviderChange(mode)}
              />
            ) : null}
            {headerControls.quit ? (
              <button
                type="button"
                className={`pill pill-btn pill-btn--icon ${
                  reconnecting ? "pending" : connected ? "ok" : "bad"
                }`}
                disabled={reconnecting}
                title={
                  reconnecting
                    ? connected
                      ? `${agentLabel}-Agent wird beendet…`
                      : `${agentLabel}-Agent wird gestartet…`
                    : connected
                      ? `${agentLabel} läuft — klicken zum Beenden`
                      : `${agentLabel} offline — klicken zum Verbinden`
                }
                aria-label={
                  reconnecting
                    ? connected
                      ? "Verbindung wird getrennt"
                      : "Verbindung wird hergestellt"
                    : connected
                      ? "Verbunden — klicken zum Beenden"
                      : "Offline — klicken zum Verbinden"
                }
                onClick={() => void toggleGrokConnection()}
              >
                {reconnecting ? (
                  <IconRefresh size={18} />
                ) : connected ? (
                  <IconLink size={18} />
                ) : (
                  <IconLinkOff size={18} />
                )}
              </button>
            ) : null}
            {/* Ganz rechts: Das Quellen-Fenster geht rechts auf. */}
            {lastSource?.file ? (
              <button
                type="button"
                className="pill pill-btn pill-btn--icon"
                onClick={toggleSource}
                aria-pressed={Boolean(sourceFile)}
                data-tip={sourceFile ? "Quelle ausblenden" : "Quelle einblenden"}
                aria-label={sourceFile ? "Quelle ausblenden" : "Quelle einblenden"}
              >
                <IconSplit size={18} />
              </button>
            ) : null}
          </div>
        </header>

        {buildMismatch ? (
          <div className="banner banner--warn" role="status">
            ⚠ UI <code>{GLYPH_BUILD_LABEL}</code>
            {" · "}
            Bridge <code>{glyphBuildLabel(bridgeMeta.build)}</code>
            {" — "}
            {bridgeMeta.build > GLYPH_BUILD ? (
              <button type="button" onClick={() => window.location.reload()}>
                Seite neu laden
              </button>
            ) : (
              "Dienst neu starten"
            )}
          </div>
        ) : null}
        {showStuffed ? (
          <div className="banner banner--stuffed" role="status">
            <strong>
              {snackDemo ? "DEMO — " : ""}
              Glyph got lost… in space.
            </strong>
            {snackDemo ? (
              <>
                {" "}
                Vorschau ohne echten Hänger. Weg: URL ohne{" "}
                <code>?snack=stuffed</code>.
              </>
            ) : null}
            <br />
            <span className="banner-stuffed-steps">
              {snackDemo ? (
                <>
                  Runder Button: Raupe auf dem Rücken, Füße hoch, Apfel auf den Kopf. Schließen:{" "}
                  <a href="/">ohne Demo-Param</a>
                </>
              ) : (
                <>
                  1. Snack tippen = Stopp · 2. Nachricht nochmal senden · 3. Wenn
                  weiter tot:{" "}
                  <code>sudo launchctl kickstart -k system/com.lxndrhbrt.glyph-ui</code>
                </>
              )}
            </span>
            {!snackDemo ? (
              <button
                type="button"
                className="banner-stuffed-reload"
                onClick={() => window.location.reload()}
              >
                UI neu laden
              </button>
            ) : null}
          </div>
        ) : null}
        {error ? (
          <div className="banner banner--dismissible" role="alert">
            <span className="banner-text">{providerErrorSummary(error)}</span>
            <button
              type="button"
              className="banner-dismiss"
              onClick={() => setError("")}
              title="Fehler schließen"
              aria-label="Fehler schließen"
            >
              ×
            </button>
          </div>
        ) : null}

        <div className="messages-shell messages-shell--col">
          <main
            className={`messages messages--borderless${
              dropActive ? " is-drop-target" : ""
            }`}
            ref={listRef}
            tabIndex={-1}
            onDragEnter={onMessagesDragEnter}
            onDragLeave={onMessagesDragLeave}
            onDragOver={onMessagesDragOver}
            onDrop={onMessagesDrop}
          >
            <div className="messages-content" ref={messagesContentRef}>
              {visibleMessages.length === 0 ? (
                <div className="empty">
                  {webSurface ? (
                    <span className="empty-ornament" aria-hidden="true">
                      <span />
                      <span className="empty-ornament-diamond" />
                      <span />
                    </span>
                  ) : null}
                  {webSurface
                    ? "Womit kann ich helfen?"
                    : `Schreib eine Nachricht — Glyph verbindet lokal per ACP mit ${agentLabel}.`}
                  <br />
                  <span className="empty-soft">
                    {webSurface ? (
                      <>
                        Screenshot <strong>einfügen</strong> · Datei{" "}
                        <strong>ziehen</strong>
                      </>
                    ) : (
                      <>
                        Screenshot <strong>einfügen</strong> · Datei hierher{" "}
                        <strong>ziehen</strong>
                        {canBrowseSessions ? (
                          <>
                            {" "}
                            · Sessions: <strong>Lupe</strong>
                          </>
                        ) : null}
                      </>
                    )}
                  </span>
                  <div className="empty-starters" role="group" aria-label="Schnellstart">
                    {isAgentProfile ? (
                      <button
                        type="button"
                        className="empty-starter-chip"
                        onClick={() => {
                          // Modus einschalten und kurz erklären — wie die
                          // anderen Schnellstart-Knöpfe (Meldung 2026-10-03).
                          setSendAction("vault");
                          composerRef.current?.focus();
                          const tv = Date.now();
                          setMessages((prev) => [
                            ...prev,
                            {
                              id: `user-${tv}`,
                              role: "user",
                              text: "Im Vault suchen",
                              synthetic: true,
                              at: tv,
                            },
                            {
                              id: `assistant-${tv}-vault`,
                              role: "assistant",
                              text: VAULT_HINT_TEXT,
                              streaming: false,
                              protocolCollapsed: true,
                              at: tv + 1,
                            },
                          ]);
                          requestAnimationFrame(() => scrollToBottom({ force: true }));
                        }}
                      >
                        Im Vault suchen
                      </button>
                    ) : null}
                    {canSeeRoutines ? (
                      <button
                        type="button"
                        className="empty-starter-chip"
                        onClick={() => openDrawer("plan")}
                      >
                        Routinen
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="empty-starter-chip"
                      onClick={() => openDrawer("skills")}
                    >
                      Befehle
                    </button>
                    <button
                      type="button"
                      className="empty-starter-chip"
                      onClick={() => {
                        // Feste Selbstdarstellung: sofort, kostenlos, immer gleich
                        // (Meldung 2026-10-03) — kein Modellaufruf, keine Suche.
                        const t = Date.now();
                        setMessages((prev) => [
                          ...prev,
                          {
                            id: `user-${t}`,
                            role: "user",
                            text: "Was ist Glyph?",
                            synthetic: true,
                            at: t,
                          },
                          {
                            id: `assistant-${t}-about`,
                            role: "assistant",
                            text: ABOUT_GLYPH,
                            streaming: false,
                            protocolCollapsed: true,
                            at: t + 1,
                          },
                        ]);
                        requestAnimationFrame(() => scrollToBottom({ force: true }));
                      }}
                    >
                      Was ist Glyph?
                    </button>
                    <button
                      type="button"
                      className="empty-starter-chip"
                      onClick={() => {
                        // Feste Festlegung: sofort, kostenlos, immer gleich —
                        // kein Modellaufruf, keine Suche (Meldung 2026-10-03).
                        const t = Date.now();
                        setMessages((prev) => [
                          ...prev,
                          {
                            id: `user-${t}`,
                            role: "user",
                            text: "Wie arbeite ich mit Glyph?",
                            synthetic: true,
                            at: t,
                          },
                          {
                            id: `assistant-${t}-modes`,
                            role: "assistant",
                            text: isAgentProfile ? SEND_MODES_HELP_AGENT : SEND_MODES_HELP,
                            streaming: false,
                            protocolCollapsed: true,
                            at: t + 1,
                          },
                        ]);
                        requestAnimationFrame(() => scrollToBottom({ force: true }));
                      }}
                    >
                      So arbeitest du
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {transcript.hiddenCount > 0 ? (
                    <button
                      type="button"
                      className="transcript-older"
                      onClick={revealOlderMessages}
                      aria-label={`${transcript.hiddenCount} ältere Nachrichten laden`}
                    >
                      {transcript.hiddenCount} ältere Nachrichten
                    </button>
                  ) : null}
                  {transcript.visible.map((m, messageIndex) => {
                  if (m.role === "tool") {
                    return (
                      <article
                        key={m.id}
                        data-msg-id={m.id}
                        className="msg msg-tool"
                      >
                        <ToolCard msg={m} />
                      </article>
                    );
                  }
                  const priorUser = priorUserMessage(
                    visibleMessages,
                    transcript.start + messageIndex,
                  );
                  const roleLabel =
                    m.role === "user"
                      ? "Du"
                      : m.role === "assistant"
                        ? agentLabel
                        : m.role === "thought"
                          ? "Thinking"
                          : "System";
                  const showCopy =
                    (m.role === "user" || m.role === "assistant") &&
                    !m.streaming &&
                    Boolean(m.text?.trim());
                  const copyActions = showCopy ? (
                    <div
                      className="msg-bottom-actions"
                      role="group"
                      aria-label={
                        m.role === "user"
                          ? "Nachrichtaktionen"
                          : "Antwortaktionen"
                      }
                    >
                      <button
                        type="button"
                        className={`msg-action-btn msg-bottom-btn${
                          copiedId === m.id ? " is-copied" : ""
                        }`}
                        title={
                          copiedId === m.id
                            ? "Kopiert"
                            : m.role === "user"
                              ? "Nachricht kopieren"
                              : "Antwort kopieren"
                        }
                        aria-label={
                          copiedId === m.id
                            ? "Kopiert"
                            : m.role === "user"
                              ? "Nachricht kopieren"
                              : "Antwort kopieren"
                        }
                        onClick={() => void copyMessage(m.id, m.text)}
                      >
                        {copiedId === m.id ? (
                          <IconCheck size={18} />
                        ) : (
                          <IconCopy size={18} />
                        )}
                      </button>
                      {m.role === "user" && !busy ? (
                        <button
                          type="button"
                          className="msg-action-btn msg-bottom-btn"
                          title="Rewind: ab dieser Nachricht zurück"
                          aria-label="Rewind ab dieser Nachricht"
                          disabled={rewindBusy}
                          onClick={() => {
                            const pts = rewindPointsFromMessages(messages);
                            const hit = pts.find((p) => p.id === m.id);
                            const idx =
                              hit?.index ??
                              pts.findIndex((p) => p.text === m.text);
                            if (idx < 0) return;
                            requestRewind(idx, m.text);
                          }}
                        >
                          <IconRewind size={18} />
                        </button>
                      ) : null}
                      {m.role === "assistant" && priorUser ? (
                        <button
                          type="button"
                          className="msg-action-btn msg-bottom-btn"
                          title="Als Fehlermeldung"
                          aria-label="Als Fehlermeldung"
                          onClick={() => {
                            setTaskHandoff({
                              message: m,
                              userMessage: priorUser,
                            });
                          }}
                        >
                          <IconLink size={18} />
                        </button>
                      ) : null}
                      {m.role === "assistant" ? (
                        <button
                          type="button"
                          className={`msg-action-btn msg-bottom-btn msg-speak-btn${
                            speakingId === m.id ? " is-speaking" : ""
                          }${ttsBusyId === m.id ? " is-busy" : ""}`}
                          title={
                            speakingId === m.id
                              ? "Vorlesen stoppen"
                              : ttsBusyId === m.id
                                ? "Erzeuge Sprache…"
                                : voiceAvailable
                                  ? "Antwort vorlesen (TTS)"
                                  : voiceHint || "TTS: XAI- oder OpenRouter-Key"
                          }
                          aria-label={
                            speakingId === m.id
                              ? "Vorlesen stoppen"
                              : "Antwort vorlesen"
                          }
                          disabled={Boolean(ttsBusyId && ttsBusyId !== m.id)}
                          onClick={() => void speakText(m.id, m.text)}
                        >
                          {speakingId === m.id ? (
                            <IconSpeakerOff size={18} />
                          ) : (
                            <IconSpeaker size={18} />
                          )}
                        </button>
                      ) : null}
                    </div>
                  ) : null;

                  const actionsOpen =
                    actionsMsgId === m.id ||
                    speakingId === m.id ||
                    ttsBusyId === m.id ||
                    copiedId === m.id;

                  return (
                    <article
                      key={m.id}
                      data-msg-id={m.id}
                      className={`msg msg-${m.role}${
                        actionsOpen ? " is-actions-open" : ""
                      }`}
                      onClick={(e) => {
                        if (!showCopy) return;
                        revealMessageActions(m.id, e);
                      }}
                    >
                      {m.role === "user" ? (
                        <>
                          {/* Bubble shell only around text — copy stays outside the rim */}
                          <div className="msg-user-bubble">
                            <div className="role role-row">
                              <span>{roleLabel}</span>
                            </div>
                            {m.attachments?.length ? (
                              <ul
                                className="msg-attachments"
                                aria-label="Anhänge"
                              >
                                {m.attachments.map((a) => (
                                  <li
                                    key={a.id || a.path || a.name}
                                    className="msg-attach-chip"
                                    title={a.name}
                                  >
                                    {a.previewUrl && isImageMime(a.mimeType) ? (
                                      // Bild selbst in der Bubble — Klick
                                      // vergrößert (Lightbox).
                                      <button
                                        type="button"
                                        className="msg-image-thumb"
                                        onClick={() =>
                                          setZoomedImage({
                                            src: a.previewUrl,
                                            name: a.name,
                                          })
                                        }
                                        title="Bild vergrößern"
                                        aria-label={`${a.name} vergrößern`}
                                      >
                                        <img
                                          className="msg-image-img"
                                          src={a.previewUrl}
                                          alt={a.name}
                                        />
                                      </button>
                                    ) : (
                                      <>
                                        {a.previewUrl ? (
                                          <img
                                            className="msg-attach-thumb"
                                            src={a.previewUrl}
                                            alt=""
                                          />
                                        ) : (
                                          <span
                                            className="msg-attach-icon"
                                            aria-hidden="true"
                                          >
                                            <IconDocument size={15} />
                                          </span>
                                        )}
                                        <span className="msg-attach-name">
                                          {a.name}
                                        </span>
                                      </>
                                    )}
                                  </li>
                                ))}
                              </ul>
                            ) : null}
                            {m.text ? (
                              <SlashHighlightedText
                                text={m.text}
                                skills={skillCatalog}
                                commands={commandCatalog}
                                className="md-body user-text-with-slash"
                                markdownFallback
                              />
                            ) : null}
                            {formatMsgClock(m.at) ? (
                              <time className="msg-time" dateTime={new Date(m.at).toISOString()}>
                                {formatMsgClock(m.at)}
                              </time>
                            ) : null}
                          </div>
                          {copyActions}
                        </>
                      ) : (
                        <>
                          {/* glyph-ui.com: kein Kopfname („°_Agent“) über der
                              Antwort — für Außenstehende unverständlich; Feder,
                              Schritte und die Trennung Frage/Antwort reichen. */}
                          {webSurface && m.role === "assistant" ? (
                            <span className="sr-only">Antwort</span>
                          ) : (
                            <div className="role role-row">
                              <span>
                                {roleLabel}
                                {m.streaming ? " …" : ""}
                              </span>
                            </div>
                          )}
                          {writeCardData(m) ? (
                            <WriteCard
                              {...writeCardData(m)}
                              onOption={sendWriteOption}
                              disabled={!connected}
                            />
                          ) : m.text || m.steps?.length || m.drafts?.length ? (
                            <AssistantText
                              text={m.text}
                              steps={m.steps}
                              drafts={m.drafts}
                              streaming={Boolean(m.streaming)}
                              protocolCollapsed={Boolean(m.protocolCollapsed)}
                            />
                          ) : null}
                          {m.chatFiles?.length ? (
                            <div className="msg-file-links">
                              {m.chatFiles.map((f) => (
                                <button
                                  key={f.id}
                                  type="button"
                                  className="msg-file-link"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setChatFile(f);
                                  }}
                                >
                                  {f.title || f.name}
                                </button>
                              ))}
                            </div>
                          ) : null}
                          {copyActions}
                          {m.trace?.sources?.vault ||
                          m.trace?.sources?.web ||
                          (Array.isArray(m.trace?.sources) && m.trace.sources.length) ? (
                            <SourceChips
                              text={m.text}
                              sources={m.trace.sources.vault}
                              web={
                                m.trace.sources.web ||
                                (Array.isArray(m.trace.sources) ? m.trace.sources : undefined)
                              }
                              onOpen={setSourceFile}
                            />
                          ) : null}
                          {m.trace ? <AssistantMeta trace={m.trace} /> : null}
                          {/* Zeitstempel unten — analog zur Prompt-Bubble */}
                          {formatMsgClock(m.at) ? (
                            <time className="msg-time" dateTime={new Date(m.at).toISOString()}>
                              {formatMsgClock(m.at)}
                            </time>
                          ) : null}
                        </>
                      )}
                    </article>
                  );
                  })}
                </>
              )}
            </div>
            {dropActive ? (
              <div className="messages-drop-hint" aria-hidden="true">
                Datei hier ablegen
              </div>
            ) : null}
          </main>
          {/* Unpinned + new chunks below → jump re-enables sticky follow */}
          {!pinnedToBottom && hasNewBelow ? (
            <button
              type="button"
              className="jump-latest"
              onClick={() => scrollToBottom({ force: true })}
              title="Zum aktuellen Stand — Chat klebt wieder an neuen Ausgaben"
            >
              Neue Ausgabe ↓
            </button>
          ) : null}
        </div>

        <footer className="composer composer--grok" ref={composerDockRef}>
          {activeTask &&
          (agent?.id === "_tick" ||
          agent?.id === "tick" ||
          agent?.id === "_code" ||
          agent?.id === "code" ||
          activeTask.grant_id === "demo") ? (
            <ActiveTaskBar
              task={activeTask}
              busy={busy}
              onRevoke={revokeActiveTask}
            />
          ) : null}
          {!planBarHidden ? (
            <PlanBar
              entries={planEntries}
              collapsed={planCollapsed}
              onToggle={() => setPlanCollapsed((c) => !c)}
              onDismiss={() => {
                // Leiste aus — Plan bleibt unter Kalender-Icon → Tab Plan
                setPlanBarHidden(true);
                setPlanCollapsed(false);
              }}
              approveDisabled={!connected || busy}
              onApprove={approvePlan}
              onRevise={() => {
                setPlanCollapsed(false);
                composerRef.current?.focus();
              }}
            />
          ) : null}
          {zoomedImage ? (
            <ImageLightbox
              src={zoomedImage.src}
              name={zoomedImage.name}
              onClose={() => setZoomedImage(null)}
            />
          ) : null}
          {taskHandoff ? (
            <TaskHandoffDialog
              source={agent?.id || "glyph-agent"}
              message={taskHandoff.message}
              userMessage={taskHandoff.userMessage}
              onClose={() => setTaskHandoff(null)}
              onUsePrompt={(prompt) => {
                setInput(prompt);
                setTaskHandoff(null);
                composerRef.current?.focus();
              }}
            />
          ) : null}
          {isAgentProfile && (vaultSearchBusy || vaultHits || vaultSearchError) ? (
            <VaultSearchHits
              query={vaultHits?.query || input.trim()}
              hits={vaultHits?.hits || []}
              selectedIds={vaultHitOn}
              busy={vaultSearchBusy}
              error={vaultSearchError}
              fallback={vaultHits?.fallback || ""}
              onToggle={(id) => {
                setVaultHitOn((prev) => {
                  const next = new Set(prev);
                  if (next.has(id)) next.delete(id);
                  else next.add(id);
                  return next;
                });
              }}
              onDismiss={abortVaultSearch}
              onSend={sendVaultSelection}
              collapsed={!vaultHitsOpen}
              onExpand={() => setVaultHitsOpen((v) => !v)}
              scope={vaultScope}
              onScopeBack={() => {
                const q = String(vaultLastQueryRef.current || "").trim();
                if (q) void runVaultSearch(q, "");
              }}
              onOpenFile={(hit) => {
                const toFile = (h) => {
                  const p = String(h?.path || "");
                  return { path: p, title: p.split("/").pop() };
                };
                if (!hit?.path) return;
                setSourceFile(
                  toFile(hit),
                  (vaultHits?.hits || [])
                    .filter((h) => h.path && h.kind !== "folder")
                    .map(toFile),
                );
              }}
              onSearchFolder={(folder) =>
                searchInVaultFolder(String(folder || ""))
              }
            />
          ) : null}
          {queue.length > 0 ? (
            <div className="msg-queue" role="list" aria-label="Warteschlange">
              <div className="msg-queue-head">
                <span className="msg-queue-title">
                  WARTE
                  <span className="msg-queue-pixels" aria-hidden="true">
                    <span className="msg-queue-pixel" />
                    <span className="msg-queue-pixel" />
                    <span className="msg-queue-pixel" />
                  </span>
                  <span className="msg-queue-count" aria-label={`${queue.length} in Warteschlange`}>
                    {queue.length}
                  </span>
                </span>
                <button
                  type="button"
                  className="msg-queue-clear"
                  onClick={clearQueue}
                  title="Warteschlange leeren"
                >
                  Leeren
                </button>
              </div>
              <ol className="msg-queue-list">
                {queue.map((q, i) => (
                  <li key={q.id} className="msg-queue-item" role="listitem">
                    <span className="msg-queue-idx">{i + 1}</span>
                    <span className="msg-queue-text" title={q.displayText}>
                      {q.displayText}
                    </span>
                    <button
                      type="button"
                      className="msg-queue-remove"
                      onClick={() => removeQueued(q.id)}
                      title="Aus Warteschlange entfernen"
                      aria-label="Entfernen"
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          ) : null}
          {activeSkill && isAgentProfile ? (
            <div className="skill-active-bar" role="status">
              <span className="skill-active-text">
                Ablauf <b>/{activeSkill}</b> aktiv
              </span>
              <button
                type="button"
                className="skill-active-end"
                onClick={endSkill}
                title="Ablauf beenden — ab der nächsten Nachricht antwortet Glyph wieder normal"
              >
                Beenden
              </button>
            </div>
          ) : null}
          <div className="context-lvl-row">
            <ContextLvlBar
              contextFill={contextFill}
              goldFill={goldFill}
              softCapRatio={(contextInfo.softCapPercent || 80) / 100}
              used={meterUsed}
              windowTokens={meterWindow}
              overhead={meterOverhead}
              model={effectiveModel || contextInfo.model}
              estimated={displayEstimated}
              /* glyph-ui.com: kein Guthaben-Paket (Bezahlmodell verworfen,
                 es gibt den Spenden-Knopf). Der Balken zeigt Gesprächslänge
                 und tatsächliche Kosten; voll → Seite neu, nicht komprimieren. */
              pack={null}
              plainLabel={
                webSurface
                  ? webMeterLabel({
                      used: meterUsed,
                      window: meterWindow,
                      costUsd: chatCostUsd,
                      estimated: displayEstimated,
                    })
                  : null
              }
              plainHint={
                webSurface
                  ? webMeterHint({
                      used: meterUsed,
                      window: meterWindow,
                      costUsd: chatCostUsd,
                      softCapPercent: contextInfo.softCapPercent || 80,
                    })
                  : null
              }
              animateKey={sessionId || agent?.id || "new"}
              compactEnabled={
                (webSurface || isGrokProfile) &&
                connected &&
                !busy &&
                contextFill >= (contextInfo.softCapPercent || 80) / 100
              }
              compactLabel={webSurface ? "Neu beginnen" : undefined}
              onCompact={webSurface ? () => hardReloadUi() : sendCompact}
            />
          </div>
          <div className="composer-box-anchor">
          <div
            className={`composer-box${attachBusy ? " composer-box--attach-busy" : ""}${
              dropActive ? " is-drop-target" : ""
            }`}
            onDragEnter={onMessagesDragEnter}
            onDragLeave={onMessagesDragLeave}
            onDragOver={onComposerDragOver}
            onDrop={onComposerDrop}
          >
            {pendingAttachments.length > 0 || attachBusy ? (
              <div className="attach-strip" aria-label="Anhänge für nächste Nachricht">
                {pendingAttachments.map((a) => (
                  <div
                    key={a.id || a.path}
                    className="attach-chip"
                    title={`${a.name} (${formatBytes(a.size)})`}
                  >
                    {a.previewUrl ? (
                      <img
                        className="attach-chip-thumb"
                        src={a.previewUrl}
                        alt=""
                      />
                    ) : (
                      <span className="attach-chip-icon" aria-hidden="true">
                        <IconDocument size={15} />
                      </span>
                    )}
                    <span className="attach-chip-name">{a.name}</span>
                    <button
                      type="button"
                      className="attach-chip-remove"
                      onClick={() => removePendingAttachment(a.id)}
                      title="Anhang entfernen"
                      aria-label={`${a.name} entfernen`}
                    >
                      ×
                    </button>
                  </div>
                ))}
                {attachBusy ? (
                  <span className="attach-chip attach-chip--busy">lädt…</span>
                ) : null}
              </div>
            ) : null}
            {/* Composer card: textarea on top (grows up), toolbar stays on the bottom. */}
            <div className="composer-row">
              <input
                ref={fileInputRef}
                type="file"
                className="sr-only"
                multiple
                tabIndex={-1}
                aria-hidden="true"
                onChange={(e) => {
                  const files = Array.from(e.target.files || []);
                  e.target.value = "";
                  if (files.length) void addFiles(files);
                }}
              />
              <button
                type="button"
                className="composer-plus-btn"
                onClick={() => fileInputRef.current?.click()}
                disabled={attachBusy}
                title="Datei anhängen"
                aria-label="Datei anhängen"
              >
                <IconPlus size={18} />
              </button>
              <div
                className={`composer-input-wrap${
                  interimShown ? " composer-input-wrap--dictating" : ""
                }${
                  composerSlashHl ? " composer-input-wrap--slash-hl" : ""
                }`}
              >
                {/* Slash → Skills-Seitenpanel (P5); kein konkurrierendes Popup */}
                <PromptHistoryPopup
                  open={historyOpen && !slashOpen}
                  items={historyItems}
                  selectedIndex={historyIndex ?? 0}
                  onSelectIndex={(i) => {
                    setHistoryIndex(i);
                    const t = historyItems[i];
                    if (t) setInput(t);
                  }}
                  onPick={(text) => {
                    setInput(text);
                    setHistoryOpen(false);
                    setHistoryIndex(null);
                  }}
                  onClose={() => {
                    setHistoryOpen(false);
                    setHistoryIndex(null);
                    setInput(historyDraftRef.current);
                  }}
                />
                <SlashHighlightedText
                  text={input}
                  skills={skillCatalog}
                  commands={commandCatalog}
                  className="composer-highlight"
                />
                <textarea
                  ref={composerRef}
                  className="composer-textarea--overlay"
                  value={input}
                  readOnly={recording || sttBusy}
                  rows={1}
                  onChange={(e) => {
                    const v = e.target.value;
                    const it = e.nativeEvent?.inputType || "";
                    const typing =
                      it.startsWith("insert") ||
                      (!it && v.length >= input.length);
                    setInput(v);
                    syncSlashFromComposer(v, e.target.selectionStart ?? v.length, {
                      typing,
                    });
                    requestAnimationFrame(resizeComposer);
                  }}
                  onScroll={(e) => {
                    const mirror = e.currentTarget.previousElementSibling;
                    if (
                      mirror &&
                      mirror.classList.contains("composer-highlight")
                    ) {
                      mirror.scrollTop = e.currentTarget.scrollTop;
                      mirror.scrollLeft = e.currentTarget.scrollLeft;
                    }
                  }}
                  onClick={(e) => {
                    syncSlashFromComposer(
                      e.currentTarget.value,
                      e.currentTarget.selectionStart ?? 0,
                    );
                  }}
                  onSelect={(e) => {
                    syncSlashFromComposer(
                      e.currentTarget.value,
                      e.currentTarget.selectionStart ?? 0,
                    );
                  }}
                  placeholder={composerPlaceholder}
                  enterKeyHint={seat === "phone" ? "enter" : "send"}
                  onKeyDown={(e) => {
                    // IME (CJK): Enter bestätigt einen Kandidaten, Escape bricht
                    // die Komposition ab — beides darf den Chat nicht auslösen.
                    if (e.nativeEvent?.isComposing || e.keyCode === 229) return;
                    if (slashOpen) {
                      if (e.key === "Escape") {
                        e.preventDefault();
                        setSlashOpen(false);
                        return;
                      }
                      if (e.key === "ArrowDown") {
                        e.preventDefault();
                        setSlashIndex((i) =>
                          Math.min(i + 1, Math.max(0, slashItems.length - 1)),
                        );
                        return;
                      }
                      if (e.key === "ArrowUp") {
                        e.preventDefault();
                        setSlashIndex((i) => Math.max(i - 1, 0));
                        return;
                      }
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        const raw = e.currentTarget.value.trim();
                        if (
                          /^\/(?:rewind|undo)(?:\s|$)/i.test(raw) ||
                          /^\/(?:rename|title)\s+\S/.test(raw)
                        ) {
                          setSlashOpen(false);
                          send();
                          return;
                        }
                        const item = slashItems[slashIndex];
                        if (
                          item &&
                          /^(?:rewind|undo)$/i.test(String(item.name || ""))
                        ) {
                          setSlashOpen(false);
                          setInput("");
                          setRewindOpen(true);
                          return;
                        }
                        if (item) applySlashInsert(item.name);
                        return;
                      }
                      if (e.key === "Tab" && slashItems[slashIndex]) {
                        e.preventDefault();
                        applySlashInsert(slashItems[slashIndex].name);
                        return;
                      }
                    }
                    if (e.key === "Escape") {
                      if (historyOpen) {
                        e.preventDefault();
                        setHistoryOpen(false);
                        setHistoryIndex(null);
                        setInput(historyDraftRef.current);
                        return;
                      }
                      if (input.trim()) {
                        e.preventDefault();
                        setInput("");
                        rewindEscAtRef.current = 0;
                        return;
                      }
                      if (!busy && rewindPoints.length) {
                        const now = Date.now();
                        if (now - rewindEscAtRef.current < 800) {
                          e.preventDefault();
                          rewindEscAtRef.current = 0;
                          setRewindOpen(true);
                        } else {
                          rewindEscAtRef.current = now;
                        }
                      }
                      return;
                    }
                    if (
                      (e.key === "ArrowUp" || e.key === "ArrowDown") &&
                      !e.altKey &&
                      (historyOpen ||
                        (e.key === "ArrowUp" &&
                          !input.trim() &&
                          (e.currentTarget.selectionStart ?? 0) === 0))
                    ) {
                      const list =
                        historyItems.length
                          ? historyItems
                          : loadPromptHistory(agent?.id || "grok");
                      if (!list.length) return;
                      if (!historyOpen) {
                        historyDraftRef.current = input;
                        setHistoryItems(list);
                      }
                      e.preventDefault();
                      const step = stepPromptHistory(
                        list,
                        historyOpen ? historyIndex : null,
                        e.key === "ArrowDown" ? "down" : "up",
                      );
                      if (step.closed) {
                        setHistoryOpen(false);
                        setHistoryIndex(null);
                        setInput(historyDraftRef.current);
                        return;
                      }
                      setHistoryOpen(true);
                      setHistoryItems(list);
                      setHistoryIndex(step.index);
                      setInput(step.text || "");
                      return;
                    }
                    if (e.key !== "Enter" || e.shiftKey) return;
                    // Phone: keyboard Return = newline. Send is the head button
                    // (or ⌘/Ctrl+Enter on a hardware keyboard).
                    if (seat === "phone" && !e.metaKey && !e.ctrlKey) return;
                    e.preventDefault();
                    send();
                  }}
                />
              </div>
              <div className="composer-mode-wrap" ref={modeMenuRef}>
                <button
                  type="button"
                  className={`composer-mode-btn${modeMenuOpen ? " is-open" : ""}`}
                  aria-haspopup="listbox"
                  aria-expanded={modeMenuOpen}
                  aria-label={`Modus: ${(isAgentProfile && flowLabel(sendAction, agentFlows)) || composerActionLabel(sendAction, agent?.id)}`}
                  title={activeFlow ? customFlowHint(activeFlow) : composerModeHint(sendAction, agent?.id)}
                  disabled={!connected}
                  onClick={() => setModeMenuOpen((o) => !o)}
                >
                  <span className="composer-mode-label">
                    {(isAgentProfile && flowLabel(sendAction, agentFlows)) || composerActionLabel(sendAction, agent?.id)}
                  </span>
                  <span className="composer-mode-chevron" aria-hidden="true">
                    ▾
                  </span>
                </button>
                {modeMenuOpen ? (
                  <div
                    className="composer-mode-menu"
                    role="listbox"
                    aria-label="Sendemodus"
                  >
                    {(isAgentProfile
                      ? agentModeOptions(
                          composerModeOptions(agent?.id, { deepSearch: canDeepSearch, swarm: canSwarmAction }),
                          agentFlows,
                          { custom: !webSurface },
                        )
                      : composerModeOptions(agent?.id, { deepSearch: canDeepSearch, swarm: canSwarmAction })
                    ).map((opt) => {
                      const active = sendAction === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="option"
                          aria-selected={active}
                          className={`composer-mode-option${
                            active ? " is-active" : ""
                          }`}
                          title={
                            isCustomFlowId(opt.id)
                              ? customFlowHint(customFlow(opt.id, agentFlows))
                              : composerModeHint(opt.id, agent?.id)
                          }
                          disabled={!connected}
                          onClick={() => {
                            setSendAction(opt.id);
                            setModeMenuOpen(false);
                          }}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </div>
              <span className="composer-mode-hint" aria-live="polite">
                {activeFlow ? customFlowHint(activeFlow) : composerModeHint(sendAction, agent?.id)}
              </span>
              {webSurface ? (
                /* Kurze Erklärung „/ Befehle“ (Design-Runde 2026-12-19):
                   der Schrägstrich ist ein Bestandteil von Glyph. Tippen
                   öffnet die Befehlsliste wie der Schnellstart-Knopf. */
                <button
                  type="button"
                  className="composer-slash-hint"
                  onClick={() => openDrawer("skills")}
                  aria-label="Befehle anzeigen (Schrägstrich)"
                >
                  <kbd>/</kbd> Befehle
                </button>
              ) : null}
              <button
                type="button"
                className={`voice-mic-btn${recording ? " is-recording" : ""}${
                  sttBusy ? " is-busy" : ""
                }`}
                title={
                  recording
                    ? "Aufnahme stoppen (STT)"
                    : sttBusy
                      ? "Transkript wird erstellt…"
                      : voiceAvailable
                        ? "Diktieren (STT)"
                        : voiceHint || "STT: XAI- oder OpenRouter-Key"
                }
                aria-label={recording ? "Aufnahme stoppen" : "Diktieren"}
                aria-pressed={recording}
                disabled={sttBusy}
                onClick={toggleRecording}
              >
                <IconMic size={15} />
              </button>
              <div className="composer-send-stack">
              <button
                type="button"
                className={`send${showWorking ? " send--working" : " send--idle"}${
                  snackAlive && !showWorking ? " send--morph-out" : ""
                }${showStuffed ? " send--stuffed" : ""}${
                  snakeEyesAway ? " send-eyes-away" : ""
                }`}
                onPointerDown={(e) => {
                  if (e.pointerType !== "touch" && e.pointerType !== "pen") return;
                  // Keep composer focused so iOS doesn't drop the tap; click may not follow.
                  e.preventDefault();
                  sendPointerArmedRef.current = true;
                  // Falls kein click folgt (iOS), nicht den nächsten Klick schlucken.
                  window.setTimeout(() => {
                    sendPointerArmedRef.current = false;
                  }, 700);
                  onSendButton();
                }}
                onClick={() => {
                  if (sendPointerArmedRef.current) {
                    sendPointerArmedRef.current = false;
                    return;
                  }
                  onSendButton();
                }}
                disabled={
                  snackDemo
                    ? false
                    : !connected ||
                      cancelling ||
                      attachBusy ||
                      (webSurface && packMeter(chargedPack).blocked && !isWorking) ||
                      (flowAction !== "fork" &&
                        !input.trim() &&
                        pendingAttachments.length === 0 &&
                        !isWorking)
                }
                title={
                  showStuffed
                    ? snackDemo
                      ? "DEMO: Glyph got lost… in space"
                      : "Glyph got lost… in space — tippen = Stopp · dann neu"
                    : isWorking
                      ? input.trim() || pendingAttachments.length
                        ? seat === "phone"
                          ? "In Warteschlange"
                          : "In Warteschlange (↵ Enter)"
                        : cancelling
                          ? "Bricht ab…"
                          : "Stopp — Raupe / Apfel · Klick bricht ab"
                      : flowAction === "deep-search"
                        ? seat === "phone"
                          ? "Deep Search starten"
                          : "Deep Search starten (↵ Enter)"
                        : flowAction === "swarm"
                          ? seat === "phone"
                            ? "Swarm starten"
                            : "Swarm starten (↵ Enter)"
                          : flowAction === "fork"
                            ? seat === "phone"
                              ? "Session forken"
                              : "Session forken (↵ Enter)"
                            : seat === "phone"
                              ? "Senden"
                              : "Senden (↵ Enter)"
                }
                aria-label={
                  showStuffed
                    ? "Glyph got lost… in space — Antwort stoppen"
                    : isWorking
                      ? input.trim() || pendingAttachments.length
                        ? "In Warteschlange"
                        : "Antwort stoppen"
                      : flowAction === "deep-search"
                        ? "Deep Search starten"
                        : flowAction === "swarm"
                          ? "Swarm starten"
                          : flowAction === "fork"
                            ? "Fork starten"
                            : "Senden"
                }
                aria-live={showWorking ? "polite" : undefined}
              >
                <span className="send-face send-face--head" aria-hidden="true">
                  <span className="send-icon">
                    {/* Goldener Pfeil nach oben — nur die Linie, kein Rahmen. */}
                    <svg viewBox="0 0 24 24" width="26" height="26" fill="none" aria-hidden="true">
                      <path
                        d="M12 19V6M12 6l-6 6M12 6l6 6"
                        stroke="currentColor"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </span>
                </span>
                <span className="send-face send-face--snack" aria-hidden="true">
                  {(showWorking || snackAlive) && <span className="send-stop" />}
                </span>
              </button>
              </div>
            </div>
          </div>
          </div>
          {webSurface ? (
            <p className="composer-privacy">
              Eingaben gehen an eine Websuche und ein KI-Modell. Bitte keine Personen- oder
              Firmendaten eingeben.
            </p>
          ) : null}
        </footer>
      </div>

      {webSurface && webPasswordOpen ? (
        <WebPasswordDialog onClose={() => setWebPasswordOpen(false)} />
      ) : null}

      {permissionReq ? (
        <PermissionDialog req={permissionReq} onRespond={respondPermission} />
      ) : null}

      <RewindPicker
        open={rewindOpen}
        points={rewindPoints}
        busy={rewindBusy}
        onClose={() => setRewindOpen(false)}
        onPick={(p) => requestRewind(p.index, p.text)}
      />

      {showLage && (!webSurface || webRole === "owner") ? (
        <Suspense
          fallback={<LageFallback onClose={() => setShowLage(false)} />}
        >
          <GraphModal
            open={showLage}
            onClose={() => setShowLage(false)}
            focus={lageFocus}
            activeProfile={agent?.id || ""}
            working={isWorking}
            surface={webSurface ? "web" : "desk"}
          />
        </Suspense>
      ) : null}
      {showBook ? (
        <Suspense fallback={null}>
          <CommandLegend
            open={showBook}
            onClose={closeDrawer}
            initialTab={legendTab}
            agentCommands={agentCommands}
            agentProfileId={agent?.id || ""}
            agentCaps={agent?.capabilities || null}
            side={drawerSide}
            mode={drawerMode}
            onOpenLage={(which) => {
              setDrawer(null);
              setLageFocus(which || "");
              setShowLage(true);
            }}
          />
        </Suspense>
      ) : null}
      <SourceViewer
        file={sourceFile}
        open={Boolean(sourceFile)}
        onClose={closeSource}
        side="right"
        mode="overlay"
        list={sourceList}
        onPick={pickSource}
        onSearchFolder={isAgentProfile ? searchSourceFolder : undefined}
        inObsidian={seat === "desk"}
      />
      <ChatFileDrawer
        file={chatFile}
        open={Boolean(chatFile)}
        onClose={() => setChatFile(null)}
      />
      <ExtensionsModal
        open={showExtensions}
        onClose={closeDrawer}
        side={drawerSide}
        mode={drawerMode}
        skills={webSurface ? webSkills(skills) : germanCommands(skills)}
        agentCommands={germanCommands(agentCommands)}
        internalHidden={Boolean(webSurface)}
        skillsHint={skillsHint}
        loading={skillsLoading}
        error={skillsError}
        initialQuery={slashQuery}
        onPick={(item, opts = {}) => {
          if (isUiReloadItem(item)) {
            hardReloadUi();
            return;
          }
          const el = composerRef.current;
          const cursor =
            el && typeof el.selectionStart === "number"
              ? el.selectionStart
              : input.length;
          const name = String(item.name || "").replace(/^\//, "");
          if (isDuplicateSlashInsert(input, cursor, name)) {
            if (opts.close) closeDrawer();
            return;
          }
          const token = slashTokenAt(input, cursor);
          if (token) {
            applySlashInsert(item.name);
          } else {
            const inserted = `/${name} `;
            const next =
              input.slice(0, cursor) + inserted + input.slice(cursor);
            setInput(next);
            requestAnimationFrame(() => {
              const ta = composerRef.current;
              if (!ta) return;
              const pos = cursor + inserted.length;
              ta.focus({ preventScroll: true });
              try {
                ta.setSelectionRange(pos, pos);
              } catch {
                /* ignore */
              }
            });
          }
          // Stay open on desk; mobile closes so the Composer is visible.
          if (opts.close) closeDrawer();
        }}
      />
      <CommandOverview
        open={showSearch}
        onClose={closeDrawer}
        onOpenSession={handleOpenSession}
        side={drawerSide}
        mode={drawerMode}
      />
      {showCalendar ? (
        <Suspense fallback={null}>
          <ActivityCalendar
            open={showCalendar}
            onClose={closeDrawer}
            onOpenSession={handleOpenSession}
            side={drawerSide}
            mode={drawerMode}
            onUseTask={(prompt) => {
              setInput(prompt);
              composerRef.current?.focus();
            }}
            canSeeActivity={canSeeActivity}
            canSeeRoutines={canSeeRoutines}
            ownerLabel={agent?.id === "_tick" ? "^_tick" : "den Kopf"}
          />
        </Suspense>
      ) : null}


    </div>
  );
}

/**
 * Fehlergrenze ueber dem App-Baum: ein Render-Fehler darf nicht mehr die
 * komplette Seite weiss machen (Fehler 2026-10-30: Schliessen des
 * Quellen-Fensters).
 */
export default function App() {
  return (
    <ErrorBoundary>
      <AppInner />
    </ErrorBoundary>
  );
}
