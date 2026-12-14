import { invoke, isTauri } from "@tauri-apps/api/core";
import { join } from "@tauri-apps/api/path";
import "katex/dist/katex.min.css";
import { FSRS7_WEIGHT_COUNT, defaultFSRSParams, type FSRSRating } from "../editor/fsrs";
import {
  formatLearningSteps,
  loadFSRSParameters,
  normalizeFSRSParameters,
  parseLearningSteps,
  parseMaximumInterval,
  saveFSRSParameters,
} from "../editor/fsrs-settings";
import type { FSRSParameters } from "../editor/fsrs";
import {
  runFlashcardMaintenance,
  type FlashcardMaintenanceAction,
} from "../views/flashcard-maintenance";
import { KanbanManager } from "../views/kanban-view";
import { completedTasksToRemove, groupTasksByPage } from "../views/kanban-cleanup";
import { readMobileModules } from "../app-mode";
import {
  FocusCommitTracker,
  FOCUS_SAVE_MODE_STORAGE_KEY,
  normalizeFocusSaveMode,
  PomodoroStore,
  readFocusSaveMode,
} from "../store/pomodoro";
import { buildFocusAnalytics } from "../views/focus-analytics";
import { buildReviewAnalyticsFromStats, statsReferenceForYear } from "../views/review-analytics";
import { renderStatsChart } from "../views/stats-chart";
import { loadFlashcardsFromIndex } from "../views/flashcard-index-loader";
import { buildPomodoroBeads, renderPomodoroBeads } from "../views/pomodoro-beads";
import { formatPomodoroClock, pomodoroProgress, pomodoroRemainingSeconds, type PomodoroState } from "../editor/pomodoro-state";
import {
  appendOcclusionMasks,
  assignOcclusionGroupIds,
  parseOcclusionMode,
  replaceImageOcclusionsInContent,
  selectOcclusionMasks,
  setOcclusionModeInContent,
} from "../editor/image-occlusion";
import { MobileOcclusionEditor } from "./occlusion-editor";
import { isRemoteImageSource, resolveAllowedRemoteImageUrl } from "../editor/url-safety";
import { DocumentHistory, type DocumentHistoryEntry } from "../editor/history";
import { sanitizeHtml } from "../editor/markdown";
import {
  applyFormatting,
  findNodeLocation,
  indentBlock,
  insertBlockAfter,
  outdentBlock,
  removeBlocks,
} from "../editor/tree-engine";
import { splitBlockProperties } from "../editor/flashcard-markers";
import {
  parseMobileNoteBlock,
  renderNoteBlockHtml,
  replaceMobileNoteBlockText,
} from "./note-block-render";
import { isReviewActionBlockedByBusy } from "./review-actions";
import { isSafVaultRoot, VaultStore } from "../store/vault";
import { localizedSeedPages } from "../store/seed-vault-i18n";
import {
  persistReviewSnapshotTransition,
  ReviewProgressStore,
  type ReviewProgressEvent,
} from "../store/review-progress";
import { purgeLegacyReviewLogsOnce } from "../store/legacy-review-purge";
import {
  detectProgressProblems,
  progressMaintenanceBackend,
  repairProgressProblems,
} from "../store/progress-maintenance";
import {
  addFlashcardDeck,
  deleteFlashcardDeck,
  deckFSRSSettings,
  emptyFlashcardDeckFile,
  findFlashcardDeck,
  flashcardDeckContainsPageTitle,
  mergeFlashcardDeckSelection,
  normalizeFlashcardDeckName,
  resolveFlashcardDeckPageTitles,
  updateFlashcardDeck,
  validateFlashcardDeckName,
  type FlashcardDeck,
  type FlashcardDeckFile,
} from "../store/flashcard-decks";
import { deckDailyLimits } from "../store/flashcard-limits";
import { readPageScopeSettings } from "../store/flashcard-page-scope";
import {
  deckLeechAction,
  deckLeechThreshold,
  isLeechLapses,
  isLeechPage,
  markLeechFrontmatter,
  markSuspendedFrontmatter,
} from "../editor/leech";
import { FlashcardDeckRepository } from "../store/flashcard-deck-storage";
import {
  applyCardMiniEditor,
  cardMiniEditorRows,
  changeCardMiniEditorIndent,
  createCardMiniEditorTextarea,
  resizeCardMiniEditorTextarea,
  type CardMiniEditorRow,
} from "../views/card-mini-editor";
import type { BlockNode, Flashcard, FlashcardType, ImageOcclusionRegion, KanbanStatus, KanbanTask, PageData } from "../types";
import { FlashcardsManager, type FlashcardPageStats } from "../views/flashcards-manager";
import {
  findReviewCardTarget,
  locateReviewBlock as locateReviewBlockShared,
  reviewCardIdForBlock,
} from "../views/review-target";
import {
  createImageBlobUrl,
  decodeImageSource,
} from "../views/image-source";
import {
  buildDeckTree,
  collectDeckPageTitles,
  flattenDeckRows,
  getDeckSelectionState,
  searchDeckTree,
  visibleDeckRoots,
  type DeckNode,
} from "../views/flashcard-decks";
import { DECK_SEPARATOR, normalizeDeckTitle } from "../deck-title";
import packageInfo from "../../package.json";
import { hideAppSplash } from "../splash";
import { migrateSelect, syncCustomSelect } from "../views/custom-select";
import {
  currentLanguage,
  currentLanguagePreference,
  initializeLocalization,
  setLanguagePreference,
  translate,
  type LanguagePreference,
} from "../i18n";
import {
  applyFontSizes,
  applyStoredFontFamily,
  clampFontSize,
  fontSizeDefinition,
  readFontSize,
  readFontSizes,
  writeFontSize,
} from "../typography";
import {
  checkForUpdates,
  getCurrentVersion,
  getUpdatePlatform,
  installAvailableUpdate,
  subscribeUpdateState,
  type UpdateState,
} from "../services/updater";
import { formatBytes } from "../services/update-utils";
import { getWebAttachmentUrl, saveWebAttachmentAt } from "../services/web-attachments";
import { installSeedImage } from "../services/seed-image";
import { installAndroidSafeArea, type AndroidSafeAreaWindow } from "./android-safe-area";
import { NOTES_RENDER_CHUNK, paginateNotes } from "./notes-pagination";
import { localDateKey } from "../views/journals-view";
import "./mobile.css";

/**
 * Instala una sola vez la imagen de la oclusión incluida en las notas semilla:
 * attachment en web y `assets/seed-occlusion.png` en la bóveda Tauri. Si falla,
 * el repaso sigue funcionando con el resto de tarjetas.
 */
async function ensureMobileSeedImage(safRoot: boolean): Promise<void> {
  await installSeedImage({
    isTauri: isTauri(),
    // SAF no expone un root de filesystem al comando `save_image`.
    skipNativeSave: safRoot,
    saveImage: async (fileName, bytes) => {
      await invoke("save_image", { fileName, bytes: Array.from(bytes) });
    },
    saveAttachment: saveWebAttachmentAt,
    onError: (error) => {
      console.warn("No se pudo instalar la imagen de ejemplo de la bóveda móvil:", error);
    },
  });
}

interface VaultSnapshot {
  rootPath: string;
  vaultName: string;
  pages: PageData[];
  skipped?: SkippedEntry[];
  /** Fingerprint al terminar la carga (None => no computable). */
  fingerprint?: number | null;
  externalRevision?: number;
}

interface SkippedEntry {
  path: string;
  reason: string;
}

interface EditingContext {
  cardId: string;
  pageId: string;
  blockId: string;
  cardType: FlashcardType;
}

interface OcclusionEditingContext {
  cardId: string;
  pageId: string;
  blockId: string;
}

const ACCENT_STORAGE_KEY = "sinnotas-accent";
const THEME_STORAGE_KEY = "sinnotas-theme";
const FLASHCARD_PAGES_STORAGE_KEY = "sinnotas-flashcard-pages";
const LEARNING_MODE_STORAGE_KEY = "sinnotas-learning-mode";
const DEFAULT_ACCENT = "teal" as const;
type MobileTheme = "light" | "dark";
const ACCENT_COLORS = [
  { id: "blue", label: "Azul" },
  { id: "green", label: "Verde" },
  { id: "violet", label: "Violeta" },
  { id: "amber", label: "Ámbar" },
  { id: "rose", label: "Rosa" },
  { id: "cyan", label: "Cian" },
  { id: "teal", label: "Turquesa" },
  { id: "indigo", label: "Índigo" },
  { id: "orange", label: "Naranja" },
  { id: "fuchsia", label: "Fucsia" },
  { id: "gray", label: "Gris" },
] as const;
type AccentColor = (typeof ACCENT_COLORS)[number]["id"];

function isAccentColor(value: string | null | undefined): value is AccentColor {
  return ACCENT_COLORS.some((accent) => accent.id === value);
}

function isAndroidRuntime(): boolean {
  const platform = (import.meta.env.TAURI_ENV_PLATFORM || "").toLowerCase();
  return isTauri() && (platform === "android" || /android/i.test(navigator.userAgent));
}

function cloneOcclusionRegion(region: ImageOcclusionRegion): ImageOcclusionRegion {
  return {
    ...region,
    ...(region.points ? { points: region.points.map(({ x, y }) => ({ x, y })) } : {}),
  };
}

const RATING_BUTTONS: Array<{ rating: FSRSRating; label: string; className: string }> = [
  { rating: 1, label: "Otra vez", className: "again" },
  { rating: 2, label: "Difícil", className: "hard" },
  { rating: 3, label: "Bien", className: "good" },
  { rating: 4, label: "Fácil", className: "easy" },
];

/** Hex → HSL para derivar matices sin depender de `oklch(from …)`. */
function hexToHsl(hex: string): [number, number, number] {
  const value = hex.replace("#", "");
  const r = parseInt(value.slice(0, 2), 16) / 255;
  const g = parseInt(value.slice(2, 4), 16) / 255;
  const b = parseInt(value.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  let hue = 0;
  if (delta > 0) {
    if (max === r) hue = ((g - b) / delta) % 6;
    else if (max === g) hue = (b - r) / delta + 2;
    else hue = (r - g) / delta + 4;
    hue = (hue * 60 + 360) % 360;
  }
  const lightness = (max + min) / 2;
  const saturation = delta === 0 ? 0 : delta / (1 - Math.abs(2 * lightness - 1));
  return [hue, Math.round(saturation * 100), Math.round(lightness * 100)];
}

const MOBILE_ICONS = {
  back: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="m15 5-7 7 7 7"/>
    </svg>`,
  play: `
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M8 5.5v13l11-6.5z"/>
    </svg>`,
  pause: `
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M7 5h4v14H7zM13 5h4v14h-4z"/>
    </svg>`,
  reset: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>
    </svg>`,
  skip: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="m5 5 9 7-9 7z"/><path d="M19 5v14"/>
    </svg>`,
  focus: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/>
    </svg>`,
  clock: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>
    </svg>`,
  learning: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>
      <path d="m19 14 .8 2.2L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.8z"/>
    </svg>`,
  activity: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M3 3v18h18"/><path d="M8 16v-4"/><path d="M13 16V7"/><path d="M18 16v-7"/>
    </svg>`,
  info: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/>
    </svg>`,
  arrowLeft: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M20 12H4"/><path d="m10 6-6 6 6 6"/>
    </svg>`,
  note: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M14 3v6h6"/><path d="M8 13h6"/><path d="M8 17h4"/>
    </svg>`,
  calendar: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4"/><path d="M8 3v4"/><path d="M3 10h18"/>
    </svg>`,
  arrowRight: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M4 12h16"/><path d="m14 6 6 6-6 6"/>
    </svg>`,
  minus: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M8 12h8"/>
    </svg>`,
  shortBreak: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M5 8h12v6a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5z"/><path d="M17 9h2a2 2 0 0 1 0 4h-2"/><path d="M8 3v2M12 3v2"/>
    </svg>`,
  longBreak: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>
    </svg>`,
  cards: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="3" y="7" width="14" height="12" rx="2.5"></rect>
      <path d="M7 3.5h10.5A2.5 2.5 0 0 1 20 6v9"></path>
      <path d="M7.5 12h5"></path>
    </svg>`,
  notes: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="4" y="3" width="16" height="18" rx="2.5"></rect>
      <path d="M8 8h8"></path>
      <path d="M8 12h8"></path>
      <path d="M8 16h5"></path>
    </svg>`,
  decks: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="3" y="8" width="13" height="11" rx="2.2"></rect>
      <path d="M7 5.5h10.5A2.5 2.5 0 0 1 20 8v8"></path>
      <path d="M6.5 13h6"></path>
      <path d="M6.5 16h4"></path>
    </svg>`,
  plus: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M12 5v14"></path>
      <path d="M5 12h14"></path>
    </svg>`,

  trash: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M4 7h16"></path>
      <path d="M9 7V4h6v3"></path>
      <path d="m6 7 1 13h10l1-13"></path>
    </svg>`,
  editor: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M12 20h9"></path>
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"></path>
    </svg>`,
  settings: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M4 7h10"></path>
      <path d="M18 7h2"></path>
      <circle cx="16" cy="7" r="2"></circle>
      <path d="M4 17h2"></path>
      <path d="M10 17h10"></path>
      <circle cx="8" cy="17" r="2"></circle>
    </svg>`,
  fsrs: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M5 20V10"></path>
      <path d="M12 20V4"></path>
      <path d="M19 20v-7"></path>
      <circle cx="5" cy="7" r="2"></circle>
      <circle cx="12" cy="14" r="2"></circle>
      <circle cx="19" cy="10" r="2"></circle>
    </svg>`,
  close: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M18 6 6 18"></path>
      <path d="m6 6 12 12"></path>
    </svg>`,
  undo: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M9 14 4 9l5-5"></path>
      <path d="M4 9h9a7 7 0 1 1 0 14h-2"></path>
    </svg>`,
  redo: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="m15 14 5-5-5-5"></path>
      <path d="M20 9h-9a7 7 0 1 0 0 14h2"></path>
    </svg>`,
  sun: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="4"></circle>
      <path d="M12 2v2"></path>
      <path d="M12 20v2"></path>
      <path d="m4.93 4.93 1.42 1.42"></path>
      <path d="m17.65 17.65 1.42 1.42"></path>
      <path d="M2 12h2"></path>
      <path d="M20 12h2"></path>
      <path d="m6.35 17.65-1.42 1.42"></path>
      <path d="m19.07 4.93-1.42 1.42"></path>
    </svg>`,
  moon: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 7 7 0 1 0 20 14.5Z"></path>
    </svg>`,
  check: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="m5 12 4 4L19 6"></path>
    </svg>`,
};

function formatTaskDateKey(dateKey: string): string {
  return new Date(`${dateKey}T00:00:00`).toLocaleDateString(currentLanguage(), { day: "2-digit", month: "short", year: "numeric" });
}

function requireElement<T extends Element>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`Falta el elemento ${selector} en la vista móvil.`);
  return element;
}

function clonePages(pages: PageData[]): PageData[] {
  return JSON.parse(JSON.stringify(pages)) as PageData[];
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function sameStringArray(left: string[] | null, right: string[] | null): boolean {
  if (left === null || right === null) return left === right;
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

class MobileReviewApp {
  private readonly manager = new FlashcardsManager();
  private readonly vault = new VaultStore();
  private readonly history = new DocumentHistory();
  private readonly reviewProgress = new ReviewProgressStore();
  private readonly pomodoroStore = new PomodoroStore();
  private readonly historySeeded = new Set<string>();
  private readonly imageUrls = new Map<string, string>();
  private readonly imageFallbackUrls = new Map<string, string>();
  private readonly pageImageSizes = new Map<string, { width: number; height: number }>();
  private lastHistoryPageId: string | null = null;
  private lastHistoryCardId: string | null = null;
  private lastDiskSyncAt = 0;
  private diskSyncInFlight = false;
  private mobileScanSeq = 0;
  private historyActionInFlight = false;
  private pomodoroTimerId: number | null = null;
  private readonly pomodoroFocusCommit = new FocusCommitTracker();
  private pomodoroHeartbeatTicks = 0;
  private sidebarExpanded = false;
  private sidebarReturnFocus: HTMLElement | null = null;
  /** Rechequeo único del próximo vencimiento, sin sondear toda la colección. */
  private dueRecheckTimer: number | null = null;
  private dueRecheckAt: number | null = null;
  private dueScheduleChecked = false;
  // F8.3: preferencias (`sinnotas-pomodoro-*`) son settings; la fase/vida del
  // temporizador está en `pomodoroStore`.
  private pomodoroFocusMinutes = Number(localStorage.getItem("sinnotas-pomodoro-focus")) || 25;
  private pomodoroBreakMinutes = Number(localStorage.getItem("sinnotas-pomodoro-break")) || 5;
  private pomodoroLongBreakMinutes = Number(localStorage.getItem("sinnotas-pomodoro-long-break")) || 15;
  private pomodoroGlow = localStorage.getItem("sinnotas-pomodoro-glow") !== "false";
  private pomodoroSoundEnabled = localStorage.getItem("sinnotas-pomodoro-sound") !== "false";
  private pomodoroCountUp = localStorage.getItem("sinnotas-pomodoro-count-up") === "true";
  private pomodoroFocusSaveMode = readFocusSaveMode();
  private pomodoroSessionsBeforeLongBreak = Number(localStorage.getItem("sinnotas-pomodoro-sessions")) || 4;
  private currentSection = "review";
  private taskStatus: KanbanStatus = "todo";
  private taskPage = 0;
  private taskCleanInFlight = false;
  private taskMenu: HTMLElement | null = null;
  private taskMenuOutside: ((event: PointerEvent) => void) | null = null;
  private focusStatsYear = new Date().getFullYear();

  private pages: PageData[] = [];
  private editing: EditingContext | null = null;
  private cardEditBlock: BlockNode | null = null;
  private cardEditRows: CardMiniEditorRow[] = [];
  private occlusionEditing: OcclusionEditingContext | null = null;
  private mobileOcclusionEditor: MobileOcclusionEditor | null = null;
  private pageEditingId: string | null = null;
  private journalCalendarMonth: Date = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  private accent: AccentColor = DEFAULT_ACCENT;
  private notesSearch = "";
  private notesDraft = new Map<string, boolean>();
  private notesCollapsed = new Set<string>();
  private notesCurrentPage = 1;
  private notesTotalPages = 1;
  private notesRenderToken = 0;
  private readonly deckRepository = new FlashcardDeckRepository();
  private deckFile: FlashcardDeckFile = emptyFlashcardDeckFile();
  private activeDeckId: string | null = null;
  /** Ajustes globales FSRS para las sesiones sin mazo (mazo «Todos»). */
  private globalFSRSSettings: FSRSParameters = loadFSRSParameters(localStorage);
  private deckEditorId: string | null = null;
  private deckEditorIsNew = false;
  /** ¿El usuario ya escribió en el nombre? Evita el error de campo vacío al abrir un mazo nuevo. */
  private deckNameTouched = false;
  private pendingDeckDeleteId: string | null = null;
  private deckLoadToken = 0;
  private toastTimer: number | null = null;
  private busy = false;
  private learningMode = false;
  private learnAheadMs = 0;
  private updateUiReady = false;
  private lastUpdateStatus: UpdateState["status"] = "idle";

  private readonly root: HTMLDivElement;
  private readonly refs: {
    card: HTMLElement;
    question: HTMLElement;
    answer: HTMLElement;
    empty: HTMLElement;
    emptyTitle: HTMLElement;
    emptyDetail: HTMLElement;
    type: HTMLElement;
    source: HTMLElement;
    fsrs: HTMLElement;
    leech: HTMLElement;
    suspended: HTMLElement;
    parent: HTMLElement;
    cardFontDecrease: HTMLButtonElement;
    cardFontIncrease: HTMLButtonElement;
    cardFontValue: HTMLOutputElement;
    counter: HTMLElement;
    ribbons: HTMLElement;
    progress: HTMLElement;
    reveal: HTMLButtonElement;
    ratings: HTMLElement;
    edit: HTMLButtonElement;
    undoButton: HTMLButtonElement;
    redoButton: HTMLButtonElement;
    vaultName: HTMLElement;
    vaultButton: HTMLButtonElement;
    refreshButton: HTMLButtonElement;
    activeDeckName: HTMLElement;
    pageSheet: HTMLElement;
    pageTitle: HTMLInputElement;
    pageBlocks: HTMLElement;
    sectionChip: HTMLElement;
    sectionChipName: HTMLElement;
    sectionChipStatus: HTMLElement;
    sectionChipCycle: HTMLButtonElement;
    sidebarCleanup: HTMLElement;
    reviewControls: HTMLElement;
    decksBadge: HTMLElement;
    decksSheet: HTMLElement;
    decksList: HTMLElement;
    deckNameInput: HTMLInputElement;
    deckNameError: HTMLElement;
    notesTitle: HTMLElement;
    applyNotesButton: HTMLButtonElement;
    themeOptions: HTMLElement;
    notesSheet: HTMLElement;
    notesSearchInput: HTMLInputElement;
    notesList: HTMLElement;
    notesPagination: HTMLElement;
    notesPrevButton: HTMLButtonElement;
    notesNextButton: HTMLButtonElement;
    notesPageInfo: HTMLElement;
    fsrsSheet: HTMLElement;
    fsrsDeckSelect: HTMLSelectElement;
    fsrsRetention: HTMLInputElement;
    fsrsRetentionValue: HTMLOutputElement;
    fsrsMaximumInterval: HTMLInputElement;
    fsrsLearningSteps: HTMLInputElement;
    fsrsRelearningSteps: HTMLInputElement;
    fsrsWeights: HTMLTextAreaElement;
    fsrsStatus: HTMLElement;
    fsrsRecalcAction: HTMLSelectElement;
    fsrsAnchorField: HTMLElement;
    fsrsAnchor: HTMLSelectElement;
    fsrsRecalcStatus: HTMLElement;
    fsrsRecalcButton: HTMLButtonElement;
    learningToggle: HTMLButtonElement;
    editor: HTMLElement;
    questionField: HTMLElement;
    textField: HTMLElement;
    childrenField: HTMLElement;
    cardEditorRows: HTMLElement;
    questionInput: HTMLTextAreaElement;
    textInput: HTMLTextAreaElement;
    saveEditor: HTMLButtonElement;
    settingsSheet: HTMLElement;
    sidebar: HTMLElement;
    sidebarLayout: HTMLElement;
    sidebarScrim: HTMLElement;
    brand: HTMLButtonElement;
    accentGrid: HTMLElement;
    fontSizeInput: HTMLInputElement;
    fontSizeValue: HTMLOutputElement;
    occlusionEditor: HTMLElement;
    occlusionHost: HTMLElement;
    saveOcclusion: HTMLButtonElement;
    updateSection: HTMLElement;
    updateBlock: HTMLElement;
    updateCurrentVersion: HTMLElement;
    updateAvailable: HTMLElement;
    updateNewVersion: HTMLElement;
    updateCheckButton: HTMLButtonElement;
    updateInstallButton: HTMLButtonElement;
    updateProgress: HTMLProgressElement;
    updateProgressLabel: HTMLElement;
    updateStatus: HTMLElement;
    updateNotesWrap: HTMLDetailsElement;
    updateNotes: HTMLElement;
    vaultGate: HTMLElement;
    vaultGateMessage: HTMLElement;
    toast: HTMLElement;
  };

  constructor() {
    this.root = document.createElement("div");
    this.root.className = "mobile-review";
    this.root.innerHTML = `
      <div class="mobile-shell">
        <aside class="mobile-sidebar" id="mobile-sidebar" data-sidebar aria-label="${translate("Secciones")}">
          <div class="mobile-sidebar-layout" data-sidebar-layout>
            <div class="mobile-sidebar-brand">
              <span class="mobile-sidebar-logo" aria-hidden="true">Sn</span>
              <strong>Sin Notas</strong>
            </div>
            <nav class="mobile-sidebar-sections" aria-label="${translate("Secciones")}">
              <button type="button" class="mobile-sidebar-action mobile-sidebar-section" data-section="review">
                <span aria-hidden="true">${MOBILE_ICONS.cards}</span><strong>${translate("Repaso")}</strong>
              </button>
              <button type="button" class="mobile-sidebar-action mobile-sidebar-section" data-section="settings">
                <span aria-hidden="true">${MOBILE_ICONS.settings}</span><strong>${translate("Ajustes")}</strong>
              </button>
              <button type="button" class="mobile-sidebar-action mobile-sidebar-section" data-section="pomodoro">
                <span aria-hidden="true">${MOBILE_ICONS.clock}</span><strong>${translate("Pomodoro")}</strong>
              </button>
              <button type="button" class="mobile-sidebar-action mobile-sidebar-section" data-section="decks">
                <span aria-hidden="true">${MOBILE_ICONS.decks}</span><strong>${translate("Mazos")}</strong><span class="mobile-filter-badge" data-decks-badge hidden></span>
              </button>
              <button class="mobile-sidebar-action mobile-learning-toggle" type="button" data-action="toggle-learning" role="switch" aria-checked="false" aria-label="${translate("Aprendizaje")}">
                <span aria-hidden="true">${MOBILE_ICONS.learning}</span>
                <strong>${translate("Aprendizaje")}</strong>
                <span class="mobile-switch" aria-hidden="true"></span>
              </button>
              <button type="button" class="mobile-sidebar-action mobile-sidebar-section" data-section="pages">
                <span aria-hidden="true">${MOBILE_ICONS.editor}</span><strong>${translate("Páginas y diarios")}</strong>
              </button>
              <button type="button" class="mobile-sidebar-action mobile-sidebar-section" data-section="tasks">
                <span aria-hidden="true">${MOBILE_ICONS.notes}</span><strong>${translate("Tareas")}</strong>
              </button>
              <button type="button" class="mobile-sidebar-action mobile-sidebar-section" data-section="focus">
                <span aria-hidden="true">${MOBILE_ICONS.activity}</span><strong>${translate("Enfoque y repasos")}</strong>
              </button>
              <button type="button" class="mobile-sidebar-action mobile-sidebar-section" data-section="retention">
                <span aria-hidden="true">${MOBILE_ICONS.fsrs}</span><strong>${translate("Retención")}</strong>
              </button>
              <button type="button" class="mobile-sidebar-action mobile-sidebar-section" data-section="about">
                <span aria-hidden="true">${MOBILE_ICONS.info}</span><strong>${translate("Acerca de")}</strong>
              </button>
            </nav>
            <div class="mobile-sidebar-cleanup" data-sidebar-cleanup hidden>
              <strong>${translate("Borrar tareas completadas")}</strong>
              <div class="mobile-sidebar-cleanup-actions">
                <button type="button" class="mobile-secondary" data-clean-completed="7">${translate("Más de 7 días")}</button>
                <button type="button" class="mobile-secondary" data-clean-completed="30">${translate("Más de 30 días")}</button>
              </div>
              <p>${translate("Solo se quitan las tareas DONE completadas hace más de ese tiempo.")}</p>
            </div>
          </div>
        </aside>
        <div class="mobile-sidebar-scrim" data-sidebar-scrim hidden></div>
        <div class="mobile-content">
      <header class="mobile-header">
        <button class="mobile-brand" type="button" data-action="menu" aria-controls="mobile-sidebar" aria-label="${translate("Abrir secciones")}" aria-expanded="false" title="${translate("Abrir secciones")}">
          <span class="mobile-logo" aria-hidden="true">${MOBILE_ICONS.note}</span>
          <div class="mobile-brand-text">
            <strong>Sin Notas</strong>
            <small data-vault-name>Mobile</small>
          </div>
        </button>
        <div class="mobile-section-chip" data-section-chip hidden>
          <div class="mobile-section-chip-main">
            <span data-section-chip-name></span>
            <span class="mobile-section-chip-status" data-section-chip-status hidden></span>
          </div>
          <button class="mobile-section-chip-cycle" type="button" data-action="cycle-task-status" aria-label="Cambiar estado de la tarea" title="Cambiar estado" hidden>
            <span aria-hidden="true">${MOBILE_ICONS.arrowRight}</span>
          </button>
        </div>
        <div class="mobile-header-actions" data-review-controls>
          <button class="mobile-deck-chip" type="button" data-action="decks" aria-label="Mazos de repaso" title="Mazos de repaso">
            <span class="mobile-deck-chip-icon" aria-hidden="true">${MOBILE_ICONS.decks}</span>
            <span class="mobile-deck-chip-name" data-active-deck-name>Todos</span>
          </button>
          <button class="mobile-icon-button mobile-history-button" type="button" data-action="undo" aria-label="Deshacer" title="Deshacer" disabled>${MOBILE_ICONS.undo}</button>
          <button class="mobile-icon-button mobile-history-button" type="button" data-action="redo" aria-label="Rehacer" title="Rehacer" disabled>${MOBILE_ICONS.redo}</button>
        </div>
      </header>

      <div class="mobile-ribbons" data-ribbons aria-hidden="true">
        <div class="mobile-ribbon-row" data-ribbon-row></div>
        <span class="mobile-counter" data-counter>0 / 0</span>
      </div>

      <div class="mobile-progress" role="progressbar" aria-label="Progreso del repaso" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
        <span data-progress></span>
      </div>

      <main class="mobile-main">
        <section class="mobile-section-view" data-section-view hidden>
          <div class="mobile-section-view-body" data-section-view-body></div>
        </section>
        <section class="mobile-card" data-card aria-live="polite">
          <div class="mobile-card-meta">
            <span class="mobile-pill" data-card-type>FSRS</span>
            <span class="mobile-card-leech" data-card-leech hidden></span>
            <span class="mobile-card-leech mobile-card-suspended" data-card-suspended hidden></span>
            <span class="mobile-card-source" data-card-source></span>
            <span class="mobile-card-fsrs" data-card-fsrs></span>
            <div class="mobile-size-controls" role="group" aria-label="Tamaño del texto de la tarjeta">
              <button class="mobile-size-button" type="button" data-action="card-font-decrease" aria-label="Reducir texto de la tarjeta">−</button>
              <output class="mobile-size-value" data-card-font-size aria-live="polite">1 em</output>
              <button class="mobile-size-button" type="button" data-action="card-font-increase" aria-label="Aumentar texto de la tarjeta">+</button>
            </div>
          </div>
          <div class="mobile-card-body">
            <div class="mobile-parent-context" data-parent hidden></div>
            <div class="mobile-question markdown-rendered" data-question></div>
            <div class="mobile-answer markdown-rendered" data-answer hidden></div>
          </div>
          <div class="mobile-empty" data-empty hidden>
            <span class="mobile-empty-icon" aria-hidden="true">${MOBILE_ICONS.check}</span>
            <h1 data-empty-title>Todo al día</h1>
            <p data-empty-detail>No hay tarjetas pendientes en esta bóveda.</p>
          </div>
        </section>
      </main>

      <footer class="mobile-actions">
        <div class="mobile-card-tools">
          <div class="mobile-card-tool-actions">
            <button class="mobile-edit-button" type="button" data-action="edit" hidden>Editar tarjeta</button>
            <button class="mobile-settings-button" type="button" data-action="settings" aria-label="Abrir ajustes" title="Ajustes">
              <span aria-hidden="true">${MOBILE_ICONS.settings}</span>
              <span>Ajustes</span>
            </button>
          </div>
        </div>
        <button class="mobile-reveal" type="button" data-action="reveal">Mostrar respuesta</button>
        <div class="mobile-ratings" data-ratings hidden>
          ${RATING_BUTTONS.map(({ rating, label, className }) => `
            <button class="mobile-rating ${className}" type="button" data-action="rate" data-rating="${rating}">
              <span>${label}</span>
              <small data-interval="${rating}">—</small>
            </button>
          `).join("")}
        </div>
      </footer>

      <div class="mobile-editor-scrim" data-editor hidden>
        <section class="mobile-editor" role="dialog" aria-modal="true" aria-labelledby="mobile-editor-title">
          <header class="mobile-editor-header">
            <h2 id="mobile-editor-title">Editar tarjeta</h2>
            <button class="mobile-icon-button" type="button" data-action="close-editor" aria-label="Cerrar editor">${MOBILE_ICONS.close}</button>
          </header>
          <div class="mobile-editor-scroll">
          <label class="mobile-editor-field" data-question-field>
            <span>Pregunta</span>
            <textarea data-edit-question rows="3" spellcheck="false"></textarea>
          </label>
          <label class="mobile-editor-field" data-text-field hidden>
            <span>Texto de la tarjeta</span>
            <textarea data-edit-text rows="6" spellcheck="false"></textarea>
          </label>
          <div class="mobile-editor-field" data-children-field hidden>
            <span>Bullets hijos</span>
            <div class="mobile-card-editor-rows" data-card-edit-rows></div>
          </div>
          <p class="mobile-editor-hint">Solo se modifica este bloque. Se conservan las propiedades FSRS, la etiqueta #card y el resto de la nota.</p>
          </div>
          <footer class="mobile-editor-actions">
            <button class="mobile-secondary" type="button" data-action="close-editor">Cancelar</button>
            <button class="mobile-primary" type="button" data-action="save-editor" data-save-editor>Guardar</button>
          </footer>
        </section>
      </div>

      <div class="mobile-editor-scrim" data-page-sheet hidden>
        <section class="mobile-editor mobile-page-editor" role="dialog" aria-modal="true" aria-label="${translate("Renombrar nota")}">
          <header class="mobile-editor-header">
            <input id="mobile-page-title" type="text" class="mobile-page-title-input" data-page-rename aria-label="${translate("Nombre de la nota")}" placeholder="${translate("Nombre de la nota")}" />
            <button class="mobile-icon-button" type="button" data-action="close-page" aria-label="${translate("Cerrar nota")}">${MOBILE_ICONS.close}</button>
          </header>
          <div class="mobile-editor-scroll" data-page-blocks></div>
        </section>
      </div>

      <div class="mobile-editor-scrim" data-settings-sheet hidden>
        <section class="mobile-editor mobile-settings-editor" role="dialog" aria-modal="true" aria-labelledby="mobile-settings-title">
          <header class="mobile-editor-header">
            <h2 id="mobile-settings-title">Ajustes</h2>

          </header>

          <div class="mobile-appearance-pair">
            <div class="mobile-appearance-block">
              <h3 class="mobile-appearance-title">Tema</h3>
              <div class="mobile-carousel" role="group" aria-label="Tema">
                <button class="mobile-carousel-arrow" type="button" data-action="theme-prev" aria-label="Tema anterior">${MOBILE_ICONS.arrowLeft}</button>
                <div class="mobile-theme-options" data-theme-options role="group" aria-label="Tema">
                  <button class="mobile-theme-option" type="button" data-action="set-theme" data-theme-option="light" aria-pressed="false">
                    <span aria-hidden="true">${MOBILE_ICONS.sun}</span>
                    <small>Claro</small>
                  </button>
                  <button class="mobile-theme-option" type="button" data-action="set-theme" data-theme-option="dark" aria-pressed="false">
                    <span aria-hidden="true">${MOBILE_ICONS.moon}</span>
                    <small>Oscuro</small>
                  </button>
                </div>
                <button class="mobile-carousel-arrow" type="button" data-action="theme-next" aria-label="Tema siguiente">${MOBILE_ICONS.arrowRight}</button>
              </div>
              <p class="mobile-editor-hint mobile-theme-hint">Elige el tema de la app. Se guarda en este dispositivo y se comparte con la versión de escritorio.</p>
            </div>

            <div class="mobile-appearance-block">
              <h3 class="mobile-appearance-title">Color de acento</h3>
              <div class="mobile-carousel" role="group" aria-label="Colores de acento">
                <button class="mobile-carousel-arrow" type="button" data-action="accent-prev" aria-label="Color anterior">${MOBILE_ICONS.arrowLeft}</button>
                <div class="mobile-accent-grid" data-accent-grid role="group" aria-label="Colores de acento">
                  ${ACCENT_COLORS.map(({ id, label }) => `
                    <button class="mobile-accent-option" type="button" data-action="set-accent" data-accent-option="${id}" aria-label="${label}" title="${label}" aria-pressed="false">
                      <span class="mobile-accent-swatch" data-accent-swatch="${id}" aria-hidden="true"></span>
                      <small>${label}</small>
                    </button>
                  `).join("")}
                </div>
                <button class="mobile-carousel-arrow" type="button" data-action="accent-next" aria-label="Color siguiente">${MOBILE_ICONS.arrowRight}</button>
              </div>
              <p class="mobile-editor-hint">El color se guarda en este dispositivo y se comparte con la versión de escritorio.</p>
            </div>
          </div>

          <h3 class="mobile-appearance-title">Tamaño de texto global</h3>
          <label class="mobile-font-size-control" for="mobile-font-size">
            <input id="mobile-font-size" type="range" min="${fontSizeDefinition("ui").min}" max="${fontSizeDefinition("ui").max}" step="${fontSizeDefinition("ui").step}" value="${readFontSize("ui")}" data-mobile-font-size />
            <output data-mobile-font-size-value for="mobile-font-size">${readFontSize("ui")} px</output>
          </label>
          <p class="mobile-editor-hint">Todos los textos de la app se adaptan a este tamaño.</p>

          <h3 class="mobile-appearance-title">Idioma</h3>
          <div class="mobile-lang-options">
            <button class="mobile-lang-option" type="button" data-action="set-lang" data-lang="auto">Automático (Sistema)</button>
            <button class="mobile-lang-option" type="button" data-action="set-lang" data-lang="es">Español</button>
            <button class="mobile-lang-option" type="button" data-action="set-lang" data-lang="en">English</button>
            <button class="mobile-lang-option" type="button" data-action="set-lang" data-lang="zh">中文</button>
            <button class="mobile-lang-option" type="button" data-action="set-lang" data-lang="ko">한국어</button>
            <button class="mobile-lang-option" type="button" data-action="set-lang" data-lang="hi">हिन्दी</button>
          </div>
          <p class="mobile-editor-hint">El idioma se guarda en este dispositivo.</p>

          <div data-update-block>
            <h3 class="mobile-appearance-title">Actualizaciones</h3>
            <div class="mobile-update-card" data-update-section>
              <div class="mobile-update-row">
                <span>Versión instalada</span>
                <strong data-update-current-version>—</strong>
              </div>
              <div class="mobile-update-row" data-update-available hidden>
                <span>Nueva versión</span>
                <strong data-update-new-version>—</strong>
              </div>
              <div class="mobile-settings-actions">
                <button class="mobile-secondary" type="button" data-action="check-updates">Buscar actualizaciones</button>
                <button class="mobile-primary" type="button" data-action="install-update" data-update-install hidden>Descargar APK</button>
              </div>
              <progress class="mobile-update-progress" data-update-progress max="1" value="0" hidden></progress>
              <span class="mobile-update-progress-label" data-update-progress-label hidden></span>
              <p class="mobile-editor-hint mobile-update-status" data-update-status role="status" aria-live="polite"></p>
              <details class="mobile-update-notes" data-update-notes hidden>
                <summary>Notas de la versión</summary>
                <pre data-update-notes-content></pre>
              </details>
            </div>
            <p class="mobile-editor-hint">Sin Notas solo consulta GitHub cuando pulsás el botón. El APK se guarda en Descargas/SinNotas; abrilo desde un gestor de archivos para instalarlo.</p>
          </div>

          <h3 class="mobile-appearance-title">Bóveda y mantenimiento</h3>
          <div class="mobile-settings-actions">
            <button class="mobile-secondary" type="button" data-action="vault">Cambiar bóveda</button>
            <button class="mobile-secondary" type="button" data-action="refresh">Actualizar tarjetas</button>
            <button class="mobile-secondary" type="button" data-action="detect-progress" data-i18n="Detectar archivos de progreso corruptos">Detectar archivos de progreso corruptos</button>
            <button class="mobile-secondary" type="button" data-action="repair-progress" data-i18n="Regenerar archivos de progreso">Regenerar archivos de progreso</button>
            <button class="mobile-secondary" type="button" data-action="reload-app">Recargar aplicación</button>
            <button class="mobile-secondary" type="button" data-action="clear-review-log" data-i18n="Borrar historial de repasos">Borrar historial de repasos</button>
          </div>
          <p class="mobile-editor-hint" id="mobile-progress-maintenance-status" role="status" aria-live="polite"></p>
        </section>
      </div>

      <div class="mobile-editor-scrim" data-notes-sheet hidden>
        <section class="mobile-editor mobile-notes-editor" role="dialog" aria-modal="true" aria-labelledby="mobile-notes-title">
          <header class="mobile-editor-header">
            <h2 id="mobile-notes-title" data-notes-title>Notas del mazo</h2>
            <button class="mobile-icon-button" type="button" data-action="close-notes" aria-label="Cerrar editor de mazo">${MOBILE_ICONS.close}</button>
          </header>
          <label class="mobile-deck-name-field">
            <span>Nombre del mazo</span>
            <input type="text" data-deck-name maxlength="80" placeholder="Nombre del mazo" autocomplete="off" spellcheck="false" aria-label="Nombre del mazo">
          </label>
          <p class="mobile-deck-name-error" data-deck-name-error role="status" aria-live="polite"></p>
          <div class="mobile-notes-toolbar">
            <input class="mobile-notes-search" type="search" data-notes-search placeholder="Buscar mazo o nota…" autocomplete="off" spellcheck="false" aria-label="Filtrar mazos y notas">
            <div class="mobile-notes-bulk-actions">
              <button class="mobile-link-button" type="button" data-action="notes-all">Todos</button>
              <button class="mobile-link-button" type="button" data-action="notes-none">Ninguno</button>
            </div>
          </div>
          <div class="mobile-notes-list" data-notes-list role="tree" aria-multiselectable="true" aria-label="Mazos y notas con tarjetas"></div>
          <div class="mobile-notes-pagination" data-notes-pagination hidden>
            <button class="mobile-link-button" type="button" data-action="notes-prev" disabled>← Anterior</button>
            <span class="mobile-notes-page-info" data-notes-page-info role="status" aria-live="polite">Página 1 de 1</span>
            <button class="mobile-link-button" type="button" data-action="notes-next" disabled>Siguiente →</button>
          </div>
          <p class="mobile-editor-hint">Usa <code>→</code> en el título para crear mazos y submazos (también acepta <code>::</code>). Marca un mazo para incluir todas sus notas hijas. La búsqueda no cambia la selección.</p>
          <footer class="mobile-editor-actions">
            <button class="mobile-secondary" type="button" data-action="close-notes">Cancelar</button>
            <button class="mobile-primary" type="button" data-action="apply-notes" data-apply-notes>Guardar mazo</button>
          </footer>
        </section>
      </div>

      <div class="mobile-editor-scrim" data-fsrs-sheet hidden>
        <section class="mobile-editor mobile-fsrs-editor" role="dialog" aria-modal="true" aria-labelledby="mobile-fsrs-title">
          <header class="mobile-editor-header">
            <h2 id="mobile-fsrs-title">FSRS 7</h2>

          </header>
          <p class="mobile-editor-hint">Configura la retención objetivo, el intervalo máximo y los pasos del planificador del mazo seleccionado abajo. Cada mazo repasa con sus propios ajustes; cambia el recálculo desde «Acción de recálculo».</p>
          <label class="mobile-fsrs-field">
            <span>Mazo</span>
            <select data-fsrs-deck-select aria-label="Mazo cuya configuración se edita"></select>
          </label>
          <label class="mobile-fsrs-field">
            <span>Retención deseada</span>
            <div class="mobile-fsrs-retention">
              <input type="range" min="0.70" max="0.97" step="0.01" data-fsrs-retention aria-label="Retención deseada" />
              <output data-fsrs-retention-value for="mobile-fsrs-retention">90%</output>
            </div>
          </label>
          <label class="mobile-fsrs-field">
            <span>Intervalo máximo (días)</span>
            <input type="number" min="1" max="36500" step="1" inputmode="numeric" data-fsrs-maximum-interval aria-label="Intervalo máximo en días" />
          </label>
          <label class="mobile-fsrs-field">
            <span>Pasos de aprendizaje</span>
            <input type="text" placeholder="1m 10m" autocomplete="off" spellcheck="false" data-fsrs-learning-steps aria-label="Pasos de aprendizaje" />
          </label>
          <label class="mobile-fsrs-field">
            <span>Pasos de reaprendizaje</span>
            <input type="text" placeholder="10m" autocomplete="off" spellcheck="false" data-fsrs-relearning-steps aria-label="Pasos de reaprendizaje" />
          </label>
          <details class="mobile-fsrs-advanced">
            <summary>Parámetros FSRS-7</summary>
            <p class="mobile-editor-hint">34 valores numéricos separados por comas. Cambiarlos manualmente sustituye la optimización automática de FSRS.</p>
            <textarea rows="3" spellcheck="false" data-fsrs-weights aria-label="Parámetros de FSRS-7"></textarea>
          </details>
          <label class="mobile-fsrs-field">
            <span>Acción de recálculo</span>
            <select data-fsrs-recalc-action aria-label="Acción de recálculo">
              <option value="due-dates">Recalcular vencimientos</option>
              <option value="reschedule">Reprogramar repasos FSRS</option>
              <option value="convert">Convertir FSRS-4.5 a FSRS-7</option>
              <option value="reset">Restablecer FSRS</option>
            </select>
          </label>
          <label class="mobile-fsrs-field" data-fsrs-anchor-field hidden>
            <span>Ancla de reprogramación</span>
            <select data-fsrs-anchor aria-label="Ancla de reprogramación">
              <option value="today">Desde hoy (recomendado)</option>
              <option value="last-reviewed">Desde el último repaso</option>
            </select>
          </label>
          <button class="mobile-primary mobile-fsrs-recalc" type="button" data-action="apply-recalc">Aplicar recálculo</button>
          <p class="mobile-fsrs-status" data-fsrs-recalc-status role="status" aria-live="polite"></p>
          <p class="mobile-fsrs-status" data-fsrs-status role="status" aria-live="polite"></p>
          <footer class="mobile-editor-actions mobile-fsrs-actions">
            <button class="mobile-secondary" type="button" data-action="fsrs-defaults">Restaurar predeterminados</button>
            <button class="mobile-secondary" type="button" data-action="close-fsrs">Cancelar</button>
            <button class="mobile-primary" type="button" data-action="save-fsrs">Guardar configuración</button>
          </footer>
        </section>
      </div>

      <div class="mobile-editor-scrim" data-decks-sheet hidden>
        <section class="mobile-editor mobile-decks-editor" role="dialog" aria-modal="true" aria-labelledby="mobile-decks-title">
          <header class="mobile-editor-header">
            <h2 id="mobile-decks-title">Mazos de repaso</h2>

          </header>
          <p class="mobile-editor-hint">Solo un mazo está activo a la vez. Los mazos se guardan en la bóveda y se sincronizan; el mazo activo es una preferencia de este dispositivo.</p>
          <div class="mobile-decks-list" data-decks-list role="list" aria-label="Mazos de repaso"></div>
          <footer class="mobile-editor-actions mobile-decks-actions">
            <button class="mobile-secondary" type="button" data-action="close-decks">Cerrar</button>
            <button class="mobile-primary" type="button" data-action="new-deck">+ Nuevo mazo</button>
          </footer>
        </section>
      </div>

      <div class="mobile-editor-scrim" data-occlusion-editor hidden>
        <section class="mobile-editor mobile-occlusion-editor" role="dialog" aria-modal="true" aria-labelledby="mobile-occlusion-title">
          <header class="mobile-editor-header">
            <h2 id="mobile-occlusion-title" data-i18n="Editar oclusión">Editar oclusión</h2>
            <button class="mobile-icon-button" type="button" data-action="close-occlusion" aria-label="Cerrar editor de oclusión">${MOBILE_ICONS.close}</button>
          </header>
          <div class="mobile-occlusion-host" data-occlusion-host></div>
          <footer class="mobile-editor-actions">
            <button class="mobile-secondary" type="button" data-action="close-occlusion" data-i18n="Cancelar">Cancelar</button>
            <button class="mobile-primary" type="button" data-action="save-occlusion" data-save-occlusion data-i18n="Guardar">Guardar oclusión</button>
          </footer>
        </section>
      </div>

        </div>
      </div>

      <div class="mobile-vault-gate" data-vault-gate hidden>
        <section class="mobile-vault-gate-card" role="dialog" aria-modal="true" aria-labelledby="mobile-vault-gate-title">
          <span class="mobile-vault-gate-logo" aria-hidden="true">Sn</span>
          <h1 id="mobile-vault-gate-title">Elige tu bóveda</h1>
          <p data-vault-gate-message>Selecciona la carpeta donde están tus notas. Sin Notas recordará el permiso para las próximas veces.</p>
          <button class="mobile-primary" type="button" data-action="choose-vault">Elegir carpeta</button>
        </section>
      </div>

      <div class="mobile-toast" data-toast role="status" aria-live="polite"></div>
    `;

    this.refs = {
      card: requireElement(this.root, "[data-card]"),
      question: requireElement(this.root, "[data-question]"),
      answer: requireElement(this.root, "[data-answer]"),
      empty: requireElement(this.root, "[data-empty]"),
      emptyTitle: requireElement(this.root, "[data-empty-title]"),
      emptyDetail: requireElement(this.root, "[data-empty-detail]"),
      type: requireElement(this.root, "[data-card-type]"),
      source: requireElement(this.root, "[data-card-source]"),
      fsrs: requireElement(this.root, "[data-card-fsrs]"),
      leech: requireElement(this.root, "[data-card-leech]"),
      suspended: requireElement(this.root, "[data-card-suspended]"),
      parent: requireElement(this.root, "[data-parent]"),
      cardFontDecrease: requireElement(this.root, "[data-action='card-font-decrease']"),
      cardFontIncrease: requireElement(this.root, "[data-action='card-font-increase']"),
      cardFontValue: requireElement(this.root, "[data-card-font-size]"),
      counter: requireElement(this.root, "[data-counter]"),
      ribbons: requireElement(this.root, "[data-ribbons]"),
      progress: requireElement(this.root, ".mobile-progress"),
      reveal: requireElement(this.root, "[data-action='reveal']"),
      ratings: requireElement(this.root, "[data-ratings]"),
      edit: requireElement(this.root, "[data-action='edit']"),
      undoButton: requireElement(this.root, "[data-action='undo']"),
      redoButton: requireElement(this.root, "[data-action='redo']"),
      vaultName: requireElement(this.root, "[data-vault-name]"),
      vaultButton: requireElement(this.root, "[data-action='vault']"),
      refreshButton: requireElement(this.root, "[data-action='refresh']"),
      activeDeckName: requireElement(this.root, "[data-active-deck-name]"),
      pageSheet: requireElement(this.root, "[data-page-sheet]"),
      pageTitle: requireElement(this.root, "#mobile-page-title"),
      pageBlocks: requireElement(this.root, "[data-page-blocks]"),
      sectionChip: requireElement(this.root, ".mobile-section-chip"),
      sectionChipName: requireElement(this.root, "[data-section-chip-name]"),
      sectionChipStatus: requireElement(this.root, "[data-section-chip-status]"),
      sectionChipCycle: requireElement(this.root, "[data-action='cycle-task-status']"),
      sidebarCleanup: requireElement(this.root, "[data-sidebar-cleanup]"),
      reviewControls: requireElement(this.root, "[data-review-controls]"),
      decksBadge: requireElement(this.root, "[data-decks-badge]"),
      decksSheet: requireElement(this.root, "[data-decks-sheet]"),
      decksList: requireElement(this.root, "[data-decks-list]"),
      deckNameInput: requireElement(this.root, "[data-deck-name]"),
      deckNameError: requireElement(this.root, "[data-deck-name-error]"),
      notesTitle: requireElement(this.root, "[data-notes-title]"),
      applyNotesButton: requireElement(this.root, "[data-apply-notes]"),
      themeOptions: requireElement(this.root, "[data-theme-options]"),
      notesSheet: requireElement(this.root, "[data-notes-sheet]"),
      notesSearchInput: requireElement(this.root, "[data-notes-search]"),
      notesList: requireElement(this.root, "[data-notes-list]"),
      notesPagination: requireElement(this.root, "[data-notes-pagination]"),
      notesPrevButton: requireElement(this.root, "[data-action='notes-prev']"),
      notesNextButton: requireElement(this.root, "[data-action='notes-next']"),
      notesPageInfo: requireElement(this.root, "[data-notes-page-info]"),
      fsrsSheet: requireElement(this.root, "[data-fsrs-sheet]"),
      fsrsDeckSelect: requireElement(this.root, "[data-fsrs-deck-select]"),
      fsrsRetention: requireElement(this.root, "[data-fsrs-retention]"),
      fsrsRetentionValue: requireElement(this.root, "[data-fsrs-retention-value]"),
      fsrsMaximumInterval: requireElement(this.root, "[data-fsrs-maximum-interval]"),
      fsrsLearningSteps: requireElement(this.root, "[data-fsrs-learning-steps]"),
      fsrsRelearningSteps: requireElement(this.root, "[data-fsrs-relearning-steps]"),
      fsrsWeights: requireElement(this.root, "[data-fsrs-weights]"),
      fsrsStatus: requireElement(this.root, "[data-fsrs-status]"),
      fsrsRecalcAction: requireElement(this.root, "[data-fsrs-recalc-action]"),
      fsrsAnchorField: requireElement(this.root, "[data-fsrs-anchor-field]"),
      fsrsAnchor: requireElement(this.root, "[data-fsrs-anchor]"),
      fsrsRecalcStatus: requireElement(this.root, "[data-fsrs-recalc-status]"),
      fsrsRecalcButton: requireElement(this.root, "[data-action='apply-recalc']"),
      learningToggle: requireElement(this.root, "[data-action='toggle-learning']"),
      editor: requireElement(this.root, "[data-editor]"),
      questionField: requireElement(this.root, "[data-question-field]"),
      textField: requireElement(this.root, "[data-text-field]"),
      childrenField: requireElement(this.root, "[data-children-field]"),
      cardEditorRows: requireElement(this.root, "[data-card-edit-rows]"),
      questionInput: requireElement(this.root, "[data-edit-question]"),
      textInput: requireElement(this.root, "[data-edit-text]"),
      saveEditor: requireElement(this.root, "[data-save-editor]"),
      settingsSheet: requireElement(this.root, "[data-settings-sheet]"),
      sidebar: requireElement(this.root, "[data-sidebar]"),
      sidebarLayout: requireElement(this.root, "[data-sidebar-layout]"),
      sidebarScrim: requireElement(this.root, "[data-sidebar-scrim]"),
      brand: requireElement(this.root, "[data-action='menu']") as HTMLButtonElement,
      accentGrid: requireElement(this.root, "[data-accent-grid]"),
      fontSizeInput: requireElement(this.root, "[data-mobile-font-size]"),
      fontSizeValue: requireElement(this.root, "[data-mobile-font-size-value]"),
      occlusionEditor: requireElement(this.root, "[data-occlusion-editor]"),
      occlusionHost: requireElement(this.root, "[data-occlusion-host]"),
      saveOcclusion: requireElement(this.root, "[data-save-occlusion]"),
      updateSection: requireElement(this.root, "[data-update-section]"),
      updateBlock: requireElement(this.root, "[data-update-block]"),
      updateCurrentVersion: requireElement(this.root, "[data-update-current-version]"),
      updateAvailable: requireElement(this.root, "[data-update-available]"),
      updateNewVersion: requireElement(this.root, "[data-update-new-version]"),
      updateCheckButton: requireElement(this.root, "[data-action='check-updates']"),
      updateInstallButton: requireElement(this.root, "[data-update-install]"),
      updateProgress: requireElement(this.root, "[data-update-progress]"),
      updateProgressLabel: requireElement(this.root, "[data-update-progress-label]"),
      updateStatus: requireElement(this.root, "[data-update-status]"),
      updateNotesWrap: requireElement(this.root, "[data-update-notes]"),
      updateNotes: requireElement(this.root, "[data-update-notes-content]"),
      vaultGate: requireElement(this.root, "[data-vault-gate]"),
      vaultGateMessage: requireElement(this.root, "[data-vault-gate-message]"),
      toast: requireElement(this.root, "[data-toast]"),
    };
    this.buildRibbons();
    this.refreshDrawerTones();
  }

  public mount(): void {
    document.documentElement.dataset.appMode = "flashcards";
    document.body.classList.add("mobile-review-body");
    // `replaceChildren` eliminaría el splash del HTML inicial; conservarlo para
    // que cubra la carga inicial y se retire cuando la bóveda esté lista.
    const splash = document.getElementById("app-splash");
    document.body.replaceChildren(this.root);
    if (splash) document.body.appendChild(splash);
    const modules = readMobileModules();
    const gated: Record<string, boolean> = {
      "full-editor": modules.fullEditor,
      "switch-mode": modules.modeSwitch,
      documents: modules.documents,
      decks: modules.decks,
      fsrs: modules.fsrs,
      "check-updates": modules.updates,
      "install-update": modules.updates,
    };
    Object.entries(gated).forEach(([action, enabled]) => {
      if (enabled) return;
      this.root.querySelectorAll(`[data-action="${action}"], [data-mobile-module="${action}"]`).forEach((element) => {
        (element as HTMLElement).hidden = true;
      });
    });
    // Reaplica las insets nativas cuando el documento ya está montado: en
    // WebView < 140 el script de inicio puede correr antes de que Android
    // entregue los valores reales.
    installAndroidSafeArea(window as unknown as AndroidSafeAreaWindow);
    // Fallback de seguridad: ocultar splash tras 15 segundos si algo se cuelga
    const splashTimeout = window.setTimeout(() => {
      try {
        hideAppSplash();
      } catch {}
    }, 15000);
    this.applyTheme(this.readStoredTheme() ?? this.systemTheme(), false);
    this.applyAccent(this.readStoredAccent(), false);
    this.applyStoredFontSizes();
    // El motor FSRS usa los ajustes del mazo activo o, con «Todos», los globales.
    this.manager.setFSRSParameters(
      this.activeDeck() ? deckFSRSSettings(this.activeDeck()) : this.globalFSRSSettings
    );
    this.manager.setDailyLimits(deckDailyLimits(this.activeDeck()));
    this.learningMode = this.readStoredLearningMode();
    // El modo Aprendizaje debe incluir también las tarjetas que aún no vencen,
    // incluso si la app se abre con el interruptor ya activo.
    this.manager.setIncludeAllCards(this.learningMode);
    this.updateLearningSwitch();
    this.updateLanguageButtons();
    this.bindEvents();
    this.initUpdateSettings();
    void this.bootstrapVault().finally(() => {
      window.clearTimeout(splashTimeout);
    });
  }

  /**
   * En Android el primer arranque debe elegir una carpeta real mediante SAF.
   * Antes se abría siempre el directorio privado `files`, lo que impedía usar
   * una bóveda existente del usuario.
   */
  private async bootstrapVault(): Promise<void> {
    let rootPath = this.vault.getActiveRootPath();
    if (isAndroidRuntime()) {
      if (!rootPath) {
        try {
          rootPath = await invoke<string | null>("pick_vault_root");
        } catch (error) {
          console.error("No se pudo abrir el selector inicial de bóvedas:", error);
          rootPath = null;
        }
        if (!rootPath) {
          hideAppSplash();
          this.showVaultGate();
          return;
        }
      }
    }
    await this.loadAndApply(rootPath, undefined, true);
  }

  private showVaultGate(message?: string): void {
    if (message) this.refs.vaultGateMessage.textContent = translate(message);
    this.refs.vaultGate.hidden = false;
    this.setBusy(false);
  }

  private hideVaultGate(): void {
    this.refs.vaultGate.hidden = true;
  }

  private bindEvents(): void {
    this.root.addEventListener("click", (event) => {
      const target = (event.target as HTMLElement).closest<HTMLElement>("[data-action]");
      if (!target) return;
      const action = target.dataset.action;
      // Navegación y «Mostrar respuesta» siguen respondiendo durante la
      // persistencia (revelar no hace I/O ni cambia el estado del repaso).
      if (isReviewActionBlockedByBusy(action, this.busy)) return;
      if (action === "reveal") this.reveal();
      else if (action === "edit") this.openEditor();
      else if (action === "undo") {
        void this.undo();
      } else if (action === "redo") {
        void this.redo();
      } else if (action === "rate") {
        const rating = Number(target.dataset.rating) as FSRSRating;
        void this.rate(rating);
      } else if (action === "card-font-decrease") {
        this.nudgeCardTextSize(-0.1);
      } else if (action === "card-font-increase") {
        this.nudgeCardTextSize(0.1);
      } else if (action === "refresh") {
        this.closeSettings();
        void this.loadAndApply(this.vault.getActiveRootPath(), "Tarjetas actualizadas");
      } else if (action === "vault") {
        this.closeSettings();
        void this.pickVault();
      } else if (action === "choose-vault") {
        void this.pickVault();
      } else if (action === "menu") {
        // El logo abre y cierra Inicio: ya no hay botón «X».
        if (this.sidebarExpanded) this.closeSidebar();
        else this.openSidebar();
      } else if (action === "close-sidebar") {
        this.closeSidebar();
      } else if (action === "toggle-learning") {
        this.setLearningMode(!this.learningMode);
      } else if (action === "settings") {
        this.openSettings();
      } else if (action === "close-settings") {
        this.closeSettings();
      } else if (action === "fsrs") {
        this.closeSidebar();
        this.openFSRSSettings();
      } else if (action === "close-fsrs") {
        this.closeFSRSSettings();
      } else if (action === "save-fsrs") {
        this.saveFSRSSettings();
      } else if (action === "fsrs-defaults") {
        this.restoreFSRSDefaults();
      } else if (action === "clear-review-log") {
        void this.clearReviewLog();
      } else if (action === "detect-progress") {
        void this.detectProgressCorruption();
      } else if (action === "repair-progress") {
        void this.repairProgressCorruption();
      } else if (action === "apply-recalc") {
        void this.applyFlashcardMaintenance();
      } else if (action === "decks") {
        this.closeSidebar();
        this.openDecks();
      } else if (action === "close-decks") {
        this.closeDecks();
      } else if (action === "new-deck") {
        this.openNewDeckEditor();
      } else if (action === "close-notes") {
        this.closeNotes();
      } else if (action === "notes-all") {
        this.setAllNotesSelected(true);
      } else if (action === "notes-none") {
        this.setAllNotesSelected(false);
      } else if (action === "notes-prev") {
        if (this.notesCurrentPage > 1) {
          this.notesCurrentPage--;
          this.renderNotesList({ resetScroll: true });
        }
      } else if (action === "notes-next") {
        if (this.notesCurrentPage < this.notesTotalPages) {
          this.notesCurrentPage++;
          this.renderNotesList({ resetScroll: true });
        }
      } else if (action === "apply-notes") {
        void this.saveDeckFromEditor();
      } else if (action === "set-theme") {
        const option = target.dataset.themeOption;
        if (option === "light" || option === "dark") {
          this.applyTheme(option);
          this.showToast(option === "light" ? "Tema claro activado" : "Tema oscuro activado");
        }
      } else if (action === "theme-prev" || action === "theme-next") {
        this.cycleOption("[data-theme-option]", action === "theme-next" ? 1 : -1);
      } else if (action === "close-editor") {
        this.closeEditor();
      } else if (action === "save-editor") {
        void this.saveEditor();
      } else if (action === "close-page") {
        this.closePageEditor();
      } else if (action === "reload-app") {
        this.closeSettings();
        this.closeSidebar();
        window.location.reload();
        return;
      } else if (action === "check-updates") {
        void checkForUpdates();
      } else if (action === "install-update") {
        void installAvailableUpdate();
      } else if (action === "set-lang") {
        const lang = target.dataset.lang;
        if (lang === "auto" || lang === "es" || lang === "en" || lang === "zh" || lang === "ko" || lang === "hi") {
          setLanguagePreference(lang as LanguagePreference);
          this.updateLanguageButtons();
        }
      } else if (action === "accent-prev" || action === "accent-next") {
        this.cycleOption("[data-accent-option]", action === "accent-next" ? 1 : -1);
      } else if (action === "set-accent") {
        const accent = target.dataset.accentOption;
        if (isAccentColor(accent)) {
          this.applyAccent(accent);
          const label = ACCENT_COLORS.find((option) => option.id === accent)?.label || accent;
          this.showToast(`Color de acento: ${label}`);
        }
      } else if (action === "close-occlusion") {
        this.closeOcclusionEditor();
      } else if (action === "save-occlusion") {
        void this.saveOcclusionEditor();
      }
    });

    this.root.querySelectorAll<HTMLElement>("[data-section]").forEach((button) => {
      button.addEventListener("click", () => this.openSidebarSection(button.dataset.section || "review"));
    });
    // Estado inicial del resaltado en la sidebar.
    this.syncSidebarActive(this.currentSection);
    this.refs.sectionChipCycle.addEventListener("click", () => this.cycleTaskStatus());
    this.root.querySelectorAll<HTMLButtonElement>("[data-clean-completed]").forEach((button) => {
      button.addEventListener("click", () => {
        void this.cleanCompletedTasks(Number(button.dataset.cleanCompleted) as 7 | 30);
      });
    });
    this.refs.editor.addEventListener("click", (event) => {
      if (event.target === this.refs.editor) this.closeEditor();
    });
    [this.refs.questionInput, this.refs.textInput].forEach((field) => {
      field.addEventListener("input", () => this.autoGrowEditorFields());
    });
    this.refs.pageSheet.addEventListener("click", (event) => {
      if (event.target === this.refs.pageSheet) this.closePageEditor();
    });
    this.refs.settingsSheet.addEventListener("click", (event) => {
      if (event.target === this.refs.settingsSheet) this.closeSettings();
    });
    this.refs.sidebarScrim.addEventListener("click", (event) => {
      if (event.target === this.refs.sidebarScrim) this.closeSidebar();
    });
    // Botón de atrás (hardware/gesto/navegador) oculta la sidebar abierta.
    window.addEventListener("popstate", () => {
      if (this.sidebarExpanded) this.closeSidebar(true);
    });
    this.refs.notesSheet.addEventListener("click", (event) => {
      if (event.target === this.refs.notesSheet) this.closeNotes();
    });
    this.refs.fsrsSheet.addEventListener("click", (event) => {
      if (event.target === this.refs.fsrsSheet) this.closeFSRSSettings();
    });
    migrateSelect(this.refs.fsrsDeckSelect);
    migrateSelect(this.refs.fsrsRecalcAction);
    migrateSelect(this.refs.fsrsAnchor);
    this.refs.fsrsRecalcAction.addEventListener("change", () => {
      this.updateFSRSRecalcControls();
    });
    this.refs.fsrsDeckSelect.addEventListener("change", () => {
      // No reconstruir el selector aquí: eso lo devolvería al mazo activo y
      // impediría elegir otro. Solo se refrescan los campos del mazo elegido.
      this.refreshFSRSFields();
    });
    this.refs.decksSheet.addEventListener("click", (event) => {
      if (event.target === this.refs.decksSheet) this.closeDecks();
    });
    this.refs.decksList.addEventListener("click", (event) => {
      const target = (event.target as HTMLElement).closest<HTMLElement>("[data-deck-action]");
      if (!target || this.busy) return;
      const deckId = target.dataset.deckId ?? null;
      const action = target.dataset.deckAction;
      if (action === "activate") void this.activateDeck(deckId);
      else if (action === "edit" && deckId) this.openDeckEditor(deckId);
      else if (action === "delete" && deckId) void this.deleteDeck(deckId);
    });
    this.refs.deckNameInput.addEventListener("input", () => {
      this.deckNameTouched = true;
      this.validateDeckEditorName();
    });
    this.refs.fontSizeInput.addEventListener("input", () => {
      const size = writeFontSize("ui", Number(this.refs.fontSizeInput.value));
      this.applyStoredFontSizes();
      this.refs.fontSizeValue.value = `${size} px`;
    });
    this.refs.fsrsRetention.addEventListener("input", () => {
      this.refs.fsrsRetentionValue.value = `${Math.round(
        this.refs.fsrsRetention.valueAsNumber * 100
      )}%`;
    });
    this.refs.occlusionEditor.addEventListener("click", (event) => {
      if (event.target === this.refs.occlusionEditor) this.closeOcclusionEditor();
    });
    this.refs.notesSearchInput.addEventListener("input", () => {
      this.notesSearch = this.refs.notesSearchInput.value;
      // La búsqueda redefine la lista visible: volver a la primera página.
      this.notesCurrentPage = 1;
      this.renderNotesList({ resetScroll: true });
    });

    document.addEventListener("keydown", (event) => {
      if (!this.refs.occlusionEditor.hidden) {
        if (event.key === "Escape") this.closeOcclusionEditor();
        return;
      }
      if (this.sidebarExpanded && this.isSidebarOverlay()) {
        if (event.key === "Escape") this.closeSidebar();
        return;
      }
      if (event.key === "Escape" && this.root.classList.contains("has-section")) {
        if (this.currentSection === "settings") this.closeSettings();
        else if (this.currentSection === "retention") this.closeFSRSSettings();
        else if (this.currentSection === "decks") this.closeDecks();
        else this.closeSidebarSection();
        return;
      }
      if (!this.refs.settingsSheet.hidden) {
        if (event.key === "Escape") this.closeSettings();
        return;
      }
      if (!this.refs.fsrsSheet.hidden) {
        if (event.key === "Escape") this.closeFSRSSettings();
        return;
      }
      if (!this.refs.decksSheet.hidden) {
        if (event.key === "Escape") this.closeDecks();
        return;
      }
      if (!this.refs.notesSheet.hidden) {
        if (event.key === "Escape") this.closeNotes();
        return;
      }
      if (!this.refs.editor.hidden) {
        if (event.key === "Escape") this.closeEditor();
        return;
      }
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.matches("input, textarea, select") || target.isContentEditable)
      ) {
        return;
      }
      if (event.repeat) return;

      if (event.key === " " || event.key === "Enter") {
        if (!this.manager.isRevealed() && this.manager.getCurrentCard()) {
          event.preventDefault();
          this.reveal();
        }
        return;
      }
      if (this.manager.isRevealed()) {
        if (["1", "2", "3", "4"].includes(event.key)) {
          event.preventDefault();
          void this.rate(Number(event.key) as FSRSRating);
        } else if (event.key.toLowerCase() === "e") {
          event.preventDefault();
          this.openEditor();
        }
      }
    });

    this.pomodoroStore.subscribe(() => this.updatePomodoroUI());
    window.addEventListener("focus", () => {
      void this.syncFromDiskIfIdle();
      void this.pomodoroStore.loadPomodoro(true).then(() => this.updatePomodoroUI()).catch(() => undefined);
    });
    window.addEventListener("vault-operation-error", (event) => {
      const message = (event as CustomEvent<string>).detail;
      if (message) this.showToast(message);
    });
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) {
        void this.syncFromDiskIfIdle();
        void this.pomodoroStore.loadPomodoro(true).then(() => this.updatePomodoroUI()).catch(() => undefined);
      }
    });
  }

  private async loadAndApply(
    rootPath: string | null | undefined,
    successMessage?: string,
    initial = false
  ): Promise<void> {
    this.clearDueRecheck();
    this.setBusy(true);
    try {
      const previousRoot = this.vault.getActiveRootPath();
      const activeCard = this.manager.getCurrentCard();
      const activeCardId = activeCard?.id || null;
      const wasRevealed = this.manager.isRevealed();
      const snapshot = await this.loadVault(rootPath);
      await this.reviewProgress.load(snapshot.rootPath !== previousRoot);
      const applied = await this.applySnapshot(
        snapshot,
        activeCardId ? { cardId: activeCardId, revealed: wasRevealed } : undefined
      );
      if (!applied) return;
      this.render();
      if (successMessage) this.showToast(successMessage);
    } catch (error) {
      console.error("No se pudo cargar la bóveda de repaso:", error);
      if (initial) {
        if (isAndroidRuntime()) {
          this.showVaultGate(
            "No se pudo abrir la bóveda guardada. Elige la carpeta de nuevo para renovar el permiso."
          );
        } else {
          this.showEmpty(
            "No se pudo abrir la bóveda",
            "Comprueba los permisos de la carpeta e inténtalo de nuevo."
          );
        }
      }
      this.showToast(`No se pudo cargar la bóveda: ${errorMessage(error)}`);
    } finally {
      // La primera carga ya terminó (con éxito o error): retirar el splash.
      if (initial) hideAppSplash();
      this.setBusy(false);
    }
  }

  /**
   * Sincronización silenciosa al volver a la app. No se ejecuta con un
   * diálogo abierto, para no perder lo que el usuario está editando.
   */
  private async syncFromDiskIfIdle(): Promise<void> {
    if (
      !isTauri() ||
      document.hidden ||
      this.busy ||
      this.historyActionInFlight ||
      this.diskSyncInFlight ||
      this.vault.hasPendingWork()
    ) {
      return;
    }
    if (
      !this.refs.editor.hidden ||
      !this.refs.pageSheet.hidden ||
      !this.refs.occlusionEditor.hidden ||
      !this.refs.notesSheet.hidden ||
      !this.refs.decksSheet.hidden ||
      !this.refs.fsrsSheet.hidden ||
      !this.refs.settingsSheet.hidden ||
      !this.refs.sidebarScrim.hidden
    ) {
      return;
    }
    if (Date.now() - this.lastDiskSyncAt < 1800) return;

    this.diskSyncInFlight = true;
    // Bloquea repasos/ediciones mientras se reemplaza la bóveda: de lo
    // contrario una tarjeta calificada a medias podría guardarse sobre la
    // versión antigua y pisar los cambios que acaban de llegar del escritorio.
    this.setBusy(true);
    try {
      await this.vault.flushPendingFileOperations();
      const snapshot = await this.loadVault(this.vault.getActiveRootPath());
      this.lastDiskSyncAt = Date.now();
      if (JSON.stringify(snapshot.pages) === JSON.stringify(this.pages)) {
        // Las notas no cambiaron, pero otro equipo pudo editar los mazos.
        await this.refreshDecksFromDisk();
        // No saltar reset si hay appended/repetidas o timer pendiente.
        this.clearDueRecheck();
        this.manager.resetReviewQueue("new-first");
        this.render();
        return;
      }

      await this.reviewProgress.load(true);
      this.clearDueRecheck();
      // Una sola reconstrucción: applySnapshot + reset; no `refreshCard` extra.
      const applied = await this.applySnapshot(snapshot);
      if (!applied) return;
      this.manager.resetReviewQueue("new-first");
      this.render();
      this.showToast(translate("Bóveda actualizada con los últimos cambios."));
    } catch (error) {
      console.warn("No se pudo sincronizar la bóveda móvil desde disco:", error);
    } finally {
      this.diskSyncInFlight = false;
      this.setBusy(false);
    }
  }

  private async loadVault(rootPath: string | null | undefined): Promise<VaultSnapshot> {
    if (!isTauri()) {
      // En web las notas semilla ya viven en el VaultStore; solo falta su imagen.
      if (this.vault.getPages().some((page) => page.id === "p-flashcards")) {
        await ensureMobileSeedImage(false);
      }
      return {
        rootPath: "local",
        vaultName: "Vault local",
        pages: clonePages(this.vault.getPages()),
      };
    }

    const requested = rootPath === undefined ? this.vault.getActiveRootPath() : rootPath;
    const snapshot = await invoke<VaultSnapshot>("load_vault", { rootPath: requested ?? null });

    // Primera ejecución de la APK: el vault interno está vacío. Se siembran las
    // notas de ejemplo para que el repaso tenga tarjetas y el usuario pueda
    // probar FSRS, cloze y oclusiones sin depender del escritorio.
    if (snapshot.pages.length === 0 && !requested) {
      const seeded = clonePages(localizedSeedPages(currentLanguage()));
      const root = snapshot.rootPath.replace(/[\\/]+$/, "");
      seeded.forEach((page) => {
        if (!page.path.startsWith(snapshot.rootPath)) {
          page.path = `${root}/${page.path.replace(/^[\\/]+/, "")}`;
        }
      });
      this.vault.replaceVault(seeded, snapshot.rootPath, snapshot.vaultName);
      await Promise.all(seeded.map((page) => this.vault.savePage(page, true)));
      await ensureMobileSeedImage(isSafVaultRoot(snapshot.rootPath));
      return { ...snapshot, pages: seeded };
    }

    return snapshot;
  }

  private async applySnapshot(
    snapshot: VaultSnapshot,
    preserve?: { cardId: string; revealed: boolean }
  ): Promise<boolean> {
    // Mobile parity: descartar resultados obsoletos si hay snapshot más nuevo/sync.
    const scanSeq = ++this.mobileScanSeq;
    const isStale = (): boolean => scanSeq !== this.mobileScanSeq;
    // applySnapshot siempre limpia recheck; callers pueden repetir sin daño.
    this.clearDueRecheck();
    this.hideVaultGate();
    this.pages = snapshot.pages;
    this.vault.replaceVault(snapshot.pages, snapshot.rootPath, snapshot.vaultName);
    await purgeLegacyReviewLogsOnce({
      rootPath: snapshot.rootPath,
      pages: this.vault.getPages(),
      savePage: (page) => this.vault.savePage(page, true),
      tauri: isTauri(),
    });
    this.history.clearAll();
    this.historySeeded.clear();
    // Los mazos viven en la bóveda: cargarlos antes de aplicar el filtro. Si es
    // el primer arranque tras actualizar, la selección antigua se migra a un
    // mazo "Selección anterior" y queda activa.
    await this.loadDecksForVault(snapshot.rootPath, this.readStoredPageFilter());
    const deck = this.activeDeck();
    // Resolver contra las páginas recién cargadas, no contra las tarjetas del
    // manager (todavía pertenecen a la bóveda anterior).
    this.manager.setPageFilter(
      deck
        ? resolveFlashcardDeckPageTitles(
            deck,
            this.pages.map((page) => page.title)
          )
        : null
    );
    if (isStale()) return false;
    const cardsFromIndex = await loadFlashcardsFromIndex(
      this.vault,
      this.manager,
      this.manager.getPageFilter() ?? [],
      "new-first",
      preserve,
      () => !isStale()
    );
    if (isStale()) return false; // no `scanVault` fallback obsoleto ni `setDetectedCards` viejo
    if (!cardsFromIndex) {
      if (import.meta.env.DEV) console.info("[chasqui] Mobile: índice vacío, fallback a scanVault");
      this.manager.scanVault(this.pages, "new-first", preserve);
    } else if (import.meta.env.DEV) {
      console.info(`[chasqui] Mobile: ${cardsFromIndex.length} tarjetas desde índice`);
    }
    this.reconcilePageFilter();
    this.writeStoredPageFilter(this.manager.getPageFilter());
    this.refs.vaultName.textContent = snapshot.vaultName;
    this.refs.vaultButton.title = snapshot.rootPath;
    this.refs.vaultButton.setAttribute("aria-label", `Bóveda actual: ${snapshot.vaultName}`);
    this.updateFilterIndicator();
    this.updateHistoryButtons();
    if (snapshot.skipped && snapshot.skipped.length > 0) {
      this.showToast(`Se omitieron ${snapshot.skipped.length} notas (errores de lectura/permisos/tamaño).`);
    }
    return true;
  }

  private readStoredPageFilter(): string[] | null {
    try {
      const stored = localStorage.getItem(FLASHCARD_PAGES_STORAGE_KEY);
      if (!stored) return null;
      const parsed: unknown = JSON.parse(stored);
      if (!Array.isArray(parsed)) return null;
      return parsed.filter((value): value is string => typeof value === "string");
    } catch {
      return null;
    }
  }

  private writeStoredPageFilter(filter: string[] | null): void {
    try {
      localStorage.setItem(FLASHCARD_PAGES_STORAGE_KEY, JSON.stringify(filter));
    } catch {
      // El filtro sigue activo aunque el WebView no permita persistirlo.
    }
  }

  /** Descarta del filtro notas que ya no existen o no tienen tarjetas, y
   * resuelve alias de separador (`::`) al título exacto que hay en la bóveda. */
  private reconcilePageFilter(): void {
    const pages = this.manager.getPagesWithCards();
    const deck = this.activeDeck();
    if (deck) {
      // Un mazo vacío significa "ninguna nota", nunca "todas".
      const current = this.manager.getPageFilter() ?? [];
      const resolved = resolveFlashcardDeckPageTitles(deck, pages);
      if (sameStringArray(current, resolved)) return;
      this.clearDueRecheck();
      this.manager.setPageFilter(resolved);
      this.manager.scanVault(this.pages, "new-first");
      this.writeStoredPageFilter(resolved);
      return;
    }

    const current = this.manager.getPageFilter();
    if (current === null) return;
    const pageByNormalizedTitle = new Map(
      pages.map((title) => [normalizeDeckTitle(title).toLowerCase(), title])
    );
    const valid = [
      ...new Set(
        current
          .map((title) =>
            pageByNormalizedTitle.get(normalizeDeckTitle(title).toLowerCase())
          )
          .filter((title): title is string => Boolean(title))
      ),
    ];
    if (sameStringArray(current, valid)) return;
    const next = current.length > 0 && valid.length === 0 ? null : valid;
    this.clearDueRecheck();
    this.manager.setPageFilter(next);
    this.manager.scanVault(this.pages, "new-first");
    this.writeStoredPageFilter(next);
  }

  private updateFilterIndicator(): void {
    this.updateDeckIndicators();
  }

  /* ==================== MAZOS: CARGA Y FILTRO ==================== */

  private activeDeck(): FlashcardDeck | null {
    return findFlashcardDeck(this.deckFile, this.activeDeckId);
  }

  /** Notas del mazo resueltas contra las notas que existen en este momento. */
  private deckPages(deck: FlashcardDeck): string[] {
    const available = this.manager.getPagesWithCards();
    return available.length > 0
      ? resolveFlashcardDeckPageTitles(deck, available)
      : deck.pageTitles;
  }

  private async loadDecksForVault(
    rootPath: string | null,
    legacyFilter: readonly string[] | null
  ): Promise<void> {
    const token = ++this.deckLoadToken;
    try {
      const loaded = await this.deckRepository.loadWithMigration(rootPath, legacyFilter);
      if (token !== this.deckLoadToken) return;
      this.deckFile = loaded.file;
      this.activeDeckId = loaded.activeDeckId;
    } catch (error) {
      if (token !== this.deckLoadToken) return;
      console.warn("No se pudieron cargar los mazos de repaso:", error);
      this.deckFile = emptyFlashcardDeckFile();
      this.activeDeckId = null;
    }
  }

  /** Recarga los mazos de disco (por ejemplo al abrir la hoja o volver a la app). */
  private async refreshDecksFromDisk(): Promise<void> {
    const token = ++this.deckLoadToken;
    const previousActive = this.activeDeckId;
    const previousFile = JSON.stringify(this.deckFile);
    try {
      const loaded = await this.deckRepository.loadWithMigration(
        this.vault.getActiveRootPath(),
        this.readStoredPageFilter()
      );
      if (token !== this.deckLoadToken) return;
      this.deckFile = loaded.file;
      this.activeDeckId = loaded.activeDeckId;
      if (
        loaded.activeDeckId !== previousActive ||
        JSON.stringify(loaded.file) !== previousFile
      ) {
        this.applyActiveDeckFilter();
        this.render();
      }
      this.renderDecksList();
      this.updateDeckIndicators();
    } catch (error) {
      console.warn("No se pudieron actualizar los mazos:", error);
    }
  }

  /**
   * Aplica al repaso el mazo activo (o todas las notas si no hay mazo).
   * Mantiene `sinnotas-flashcard-pages` sincronizado por compatibilidad.
   */
  private applyActiveDeckFilter(): void {
    const deck = this.activeDeck();
    const filter = deck ? this.deckPages(deck) : null;
    this.clearDueRecheck();
    this.manager.setPageFilter(filter);
    // El motor del repaso usa los ajustes del mazo activo; sin mazo → los globales.
    this.manager.setFSRSParameters(
      deck ? deckFSRSSettings(deck) : this.globalFSRSSettings
    );
    this.manager.setDailyLimits(deckDailyLimits(deck));
    // Filtro global de notas (lista blanca/negra) configurado en Ajustes.
    const pageScope = readPageScopeSettings();
    this.manager.setExcludedPages(pageScope.scope === "all" ? null : pageScope.excluded);
    this.manager.setIncludedPages(
      pageScope.scope === "whitelist" ? pageScope.included : null
    );
    this.manager.scanVault(this.pages, "new-first");
    this.writeStoredPageFilter(filter);
    this.reconcilePageFilter();
    this.updateFilterIndicator();
    this.updateDeckIndicators();
  }

  private async activateDeck(deckId: string | null): Promise<void> {
    if (deckId !== null && !findFlashcardDeck(this.deckFile, deckId)) return;
    this.activeDeckId = deckId;
    this.deckRepository.setActiveDeckId(this.vault.getActiveRootPath(), deckId);
    this.applyActiveDeckFilter();
    this.renderDecksList();
    this.render();
    this.showToast(
      deckId ? `Repasando «${this.activeDeck()?.name ?? "mazo"}»` : "Repasando todas las notas"
    );
  }

  /* ==================== MAZOS: HOJA DE GESTIÓN ==================== */

  private openDecks(): void {
    if (this.busy) return;
    this.pendingDeckDeleteId = null;
    this.renderDecksList();
    this.mountSheetInSection(this.refs.decksSheet, "Mazos", "decks");
    void this.refreshDecksFromDisk();
  }

  private closeDecks(): void {
    this.pendingDeckDeleteId = null;
    this.unmountSheetFromSection(this.refs.decksSheet);
  }

  private deckStatsLabel(stats: FlashcardPageStats): string {
    if (stats.total === 0) return translate("Sin tarjetas");
    const cards = translate(stats.total === 1 ? "tarjeta" : "tarjetas");
    const pending = translate(stats.due === 1 ? "pendiente" : "pendientes");
    return `${stats.total} ${cards} · ${stats.due} ${pending}`;
  }

  private allDeckStats(statsByPage: ReadonlyMap<string, FlashcardPageStats>): FlashcardPageStats {
    return FlashcardsManager.sumAllCardStats(statsByPage);
  }

  private createDeckCard(
    deck: FlashcardDeck | null,
    stats: FlashcardPageStats,
    active: boolean
  ): HTMLElement {
    const name = deck?.name ?? "Todos";
    const card = document.createElement("div");
    card.className = "mobile-deck-card";
    card.classList.toggle("is-active", active);
    card.setAttribute("role", "listitem");

    const main = document.createElement("button");
    main.type = "button";
    main.className = "mobile-deck-card-main";
    main.dataset.deckAction = "activate";
    if (deck) main.dataset.deckId = deck.id;
    main.setAttribute(
      "aria-label",
      active ? `${name}, mazo activo` : `Activar el mazo ${name}`
    );

    const title = document.createElement("span");
    title.className = "mobile-deck-card-title";
    const titleText = document.createElement("span");
    titleText.textContent = name;
    title.appendChild(titleText);
    if (active) {
      const badge = document.createElement("span");
      badge.className = "mobile-deck-card-badge";
      badge.textContent = translate("ACTIVO");
      title.appendChild(badge);
    }
    main.appendChild(title);

    const detail = document.createElement("small");
    detail.className = "mobile-deck-card-stats";
    detail.textContent = this.deckStatsLabel(stats);
    main.appendChild(detail);
    card.appendChild(main);

    if (deck) {
      const actions = document.createElement("div");
      actions.className = "mobile-deck-card-actions";

      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "mobile-deck-card-action";
      edit.dataset.deckAction = "edit";
      edit.dataset.deckId = deck.id;
      edit.textContent = translate("Editar");
      actions.appendChild(edit);

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "mobile-deck-card-action is-danger";
      remove.dataset.deckAction = "delete";
      remove.dataset.deckId = deck.id;
      remove.textContent =
        this.pendingDeckDeleteId === deck.id
          ? translate("Confirmar")
          : translate("Eliminar");
      actions.appendChild(remove);

      card.appendChild(actions);
    }

    return card;
  }

  private renderDecksList(): void {
    const statsByPage = this.manager.getCardStatsByPage();
    const available = this.manager.getPagesWithCards();
    const decks = [...this.deckFile.decks].sort((left, right) =>
      left.name.localeCompare(right.name, "es", { sensitivity: "base" })
    );

    this.refs.decksList.replaceChildren();
    this.refs.decksList.appendChild(
      this.createDeckCard(null, this.allDeckStats(statsByPage), this.activeDeckId === null)
    );
    for (const deck of decks) {
      this.refs.decksList.appendChild(
        this.createDeckCard(
          deck,
          FlashcardsManager.sumCardStats(
            available.length > 0
              ? resolveFlashcardDeckPageTitles(deck, available)
              : deck.pageTitles,
            statsByPage
          ),
          this.activeDeckId === deck.id
        )
      );
    }

    if (decks.length === 0) {
      const empty = document.createElement("p");
      empty.className = "mobile-notes-empty";
      empty.textContent = translate(
        "Todavía no hay mazos personalizados. Crea uno con “+ Nuevo mazo”."
      );
      this.refs.decksList.appendChild(empty);
    }
  }

  /* ==================== MAZOS: EDITOR DE NOTAS ==================== */

  private openDeckEditor(deckId: string): void {
    const deck = findFlashcardDeck(this.deckFile, deckId);
    if (!deck) return;
    const pages = this.manager.getPagesWithCards();
    const selectedKeys = new Set(
      deck.pageTitles.map((title) => normalizeDeckTitle(title).toLowerCase())
    );
    this.notesDraft = new Map(
      pages.map((title) => [
        title,
        selectedKeys.has(normalizeDeckTitle(title).toLowerCase()),
      ])
    );
    this.deckEditorId = deck.id;
    this.deckEditorIsNew = false;
    this.deckNameTouched = true;
    this.notesSearch = "";
    this.notesCurrentPage = 1;
    this.refs.notesSearchInput.value = "";
    this.refs.notesTitle.textContent = translate("Editar mazo");
    this.refs.deckNameInput.value = deck.name;
    this.refs.deckNameError.textContent = "";
    this.refs.applyNotesButton.textContent = translate("Guardar mazo");
    this.renderNotesList({ resetScroll: true });
    this.validateDeckEditorName();
    this.unmountSheetFromSection(this.refs.decksSheet);
    this.refs.notesSheet.hidden = false;
    this.syncOverlayState();
  }

  private openNewDeckEditor(): void {
    const pages = this.manager.getPagesWithCards();
    this.notesDraft = new Map(pages.map((title) => [title, true]));
    this.deckEditorId = null;
    this.deckEditorIsNew = true;
    this.deckNameTouched = false;
    this.notesSearch = "";
    this.notesCurrentPage = 1;
    this.refs.notesSearchInput.value = "";
    this.refs.notesTitle.textContent = translate("Nuevo mazo");
    this.refs.deckNameInput.value = "";
    this.refs.deckNameError.textContent = "";
    this.refs.applyNotesButton.textContent = translate("Crear mazo");
    this.renderNotesList({ resetScroll: true });
    this.validateDeckEditorName();
    this.unmountSheetFromSection(this.refs.decksSheet);
    this.refs.notesSheet.hidden = false;
    this.syncOverlayState();
  }

  private validateDeckEditorName(): string | null {
    const name = normalizeFlashcardDeckName(this.refs.deckNameInput.value);
    const error = validateFlashcardDeckName(
      name,
      this.deckFile.decks,
      this.deckEditorIsNew ? undefined : this.deckEditorId ?? undefined
    );
    const pristineNewName =
      this.deckEditorIsNew && !this.deckNameTouched && !name;
    this.refs.deckNameError.textContent =
      error && !pristineNewName ? translate(error) : "";
    this.refs.applyNotesButton.disabled = Boolean(error);
    return error;
  }

  private closeNotes(): void {
    // Invalida los lotes de render pendientes si se cierra a mitad de página.
    this.notesRenderToken++;
    // Si el cierre viene del editor de mazos, volver a la sección de Mazos
    // (antes caía en Repaso porque la sección se había desmontado).
    const wasDeckEditor = this.deckEditorIsNew || this.deckEditorId !== null;
    this.deckEditorId = null;
    this.deckEditorIsNew = false;
    this.refs.notesSheet.hidden = true;
    this.syncOverlayState();
    if (wasDeckEditor) this.openDecks();
  }

  private async saveDeckFromEditor(): Promise<void> {
    if (this.busy || this.refs.notesSheet.hidden) return;
    const name = normalizeFlashcardDeckName(this.refs.deckNameInput.value);
    this.deckNameTouched = true;
    const error = this.validateDeckEditorName();
    if (error) {
      this.refs.deckNameError.textContent = translate(error);
      return;
    }

    const pages = this.manager.getPagesWithCards();
    const selected = pages.filter((title) => this.notesDraft.get(title) ?? false);
    const previousDeck = this.deckEditorIsNew
      ? null
      : findFlashcardDeck(this.deckFile, this.deckEditorId);
    const existingTitles = this.pages.map((page) => page.title);
    // Conservar notas del mazo que siguen existiendo pero no aparecen en el
    // editor porque ahora no tienen tarjetas.
    const pageTitles = previousDeck
      ? mergeFlashcardDeckSelection(
          selected,
          resolveFlashcardDeckPageTitles(previousDeck, existingTitles),
          existingTitles,
          pages
        )
      : selected;
    const previousFile = this.deckFile;
    let target: FlashcardDeck;
    if (this.deckEditorIsNew) {
      const added = addFlashcardDeck(this.deckFile, name, pageTitles);
      this.deckFile = added.file;
      target = added.deck;
    } else if (this.deckEditorId) {
      this.deckFile = updateFlashcardDeck(this.deckFile, this.deckEditorId, {
        name,
        pageTitles,
      });
      target =
        findFlashcardDeck(this.deckFile, this.deckEditorId) ??
        this.deckFile.decks[this.deckFile.decks.length - 1];
    } else {
      return;
    }

    try {
      this.deckFile = await this.deckRepository.save(
        this.vault.getActiveRootPath(),
        this.deckFile
      );
    } catch (saveError) {
      this.deckFile = previousFile;
      this.showToast(
        saveError instanceof Error
          ? saveError.message
          : "No se pudo guardar el mazo."
      );
      return;
    }

    const saved =
      findFlashcardDeck(this.deckFile, target.id) ??
      this.deckFile.decks.find(
        (deck) => normalizeDeckTitle(deck.name).toLowerCase() === normalizeDeckTitle(name).toLowerCase()
      );
    if (!saved) {
      this.showToast(translate("No se pudo guardar el mazo."));
      return;
    }

    // Guardar un mazo lo deja activo: es la forma más directa de repasarlo.
    this.activeDeckId = saved.id;
    this.deckRepository.setActiveDeckId(this.vault.getActiveRootPath(), saved.id);
    this.applyActiveDeckFilter();
    this.deckEditorId = saved.id;
    this.deckEditorIsNew = false;
    this.closeNotes();
    this.render();
    this.showToast(`Mazo «${saved.name}» guardado`);
  }

  private async deleteDeck(deckId: string): Promise<void> {
    const deck = findFlashcardDeck(this.deckFile, deckId);
    if (!deck) return;
    if (this.pendingDeckDeleteId !== deckId) {
      this.pendingDeckDeleteId = deckId;
      this.renderDecksList();
      this.showToast(translate("Pulsa «Confirmar» para eliminar el mazo."));
      return;
    }
    this.pendingDeckDeleteId = null;

    const previousFile = this.deckFile;
    const wasActive = this.activeDeckId === deckId;
    this.deckFile = deleteFlashcardDeck(this.deckFile, deckId);
    if (wasActive) {
      this.activeDeckId = null;
      this.deckRepository.setActiveDeckId(this.vault.getActiveRootPath(), null);
    }
    try {
      this.deckFile = await this.deckRepository.save(
        this.vault.getActiveRootPath(),
        this.deckFile
      );
    } catch (saveError) {
      this.deckFile = previousFile;
      if (wasActive) {
        this.activeDeckId = deckId;
        this.deckRepository.setActiveDeckId(this.vault.getActiveRootPath(), deckId);
      }
      this.renderDecksList();
      this.showToast(
        saveError instanceof Error
          ? saveError.message
          : "No se pudo eliminar el mazo."
      );
      return;
    }

    if (wasActive) {
      this.applyActiveDeckFilter();
      this.render();
    }
    this.renderDecksList();
    this.updateDeckIndicators();
    this.showToast(`Mazo «${deck.name}» eliminado`);
  }

  private setAllNotesSelected(selected: boolean): void {
    this.manager.getPagesWithCards().forEach((title) => {
      this.notesDraft.set(title, selected);
    });
    this.renderNotesList();
  }

  /** Marca un mazo completo, incluidos todos sus mazos y notas hijas. */
  private setDeckSelected(node: DeckNode, selected: boolean): void {
    for (const title of collectDeckPageTitles(node)) {
      this.notesDraft.set(title, selected);
    }
    this.renderNotesList();
  }

  private renderNotesList(options: { resetScroll?: boolean } = {}): void {
    // Cada render invalida los lotes del anterior. Con cientos de notas, añadir
    // todas las filas de golpe bloqueaba el WebView y el modal parecía colapsar.
    const renderToken = ++this.notesRenderToken;
    const previousScroll = this.refs.notesList.scrollTop;
    const pages = this.manager.getPagesWithCards();

    const tree = buildDeckTree(pages, {
      cardCount: (title) => this.manager.getCardCountForPage(title),
    });
    const search = searchDeckTree(tree, this.notesSearch);
    const visibleRoots = visibleDeckRoots(tree, search);

    // Se pagina por mazos raíz completos; al expandir uno, sus hijos bajan con
    // él y nunca quedan separados entre dos páginas.
    const page = paginateNotes(visibleRoots, this.notesCurrentPage);
    this.notesCurrentPage = page.currentPage;
    this.notesTotalPages = page.totalPages;

    this.refs.notesPagination.hidden = page.totalPages <= 1;
    this.refs.notesPrevButton.disabled = page.currentPage <= 1;
    this.refs.notesNextButton.disabled = page.currentPage >= page.totalPages;
    this.refs.notesPageInfo.textContent = `Página ${page.currentPage} de ${page.totalPages}`;

    this.refs.notesList.replaceChildren();
    if (options.resetScroll) this.refs.notesList.scrollTop = 0;
    if (pages.length === 0) {
      this.refs.notesPagination.hidden = true;
      const empty = document.createElement("p");
      empty.className = "mobile-notes-empty";
      empty.textContent = "No hay notas con tarjetas en esta bóveda.";
      this.refs.notesList.appendChild(empty);
      return;
    }
    if (visibleRoots.length === 0) {
      this.refs.notesPagination.hidden = true;
      const empty = document.createElement("p");
      empty.className = "mobile-notes-empty";
      empty.textContent = "Ningún mazo ni nota coincide con la búsqueda.";
      this.refs.notesList.appendChild(empty);
      return;
    }

    const rows = flattenDeckRows(page.items, search, (nodeId) =>
      this.notesCollapsed.has(nodeId)
    );

    // Carga escalonada: la página se pinta en lotes pequeños por fotograma.
    const appendChunk = (startIndex: number): void => {
      if (renderToken !== this.notesRenderToken) return;
      const end = Math.min(startIndex + NOTES_RENDER_CHUNK, rows.length);
      for (let index = startIndex; index < end; index++) {
        const row = rows[index];
        this.appendDeckRow(row.node, row.depth, search.matched.has(row.node.id));
      }
      if (end < rows.length) {
        window.requestAnimationFrame(() => appendChunk(end));
      } else if (!options.resetScroll) {
        // Mantiene la posición al marcar una casilla o contraer un mazo.
        this.refs.notesList.scrollTop = previousScroll;
      }
    };
    appendChunk(0);
  }

  private appendDeckRow(node: DeckNode, depth: number, matchedBySearch: boolean): void {
    const row = document.createElement("div");
    row.className = "mobile-deck-row";
    row.classList.toggle("is-search-match", matchedBySearch);
    row.style.setProperty("--deck-depth", String(depth));
    row.setAttribute("role", "treeitem");
    row.setAttribute("aria-level", String(depth + 1));
    row.title = node.path.join(DECK_SEPARATOR);

    if (node.children.length > 0) {
      const collapsed = this.notesCollapsed.has(node.id);
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "mobile-deck-toggle";
      toggle.setAttribute("aria-label", collapsed ? "Expandir mazo" : "Contraer mazo");
      toggle.setAttribute("aria-expanded", String(!collapsed));
      toggle.textContent = collapsed ? "▸" : "▾";
      toggle.addEventListener("click", () => {
        if (this.notesCollapsed.has(node.id)) this.notesCollapsed.delete(node.id);
        else this.notesCollapsed.add(node.id);
        this.renderNotesList();
      });
      row.appendChild(toggle);
    } else {
      const spacer = document.createElement("span");
      spacer.className = "mobile-deck-toggle is-placeholder";
      spacer.setAttribute("aria-hidden", "true");
      row.appendChild(spacer);
    }

    const label = document.createElement("label");
    label.className = "mobile-deck-label";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    const state = getDeckSelectionState(
      node,
      (title) => this.notesDraft.get(title) ?? false
    );
    checkbox.checked = state === "checked";
    checkbox.indeterminate = state === "indeterminate";
    checkbox.setAttribute("aria-label", node.path.join(DECK_SEPARATOR));
    checkbox.addEventListener("change", () => {
      this.setDeckSelected(node, checkbox.checked);
    });
    label.appendChild(checkbox);

    const name = document.createElement("span");
    name.className = "mobile-deck-name";
    name.textContent = node.name;
    label.appendChild(name);
    row.appendChild(label);

    const detail = document.createElement("small");
    detail.className = "mobile-deck-count";
    detail.textContent =
      node.totalPageCount > 1
        ? `${node.totalCardCount} tarjetas · ${node.totalPageCount} notas`
        : `${node.totalCardCount} ${node.totalCardCount === 1 ? "tarjeta" : "tarjetas"}`;
    row.appendChild(detail);

    this.refs.notesList.appendChild(row);
  }

  private updateDeckIndicators(): void {
    const deck = this.activeDeck();
    const deckCount = this.deckFile.decks.length;
    this.refs.activeDeckName.textContent = deck?.name ?? "Todos";
    this.refs.decksBadge.hidden = deckCount === 0;
    this.refs.decksBadge.textContent = deckCount > 0 ? String(deckCount) : "";
    const chip = this.refs.activeDeckName.closest<HTMLElement>(".mobile-deck-chip");
    if (chip) {
      chip.title = deck
        ? `Mazo activo: ${deck.name}`
        : "Repasando todas las notas";
      chip.setAttribute(
        "aria-label",
        deck ? `Mazos de repaso. Mazo activo: ${deck.name}` : "Mazos de repaso. Todas las notas"
      );
    }
  }

  private async pickVault(): Promise<void> {
    if (!isTauri()) {
      this.showToast(translate("Abrir otra bóveda solo está disponible en la aplicación."));
      return;
    }
    this.setBusy(true);
    try {
      const picked = await invoke<string | null>("pick_vault_root");
      if (!picked) {
        this.setBusy(false);
        return;
      }
      await this.loadAndApply(picked, "Bóveda abierta");
    } catch (error) {
      console.error("No se pudo abrir el selector de bóvedas:", error);
      this.showToast(translate("No se pudo abrir otra bóveda. Selecciona una carpeta con permiso de acceso."));
      this.setBusy(false);
    }
  }

  private reveal(): void {
    // Revelar es visual: no escribe ni toca la cola, así que no debe descartarse
    // mientras `rate` espera a `savePage`/`record` ni durante un undo/redo.
    const card = this.manager.getCurrentCard();
    if (!card || this.manager.isRevealed()) return;
    this.manager.reveal();
    this.render();
  }

  /** Resuelve la nota/bloque de una tarjeta por id de página y huella, como escritorio. */
  private findReviewTarget(
    card: Flashcard
  ): { page: PageData; block: BlockNode } | null {
    return findReviewCardTarget(card, this.pages, {
      findPageByTitle: (title) => this.pages.find((candidate) => candidate.title === title),
      fallbackWhenBlockMissing: true,
    });
  }

  private async rate(rating: FSRSRating): Promise<void> {
    if (this.busy || this.historyActionInFlight) return;
    if (!this.manager.isRevealed()) return;
    const card = this.manager.getCurrentCard();
    if (!card) return;

    // En modo Aprendizaje la tarjeta avanza, pero no se modifica su estado
    // FSRS ni su fecha de vencimiento: es una sesión de práctica sin guardar.
    const result = this.manager.rate(rating, !this.learningMode);
    if (!result) return;

    if (this.learningMode) {
      this.render();
      this.updateHistoryButtons();
      return;
    }

    const target = this.findReviewTarget(result.card);
    if (!target) {
      this.showToast(translate("No se encontró el bloque de la tarjeta en la nota."));
      this.render();
      return;
    }
    const { page, block } = target;
    // No `scheduleDueRecheck` hasta `savePage` + `reviewProgress.record`.
    const previousContent = block.content;
    const before = FlashcardsManager.readScheduleSnapshot(previousContent);
    block.content = FlashcardsManager.updateBlockFSRS(
      previousContent,
      result.fsrs,
      result.intervalDays,
      result.easeFactor
    );
    const after = FlashcardsManager.readScheduleSnapshot(block.content);

    // `setBusy(true)` antes de render; no append due durante persist.
    this.setBusy(true);
    this.render();
    try {
      await this.vault.savePage(page, true);
      await this.reviewProgress.record({
        pageId: page.id,
        blockId: result.card.blockId,
        cardId: result.card.id,
        cardFingerprint:
          result.card.fingerprint ||
          FlashcardsManager.cardFingerprint(previousContent, result.card.cardType),
        at: result.fsrs.lastReviewDate,
        rating,
        before,
        after,
      });
      // `scheduleDueRecheck` DESPUÉS savePage + reviewProgress.record.
      if (result.card.dueMs !== undefined) this.scheduleDueRecheck(result.card.dueMs);
      // Sanguijuela: al llegar al umbral se marca la nota y sale de la cola.
      // Con su try/catch para no revertir un repaso ya guardado.
      if (
        isLeechLapses(result.fsrs.lapses, deckLeechThreshold(this.activeDeck())) &&
        !isLeechPage(page)
      ) {
        page.frontmatter = markLeechFrontmatter(page.frontmatter);
        if (deckLeechAction(this.activeDeck()) === "suspend") {
          page.frontmatter = markSuspendedFrontmatter(page.frontmatter);
        }
        try {
          await this.vault.savePage(page, true);
          this.showToast(
            translate(
              "Sanguijuela: la tarjeta falló muchas veces. Se marcó con leech: true; puedes reactivarla desde el explorador."
            )
          );
        } catch (leechError) {
          console.error("No se pudo marcar la sanguijuela en la nota:", leechError);
        }
      }
    } catch (error) {
      block.content = previousContent;
      this.clearDueRecheck();
      this.history.clearPage(page.id);
      this.history.seed(page.id, page.blocks, page.title);
      this.manager.scanVault(this.pages, "new-first");
      const refreshed = this.manager.refreshCard(this.pages, card.id, "new-first", true);
      if (!refreshed) this.manager.scanVault(this.pages, "new-first");
      // La primera savePage ya escribió el repaso en disco: reescribir el
      // contenido anterior para que el rollback no sea solo visual.
      try {
        await this.vault.savePage(page, true);
      } catch (rollbackError) {
        console.error("No se pudo deshacer el repaso en la nota:", rollbackError);
        this.showToast(translate("No se pudo guardar el repaso. Revisa los permisos de la bóveda."));
      }
      this.render();
      console.error("No se pudo guardar el repaso de la tarjeta:", error);
      this.showToast(translate("No se pudo guardar el repaso. Revisa los permisos de la bóveda."));
    } finally {
      this.setBusy(false);
      this.updateHistoryButtons();
    }
  }

  private cardEditorFields(): { question: string; text: string } {
    return {
      question: this.refs.questionInput.value,
      text: this.refs.textInput.value,
    };
  }

  /** Vuelca campos y filas en la copia de trabajo antes de guardar o indentar. */
  private commitCardEditRows(): void {
    if (!this.cardEditBlock || !this.editing) return;
    this.cardEditBlock = applyCardMiniEditor(
      this.cardEditBlock,
      this.editing.cardType,
      this.cardEditorFields(),
      this.cardEditRows
    );
  }

  private renderCardEditRows(includeRoot: boolean): void {
    if (!this.cardEditBlock) return;
    this.cardEditRows = cardMiniEditorRows(this.cardEditBlock, includeRoot);
    this.refs.childrenField.hidden = this.cardEditRows.length === 0;
    this.refs.cardEditorRows.replaceChildren();
    this.cardEditRows.forEach((row) => {
      const line = document.createElement("div");
      line.className = "mobile-card-editor-row";
      line.style.setProperty("--card-edit-depth", String(row.depth));

      const textarea = createCardMiniEditorTextarea(
        row,
        `${translate("Bullet")} ${row.depth + 1}`
      );

      const actions = document.createElement("div");
      actions.className = "mobile-card-editor-row-actions";
      if (!row.isImage && row.depth > 0) {
        (["in", "out"] as const).forEach((direction) => {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "mobile-icon-button";
          button.textContent = direction === "in" ? "↳" : "↰";
          button.title = translate(direction === "in" ? "Indentar" : "Desindentar");
          button.setAttribute("aria-label", button.title);
          button.addEventListener("click", () => {
            this.commitCardEditRows();
            if (!this.cardEditBlock) return;
            this.cardEditBlock = changeCardMiniEditorIndent(
              this.cardEditBlock,
              row.id,
              direction
            );
            this.renderCardEditRows(includeRoot);
          });
          actions.appendChild(button);
        });
      }

      line.append(textarea, actions);
      this.refs.cardEditorRows.appendChild(line);
      resizeCardMiniEditorTextarea(textarea);
    });
  }

  private openEditor(): void {
    if (this.busy || this.historyActionInFlight) return;
    const card = this.manager.getCurrentCard();
    if (!card) return;
    if (card.cardType === "image-occlusion") {
      this.openOcclusionEditor(card);
      return;
    }
    const target = this.findReviewTarget(card);
    if (!target) return;
    const { page, block } = target;

    const fields = FlashcardsManager.readEditableFields(block.content, card.cardType);
    const isBasic = card.cardType === "basic";
    this.refs.questionField.hidden = !isBasic;
    // En cloze el bullet de la card se edita en el minieditor, junto a sus hijos.
    this.refs.textField.hidden = true;
    this.refs.questionInput.value = fields.question;
    this.refs.textInput.value = fields.text;
    this.cardEditBlock = block;
    this.renderCardEditRows(!isBasic);

    this.editing = {
      cardId: card.id,
      pageId: page.id,
      blockId: card.blockId,
      cardType: card.cardType,
    };
    this.refs.editor.hidden = false;
    this.root.classList.add("has-editor");
    this.autoGrowEditorFields();
    const firstInput = this.refs.questionInput;
    window.setTimeout(() => {
      firstInput.focus();
      try { firstInput.setSelectionRange(firstInput.value.length, firstInput.value.length); } catch {}
      this.autoGrowEditorFields();
    }, 30);
  }

  /** Crece con el contenido: el editor de tarjeta no debe truncar el texto. */
  private autoGrowEditorFields(): void {
    for (const field of [this.refs.questionInput, this.refs.textInput]) {
      if (field.offsetParent === null) continue;
      field.style.height = "auto";
      field.style.height = `${field.scrollHeight}px`;
    }
  }

  private closeEditor(): void {
    this.editing = null;
    this.cardEditBlock = null;
    this.cardEditRows = [];
    this.refs.cardEditorRows.replaceChildren();
    this.refs.editor.hidden = true;
    this.syncOverlayState();
  }

  /* ==================== CINTAS DE PROGRESO ==================== */

  private ribbonCardProgress = 0;
  private ribbonPomodoroProgress = 0;

  private buildRibbons(): void {
    const host = this.refs.ribbons.querySelector<HTMLElement>("[data-ribbon-row]");
    if (!host) return;

    const rebuild = (): void => {
      // Ancho real de la fila (la cápsula incluye el contador a la izquierda).
      const width = host.clientWidth;
      // Parejas grande+pequeña: ~24 px por par, redondeado a huecos de 11 px.
      const slots = Math.max(4, Math.floor((width - 32) / 16));
      host.replaceChildren();
      let pomodoroIndex = 0;
      let cardsIndex = 0;
      for (let slot = 0; slot < slots; slot += 1) {
        const isPomodoro = slot % 2 === 0;
        const bead = document.createElement("span");
        bead.className = `ribbon-bead ribbon-bead--${isPomodoro ? "pomodoro" : "cards"}`;
        bead.dataset.kind = isPomodoro ? "pomodoro" : "cards";
        bead.dataset.index = String(isPomodoro ? pomodoroIndex++ : cardsIndex++);
        host.appendChild(bead);
      }
      this.updateRibbons();
    };

    rebuild();
    // Primera pasada tras el layout (al construir, la fila aún mide 0).
    requestAnimationFrame(rebuild);
    if (typeof ResizeObserver !== "undefined") {
      new ResizeObserver(rebuild).observe(host);
    }
  }

  /** Tiñe por índice cada tipo de esfera con su propio progreso. */
  private updateRibbons(): void {
    const paint = (kind: "cards" | "pomodoro", progress: number): void => {
      const beads = [...this.refs.ribbons.querySelectorAll<HTMLElement>(`[data-kind="${kind}"]`)];
      const filled = Math.round(Math.max(0, Math.min(1, progress)) * beads.length);
      beads.forEach((bead) => {
        bead.classList.toggle("is-filled", Number(bead.dataset.index) < filled);
      });
    };
    paint("cards", this.ribbonCardProgress);
    paint("pomodoro", this.ribbonPomodoroProgress);
  }

  /* ==================== ACERCA DE ==================== */

  /** Réplica del panel Ajustes › Acerca de de Desktop, dentro del box Mobile. */
  private renderAboutSection(panel: HTMLElement): void {
    panel.replaceChildren();
    const title = document.createElement("h3");
    title.className = "mobile-about-title";
    title.textContent = translate("Acerca de SinNotas");
    const rows = ([
      ["Versión", packageInfo.version],
      ["Creador", "Wulflo (Alonso)"],
      ["Licencia", "MIT"],
    ] as const).map(([label, value]) => {
      const row = document.createElement("div");
      row.className = "mobile-about-row";
      const name = document.createElement("span");
      name.textContent = translate(label);
      const detail = document.createElement("strong");
      detail.textContent = value;
      row.append(name, detail);
      return row;
    });
    // M11 — quitar la descripción de la app.
    // Sin subcontenedor `.mobile-about-card`: las filas van directas en el contenedor «Acerca de».
    panel.append(title, ...rows);
  }

  /* ==================== ENFOQUE Y REPASOS: ESTADÍSTICAS ==================== */

  /** F6.2: borrar historial de repasos (stats + ring); refresca Enfoque y repasos. */
  private async clearReviewLog(): Promise<void> {
    const confirmed = await this.confirmDestructive(
      translate("Se borrará el historial de repasos (.sinnotas/progress/reviews/YYYY/MM.txt y .sinnotas/progress/review-ring.txt), incluidos los registros de otros dispositivos. No se puede deshacer. Las propiedades FSRS de las notas no se modifican. No se toca Pomodoro.")
    );
    if (!confirmed) return;
    try {
      // Mismo `clearScope` que Desktop; ámbito `all`, sin backup.
      await this.reviewProgress.clearScope("all", new Date().getFullYear());
      const panel = this.root.querySelector<HTMLElement>("[data-section-view-body]");
      // Solo refrescar «Enfoque y repasos» si se está en esa sección.
      if (panel && this.currentSection === "focus") await this.renderFocusSection(panel);
      this.showToast(translate("Historial de repasos borrado."));
    } catch (error) {
      console.error("No se pudo borrar el historial de repasos:", error);
      this.showToast(translate("No se pudo borrar el historial de repasos."));
    }
  }

  /** Mantenimiento: solo detecta sintaxis rota en stats mensuales y ring. */
  private async detectProgressCorruption(): Promise<void> {
    const status = this.root.querySelector<HTMLElement>("#mobile-progress-maintenance-status");
    try {
      const problems = await detectProgressProblems(
        progressMaintenanceBackend(this.vault.getActiveRootPath() ?? null)
      );
      const corrupt = problems.filter((problem) => problem.status === "corrupt").length;
      if (status) status.textContent = corrupt === 0
        ? translate("Sin archivos corruptos.")
        : `${translate("Archivos corruptos:")} ${corrupt}`;
      this.showToast(corrupt === 0
        ? translate("Sin archivos corruptos.")
        : `${translate("Archivos corruptos:")} ${corrupt}`);
    } catch (error) {
      console.error("No se pudo detectar corrupción de progreso:", error);
      this.showToast(translate("No se pudo completar la detección."));
    }
  }

  /** Mantenimiento: regenera sintaxis rota; no recupera contadores perdidos. */
  private async repairProgressCorruption(): Promise<void> {
    const confirmed = await this.confirmDestructive(
      translate("La regeneración repara la sintaxis si los números sobreviven; NO recupera contadores perdidos.")
    );
    if (!confirmed) return;
    const status = this.root.querySelector<HTMLElement>("#mobile-progress-maintenance-status");
    try {
      const report = await repairProgressProblems(
        progressMaintenanceBackend(this.vault.getActiveRootPath() ?? null)
      );
      if (report.errors.length > 0) console.error("Errores al regenerar progreso:", report.errors);
      await this.reviewProgress.load(true);
      await this.pomodoroStore.load(true);
      if (status) status.textContent = report.repaired.length === 0
        ? translate("Sin archivos corruptos.")
        : `${translate("Archivos regenerados:")} ${report.repaired.length}`;
      this.showToast(report.errors.length > 0
        ? translate("No se pudo completar la regeneración.")
        : report.repaired.length === 0
          ? translate("Sin archivos corruptos.")
          : `${translate("Archivos regenerados:")} ${report.repaired.length}`);
    } catch (error) {
      console.error("No se pudo regenerar el progreso:", error);
      this.showToast(translate("No se pudo completar la regeneración."));
    }
  }

  private async renderFocusSection(panel: HTMLElement): Promise<void> {
    // Una tienda corrupta (p. ej. una línea inválida en el estado del
    // Pomodoro) no debe dejar la sección en blanco.
    await Promise.all([
      this.reviewProgress.load().catch((error: unknown) => {
        console.error("No se pudieron cargar las estadísticas de repaso:", error);
      }),
      this.pomodoroStore.load().catch((error: unknown) => {
        console.error("No se pudo cargar el estado del Pomodoro:", error);
      }),
    ]);
    // Las cargas son asíncronas: si mientras tanto se abrió otra sección, no
    // pintar «Enfoque y repasos» encima de su contenido.
    if (
      this.currentSection !== "focus"
      || this.root.querySelector<HTMLElement>("[data-section-view-body]") !== panel
    ) return;
    const reference = statsReferenceForYear(this.focusStatsYear);
    // F5.8/F8.6: analíticas desde stats mensuales, no del ring ni JSON.
    const reviews = buildReviewAnalyticsFromStats(
      this.reviewProgress.getStatsCounters().filter((day) => day.date.startsWith(String(this.focusStatsYear))),
      statsReferenceForYear(this.focusStatsYear),
      this.focusStatsYear
    );
    const focus = buildFocusAnalytics(
      this.pomodoroStore.getStats().days.filter((day) => day.date.startsWith(String(this.focusStatsYear))),
      reference
    );

    panel.replaceChildren();
    const header = document.createElement("div");
    header.className = "mobile-stats-header";
    const previous = document.createElement("button");
    previous.type = "button";
    previous.className = "mobile-page-button";
    previous.innerHTML = MOBILE_ICONS.arrowLeft;
    previous.setAttribute("aria-label", "Año anterior");
    previous.addEventListener("click", () => {
      this.focusStatsYear -= 1;
      void this.renderFocusSection(panel);
    });
    const label = document.createElement("strong");
    label.textContent = String(this.focusStatsYear);
    const next = document.createElement("button");
    next.type = "button";
    next.className = "mobile-page-button";
    next.innerHTML = MOBILE_ICONS.arrowRight;
    next.setAttribute("aria-label", "Año siguiente");
    next.addEventListener("click", () => {
      this.focusStatsYear += 1;
      void this.renderFocusSection(panel);
    });
    header.append(previous, label, next);

    const metrics = document.createElement("div");
    metrics.className = "mobile-stats-metrics";
    ([
      ["Repasos", reviews.totalReviews],
      ["Días activos", reviews.activeDays30],
      ["Racha actual", reviews.currentStreak],
      ["Racha más larga", reviews.longestStreak],
      ["Minutos de enfoque", Math.floor(focus.totalSeconds / 60)],
      ["Sesiones", focus.sessions],
    ] as const).forEach(([title, value]) => {
      const card = document.createElement("div");
      card.className = "mobile-stats-metric";
      const name = document.createElement("span");
      name.textContent = translate(title);
      const number = document.createElement("strong");
      number.textContent = String(value);
      card.append(name, number);
      metrics.appendChild(card);
    });

    const monthLabels = Array.from({ length: 12 }, (_value, index) =>
      new Intl.DateTimeFormat("es", { month: "short" }).format(new Date(this.focusStatsYear, index, 1))
    );
    const weekdayLabels = ["D", "L", "M", "X", "J", "V", "S"];
    const bucketHours = (values: number[]) =>
      Array.from({ length: 6 }, (_value, index) =>
        values.slice(index * 4, index * 4 + 4).reduce((sum, value) => sum + value, 0)
      );
    const hourLabels = Array.from(
      { length: 6 },
      (_value, index) => `${String(index * 4).padStart(2, "0")}–${String(index * 4 + 3).padStart(2, "0")}`
    );

    const charts = document.createElement("div");
    charts.className = "mobile-stats-charts";
    ([
      ["Repasos por día de la semana", reviews.weekdayCounts, weekdayLabels, (v: number) => String(v)],
      ["Repasos por mes", reviews.monthCounts, monthLabels, (v: number) => String(v)],
      ["Repasos por franja horaria", bucketHours(reviews.hourCounts), hourLabels, (v: number) => String(v)],
      ["Enfoque por mes", focus.monthMinutes, monthLabels, (v: number) => `${Math.round(v)}m`],
      ["Enfoque por franja horaria", bucketHours(focus.hourMinutes), hourLabels, (v: number) => `${Math.round(v)}m`],
    ] as const).forEach(([title, values, labels, format]) => {
      const card = document.createElement("section");
      card.className = "mobile-stats-chart";
      const heading = document.createElement("h3");
      heading.textContent = translate(title);
      const bars = document.createElement("div");
      bars.className = "stats-bars";
      renderStatsChart(bars, [...values], [...labels], format);
      card.append(heading, bars);
      charts.appendChild(card);
    });

    panel.append(header, metrics, charts);
  }

  /* ==================== PÁGINAS: HOJA DE EDICIÓN ==================== */

  /**
   * Crea una nota nueva en la bóveda y la abre en el editor. Nombre único
   * generado (no `window.prompt`, no fiable en WebView Android); renombrar en
   * el editor. `this.pages` (Mobile) se sincroniza con `vault.getPages()`.
   */
  private createNewPageNote(): void {
    const base = translate("Nueva nota");
    let title = base;
    let counter = 1;
    while (this.vault.getPageByTitle(title)) {
      counter += 1;
      title = `${base} ${counter}`;
    }
    const page = this.vault.createPage(title);
    this.pages = this.vault.getPages();
    this.render();
    this.openSidebarSection("pages");
    this.openPageEditor(page);
  }

  /**
   * Diarios desde calendario — portado tal cual de Desktop
   * (`journals-view.ts renderJournalCalendar`): 42 días, mes anterior/siguiente,
   * hoy, día existente con marcador, `vault.createJournal(dateKey)` + abrir.
   */
  private renderMobileJournalCalendar(container: HTMLElement): void {
    const calendar = document.createElement("section");
    calendar.className = "journal-calendar";

    const header = document.createElement("header");
    header.className = "journal-calendar-header";
    const monthTitle = document.createElement("h2");
    let monthLabel = this.journalCalendarMonth.toLocaleDateString(currentLanguage(), { month: "long", year: "numeric" });
    if (currentLanguage() === "es") {
      monthLabel = monthLabel.replace(/\s+de\s+/i, " ");
      monthTitle.textContent = monthLabel.charAt(0).toLowerCase() + monthLabel.slice(1);
    } else {
      monthTitle.textContent = monthLabel;
    }
    const navigation = document.createElement("div");
    navigation.className = "journal-calendar-navigation";
    const previousMonth = document.createElement("button");
    previousMonth.type = "button";
    previousMonth.className = "btn-icon";
    previousMonth.setAttribute("aria-label", translate("Mes anterior"));
    previousMonth.textContent = "‹";
    previousMonth.addEventListener("click", () => {
      this.journalCalendarMonth = new Date(this.journalCalendarMonth.getFullYear(), this.journalCalendarMonth.getMonth() - 1, 1);
      this.renderMobileJournalCalendar(container);
    });
    const nextMonth = document.createElement("button");
    nextMonth.type = "button";
    nextMonth.className = "btn-icon";
    nextMonth.setAttribute("aria-label", translate("Mes siguiente"));
    nextMonth.textContent = "›";
    nextMonth.addEventListener("click", () => {
      this.journalCalendarMonth = new Date(this.journalCalendarMonth.getFullYear(), this.journalCalendarMonth.getMonth() + 1, 1);
      this.renderMobileJournalCalendar(container);
    });
    navigation.append(previousMonth, nextMonth);
    header.append(monthTitle, navigation);

    const grid = document.createElement("div");
    grid.className = "journal-calendar-grid";
    const topSeparator = document.createElement("div");
    topSeparator.className = "journal-calendar-separator";
    topSeparator.setAttribute("aria-hidden", "true");
    grid.appendChild(topSeparator);
    ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].forEach((name) => {
      const weekday = document.createElement("span");
      weekday.className = "journal-calendar-weekday";
      weekday.textContent = translate(name);
      grid.appendChild(weekday);
    });
    const separator = document.createElement("div");
    separator.className = "journal-calendar-separator";
    separator.setAttribute("aria-hidden", "true");
    grid.appendChild(separator);

    const existingDates = new Set(this.pages.map((page) => page.journalDate).filter((d): d is string => Boolean(d)));
    const firstOfMonth = new Date(this.journalCalendarMonth.getFullYear(), this.journalCalendarMonth.getMonth(), 1);
    const mondayOffset = (firstOfMonth.getDay() + 6) % 7;
    const firstCalendarDay = new Date(firstOfMonth.getFullYear(), firstOfMonth.getMonth(), 1 - mondayOffset);
    const today = localDateKey(new Date());

    for (let index = 0; index < 42; index += 1) {
      const date = new Date(firstCalendarDay.getFullYear(), firstCalendarDay.getMonth(), firstCalendarDay.getDate() + index);
      const dateKey = localDateKey(date);
      const isCurrentMonth = date.getMonth() === this.journalCalendarMonth.getMonth();
      const hasJournal = existingDates.has(dateKey);
      const day = document.createElement("button");
      day.type = "button";
      day.className = "journal-calendar-day";
      day.classList.toggle("outside-month", !isCurrentMonth);
      day.classList.toggle("is-today", dateKey === today);
      day.classList.toggle("has-journal", hasJournal);
      day.disabled = !isCurrentMonth;
      day.setAttribute("aria-label",
        `${date.toLocaleDateString(currentLanguage(), { dateStyle: "full" })}${hasJournal ? `, ${translate("diario existente")}` : `, ${translate("crear diario")}`}`);
      const dayNumber = document.createElement("span");
      dayNumber.textContent = String(date.getDate());
      day.appendChild(dayNumber);
      if (hasJournal) {
        const marker = document.createElement("span");
        marker.className = "journal-calendar-marker";
        marker.setAttribute("aria-hidden", "true");
        day.appendChild(marker);
      }
      day.addEventListener("click", () => {
        const page = this.vault.createJournal(dateKey);
        this.pages = this.vault.getPages();
        this.render();
        this.openPageEditor(page);
      });
      grid.appendChild(day);
    }
    calendar.append(header, grid);
    container.replaceChildren(calendar);
  }

  /** Conserva los atajos de formato de Desktop sin una barra fija sobre la nota. */
  private applyPageFormat(
    textarea: HTMLTextAreaElement,
    format: "bold" | "italic" | "underline" | "strike"
  ): void {
    const start = textarea.selectionStart ?? 0;
    const end = textarea.selectionEnd ?? 0;
    const next = applyFormatting(textarea.value, format, start, end);
    textarea.value = next;
    const wrappers = {
      bold: ["**", "**"],
      italic: ["*", "*"],
      underline: ["<u>", "</u>"],
      strike: ["~~", "~~"],
    } as const;
    const [opening, closing] = wrappers[format];
    const selectionStart = end > start ? start + opening.length : next.length - closing.length;
    const selectionEnd = end > start ? selectionStart + end - start : selectionStart;
    textarea.setSelectionRange(selectionStart, selectionEnd);
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
  }

  /** Renombrar la nota actual (título = archivo). */
  private async renameCurrentPage(): Promise<void> {
    const page = this.pages.find((candidate) => candidate.id === this.pageEditingId);
    const newTitle = this.refs.pageTitle.value.trim();
    if (!page || !newTitle || newTitle === page.title) {
      this.refs.pageTitle.value = page?.title ?? newTitle;
      return;
    }
    const ok = await this.vault.renamePage(page.id, newTitle);
    if (ok) {
      this.pages = this.vault.getPages();
      this.refs.pageTitle.value = newTitle;
      this.refreshCurrentSection();
    } else {
      this.refs.pageTitle.value = page.title;
    }
  }

  /** Renderiza un bullet (rendered + raw + live-preview) y sus hijos anidados. */
  private renderNoteBlock(block: BlockNode, page: PageData): HTMLElement {
    const wrapper = document.createElement("div");
    wrapper.className = "block-item mobile-page-block";
    wrapper.dataset.id = block.id;
    wrapper.dataset.blockId = block.id;

    const row = document.createElement("div");
    row.className = "block-row";

    // viñeta + sangria
    const handle = document.createElement("div");
    handle.className = "block-bullet-handle";
    const bullet = document.createElement("div");
    bullet.className = `block-bullet bullet-dot${block.children?.length && block.collapsed ? " has-collapsed-children" : ""}`;
    handle.appendChild(bullet);
    row.appendChild(handle);

    const rendered = document.createElement("div");
    rendered.className = "mobile-page-block-render block-editor-rendered markdown-rendered";
    const parts = parseMobileNoteBlock(block);
    const rememberImageSizes = (): void => {
      rendered.querySelectorAll<HTMLImageElement>("img[data-image-source]").forEach((image) => {
        if (image.naturalWidth && image.naturalHeight) {
          this.pageImageSizes.set(image.dataset.imageSource || "", {
            width: image.naturalWidth,
            height: image.naturalHeight,
          });
        }
      });
    };
    const resolveImagesIn = (rootEl: HTMLElement): void => {
      rootEl.querySelectorAll<HTMLImageElement>("img").forEach((image) => {
        const source = image.dataset.imageSource || image.getAttribute("src") || undefined;
        const knownSize = source ? this.pageImageSizes.get(source) : undefined;
        if (knownSize) {
          image.width = knownSize.width;
          image.height = knownSize.height;
        }
        image.addEventListener("load", () => {
          if (!image.naturalWidth || !image.naturalHeight) return;
          this.pageImageSizes.set(source || "", {
            width: image.naturalWidth,
            height: image.naturalHeight,
          });
          image.width = image.naturalWidth;
          image.height = image.naturalHeight;
        }, { once: true });
        image.addEventListener("error", () => image.classList.add("image-block-failed"), { once: true });
        void this.resolveImageUrl(source).then(
          (url) => {
            if (!image.isConnected) return;
            if (url) image.src = url;
            else image.classList.add("image-block-failed");
          },
          (error: unknown) => {
            console.error("No se pudo resolver la imagen de la nota:", source, error);
            if (image.isConnected) image.classList.add("image-block-failed");
          }
        );
      });
    };
    // Un único draw() para el render inicial y para el blur del raw: así una
    // imagen no vuelve a convertirse en `![…](…)` literal al salir de editar.
    const draw = (text: string): void => {
      rememberImageSizes();
      const current = parseMobileNoteBlock({
        content: text,
        type: block.type,
        imageAlt: block.imageAlt,
      });
      rendered.replaceChildren();
      if (current.image) {
        const img = document.createElement("img");
        img.className = "mobile-page-image block-image-node max-w-full h-auto";
        img.alt = current.image.alt || block.imageAlt || translate("Imagen");
        img.dataset.imageSource = current.image.source;
        img.loading = "lazy";
        img.decoding = "async";
        img.draggable = false;
        rendered.appendChild(img);
        if (current.image.text) {
          const textEl = document.createElement("div");
          textEl.className = "block-image-preview-text";
          textEl.innerHTML = sanitizeHtml(renderNoteBlockHtml(current.image.text, this.pages));
          rendered.appendChild(textEl);
        }
      } else {
        rendered.innerHTML = sanitizeHtml(renderNoteBlockHtml(current.visible, this.pages));
        if (!current.visible.trim()) rendered.dataset.placeholder = translate("Escribe algo...");
        else delete rendered.dataset.placeholder;
      }
      resolveImagesIn(rendered);
    };
    draw(parts.raw);
    rendered.title = translate("Pulsar para editar este bloque");

    // LIVE PREVIEW por bullet: rendered por defecto; activo raw; los demás renderizados; blur→render.
    rendered.hidden = false;

    const textarea = document.createElement("textarea");
    textarea.className = "mobile-page-block-input block-editor-raw";
    textarea.rows = Math.max(2, parts.visible.split("\n").length);
    textarea.value = parts.visible;
    textarea.hidden = true;
    textarea.spellcheck = false;
    textarea.placeholder = translate("Escribe algo...");

    const reRender = (): void => draw(textarea.value);
    rendered.addEventListener("click", (event) => {
      if (event.target instanceof Element && event.target.closest("[data-query-page-title]")) return;
      rendered.hidden = true;
      textarea.hidden = false;
      autoGrow();
      textarea.focus({ preventScroll: true });
    });
    rendered.addEventListener("click", (event) => {
      if (!(event.target instanceof Element)) return;
      const link = event.target.closest<HTMLElement>("[data-query-page-title]");
      if (!link) return;
      event.preventDefault();
      event.stopPropagation();
      const targetPage = this.pages.find((candidate) => candidate.title === link.dataset.queryPageTitle);
      if (targetPage) this.openPageEditor(targetPage);
    });
    // `<textarea>` trunca scrolleando; auto-grow (scrollHeight) para NO truncar en raw.
    const autoGrow = (): void => {
      textarea.style.height = "auto";
      textarea.style.height = `${textarea.scrollHeight}px`;
    };
    textarea.style.overflowY = "hidden";
    textarea.addEventListener("input", () => {
      replaceMobileNoteBlockText(block, textarea.value);
      this.vault.scheduleSavePage(page);
      autoGrow();
    });
    autoGrow();
    // Atajos de formato, indentación y Enter conservan el modelo del outliner Desktop.
    textarea.addEventListener("keydown", (event) => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey) {
        const format = ({
          b: "bold",
          i: "italic",
          u: "underline",
          s: "strike",
        } as const)[event.key.toLowerCase() as "b" | "i" | "u" | "s"];
        if (format) {
          event.preventDefault();
          this.applyPageFormat(textarea, format);
          return;
        }
      }

      if (event.key === "Tab") {
        event.preventDefault();
        const caretStart = textarea.selectionStart ?? textarea.value.length;
        const caretEnd = textarea.selectionEnd ?? caretStart;
        replaceMobileNoteBlockText(block, textarea.value);
        const nextTree = event.shiftKey
          ? outdentBlock(page.blocks, block.id)
          : indentBlock(page.blocks, block.id);
        if (!nextTree) return;
        page.blocks = nextTree;
        this.vault.scheduleSavePage(page);
        const scrollTop = this.refs.pageBlocks.scrollTop;
        this.openPageEditor(page);
        this.refs.pageBlocks.scrollTop = scrollTop;
        const target = Array.from(this.refs.pageBlocks.querySelectorAll<HTMLElement>("[data-block-id]"))
          .find((element) => element.dataset.blockId === block.id);
        target?.querySelector<HTMLElement>(".block-editor-rendered")?.click();
        const nextTextarea = target?.querySelector<HTMLTextAreaElement>("textarea:not([hidden])");
        nextTextarea?.setSelectionRange(caretStart, caretEnd);
        return;
      }

      if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        const start = textarea.selectionStart ?? textarea.value.length;
        const end = textarea.selectionEnd ?? start;
        void this.addBlockAfterBlock(
          page,
          block.id,
          textarea.value.slice(0, start),
          textarea.value.slice(end)
        );
      }
    });
    textarea.addEventListener("blur", () => { reRender(); rendered.hidden = false; textarea.hidden = true; });

    row.append(rendered, textarea);
    wrapper.appendChild(row);

    // hijos: <ul> anidado con sangria
    if (block.children?.length && !block.collapsed) {
      const childList = document.createElement("ul");
      childList.className = "block-children";
      this.renderNoteBlockTree(childList, block.children, page, 1);
      wrapper.appendChild(childList);
    }
    return wrapper;
  }

  /** Enter divide en el caret, inserta el resto en el siguiente bullet y persiste. */
  private async addBlockAfterBlock(
    page: PageData,
    blockId: string,
    currentValue: string,
    nextValue: string
  ): Promise<void> {
    const loc = findNodeLocation(page.blocks, blockId);
    if (loc) replaceMobileNoteBlockText(loc.parentList[loc.index], currentValue);
    const result = insertBlockAfter(page.blocks, blockId, nextValue);
    if (!result) return;
    page.blocks = result.newTree;
    try {
      await this.vault.savePage(page);
      this.pages = this.vault.getPages();
    } catch (error) { console.error("No se pudo añadir el bullet:", error); }
    const focusId = result.newBlockId;
    const scrollTop = this.refs.pageBlocks.scrollTop;
    this.openPageEditor(page);
    this.refs.pageBlocks.scrollTop = scrollTop;
    const freshBlock = Array.from(this.refs.pageBlocks.querySelectorAll<HTMLElement>("[data-block-id]"))
      .find((element) => element.dataset.blockId === focusId);
    freshBlock?.querySelector<HTMLElement>(".block-editor-rendered")?.click();
    freshBlock?.querySelector<HTMLTextAreaElement>("textarea:not([hidden])")?.setSelectionRange(0, 0);
  }

  /** Renderiza bullets anidados `<ul class="block-children">` (un solo `<ul>` por nivel). */
  private renderNoteBlockTree(container: HTMLElement, blocks: BlockNode[], page: PageData, depth: number): void {
    // `renderNoteBlock` ya crea el `<ul>` de los hijos: reutilizar el contenedor
    // evita la doble anidación que desplazaba la sangría en Mobile.
    const list = container.tagName === "UL" ? container : document.createElement("ul");
    list.classList.add("blocks-tree");
    // La guía de sangría (`border-left` de `.block-children`) solo pertenece a
    // listas anidadas: en la raíz dibujaba una línea sin ningún bullet.
    if (depth > 0) list.classList.add("block-children");
    for (const block of blocks) list.appendChild(this.renderNoteBlock(block, page));
    if (list.children.length === 0) return;
    if (list !== container) container.appendChild(list);
  }

  private openPageEditor(page: PageData): void {
    if (this.pageEditingId !== page.id) this.pageImageSizes.clear();
    this.pageEditingId = page.id;
    // Renombrar nota (título = nombre de archivo; `vault.renamePage` valida).
    this.refs.pageTitle.value = page.title;
    this.refs.pageTitle.onblur = () => { void this.renameCurrentPage(); };
    this.refs.pageTitle.onkeydown = (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        this.refs.pageTitle.blur();
      }
    };
    this.refs.pageBlocks.replaceChildren();
    // OUTLINER en bullets con indentación: renderizar árbol ANIDADO `<ul>` +
    // `.block-row` + `.block-bullet`, no bloques planos. Cada bullet conserva
    // rendered→raw + live-preview.
    this.renderNoteBlockTree(this.refs.pageBlocks, page.blocks, page, 0);
    this.refs.pageSheet.hidden = false;
    this.syncOverlayState();
  }

  private closePageEditor(): void {
    this.refs.pageTitle.blur();
    // La edición vive en un guardado diferido: vaciarlo al cerrar evita que un
    // cambio de app inmediato recargue desde disco antes de que se escriba.
    void this.vault.flushPendingFileOperations();
    this.refs.pageSheet.hidden = true;
    this.pageEditingId = null;
    this.pageImageSizes.clear();
    this.refreshCurrentSection();
    this.syncOverlayState();
  }

  private syncOverlayState(): void {
    this.root.classList.toggle(
      "has-editor",
      !this.refs.editor.hidden ||
        !this.refs.settingsSheet.hidden ||
        !this.refs.sidebarScrim.hidden ||
        !this.refs.notesSheet.hidden ||
        !this.refs.fsrsSheet.hidden ||
        !this.refs.decksSheet.hidden ||
        !this.refs.pageSheet.hidden ||
        !this.refs.occlusionEditor.hidden
    );
  }

  private async saveEditor(): Promise<void> {
    if (!this.editing) return;
    const { cardId, pageId, blockId, cardType } = this.editing;
    const fields = this.cardEditorFields();
    this.commitCardEditRows();
    const editedBlock = this.cardEditBlock;
    if (!editedBlock) return;

    const required = cardType === "basic"
      ? fields.question.trim()
      : FlashcardsManager.readEditableFields(editedBlock.content, "cloze").text.trim();
    if (!required) {
      this.showToast(cardType === "basic" ? translate("La pregunta no puede estar vacía.") : translate("El texto no puede estar vacío."));
      return;
    }

    const page = this.pages.find((candidate) => candidate.id === pageId);
    if (!page) {
      this.showToast(translate("La nota ya no está disponible."));
      return;
    }
    const location = findNodeLocation(page.blocks, blockId);
    if (!location) {
      this.showToast(translate("No se encontró el bloque de la tarjeta."));
      return;
    }

    const block = location.parentList[location.index];
    const previousContent = block.content;
    const previousChildren = block.children;
    block.content = editedBlock.content;
    block.children = editedBlock.children;

    this.refs.saveEditor.disabled = true;
    this.setBusy(true);
    try {
      await this.vault.savePage(page, true);
      this.history.capture(page.id, page.blocks, page.title);
      const revealed = this.manager.isRevealed();
      this.clearDueRecheck();
      this.manager.refreshCard(this.pages, cardId, "new-first", revealed);
      this.closeEditor();
      this.render();
      this.showToast(translate("Tarjeta guardada. Propiedades y nota intactas."));
    } catch (error) {
      block.content = previousContent;
      block.children = previousChildren;
      console.error("No se pudo guardar la edición de la tarjeta:", error);
      this.showToast(translate("No se pudo guardar la tarjeta. Revisa los permisos de la bóveda."));
    } finally {
      this.refs.saveEditor.disabled = false;
      this.setBusy(false);
    }
  }

  private seedHistoryFor(page: PageData): void {
    if (this.historySeeded.has(page.id)) return;
    this.history.seed(page.id, page.blocks, page.title);
    this.historySeeded.add(page.id);
  }

  /** Página de la tarjeta visible; es la que reciben los botones deshacer/rehacer. */
  private currentHistoryPage(): PageData | null {
    const card = this.manager.getCurrentCard();
    if (!card) return null;
    return this.pages.find((page) => page.title === card.pageTitle) ?? null;
  }

  private updateHistoryButtons(): void {
    const page = this.currentHistoryPage();
    const canUndoReview = this.reviewProgress.canUndo(this.reviewProgress.getDeviceId());
    const canRedoReview = this.reviewProgress.canRedo(this.reviewProgress.getDeviceId());
    this.refs.undoButton.disabled =
      this.busy ||
      this.historyActionInFlight ||
      (!canUndoReview && (!page || !this.history.canUndo(page.id)));
    this.refs.redoButton.disabled =
      this.busy ||
      this.historyActionInFlight ||
      (!canRedoReview && (!page || !this.history.canRedo(page.id)));
    this.refs.undoButton.title = canUndoReview
      ? "Deshacer último repaso"
      : "Deshacer cambio";
    this.refs.undoButton.setAttribute(
      "aria-label",
      canUndoReview ? "Deshacer último repaso" : "Deshacer cambio"
    );
    this.refs.redoButton.title = canRedoReview ? "Rehacer repaso" : "Rehacer cambio";
    this.refs.redoButton.setAttribute(
      "aria-label",
      canRedoReview ? "Rehacer repaso" : "Rehacer cambio"
    );
  }

  private locateReviewBlock(
    event: ReviewProgressEvent,
    expected?: import("../views/flashcards-manager").CardScheduleSnapshot
  ): { page: PageData; block: BlockNode } | null {
    return locateReviewBlockShared(event, this.pages, {
      findPageByTitle: (title) => this.pages.find((candidate) => candidate.title === title),
      expected,
    });
  }

  private async applyReviewSnapshot(
    event: ReviewProgressEvent,
    direction: "undo" | "redo"
  ): Promise<boolean> {
    const expected = direction === "undo" ? event.after : event.before;
    const next = direction === "undo" ? event.before : event.after;
    const target = this.locateReviewBlock(event, expected);
    if (!target) {
      this.showToast(translate("No se encontró la tarjeta del último repaso."));
      return false;
    }
    const current = FlashcardsManager.readScheduleSnapshot(target.block.content);
    if (!FlashcardsManager.scheduleSnapshotsEqual(current, expected)) {
      this.showToast(
        "La tarjeta cambió en otro dispositivo o nota; no se puede aplicar ese repaso."
      );
      return false;
    }

    const previousContent = target.block.content;
    target.block.content = FlashcardsManager.applyScheduleSnapshot(target.block.content, next);
    try {
      await this.vault.savePage(target.page, true);
      this.history.clearPage(target.page.id);
      this.history.seed(target.page.id, target.page.blocks, target.page.title);
      this.historySeeded.add(target.page.id);
      return true;
    } catch (error) {
      target.block.content = previousContent;
      console.error("No se pudo guardar el cambio de repaso:", error);
      this.showToast(translate("No se pudo guardar el cambio de repaso."));
      return false;
    }
  }

  private async undo(): Promise<void> {
    if (this.busy || this.historyActionInFlight) return;
    this.historyActionInFlight = true;
    this.updateHistoryButtons();
    try {
      if (await this.undoLastReview()) return;
      const page = this.currentHistoryPage();
      if (!page) return;
      const entry = this.history.undo(page.id, page.blocks, page.title);
      if (!entry) return;
      await this.applyHistoryEntry(page, entry, "Cambio deshecho.");
    } finally {
      this.historyActionInFlight = false;
      this.updateHistoryButtons();
    }
  }

  private async redo(): Promise<void> {
    if (this.busy || this.historyActionInFlight) return;
    this.historyActionInFlight = true;
    this.updateHistoryButtons();
    try {
      if (await this.redoLastReview()) return;
      const page = this.currentHistoryPage();
      if (!page) return;
      const entry = this.history.redo(page.id, page.blocks, page.title);
      if (!entry) return;
      await this.applyHistoryEntry(page, entry, "Cambio rehecho.");
    } finally {
      this.historyActionInFlight = false;
      this.updateHistoryButtons();
    }
  }

  private async undoLastReview(): Promise<boolean> {
    const event = this.reviewProgress.takeUndo(this.reviewProgress.getDeviceId());
    if (!event) {
      this.updateHistoryButtons();
      return false;
    }
    let transitioned: boolean;
    try {
      transitioned = await persistReviewSnapshotTransition(
        () => this.applyReviewSnapshot(event, "undo"),
        () => this.reviewProgress.commitUndo(event),
        () => this.applyReviewSnapshot(event, "redo")
      );
    } catch (error) {
      console.error("No se pudo guardar el diario al deshacer el repaso:", error);
      this.showToast(translate("No se pudo guardar el historial de repasos."));
      return true;
    }
    if (!transitioned) {
      this.reviewProgress.restoreUndo(event);
      this.updateHistoryButtons();
      return true;
    }
    const target = this.locateReviewBlock(event, event.after);
    if (target) {
      const currentCardId = reviewCardIdForBlock(event.cardId, event.blockId, target.block.id);
      const previousCard = this.manager.getCurrentCard();
      const previousIndex = this.manager.getCurrentIndex();
      this.manager.updateCardInSession(currentCardId, target.block.content, currentCardId, false);
      // Deshacer no debe rebobinar la sesión varios puestos (p. ej. un repaso
      // de otra sesión): restaura la posición y solo deja el paso natural.
      if (this.manager.getCurrentIndex() !== previousIndex - 1 && previousCard) {
        this.manager.updateCardInSession(
          currentCardId,
          target.block.content,
          previousCard.id,
          false
        );
      }
    }
    this.clearDueRecheck();
    this.render();
    this.updateHistoryButtons();
    this.showToast(translate("Último repaso deshecho."));
    return true;
  }

  private async redoLastReview(): Promise<boolean> {
    const event = this.reviewProgress.takeRedo(this.reviewProgress.getDeviceId());
    if (!event) {
      this.updateHistoryButtons();
      return false;
    }
    let transitioned: boolean;
    try {
      transitioned = await persistReviewSnapshotTransition(
        () => this.applyReviewSnapshot(event, "redo"),
        () => this.reviewProgress.commitRedo(event),
        () => this.applyReviewSnapshot(event, "undo")
      );
    } catch (error) {
      console.error("No se pudo guardar el diario al rehacer el repaso:", error);
      this.showToast(translate("No se pudo guardar el historial de repasos."));
      return true;
    }
    if (!transitioned) {
      this.reviewProgress.restoreRedo(event);
      this.updateHistoryButtons();
      return true;
    }
    const target = this.locateReviewBlock(event, event.before);
    if (target) {
      const currentCardId = reviewCardIdForBlock(event.cardId, event.blockId, target.block.id);
      const previousCard = this.manager.getCurrentCard();
      const previousIndex = this.manager.getCurrentIndex();
      const nextId = this.manager.getNextCardId(currentCardId);
      this.manager.updateCardInSession(currentCardId, target.block.content, nextId ?? currentCardId, false);
      // Rehacer tampoco salta varios puestos: conserva la posición actual.
      if (this.manager.getCurrentIndex() !== previousIndex + 1 && previousCard) {
        this.manager.updateCardInSession(
          currentCardId,
          target.block.content,
          previousCard.id,
          false
        );
      }
    }
    this.clearDueRecheck();
    this.render();
    this.updateHistoryButtons();
    this.showToast(translate("Repaso rehecho."));
    return true;
  }

  private async applyHistoryEntry(
    page: PageData,
    entry: DocumentHistoryEntry,
    message: string
  ): Promise<void> {
    const card = this.manager.getCurrentCard();
    const cardId = card?.id;
    const revealed = this.manager.isRevealed();
    const previousBlocks = page.blocks;
    const previousTitle = page.title;
    page.blocks = entry.blocks;
    page.title = entry.title;

    this.setBusy(true);
    try {
      await this.vault.savePage(page, true);
      this.history.markApplied(page.id, page.blocks, page.title);
      this.clearDueRecheck();
      if (cardId) {
        this.manager.refreshCard(this.pages, cardId, "new-first", revealed);
      } else {
        this.manager.scanVault(this.pages, "new-first");
      }
      this.render();
      this.showToast(message);
    } catch (error) {
      page.blocks = previousBlocks;
      page.title = previousTitle;
      // El guardado falló: se descarta el historial de esta nota para no dejar
      // pilas de deshacer/rehacer desincronizadas con el contenido real.
      this.history.clearPage(page.id);
      this.history.seed(page.id, page.blocks, page.title);
      console.error("No se pudo restaurar el historial de la nota:", error);
      this.showToast(translate("No se pudo guardar el cambio en la bóveda."));
    } finally {
      this.setBusy(false);
    }
  }

  private readStoredTheme(): MobileTheme | null {
    try {
      const stored = localStorage.getItem(THEME_STORAGE_KEY);
      if (stored === "light" || stored === "dark") return stored;
    } catch {
      // Algunos WebViews pueden bloquear localStorage.
    }
    return null;
  }

  private systemTheme(): MobileTheme {
    return window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark";
  }

  /** Calcula el tono de cada entrada de Inicio según el tema/acento vigente. */
  private refreshDrawerTones(): void {
    const accent = getComputedStyle(document.documentElement)
      .getPropertyValue("--mobile-accent").trim();
    const [hue, saturation, lightness] = hexToHsl(accent);
    this.root.querySelectorAll<HTMLElement>(".mobile-sidebar-sections > button").forEach((button, index) => {
      button.style.setProperty("--sidebar-tone", `hsl(${(hue + index * 5) % 360} ${saturation}% ${lightness}%)`);
    });
  }

  private applyTheme(theme: MobileTheme, persist = true): void {
    if (theme === "light") {
      document.documentElement.setAttribute("data-theme", "light");
    } else {
      document.documentElement.removeAttribute("data-theme");
    }
    if (persist) {
      try {
        localStorage.setItem(THEME_STORAGE_KEY, theme);
      } catch {
        // El cambio visual sigue funcionando aunque no se pueda persistir.
      }
    }
    this.refreshDrawerTones();
    this.refs.themeOptions
      .querySelectorAll<HTMLButtonElement>("[data-theme-option]")
      .forEach((button) => {
        const selected = button.dataset.themeOption === theme;
        button.setAttribute("aria-pressed", String(selected));
        button.classList.toggle("is-active", selected);
      });
  }

  /** Avanza la opción activa de un grupo (carruseles de tema/acento). */
  private cycleOption(selector: string, delta: 1 | -1): void {
    const options = [...this.root.querySelectorAll<HTMLButtonElement>(selector)];
    if (options.length === 0) return;
    const activeIndex = options.findIndex((option) => option.classList.contains("is-active"));
    const next = ((activeIndex < 0 ? 0 : activeIndex) + delta + options.length) % options.length;
    options[next].click();
  }

  private readStoredAccent(): AccentColor {
    try {
      const stored = localStorage.getItem(ACCENT_STORAGE_KEY);
      if (isAccentColor(stored)) return stored;
    } catch {
      // Algunos WebViews pueden bloquear localStorage; se usa el color por defecto.
    }
    return DEFAULT_ACCENT;
  }

  private applyAccent(accent: AccentColor, persist = true): void {
    this.accent = accent;
    document.documentElement.setAttribute("data-accent", accent);
    if (persist) {
      try {
        localStorage.setItem(ACCENT_STORAGE_KEY, accent);
      } catch {
        // El cambio visual sigue funcionando aunque no se pueda persistir.
      }
    }
    this.refreshDrawerTones();
    this.refs.accentGrid
      .querySelectorAll<HTMLButtonElement>("[data-accent-option]")
      .forEach((button) => {
        const selected = button.dataset.accentOption === accent;
        button.setAttribute("aria-pressed", String(selected));
        button.classList.toggle("is-active", selected);
      });
  }

  private applyStoredFontSizes(): void {
    // La APK comparte las preferencias de tipografía con el escritorio.
    applyStoredFontFamily();
    const sizes = readFontSizes();
    applyFontSizes(sizes);
    this.refs.fontSizeInput.value = String(sizes.ui);
    this.refs.fontSizeValue.value = `${sizes.ui} px`;
    this.syncCardTextSizeControls(sizes.flashcardText);
  }

  /** Refleja el tamaño de tarjeta en el indicador y los límites de − / +. */
  private syncCardTextSizeControls(value: number): void {
    this.refs.cardFontValue.value = `${value} em`;
    this.refs.cardFontDecrease.disabled = value <= 0.8;
    this.refs.cardFontIncrease.disabled = value >= 3;
  }

  /** Ajusta el tamaño del texto de la tarjeta desde el propio repaso (T13). */
  private nudgeCardTextSize(delta: number): void {
    const current = readFontSize("flashcardText");
    const next = clampFontSize("flashcardText", current + delta);
    if (next === current) return;
    writeFontSize("flashcardText", next);
    this.applyStoredFontSizes();
  }

  private readStoredLearningMode(): boolean {
    try {
      return localStorage.getItem(LEARNING_MODE_STORAGE_KEY) === "true";
    } catch {
      // Si el WebView bloquea localStorage, el modo sigue funcionando en memoria.
      return false;
    }
  }

  private setLearningMode(active: boolean): void {
    this.learningMode = active;
    try {
      localStorage.setItem(LEARNING_MODE_STORAGE_KEY, String(active));
    } catch {
      // El cambio de modo sigue funcionando aunque no se pueda persistir.
    }

    // Al activar el modo, la cola se reinicia con todas las tarjetas (no solo
    // las vencidas). Al desactivarlo también se reinicia con todas para poder
    // repasar de verdad, en esta misma sesión, lo que se acaba de practicar.
    // Los escaneos posteriores vuelven a la cola normal de vencidas.
    this.manager.setIncludeAllCards(active);
    this.manager.restartWithAllCards();

    this.updateLearningSwitch();
    this.render();
    this.showToast(
      translate(
        active
          ? "Modo aprendizaje activado: los repasos no se guardan."
          : "Modo aprendizaje desactivado: los repasos se guardan."
      )
    );
  }

  private updateLearningSwitch(): void {
    const label = translate("Aprendizaje");
    const detail = translate("Repasa sin guardar el progreso FSRS");
    this.refs.learningToggle.setAttribute("aria-checked", String(this.learningMode));
    this.refs.learningToggle.setAttribute("aria-label", label);
    this.refs.learningToggle.classList.toggle("is-active", this.learningMode);
    const strong = this.refs.learningToggle.querySelector("strong");
    const small = this.refs.learningToggle.querySelector("small");
    if (strong) strong.textContent = label;
    if (small) small.textContent = detail;
    this.root.classList.toggle("is-learning-mode", this.learningMode);
  }

  private updateLanguageButtons(): void {
    const preference = currentLanguagePreference();
    this.refs.settingsSheet
      .querySelectorAll<HTMLButtonElement>("[data-action='set-lang']")
      .forEach((button) => {
        const selected = button.dataset.lang === preference;
        button.classList.toggle("is-active", selected);
        button.setAttribute("aria-pressed", String(selected));
      });
  }

  private pomodoroState(): PomodoroState {
    return this.pomodoroStore.getPomodoroState();
  }

  private pomodoroActiveDurationSeconds(): number {
    const phase = this.pomodoroState().phase;
    if (phase === "long-break") return this.pomodoroLongBreakMinutes * 60;
    if (phase === "short-break") return this.pomodoroBreakMinutes * 60;
    return this.pomodoroFocusMinutes * 60;
  }

  /** F8.3/F8.4: una sola fuente (estado compartido) para reloj, arco y cinta. */
  /**
   * Recoloca las cuentas si la píldora cambió de tamaño (80 % en vertical,
   * 55 % en horizontal). `buildPomodoroBeads()` reparte por longitud de arco
   * una cápsula del tamaño real, no de los 220×58 por defecto.
   */
  private layoutPomodoroBeads(clock: HTMLElement): void {
    const beads = clock.querySelector<HTMLElement>(".pomodoro-beads");
    if (!beads) return;
    const width = Math.round(clock.clientWidth);
    const height = Math.round(clock.clientHeight);
    if (width <= 0 || height <= 0) return;
    const layout = `${width}x${height}`;
    if (beads.dataset.layout === layout) return;
    beads.dataset.layout = layout;
    buildPomodoroBeads(beads, width, height);
  }

  private updatePomodoroUI(statusText?: string): void {
    const state = this.pomodoroState();
    const total = Math.max(1, state.durationSeconds || this.pomodoroActiveDurationSeconds());
    const remaining = pomodoroRemainingSeconds(state);
    const progress = pomodoroProgress(state);
    const elapsed = Math.max(0, Math.min(total, total - remaining));
    const displayed = this.pomodoroCountUp ? elapsed : remaining;
    const time = formatPomodoroClock(displayed, this.pomodoroCountUp, total >= 3600);

    const clock = this.root.querySelector<HTMLElement>("[data-pomodoro-clock]");
    if (clock) {
      clock.style.setProperty("--pomodoro-progress", String(progress * 100));
      this.layoutPomodoroBeads(clock);
      renderPomodoroBeads(clock.querySelector<HTMLElement>(".pomodoro-beads"), progress);
      clock.classList.toggle("is-break", state.phase !== "focus");
    }
    const timeEl = this.root.querySelector<HTMLElement>("[data-pomodoro-time]");
    if (timeEl) timeEl.textContent = time;
    const statusEl = this.root.querySelector<HTMLElement>("[data-pomodoro-status]");
    if (statusEl && statusText) statusEl.textContent = statusText;

    const toggle = this.root.querySelector<HTMLButtonElement>("[data-pomodoro-toggle]");
    if (toggle) {
      const running = state.status === "running";
      toggle.querySelector(".pomodoro-icon-play")?.toggleAttribute("hidden", running);
      toggle.querySelector(".pomodoro-icon-pause")?.toggleAttribute("hidden", !running);
    }
    const inFocus = state.phase === "focus";
    this.root.querySelectorAll<HTMLButtonElement>("[data-pomodoro-phase]").forEach((button) => {
      const phase = button.dataset.pomodoroPhase;
      button.setAttribute("aria-pressed", String(
        phase === "focus" ? inFocus
          : phase === "short" ? state.phase === "short-break"
            : state.phase === "long-break"
      ));
    });
    const skip = this.root.querySelector<HTMLButtonElement>("[data-pomodoro-skip]");
    if (skip) skip.disabled = this.pomodoroCountUp;

    // F8.4: la cinta usa la misma fuente que el reloj.
    this.ribbonPomodoroProgress = progress;
    this.updateRibbons();
  }

  /** Pausa y guarda los segundos pendientes en la fuente mensual de enfoque. */
  private async pomodoroStop(): Promise<void> {
    if (this.pomodoroTimerId !== null) {
      window.clearInterval(this.pomodoroTimerId);
      this.pomodoroTimerId = null;
      // F10: en `on-complete` la pausa conserva el acumulador; solo el modo
      // heredado `continuous` sigue haciendo flush al pausar.
      if (this.pomodoroState().phase === "focus") {
        const seconds = this.pomodoroFocusCommit.onPause();
        if (seconds > 0) await this.pomodoroStore.recordFocusSeconds(seconds);
      }
    }
    await this.pomodoroStore.pausePomodoro();
    this.updatePomodoroUI(translate("En pausa."));
  }

  private async pomodoroPreparePhase(phase: PomodoroState["phase"]): Promise<void> {
    await this.pomodoroStop();
    const duration = phase === "focus"
      ? this.pomodoroFocusMinutes * 60
      : phase === "long-break"
        ? this.pomodoroLongBreakMinutes * 60
        : this.pomodoroBreakMinutes * 60;
    const iso = new Date().toISOString();
    await this.pomodoroStore.saveState({
      ...this.pomodoroState(),
      updatedAt: iso,
      heartbeatAt: iso,
      deviceId: this.pomodoroStore.getDeviceId(),
      phase,
      status: "idle",
      startedAt: "",
      durationSeconds: duration,
      remainingSeconds: duration,
    });
    this.pomodoroFocusCommit.discard();
    this.updatePomodoroUI(translate("Listo para empezar."));
  }

  private async pomodoroSkip(): Promise<void> {
    if (this.pomodoroCountUp) return;
    const state = this.pomodoroState();
    const finished = state.status !== "idle" && pomodoroRemainingSeconds(state) <= 0;
    if (state.phase === "focus") {
      if (finished) {
        await this.pomodoroStore.recordCompletedSession();
        const sessionIndex = state.sessionIndex + 1;
        const iso = new Date().toISOString();
        await this.pomodoroStore.saveState({ ...state, sessionIndex, updatedAt: iso, heartbeatAt: iso });
      }
      const long = finished && (state.sessionIndex + 1) % this.pomodoroSessionsBeforeLongBreak === 0;
      await this.pomodoroPreparePhase(long ? "long-break" : "short-break");
    } else {
      await this.pomodoroPreparePhase("focus");
    }
  }

  private pomodoroChime(): void {
    if (!this.pomodoroSoundEnabled) return;
    try {
      const Ctor = window.AudioContext;
      if (!Ctor) return;
      const ctx = new Ctor();
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(880, ctx.currentTime);
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.15, ctx.currentTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
      oscillator.connect(gain);
      gain.connect(ctx.destination);
      oscillator.start(ctx.currentTime);
      oscillator.stop(ctx.currentTime + 0.36);
    } catch {
      // El WebView puede bloquear el sonido; el repaso sigue funcionando.
    }
  }

  private async pomodoroComplete(): Promise<void> {
    if (this.pomodoroTimerId !== null) {
      window.clearInterval(this.pomodoroTimerId);
      this.pomodoroTimerId = null;
    }
    const state = this.pomodoroState();
    const now = new Date();
    const iso = now.toISOString();
    if (state.phase === "focus") {
      // F10: commit único al terminar de forma natural, atribuido a `now`.
      // En `continuous` el acumulador ya se vació al pausar.
      const seconds = this.pomodoroFocusCommit.onComplete();
      if (seconds > 0) await this.pomodoroStore.recordFocusSeconds(seconds, now);
      await this.pomodoroStore.recordCompletedSession(now);
      const sessionIndex = state.sessionIndex + 1;
      const long = sessionIndex % this.pomodoroSessionsBeforeLongBreak === 0;
      const phase: PomodoroState["phase"] = long ? "long-break" : "short-break";
      const duration = long
        ? this.pomodoroLongBreakMinutes * 60
        : this.pomodoroBreakMinutes * 60;
      await this.pomodoroStore.saveState({
        ...state,
        updatedAt: iso,
        heartbeatAt: iso,
        startedAt: iso,
        sessionIndex,
        phase,
        status: "running",
        durationSeconds: duration,
        remainingSeconds: duration,
      });
      this.showToast(translate(long
        ? "Ciclo completado. Disfruta de un descanso largo."
        : "Pomodoro completado. Tómate un descanso corto."));
    } else {
      const duration = this.pomodoroFocusMinutes * 60;
      await this.pomodoroStore.saveState({
        ...state,
        updatedAt: iso,
        heartbeatAt: iso,
        startedAt: iso,
        phase: "focus",
        status: "running",
        durationSeconds: duration,
        remainingSeconds: duration,
      });
      this.showToast(translate("Descanso completado. ¡A seguir repasando!"));
    }
    if (this.pomodoroSoundEnabled) this.pomodoroChime();
    this.updatePomodoroUI(translate("Fase completada."));
  }

  private async pomodoroTick(): Promise<void> {
    const state = this.pomodoroState();
    if (state.status !== "running") {
      if (this.pomodoroTimerId !== null) window.clearInterval(this.pomodoroTimerId);
      this.pomodoroTimerId = null;
      this.updatePomodoroUI();
      return;
    }
    if (state.phase === "focus" && state.ownerDeviceId === this.pomodoroStore.getDeviceId()) {
      this.pomodoroFocusCommit.add(1);
    }
    this.pomodoroHeartbeatTicks += 1;
    if (this.pomodoroHeartbeatTicks % 5 === 0) {
      // F8.4: el owner escribe heartbeat; los demás solo leen el estado compartido.
      if (state.ownerDeviceId === this.pomodoroStore.getDeviceId()) {
        await this.pomodoroStore.heartbeat();
      } else {
        await this.pomodoroStore.loadPomodoro(true);
      }
    }
    if (pomodoroRemainingSeconds(this.pomodoroState()) <= 0) {
      await this.pomodoroComplete();
      return;
    }
    this.updatePomodoroUI();
  }

  /** Iniciar/reanudar: este dispositivo toma el control (F8.4). */
  private async pomodoroToggle(): Promise<void> {
    if (this.pomodoroTimerId !== null) {
      await this.pomodoroStop();
      return;
    }
    await this.pomodoroStore.loadPomodoro();
    const state = this.pomodoroState();
    const resuming = state.status === "paused"
      || (state.status === "running" && pomodoroRemainingSeconds(state) > 0);
    // F10: al reanudar una pausa se conserva el foco pendiente; en modo
    // `continuous` ya se había escrito al pausar y el acumulador está a 0.
    this.pomodoroFocusCommit.onStart(!resuming);
    if (resuming) {
      await this.pomodoroStore.takePomodoroOwnership();
      await this.pomodoroStore.resumePomodoro();
    } else {
      await this.pomodoroStore.startPomodoro(
        state.phase,
        state.durationSeconds || this.pomodoroActiveDurationSeconds()
      );
    }
    this.pomodoroHeartbeatTicks = 0;
    this.pomodoroTimerId = window.setInterval(() => { void this.pomodoroTick(); }, 1000);
    this.updatePomodoroUI(translate("Enfoque en curso."));
  }

  private renderPomodoroPanel(panel: HTMLElement): void {
    const clock = document.createElement("div");
    clock.className = "mobile-pomodoro-clock";
    clock.dataset.pomodoroClock = "";
    clock.style.setProperty("--pomodoro-progress", "0");
    const beads = document.createElement("div");
    beads.className = "pomodoro-beads mobile-pomodoro-beads";
    buildPomodoroBeads(beads);
    const time = document.createElement("strong");
    time.className = "mobile-pomodoro-time";
    time.dataset.pomodoroTime = "";
    clock.append(beads, time);

    // Seis controles, solo icono + aria-label/title, en `.mobile-pomodoro-row`.
    const controls = document.createElement("div");
    controls.className = "mobile-pomodoro-controls";
    const actionsRow = document.createElement("div");
    actionsRow.className = "mobile-pomodoro-row";
    const modesRow = document.createElement("div");
    modesRow.className = "mobile-pomodoro-row";

    const iconButton = (className: string, label: string, icon: string, onClick: () => void): HTMLButtonElement => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = className;
      button.setAttribute("aria-label", label);
      button.title = label;
      // `icon` siempre es un SVG propio de MOBILE_ICONS.* (sin datos del usuario)
      button.innerHTML = icon || MOBILE_ICONS.focus;
      button.addEventListener("click", onClick);
      return button;
    };

    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "mobile-primary mobile-pomodoro-toggle";
    toggle.dataset.pomodoroToggle = "";
    toggle.setAttribute("aria-label", translate("Iniciar"));
    toggle.title = translate("Iniciar");
    toggle.innerHTML = `${MOBILE_ICONS.play.replace("<svg ", '<svg class="pomodoro-icon-play" ')}${MOBILE_ICONS.pause.replace("<svg ", '<svg class="pomodoro-icon-pause" ')}`;
    toggle.querySelector(".pomodoro-icon-pause")?.setAttribute("hidden", "");
    toggle.addEventListener("click", () => { void this.pomodoroToggle(); });

    const reset = iconButton("mobile-secondary", translate("Reiniciar"), MOBILE_ICONS.reset, () => {
      void (async () => {
        if (this.pomodoroTimerId !== null) {
          window.clearInterval(this.pomodoroTimerId);
          this.pomodoroTimerId = null;
        }
        this.pomodoroFocusCommit.discard();
        await this.pomodoroStore.resetPomodoro();
        await this.pomodoroStore.saveState({
          ...this.pomodoroState(),
          phase: "focus",
          durationSeconds: this.pomodoroFocusMinutes * 60,
          remainingSeconds: this.pomodoroFocusMinutes * 60,
        });
        this.updatePomodoroUI(translate("Listo para empezar."));
      })();
    });

    const skip = iconButton("mobile-secondary", translate("Saltar fase"), MOBILE_ICONS.skip, () => { void this.pomodoroSkip(); });
    skip.dataset.pomodoroSkip = "";

    actionsRow.append(toggle, reset, skip);

    ([
      ["focus", translate("Enfoque"), MOBILE_ICONS.focus],
      ["short", translate("Descanso corto"), MOBILE_ICONS.shortBreak],
      ["long", translate("Descanso largo"), MOBILE_ICONS.longBreak],
    ] as const).forEach(([phase, label, icon]) => {
      const button = iconButton("mobile-secondary", label, icon, () => {
        const next: PomodoroState["phase"] = phase === "focus"
          ? "focus" : phase === "short" ? "short-break" : "long-break";
        void this.pomodoroPreparePhase(next);
      });
      button.dataset.pomodoroPhase = phase;
      button.setAttribute("aria-pressed", "false");
      modesRow.appendChild(button);
    });

    controls.append(actionsRow, modesRow);

    const settings = document.createElement("div");
    settings.className = "mobile-pomodoro-settings";
    ([
      ["focus", translate("Duración del enfoque (min)"), this.pomodoroFocusMinutes, 5, 120],
      ["break", translate("Descanso corto (min)"), this.pomodoroBreakMinutes, 1, 60],
      ["long", translate("Descanso largo (min)"), this.pomodoroLongBreakMinutes, 5, 120],
      ["sessions", translate("Sesiones antes del descanso largo"), this.pomodoroSessionsBeforeLongBreak, 1, 12],
    ] as const).forEach(([key, label, current, min, max]) => {
      const row = document.createElement("label");
      row.className = "mobile-pomodoro-field";
      const span = document.createElement("span");
      span.textContent = label;
      const input = document.createElement("input");
      input.type = "number";
      input.min = String(min);
      input.max = String(max);
      input.value = String(current);
      input.addEventListener("change", () => {
        const value = Math.max(min, Math.min(max, Number(input.value) || min));
        if (key === "focus") { this.pomodoroFocusMinutes = value; localStorage.setItem("sinnotas-pomodoro-focus", String(value)); }
        else if (key === "break") { this.pomodoroBreakMinutes = value; localStorage.setItem("sinnotas-pomodoro-break", String(value)); }
        else if (key === "long") { this.pomodoroLongBreakMinutes = value; localStorage.setItem("sinnotas-pomodoro-long-break", String(value)); }
        else { this.pomodoroSessionsBeforeLongBreak = value; localStorage.setItem("sinnotas-pomodoro-sessions", String(value)); }
        if (this.pomodoroTimerId === null) {
          void this.pomodoroPreparePhase(this.pomodoroState().phase);
        }
      });
      row.append(span, input);
      settings.appendChild(row);
    });

    const saveModeRow = document.createElement("label");
    saveModeRow.className = "mobile-pomodoro-field mobile-pomodoro-save-mode";
    const saveModeLabel = document.createElement("span");
    saveModeLabel.textContent = translate("Guardar el progreso de enfoque");
    const saveModeSelect = document.createElement("select");
    ([
      ["on-complete", translate("Solo al completar la etapa")],
      ["continuous", translate("Continuo (al pausar)")],
    ] as const).forEach(([value, label]) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      saveModeSelect.appendChild(option);
    });
    saveModeSelect.value = this.pomodoroFocusSaveMode;
    saveModeSelect.addEventListener("change", () => {
      this.pomodoroFocusSaveMode = normalizeFocusSaveMode(saveModeSelect.value);
      saveModeSelect.value = this.pomodoroFocusSaveMode;
      localStorage.setItem(FOCUS_SAVE_MODE_STORAGE_KEY, this.pomodoroFocusSaveMode);
      syncCustomSelect(saveModeSelect);
    });
    saveModeRow.append(saveModeLabel, saveModeSelect);
    settings.appendChild(saveModeRow);
    // `migrateSelect` necesita que el select ya esté en el DOM para insertar
    // el botón hermano; si se llama antes, deja el `<select>` nativo visible.
    migrateSelect(saveModeSelect);
    syncCustomSelect(saveModeSelect);

    const saveModeHelp = document.createElement("p");
    saveModeHelp.className = "mobile-section-empty";
    saveModeHelp.textContent = translate(
      "En este modo, el foco parcial no se guarda si cierras la app o saltas antes de terminar."
    );
    settings.appendChild(saveModeHelp);

    const checks = document.createElement("div");
    checks.className = "mobile-pomodoro-checks";
    const addCheck = (label: string, checked: boolean, onChange: (value: boolean) => void): void => {
      const row = document.createElement("label");
      row.className = "mobile-pomodoro-check";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.checked = checked;
      input.addEventListener("change", () => onChange(input.checked));
      const text = document.createElement("span");
      text.textContent = label;
      row.append(input, text);
      checks.appendChild(row);
    };
    addCheck(translate("Contador progresivo"), this.pomodoroCountUp, (value) => {
      this.pomodoroCountUp = value;
      localStorage.setItem("sinnotas-pomodoro-count-up", String(value));
      this.updatePomodoroUI();
    });
    addCheck(translate("Glow al terminar"), this.pomodoroGlow, (value) => {
      this.pomodoroGlow = value;
      localStorage.setItem("sinnotas-pomodoro-glow", String(value));
    });
    addCheck(translate("Sonido al terminar"), this.pomodoroSoundEnabled, (value) => {
      this.pomodoroSoundEnabled = value;
      localStorage.setItem("sinnotas-pomodoro-sound", String(value));
    });

    const status = document.createElement("p");
    status.className = "mobile-section-empty";
    status.dataset.pomodoroStatus = "";
    // Sin título propio: la píldora de la topbar ya dice «Pomodoro».
    panel.append(clock, controls, settings, checks, status);
    void this.pomodoroStore.loadPomodoro().then(() => this.updatePomodoroUI(translate("Listo para empezar.")));
    this.updatePomodoroUI(translate("Listo para empezar."));
  }

  private static readonly TASKS_PER_PAGE = 20;

  private taskStatusLabel(status: KanbanStatus): string {
    return status === "todo" ? translate("Por hacer")
      : status === "doing" ? translate("En progreso") : translate("Completadas");
  }

  private updateTaskChip(): void {
    this.refs.sectionChipStatus.textContent = this.taskStatusLabel(this.taskStatus);
  }

  private cycleTaskStatus(): void {
    if (this.currentSection !== "tasks") return;
    const order: KanbanStatus[] = ["todo", "doing", "done"];
    this.taskStatus = order[(order.indexOf(this.taskStatus) + 1) % order.length];
    this.taskPage = 0;
    this.updateTaskChip();
    this.refreshVisibleTasks();
  }

  private refreshVisibleTasks(): void {
    const body = this.root.querySelector<HTMLElement>("[data-section-view-body]");
    if (!body || this.currentSection !== "tasks") return;
    this.renderTasksSection(body);
  }

  private refreshCurrentSection(): void {
    if (this.currentSection === "tasks") {
      this.refreshVisibleTasks();
      return;
    }
    if (["retention", "decks", "settings"].includes(this.currentSection)) return;
    const body = this.root.querySelector<HTMLElement>("[data-section-view-body]");
    if (body) this.renderSidebarSection(this.currentSection, body);
  }

  private renderTasksSection(panel: HTMLElement): void {
    this.closeTaskMenu();
    // Sacar el borrador antes de vaciar el panel: solo se muestra en
    // «Completadas» y va al pie, después del paginador.
    if (this.refs.sidebarCleanup.parentElement !== this.refs.sidebarScrim) {
      this.refs.sidebarLayout.appendChild(this.refs.sidebarCleanup);
    }
    this.refs.sidebarCleanup.hidden = true;
    panel.replaceChildren();
    this.updateTaskChip();

    const manager = new KanbanManager();
    const tasks = manager.scanTasks(this.pages, this.vault.getVersionView())
      .filter((task) => task.status === this.taskStatus);
    const totalPages = Math.max(1, Math.ceil(tasks.length / MobileReviewApp.TASKS_PER_PAGE));
    if (this.taskPage >= totalPages) this.taskPage = totalPages - 1;

    const board = document.createElement("div");
    board.className = "mobile-task-board";
    const column = document.createElement("div");
    column.className = "mobile-task-column";
    column.dataset.kanbanStatus = this.taskStatus;
    const header = document.createElement("div");
    header.className = "mobile-task-column-header";
    const heading = document.createElement("span");
    heading.textContent = this.taskStatusLabel(this.taskStatus);
    const badge = document.createElement("span");
    badge.className = "mobile-task-badge";
    badge.textContent = String(tasks.length);
    const addButton = document.createElement("button");
    addButton.type = "button";
    addButton.className = "mobile-section-chip-cycle mobile-task-add";
    addButton.setAttribute("aria-label", "Añadir tarea");
    addButton.title = "Añadir tarea";
    addButton.innerHTML = MOBILE_ICONS.plus;
    addButton.addEventListener("click", () => this.openNewTaskForm(addButton, () => this.refreshVisibleTasks()));
    this.refs.sectionChipCycle.hidden = false;
    header.append(heading, badge, addButton, this.refs.sectionChipCycle);
    column.appendChild(header);

    const list = document.createElement("div");
    list.className = "mobile-task-list";
    column.appendChild(list);

    const visible = tasks.slice(
      this.taskPage * MobileReviewApp.TASKS_PER_PAGE,
      (this.taskPage + 1) * MobileReviewApp.TASKS_PER_PAGE
    );
    if (visible.length === 0) {
      const empty = document.createElement("p");
      empty.className = "mobile-section-empty";
      empty.textContent = translate("No hay tareas en este estado.");
      column.appendChild(empty);
    }
    visible.forEach((task) => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "mobile-task-card";
      const title = document.createElement("span");
      title.className = "mobile-task-card-title";
      title.textContent = task.text;
      const meta = document.createElement("span");
      meta.className = "mobile-task-card-meta";
      const source = document.createElement("span");
      source.innerHTML = MOBILE_ICONS.note;
      const sourceText = document.createElement("span");
      sourceText.textContent = task.pageTitle;
      source.append(sourceText);
      const due = document.createElement("span");
      due.innerHTML = MOBILE_ICONS.calendar;
      const dueText = document.createElement("span");
      dueText.textContent = task.dueDate
        ? new Date(`${task.dueDate}T00:00:00`).toLocaleDateString("es", { day: "2-digit", month: "short" })
        : translate("Sin fecha");
      due.appendChild(dueText);
      meta.append(source, due);
      card.append(title, meta);
      card.addEventListener("click", () => {
        if (this.taskMenu?.dataset.taskId === task.id) {
          this.closeTaskMenu();
          return;
        }
        this.openTaskMenu(card, task, () => this.refreshVisibleTasks());
      });
      list.appendChild(card);
    });
    board.appendChild(column);

    const pagination = document.createElement("div");
    pagination.className = "mobile-pagination";
    const previous = document.createElement("button");
    previous.type = "button";
    previous.className = "mobile-page-button";
    previous.innerHTML = MOBILE_ICONS.arrowLeft;
    previous.setAttribute("aria-label", "Página anterior");
    previous.disabled = this.taskPage === 0;
    previous.addEventListener("click", () => { this.taskPage -= 1; this.renderTasksSection(panel); });
    const info = document.createElement("span");
    info.textContent = `${this.taskPage + 1} / ${totalPages}`;
    const next = document.createElement("button");
    next.type = "button";
    next.className = "mobile-page-button";
    next.innerHTML = MOBILE_ICONS.arrowRight;
    next.setAttribute("aria-label", "Página siguiente");
    next.disabled = this.taskPage >= totalPages - 1;
    next.addEventListener("click", () => { this.taskPage += 1; this.renderTasksSection(panel); });
    pagination.append(previous, info, next);

    // El cambio de estado es la flecha de la cabecera de la columna. El
    // paginador vive dentro de la columna, no suelto bajo ella.
    this.refs.sectionChipStatus.hidden = true;
    column.appendChild(pagination);
    panel.append(board);
    if (this.taskStatus === "done") {
      this.refs.sidebarCleanup.hidden = false;
      column.appendChild(this.refs.sidebarCleanup);
    }
  }

  private closeTaskMenu(): void {
    this.taskMenu?.remove();
    this.taskMenu = null;
    if (this.taskMenuOutside) {
      document.removeEventListener("pointerdown", this.taskMenuOutside, true);
      this.taskMenuOutside = null;
    }
  }

  private openTaskMenu(card: HTMLElement, task: KanbanTask, refresh: () => void): void {
    this.closeTaskMenu();
    const menu = document.createElement("div");
    menu.className = "mobile-task-menu";
    menu.dataset.taskId = task.id;
    // El menú vive fuera del <button> de la tarjeta: si estuviera dentro, el
    // clic en sus botones burbujeaba a la tarjeta y volvía a abrirlo.
    menu.addEventListener("click", (event) => event.stopPropagation());
    const statuses: KanbanStatus[] = ["todo", "doing", "done"];
    statuses.forEach((status) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "mobile-task-menu-item";
      button.innerHTML = MOBILE_ICONS.check;
      button.append(this.taskStatusLabel(status));
      if (status === task.status) button.classList.add("is-current");
      button.addEventListener("click", () => {
        void this.vault
          .updateBlockContent(task.pageTitle, task.blockId, KanbanManager.formatBlockWithStatus(task.content, status))
          .then(refresh);
      });
      menu.appendChild(button);
    });
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "mobile-task-menu-item";
    edit.innerHTML = MOBILE_ICONS.editor;
    edit.append("Editar texto");
    edit.addEventListener("click", () => {
      menu.replaceChildren();
      const input = document.createElement("input");
      input.type = "text";
      input.value = task.text;
      const save = document.createElement("button");
      save.type = "button";
      save.className = "mobile-task-menu-item";
      save.textContent = "Guardar";
      save.addEventListener("click", () => {
        const text = input.value.trim();
        if (!text) return;
        // Conservar el prefijo de estado: sin él el bullet deja de ser tarea
        // y desaparece de la vista al guardar.
        const prefix = task.content.match(/^\s*(TODO|LATER|DOING|NOW|DONE)\s+/i)?.[1] ?? "TODO";
        const { properties } = splitBlockProperties(task.content);
        const next = `${prefix} ${text}${properties.length ? `\n${properties.join("\n")}` : ""}`;
        void this.vault.updateBlockContent(task.pageTitle, task.blockId, next).then(refresh);
      });
      menu.append(input, save);
    });
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "mobile-task-menu-item danger";
    remove.innerHTML = MOBILE_ICONS.trash;
    remove.append("Borrar tarea");
    remove.addEventListener("click", () => {
      const page = this.pages.find((candidate) => candidate.title === task.pageTitle);
      if (!page) return;
      const location = findNodeLocation(page.blocks, task.blockId);
      if (!location) return;
      location.parentList.splice(location.index, 1);
      void this.vault.savePage(page, true).then(refresh);
    });
    menu.append(edit, remove);
    this.attachTaskMenu(menu, card);
  }

  /** Coloca el menú junto a su ancla y lo cierra al tocar fuera. */
  private attachTaskMenu(menu: HTMLElement, anchor: HTMLElement): void {
    this.closeTaskMenu();
    menu.addEventListener("click", (event) => event.stopPropagation());
    anchor.after(menu);
    this.taskMenu = menu;
    this.taskMenuOutside = (event) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (menu.contains(target) || anchor.contains(target)) return;
      this.closeTaskMenu();
    };
    document.addEventListener("pointerdown", this.taskMenuOutside, true);
  }

  /** Formulario de nueva tarea con fecha, en el estado de la columna actual. */
  private openNewTaskForm(anchor: HTMLElement, refresh: () => void): void {
    this.closeTaskMenu();
    const menu = document.createElement("div");
    menu.className = "mobile-task-menu mobile-task-add-menu";
    const today = localDateKey(new Date());
    const title = document.createElement("input");
    title.type = "text";
    title.placeholder = translate("Título de la tarea");
    title.setAttribute("aria-label", translate("Título de la tarea"));
    let selectedDate = today;
    let calendarMonth = new Date(`${today}T00:00:00`);
    const dateField = document.createElement("div");
    dateField.className = "mobile-task-date-field";
    const date = document.createElement("button");
    date.type = "button";
    date.className = "mobile-task-date-trigger";
    date.setAttribute("aria-label", translate("Fecha de la nota diaria"));
    date.setAttribute("aria-expanded", "false");
    date.setAttribute("aria-controls", "mobile-task-calendar");
    date.textContent = formatTaskDateKey(selectedDate);
    const calendar = document.createElement("section");
    calendar.className = "journal-calendar mobile-task-calendar";
    calendar.id = "mobile-task-calendar";
    calendar.hidden = true;
    calendar.setAttribute("role", "dialog");
    calendar.setAttribute("aria-label", translate("Fecha de la nota diaria"));

    const renderCalendar = (): void => {
      const header = document.createElement("header");
      header.className = "journal-calendar-header";
      const monthTitle = document.createElement("h2");
      const monthLabel = calendarMonth.toLocaleDateString(currentLanguage(), { month: "long", year: "numeric" });
      monthTitle.textContent = currentLanguage() === "es"
        ? monthLabel.replace(/\s+de\s+/i, " ").replace(/^./, (c) => c.toLowerCase())
        : monthLabel;
      const navigation = document.createElement("div");
      navigation.className = "journal-calendar-navigation";
      const previousMonth = document.createElement("button");
      previousMonth.type = "button";
      previousMonth.className = "btn-icon";
      previousMonth.setAttribute("aria-label", translate("Mes anterior"));
      previousMonth.textContent = "‹";
      previousMonth.addEventListener("click", () => {
        calendarMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1);
        renderCalendar();
      });
      const nextMonth = document.createElement("button");
      nextMonth.type = "button";
      nextMonth.className = "btn-icon";
      nextMonth.setAttribute("aria-label", translate("Mes siguiente"));
      nextMonth.textContent = "›";
      nextMonth.addEventListener("click", () => {
        calendarMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1);
        renderCalendar();
      });
      navigation.append(previousMonth, nextMonth);
      header.append(monthTitle, navigation);

      const grid = document.createElement("div");
      grid.className = "journal-calendar-grid";
      const topSeparator = document.createElement("div");
      topSeparator.className = "journal-calendar-separator";
      topSeparator.setAttribute("aria-hidden", "true");
      grid.appendChild(topSeparator);
      ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].forEach((name) => {
        const weekday = document.createElement("span");
        weekday.className = "journal-calendar-weekday";
        weekday.textContent = translate(name);
        grid.appendChild(weekday);
      });
      const separator = document.createElement("div");
      separator.className = "journal-calendar-separator";
      separator.setAttribute("aria-hidden", "true");
      grid.appendChild(separator);

      const firstOfMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1);
      const mondayOffset = (firstOfMonth.getDay() + 6) % 7;
      const firstCalendarDay = new Date(firstOfMonth.getFullYear(), firstOfMonth.getMonth(), 1 - mondayOffset);
      const todayKey = localDateKey(new Date());
      for (let index = 0; index < 42; index += 1) {
        const dayDate = new Date(firstCalendarDay.getFullYear(), firstCalendarDay.getMonth(), firstCalendarDay.getDate() + index);
        const dateKey = localDateKey(dayDate);
        const isCurrentMonth = dayDate.getMonth() === calendarMonth.getMonth();
        const day = document.createElement("button");
        day.type = "button";
        day.className = "journal-calendar-day";
        day.classList.toggle("outside-month", !isCurrentMonth);
        day.classList.toggle("is-today", dateKey === todayKey);
        day.classList.toggle("is-selected", dateKey === selectedDate);
        day.setAttribute("aria-pressed", String(dateKey === selectedDate));
        day.setAttribute("aria-label", dayDate.toLocaleDateString(currentLanguage(), { dateStyle: "full" }));
        day.textContent = String(dayDate.getDate());
        day.addEventListener("click", () => {
          selectedDate = dateKey;
          calendarMonth = new Date(dayDate.getFullYear(), dayDate.getMonth(), 1);
          date.textContent = formatTaskDateKey(selectedDate);
          calendar.hidden = true;
          date.setAttribute("aria-expanded", "false");
          renderCalendar();
        });
        grid.appendChild(day);
      }
      calendar.replaceChildren(header, grid);
    };

    date.addEventListener("click", () => {
      const open = calendar.hidden;
      calendar.hidden = !open;
      date.setAttribute("aria-expanded", String(open));
      if (open) renderCalendar();
    });
    dateField.append(date, calendar);
    const save = document.createElement("button");
    save.type = "button";
    save.className = "mobile-task-menu-item";
    save.innerHTML = MOBILE_ICONS.check;
    save.append(translate("Guardar"));
    save.addEventListener("click", () => {
      const text = title.value.trim();
      const value = selectedDate || today;
      if (!text || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
      const prefix = this.taskStatus === "todo" ? "TODO"
        : this.taskStatus === "doing" ? "DOING" : "DONE";
      const content = KanbanManager.formatBlockWithStatus(
        `${prefix} ${text}\ntask-due:: ${value}`,
        this.taskStatus
      );
      const journal = this.vault.createJournal(value);
      void this.vault.appendBlockToPage(journal.title, content).then((saved) => {
        if (saved) {
          this.closeTaskMenu();
          refresh();
        } else {
          this.showToast(translate("No se pudo guardar la tarea."));
        }
      });
    });
    menu.append(title, dateField, save);
    // El ancla es el botón «+»; el menú se coloca tras la cabecera de la
    // columna, no dentro de ella (que es un flex row).
    this.attachTaskMenu(menu, anchor.parentElement ?? anchor);
    title.focus();
  }

  private async cleanCompletedTasks(days: 7 | 30): Promise<void> {
    if (this.taskCleanInFlight) return;
    const candidates = completedTasksToRemove(
      new KanbanManager().scanTasks(this.pages, this.vault.getVersionView()).filter((task) => task.status === "done"),
      days,
      Date.now()
    );
    if (candidates.length === 0) {
      this.showToast(translate("No hay tareas completadas hace más de ese tiempo"));
      return;
    }
    const cleanConfirmed = await this.confirmAction({
      title: translate("Borrar completadas"),
      message: `¿Borrar ${candidates.length} tareas completadas hace más de ${days} días?`,
      acceptLabel: translate("Eliminar"),
      danger: true,
    });
    if (!cleanConfirmed) return;

    this.taskCleanInFlight = true;
    try {
      for (const [pageId, tasks] of groupTasksByPage(candidates, this.pages.map((page) => page.id))) {
        const page = this.pages.find((candidate) => candidate.id === pageId);
        if (!page) continue;
        const ids = tasks
          .filter((task) => {
            const location = findNodeLocation(page.blocks, task.blockId);
            return Boolean(location && /^DONE\s/i.test(location.parentList[location.index].content));
          })
          .map((task) => task.blockId);
        if (ids.length === 0) continue;
        page.blocks = removeBlocks(page.blocks, new Set(ids));
        await this.vault.savePage(page, true);
      }
      this.showToast(translate("Tareas completadas borradas"));
      this.refreshVisibleTasks();
    } finally {
      this.taskCleanInFlight = false;
    }
  }

  /**
   * Devuelve al scrim las hojas que estén montadas dentro de
   * `[data-section-view-body]`. `mountSheetInSection()` mueve el
   * `.mobile-editor` fuera de su scrim; si se vacía el cuerpo sin devolverlo,
   * el editor se pierde y esa sección ya no se puede volver a abrir (la app
   * caía de nuevo en Repaso).
   */
  private parkMountedSheets(): void {
    const body = this.root.querySelector<HTMLElement>("[data-section-view-body]");
    if (!body) return;
    const sheets: Array<[HTMLElement, string]> = [
      [this.refs.fsrsSheet, ".mobile-fsrs-editor"],
      [this.refs.decksSheet, ".mobile-decks-editor"],
      [this.refs.settingsSheet, ".mobile-settings-editor"],
    ];
    for (const [sheet, selector] of sheets) {
      const editor = body.querySelector<HTMLElement>(selector);
      if (editor) sheet.appendChild(editor);
    }
  }

  /** Marca en la sidebar la sección activa (antes Ajustes quedaba fija). */
  private syncSidebarActive(name: string): void {
    this.root
      .querySelectorAll<HTMLElement>(".mobile-sidebar-section[data-section]")
      .forEach((button) => {
        button.classList.toggle(
          "mobile-sidebar-action--accent",
          button.dataset.section === name
        );
      });
  }

  private openSidebarSection(name: string): void {
    // Si había una hoja montada como sección, devolver su markup al scrim
    // antes de limpiar el cuerpo (si no, se destruye y la sección se pierde).
    this.parkMountedSheets();
    this.currentSection = name;
    this.syncSidebarActive(name);
    this.updateTaskChip();
    // «Repaso» no abre un panel: cierra el menú y deja la vista de tarjetas.
    if (name === "review") {
      this.closeSidebarSection();
      this.closeSidebar();
      return;
    }
    if (name === "retention" || name === "decks" || name === "settings") {
      this.closeSidebarSection();
      this.closeSidebar();
      if (name === "retention") this.openFSRSSettings();
      else if (name === "decks") this.openDecks();
      else this.openSettings();
      return;
    }
    const view = this.root.querySelector<HTMLElement>("[data-section-view]");
    if (!view) return;
    this.closeSidebar();
    view.hidden = false;
    this.root.classList.add("has-section");
    this.root.querySelector<HTMLElement>(".mobile-main")?.classList.add("has-section");
    const sectionButton = this.root.querySelector<HTMLElement>(`[data-section="${name}"]`);
    const label = sectionButton?.querySelector<HTMLElement>("strong")?.textContent?.trim()
      || sectionButton?.textContent?.trim()
      || name;
    this.refs.sectionChipName.textContent = label;
    this.refs.sectionChip.hidden = false;
    this.refs.reviewControls.hidden = true;
    this.renderSidebarSection(name, view.querySelector<HTMLElement>("[data-section-view-body]"));
  }

  private closeSidebarSection(): void {
    // Devolver al scrim las hojas montadas antes de vaciar el cuerpo: si se
    // quedan dentro, `replaceChildren()` las elimina del DOM y ya no se pueden
    // volver a abrir.
    this.parkMountedSheets();
    // Igual para la limpieza de tareas.
    if (this.refs.sidebarCleanup.parentElement !== this.refs.sidebarScrim) {
      this.refs.sidebarLayout.appendChild(this.refs.sidebarCleanup);
    }
    const chipMain = this.refs.sectionChip.querySelector<HTMLElement>(".mobile-section-chip-main");
    if (chipMain && this.refs.sectionChipStatus.parentElement !== chipMain) {
      chipMain.appendChild(this.refs.sectionChipStatus);
    }
    if (this.refs.sectionChipCycle.parentElement !== this.refs.sectionChip) {
      this.refs.sectionChip.appendChild(this.refs.sectionChipCycle);
    }
    this.refs.sectionChipStatus.hidden = true;
    this.refs.sectionChipCycle.hidden = true;
    // La nueva sección arranca arriba; el scroll era el de la anterior.
    const main = this.root.querySelector<HTMLElement>(".mobile-main");
    if (main) main.scrollTop = 0;
    const scroller = this.root.querySelector<HTMLElement>(".mobile-content");
    if (scroller) scroller.scrollTop = 0;
    const view = this.root.querySelector<HTMLElement>("[data-section-view]");
    if (view) {
      view.hidden = true;
      view.querySelector<HTMLElement>("[data-section-view-body]")?.replaceChildren();
    }
    this.root.classList.remove("has-section");
    this.root.querySelector<HTMLElement>(".mobile-main")?.classList.remove("has-section");
    this.refs.sectionChip.hidden = true;
    this.refs.sectionChipName.textContent = "";
    this.refs.sidebarCleanup.hidden = true;
    this.refs.reviewControls.hidden = false;
    this.currentSection = "review";
    this.syncSidebarActive("review");
    this.updateTaskChip();
  }

  /* Retención, Mazos y Ajustes son secciones bajo el topbar compartido: se
   * reutiliza el markup de sus hojas, pero se monta dentro del panel de
   * sección en lugar de dibujar un modal que tape el topbar. */
  private mountSheetInSection(sheet: HTMLElement, label: string, name: string): void {
    const view = this.root.querySelector<HTMLElement>("[data-section-view]");
    const body = view?.querySelector<HTMLElement>("[data-section-view-body]");
    const editor = sheet.querySelector<HTMLElement>(".mobile-editor");
    if (!view || !body || !editor) return;
    this.currentSection = name;
    this.syncSidebarActive(name);
    this.updateTaskChip();
    this.closeSidebar();
    body.replaceChildren(editor);
    const main = this.root.querySelector<HTMLElement>(".mobile-main");
    if (main) main.scrollTop = 0;
    const scroller = this.root.querySelector<HTMLElement>(".mobile-content");
    if (scroller) scroller.scrollTop = 0;
    view.hidden = false;
    this.root.classList.add("has-section");
    this.root.querySelector<HTMLElement>(".mobile-main")?.classList.add("has-section");
    this.refs.sectionChipName.textContent = label;
    this.refs.sectionChip.hidden = false;
    this.refs.reviewControls.hidden = true;
    sheet.hidden = true;
    this.syncOverlayState();
  }

  private unmountSheetFromSection(sheet: HTMLElement): void {
    const editor = sheet.querySelector<HTMLElement>(".mobile-editor");
    if (editor) sheet.appendChild(editor);
    this.closeSidebarSection();
    this.syncOverlayState();
  }

  /** Confirmación de borrado de nota con diálogo propio estilo app (no diálogo del SO). */
  /** F6.2: confirmación destructiva simple para borrado de historial. */
  private async confirmDestructive(message: string): Promise<boolean> {
    return this.confirmAction({
      title: translate("Confirmar"),
      message,
      acceptLabel: translate("Continuar"),
      danger: true,
    });
  }

  /** Confirmación destructiva con el diálogo propio de la app (no el del SO). */
  private confirmAction(options: {
    title: string;
    message: string;
    acceptLabel: string;
    danger?: boolean;
  }): Promise<boolean> {
    return new Promise((resolve) => {
      const scrim = document.createElement("div");
      scrim.className = "mobile-editor-scrim mobile-confirm-scrim";
      const dialog = document.createElement("section");
      dialog.className = "mobile-editor mobile-confirm-dialog";
      dialog.setAttribute("role", "dialog");
      dialog.setAttribute("aria-modal", "true");
      dialog.setAttribute("aria-labelledby", "mobile-confirm-title");
      dialog.setAttribute("aria-describedby", "mobile-confirm-message");

      const header = document.createElement("header");
      header.className = "mobile-editor-header";
      const heading = document.createElement("h2");
      heading.id = "mobile-confirm-title";
      heading.textContent = options.title;
      header.appendChild(heading);

      const body = document.createElement("p");
      body.id = "mobile-confirm-message";
      body.className = "mobile-confirm-message";
      body.textContent = options.message;

      const actions = document.createElement("footer");
      actions.className = "mobile-editor-actions";
      const cancel = document.createElement("button");
      cancel.type = "button";
      cancel.className = "mobile-secondary";
      cancel.textContent = translate("Cancelar");
      const accept = document.createElement("button");
      accept.type = "button";
      accept.className = options.danger ? "mobile-primary mobile-danger" : "mobile-primary";
      accept.textContent = options.acceptLabel;

      const close = (confirmed: boolean): void => {
        document.removeEventListener("keydown", onKeydown, true);
        scrim.remove();
        resolve(confirmed);
      };
      const onKeydown = (event: KeyboardEvent): void => {
        if (event.key === "Escape") { event.preventDefault(); close(false); }
      };

      cancel.addEventListener("click", () => close(false));
      accept.addEventListener("click", () => close(true));
      scrim.addEventListener("click", (event) => { if (event.target === scrim) close(false); });
      document.addEventListener("keydown", onKeydown, true);

      actions.append(cancel, accept);
      dialog.append(header, body, actions);
      scrim.appendChild(dialog);
      document.body.appendChild(scrim);
      cancel.focus();
    });
  }

  private confirmDeleteNote(title: string): Promise<boolean> {
    return this.confirmAction({
      title: translate("Eliminar nota"),
      message: `${translate("¿Eliminar la nota?")} ${title}\n${translate("Esta acción no se puede deshacer.")}`,
      acceptLabel: translate("Eliminar nota"),
      danger: true,
    });
  }

  private renderSidebarSection(name: string, panel: HTMLElement | null): void {
    if (!panel) return;
    panel.replaceChildren();

    if (name === "pages") {
      // Barra de acciones: crear nota + sección de diarios (calendario portado de Desktop).
      const actions = document.createElement("div");
      actions.className = "mobile-pages-actions";
      const newNote = document.createElement("button");
      newNote.type = "button";
      newNote.className = "mobile-primary";
      newNote.textContent = translate("Nueva nota");
      newNote.addEventListener("click", () => this.createNewPageNote());
      const pagesToggle = document.createElement("button");
      pagesToggle.type = "button";
      pagesToggle.className = "mobile-secondary mobile-pages-toggle";
      pagesToggle.textContent = translate("Páginas");
      const calendarToggle = document.createElement("button");
      calendarToggle.type = "button";
      calendarToggle.className = "mobile-secondary mobile-calendar-toggle";
      calendarToggle.textContent = translate("Calendario");
      actions.append(newNote, pagesToggle, calendarToggle);

      const pagesContainer = document.createElement("div");
      pagesContainer.className = "mobile-pages-container";

      const diariesContainer = document.createElement("div");
      diariesContainer.className = "mobile-diaries-container";
      diariesContainer.hidden = true;

      // Páginas y Calendario son dos botones independientes; no se oculta uno al pulsar el otro.
      const syncToggles = (): void => {
        const calendarOpen = !diariesContainer.hidden;
        pagesToggle.classList.toggle("active", !calendarOpen);
        pagesToggle.setAttribute("aria-pressed", String(!calendarOpen));
        calendarToggle.classList.toggle("active", calendarOpen);
        calendarToggle.setAttribute("aria-pressed", String(calendarOpen));
      };
      const showPages = (): void => {
        diariesContainer.hidden = true;
        pagesContainer.hidden = false;
        syncToggles();
      };
      const showCalendar = (): void => {
        diariesContainer.hidden = false;
        pagesContainer.hidden = true;
        syncToggles();
        this.renderMobileJournalCalendar(diariesContainer);
      };
      pagesToggle.setAttribute("aria-pressed", "true");
      pagesToggle.classList.add("active");
      calendarToggle.setAttribute("aria-pressed", "false");
      pagesToggle.addEventListener("click", showPages);
      calendarToggle.addEventListener("click", showCalendar);

      const search = document.createElement("input");
      search.type = "search";
      search.className = "mobile-section-search";
      search.placeholder = translate("Buscar páginas...");
      const list = document.createElement("div");
      list.className = "mobile-pages-grid";
      const pagination = document.createElement("div");
      pagination.className = "mobile-pagination";
      const pageSize = 20;
      let pageIndex = 0;
      const render = (): void => {
        const query = search.value.trim().toLowerCase();
        const matches = this.pages.filter((page) => !query || page.title.toLowerCase().includes(query));
        const totalPages = Math.max(1, Math.ceil(matches.length / pageSize));
        if (pageIndex >= totalPages) pageIndex = totalPages - 1;
        list.replaceChildren();
        matches.slice(pageIndex * pageSize, (pageIndex + 1) * pageSize).forEach((page) => {
          const item = document.createElement("div");
          item.className = "mobile-page-item";
          const open = document.createElement("button");
          open.type = "button";
          open.className = "mobile-page-open";
          const title = document.createElement("strong");
          title.textContent = page.title;
          const meta = document.createElement("small");
          meta.textContent = `${page.blockCount ?? page.blocks.length} ${translate("bloques")}`;
          open.append(title, meta);
          open.addEventListener("click", () => this.openPageEditor(page));
          const remove = document.createElement("button");
          remove.type = "button";
          remove.className = "mobile-page-delete";
          remove.setAttribute("aria-label", `${translate("Eliminar nota")}: ${page.title}`);
          remove.title = translate("Eliminar nota");
          // Icono de borrar tokenizado (SVG en currentColor), no una «x».
          const removeIcon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
          removeIcon.setAttribute("viewBox", "0 0 24 24");
          removeIcon.setAttribute("fill", "none");
          removeIcon.setAttribute("stroke", "currentColor");
          removeIcon.setAttribute("stroke-width", "1.9");
          removeIcon.setAttribute("stroke-linecap", "round");
          removeIcon.setAttribute("stroke-linejoin", "round");
          removeIcon.setAttribute("aria-hidden", "true");
          for (const d of ["M3 6h18", "M8 6V4h8v2", "M19 6l-1 14H6L5 6", "M10 11v6", "M14 11v6"]) {
            const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
            path.setAttribute("d", d);
            removeIcon.appendChild(path);
          }
          remove.appendChild(removeIcon);
          remove.addEventListener("click", (event) => {
            event.stopPropagation();
            event.preventDefault();
            void this.confirmDeleteNote(page.title).then((confirmed) => {
              if (!confirmed) return;
              if (this.vault.deletePage(page.id)) {
                this.pages = this.vault.getPages();
                this.openSidebarSection("pages");
              }
            });
          });
          item.append(open, remove);
          list.appendChild(item);
        });
        pagination.replaceChildren();
        const previous = document.createElement("button");
        previous.type = "button";
        previous.className = "mobile-page-button";
        previous.innerHTML = MOBILE_ICONS.arrowLeft;
        previous.disabled = pageIndex === 0;
        previous.addEventListener("click", () => { pageIndex -= 1; render(); });
        const info = document.createElement("span");
        info.textContent = `${pageIndex + 1} / ${totalPages}`;
        const next = document.createElement("button");
        next.type = "button";
        next.className = "mobile-page-button";
        next.innerHTML = MOBILE_ICONS.arrowRight;
        next.disabled = pageIndex >= totalPages - 1;
        next.addEventListener("click", () => { pageIndex += 1; render(); });
        pagination.append(previous, info, next);
      };
      search.addEventListener("input", () => { pageIndex = 0; render(); });
      pagesContainer.append(search, list, pagination);
      panel.append(actions, pagesContainer, diariesContainer);
      render();
      return;
    }

    if (name === "tasks") {
      this.renderTasksSection(panel);
      return;
    }

    const info = document.createElement("p");
    info.className = "mobile-section-empty";
    if (name === "focus") {
      void this.renderFocusSection(panel);
      return;
    } else if (name === "pomodoro") {
      this.renderPomodoroPanel(panel);
      return;
    } else if (name === "about") {
      this.renderAboutSection(panel);
      return;
    } else {
      info.textContent = `${this.pages.length} ${translate("páginas en la bóveda. El historial de snapshots se gestiona en Desktop.")}`;
    }
    panel.appendChild(info);
  }

  private isSidebarOverlay(): boolean {
    return typeof window.matchMedia === "function"
      && window.matchMedia("(max-width: 479px)").matches;
  }

  private setSidebarLabel(label: string): void {
    this.refs.brand.setAttribute("aria-label", translate(label));
    this.refs.brand.setAttribute("title", translate(label));
  }

  private openSidebar(): void {
    // No desmontar la sección activa: eso revelaría la vista de Repaso debajo
    // del menú y produciría el parpadeo al pasar a otra sección.
    if (this.sidebarExpanded) return;
    this.sidebarExpanded = true;
    this.sidebarReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.refs.sidebarCleanup.hidden = true;
    this.refs.brand.setAttribute("aria-expanded", "true");
    this.setSidebarLabel("Cerrar secciones");
    // Sidebar siempre off-canvas, ancho completo, sin rail de iconos.
    // Scrim siempre activo: pulsar fuera la oculta.
    this.refs.sidebarScrim.hidden = false;
    this.refs.sidebar.classList.add("is-open", "is-expanded");
    // Cada apertura empieza por «Repaso»: el panel conserva su scroll entre usos.
    this.refs.sidebar.scrollTop = 0;
    // Crear una entrada de historial para que "atrás" cierre la sidebar.
    try { window.history.pushState({ mobileSidebar: true }, ""); } catch { /* noop */ }
    this.syncOverlayState();
    window.setTimeout(() => this.refs.learningToggle.focus({ preventScroll: true }), 30);
  }

  private closeSidebar(fromHistory = false): void {
    if (!this.sidebarExpanded) return;
    this.sidebarExpanded = false;
    this.refs.sidebarScrim.hidden = true;
    this.refs.sidebar.classList.remove("is-open", "is-expanded");
    this.refs.brand.setAttribute("aria-expanded", "false");
    this.setSidebarLabel("Abrir secciones");
    this.syncOverlayState();
    // Si se cerró sin "atrás", deshacer la entrada que creamos al abrir.
    if (!fromHistory && window.history.state?.mobileSidebar) {
      try { window.history.back(); } catch { /* noop */ }
    }
    if (this.isSidebarOverlay()) {
      const target = this.sidebarReturnFocus ?? this.refs.brand;
      target.focus({ preventScroll: true });
      this.sidebarReturnFocus = null;
    }
  }

  private openSettings(): void {
    this.closeSidebar();
    this.applyStoredFontSizes();
    this.updateLanguageButtons();
    this.mountSheetInSection(this.refs.settingsSheet, "Ajustes", "settings");
    const selected = this.refs.accentGrid.querySelector<HTMLButtonElement>(
      `[data-accent-option="${this.accent}"]`
    );
    window.setTimeout(() => selected?.focus(), 30);
  }

  private closeSettings(): void {
    this.unmountSheetFromSection(this.refs.settingsSheet);
  }

  /** Mazo cuyos ajustes se editan en la hoja FSRS. */
  private selectedFSRSDeck(): FlashcardDeck | null {
    const id = this.refs.fsrsDeckSelect.value;
    return id ? findFlashcardDeck(this.deckFile, id) : null;
  }

  /** Rellena el selector de mazo de la hoja FSRS con los mazos existentes. */
  private renderFSRSDeckSelect(): void {
    const select = this.refs.fsrsDeckSelect;
    const decks = [...this.deckFile.decks].sort(
      (left, right) => left.name.localeCompare(right.name, "es", { sensitivity: "base" })
    );
    select.replaceChildren();
    const none = document.createElement("option");
    none.value = "";
    none.textContent = "Todas las notas (mazo Todos)";
    select.appendChild(none);
    for (const deck of decks) {
      const option = document.createElement("option");
      option.value = deck.id;
      option.textContent = deck.name;
      select.appendChild(option);
    }
    select.value = this.activeDeckId ?? "";
    syncCustomSelect(select);
  }

  private renderFSRSSettings(): void {
    this.renderFSRSDeckSelect();
    this.refreshFSRSFields();
  }

  private refreshFSRSFields(): void {
    const selected = this.selectedFSRSDeck();
    const parameters = selected ? deckFSRSSettings(selected) : this.globalFSRSSettings;
    this.refs.fsrsRetention.value = String(parameters.requestRetention);
    this.refs.fsrsRetentionValue.value = `${Math.round(parameters.requestRetention * 100)}%`;
    this.refs.fsrsMaximumInterval.value = String(parameters.maximumInterval);
    this.refs.fsrsLearningSteps.value = formatLearningSteps(parameters.learningSteps);
    this.refs.fsrsRelearningSteps.value = formatLearningSteps(parameters.relearningSteps);
    this.refs.fsrsWeights.value = parameters.w.join(", ");
    this.refs.fsrsStatus.textContent = parameters.legacyWeights
      ? translate("Se conservaron los 17 pesos FSRS 4.5; FSRS 7 usa los valores predeterminados.")
      : "";
  }

  /** El ancla solo se muestra al reprogramar; el resto no la usa. */
  private updateFSRSRecalcControls(): void {
    this.refs.fsrsAnchorField.hidden =
      this.refs.fsrsRecalcAction.value !== "reschedule";
  }

  private openFSRSSettings(): void {
    if (this.busy) return;
    this.refs.fsrsStatus.textContent = "";
    this.renderFSRSSettings();
    this.refs.fsrsRecalcStatus.textContent = "";
    this.updateFSRSRecalcControls();
    this.mountSheetInSection(this.refs.fsrsSheet, translate("Retención"), "retention");
    window.setTimeout(() => this.refs.fsrsRetention.focus(), 30);
  }

  private closeFSRSSettings(): void {
    this.unmountSheetFromSection(this.refs.fsrsSheet);
  }

  private async saveFSRSSettings(useDefaults = false): Promise<void> {
    const selectedDeck = this.selectedFSRSDeck();
    const current = selectedDeck
      ? deckFSRSSettings(selectedDeck)
      : this.globalFSRSSettings;
    const learningSteps = useDefaults
      ? [...defaultFSRSParams.learningSteps]
      : parseLearningSteps(this.refs.fsrsLearningSteps.value);
    const relearningSteps = useDefaults
      ? [...defaultFSRSParams.relearningSteps]
      : parseLearningSteps(this.refs.fsrsRelearningSteps.value);
    const maximumInterval = useDefaults
      ? defaultFSRSParams.maximumInterval
      : parseMaximumInterval(this.refs.fsrsMaximumInterval.value);
    const weights = useDefaults
      ? [...defaultFSRSParams.w]
      : this.refs.fsrsWeights.value
          .split(/[,\s]+/)
          .filter(Boolean)
          .map(Number);
    if (
      !learningSteps ||
      !relearningSteps ||
      maximumInterval === null ||
      weights.length !== FSRS7_WEIGHT_COUNT ||
      weights.some((weight) => !Number.isFinite(weight) || weight < 0)
    ) {
      this.refs.fsrsStatus.textContent = translate(
        "Revisa los pasos y los 34 parámetros numéricos de FSRS."
      );
      return;
    }

    try {
      const parameters = normalizeFSRSParameters({
        ...current,
        w: weights,
        legacyWeights: undefined,
        requestRetention: useDefaults
          ? defaultFSRSParams.requestRetention
          : this.refs.fsrsRetention.valueAsNumber,
        maximumInterval,
        learningSteps,
        relearningSteps,
      });
      if (selectedDeck) {
        // Los ajustes de recálculo son propios de cada mazo.
        this.deckFile = updateFlashcardDeck(this.deckFile, selectedDeck.id, {
          fsrs: parameters,
        });
        this.deckFile = await this.deckRepository.save(
          this.vault.getActiveRootPath(),
          this.deckFile
        );
        if (selectedDeck.id === this.activeDeckId) {
          this.manager.setFSRSParameters(parameters);
          const savedDeck = this.activeDeck();
          if (savedDeck) this.manager.setDailyLimits(deckDailyLimits(savedDeck));
        }
      } else {
        // Sin mazo activo: se repasan todas las notas con los ajustes globales,
        // persistidos para que sobrevivan al reinicio de la app.
        this.globalFSRSSettings = parameters;
        saveFSRSParameters(localStorage, parameters);
        this.manager.setFSRSParameters(parameters);
      }
      this.renderFSRSSettings();
      this.refs.fsrsStatus.textContent = translate("Configuración FSRS guardada.");
      this.render();
    } catch (error) {
      console.error("No se pudo guardar la configuración FSRS:", error);
      this.refs.fsrsStatus.textContent = translate(
        "No se pudo guardar la configuración FSRS."
      );
    }
  }

  /** Ajustes FSRS de la nota: los del mazo que la contiene (si existe). */
  private pageDeckFSRSSettings(page: PageData): FSRSParameters | undefined {
    for (const deck of this.deckFile.decks) {
      if (flashcardDeckContainsPageTitle(deck, page.title)) {
        return deckFSRSSettings(deck);
      }
    }
    return undefined;
  }

  /**
   * Recálculo masivo desde Android. Usa el mismo servicio por lotes que el
   * escritorio para que la interfaz no se congele con bóvedas grandes.
   */
  private async applyFlashcardMaintenance(): Promise<void> {
    if (this.busy) return;
    const action = this.refs.fsrsRecalcAction.value as FlashcardMaintenanceAction;

    if (action === "reset" || action === "convert" || action === "reschedule") {
      const messages: Record<string, string> = {
        reset: translate(
          "Se eliminará la programación FSRS de todas las tarjetas y volverán a contar como nuevas. El historial de repasos y las estadísticas se conservan. ¿Continuar?"
        ),
        convert: translate(
          "Se convertirán las tarjetas con datos de FSRS-4.5 al formato FSRS-7. Se conservan estabilidad, dificultad, repasos, lapsos y pasos de aprendizaje; el rastro rápido se aproxima como 0.8 × estabilidad. Las tarjetas que ya son FSRS-7 no se modifican. ¿Continuar?"
        ),
        reschedule: translate(
          "Se recalcularán intervalos y vencimientos de las tarjetas en repaso según la retención FSRS actual. ¿Continuar?"
        ),
      };
      // Diálogo propio de la app en vez del confirm nativo del WebView.
      const confirmed = await this.confirmAction({
        title: translate("Recalcular propiedades"),
        message: messages[action],
        acceptLabel: translate("Continuar"),
        danger: action === "reset",
      });
      if (!confirmed) return;
    }

    this.setBusy(true);
    this.refs.fsrsRecalcButton.disabled = true;
    this.refs.fsrsRecalcAction.disabled = true;
    this.refs.fsrsAnchor.disabled = true;
    this.refs.fsrsRecalcStatus.textContent = translate("Procesando...");

    try {
      const activeCard = this.manager.getCurrentCard();
      const preserve = activeCard
        ? { cardId: activeCard.id, revealed: this.manager.isRevealed() }
        : undefined;
      const result = await runFlashcardMaintenance({
        action,
        parameters: this.manager.getFSRSParameters(),
        resolveDeckParameters: (page) => this.pageDeckFSRSSettings(page),
        pages: this.pages,
        manager: this.manager,
        anchor:
          this.refs.fsrsAnchor.value === "last-reviewed" ? "last-reviewed" : "today",
        now: new Date(),
        savePage: (page) => this.vault.savePage(page, true),
        // F6.4: reset FSRS purga del ring esas tarjetas; no toca stats.
        purgeCards: (ids) => this.reviewProgress.purgeCards(ids),
        onProgress: (progress) => {
          this.refs.fsrsRecalcStatus.textContent = `${translate("Procesando...")} ${progress.processed}/${progress.total} · ${progress.updatedCards} ${translate("actualizadas")}`;
        },
      });

      if (result.cancelled) {
        const message = translate("Recálculo cancelado.");
        this.refs.fsrsRecalcStatus.textContent = message;
        this.showToast(message);
        return;
      }

      if (result.updatedCards > 0) {
        // Conserva la tarjeta activa si sigue existiendo tras el reescaneo.
        this.clearDueRecheck();
        this.manager.scanVault(this.pages, "new-first", preserve);
        this.render();
      }

      let message =
        result.updatedCards > 0
          ? `${translate("Tarjetas actualizadas:")} ${result.updatedCards}`
          : translate("No había tarjetas que actualizar.");
      if (result.pastDueCards > 0) {
        message += ` ${translate("Aviso: algunas tarjetas quedan vencidas con el ancla actual. Usa «Desde hoy» para reprogramarlas desde ahora.")}`;
      }
      this.refs.fsrsRecalcStatus.textContent = message;
      this.showToast(message);
    } catch (error) {
      console.error("No se pudieron recalcular las propiedades de las tarjetas:", error);
      const message = translate("No se pudieron actualizar las propiedades de las tarjetas.");
      this.refs.fsrsRecalcStatus.textContent = message;
      this.showToast(message);
    } finally {
      this.setBusy(false);
      this.refs.fsrsRecalcButton.disabled = false;
      this.refs.fsrsRecalcAction.disabled = false;
      this.refs.fsrsAnchor.disabled = false;
    }
  }

  private restoreFSRSDefaults(): void {
    this.refs.fsrsRetention.value = String(defaultFSRSParams.requestRetention);
    this.refs.fsrsRetentionValue.value = `${Math.round(
      defaultFSRSParams.requestRetention * 100
    )}%`;
    this.refs.fsrsMaximumInterval.value = String(defaultFSRSParams.maximumInterval);
    this.refs.fsrsLearningSteps.value = formatLearningSteps(defaultFSRSParams.learningSteps);
    this.refs.fsrsRelearningSteps.value = formatLearningSteps(defaultFSRSParams.relearningSteps);
    this.refs.fsrsWeights.value = defaultFSRSParams.w.join(", ");
    this.saveFSRSSettings(true);
  }

  private openOcclusionEditor(card: Flashcard): void {
    if (!card.imageOcclusion) {
      this.showToast(translate("Esta tarjeta de imagen no tiene una oclusión editable."));
      return;
    }
    const target = this.findReviewTarget(card);
    if (!target) {
      this.showToast(translate("No se encontró el bloque de la tarjeta."));
      return;
    }
    const { page } = target;

    const sourceRegions = card.occlusionAllRegions?.length
      ? card.occlusionAllRegions
      : card.imageOcclusions?.length
        ? card.imageOcclusions
        : [card.imageOcclusion];
    const regions = sourceRegions.map(cloneOcclusionRegion);
    const mode = parseOcclusionMode(target.block.content);
    const source = card.imageSource || card.imageOcclusion.source;

    // Contexto para guardar (idéntico al flujo de escritorio, sin región única).
    this.occlusionEditing = {
      cardId: card.id,
      pageId: page.id,
      blockId: card.blockId,
    };

    // Limpia una instancia previa si existía.
    this.mobileOcclusionEditor?.destroy();
    this.mobileOcclusionEditor = null;

    this.refs.occlusionHost.replaceChildren();
    this.refs.occlusionEditor.hidden = false;
    this.syncOverlayState();

    this.mobileOcclusionEditor = new MobileOcclusionEditor(this.refs.occlusionHost, {
      regions,
      mode,
      source,
      resolveImageUrl: (imageSource) => this.resolveImageUrl(imageSource),
      onSave: () => { void this.saveOcclusionEditor(); },
      onCancel: () => this.closeOcclusionEditor(),
      onError: (message) => this.showToast(message),
    });
  }

  private async saveOcclusionEditor(): Promise<void> {
    const context = this.occlusionEditing;
    const editor = this.mobileOcclusionEditor;
    if (!context || !editor) return;
    const page = this.pages.find((candidate) => candidate.id === context.pageId);
    if (!page) {
      this.showToast(translate("La nota ya no está disponible."));
      return;
    }
    const location = findNodeLocation(page.blocks, context.blockId);
    if (!location) {
      this.showToast(translate("No se encontró el bloque de la tarjeta."));
      return;
    }

    const block = location.parentList[location.index];
    const previousContent = block.content;
    const regionsToSave = assignOcclusionGroupIds(editor.getRegions().map(cloneOcclusionRegion));
    const withRegions = replaceImageOcclusionsInContent(block.content, regionsToSave);
    const updatedContent = setOcclusionModeInContent(withRegions, editor.getMode());
    if (updatedContent === block.content) {
      this.closeOcclusionEditor();
      this.showToast(translate("La oclusión no cambió."));
      return;
    }
    block.content = updatedContent;

    this.refs.saveOcclusion.disabled = true;
    this.setBusy(true);
    try {
      await this.vault.savePage(page, true);
      this.history.capture(page.id, page.blocks, page.title);
      const revealed = this.manager.isRevealed();
      this.clearDueRecheck();
      this.manager.refreshCard(this.pages, context.cardId, "new-first", revealed);
      this.closeOcclusionEditor();
      this.render();
      this.showToast(translate("Oclusión guardada. Propiedades y nota intactas."));
    } catch (error) {
      block.content = previousContent;
      console.error("No se pudo guardar la oclusión:", error);
      this.showToast(translate("No se pudo guardar la oclusión. Revisa los permisos de la bóveda."));
    } finally {
      this.refs.saveOcclusion.disabled = false;
      this.setBusy(false);
    }
  }

  private closeOcclusionEditor(): void {
    this.mobileOcclusionEditor?.destroy();
    this.mobileOcclusionEditor = null;
    this.occlusionEditing = null;
    this.refs.occlusionEditor.hidden = true;
    this.refs.occlusionHost.replaceChildren();
    this.syncOverlayState();
  }

  private clearDueRecheck(): void {
    if (this.dueRecheckTimer !== null) {
      window.clearTimeout(this.dueRecheckTimer);
      this.dueRecheckTimer = null;
    }
    this.dueRecheckAt = null;
    this.dueScheduleChecked = false;
  }

  private scheduleDueRecheck(dueAtHint?: number): void {
    // Modo Aprendizaje: no persistir ni `appendDueCards`/sync-append.
    if (this.learningMode) return;
    // `historyActionInFlight` bloquea scheduling/append durante undo/redo.
    if (this.historyActionInFlight) return;
    if (dueAtHint !== undefined) {
      if (
        this.dueRecheckTimer !== null &&
        this.dueRecheckAt !== null &&
        this.dueRecheckAt <= dueAtHint
      ) return;
      this.clearDueRecheck();
      this.dueRecheckAt = dueAtHint;
    } else {
      if (this.dueRecheckTimer !== null || this.dueScheduleChecked) return;
      this.dueScheduleChecked = true;
      const nextDueMs = this.manager.getNextDueMs(Date.now(), this.learnAheadMs);
      if (nextDueMs === null) return;
      this.dueRecheckAt = nextDueMs;
    }

    const dueAt = this.dueRecheckAt;
    if (dueAt === null) return;
    const delay = Math.min(2_147_483_647, Math.max(0, dueAt - this.learnAheadMs - Date.now()));
    this.dueRecheckTimer = window.setTimeout(() => {
      this.dueRecheckTimer = null;
      this.dueRecheckAt = null;
      this.dueScheduleChecked = false;
      if (this.busy) {
        this.scheduleDueRecheck(Date.now() + 1000);
        return;
      }
      // No reañadir durante sync/rescan; `applySnapshot` reconstruye la cola.
      if (this.diskSyncInFlight) return;
      if (this.historyActionInFlight) return;
      if (this.manager.appendDueCards(new Date(), this.learnAheadMs) > 0) {
        this.render();
        return;
      }
      this.scheduleDueRecheck();
    }, delay);
  }

  private render(): void {
    const visibleCard = this.manager.getCurrentCard();
    if (visibleCard) this.manager.materializeCard(visibleCard);
    // Pending/unique; no `getCardsCount` raw inflado por `appendDueCards`.
    const totalUnique = this.manager.getUniqueCardCount();
    const index = this.manager.getReviewedEntryCount();
    const card = this.manager.getCurrentCard();
    const revealed = this.manager.isRevealed();

    this.refs.card.classList.toggle("is-revealed", revealed);
    this.refs.card.classList.toggle("is-cloze", card?.cardType === "cloze");
    this.refs.card.classList.toggle("is-basic", card?.cardType === "basic");
    this.refs.question.replaceChildren();
    this.refs.question.hidden = false;
    this.refs.answer.replaceChildren();
    this.refs.answer.hidden = true;
    this.refs.empty.hidden = true;
    this.refs.ratings.hidden = true;
    this.refs.reveal.hidden = false;
    this.refs.edit.hidden = true;
    this.refs.type.hidden = false;
    // La nota se muestra junto al bloque parental, como en Desktop.
    this.refs.source.hidden = true;
    this.refs.fsrs.hidden = true;
    this.refs.leech.hidden = true;
    this.refs.parent.hidden = true;
    this.refs.parent.textContent = "";
    const historyPage = this.currentHistoryPage();
    const currentCard = this.manager.getCurrentCard();
    if (historyPage) {
      if (this.lastHistoryPageId !== historyPage.id || this.lastHistoryCardId !== (currentCard?.id || null)) {
        this.history.clearPage(historyPage.id);
        this.historySeeded.delete(historyPage.id);
        this.lastHistoryPageId = historyPage.id;
        this.lastHistoryCardId = currentCard?.id || null;
      }
      this.seedHistoryFor(historyPage);
    } else {
      this.lastHistoryCardId = null;
    }
    this.updateHistoryButtons();

    if (!card) {
      // T23: si la cola terminó pero ya venció alguna tarjeta programada, se
      // reincorpora y se sigue repasando sin pulsar "Actualizar".
      if (
        !this.diskSyncInFlight &&
        !this.busy &&
        !this.historyActionInFlight &&
        this.dueRecheckTimer === null &&
        !this.dueScheduleChecked &&
        this.manager.appendDueCards(new Date(), this.learnAheadMs) > 0
      ) {
        this.render();
        return;
      }
      this.scheduleDueRecheck();
      const filter = this.manager.getPageFilter();
      if (filter && filter.length === 0) {
        this.showEmpty(
          "Sin notas seleccionadas",
          "Abre Mazos con el botón ☰ y elige qué quieres repasar."
        );
      } else {
        this.showEmpty(
          "Todo al día",
          this.manager.getAllCardsCount() === 0
            ? "No hay tarjetas en esta bóveda. Abre otra carpeta para repasar sus notas."
            : "No hay tarjetas pendientes. Vuelve más tarde o actualiza la bóveda."
        );
      }
      return;
    }

    this.scheduleDueRecheck();
    const progress = totalUnique > 0 ? (index / totalUnique) * 100 : 0;
    // Pending only; no `index + 1 / raw total`.
    this.refs.counter.textContent = `${this.manager.getPendingCount()}`;
    this.refs.progress.style.width = `${progress}%`;
    this.refs.progress.parentElement?.setAttribute("aria-valuenow", String(Math.round(progress)));
    this.ribbonCardProgress = totalUnique > 0 ? index / totalUnique : 0;
    this.updateRibbons();
    this.refs.type.textContent = card.cardType === "image-occlusion"
      ? "IMAGEN"
      : card.cardType === "cloze"
        ? "CLOZE"
        : "BÁSICA";
    this.refs.source.textContent = card.pageTitle;
    this.refs.fsrs.textContent = this.learningMode
      ? translate("Aprendizaje · sin guardar")
      : `S ${card.fsrs.stability}d · D ${card.fsrs.difficulty} · ${card.fsrs.reps} reps`;
    this.refs.leech.hidden = !card.leeched;
    this.refs.leech.textContent = translate("Sanguijuela");
    this.refs.leech.title = translate("Tarjeta marcada como sanguijuela; reactívala para quitar la marca");
    this.refs.suspended.hidden = !card.suspended;
    this.refs.suspended.textContent = translate("Suspendida");
    this.refs.suspended.title = translate("Tarjeta suspendida: no entra en la cola hasta reactivarla");
    const parentContent = card.parentContent?.trim() || "";
    this.refs.parent.replaceChildren();
    const context = document.createElement("span");
    context.textContent = card.pageTitle;
    if (parentContent) {
      const arrow = document.createElement("span");
      arrow.className = "mobile-parent-arrow";
      arrow.setAttribute("aria-hidden", "true");
      arrow.innerHTML =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m13 6 6 6-6 6"/></svg>';
      const text = document.createElement("span");
      text.innerHTML = sanitizeHtml(parentContent);
      this.hydrateCardImages(text);
      context.append(arrow, text);
    }
    this.refs.parent.appendChild(context);
    this.refs.parent.hidden = false;

    if (card.cardType === "image-occlusion") {
      this.refs.question.appendChild(this.createImagePreview(card, revealed));
    } else if (card.cardType === "cloze" && revealed) {
      // En cloze la respuesta ya contiene el texto completo con los huecos
      // resueltos; mostrar también la pregunta duplicaría la tarjeta.
      this.refs.question.hidden = true;
      this.refs.answer.innerHTML = sanitizeHtml(card.answer);
      this.hydrateCardImages(this.refs.answer);
      this.refs.answer.hidden = false;
    } else {
      this.refs.question.innerHTML = sanitizeHtml(card.question);
      this.hydrateCardImages(this.refs.question);
      if (revealed) {
        this.refs.answer.innerHTML = sanitizeHtml(card.answer);
        this.hydrateCardImages(this.refs.answer);
        this.refs.answer.hidden = false;
      }
    }

    this.refs.edit.hidden = false;
    this.refs.edit.textContent = card.cardType === "image-occlusion"
      ? "Editar oclusión"
      : "Editar tarjeta";
    this.refs.reveal.hidden = revealed;
    this.refs.ratings.hidden = !revealed;

    const previews = this.manager.getRatingPreviews();
    if (previews) {
      this.root.querySelectorAll<HTMLElement>("[data-interval]").forEach((element) => {
        const rating = Number(element.dataset.interval) as FSRSRating;
        element.textContent = previews[rating].intervalText;
      });
    }
  }

  private showEmpty(title: string, detail: string): void {
    this.refs.empty.hidden = false;
    this.refs.emptyTitle.textContent = title;
    this.refs.emptyDetail.textContent = detail;
    this.refs.type.hidden = true;
    this.refs.source.hidden = true;
    this.refs.fsrs.hidden = true;
    this.refs.leech.hidden = true;
    this.refs.parent.hidden = true;
    this.refs.parent.textContent = "";
    this.refs.reveal.hidden = true;
    this.refs.ratings.hidden = true;
    this.refs.edit.hidden = true;
    this.refs.counter.textContent = `${this.manager.getCards().length} tarjetas`;
    this.refs.progress.style.width = "100%";
    this.refs.progress.parentElement?.setAttribute("aria-valuenow", "100");
    this.ribbonCardProgress = 1;
    this.updateRibbons();
  }

  private createImagePreview(card: Flashcard, revealed: boolean): HTMLDivElement {
    const viewport = document.createElement("div");
    viewport.className = "mobile-image-viewport";

    const imageRow = document.createElement("div");
    imageRow.className = "mobile-image-row";
    viewport.appendChild(imageRow);

    const scroller = document.createElement("div");
    scroller.className = "mobile-image-scroller";
    imageRow.appendChild(scroller);

    const preview = document.createElement("div");
    preview.className = "mobile-image-preview";
    scroller.appendChild(preview);

    // Zoom de repaso: la imagen y la capa de máscaras escalan en la misma
    // proporción (las máscaras son fracciones del tamaño del dibujo), así
    // que siguen tapando el cloze en cualquier aumento.
    let zoom = 1;
    let baseHeight: number | null = null;
    const ZOOM_MIN = 1;
    const ZOOM_MAX = 4;
    const ZOOM_STEP = 0.25;

    const zoomLabel = document.createElement("output");
    zoomLabel.className = "mobile-image-zoom-value";
    const zoomOutButton = document.createElement("button");
    zoomOutButton.type = "button";
    zoomOutButton.className = "mobile-image-zoom-button";
    zoomOutButton.title = "Reducir";
    zoomOutButton.innerHTML = MOBILE_ICONS.minus;
    zoomOutButton.disabled = true;
    const zoomInButton = document.createElement("button");
    zoomInButton.type = "button";
    zoomInButton.className = "mobile-image-zoom-button";
    zoomInButton.title = "Ampliar";
    zoomInButton.innerHTML = MOBILE_ICONS.plus;
    zoomInButton.disabled = true;

    const zoomWrap = document.createElement("div");
    zoomWrap.className = "mobile-image-zoom-controls";
    zoomWrap.append(zoomOutButton, zoomLabel, zoomInButton);
    // Arranque desactivado: los botones solo se activan cuando la imagen
    // carga de verdad (con error o pendiente no hay nada que ampliar).
    zoomWrap.hidden = true;

    const image = document.createElement("img");
    image.alt = "Imagen de la tarjeta";
    image.decoding = "async";
    preview.appendChild(image);

    const applyZoom = (next: number): void => {
      zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, next));
      zoomLabel.innerText = `${Math.round(zoom * 100)}%`;
      if (zoom === 1) {
        image.style.removeProperty("height");
        image.style.removeProperty("max-height");
        image.style.removeProperty("max-width");
        preview.style.removeProperty("max-width");
        viewport.classList.toggle("is-zoomed", false);
        zoomInButton.disabled = true;
        zoomOutButton.disabled = false;
      } else if (baseHeight !== null && baseHeight > 0) {
        image.style.maxHeight = "none";
        image.style.maxWidth = "none";
        image.style.height = `${Math.round(baseHeight * zoom)}px`;
        preview.style.maxWidth = "none";
        viewport.classList.toggle("is-zoomed", true);
        zoomInButton.disabled = zoom >= ZOOM_MAX;
        zoomOutButton.disabled = zoom <= ZOOM_MIN;
      }
    };

    const allRegions = card.occlusionAllRegions?.length
      ? card.occlusionAllRegions
      : card.imageOcclusions?.length
        ? card.imageOcclusions
        : card.imageOcclusion
          ? [card.imageOcclusion]
          : [];
    const visibleMasks = selectOcclusionMasks(
      allRegions,
      card.imageOcclusion,
      card.occlusionMode ?? "hide-one",
      revealed
    );

    const layer = document.createElement("div");
    layer.className = "mobile-image-mask-layer";
    preview.appendChild(layer);

    image.addEventListener("load", () => {
      layer.replaceChildren();
      if (visibleMasks.length > 0) {
        appendOcclusionMasks(
          layer,
          visibleMasks,
          image,
          "image-occlusion-mask",
          revealed ? undefined : (card.imageOcclusions?.length ? card.imageOcclusions : card.imageOcclusion),
          // La capa se estira con la imagen: el zoom mantiene las máscaras
          // alineadas con su zona.
          true
        );
      }
      baseHeight = image.clientHeight;
      zoomWrap.hidden = false;
      zoomInButton.disabled = false;
      if (zoom !== 1) applyZoom(zoom);
    }, { once: true });
    image.addEventListener("error", () => {
      preview.classList.add("has-error");
      const error = document.createElement("p");
      error.className = "mobile-image-error";
      error.textContent = "No se pudo cargar la imagen de esta tarjeta.";
      preview.appendChild(error);
    }, { once: true });

    zoomInButton.addEventListener("click", () => applyZoom(zoom + ZOOM_STEP));
    zoomOutButton.addEventListener("click", () => applyZoom(zoom - ZOOM_STEP));
    zoomLabel.addEventListener("dblclick", () => applyZoom(1));

    // Pan por arrastre cuando el zoom saca parte de la imagen del contenedor.
    viewport.addEventListener("pointerdown", (event) => {
      if (!viewport.classList.contains("is-zoomed")) return;
      if (scroller.scrollWidth <= scroller.clientWidth && scroller.scrollHeight <= scroller.clientHeight) return;
      const startLeft = scroller.scrollLeft;
      const startTop = scroller.scrollTop;
      const startX = event.clientX;
      const startY = event.clientY;
      viewport.classList.add("is-panning");
      viewport.setPointerCapture(event.pointerId);
      const onMove = (moveEvent: PointerEvent): void => {
        moveEvent.preventDefault();
        scroller.scrollLeft = startLeft + startX - moveEvent.clientX;
        scroller.scrollTop = startTop + startY - moveEvent.clientY;
      };
      const onEnd = (): void => {
        viewport.classList.remove("is-panning");
        viewport.removeEventListener("pointermove", onMove);
        viewport.removeEventListener("pointerup", onEnd);
        viewport.removeEventListener("pointercancel", onEnd);
      };
      viewport.addEventListener("pointermove", onMove);
      viewport.addEventListener("pointerup", onEnd);
      viewport.addEventListener("pointercancel", onEnd);
    });

    imageRow.appendChild(zoomWrap);

    void this.resolveImageUrl(card.imageSource)
      .then((url) => {
        if (url) image.src = url;
        else preview.classList.add("has-error");
      })
      .catch((error: unknown) => {
        console.error("No se pudo resolver la imagen de la tarjeta:", error);
        preview.classList.add("has-error");
      });

    return viewport;
  }

  /** Resuelve las imágenes de los bullets hijos de una flashcard. */
  private hydrateCardImages(container: HTMLElement | null): void {
    if (!container) return;
    for (const image of Array.from(container.querySelectorAll<HTMLImageElement>("img[data-image-source]"))) {
      const source = image.dataset.imageSource;
      if (!source) continue;
      void this.resolveImageUrl(source).then(
        (url) => { if (url) image.src = url; },
        (error: unknown) => console.debug("No se pudo cargar una imagen de la tarjeta:", source, error)
      );
    }
  }

  /**
   * Comprueba que una URL de imagen carga de verdad. En algunos equipos la
   * URL del protocolo `asset:` no está disponible aunque `resolve_image_path`
   * sí devuelva la ruta canónica; en ese caso hay que caer a la lectura nativa
   * por IPC (igual que hace `resolveDisplayImageUrl` en escritorio).
   */
  private async resolveImageUrl(source?: string): Promise<string | null> {
    if (!source) return null;
    const remoteUrl = resolveAllowedRemoteImageUrl(source);
    if (remoteUrl) return remoteUrl;
    if (
      isRemoteImageSource(source) ||
      /^(?:data:|blob:|[a-z][a-z0-9+.-]*:)/i.test(source) && !/^[a-z]:[\\/]/i.test(source)
    ) {
      return null;
    }

    const cached = this.imageUrls.get(source);
    if (cached) return cached;
    const cachedFallback = this.imageFallbackUrls.get(source);
    if (cachedFallback) return cachedFallback;

    // Si los escapes URI no son válidos se conserva la ruta literal.
    const decoded = decodeImageSource(source);

    if (!isTauri()) {
      // Modo web (sin Tauri): los adjuntos `assets/…` se guardan como blobs en
      // IndexedDB; resolver a URL de objeto cargable (como hace escritorio).
      // Antes se devolvía `decoded` crudo y la imagen (y la oclusión) no cargaba.
      const webUrl = await getWebAttachmentUrl(decoded);
      if (webUrl) return webUrl;
      const cachedWeb = this.imageUrls.get(source);
      if (cachedWeb) return cachedWeb;
      this.imageUrls.set(source, decoded);
      return decoded;
    }

    const root = this.vault.getActiveRootPath();
    if (isSafVaultRoot(root)) {
      // SAF no tiene rutas de filesystem: el backend resuelve el document URI.
      const relative = decoded.replace(/^\.\//, "").replace(/\\/g, "/");
      try {
        const bytes = await invoke<number[]>("read_image_data", { source: relative });
        const extension = decoded.split(/[?#]/, 1)[0].split(".").pop()?.toLowerCase() || "png";
        const url = createImageBlobUrl(bytes, extension);
        this.imageFallbackUrls.set(source, url);
        return url;
      } catch (error) {
        console.error("No se pudo leer la imagen SAF de la tarjeta:", error);
        return null;
      }
    }

    const absolute = /^(?:\/|[a-z]:[\\/])/i.test(decoded)
      ? decoded
      : root
        ? await join(root, decoded.replace(/^\.\//, "").replace(/\\/g, "/"))
        : decoded;

    // Tauri (p. ej. Linux/WebKitGTK) puede responder 403 a `asset://`. El
    // probe `<img>` (`imageUrlLoads`) dispara un `[Error] 403` nativo en
    // consola y siempre cae al fallback; se omite el ruido. `read_image_data`
    // (Rust, `resolve_vault_path`) siempre lee el archivo → `blob:` fiable.
    try {
      const bytes = await invoke<number[]>("read_image_data", { source: absolute });
      const extension = decoded.split(/[?#]/, 1)[0].split(".").pop()?.toLowerCase() || "png";
      const url = createImageBlobUrl(bytes, extension);
      this.imageFallbackUrls.set(source, url);
      return url;
    } catch (error) {
      console.error("No se pudo leer la imagen de la tarjeta:", error);
      return null;
    }
  }

  private setBusy(busy: boolean): void {
    this.busy = busy;
    this.root.classList.toggle("is-busy", busy);
    this.root.setAttribute("aria-busy", String(busy));
    this.refs.vaultButton.disabled = busy;
    this.refs.refreshButton.disabled = busy;
    this.root
      .querySelectorAll<HTMLButtonElement>("[data-action='decks'], [data-action='new-deck']")
      .forEach((button) => {
        button.disabled = busy;
      });
    // `rate()` descarta el tap mientras persiste: el control debe reflejarlo
    // en vez de aceptar un clic que no hace nada (en SAF el guardado tarda).
    this.root.querySelectorAll<HTMLButtonElement>("[data-action='rate']").forEach((button) => {
      button.disabled = busy;
    });
    this.updateHistoryButtons();
  }

  private initUpdateSettings(): void {
    if (this.updateUiReady) return;
    this.updateUiReady = true;

    // En Android el actualizador descarga el APK y el backend lo guarda en
    // Descargas/SinNotas; la instalación sigue siendo manual. Solo se oculta
    // en plataformas sin flujo de actualización.
    if (getUpdatePlatform() === "unsupported") {
      this.refs.updateBlock.hidden = true;
      return;
    }

    void getCurrentVersion().then((version) => {
      if (version) this.refs.updateCurrentVersion.textContent = version;
    });

    subscribeUpdateState((state) => this.renderUpdateState(state));
    this.refs.updateCheckButton.addEventListener("click", () => {
      void checkForUpdates();
    });
    this.refs.updateInstallButton.addEventListener("click", () => {
      void installAvailableUpdate();
    });
  }

  private renderUpdateState(state: UpdateState): void {
    this.refs.updateCurrentVersion.textContent = state.currentVersion || "—";
    this.refs.updateAvailable.hidden = !state.newVersion;
    this.refs.updateNewVersion.textContent = state.newVersion ?? "—";

    const busy = state.status === "checking" || state.status === "downloading";
    this.refs.updateCheckButton.disabled = busy;
    this.refs.updateCheckButton.textContent =
      state.status === "checking" ? "Buscando…" : "Buscar actualizaciones";
    this.refs.updateInstallButton.hidden = state.status !== "available";
    this.refs.updateInstallButton.disabled = busy;

    this.refs.updateStatus.textContent = state.message ?? "";
    this.refs.updateStatus.dataset.status = state.status;

    const showProgress =
      state.status === "downloading" ||
      (state.status === "ready" && state.progress !== null);
    this.refs.updateProgress.hidden = !showProgress;
    this.refs.updateProgressLabel.hidden = !showProgress;
    if (showProgress) {
      if (state.progress === null) this.refs.updateProgress.removeAttribute("value");
      else this.refs.updateProgress.value = state.progress;
      const percent = state.progress === null ? "" : ` · ${Math.round(state.progress * 100)} %`;
      this.refs.updateProgressLabel.textContent =
        state.totalBytes > 0
          ? `${formatBytes(state.receivedBytes)} / ${formatBytes(state.totalBytes)}${percent}`
          : `${formatBytes(state.receivedBytes)}${percent}`;
    }

    this.refs.updateNotesWrap.hidden = !state.notes;
    this.refs.updateNotes.textContent = state.notes;

    // Avisar una sola vez cuando termina la descarga o aparece un error, sin
    // tapar la interfaz con toasts repetidos en cada actualización de progreso.
    if (state.status !== this.lastUpdateStatus) {
      if (state.status === "ready" && state.message) this.showToast(state.message);
      else if (state.status === "error" && state.message) this.showToast(state.message);
      this.lastUpdateStatus = state.status;
    }
  }

  private showToast(message: string): void {
    this.refs.toast.textContent = message;
    this.refs.toast.classList.add("is-visible");
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.refs.toast.classList.remove("is-visible");
      this.toastTimer = null;
    }, 3600);
  }
}

/** Monta la experiencia de repaso exclusiva para la APK Android/iOS. */
export function mountMobileReviewApp(): void {
  new MobileReviewApp().mount();
  // El idioma guardado se aplica también en la vista móvil. El observador de
  // i18n traduce el contenido que se renderiza de forma dinámica.
  initializeLocalization();
}

// Añadir navegación a todas las páginas en modo móvil
