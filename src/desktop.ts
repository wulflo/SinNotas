import {
  BlockNode,
  PageData,
  PageRevision,
  ViewType,
  CursorState,
  TypographyType,
  KanbanStatus,
  ImageOcclusionRegion,
  Flashcard,
  KanbanTask,
  SnapshotState,
  SnapshotActiveNote,
  VaultCacheDelta,
  Backlink,
  PdfListItem,
} from "./types";
import "katex/dist/katex.min.css";
import DOMPurify from "dompurify";
import "./style.css";
import "./pdf.css";
import { hideAppSplash } from "./splash";
import {
  insertBlockAfter,
  insertBlocksAfter,
  enterAtEnd,
  generateId,
  splitBlock,
  indentBlock,
  outdentBlock,
  deleteOrMergeBlock,
  moveBlockUp,
  moveBlockDown,
  removeBlock,
  insertImageBlockAfter,
  toggleTaskStatus,
  applyFormatting,
  clearFormatting,
  toggleCollapse,
  getFlatVisibleBlocks,
  findNodeLocation,
  getAllBlocksFlat,
  getSelectedBlockRoots,
  getHighestSelectedRoot,
  moveBlocksTo,
  removeBlocks,
  cloneTree,
  indentBlocks,
  outdentBlocks,
} from "./editor/tree-engine";
import { DocumentHistory } from "./editor/history";
import { VaultStore, isMetadataOnlyBoot } from "./store/vault";
import { applyPinnedFrontmatter, writePinnedToFrontmatter } from "./store/pinned-frontmatter";
import {
  DECK_SEPARATOR,
  hasInvalidDeckTitleCharacters,
  normalizeDeckTitle,
  sanitizeDeckTitle,
  splitDeckTitle,
} from "./deck-title";
import {
  buildDeckTree,
  collectDeckPageTitles,
  compareDeckNodesByName,
  flattenDeckRows,
  getDeckSelectionState,
  normalizeDeckSearchText,
  searchDeckTree,
  sortDeckTree,
  visibleDeckRoots,
  type DeckNode,
  type DeckTree,
} from "./views/flashcard-decks";
import {
  ReviewProgressStore,
  persistReviewSnapshotTransition,
  type ReviewProgressEvent,
} from "./store/review-progress";
import { purgeLegacyReviewLogsOnce } from "./store/legacy-review-purge";
import {
  FLASHCARD_DECK_NAME_MAX_LENGTH,
  addFlashcardDeck,
  deleteFlashcardDeck,
  deckFSRSSettings,
  emptyFlashcardDeckFile,
  findFlashcardDeck,
  flashcardDeckContainsPageTitle,
  flashcardDeckPageTitlesEqual,
  mergeFlashcardDeckSelection,
  normalizeFlashcardDeckName,
  resolveFlashcardDeckPageTitles,
  updateFlashcardDeck,
  validateFlashcardDeckName,
  type FlashcardDeck,
  type FlashcardDeckFile,
} from "./store/flashcard-decks";
import { FlashcardDeckRepository } from "./store/flashcard-deck-storage";
import { deckDailyLimits, normalizeDailyLimits, writeDailyLimits } from "./store/flashcard-limits";
import {
  readPageScopeSettings,
  writePageScopeSettings,
  type FlashcardPageScope,
  type FlashcardPageScopeSettings,
} from "./store/flashcard-page-scope";
import {
  deckLeechAction,
  deckLeechThreshold,
  isLeechLapses,
  isLeechPage,
  markLeechFrontmatter,
  markSuspendedFrontmatter,
  clearSuspendedFrontmatter,
  markSuspendedBlock,
  clearSuspendedBlock,
  normalizeLeechThreshold,
  writeLeechThreshold,
  writeLeechAction,
  normalizeLeechAction,
} from "./editor/leech";
import { collectOutgoingLinks } from "./store/wikilinks";
import { connectedPageTitles, referenceGraphPages } from "./views/graph-neighborhood";
import { renderBacklinkSnippetHtml, wireBacklinkWikilinks } from "./views/backlink-render";
import {
  appendToFlashcardFilterGroup,
  countFlashcardFilterLeaves,
  createFlashcardFilterId,
  emptyFlashcardFilterGroup,
  FLASHCARD_FILTER_FIELDS,
  FLASHCARD_FILTER_VALUES,
  flashcardStateBucket,
  matchesFlashcardFilter,
  normalizeFlashcardFilterTree,
  removeFlashcardFilterNode,
  updateFlashcardFilterNode,
  type FlashcardFilterField,
  type FlashcardFilterNode,
} from "./views/flashcard-filters";
import { createRenderedSnippet } from "./views/snippet-highlight";
import { installHorizontalScrollbar } from "./views/horizontal-scrollbar";
import { TAG_RESULTS_LIMIT, TagSearchIndex, type TagMatch } from "./views/tag-search";
import { createOutgoingLinkIcon, createPageIcon } from "./views/page-icon";
import {
  configureJournalsView,
  localDateKey,
  pageDisplayTitle,
  renderJournalsView,
} from "./views/journals-view";
import {
  configureAllPagesView,
  renderAllPagesView,
  resetAllPagesPage,
} from "./views/all-pages-view";
import { openEquationEditor } from "./views/equation-editor";
import { findEquationAtCaret, insertEquationText } from "./editor/equation-text";
import { allPagesPropertyKeys, editableAllPagesYaml, normalizeAllPagesYaml, pagePropertyValue, updateAllPagesYamlProperty } from "./views/all-pages-properties";
import {
  checkboxValue,
  isCheckboxChecked,
  mergePropertyRowsIntoYaml,
  propertyRowsFromYaml,
  type PropertyRow,
} from "./views/property-rows";
import {
  configureGraphSettingsUi,
  syncGraphSettingsUi,
  syncGraphSettingsUiIfPanelOpen,
} from "./views/graph-settings-ui";
import { closeCardEditor, configureCardEditor, openCardEditorFor } from "./review/card-editor";
import { showToast } from "./ui/toast";
import { needsEditorHydration, shouldRenderEditorOnBoot } from "./boot-invariants";
import {
  configureNavigationHistory,
  readLastNavigation,
  recordNavigationHistory,
  resetNavigationHistory,
} from "./ui/navigation-history";
import {
  createImageBlobUrl,
  imageUrlLoads as probeImageUrl,
} from "./views/image-source";
import { selectSidebarPages } from "./store/sidebar-selection";
import {
  ContentSearchIndex,
  visibleBlockText,
  fold,
  locateMatch,
  type ContentHit,
} from "./store/content-search";
import { readImage as readClipboardImage, readText as readClipboardText, writeText as writeTauriClipboardText } from "@tauri-apps/plugin-clipboard-manager";
import { convertFileSrc, invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { join } from "@tauri-apps/api/path";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { platform } from "@tauri-apps/plugin-os";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  serializePageAsPlainText,
} from "./store/export";
import { GraphView } from "./views/graph-view";
import {
  FlashcardsManager,
  parseIsoMs,
  type CardScheduleSnapshot,
  type FlashcardReviewOrder,
  type FlashcardPageStats,
} from "./views/flashcards-manager";
import { FlashcardLoader, type FlashcardLoadProgress } from "./views/flashcard-loader";
import { KanbanManager } from "./views/kanban-view";
import { completedTasksToRemove, groupTasksByPage } from "./views/kanban-cleanup";
import {
  findReviewCardTarget,
  locateReviewBlock as locateReviewBlockShared,
  reviewCardIdForBlock,
} from "./views/review-target";
import { PdfReaderView } from "./views/pdf-view";
import { BibliographyView, type BibliographyHost } from "./views/bibliography-view";
import {
  applyBibliographyPatch,
  bibliographyItemFromPage,
  bibliographyWikilink,
  createBibliographyFrontmatter,
  createBibliographyNoteFrontmatter,
  bibliographyNoteParent,
  isBibliographyNotePage,
  setBibliographyNoteParent,
  type BibliographyItem,
  type BibliographyPatch,
  type CreateBibliographyInput,
} from "./views/bibliography";
import { lookupBibliography } from "./views/bibliography-lookup";
import "./bibliography.css";
import { VirtualList } from "./views/virtual-list";
import { ConceptMapView } from "./views/concept-map-view";
import { migrateSelect, syncCustomSelect } from "./views/custom-select";
import {
  buildReviewHeatmapQuipuFromMonths,
  buildReviewHeatmapYearFromStats,
  defaultHeatmapStart,
} from "./views/review-heatmap";
import { describeQuery, getVisibleBlockContent, runQuery, splitTaskPrefix, type QueryResult } from "./views/query-results";
import {
  buildQuerySuggestions,
  queryTokenBeforeCaret,
  type QuerySuggestion,
} from "./views/query-suggestions";
import {
  fetchRemoteImageCmd,
  findBacklinksPageCmd,
  type BacklinkPage,
} from "./tauri/commands";
import {
  isFlashcardBlockContent,
  removeFlashcardMarkers,
  splitBlockProperties,
} from "./editor/flashcard-markers";
import { resolveCardTargetIds } from "./editor/flashcard-target";
import { FSRS7_WEIGHT_COUNT, defaultFSRSParams, FSRSRating, type FSRSParameters } from "./editor/fsrs";
import {
  formatLearningSteps,
  loadFSRSParameters,
  normalizeFSRSParameters,
  parseLearningSteps,
  parseMaximumInterval,
  saveFSRSParameters,
} from "./editor/fsrs-settings";
import { simulateReviewLoad } from "./editor/load-simulator";
import {
  runFlashcardMaintenance,
  type FlashcardMaintenanceAction,
} from "./views/flashcard-maintenance";
import {
  CONTROLLER_TYPE_OPTIONS,
  GamepadListener,
  buttonLabelsFor,
  conflictingGamepadBindings,
  firstConnectedGamepad,
  legacyGamepadBinding,
  parseGamepadProfile,
  serializeGamepadProfile,
  type ControllerType,
  type GamepadActionId,
  type GamepadProfile,
} from "./gamepad";
import { renderMarkdownToHtml, sanitizeHtml, stripCardTag, stripSystemProperties } from "./editor/markdown";
import {
  isAllowedRemoteImageUrl,
  isRemoteImageSource,
  resolveAllowedRemoteImageUrl,
  sanitizeRemoteImageUrl,
} from "./editor/url-safety";
import {
  buildAttachmentMarkdown,
  parseImageAttachment,
  resolveEditedAttachment,
} from "./editor/image-attachment";
import { isUserScrollKey, scrollTopPreservingAnchor } from "./editor/scroll-restore";
import { sanitizePastedHtmlToMarkdown } from "./editor/paste-sanitizer";
import { insertPlainTextAtSelection } from "./editor/plain-text-paste";
import { normalizeRasterImageFile } from "./editor/image-bytes";
import {
  getWebAttachmentUrl,
  isWebAttachmentSource,
  saveWebAttachment,
  saveWebAttachmentAt,
} from "./services/web-attachments";
import { installSeedImage } from "./services/seed-image";
import { findMatchesInBlocks, type NoteMatch } from "./editor/note-search";
import {
  installNoteScrollNav,
  type NoteScrollNavController,
} from "./editor/note-scroll-nav";
import {
  editMarkdownTableCell,
  editMarkdownTable,
  escapeTableCell,
  findMarkdownTableRanges,
  type MarkdownTableModel,
  type TableEditAction,
} from "./editor/markdown-table";
import {
  appendOcclusionMasks,
  normalizeImageOcclusionRegion,
  occlusionFitScale,
  occlusionRegionsMatch,
  groupOcclusionRegions,
  nextOcclusionGroupId as nextOcclusionGroupIdFor,
  occlusionGroupFrames,
  occlusionHandleIndices,
  ungroupOcclusionRegions,
  parseImageOcclusions,
  parseOcclusionMode,
  saveBlockImageOcclusionsInContent,
  selectOcclusionMasks,
  setOcclusionModeInContent,
  assignOcclusionGroupIds,
} from "./editor/image-occlusion";
import { renderMathToHtml } from "./editor/math";
import {
  buildReviewAnalyticsFromStats,
  statsReferenceForYear,
} from "./views/review-analytics";
import { buildFocusAnalytics } from "./views/focus-analytics";
import { renderStatsChart } from "./views/stats-chart";
import { loadFlashcardsFromIndex } from "./views/flashcard-index-loader";
import { SurfaceSplash } from "./surface-splash";
import { buildPomodoroBeads, renderPomodoroBeads } from "./views/pomodoro-beads";
import { pomodoroHeadbarState } from "./views/pomodoro-headbar";
import { formatPomodoroClock, pomodoroRemainingSeconds, type PomodoroState } from "./editor/pomodoro-state";
import {
  FocusCommitTracker,
  FOCUS_SAVE_MODE_STORAGE_KEY,
  normalizeFocusSaveMode,
  PomodoroStore,
  readFocusSaveMode,
  shouldCommitFocusOnComplete,
} from "./store/pomodoro";
import {
  detectProgressProblems,
  progressMaintenanceBackend,
  repairProgressProblems,
} from "./store/progress-maintenance";
import type { FocusStatsDay } from "./editor/pomodoro-stats";
import type { LogDeleteScope } from "./store/log-scope";
import packageInfo from "../package.json";
import { currentLanguage, initializeLocalization, onLanguageChange, translate } from "./i18n";
import { getBinding, matchesShortcut } from "./shortcuts";
import {
  refreshShortcutModalBindings,
  renderShortcutSettings,
} from "./settings/shortcuts-ui";
import { normalizeRatingKeys } from "./editor/rating-keys";
import {
  checkForUpdates,
  detectInstallKind,
  getCurrentVersion,
  getStoreUpdateMessage,
  getUpdatePlatform,
  installAvailableUpdate,
  subscribeUpdateState,
  type UpdateState,
} from "./services/updater";
import { formatBytes } from "./services/update-utils";
import {
  DEFAULT_FONT_SIZES,
  FONT_SIZE_DEFINITIONS,
  applyFontSizes,
  clampFontSize,
  fontSizeDefinition,
  mobileFontScale,
  readFontSizes,
  resetFontSizes,
  writeFontSize,
  type FontSizeKey,
} from "./typography";

function scaledFontSize(px: number): string {
  return `calc(${px}px * var(--ls-font-scale, 1))`;
}

interface VaultSnapshot {
  rootPath: string;
  vaultName: string;
  pages: PageData[];
  skipped?: SkippedEntry[];
  /** Fingerprint de la bóveda al terminar la carga (ver VaultSyncState). */
  fingerprint?: number | null;
  /** Revision externa del runtime al terminar la carga (baseline). */
  externalRevision?: number;
}

/** Respuesta del comando Rust `vault_sync_state` (cheque de frescura O(n)
 * para synchronizeVaultFromDisk: sustituye los dos JSON.stringify de la
 * bóveda entera). */
interface VaultSyncState {
  fingerprint: number | null;
  externalRevision: number;
  storage: string;
}

interface SkippedEntry {
  path: string;
  reason: string;
}

interface RegisteredVault {
  rootPath: string;
  name: string;
  lastOpenedAt: number;
}

interface UnusedAttachmentsReport {
  scanned: number;
  removed: string[];
  kept: number;
  failed: string[];
}

const VAULT_REGISTRY_KEY = "sinnotas-vault-registry-v1";
let registeredVaults: RegisteredVault[] = loadVaultRegistry();
let isVaultSwitching = false;

// Vault & Views
const vault = new VaultStore();
/** Historial de deshacer/rehacer por nota (Ctrl+Z / Ctrl+Y). */
const documentHistory = new DocumentHistory();
let currentPage: PageData = vault.getPageByTitle("Welcome to SinNotas") || vault.getPages()[0];
let currentView: ViewType = "editor";
/** Temporizador de debounce para renombrar la nota al editar su título. */
let pageTitleRenameTimer: number | null = null;
/** Nota para la que se agendó el renombrado pendiente. */
let pageTitleRenamePageId: string | null = null;
/** Último título guardado correctamente (en disco y localStorage). */
let lastValidPageTitle = currentPage.title;

// Cada guardado registra el estado de la nota en el historial de deshacer.
vault.onBeforeSave((page) => {
  documentHistory.capture(page.id, page.blocks, page.title);
});

/* Historial de snapshots: la configuración vive en el backend (.sinnotas/chronos/). */

// No empezar con el primer bloque enfocado: eso dejaba su wikilink en source
// view nada más abrir la app, sin que el usuario hubiera hecho clic en él.
let cursorState: CursorState | null = null;
/**
 * Bullet vacío que ya se desindentó con Enter. El siguiente Enter crea un
 * hermano en ese nivel en lugar de desindentarlo otra vez. Se limpia al
 * escribir o al ejecutar otra acción sobre el bullet; se conserva si el foco
 * sale y vuelve, porque el bullet ya está en el nivel desindentado.
 */
let enterOutdentedBlockId: string | null = null;
let selectedBulletIds: string[] = [];
let bulletSelectionAnchorId: string | null = null;
/** Evita que el clic posterior a un drag sobre el handle limpie la selección. */
let suppressNextBulletClick = false;
let pointerSelectionActive = false;
let boxSelectionStart: { x: number; y: number } | null = null;
let boxSelectionRoot: HTMLElement | null = null;
let boxSelectionScrollRoot: HTMLElement | null = null;
let boxSelectionPointer: { x: number; y: number } | null = null;
let boxSelectionScrollFrame: number | null = null;
let pendingBoxSelection: { x: number; y: number; root: HTMLElement } | null = null;
/** Arrastre vertical que empieza sobre el texto de un bullet: puede convertirse
 * en selección por caja sin romper el clic normal ni la selección de texto. */
let pendingTextDragSelection: { x: number; y: number; root: HTMLElement } | null = null;
let boxSelectionOverlay: HTMLDivElement | null = null;
let slashMenu: HTMLDivElement | null = null;
let slashMenuState: {
  editor: HTMLElement;
  blockId: string;
  start: number;
  end: number;
  query: string;
  selectedIndex: number;
} | null = null;

let tableContextMenu: HTMLDivElement | null = null;
let tableContextMenuState: {
  table: HTMLTableElement;
  targetCell: HTMLTableCellElement;
  rowIndex: number;
  colIndex: number;
} | null = null;

let draggedRow: HTMLTableRowElement | null = null;
let draggedColIndex: number | null = null;

function executeQuery(queryText: string, limit = 10): QueryResult[] {
  return runQuery(vault.getPages(), queryText, limit);
}

/** Tope incremental por bloque `{{query}}`; se reinicia si cambia la consulta. */
const QUERY_RESULT_PAGE_SIZE = 10;
const queryResultLimits = new Map<string, { text: string; limit: number }>();

const flashcardsManager = new FlashcardsManager(loadFSRSParameters(localStorage));
/**
 * Escaneo por lotes + caché por versión del vault para Flashcards. Con el
 * boot de metadatos (4-E) el lote del scan hidrata sus notas viajando por la
 * caché de Rust; el barrido del LRU mantiene la memoria acotada.
 */
const flashcardLoader = new FlashcardLoader(flashcardsManager, (chunk) => vault.loadPagesCached(chunk));
let desktopReady = false;
let flashcardLoading = false;
/** El panel de repaso muestra el placeholder de «Preparando flashcards…». */
let flashcardLoadingPlaceholderShown = false;
/** Evita re-renderizar la pantalla de "completado" en cada tick. */
let flashcardDueRecheckTimer: number | null = null;
let flashcardDueRecheckAt: number | null = null;
let flashcardDueScheduleChecked = false;
/** Store de stats mensuales anónimas + ring de 10 en `.sinnotas/progress/`. */
const reviewProgress = new ReviewProgressStore(vault.getActiveRootPath());
let reviewHistoryActionInFlight = false;
const storedFlashcardReviewOrder = localStorage.getItem("sinnotas-flashcard-review-order");
let flashcardReviewOrder: FlashcardReviewOrder =
  storedFlashcardReviewOrder === "new-first" ||
  storedFlashcardReviewOrder === "reviews-first" ||
  storedFlashcardReviewOrder === "mixed"
    ? storedFlashcardReviewOrder
    : "mixed";

const storedFlashcardPages = localStorage.getItem("sinnotas-flashcard-pages");
let flashcardPageFilter: string[] | null = null;
if (storedFlashcardPages) {
  try {
    const parsed = JSON.parse(storedFlashcardPages);
    if (Array.isArray(parsed)) {
      // Un array vacío significa "ninguna nota seleccionada"; null/ausente = todas.
      flashcardPageFilter = parsed.filter((value: unknown) => typeof value === "string");
    }
  } catch {
    flashcardPageFilter = null;
  }
}
// Aplicar la selección guardada al arrancar para que la sesión respete el filtro.
flashcardsManager.setPageFilter(flashcardPageFilter);

/** Modos de orden del selector de notas a repasar. */
type FlashcardPagesSortMode = "title-asc" | "title-desc" | "created-desc" | "created-asc";
const FLASHCARD_PAGES_SORT_STORAGE_KEY = "sinnotas-flashcard-sort";
const FLASHCARD_PAGES_SORT_MODES: FlashcardPagesSortMode[] = [
  "title-asc",
  "title-desc",
  "created-desc",
  "created-asc",
];

const storedFlashcardPagesSort = localStorage.getItem(FLASHCARD_PAGES_SORT_STORAGE_KEY);
let flashcardPagesSortMode: FlashcardPagesSortMode =
  storedFlashcardPagesSort !== null &&
  (FLASHCARD_PAGES_SORT_MODES as string[]).includes(storedFlashcardPagesSort)
    ? (storedFlashcardPagesSort as FlashcardPagesSortMode)
    : "title-asc";

/** Texto (sans acentos) con el que se filtran los mazos en el selector. */
let flashcardPagesSearchText = "";

/** Página actual del paginado del selector. Se vuelve a 1 al cambiar de
 * búsqueda u orden clave. Cada página contiene mazos raíz completos. */
let flashcardPagesCurrentPage = 1;
/** Total de páginas de la lista visible (con búsqueda aplicada). */
let flashcardPagesTotalPages = 1;
const FLASHCARD_PAGES_PER_PAGE = 20;

/** Mazos contraídos por el usuario. El estado vive mientras dure la app para
 * que marcar una casilla no vuelva a desplegar todo el árbol. */
const flashcardDeckCollapsed = new Set<string>();

/** Borrador de casillas mientras el usuario navega entre páginas del
 * paginado. Sin este mapa, re-renderizar una página perdería los cambios
 * hechos en otras; persiste hasta guardar el mazo. */
const flashcardPagesDraftSelection = new Map<string, boolean>();


/* ==================== MAZOS PERSONALIZADOS ==================== */

const flashcardDeckRepository = new FlashcardDeckRepository();
let flashcardDeckFile: FlashcardDeckFile = emptyFlashcardDeckFile();
let activeFlashcardDeckId: string | null = null;
let flashcardDecksLoadToken = 0;

/**
 * Ajustes que usa el motor de FSRS cuando se repasa sin mazo activo
 * ("Todas las notas (mazo Todos)" en el selector de la sección FSRS).
 */
let flashcardFSRSDefaultSettings: FSRSParameters = loadFSRSParameters(localStorage);

/** Editor del mazo abierto. Para un mazo nuevo, `editorId` es null y
 * `editorIsNew` indica que todavía no existe en el archivo. */
let flashcardDeckEditorOpen = false;
let flashcardDeckEditorId: string | null = null;
let flashcardDeckEditorIsNew = false;
/** Notas del mazo antes de editar. Define el estado inicial de las casillas. */
let flashcardDeckEditorBaseTitles: string[] = [];
/** Conserva los cambios del nombre mientras se repinta el árbol. */
let flashcardDeckEditorName = "";
/** ¿El usuario ya tocó el nombre del mazo abierto? Evita mostrar el error de
 * campo vacío nada más abrir el editor de un mazo nuevo. */
let flashcardDeckEditorNameTouched = false;

/** Estado predeterminado (sin tocar) de una nota según el mazo en edición. */
function flashcardPageDefaultState(title: string): boolean {
  const base = flashcardDeckEditorOpen
    ? flashcardDeckEditorBaseTitles
    : flashcardPageFilter;
  if (base === null) return !flashcardDeckEditorOpen;
  const normalized = normalizeDeckTitle(title).toLowerCase();
  return base.some(
    (stored) => normalizeDeckTitle(stored).toLowerCase() === normalized
  );
}

/** Al renombrar una nota, traslada su selección y su filtro al título nuevo. */
function renameFlashcardPageReferences(oldTitle: string, newTitle: string): void {
  if (flashcardPageFilter !== null) {
    const oldNormalized = normalizeDeckTitle(oldTitle).toLowerCase();
    let changed = false;
    const nextFilter = flashcardPageFilter.map((title) => {
      if (normalizeDeckTitle(title).toLowerCase() !== oldNormalized) return title;
      changed = true;
      return newTitle;
    });
    if (changed) {
      flashcardPageFilter = [...new Set(nextFilter)];
      localStorage.setItem("sinnotas-flashcard-pages", JSON.stringify(flashcardPageFilter));
      flashcardsManager.setPageFilter(flashcardPageFilter);
    }
  }

  if (flashcardPagesDraftSelection.has(oldTitle)) {
    const selected = flashcardPagesDraftSelection.get(oldTitle) as boolean;
    flashcardPagesDraftSelection.delete(oldTitle);
    flashcardPagesDraftSelection.set(newTitle, selected);
  }

  // Los mazos guardan títulos exactos: si la nota estaba en uno, migrarla.
  const oldKey = normalizeDeckTitle(oldTitle).toLowerCase();
  let decksChanged = false;
  const decks = flashcardDeckFile.decks.map((deck) => {
    const nextTitles = deck.pageTitles.map((title) =>
      normalizeDeckTitle(title).toLowerCase() === oldKey ? newTitle : title
    );
    if (nextTitles.every((title, index) => title === deck.pageTitles[index])) {
      return deck;
    }
    decksChanged = true;
    return { ...deck, pageTitles: [...new Set(nextTitles)], updatedAt: Date.now() };
  });
  if (decksChanged) {
    flashcardDeckFile = { ...flashcardDeckFile, decks };
    if (
      flashcardDeckEditorOpen &&
      flashcardDeckEditorId &&
      decks.some((deck) => deck.id === flashcardDeckEditorId)
    ) {
      const editing = findFlashcardDeck(flashcardDeckFile, flashcardDeckEditorId);
      flashcardDeckEditorBaseTitles = editing?.pageTitles ?? [];
    }
    void persistFlashcardDeckFile();
  }
}

/** Fecha de creación consultada al backend (y pendientes), indexadas por
 * `<raíz del vault>\u0000<ruta de la nota>` para invalidarse entre vaults. */
const flashcardPagesCreatedTimes = new Map<string, number | null>();
let flashcardPagesCreatedTimesInFlight = false;

const kanbanManager = new KanbanManager();
let graphView: GraphView | null = null;
let graphDataVersion = -1;
/** Captura de epochs de notas al último repintado del grafo. */
let graphEpochs: ReadonlyMap<string, number> | null = null;
/** Título cuya vecindad se está mostrando; null = grafo completo. */
let graphNeighborhoodOrigin: string | null = null;
let graphRenderedNeighborhood: string | null = null;
const btnGraphShowAll = document.getElementById("btn-graph-show-all") as HTMLButtonElement | null;
const graphNeighborhoodLabel = document.getElementById(
  "graph-neighborhood-label"
) as HTMLSpanElement | null;

let graphPreviewPageTitle: string | null = null;
let graphPreviewTransitionTimer: number | null = null;

// Context Menu Target State
let contextTargetBlockId: string | null = null;
let contextTargetPage: PageData | null = null;
let contextSelectionRange: { start: number; end: number } = { start: 0, end: 0 };
let lastEditorSelection: { blockId: string; start: number; end: number } | null = null;
let contextImageSource: string | null = null;
let imageInsertTargetBlockId: string | null = null;
let imageInsertOpensOcclusion = false;
let imageOcclusionTarget: { blockId: string; source: string } | null = null;
/** Cuando el editor se abre desde el repaso, hay que conservar la tarjeta activa. */
let imageOcclusionFromReview: { cardId: string; revealed: boolean } | null = null;
let imageOcclusionRegions: ImageOcclusionRegion[] = [];
let imageOcclusionDraft: ImageOcclusionRegion | null = null;
let imageOcclusionPolygonPoints: Array<{ x: number; y: number }> = [];
let imageOcclusionShape: NonNullable<ImageOcclusionRegion["shape"]> = "rect";
let imageOcclusionTool: "draw" | "select" = "draw";
let imageOcclusionMarquee: { x: number; y: number; width: number; height: number } | null = null;
/** Rectángulo en píxeles del viewport: permite dibujar el marquee también
 *  fuera de la imagen, donde las coordenadas normalizadas se acotan a 0..1. */
let imageOcclusionMarqueePx: { x: number; y: number; width: number; height: number } | null = null;
let imageOcclusionMarqueeStartPx: { x: number; y: number } | null = null;

const IMAGE_OCCLUSION_HISTORY_LIMIT = 60;
let imageOcclusionUndoStack: ImageOcclusionRegion[][] = [];
let imageOcclusionRedoStack: ImageOcclusionRegion[][] = [];

function captureOcclusionHistory(): void {
  imageOcclusionUndoStack.push(imageOcclusionRegions.map(cloneImageOcclusionRegion));
  if (imageOcclusionUndoStack.length > IMAGE_OCCLUSION_HISTORY_LIMIT) imageOcclusionUndoStack.shift();
  imageOcclusionRedoStack = [];
}

function resetOcclusionHistory(): void {
  imageOcclusionUndoStack = [];
  imageOcclusionRedoStack = [];
}

function applyOcclusionHistory(regions: ImageOcclusionRegion[]): void {
  imageOcclusionRegions = regions.map(cloneImageOcclusionRegion);
  selectedImageOcclusionIndices = new Set(
    Array.from(selectedImageOcclusionIndices).filter((index) => index < imageOcclusionRegions.length)
  );
  if (selectedImageOcclusionIndex !== null && selectedImageOcclusionIndex >= imageOcclusionRegions.length) {
    selectedImageOcclusionIndex = imageOcclusionRegions.length > 0 ? imageOcclusionRegions.length - 1 : null;
  }
  occlusionSelectionAnchor = null;
  renderImageOcclusionEditor();
}

function undoOcclusionHistory(): void {
  const previous = imageOcclusionUndoStack.pop();
  if (!previous) {
    showToast(translate("No hay cambios que deshacer."));
    return;
  }
  imageOcclusionRedoStack.push(imageOcclusionRegions.map(cloneImageOcclusionRegion));
  applyOcclusionHistory(previous);
}

function redoOcclusionHistory(): void {
  const next = imageOcclusionRedoStack.pop();
  if (!next) {
    showToast(translate("No hay cambios que rehacer."));
    return;
  }
  imageOcclusionUndoStack.push(imageOcclusionRegions.map(cloneImageOcclusionRegion));
  applyOcclusionHistory(next);
}

function deleteSelectedOcclusionRegions(): void {
  const indices = editedOcclusionIndices();
  if (indices.length === 0) return;
  captureOcclusionHistory();
  const removed = new Set(indices);
  imageOcclusionRegions = imageOcclusionRegions.filter((_region, index) => !removed.has(index));
  selectedImageOcclusionIndices = new Set(
    Array.from(selectedImageOcclusionIndices)
      .filter((index) => !removed.has(index))
      .map((index) => indices.filter((removedIndex) => removedIndex < index).length
        ? index - indices.filter((removedIndex) => removedIndex < index).length
        : index)
  );
  if (selectedImageOcclusionIndex !== null) {
    const currentIndex = selectedImageOcclusionIndex;
    if (removed.has(currentIndex)) selectedImageOcclusionIndex = null;
    else selectedImageOcclusionIndex -= indices.filter((index) => index < currentIndex).length;
  }
  occlusionSelectionAnchor = null;
  renderImageOcclusionEditor();
  showToast(translate("Área(s) de oclusión eliminada(s)."));
}
const resolvedImagePaths = new Map<string, string>();
const resolvedImageFallbackUrls = new Map<string, string>();
const accentColors = [
  "blue",
  "green",
  "violet",
  "amber",
  "rose",
  "cyan",
  "teal",
  "indigo",
  "orange",
  "fuchsia",
  "gray",
] as const;
type AccentColor = (typeof accentColors)[number];
let selectedImageOcclusionIndex: number | null = null;
/** Selección múltiple para agrupar regiones con el mismo `cId`. */
let selectedImageOcclusionIndices = new Set<number>();
let occlusionSelectionAnchor: number | null = null;
// F8.2: el estado de ejecución vive en `pomodoroStore`, no en variables locales.
// Estas preferencias son settings (`sinnotas-pomodoro-*`), no historial.
let pomodoroFocusMinutes = 25;
let pomodoroBreakMinutes = 5;
let pomodoroLongBreakMinutes = 15;
let pomodoroSessionsBeforeLongBreak = 4;
let pomodoroTimerId: number | null = null;
const pomodoroFocusCommit = new FocusCommitTracker();
let pomodoroHeartbeatTicks = 0;
let pomodoroHeadbarVisible = true;
let pomodoroSoundEnabled = true;
let pomodoroGlowEnabled = true;
// Contador progresivo: en lugar de mostrar el tiempo restante, muestra el
// tiempo transcurrido del bloque actual (00:00 → duración configurada).
let pomodoroCountUp = false;
let pomodoroAudioContextRef: AudioContext | null = null;
interface FlashcardProgressStats {
  date: string;
  reviewsToday: number;
  totalReviews: number;
  focusSeconds: number;
  totalFocusSeconds: number;
}
const flashcardProgressStorageKey = "sinnotas-flashcard-progress";
const flashcardHeatmapSettingsKey = "sinnotas-flashcard-heatmap-settings";
/** Año completo que muestra el quipu (de enero a diciembre). */
let flashcardHeatmapYear = Number(currentLocalDate().slice(0, 4));
try {
  const savedHeatmapSettings = JSON.parse(localStorage.getItem(flashcardHeatmapSettingsKey) || "null") as {
    year?: unknown;
    startDate?: unknown;
  } | null;
  if (savedHeatmapSettings && Number.isInteger(savedHeatmapSettings.year)) {
    flashcardHeatmapYear = savedHeatmapSettings.year as number;
  } else if (
    typeof savedHeatmapSettings?.startDate === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(savedHeatmapSettings.startDate)
  ) {
    // Migración: la versión anterior guardaba una fecha de inicio.
    flashcardHeatmapYear = Number(savedHeatmapSettings.startDate.slice(0, 4));
  }
} catch {
  localStorage.removeItem(flashcardHeatmapSettingsKey);
}
let flashcardProgressStats: FlashcardProgressStats = {
  date: new Date().toLocaleDateString("en-CA"),
  reviewsToday: 0,
  totalReviews: 0,
  focusSeconds: 0,
  totalFocusSeconds: 0,
};
let imageOcclusionPointerAction: {
  pointerId: number;
  mode: "draw" | "move" | "resize" | "marquee";
  start: { x: number; y: number };
  originalRegion?: ImageOcclusionRegion;
  originalRegions?: ImageOcclusionRegion[];
  moveIndices?: number[];
  regionIndex?: number;
  edge?: string;
} | null = null;
interface SavedImagePath {
  relativePath: string;
  absolutePath: string;
}
interface TextDialogOptions {
  inputType?: "text" | "date";
  allowEmpty?: boolean;
  message?: string;
  validate?: (value: string) => string | null;
}
let textDialogResolver: ((value: string | null) => void) | null = null;
let textDialogAllowEmpty = false;
let textDialogValidator: ((value: string) => string | null) | null = null;
let confirmDialogResolver: ((value: boolean) => void) | null = null;
let logDeleteResolver: ((scope: LogDeleteScope | null) => void) | null = null;

// Sidebar Context Menu State
let sidebarContextPageId: string | null = null;
let sidebarContextPageTitle: string | null = null;

// DOM Elements
const blocksContainer = document.getElementById("blocks-container") as HTMLDivElement;
const backlinksContainer = document.getElementById("backlinks-list") as HTMLDivElement;
const refCountBadge = document.getElementById("ref-count") as HTMLSpanElement;
const outgoingLinksContainer = document.getElementById("outgoing-links-list") as HTMLDivElement | null;
const outgoingCountBadge = document.getElementById("outgoing-count") as HTMLSpanElement | null;
const sidebarLeft = document.getElementById("sidebar-left") as HTMLElement;
const sidebarResizer = document.getElementById("sidebar-resizer") as HTMLElement;
const sidebarPagesList = document.getElementById("sidebar-pages-list") as HTMLDivElement;
const sidebarSearchInput = document.getElementById("sidebar-search-input") as HTMLInputElement;
const sidebarSearchPanel = document.getElementById("sidebar-search-panel") as HTMLElement;
const sidebarSearchHint = document.getElementById("sidebar-search-hint") as HTMLElement;
const sidebarRecentTab = document.getElementById("sidebar-recent-tab") as HTMLButtonElement;
const sidebarPinnedTab = document.getElementById("sidebar-pinned-tab") as HTMLButtonElement;
const sidebarSearchTab = document.getElementById("sidebar-search-tab") as HTMLButtonElement;
const searchResultsDropdown = document.getElementById("search-results-dropdown") as HTMLDivElement;
const pageTitleHeading = document.getElementById("page-title-heading") as HTMLHeadingElement;
const noteFindBar = document.getElementById("note-find-bar") as HTMLDivElement | null;
const noteFindInput = document.getElementById("note-find-input") as HTMLInputElement | null;
const noteFindReplaceInput = document.getElementById("note-find-replace-input") as HTMLInputElement | null;
const noteFindCount = document.getElementById("note-find-count") as HTMLSpanElement | null;
const btnNoteFindPrev = document.getElementById("btn-note-find-prev") as HTMLButtonElement | null;
const btnNoteFindNext = document.getElementById("btn-note-find-next") as HTMLButtonElement | null;
const btnNoteFindClose = document.getElementById("btn-note-find-close") as HTMLButtonElement | null;
const btnNoteFindOpen = document.getElementById("btn-note-find-open") as HTMLButtonElement | null;
const btnNoteFindReplace = document.getElementById("btn-note-find-replace") as HTMLButtonElement | null;
const btnNoteFindReplaceAll = document.getElementById("btn-note-find-replace-all") as HTMLButtonElement | null;
const btnNoteFindCase = document.getElementById("btn-note-find-case") as HTMLButtonElement | null;
const btnNoteFindWord = document.getElementById("btn-note-find-word") as HTMLButtonElement | null;
const noteScrollNavEl = document.getElementById("note-scroll-nav") as HTMLElement | null;
const btnNoteScrollTop = document.getElementById("btn-note-scroll-top") as HTMLButtonElement | null;
const btnNoteScrollBottom = document.getElementById(
  "btn-note-scroll-bottom"
) as HTMLButtonElement | null;
let noteScrollNav: NoteScrollNavController | null = null;
const btnSplitView = document.getElementById("btn-split-view") as HTMLButtonElement | null;
const referencePane = document.getElementById("reference-pane") as HTMLElement | null;
const referencePaneCount = document.getElementById("reference-pane-count") as HTMLSpanElement | null;
const referenceSlots = document.getElementById("reference-slots") as HTMLDivElement | null;
const btnAddReferencePane = document.getElementById("btn-add-reference-pane") as HTMLButtonElement | null;
const btnCloseReferencePane = document.getElementById(
  "btn-close-reference-pane"
) as HTMLButtonElement | null;
const referenceGraphSection = document.getElementById("reference-pane-graph") as HTMLElement | null;
const btnToggleReferenceGraph = document.getElementById("btn-toggle-reference-graph") as HTMLButtonElement | null;
const pagePropertiesContainer = document.getElementById("page-properties-container") as HTMLDivElement;
const headbarBreadcrumb = document.getElementById("headbar-breadcrumb") as HTMLDivElement;

/**
 * La barra superior solo tiene una línea: si el título es largo se recorta con
 * puntos suspensivos (ver `.headbar-page-breadcrumb` en `style.css`) y el texto
 * completo queda disponible en el tooltip.
 */
function setHeadbarTitle(title: string): void {
  headbarBreadcrumb.innerText = title;
  if (title) headbarBreadcrumb.title = title;
  else headbarBreadcrumb.removeAttribute("title");
}
const completionProgress = document.getElementById("completion-progress") as HTMLDivElement;
const btnAddBullet = document.getElementById("btn-add-bullet") as HTMLButtonElement;
const contextMenu = document.getElementById("custom-context-menu") as HTMLDivElement;
const bulletContextMenu = document.getElementById("bullet-context-menu") as HTMLDivElement;
const contextTextSelection = document.getElementById("context-text-selection") as HTMLDivElement;
const ctxIndentBtn = document.getElementById("ctx-indent") as HTMLButtonElement | null;
const ctxOutdentBtn = document.getElementById("ctx-outdent") as HTMLButtonElement | null;
const sidebarContextMenu = document.getElementById("sidebar-context-menu") as HTMLDivElement;
const btnToggleSidebar = document.getElementById("btn-toggle-sidebar") as HTMLButtonElement;
const btnToggleSidebarCorner = document.getElementById("btn-toggle-sidebar-corner") as HTMLButtonElement;
const btnWindowMinimize = document.getElementById("btn-window-minimize") as HTMLButtonElement | null;
const btnWindowMaximize = document.getElementById("btn-window-maximize") as HTMLButtonElement | null;
const btnWindowClose = document.getElementById("btn-window-close") as HTMLButtonElement | null;
const activeVaultName = document.getElementById("active-vault-name") as HTMLSpanElement;
const btnSelectVault = document.getElementById("btn-select-vault") as HTMLButtonElement;
const vaultManagerOverlay = document.getElementById("vault-manager-overlay") as HTMLDivElement;
const vaultManagerList = document.getElementById("vault-manager-list") as HTMLDivElement;
const btnCloseVaultManager = document.getElementById("btn-close-vault-manager") as HTMLButtonElement;
const btnAddVault = document.getElementById("btn-add-vault") as HTMLButtonElement;
const vaultManagerStatus = document.getElementById("vault-manager-status") as HTMLSpanElement;
const imageFileInput = document.getElementById("image-file-input") as HTMLInputElement;
const contextImageOcclusion = document.getElementById("ctx-image-occlusion") as HTMLDivElement;
const appDialogOverlay = document.getElementById("app-dialog-overlay") as HTMLDivElement;
const appDialogForm = document.getElementById("app-dialog-form") as HTMLFormElement;
const appDialogTitle = document.getElementById("app-dialog-title") as HTMLHeadingElement;
const appDialogMessage = document.getElementById("app-dialog-message") as HTMLParagraphElement;
const appDialogInputLabel = document.getElementById("app-dialog-input-label") as HTMLLabelElement;
const appDialogInput = document.getElementById("app-dialog-input") as HTMLInputElement;
const appDialogCancel = document.getElementById("app-dialog-cancel") as HTMLButtonElement;
const appDialogAccept = document.getElementById("app-dialog-accept") as HTMLButtonElement;
const appDialogError = document.getElementById("app-dialog-error") as HTMLParagraphElement;
const appDialogScopeLabel = document.getElementById("app-dialog-scope-label") as HTMLElement | null;
const appDialogScope = document.getElementById("app-dialog-scope") as HTMLSelectElement | null;
const imageOcclusionOverlay = document.getElementById("image-occlusion-overlay") as HTMLDivElement;
const imageOcclusionImage = document.getElementById("image-occlusion-source") as HTMLImageElement;
const imageOcclusionViewport = document.getElementById("image-occlusion-viewport") as HTMLDivElement;
const imageOcclusionLayer = document.getElementById("image-occlusion-layer") as HTMLDivElement;
const imageOcclusionMarqueeEl = document.getElementById("image-occlusion-marquee") as HTMLDivElement;
const imageOcclusionList = document.getElementById("image-occlusion-list") as HTMLDivElement;
const imageOcclusionSelectTool = document.getElementById("image-occlusion-tool-select") as HTMLButtonElement;
const imageOcclusionDrawTool = document.getElementById("image-occlusion-tool-draw") as HTMLButtonElement;
const imageOcclusionShapeSelect = document.getElementById("image-occlusion-shape") as HTMLSelectElement;
const imageOcclusionModeSelect = document.getElementById("image-occlusion-mode") as HTMLSelectElement;
const imageOcclusionGroupButton = document.getElementById("image-occlusion-group") as HTMLButtonElement;
const imageOcclusionUngroupButton = document.getElementById("image-occlusion-ungroup") as HTMLButtonElement;
const imageOcclusionColorInput = document.getElementById("image-occlusion-color") as HTMLInputElement;
const imageOcclusionHintInput = document.getElementById("image-occlusion-hint") as HTMLInputElement;
const imageOcclusionFinishPolygon = document.getElementById("image-occlusion-finish-polygon") as HTMLButtonElement;
const imageOcclusionScaleDown = document.getElementById("image-occlusion-scale-down") as HTMLButtonElement;
const imageOcclusionScaleUp = document.getElementById("image-occlusion-scale-up") as HTMLButtonElement;
const imageOcclusionRotateLeft = document.getElementById("image-occlusion-rotate-left") as HTMLButtonElement;
const imageOcclusionRotateRight = document.getElementById("image-occlusion-rotate-right") as HTMLButtonElement;
const imageOcclusionAlignLeft = document.getElementById("image-occlusion-align-left") as HTMLButtonElement;
const imageOcclusionAlignCenter = document.getElementById("image-occlusion-align-center") as HTMLButtonElement;
const imageOcclusionAlignRight = document.getElementById("image-occlusion-align-right") as HTMLButtonElement;
const imageOcclusionAlignTop = document.getElementById("image-occlusion-align-top") as HTMLButtonElement;
const imageOcclusionAlignMiddle = document.getElementById("image-occlusion-align-middle") as HTMLButtonElement;
const imageOcclusionAlignBottom = document.getElementById("image-occlusion-align-bottom") as HTMLButtonElement;
const imageOcclusionDistributeHorizontal = document.getElementById("image-occlusion-distribute-horizontal") as HTMLButtonElement;
const imageOcclusionDistributeVertical = document.getElementById("image-occlusion-distribute-vertical") as HTMLButtonElement;
const flashcardFocusToggle = document.getElementById("btn-flashcard-focus") as HTMLButtonElement;
const flashcardReviewUndo = document.getElementById("btn-review-undo") as HTMLButtonElement;
const flashcardReviewRedo = document.getElementById("btn-review-redo") as HTMLButtonElement;
const flashcardSyncButton = document.getElementById("btn-flashcards-refresh") as HTMLButtonElement;
const pomodoroClock = document.getElementById("pomodoro-clock") as HTMLDivElement;
const pomodoroBeads = document.getElementById("pomodoro-beads") as HTMLDivElement;
buildPomodoroBeads(pomodoroBeads);
const pomodoroModeLabel = document.getElementById("pomodoro-mode") as HTMLSpanElement;
const pomodoroToggle = document.getElementById("btn-pomodoro-toggle") as HTMLButtonElement;
const pomodoroSkipButton = document.getElementById("btn-pomodoro-skip") as HTMLButtonElement;
const pomodoroFocusButton = document.getElementById("btn-pomodoro-focus") as HTMLButtonElement;
const pomodoroReset = document.getElementById("btn-pomodoro-reset") as HTMLButtonElement;
const pomodoroShortBreak = document.getElementById("btn-pomodoro-short-break") as HTMLButtonElement | null;
const pomodoroLongBreak = document.getElementById("btn-pomodoro-long-break") as HTMLButtonElement | null;
const pomodoroGlowInput = document.getElementById("pomodoro-glow") as HTMLInputElement | null;
const pomodoroFocusDurationInput = document.getElementById("pomodoro-focus-duration") as HTMLSelectElement;
const pomodoroBreakDurationInput = document.getElementById("pomodoro-break-duration") as HTMLSelectElement;
const pomodoroLongBreakDurationInput = document.getElementById("pomodoro-long-break-duration") as HTMLSelectElement;
const pomodoroSessionsBeforeLongBreakInput = document.getElementById("pomodoro-sessions-before-long-break") as HTMLSelectElement;
const pomodoroCountUpInput = document.getElementById("pomodoro-count-up") as HTMLInputElement;
const pomodoroFocusSaveModeInput = document.getElementById("pomodoro-focus-save-mode") as HTMLSelectElement;
const pomodoroShowHeadbarInput = document.getElementById("pomodoro-show-headbar") as HTMLInputElement;
const pomodoroSoundInput = document.getElementById("pomodoro-sound") as HTMLInputElement;
const pomodoroClockValue = document.getElementById("pomodoro-clock-value") as HTMLSpanElement;
const headbarPomodoro = document.getElementById("headbar-pomodoro") as HTMLDivElement;
// El propio reloj es el botón de iniciar/pausar.
const headbarPomodoroClock = document.getElementById("headbar-pomodoro-clock") as HTMLButtonElement;
const headbarEl = document.getElementById("headbar") as HTMLElement | null;
const headbarPomodoroGlow = document.getElementById("headbar-pomodoro-glow") as HTMLElement | null;
let headbarGlowTimer: number | null = null;

// Estadísticas: se alimenta de los diarios del año visible en el paginador.
const focusTotalMinutesEl = document.getElementById("focus-total-minutes") as HTMLElement | null;
const statsYearLabel = document.getElementById("stats-year-label") as HTMLElement | null;
const statsYearPrev = document.getElementById("stats-year-prev") as HTMLButtonElement | null;
const statsYearNext = document.getElementById("stats-year-next") as HTMLButtonElement | null;
const statReviewsTotal = document.getElementById("stat-reviews-total") as HTMLElement | null;
const statStreakCurrent = document.getElementById("stat-streak-current") as HTMLElement | null;
const statStreakLongest = document.getElementById("stat-streak-longest") as HTMLElement | null;
const statActiveDays = document.getElementById("stat-active-days") as HTMLElement | null;
const statFocusTotal = document.getElementById("stat-focus-total") as HTMLElement | null;
const statFocusMonth = document.getElementById("stat-focus-month") as HTMLElement | null;
const statFocusWeek = document.getElementById("stat-focus-week") as HTMLElement | null;
const statFocusSessions = document.getElementById("stat-focus-sessions") as HTMLElement | null;
const chartReviewWeekdays = document.getElementById("chart-review-weekdays") as HTMLElement | null;
const chartReviewMonths = document.getElementById("chart-review-months") as HTMLElement | null;
const chartReviewHours = document.getElementById("chart-review-hours") as HTMLElement | null;
const chartFocusMonths = document.getElementById("chart-focus-months") as HTMLElement | null;
const chartFocusHours = document.getElementById("chart-focus-hours") as HTMLElement | null;
let statsYear = new Date().getFullYear();
let statsFocusEntries: readonly FocusStatsDay[] = [];
const pomodoroStore = new PomodoroStore();
const flashcardKeyAgain = document.getElementById("flashcard-key-again") as HTMLInputElement;
const flashcardKeyHard = document.getElementById("flashcard-key-hard") as HTMLInputElement;
const flashcardKeyGood = document.getElementById("flashcard-key-good") as HTMLInputElement;
const flashcardKeyEasy = document.getElementById("flashcard-key-easy") as HTMLInputElement;
const flashcardHeatmapYearSelect = document.getElementById("flashcard-heatmap-year-setting") as HTMLSelectElement;
const flashcardHeatmapGrid = document.getElementById("flashcard-heatmap-grid") as HTMLDivElement;
const flashcardHeatmapTotal = document.getElementById("flashcard-heatmap-total") as HTMLElement;
const pageExportToggle = document.getElementById("btn-open-page-export") as HTMLButtonElement;
const pageExportDropdown = document.getElementById("page-export-dropdown") as HTMLDivElement;
const btnOpenCurrentWithApp = document.getElementById("btn-open-current-with-app") as HTMLButtonElement | null;

// Settings & Actions Elements
const btnSettingsToggle = document.getElementById("btn-settings-toggle") as HTMLButtonElement;
const settingsOverlay = document.getElementById("settings-overlay") as HTMLDivElement;
const settingsDropdownMenu = document.getElementById("settings-dropdown-menu") as HTMLDivElement;
const btnCloseSettings = document.getElementById("btn-close-settings") as HTMLButtonElement;

// Splash propio de cada superficie: distinto del de arranque y solo visible
// si la carga supera el retardo del controlador.
const flashcardsSplash = new SurfaceSplash(
  document.querySelector<HTMLElement>(".flashcards-container") as HTMLElement,
  "flashcards",
  "Flashcards"
);
const settingsSplash = new SurfaceSplash(settingsDropdownMenu, "settings", translate("Ajustes"));

/** Único punto que cambia el indicador de carga del repaso y su splash. */
function setFlashcardLoading(loading: boolean): void {
  flashcardLoading = loading;
  if (loading) flashcardsSplash.show();
  else flashcardsSplash.hide();
}
const btnThemeSwitch = document.getElementById("btn-theme-switch") as HTMLButtonElement;
const pageWidthSlider = document.getElementById("page-width-slider") as HTMLInputElement;
const pageWidthValue = document.getElementById("page-width-value") as HTMLOutputElement;
const typographyControls = document.getElementById("typography-controls") as HTMLDivElement | null;
const btnResetTypography = document.getElementById("btn-reset-typography") as HTMLButtonElement | null;
const btnDeletePage = document.getElementById("btn-delete-page") as HTMLButtonElement;
const btnPageHistory = document.getElementById("btn-page-history") as HTMLButtonElement;
const btnClearBulletProperties = document.getElementById("btn-clear-bullet-properties") as HTMLButtonElement;
const btnCleanUnusedAttachments = document.getElementById("btn-clean-unused-attachments") as HTMLButtonElement;
const unusedAttachmentsStatus = document.getElementById("unused-attachments-status") as HTMLParagraphElement;
const btnClearCache = document.getElementById("btn-clear-cache") as HTMLButtonElement;
const btnClearFlashcardStats = document.getElementById("btn-clear-flashcard-stats") as HTMLButtonElement;
const btnClearReviewLog = document.getElementById("btn-clear-review-log") as HTMLButtonElement;
const btnClearFocusLog = document.getElementById("btn-clear-focus-log") as HTMLButtonElement;
const flashcardClearTargetSelect = document.getElementById("flashcard-clear-target") as HTMLSelectElement;
const flashcardClearPickerRow = document.getElementById("flashcard-clear-picker-row") as HTMLElement;
const fsrsClearTargetSelect = document.getElementById("fsrs-clear-target") as HTMLSelectElement;
const fsrsClearCardRow = document.getElementById("fsrs-clear-card-row") as HTMLElement;
const btnClearFsrsProperties = document.getElementById("btn-clear-fsrs-properties") as HTMLButtonElement;
const fsrsClearStatus = document.getElementById("fsrs-clear-status") as HTMLElement;
const btnClearAllFlashcards = document.getElementById("btn-clear-all-flashcards") as HTMLButtonElement;
const clearAllFlashcardsStatus = document.getElementById("clear-all-flashcards-status") as HTMLParagraphElement;
const btnDeleteAllSnapshots = document.getElementById("btn-delete-all-snapshots") as HTMLButtonElement;
const btnDetectProgressCorruption = document.getElementById("btn-detect-progress-corruption") as HTMLButtonElement;
const btnRepairProgressCorruption = document.getElementById("btn-repair-progress-corruption") as HTMLButtonElement;
const progressMaintenanceStatus = document.getElementById("progress-maintenance-status") as HTMLParagraphElement;
const btnReloadApp = document.getElementById("btn-reload-app") as HTMLButtonElement;
const updateSettingsSection = document.getElementById("update-settings-section") as HTMLElement | null;
const updateSettingsHelp = document.getElementById("update-settings-help") as HTMLElement | null;
const updateCurrentVersion = document.getElementById("update-current-version") as HTMLElement | null;
const updateAvailableRow = document.getElementById("update-available-row") as HTMLElement | null;
const updateNewVersion = document.getElementById("update-new-version") as HTMLElement | null;
const btnCheckUpdates = document.getElementById("btn-check-updates") as HTMLButtonElement | null;
const btnInstallUpdate = document.getElementById("btn-install-update") as HTMLButtonElement | null;
const updateProgressWrap = document.getElementById("update-progress-wrap") as HTMLElement | null;
const updateProgress = document.getElementById("update-progress") as HTMLProgressElement | null;
const updateProgressLabel = document.getElementById("update-progress-label") as HTMLElement | null;
const updateStatus = document.getElementById("update-status") as HTMLElement | null;
const updateNotesWrap = document.getElementById("update-notes-wrap") as HTMLDetailsElement | null;
const updateNotes = document.getElementById("update-notes") as HTMLElement | null;
const languageSelect = document.getElementById("interface-language") as HTMLSelectElement;
const flashcardReviewOrderSelect = document.getElementById("flashcard-review-order") as HTMLSelectElement;
const flashcardFSRSRetention = document.getElementById("flashcard-fsrs-retention") as HTMLInputElement;
const flashcardFSRSRetentionValue = document.getElementById("flashcard-fsrs-retention-value") as HTMLOutputElement;
const btnSimulateLoad = document.getElementById("btn-simulate-load") as HTMLButtonElement | null;
const loadSimulationResult = document.getElementById("load-simulation-result") as HTMLElement | null;
const flashcardFSRSMaximumInterval = document.getElementById("flashcard-fsrs-maximum-interval") as HTMLInputElement;
const flashcardFSRSLearningSteps = document.getElementById("flashcard-fsrs-learning-steps") as HTMLInputElement;
const flashcardFSRSRelearningSteps = document.getElementById("flashcard-fsrs-relearning-steps") as HTMLInputElement;
const flashcardLimitNew = document.getElementById("flashcard-limit-new") as HTMLInputElement;
const flashcardLimitReviews = document.getElementById("flashcard-limit-reviews") as HTMLInputElement;
const flashcardLeechThreshold = document.getElementById("flashcard-leech-threshold") as HTMLInputElement;
const flashcardLeechActionSelect = document.getElementById("flashcard-leech-action") as HTMLSelectElement;
const flashcardPageScopeSelect = document.getElementById("flashcard-page-scope") as HTMLSelectElement;
const flashcardPageScopeSearch = document.getElementById("flashcard-page-scope-search") as HTMLInputElement;
const flashcardPageScopeList = document.getElementById("flashcard-page-scope-list") as HTMLDivElement;
const flashcardPageScopeInfo = document.getElementById("flashcard-page-scope-info") as HTMLElement;
const flashcardPageScopePrev = document.getElementById("flashcard-page-scope-prev") as HTMLButtonElement;
const flashcardPageScopeNext = document.getElementById("flashcard-page-scope-next") as HTMLButtonElement;
const flashcardFSRSWeights = document.getElementById("flashcard-fsrs-weights") as HTMLTextAreaElement;
const flashcardFSRSStatus = document.getElementById("flashcard-fsrs-status") as HTMLElement;
const flashcardFSRSDeckSelect = document.getElementById("flashcard-fsrs-deck-select") as HTMLSelectElement;
const flashcardFSRSScopeHelp = document.getElementById("flashcard-fsrs-scope-help") as HTMLElement | null;
const btnFlashcardFSRSSave = document.getElementById("btn-flashcard-fsrs-save") as HTMLButtonElement;
const btnFlashcardFSRSDefaults = document.getElementById("btn-flashcard-fsrs-defaults") as HTMLButtonElement;
const flashcardRecalcActionSelect = document.getElementById("flashcard-recalc-action") as HTMLSelectElement;
const flashcardRecalcAnchorRow = document.getElementById("flashcard-recalc-anchor-row") as HTMLElement;
const flashcardRecalcAnchorSelect = document.getElementById("flashcard-recalc-anchor") as HTMLSelectElement;
const flashcardRecalcHelp = document.getElementById("flashcard-recalc-help") as HTMLElement;
const flashcardRecalcStatus = document.getElementById("flashcard-recalc-status") as HTMLElement;
const btnFlashcardRecalc = document.getElementById("btn-flashcard-recalc") as HTMLButtonElement;
const flashcardPagesContainer = document.getElementById("flashcard-pages-container") as HTMLDivElement;
const flashcardPagesList = document.getElementById("flashcard-pages-list") as HTMLDivElement;
const btnFlashcardPagesSelectAll = document.getElementById("btn-flashcard-pages-select-all") as HTMLButtonElement;
const btnFlashcardPagesSelectNone = document.getElementById("btn-flashcard-pages-select-none") as HTMLButtonElement;
const btnFlashcardPagesSave = document.getElementById("btn-flashcard-pages-save") as HTMLButtonElement;
const flashcardPagesStatus = document.getElementById("flashcard-pages-status") as HTMLSpanElement;
const flashcardPagesSearch = document.getElementById("flashcard-pages-search") as HTMLInputElement | null;
const flashcardPagesSort = document.getElementById("flashcard-pages-sort") as HTMLSelectElement | null;
const flashcardActiveDeckSelect = document.getElementById("flashcard-active-deck") as HTMLSelectElement | null;
const flashcardDeckSwitcher = document.getElementById("flashcard-deck-switcher") as HTMLSelectElement | null;
const flashcardDecksGrid = document.getElementById("flashcard-decks-grid") as HTMLDivElement | null;
const btnFlashcardDeckNew = document.getElementById("btn-flashcard-deck-new") as HTMLButtonElement | null;
const btnFlashcardDeckEditActive = document.getElementById("btn-flashcard-deck-edit-active") as HTMLButtonElement | null;
const btnFlashcardDeckDeleteActive = document.getElementById("btn-flashcard-deck-delete-active") as HTMLButtonElement | null;
const btnFlashcardDeckCancel = document.getElementById("btn-flashcard-deck-cancel") as HTMLButtonElement | null;
const flashcardDeckEditor = document.getElementById("flashcard-deck-editor") as HTMLDivElement | null;
const flashcardDeckEditorTitle = document.getElementById("flashcard-deck-editor-title") as HTMLHeadingElement | null;
const flashcardDeckEditorHelp = document.getElementById("flashcard-deck-editor-help") as HTMLParagraphElement | null;
const flashcardDeckEditorEmpty = document.getElementById("flashcard-deck-editor-empty") as HTMLParagraphElement | null;
const flashcardDeckNameInput = document.getElementById("flashcard-deck-name") as HTMLInputElement | null;
const flashcardDeckActivateOnSave = document.getElementById("flashcard-deck-activate-on-save") as HTMLInputElement | null;
const flashcardTextSizeInput = document.getElementById("flashcard-text-size") as HTMLInputElement | null;
const flashcardTextSizeValue = document.getElementById("flashcard-text-size-value") as HTMLOutputElement | null;
const cardFontDecreaseButton = document.getElementById("btn-card-font-decrease") as HTMLButtonElement | null;
const cardFontIncreaseButton = document.getElementById("btn-card-font-increase") as HTMLButtonElement | null;
const cardFontSizeValue = document.getElementById("card-font-size-value") as HTMLOutputElement | null;
const btnOpenFlashcardSettings = document.getElementById("btn-open-flashcard-settings") as HTMLButtonElement | null;
const btnOpenReviewSettings = document.getElementById("btn-open-review-settings") as HTMLButtonElement | null;
const btnOpenPomodoroSettings = document.getElementById("btn-open-pomodoro-settings") as HTMLButtonElement | null;
const btnProductivityStats = document.getElementById("btn-productivity-stats") as HTMLButtonElement | null;
const btnOpenFlashcardHeatmapSettings = document.getElementById("btn-open-flashcard-heatmap-settings") as HTMLButtonElement | null;
// Snapshots (activados por nota, con historial en .sinnotas/chronos/)
const snapshotStatusText = document.getElementById("snapshot-status-text") as HTMLSpanElement;
const snapshotStateDot = document.getElementById("snapshot-state-dot") as HTMLSpanElement;
const btnSnapshotToggle = document.getElementById("btn-snapshot-toggle") as HTMLInputElement;
const snapshotActivateForm = document.getElementById("snapshot-activate-form") as HTMLFormElement;
const snapshotDurationDays = document.getElementById("snapshot-duration-days") as HTMLInputElement;
const snapshotIntervalHours = document.getElementById("snapshot-interval-hours") as HTMLInputElement;
const snapshotLimitEnabled = document.getElementById("snapshot-limit-enabled") as HTMLInputElement;
const snapshotMaxPerDay = document.getElementById("snapshot-max-per-day") as HTMLInputElement;
const snapshotFormError = document.getElementById("snapshot-form-error") as HTMLParagraphElement;
const snapshotFolderHint = document.getElementById("snapshot-folder-hint") as HTMLSpanElement;
const snapshotActiveNotesList = document.getElementById("snapshot-active-notes-list") as HTMLDivElement;
const btnOpenSnapshotHistory = document.getElementById("btn-open-snapshot-history") as HTMLButtonElement;
const systemFontSelect = document.getElementById("system-font-select") as HTMLSelectElement;
initializeLocalization(languageSelect);
syncCustomSelect(languageSelect);

// Gamepad Elements
const gamepadEnabledCheckbox = document.getElementById("gamepad-enabled-checkbox") as HTMLInputElement;
const gamepadStatusIndicator = document.getElementById("gamepad-status-indicator") as HTMLElement;
const gamepadControllerTypeSelect = document.getElementById("gamepad-controller-type") as HTMLSelectElement;
const btnGamepadDetect = document.getElementById("btn-gamepad-detect") as HTMLButtonElement;
const gamepadBtnAgain = document.getElementById("gamepad-btn-again") as HTMLSelectElement;
const gamepadBtnHard = document.getElementById("gamepad-btn-hard") as HTMLSelectElement;
const gamepadBtnGood = document.getElementById("gamepad-btn-good") as HTMLSelectElement;
const gamepadBtnEasy = document.getElementById("gamepad-btn-easy") as HTMLSelectElement;
const gamepadBtnShowAnswer = document.getElementById("gamepad-btn-show-answer") as HTMLSelectElement;
const gamepadBtnFocusMode = document.getElementById("gamepad-btn-focus-mode") as HTMLSelectElement;
const gamepadBtnUndoReview = document.getElementById("gamepad-btn-undo-review") as HTMLSelectElement;
const gamepadBtnRedoReview = document.getElementById("gamepad-btn-redo-review") as HTMLSelectElement;
const gamepadMappingSelects: HTMLSelectElement[] = [
  gamepadBtnAgain,
  gamepadBtnHard,
  gamepadBtnGood,
  gamepadBtnEasy,
  gamepadBtnShowAnswer,
  gamepadBtnFocusMode,
  gamepadBtnUndoReview,
  gamepadBtnRedoReview,
];
let gamepadListener: GamepadListener | null = null;

// Navigation elements
const navEditor = document.getElementById("nav-editor") as HTMLElement;
const navJournals = document.getElementById("nav-journals") as HTMLElement;
const navFlashcards = document.getElementById("nav-flashcards") as HTMLElement;
const navGraph = document.getElementById("nav-graph") as HTMLElement;
const navKanban = document.getElementById("nav-kanban") as HTMLElement;
const navAllPages = document.getElementById("nav-all-pages") as HTMLElement;
const navBibliography = document.getElementById("nav-bibliography") as HTMLElement;
const navPdf = document.getElementById("nav-pdf") as HTMLElement;
const navProductivity = document.getElementById("nav-productivity") as HTMLElement;

// View Panels
const viewEditor = document.getElementById("view-editor") as HTMLElement;
const viewJournals = document.getElementById("view-journals") as HTMLElement;
const viewFlashcards = document.getElementById("view-flashcards") as HTMLElement;
const viewGraph = document.getElementById("view-graph") as HTMLElement;
const graphPreviewEl = document.getElementById("graph-preview") as HTMLElement;
const graphPreviewKickerEl = document.getElementById("graph-preview-kicker") as HTMLElement;
const graphPreviewTitleEl = document.getElementById("graph-preview-title") as HTMLElement;
const graphPreviewBodyEl = document.getElementById("graph-preview-body") as HTMLElement;
const graphPreviewOpenButton = document.getElementById("graph-preview-open") as HTMLButtonElement;
const graphPreviewCloseButton = document.getElementById("graph-preview-close") as HTMLButtonElement;
const viewKanban = document.getElementById("view-kanban") as HTMLElement;
const viewAllPages = document.getElementById("view-all-pages") as HTMLElement;
const viewBibliography = document.getElementById("view-bibliography") as HTMLElement;
const viewProductivity = document.getElementById("view-productivity") as HTMLElement;
const viewPdf = document.getElementById("view-pdf") as HTMLElement;
const pdfView = new PdfReaderView(viewPdf, {
  insertText: insertPdfTextIntoEditor,
  insertCapture: insertPdfCaptureIntoEditor,
  confirmOpenLinked: (item) =>
    confirmAction(
      `${translate("Este PDF está enlazado desde fuera del vault. SinNotas procesará el archivo con el lector PDF. Continúa solo si reconoces y confías en él.")}\n\n${item.title}`,
      translate("Abrir PDF")
    ),
  confirmDelete: confirmPdfDeletion,
  copyText: writeClipboardText,
});
const bibliographyView = new BibliographyView(viewBibliography, createBibliographyHost());
const btnPdfToggleEditor = document.getElementById("pdf-toggle-editor") as HTMLButtonElement | null;
const kanbanHideCompleted = document.getElementById("kanban-hide-completed") as HTMLInputElement;
const kanbanCleanButtons = document.querySelectorAll<HTMLButtonElement>("[data-clean-days]");
let kanbanCleanInFlight = false;
let draggedKanbanTask: KanbanTask | null = null;
kanbanHideCompleted.checked = localStorage.getItem("sinnotas-kanban-hide-completed") === "true";
kanbanHideCompleted.addEventListener("change", () => {
  localStorage.setItem("sinnotas-kanban-hide-completed", String(kanbanHideCompleted.checked));
  renderKanbanBoard();
});
kanbanCleanButtons.forEach((button) => {
  button.addEventListener("click", () => {
    const days = Number(button.dataset.cleanDays) === 30 ? 30 : 7;
    void cleanCompletedKanbanTasks(days);
  });
});
document.querySelectorAll<HTMLElement>(".kanban-column[data-kanban-status]").forEach((column) => {
  column.addEventListener("dragover", (event) => {
    if (!draggedKanbanTask) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
    column.classList.add("drop-target");
  });
  column.addEventListener("dragleave", (event) => {
    if (event.relatedTarget instanceof Node && column.contains(event.relatedTarget)) return;
    column.classList.remove("drop-target");
  });
  column.addEventListener("drop", (event) => {
    event.preventDefault();
    column.classList.remove("drop-target");
    const status = column.dataset.kanbanStatus;
    if (!draggedKanbanTask || (status !== "todo" && status !== "doing" && status !== "done")) return;
    void updateTaskState(draggedKanbanTask, status);
    draggedKanbanTask = null;
  });
});
document.querySelectorAll<HTMLButtonElement>("[data-kanban-add]").forEach((button) => {
  button.addEventListener("click", () => {
    const status = button.dataset.kanbanAdd;
    if (status === "todo" || status === "doing" || status === "done") {
      void promptNewKanbanTask(status);
    }
  });
});

// History Modal Elements
const historyModalOverlay = document.getElementById("history-modal-overlay") as HTMLDivElement;
const btnCloseHistory = document.getElementById("btn-close-history") as HTMLButtonElement;
const historyRevisionsList = document.getElementById("history-revisions-list") as HTMLDivElement;
const historyPreviewContent = document.getElementById("history-preview-content") as HTMLDivElement;
const historyPreviewMeta = document.getElementById("history-preview-meta") as HTMLDivElement;
const historyModalTitle = document.getElementById("history-modal-title") as HTMLHeadingElement;
const btnRestoreVersion = document.getElementById("btn-restore-version") as HTMLButtonElement;
let selectedRevisionId: string | null = null;

// Concept Map Modal Elements
const conceptMapOverlay = document.getElementById("concept-map-overlay") as HTMLDivElement;
const conceptMapTitle = document.getElementById("concept-map-title") as HTMLHeadingElement;
const conceptMapSubtitle = document.getElementById("concept-map-subtitle") as HTMLSpanElement;
const btnCloseConceptMap = document.getElementById("btn-close-concept-map") as HTMLButtonElement;
const btnConceptMapZoomIn = document.getElementById("btn-concept-map-zoom-in") as HTMLButtonElement;
const btnConceptMapZoomOut = document.getElementById("btn-concept-map-zoom-out") as HTMLButtonElement;
const btnConceptMapReset = document.getElementById("btn-concept-map-reset") as HTMLButtonElement;
const conceptMapNodeDetail = document.getElementById("concept-map-node-detail") as HTMLDivElement | null;
const conceptMapNodeDetailTitle = document.getElementById("concept-map-node-detail-title") as HTMLDivElement | null;
const conceptMapNodeDetailBody = document.getElementById("concept-map-node-detail-body") as HTMLDivElement | null;
const btnCloseConceptMapNode = document.getElementById("btn-close-concept-map-node") as HTMLButtonElement | null;
const btnConceptMap = document.getElementById("btn-concept-map") as HTMLButtonElement;
const btnShortcuts = document.getElementById("btn-shortcuts") as HTMLButtonElement | null;
const shortcutsModalOverlay = document.getElementById("shortcuts-modal-overlay") as HTMLDivElement;
const btnCloseShortcuts = document.getElementById("btn-close-shortcuts") as HTMLButtonElement | null;
const cardEditorOverlay = document.getElementById("card-editor-overlay") as HTMLDivElement | null;
const conceptMapView = new ConceptMapView("concept-map-canvas", "concept-map-canvas-wrap", "concept-map-empty");

const modalOverlays: HTMLElement[] = [];
[settingsOverlay, historyModalOverlay, conceptMapOverlay, shortcutsModalOverlay, appDialogOverlay, vaultManagerOverlay, imageOcclusionOverlay, cardEditorOverlay].forEach((o) => {
  if (o) modalOverlays.push(o);
});
modalOverlays.forEach((overlay) => {
  overlay.hidden = true;
  overlay.remove();
});

function hasMountedModal(): boolean {
  return modalOverlays.some((overlay) => overlay && overlay.isConnected);
}

function hasMountedModalExcept(overlay: HTMLElement | null): boolean {
  return modalOverlays.some((candidate) => candidate !== overlay && candidate.isConnected);
}

function mountOverlay(overlay: HTMLElement | null): void {
  if (!overlay) return;
  if (!overlay.isConnected) document.body.appendChild(overlay);
  overlay.hidden = false;
}

function unmountOverlay(overlay: HTMLElement | null): void {
  if (!overlay) return;
  overlay.hidden = true;
  overlay.remove();
}

/* ==================== MOVIMIENTO DE MENÚS ==================== */
const MENU_CLOSE_MS = 150;
const OVERLAY_CLOSE_MS = 160;
const displayMenuCloseTimers = new WeakMap<HTMLElement, number>();

/** Devuelve 0 cuando el usuario pidió reducir el movimiento. */
function motionDuration(duration: number): number {
  if (typeof window.matchMedia !== "function") return duration;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : duration;
}

/** Reinicia una animación CSS aunque el elemento ya la hubiera ejecutado. */
function replayAnimation(element: HTMLElement, className: string): void {
  element.classList.remove(className);
  void element.offsetWidth;
  element.classList.add(className);
}

function openDisplayMenu(element: HTMLElement, display: "flex" | "block"): void {
  const pending = displayMenuCloseTimers.get(element);
  if (pending !== undefined) {
    window.clearTimeout(pending);
    displayMenuCloseTimers.delete(element);
  }
  element.classList.remove("is-menu-closing");
  element.style.display = display;
  replayAnimation(element, "is-menu-opening");
}

function closeDisplayMenu(element: HTMLElement | null): void {
  if (!element || element.style.display === "none" || displayMenuCloseTimers.has(element)) return;
  element.classList.remove("is-menu-opening");
  element.classList.add("is-menu-closing");
  const finish = () => {
    displayMenuCloseTimers.delete(element);
    element.classList.remove("is-menu-closing");
    element.style.display = "none";
  };
  const delay = motionDuration(MENU_CLOSE_MS);
  if (delay === 0) {
    finish();
    return;
  }
  displayMenuCloseTimers.set(element, window.setTimeout(finish, delay));
}

window.addEventListener("error", (event) => {
  if (!hasMountedModal()) return;
  console.error("Error no controlado mientras había un modal abierto:", event.error || event.message);
  closeAllModalOverlays();
  showToast("Ocurrió un error en un diálogo. Se cerró para liberar la interfaz.");
});

window.addEventListener("unhandledrejection", (event) => {
  if (!hasMountedModal()) return;
  console.error("Promesa rechazada mientras había un modal abierto:", event.reason);
  closeAllModalOverlays();
  showToast("Ocurrió un error en un diálogo. Se cerró para liberar la interfaz.");
});


/* ==================== GUARDADO AL CERRAR ==================== */
// Web: intentar volcar las ediciones diferidas antes de abandonar la página.
window.addEventListener("beforeunload", () => {
  void vault.flushPendingSaves();
});

/**
 * Comprueba si WebGL está renderizando por software. Cubre el caso de equipos
 * sin GPU o con drivers bloqueados que la detección nativa no puede ver antes
 * de crear el webview (por ejemplo, el adaptador básico de Windows).
 */
function rendererLooksSoftware(): boolean {
  try {
    const gl = document.createElement("canvas").getContext("webgl");
    if (!gl) return true;
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const renderer = String(
      info
        ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL)
        : gl.getParameter(gl.RENDERER)
    );
    return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer);
  } catch {
    return false;
  }
}

// Tauri: esperar a que terminen las escrituras pendientes antes de destruir la ventana.
if (isTauri()) {
  document.body.classList.add("is-tauri");
  // En VMs, escritorios remotos y Linux sin GPU el backend desactiva la
  // aceleración del webview. Sin GPU, los `backdrop-filter` obligan a
  // rasterizar toda la superficie en cada repintado; quitarlos mantiene la
  // interfaz fluida sin cambiar la estructura visual.
  void invoke<boolean>("software_rendering_active")
    .then((active) => {
      if (active || rendererLooksSoftware()) {
        document.documentElement.dataset.renderMode = "software";
      }
    })
    .catch(() => {
      // Builds antiguas no exponen el comando: se conserva el modo normal.
    });
  const appWindow = getCurrentWindow();
  const updateMaximizeIcon = async () => {
    if (!btnWindowMaximize) return;
    const maximized = await appWindow.isMaximized();
    btnWindowMaximize.title = maximized ? "Restaurar" : "Maximizar";
    btnWindowMaximize.setAttribute("aria-label", maximized ? "Restaurar" : "Maximizar");
    btnWindowMaximize.innerHTML = maximized
      ? '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 1h8v8" fill="none" stroke="currentColor" stroke-width="1.2"/><rect x="1" y="3" width="8" height="8" fill="none" stroke="currentColor" stroke-width="1.2"/></svg>'
      : '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><rect x="1" y="1" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.2"/></svg>';
  };
  btnWindowMinimize?.addEventListener("click", () => { void appWindow.minimize(); });
  btnWindowMaximize?.addEventListener("click", async () => {
    await appWindow.toggleMaximize();
    await updateMaximizeIcon();
  });
  btnWindowClose?.addEventListener("click", () => { void appWindow.close(); });
  void appWindow.onResized(() => { void updateMaximizeIcon(); });
  void updateMaximizeIcon();
  void getCurrentWindow()
    .onCloseRequested(async (event) => {
      event.preventDefault();
      try {
        await vault.flushPendingSaves();
      } catch (error) {
        console.error("No se pudieron guardar los cambios antes de cerrar:", error);
      } finally {
        await getCurrentWindow().destroy();
      }
    })
    .catch((error: unknown) => {
      console.error("No se pudo registrar el guardado al cerrar:", error);
    });
}

/** El ámbito de borrado solo existe en su diálogo; el resto lo oculta. */
function setAppDialogScopeVisible(visible: boolean): void {
  if (appDialogScopeLabel) appDialogScopeLabel.hidden = !visible;
  if (appDialogScope) {
    appDialogScope.hidden = !visible;
    syncCustomSelect(appDialogScope);
  }
}

function closeAppDialog(): void {
  unmountOverlay(appDialogOverlay);
  const resolveText = textDialogResolver;
  const resolveConfirm = confirmDialogResolver;
  const resolveLogDelete = logDeleteResolver;
  textDialogResolver = null;
  textDialogAllowEmpty = false;
  confirmDialogResolver = null;
  logDeleteResolver = null;
  setAppDialogScopeVisible(false);
  resolveLogDelete?.(null);
  resetTextDialogValidation();      // ← nueva
  appDialogInput.type = "text";
  resolveText?.(null);
  resolveConfirm?.(false);
}

function resetTextDialogValidation(): void {
  textDialogValidator = null;
  appDialogError.hidden = true;
  appDialogError.innerText = "";
  appDialogAccept.disabled = false;
}

function runTextDialogValidation(): boolean {
  if (!textDialogValidator) return true;
  const error = textDialogValidator(appDialogInput.value.trim());
  appDialogError.hidden = !error;
  appDialogError.innerText = error ?? "";
  appDialogAccept.disabled = !!error;
  return !error;
}

function runModalBoundary(
  modalName: string,
  fallback: () => void,
  render: () => void
): void {
  try {
    render();
  } catch (error) {
    console.error(`No se pudo mostrar el modal ${modalName}:`, error);
    fallback();
    showToast("Ocurrió un error en un diálogo. Se cerró para liberar la interfaz.");
  }
}

function showTextDialog(
  title: string,
  label: string,
  value: string,
  options: TextDialogOptions = {}
): Promise<string | null> {
  return new Promise((resolve) => {
    textDialogResolver = resolve;
    textDialogAllowEmpty = options.allowEmpty === true;
    runModalBoundary("el diálogo", closeAppDialog, () => {
      appDialogTitle.innerText = title;
      appDialogMessage.innerText = options.message || "";
      appDialogMessage.hidden = !options.message;
      setAppDialogScopeVisible(false);
      appDialogInputLabel.hidden = false;
      appDialogInputLabel.innerText = label;
      appDialogInput.hidden = false;
      appDialogInput.type = options.inputType || "text";
      appDialogInput.required = !textDialogAllowEmpty;
      appDialogInput.value = value;
      textDialogValidator = options.validate ?? null;
      appDialogError.hidden = true;
      appDialogAccept.disabled = false;
      appDialogAccept.innerText = translate("Guardar");
      mountOverlay(appDialogOverlay);
      requestAnimationFrame(() => {
        if (appDialogOverlay.hidden) return;
        appDialogInput.focus();
        if (appDialogInput.type !== "date") appDialogInput.select();
      });
    });
  });
}

function validatePageTitle(value: string, pageId: string): string | null {
  const name = normalizeDeckTitle(value);
  if (!name) return "El nombre no puede estar vacío.";
  if (hasInvalidDeckTitleCharacters(splitDeckTitle(name))) {
    return 'El nombre no puede contener \\ / : * ? " < > |. Para separar mazos usa →.';
  }
  const duplicate = vault
    .getPages()
    .some(
      (page) =>
        page.id !== pageId &&
        normalizeDeckTitle(page.title).toLowerCase() === name.toLowerCase()
    );
  if (duplicate) return "Ya existe una nota con ese nombre. Elige otro.";
  return null;
}

function showFallbackConfirm(message: string, acceptLabel: string): Promise<boolean> {
  return new Promise((resolve) => {
    confirmDialogResolver = resolve;
    runModalBoundary("el diálogo de confirmación", closeAppDialog, () => {
      resetTextDialogValidation();
      appDialogTitle.innerText = translate("Confirmar acción");
      appDialogMessage.innerText = message;
      appDialogMessage.hidden = false;
      setAppDialogScopeVisible(false);
      appDialogInputLabel.hidden = true;
      appDialogInput.hidden = true;
      appDialogInput.required = false;
      appDialogAccept.innerText = acceptLabel;
      mountOverlay(appDialogOverlay);
      appDialogAccept.focus();
    });
  });
}

/** Confirmación de borrado de logs con ámbito por años. */
function confirmLogDeletion(
  message: string,
  acceptLabel: string
): Promise<LogDeleteScope | null> {
  return new Promise((resolve) => {
    logDeleteResolver = resolve;
    runModalBoundary("el diálogo de confirmación", closeAppDialog, () => {
      resetTextDialogValidation();
      appDialogTitle.innerText = translate("Confirmar borrado");
      appDialogMessage.innerText = message;
      appDialogMessage.hidden = false;
      appDialogInputLabel.hidden = true;
      appDialogInput.hidden = true;
      appDialogInput.required = false;
      if (appDialogScope) appDialogScope.value = "all";
      setAppDialogScopeVisible(true);
      appDialogAccept.innerText = acceptLabel;
      mountOverlay(appDialogOverlay);
      appDialogScope?.focus();
    });
  });
}

/** Ejecuta la acción de borrado: stats + ring por ámbito, sin backup; no toca FSRS. */
async function executeLogDeletion(scope: LogDeleteScope, year: number): Promise<void> {
  await reviewProgress.clearScope(scope, year);
}

appDialogForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (textDialogResolver) {
    if (!runTextDialogValidation()) return;   // ← nuevo: el diálogo se queda abierto
    const resolve = textDialogResolver;
    const allowEmpty = textDialogAllowEmpty;
    textDialogResolver = null;
    textDialogAllowEmpty = false;
    resetTextDialogValidation();
    setAppDialogScopeVisible(false);
    unmountOverlay(appDialogOverlay);
    const raw = appDialogInput.value.trim();
    appDialogInput.type = "text";
    resolve(allowEmpty ? raw : raw || null);
    return;
  }
  if (logDeleteResolver) {
    const resolve = logDeleteResolver;
    logDeleteResolver = null;
    const scope = (appDialogScope?.value ?? "all") as LogDeleteScope;
    setAppDialogScopeVisible(false);
    unmountOverlay(appDialogOverlay);
    resolve(scope);
    return;
  }
  if (confirmDialogResolver) {
    const resolve = confirmDialogResolver;
    confirmDialogResolver = null;
    setAppDialogScopeVisible(false);
    unmountOverlay(appDialogOverlay);
    resolve(true);
  }
});

appDialogInput.addEventListener("input", () => {
  runTextDialogValidation();
});

appDialogCancel.addEventListener("click", closeAppDialog);
appDialogOverlay.addEventListener("click", (event) => {
  if (event.target === appDialogOverlay) closeAppDialog();
});

async function confirmAction(message: string, acceptLabel: string): Promise<boolean> {
  return showFallbackConfirm(message, acceptLabel);
}

/* ==================== THEME & TYPOGRAPHY MANAGEMENT ==================== */
function setupPomodoroSelect(
  select: HTMLSelectElement,
  values: number[],
  suffix: string,
  selectedValue: number
): void {
  select.innerHTML = "";
  const allValues = values.includes(selectedValue) ? values : [...values, selectedValue].sort((a, b) => a - b);
  allValues.forEach((value) => {
    const option = document.createElement("option");
    option.value = String(value);
    option.textContent = `${value}${suffix}`;
    select.appendChild(option);
  });
  select.value = String(selectedValue);
  syncCustomSelect(select);
}

function initThemeAndTypography() {
  // Una instalación nueva arranca en claro; las preferencias ya guardadas
  // por el usuario se respetan.
  const savedTheme = localStorage.getItem("sinnotas-theme") || "light";
  setTheme(savedTheme === "light");

  // Preferencia obsoleta retirada: se limpia el valor heredado.
  localStorage.removeItem("sinnotas-visual");
  document.documentElement.removeAttribute("data-visual");

  const savedAccent = localStorage.getItem("sinnotas-accent");
  setAccent(accentColors.includes(savedAccent as AccentColor) ? savedAccent as AccentColor : "blue");

  const savedFont = (localStorage.getItem("sinnotas-font") as TypographyType) || "sans";
  if (savedFont === "system") {
    const savedSystemFont = localStorage.getItem("sinnotas-system-font");
    if (savedSystemFont) {
      applySystemFont(savedSystemFont);
      if (systemFontSelect) {
        systemFontSelect.value = savedSystemFont;
        syncCustomSelect(systemFontSelect);
      }
    } else {
      setFont("sans");
    }
  } else {
    setFont(savedFont);
  }

  const savedPageWidth = Number(localStorage.getItem("sinnotas-page-width"));
  setPageWidth(migrateLegacyPageWidth(savedPageWidth));

  initTypographySettings();

  // El control de intensidad del resplandor se retiró: se limpia el valor
  // guardado para que vuelva a su intensidad por defecto (1).
  localStorage.removeItem("sinnotas-glow-intensity");

  const savedFocusMinutes = Number(localStorage.getItem("sinnotas-pomodoro-focus")) || 25;
  const savedBreakMinutes = Number(localStorage.getItem("sinnotas-pomodoro-break")) || 5;
  const savedLongBreakMinutes = Number(localStorage.getItem("sinnotas-pomodoro-long-break")) || 15;
  const savedSessionsBeforeLongBreak = Number(localStorage.getItem("sinnotas-pomodoro-sessions")) || 4;
  pomodoroFocusMinutes = Math.max(1, Math.min(120, savedFocusMinutes));
  pomodoroBreakMinutes = Math.max(1, Math.min(60, savedBreakMinutes));
  pomodoroLongBreakMinutes = Math.max(1, Math.min(120, savedLongBreakMinutes));
  pomodoroSessionsBeforeLongBreak = Math.max(1, Math.min(12, savedSessionsBeforeLongBreak));
  pomodoroHeadbarVisible = localStorage.getItem("sinnotas-pomodoro-headbar") !== "false";
  pomodoroSoundEnabled = localStorage.getItem("sinnotas-pomodoro-sound") !== "false";
  pomodoroCountUp = localStorage.getItem("sinnotas-pomodoro-count-up") === "true";
  pomodoroFocusSaveModeInput.value = readFocusSaveMode();
  syncCustomSelect(pomodoroFocusSaveModeInput);
  setupPomodoroSelect(pomodoroFocusDurationInput, [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 60, 90, 120], " min", pomodoroFocusMinutes);
  setupPomodoroSelect(pomodoroBreakDurationInput, [1, 3, 5, 10, 15, 20, 30, 45, 60], " min", pomodoroBreakMinutes);
  setupPomodoroSelect(pomodoroLongBreakDurationInput, [5, 10, 15, 20, 25, 30, 45, 60, 90, 120], " min", pomodoroLongBreakMinutes);
  setupPomodoroSelect(pomodoroSessionsBeforeLongBreakInput, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], "", pomodoroSessionsBeforeLongBreak);
  pomodoroShowHeadbarInput.checked = pomodoroHeadbarVisible;
  pomodoroSoundInput.checked = pomodoroSoundEnabled;
  pomodoroCountUpInput.checked = pomodoroCountUp;

  const [keyAgain, keyHard, keyGood, keyEasy] = normalizeRatingKeys([
    localStorage.getItem("sinnotas-flashcard-key-again"),
    localStorage.getItem("sinnotas-flashcard-key-hard"),
    localStorage.getItem("sinnotas-flashcard-key-good"),
    localStorage.getItem("sinnotas-flashcard-key-easy"),
  ]);
  flashcardKeyAgain.value = keyAgain;
  flashcardKeyHard.value = keyHard;
  flashcardKeyGood.value = keyGood;
  flashcardKeyEasy.value = keyEasy;

}

const FALLBACK_SYSTEM_FONTS = [
  "Arial",
  "Calibri",
  "Cambria",
  "Cantarell",
  "Comic Sans MS",
  "Consolas",
  "Courier New",
  "DejaVu Sans",
  "DejaVu Serif",
  "Georgia",
  "Helvetica",
  "Inter",
  "Liberation Sans",
  "Liberation Serif",
  "Noto Sans",
  "Open Sans",
  "Roboto",
  "Segoe UI",
  "Tahoma",
  "Times New Roman",
  "Trebuchet MS",
  "Ubuntu",
  "Verdana",
];

let systemFontsLoadStarted = false;

/** Enumera fuentes nativas solo cuando el usuario abre Apariencia. */
function ensureSystemFontsLoaded(): void {
  if (systemFontsLoadStarted) return;
  systemFontsLoadStarted = true;
  void loadSystemFonts();
}

async function loadSystemFonts(): Promise<void> {
  if (!systemFontSelect) return;

  let families: string[] = [];

  // En Tauri `queryLocalFonts` no existe: el backend enumera las fuentes
  // nativas (fontconfig en Linux/macOS y el registro en Windows).
  if (isTauri()) {
    try {
      families = await invoke<string[]>("list_system_fonts");
    } catch (error) {
      console.warn("No se pudieron enumerar las fuentes nativas:", error);
    }
  }

  // Navegadores compatibles con Font Access API (modo web).
  if (families.length === 0 && "queryLocalFonts" in window) {
    try {
      // @ts-ignore - queryLocalFonts no está en los tipos estándar todavía.
      const fonts = await (window as any).queryLocalFonts();
      fonts.forEach((font: any) => {
        if (typeof font.family === "string" && font.family.trim()) {
          families.push(font.family.trim());
        }
      });
    } catch (error) {
      console.warn("No se pudieron cargar las fuentes locales:", error);
    }
  }

  if (families.length === 0) families = [...FALLBACK_SYSTEM_FONTS];

  const sortedFamilies = Array.from(new Set(families))
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));

  systemFontSelect.querySelectorAll("option[data-system-font]").forEach((option) => option.remove());
  // Un único fragmento evita cientos de reflows al insertar la lista completa.
  const fragment = document.createDocumentFragment();
  sortedFamilies.forEach((family) => {
    const option = document.createElement("option");
    option.value = family;
    option.textContent = family;
    option.dataset.systemFont = "true";
    fragment.appendChild(option);
  });
  systemFontSelect.appendChild(fragment);

  // La fuente elegida se aplica al arrancar aunque el sistema no la enumere:
  // el CSS usará esa familia o su fallback si ya no está instalada.
  const savedSystemFont = localStorage.getItem("sinnotas-system-font");
  if (savedSystemFont) {
    if (!sortedFamilies.includes(savedSystemFont)) {
      const option = document.createElement("option");
      option.value = savedSystemFont;
      option.textContent = savedSystemFont;
      option.dataset.systemFont = "true";
      systemFontSelect.appendChild(option);
    }
    systemFontSelect.value = savedSystemFont;
    syncCustomSelect(systemFontSelect);
    applySystemFont(savedSystemFont);
  }

  systemFontSelect.addEventListener("change", () => {
    const selectedFont = systemFontSelect.value;
    if (selectedFont) {
      applySystemFont(selectedFont);
      localStorage.setItem("sinnotas-system-font", selectedFont);
      settingsDropdownMenu.querySelectorAll<HTMLButtonElement>(".font-option-btn[data-font]").forEach((btn) => {
        btn.classList.remove("active");
      });
      showToast(`${translate("Tipografía del sistema aplicada")}: ${selectedFont}`);
    } else {
      localStorage.removeItem("sinnotas-system-font");
      setFont("sans");
    }
  });
}

function applySystemFont(fontFamily: string): void {
  document.documentElement.style.setProperty("--ls-system-font", `"${fontFamily}", system-ui, -apple-system, BlinkMacSystemFont, sans-serif`);
  document.documentElement.setAttribute("data-font", "system");
  localStorage.setItem("sinnotas-font", "system");
  settingsDropdownMenu.querySelectorAll<HTMLButtonElement>(".font-option-btn[data-font]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.font === "system");
  });
  conceptMapView.refreshTypography();
  graphView?.refresh();
}

let nativeScrollbarFrame = 0;

/**
 * WebKitGTK pinta las barras con el tema nativo de GTK e ignora
 * `scrollbar-color`/`::-webkit-scrollbar` en varias versiones (Snap/Flatpak
 * incluidos). Este comando traslada el acento activo al slider nativo; en el
 * navegador no hace nada. Se agrupa en un frame para que encadenar
 * tema + acento no dispare dos invocaciones.
 */
function syncNativeScrollbarTheme(): void {
  if (!isTauri() || nativeScrollbarFrame !== 0) return;
  nativeScrollbarFrame = window.requestAnimationFrame(() => {
    nativeScrollbarFrame = 0;
    // Se lee en el frame siguiente: los atributos `data-*` ya están aplicados
    // y `--ls-accent` contiene el valor resuelto del acento elegido.
    const accent = getComputedStyle(document.documentElement)
      .getPropertyValue("--ls-accent")
      .trim();
    if (!accent) return;
    void invoke("set_native_scrollbar_style", { accent }).catch(() => {
      // El CSS sigue funcionando aunque GTK no acepte el color.
    });
  });
}

function setTheme(isLight: boolean) {
  if (isLight) {
    document.documentElement.setAttribute("data-theme", "light");
    localStorage.setItem("sinnotas-theme", "light");
  } else {
    document.documentElement.removeAttribute("data-theme");
    localStorage.setItem("sinnotas-theme", "dark");
  }
  // El switch es solo iconos (sol/luna): no escribir textContent desde JS,
  // borraría los SVG. El estado lo expone `aria-checked`.
  btnThemeSwitch.setAttribute("aria-checked", String(isLight));
  syncNativeScrollbarTheme();
}

function setAccent(accent: AccentColor): void {
  document.documentElement.setAttribute("data-accent", accent);
  localStorage.setItem("sinnotas-accent", accent);
  settingsDropdownMenu.querySelectorAll<HTMLButtonElement>("[data-accent-option]").forEach((button) => {
    const selected = button.dataset.accentOption === accent;
    button.setAttribute("aria-pressed", String(selected));
    button.classList.toggle("active", selected);
  });
  syncNativeScrollbarTheme();
}

function setFont(font: TypographyType) {
  document.documentElement.setAttribute("data-font", font);
  localStorage.setItem("sinnotas-font", font);

  if (font !== "system") {
    document.documentElement.style.removeProperty("--ls-system-font");
    localStorage.removeItem("sinnotas-system-font");
    if (systemFontSelect) {
      systemFontSelect.value = "";
      syncCustomSelect(systemFontSelect);
    }
  }

  settingsDropdownMenu.querySelectorAll<HTMLButtonElement>(".font-option-btn[data-font]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.font === font);
  });
  conceptMapView.refreshTypography();
  graphView?.refresh();
}

/**
 * Ancho del "box" de Editor, Diarios y Todas las páginas, como porcentaje del
 * ancho disponible de la interfaz (no de un número fijo de píxeles). Así las
 * tres vistas crecen con la ventana y el ajustador es siempre relativo.
 */
function setPageWidth(value: number): void {
  const clamped = Math.max(50, Math.min(100, value));
  const percent = 50 + Math.round((clamped - 50) / 5) * 5;
  document.documentElement.style.setProperty("--ls-page-width", `${percent}%`);
  pageWidthSlider.value = String(percent);
  pageWidthValue.value = `${percent} %`;
  localStorage.setItem("sinnotas-page-width", String(percent));
}

/** Convierte el antiguo valor en píxeles guardado antes de usar porcentajes. */
function migrateLegacyPageWidth(saved: number): number {
  if (!Number.isFinite(saved) || saved <= 0) return 100;
  if (saved <= 100) return saved;
  const available = Math.max(600, document.querySelector(".main-container")?.clientWidth || window.innerWidth);
  return Math.min(100, Math.max(50, Math.round((saved / available) * 20) * 5));
}

let currentFontSizes = readFontSizes();

/** Cada tamaño muestra su propio botón de restaurar cuando difiere del default. */
function syncResetTypographyVisibility(): void {
  const keys = Object.keys(DEFAULT_FONT_SIZES) as FontSizeKey[];
  typographyControls
    ?.querySelectorAll<HTMLButtonElement>("[data-font-size-reset]")
    .forEach((button) => {
      const key = button.dataset.fontSizeReset as FontSizeKey;
      button.hidden = currentFontSizes[key] === DEFAULT_FONT_SIZES[key];
    });
  if (btnResetTypography) {
    btnResetTypography.hidden = !keys.some(
      (key) => currentFontSizes[key] !== DEFAULT_FONT_SIZES[key]
    );
  }
}

function renderFontSizeControls(): void {
  if (!typographyControls) return;
  const fragment = document.createDocumentFragment();
  FONT_SIZE_DEFINITIONS.forEach((definition) => {
    const row = document.createElement("label");
    row.className = "typography-control";
    row.dataset.fontSizeRow = definition.key;

    const name = document.createElement("span");
    name.textContent = translate(definition.label);

    const input = document.createElement("input");
    input.type = "range";
    input.min = String(definition.min);
    input.max = String(definition.max);
    input.step = String(definition.step);
    input.value = String(currentFontSizes[definition.key]);
    input.dataset.fontSizeInput = definition.key;
    input.setAttribute("aria-label", translate(definition.label));

    const unitLabel = definition.unit === "em" ? "em" : "px";
    const output = document.createElement("output");
    output.dataset.fontSizeOutput = definition.key;
    output.value = `${currentFontSizes[definition.key]} ${unitLabel}`;

    const reset = document.createElement("button");
    reset.type = "button";
    reset.className = "btn-icon font-size-reset";
    reset.dataset.fontSizeReset = definition.key;
    reset.title = `Restaurar ${translate(definition.label)}`;
    reset.setAttribute("aria-label", reset.title);
    reset.innerHTML =
      '<svg class="shortcut-reset-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 3v6h6"/></svg>';
    reset.addEventListener("click", (event) => {
      event.preventDefault();
      writeFontSize(definition.key, DEFAULT_FONT_SIZES[definition.key]);
      currentFontSizes[definition.key] = DEFAULT_FONT_SIZES[definition.key];
      refreshFontSizeControls();
      showToast(translate("Tamaños de texto restaurados"));
    });

    const valueWrap = document.createElement("span");
    valueWrap.className = "typography-control-value";
    valueWrap.append(output, reset);

    input.addEventListener("input", () => {
      currentFontSizes[definition.key] = writeFontSize(
        definition.key,
        Number(input.value)
      );
      // Actualizar solo la variable afectada evita reescribir las otras 10
      // en cada movimiento del slider, lo que provocaba bloqueos.
      const def = fontSizeDefinition(definition.key);
      document.documentElement.style.setProperty(
        def.cssVariable,
        def.unit === "em"
          ? String(currentFontSizes[definition.key])
          : `${currentFontSizes[definition.key]}px`
      );
      if (definition.key === "ui") {
        const scale = mobileFontScale(currentFontSizes.ui);
        document.documentElement.style.setProperty("--ls-font-scale", String(scale));
        document.documentElement.style.setProperty("--mobile-font-scale", String(scale));
      }
      output.value = `${currentFontSizes[definition.key]} ${unitLabel}`;
      syncResetTypographyVisibility();
    });

    row.append(name, input, valueWrap);
    fragment.appendChild(row);
  });

  typographyControls.replaceChildren(fragment);
  applyFontSizes(currentFontSizes);
  syncResetTypographyVisibility();
}

function refreshFontSizeControls(): void {
  if (!typographyControls) return;
  currentFontSizes = readFontSizes();
  typographyControls
    .querySelectorAll<HTMLInputElement>("[data-font-size-input]")
    .forEach((input) => {
      const key = input.dataset.fontSizeInput as FontSizeKey | undefined;
      if (!key) return;
      const value = currentFontSizes[key];
      const unitLabel = fontSizeDefinition(key).unit === "em" ? "em" : "px";
      input.value = String(value);
      const output = typographyControls.querySelector<HTMLOutputElement>(
        `[data-font-size-output="${key}"]`
      );
      if (output) output.value = `${value} ${unitLabel}`;
    });
  applyFontSizes(currentFontSizes);
  if (flashcardTextSizeInput && flashcardTextSizeValue) {
    const value = currentFontSizes.flashcardText;
    flashcardTextSizeInput.value = String(value);
    flashcardTextSizeValue.value = `${value} em`;
  }
  syncResetTypographyVisibility();
}

function initTypographySettings(): void {
  currentFontSizes = readFontSizes();
  renderFontSizeControls();
  btnResetTypography?.addEventListener("click", () => {
    resetFontSizes();
    refreshFontSizeControls();
    showToast(translate("Tamaños de texto restaurados"));
  });
}


type FlashcardSettingsSection = "general" | "review" | "pomodoro";
type FocusSettingsSection = "pomodoro" | "statistics";
const FLASHCARD_SETTINGS_SECTION_KEY = "sinnotas-flashcard-settings-section";
const FOCUS_SETTINGS_SECTION_KEY = "sinnotas-focus-settings-section";

function isFlashcardSettingsSection(value: unknown): value is FlashcardSettingsSection {
  return value === "general" || value === "review" || value === "pomodoro";
}

function readFlashcardSettingsSection(): FlashcardSettingsSection {
  const stored = localStorage.getItem(FLASHCARD_SETTINGS_SECTION_KEY);
  return isFlashcardSettingsSection(stored) ? stored : "general";
}

function switchFlashcardSettingsSection(
  section: FlashcardSettingsSection,
  persist = true
): void {
  settingsDropdownMenu
    .querySelectorAll<HTMLButtonElement>("[data-flashcard-settings-section]")
    .forEach((tab) => {
      const selected = tab.dataset.flashcardSettingsSection === section;
      tab.classList.toggle("active", selected);
      tab.setAttribute("aria-selected", String(selected));
    });
  settingsDropdownMenu
    .querySelectorAll<HTMLElement>("[data-flashcard-settings-content]")
    .forEach((panel) => {
      const selected = panel.dataset.flashcardSettingsContent === section;
      panel.hidden = !selected;
      panel.classList.toggle("active", selected);
    });
  if (persist) localStorage.setItem(FLASHCARD_SETTINGS_SECTION_KEY, section);
}

settingsDropdownMenu
  .querySelectorAll<HTMLButtonElement>("[data-flashcard-settings-section]")
  .forEach((tab) => {
    tab.addEventListener("click", () => {
      const section = tab.dataset.flashcardSettingsSection;
      if (isFlashcardSettingsSection(section)) switchFlashcardSettingsSection(section);
    });
  });

switchFlashcardSettingsSection(readFlashcardSettingsSection(), false);

function readFocusSettingsSection(): FocusSettingsSection {
  const stored = localStorage.getItem(FOCUS_SETTINGS_SECTION_KEY);
  return stored === "statistics" ? "statistics" : "pomodoro";
}

function switchFocusSettingsSection(
  section: FocusSettingsSection,
  persist = true
): void {
  settingsDropdownMenu
    .querySelectorAll<HTMLButtonElement>("[data-focus-settings-section]")
    .forEach((tab) => {
      const selected = tab.dataset.focusSettingsSection === section;
      tab.classList.toggle("active", selected);
      tab.setAttribute("aria-selected", String(selected));
    });
  settingsDropdownMenu
    .querySelectorAll<HTMLElement>("[data-focus-settings-content]")
    .forEach((panel) => {
      const selected = panel.dataset.focusSettingsContent === section;
      panel.hidden = !selected;
      panel.classList.toggle("active", selected);
    });
  if (persist) localStorage.setItem(FOCUS_SETTINGS_SECTION_KEY, section);
  if (section === "statistics") {
    void loadStatsYear(statsYear);
  }
}

settingsDropdownMenu
  .querySelectorAll<HTMLButtonElement>("[data-focus-settings-section]")
  .forEach((tab) => {
    tab.addEventListener("click", () => {
      const section = tab.dataset.focusSettingsSection;
      if (section === "pomodoro" || section === "statistics") {
        switchFocusSettingsSection(section);
      }
    });
  });

switchFocusSettingsSection(readFocusSettingsSection(), false);

/** Abre Ajustes directamente en la subsección de Flashcards indicada. */
function openFlashcardSettings(section: FlashcardSettingsSection = "general"): void {
  switchSettingsTab("flashcards");
  switchFlashcardSettingsSection(section);
  openSettingsOverlay();
}

/** Abre Ajustes directamente en la sección Enfoque (Pomodoro o Estadísticas). */
function openFocusSettings(section: FocusSettingsSection = "pomodoro"): void {
  switchSettingsTab("focus");
  switchFocusSettingsSection(section);
  openSettingsOverlay();
}

/** Carga los diarios del año visible sin reemplazar los contadores en memoria. */
async function loadStatsYear(year: number): Promise<void> {
  try {
    await pomodoroStore.load();
    statsFocusEntries = pomodoroStore
      .getStats()
      .days
      .filter((day) => day.date.startsWith(`${year}-`));
  } catch (error) {
    console.warn("No se pudieron leer las estadísticas de enfoque:", error);
    statsFocusEntries = [];
  }
  renderFocusStatistics();
}

statsYearPrev?.addEventListener("click", () => {
  statsYear = Math.max(2000, statsYear - 1);
  void loadStatsYear(statsYear);
});
statsYearNext?.addEventListener("click", () => {
  statsYear = Math.min(new Date().getFullYear(), statsYear + 1);
  void loadStatsYear(statsYear);
});

function renderFocusStatistics(): void {
  const reviewCounters = reviewProgress
    .getStatsCounters()
    .filter((day) => day.date.startsWith(`${statsYear}-`));
  const reference = statsReferenceForYear(statsYear);
  const review = buildReviewAnalyticsFromStats(reviewCounters, reference, statsYear);
  const focus = buildFocusAnalytics(statsFocusEntries, statsReferenceForYear(statsYear));
  if (statsYearLabel) statsYearLabel.textContent = String(statsYear);
  if (statReviewsTotal) statReviewsTotal.textContent = String(review.totalReviews);
  if (statStreakCurrent) statStreakCurrent.textContent = String(review.currentStreak);
  if (statStreakLongest) statStreakLongest.textContent = String(review.longestStreak);
  if (statActiveDays) statActiveDays.textContent = String(review.activeDays30);
  if (statFocusTotal) statFocusTotal.textContent = String(Math.floor(focus.totalSeconds / 60));
  if (statFocusMonth) statFocusMonth.textContent = String(focus.minutesThisMonth);
  if (statFocusWeek) statFocusWeek.textContent = String(focus.minutesThisWeek);
  if (statFocusSessions) statFocusSessions.textContent = String(focus.sessions);
  if (focusTotalMinutesEl) {
    focusTotalMinutesEl.textContent = String(Math.floor(focus.totalSeconds / 60));
  }

  const weekdays = ["D", "L", "M", "X", "J", "V", "S"];
  const monthLabels = Array.from({ length: 12 }, (_value, index) =>
    new Intl.DateTimeFormat(currentLanguage(), { month: "short" }).format(new Date(statsYear, index, 1))
  );
  const bucketHours = (values: number[]) =>
    Array.from({ length: 6 }, (_value, index) =>
      values.slice(index * 4, index * 4 + 4).reduce((sum, value) => sum + value, 0)
    );
  const hourLabels = Array.from(
    { length: 6 },
    (_value, index) => `${String(index * 4).padStart(2, "0")}–${String(index * 4 + 3).padStart(2, "0")}`
  );
  renderStatsChart(chartReviewWeekdays, review.weekdayCounts, weekdays, (value) => String(value));
  renderStatsChart(chartReviewMonths, review.monthCounts, monthLabels, (value) => String(value));
  renderStatsChart(chartReviewHours, bucketHours(review.hourCounts), hourLabels, (value) => String(value));
  renderStatsChart(chartFocusMonths, focus.monthMinutes, monthLabels, (value) => `${Math.round(value)}m`);
  renderStatsChart(chartFocusHours, bucketHours(focus.hourMinutes), hourLabels, (value) => `${Math.round(value)}m`);
}

function switchSettingsTab(tabName: string): void {
  settingsDropdownMenu.querySelectorAll<HTMLButtonElement>("[data-settings-tab]").forEach((tab) => {
    const selected = tab.dataset.settingsTab === tabName;
    tab.classList.toggle("active", selected);
    tab.setAttribute("aria-selected", String(selected));
  });
  settingsDropdownMenu.querySelectorAll<HTMLElement>("[data-settings-panel]").forEach((panel) => {
    const selected = panel.dataset.settingsPanel === tabName;
    panel.hidden = !selected;
    panel.classList.toggle("active", selected);
  });
  localStorage.setItem("sinnotas-settings-tab", tabName);
  if (tabName === "flashcards") {
    // Al abrir/cambiar a esta pestaña, resincronizar con el vault actual para
    // que las notas borradas desaparezcan y las nuevas aparezcan.
    renderFlashcardPagesFilter(true);
    if (!settingsOverlay.hidden) {
      settingsSplash.show();
      void refreshFlashcardDecksFromVault(false)
        .catch((error: unknown) => console.error("No se pudieron refrescar los mazos:", error))
        .finally(() => settingsSplash.hide());
    }
  }
  if (tabName === "focus") {
    renderFocusStatistics();
  }
  if (tabName === "about") {
    // El overlay se desmonta al arrancar: hay que resolver el nodo al abrirlo.
    const versionEl = document.getElementById("about-version");
    if (versionEl) versionEl.textContent = packageInfo.version;
  }
  if (tabName === "saved") {
    void refreshActiveSnapshotNotesList();
  }
  if (tabName === "shortcuts") {
    renderShortcutSettings();
  }
  if (tabName === "appearance" && settingsOverlay.isConnected) {
    ensureSystemFontsLoaded();
  }
}

settingsDropdownMenu.querySelectorAll<HTMLButtonElement>("[data-settings-tab]").forEach((tab) => {
  tab.addEventListener("click", () => {
    if (tab.dataset.settingsTab) switchSettingsTab(tab.dataset.settingsTab);
  });
});

const settingsTabNames = ["appearance", "flashcards", "focus", "saved", "shortcuts", "advanced", "about"];
// "Pomodoro" pasó de Flashcards a su propia pestaña Enfoque; "Repaso" sigue
// en Flashcards y "Grafo" vive en su vista. Migrar las preferencias antiguas.
const storedSettingsTab = localStorage.getItem("sinnotas-settings-tab");
if (storedSettingsTab === "graph") {
  localStorage.setItem("sinnotas-settings-tab", "appearance");
} else if (storedSettingsTab === "pomodoro") {
  localStorage.setItem("sinnotas-settings-tab", "focus");
  localStorage.setItem(FOCUS_SETTINGS_SECTION_KEY, "pomodoro");
  switchFocusSettingsSection("pomodoro", false);
} else if (storedSettingsTab === "review") {
  localStorage.setItem("sinnotas-settings-tab", "flashcards");
  localStorage.setItem(FLASHCARD_SETTINGS_SECTION_KEY, "review");
  switchFlashcardSettingsSection("review", false);
}
if (localStorage.getItem(FLASHCARD_SETTINGS_SECTION_KEY) === "pomodoro") {
  localStorage.setItem(FLASHCARD_SETTINGS_SECTION_KEY, "general");
  localStorage.setItem(FOCUS_SETTINGS_SECTION_KEY, "pomodoro");
  switchFlashcardSettingsSection("general", false);
  switchFocusSettingsSection("pomodoro", false);
}
const initialSettingsTab = localStorage.getItem("sinnotas-settings-tab");
switchSettingsTab(
  initialSettingsTab && settingsTabNames.includes(initialSettingsTab)
    ? initialSettingsTab
    : "appearance"
);

// Flashcard settings
flashcardReviewOrderSelect.value = flashcardReviewOrder;
flashcardReviewOrderSelect.addEventListener("change", () => {
  const value = flashcardReviewOrderSelect.value;
  if (value !== "new-first" && value !== "reviews-first" && value !== "mixed") return;
  flashcardReviewOrder = value;
  localStorage.setItem("sinnotas-flashcard-review-order", value);
  if (currentView === "flashcards") startFlashcardsSession();
  showToast(translate("Orden de repaso actualizado."));
});

// Tamaño de texto de la tarjeta: 0.8em (mínimo) a 3em (máximo), 1em por defecto.
function syncFlashcardSizeControls(): void {
  const value = clampFontSize("flashcardText", currentFontSizes.flashcardText);
  if (cardFontSizeValue) cardFontSizeValue.value = `${value} em`;
  if (cardFontDecreaseButton) cardFontDecreaseButton.disabled = value <= 0.8;
  if (cardFontIncreaseButton) cardFontIncreaseButton.disabled = value >= 3;
}

/** Ajusta el texto de la tarjeta con los botones − / + sin abrir Ajustes. */
function nudgeFlashcardTextSize(delta: number): void {
  const next = clampFontSize("flashcardText", currentFontSizes.flashcardText + delta);
  if (next === currentFontSizes.flashcardText) return;
  applyFlashcardTextSize(next);
  if (currentView === "flashcards") updateFlashcardUI();
}

function applyFlashcardTextSize(value: number): void {
  const clamped = writeFontSize("flashcardText", value);
  currentFontSizes.flashcardText = clamped;
  applyFontSizes(currentFontSizes);
  if (flashcardTextSizeInput) flashcardTextSizeInput.value = String(clamped);
  if (flashcardTextSizeValue) flashcardTextSizeValue.value = `${clamped} em`;
  syncFlashcardSizeControls();
  // Mantiene el control de Apariencia en sintonía cuando el cambio viene de
  // los botones − / + de la tarjeta (T13).
  refreshFontSizeControls();
}

if (flashcardTextSizeInput && flashcardTextSizeValue) {
  const initial = clampFontSize("flashcardText", currentFontSizes.flashcardText);
  flashcardTextSizeInput.value = String(initial);
  flashcardTextSizeValue.value = `${initial} em`;
  document.documentElement.style.setProperty("--ls-flashcard-text-em", String(initial));
  flashcardTextSizeInput.addEventListener("input", () => {
    applyFlashcardTextSize(Number.parseFloat(flashcardTextSizeInput!.value));
    if (currentView === "flashcards") updateFlashcardUI();
  });
}
syncFlashcardSizeControls();

cardFontDecreaseButton?.addEventListener("click", () => nudgeFlashcardTextSize(-0.1));
cardFontIncreaseButton?.addEventListener("click", () => nudgeFlashcardTextSize(0.1));

btnOpenFlashcardSettings?.addEventListener("click", () => openFlashcardSettings("general"));
btnOpenReviewSettings?.addEventListener("click", () => openFlashcardSettings("review"));
btnOpenPomodoroSettings?.addEventListener("click", () => openFocusSettings("pomodoro"));
btnProductivityStats?.addEventListener("click", () => openFocusSettings("statistics"));
btnOpenFlashcardHeatmapSettings?.addEventListener("click", () => {
  openFlashcardSettings("general");
  requestAnimationFrame(() => {
    document.getElementById("flashcard-heatmap-settings")?.scrollIntoView({ block: "center" });
  });
});

/** Fecha de creación (ms) de una nota: diarios usan su journalDate; el resto
 * la birthtime del archivo pedida al backend. `undefined` = aún desconocida. */
function flashcardPageCreatedMs(page: PageData | undefined): number | null {
  if (page?.journalDate) {
    const parsed = Date.parse(`${page.journalDate}T00:00:00Z`);
    return Number.isNaN(parsed) ? null : parsed;
  }
  if (!page) return null;
  // El snapshot de Rust ya trae la creación: evita una invocación extra.
  if (typeof page.createdAtMs === "number" && Number.isFinite(page.createdAtMs)) {
    return page.createdAtMs;
  }
  const root = vault.getActiveRootPath() ?? "";
  const cached = flashcardPagesCreatedTimes.get(`${root}\u0000${page.path}`);
  return cached === null || cached === undefined ? null : cached;
}

/** Pide al backend las fechas de creación faltantes (una sola invocación por
 * lote) y devuelve true si al terminar quedaron datos nuevos para ordenar. */
async function fillFlashcardPagesCreatedTimes(titles: string[]): Promise<boolean> {
  if (flashcardPagesCreatedTimesInFlight) return false;
  const root = vault.getActiveRootPath() ?? "";
  const missing = [
    ...new Set(
      titles
        .map((title) => vault.getPageByTitle(title))
        .filter((page): page is PageData => Boolean(page))
        .filter((page) => !page.journalDate)
        .filter((page) => !flashcardPagesCreatedTimes.has(`${root}\u0000${page.path}`))
        .map((page) => page.path),
    ),
  ];
  if (missing.length === 0) return false;

  flashcardPagesCreatedTimesInFlight = true;
  try {
    const response = await invoke<
      Array<{ path: string; createdAt: number | null }>
    >("read_note_created_times", { paths: missing });
    response.forEach((entry) => {
      flashcardPagesCreatedTimes.set(`${root}\u0000${entry.path}`, entry.createdAt);
    });
    // Lotes cuyo backend falló devuelven null: guardados para no reintentar en bucle.
    missing.forEach((path) => {
      if (!flashcardPagesCreatedTimes.has(`${root}\u0000${path}`)) {
        flashcardPagesCreatedTimes.set(`${root}\u0000${path}`, null);
      }
    });
    return true;
  } catch {
    // Sin fechas del backend la ordenación por creación deja las desconocidas al final.
    missing.forEach((path) => {
      flashcardPagesCreatedTimes.set(`${root}\u0000${path}`, null);
    });
    return false;
  } finally {
    flashcardPagesCreatedTimesInFlight = false;
  }
}

/** Fecha más antigua de las notas que forman un mazo, incluidos sus hijos.
 * Se usa para ordenar el árbol por creación sin romper la jerarquía. */
function buildFlashcardDeckCreatedCache(tree: DeckTree): Map<string, number | null> {
  const cache = new Map<string, number | null>();

  const visit = (node: DeckNode): number | null => {
    let earliest: number | null = null;
    for (const title of node.pageTitles) {
      const createdAt = flashcardPageCreatedMs(vault.getPageByTitle(title));
      if (createdAt !== null && (earliest === null || createdAt < earliest)) {
        earliest = createdAt;
      }
    }
    for (const child of node.children) {
      const childCreatedAt = visit(child);
      if (childCreatedAt !== null && (earliest === null || childCreatedAt < earliest)) {
        earliest = childCreatedAt;
      }
    }
    cache.set(node.id, earliest);
    return earliest;
  };

  tree.roots.forEach(visit);
  return cache;
}

/** Comparador del árbol según el orden elegido en Ajustes. */
function createFlashcardDeckComparator(
  tree: DeckTree
): (left: DeckNode, right: DeckNode) => number {
  if (flashcardPagesSortMode === "title-asc") return compareDeckNodesByName;
  if (flashcardPagesSortMode === "title-desc") {
    return (left, right) => -compareDeckNodesByName(left, right);
  }

  const createdCache = buildFlashcardDeckCreatedCache(tree);
  return (left, right) => {
    const leftCreated = createdCache.get(left.id) ?? null;
    const rightCreated = createdCache.get(right.id) ?? null;
    if (leftCreated === null && rightCreated === null) {
      return compareDeckNodesByName(left, right);
    }
    if (leftCreated === null) return 1;
    if (rightCreated === null) return -1;
    const difference =
      flashcardPagesSortMode === "created-desc"
        ? rightCreated - leftCreated
        : leftCreated - rightCreated;
    return difference || compareDeckNodesByName(left, right);
  };
}

/** Estado efectivo de una nota: borrador del usuario > filtro guardado. */
function flashcardPageSelected(title: string): boolean {
  return flashcardPagesDraftSelection.has(title)
    ? (flashcardPagesDraftSelection.get(title) as boolean)
    : flashcardPageDefaultState(title);
}

/** Vuelve a pintar el árbol conservando la posición del scroll. */
function renderFlashcardDecksPreservingScroll(): void {
  const scrollTop = flashcardPagesList.scrollTop;
  renderFlashcardPagesFilter(false);
  flashcardPagesList.scrollTop = scrollTop;
}

/** Marca o desmarca un mazo completo, incluidos todos sus descendientes. */
function setFlashcardDeckSelection(node: DeckNode, selected: boolean): void {
  for (const title of collectDeckPageTitles(node)) {
    flashcardPagesDraftSelection.set(title, selected);
  }
  updateFlashcardPagesDirtyState();
  renderFlashcardDecksPreservingScroll();
}

/** Añade una fila del árbol con su indentación y su casilla tri-estado. */
function appendFlashcardDeckRow(
  node: DeckNode,
  depth: number,
  matchedBySearch: boolean
): void {
  const row = document.createElement("div");
  row.className = "flashcard-deck-row";
  row.classList.toggle("is-search-match", matchedBySearch);
  row.style.setProperty("--deck-depth", String(depth));
  row.setAttribute("role", "treeitem");
  row.setAttribute("aria-level", String(depth + 1));
  row.title = node.path.join(DECK_SEPARATOR);

  if (node.children.length > 0) {
    const collapsed = flashcardDeckCollapsed.has(node.id);
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "flashcard-deck-toggle";
    toggle.setAttribute("aria-label", collapsed ? "Expandir mazo" : "Contraer mazo");
    toggle.setAttribute("aria-expanded", String(!collapsed));
    toggle.textContent = collapsed ? "▸" : "▾";
    toggle.addEventListener("click", () => {
      if (flashcardDeckCollapsed.has(node.id)) flashcardDeckCollapsed.delete(node.id);
      else flashcardDeckCollapsed.add(node.id);
      renderFlashcardDecksPreservingScroll();
    });
    row.appendChild(toggle);
  } else {
    const spacer = document.createElement("span");
    spacer.className = "flashcard-deck-toggle is-placeholder";
    spacer.setAttribute("aria-hidden", "true");
    row.appendChild(spacer);
  }

  const label = document.createElement("label");
  label.className = "flashcard-deck-label";

  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  const state = getDeckSelectionState(node, flashcardPageSelected);
  checkbox.checked = state === "checked";
  checkbox.indeterminate = state === "indeterminate";
  checkbox.setAttribute("aria-label", node.path.join(DECK_SEPARATOR));
  checkbox.addEventListener("change", () => {
    setFlashcardDeckSelection(node, checkbox.checked);
  });
  label.appendChild(checkbox);

  const name = document.createElement("span");
  name.className = "flashcard-deck-name";
  name.textContent = node.name;
  label.appendChild(name);
  row.appendChild(label);

  const count = document.createElement("span");
  count.className = "flashcard-deck-count";
  const cardLabel = translate(node.totalCardCount === 1 ? "tarjeta" : "tarjetas");
  const noteLabel = translate(node.totalPageCount === 1 ? "nota" : "notas");
  count.textContent =
    node.totalPageCount > 1
      ? `${node.totalCardCount} ${cardLabel} · ${node.totalPageCount} ${noteLabel}`
      : `${node.totalCardCount} ${cardLabel}`;
  row.appendChild(count);

  flashcardPagesList.appendChild(row);
}

/* ==================== MAZOS PERSONALIZADOS: UI Y ESTADO ==================== */

function flashcardVaultRoot(): string | null {
  return vault.getActiveRootPath();
}

function activeFlashcardDeck(): FlashcardDeck | null {
  return findFlashcardDeck(flashcardDeckFile, activeFlashcardDeckId);
}

function flashcardDeckPages(deck: FlashcardDeck): string[] {
  // No recortar contra `getPagesWithCards()`: con un escaneo parcial eso
  // encogía el filtro en cada arranque y dejaba fuera notas del mazo.
  return resolveFlashcardDeckPageTitles(deck);
}

function flashcardDeckStats(
  deck: FlashcardDeck,
  statsByPage: ReadonlyMap<string, FlashcardPageStats>
): FlashcardPageStats {
  return FlashcardsManager.sumCardStats(flashcardDeckPages(deck), statsByPage);
}

function allFlashcardStats(
  statsByPage: ReadonlyMap<string, FlashcardPageStats>
): FlashcardPageStats {
  return FlashcardsManager.sumAllCardStats(statsByPage);
}

function deckStatsLabel(stats: FlashcardPageStats): string {
  if (stats.total === 0) return "Sin tarjetas";
  const cards = translate(stats.total === 1 ? "tarjeta" : "tarjetas");
  const pending = translate(stats.due === 1 ? "pendiente" : "pendientes");
  return `${stats.total} ${cards} · ${stats.due} ${pending}`;
}

function applyActiveFlashcardDeckFilter(options: {
  restartSession: boolean;
  renderTree: boolean;
}): void {
  invalidateChasquiIndex();
  const deck = activeFlashcardDeck();
  // `flashcardDeckPages` resuelve alias antiguos (`::`) y descarta notas que ya
  // no existen. Si el manager aún no ha escaneado, cae a los títulos guardados.
  flashcardPageFilter = deck ? flashcardDeckPages(deck) : null;
  try {
    localStorage.setItem(
      "sinnotas-flashcard-pages",
      JSON.stringify(flashcardPageFilter)
    );
  } catch {
    // El filtro sigue activo aunque el WebView no permita persistirlo.
  }
  flashcardsManager.setPageFilter(flashcardPageFilter);
  // El motor del repaso usa los ajustes del mazo activo; sin mazo → ajustes
  // globales legados conservados en `flashcardFSRSDefaultSettings`.
  flashcardsManager.setFSRSParameters(
    activeFlashcardDeck()
      ? deckFSRSSettings(activeFlashcardDeck())
      : flashcardFSRSDefaultSettings
  );
  // Límites diarios del mazo activo (o los globales con «Todos»).
  flashcardsManager.setDailyLimits(deckDailyLimits(activeFlashcardDeck()));
  renderFSRSSettings();
  if (options.renderTree) renderFlashcardPagesFilter(false);
  if (options.restartSession && currentView === "flashcards") {
    startFlashcardsSession();
  }
}

/** Ajustes FSRS de la nota: los del mazo que la contiene (si existe). */
function pageDeckFSRSSettings(page: PageData): FSRSParameters | undefined {
  for (const deck of flashcardDeckFile.decks) {
    if (flashcardDeckContainsPageTitle(deck, page.title)) return deckFSRSSettings(deck);
  }
  return undefined;
}

/** Guarda el archivo de mazos en serie para no pisar escrituras rápidas. */
let flashcardDeckSaveQueue: Promise<boolean> = Promise.resolve(true);

/**
 * Acción de mazos lanzada desde la UI: si falla, se informa y se mantiene el
 * diálogo abierto. Sin esto el rechazo llega al manejador global, que cierra
 * todos los modales (el «se cierra Ajustes» que reportaba el usuario).
 */
function runDeckAction(action: () => Promise<void>): void {
  void action().catch((error: unknown) => {
    console.error("Falló una acción de mazos:", error);
    showToast(
      error instanceof Error ? error.message : "No se pudo completar la acción de mazos."
    );
  });
}

function persistFlashcardDeckFile(): Promise<boolean> {
  const task = flashcardDeckSaveQueue.then(async () => {
    try {
      flashcardDeckFile = await flashcardDeckRepository.save(
        flashcardVaultRoot(),
        flashcardDeckFile
      );
      return true;
    } catch (error) {
      console.error("No se pudieron guardar los mazos:", error);
      showToast(
        error instanceof Error
          ? error.message
          : "No se pudieron guardar los mazos."
      );
      return false;
    }
  });
  flashcardDeckSaveQueue = task;
  return task;
}

function createFlashcardDeckTile(options: {
  id: string | null;
  name: string;
  stats: FlashcardPageStats;
  active: boolean;
  editable: boolean;
}): HTMLElement {
  const tile = document.createElement("article");
  tile.className = "flashcard-deck-tile";
  tile.classList.toggle("is-active", options.active);
  tile.setAttribute("role", "listitem");

  const main = document.createElement("button");
  main.type = "button";
  main.className = "flashcard-deck-tile-main";
  main.setAttribute(
    "aria-label",
    options.active
      ? `${options.name}, mazo activo`
      : `Activar el mazo ${options.name}`
  );
  main.addEventListener("click", () => {
    runDeckAction(() => activateFlashcardDeck(options.id));
  });

  const name = document.createElement("span");
  name.className = "flashcard-deck-tile-name";
  const nameText = document.createElement("span");
  nameText.textContent = options.name;
  name.appendChild(nameText);
  if (options.active) {
    const badge = document.createElement("span");
    badge.className = "flashcard-deck-tile-badge";
    badge.textContent = "ACTIVO";
    name.appendChild(badge);
  }
  main.appendChild(name);

  const stats = document.createElement("span");
  stats.className = "flashcard-deck-tile-stats";
  stats.textContent = deckStatsLabel(options.stats);
  main.appendChild(stats);
  tile.appendChild(main);

  const deckId = options.id;
  if (options.editable && deckId) {
    const actions = document.createElement("div");
    actions.className = "flashcard-deck-tile-actions";
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "flashcard-deck-tile-action";
    edit.textContent = "Editar";
    edit.addEventListener("click", () => {
      runDeckAction(() => openFlashcardDeckEditorChecked(deckId, false));
    });
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "flashcard-deck-tile-action is-danger";
    remove.textContent = "Eliminar";
    remove.addEventListener("click", () => {
      runDeckAction(() => removeFlashcardDeck(deckId));
    });
    actions.append(edit, remove);
    tile.appendChild(actions);
  }

  return tile;
}

function renderFlashcardDecksUI(): void {
  const statsByPage = flashcardsManager.getCardStatsByPage();
  const decks = [...flashcardDeckFile.decks].sort((left, right) =>
    left.name.localeCompare(right.name, "es", { sensitivity: "base" })
  );

  const fillSelect = (select: HTMLSelectElement | null): void => {
    if (!select) return;
    select.replaceChildren();
    const all = document.createElement("option");
    all.value = "";
    all.textContent = "Todos";
    select.appendChild(all);
    for (const deck of decks) {
      const option = document.createElement("option");
      option.value = deck.id;
      option.textContent = deck.name;
      select.appendChild(option);
    }
    select.value = activeFlashcardDeckId ?? "";
  };
  fillSelect(flashcardActiveDeckSelect);
  fillSelect(flashcardDeckSwitcher);
  syncCustomSelect(flashcardActiveDeckSelect);
  syncCustomSelect(flashcardDeckSwitcher);
  renderFSRSDeckSelect();

  if (flashcardDecksGrid) {
    flashcardDecksGrid.replaceChildren();
    flashcardDecksGrid.appendChild(
      createFlashcardDeckTile({
        id: null,
        name: "Todos",
        stats: allFlashcardStats(statsByPage),
        active: activeFlashcardDeckId === null,
        editable: false,
      })
    );
    for (const deck of decks) {
      flashcardDecksGrid.appendChild(
        createFlashcardDeckTile({
          id: deck.id,
          name: deck.name,
          stats: flashcardDeckStats(deck, statsByPage),
          active: activeFlashcardDeckId === deck.id,
          editable: true,
        })
      );
    }
    const newTile = document.createElement("button");
    newTile.type = "button";
    newTile.className = "flashcard-deck-tile-new";
    const newPlus = document.createElement("span");
    newPlus.className = "flashcard-deck-tile-plus";
    newPlus.textContent = "+";
    newPlus.setAttribute("aria-hidden", "true");
    const newLabel = document.createElement("span");
    newLabel.textContent = translate("Nuevo mazo");
    newTile.append(newPlus, newLabel);
    newTile.setAttribute("aria-label", translate("Nuevo mazo"));
    newTile.addEventListener("click", openNewFlashcardDeckEditor);
    flashcardDecksGrid.appendChild(newTile);
  }

  const activeDeck = activeFlashcardDeck();
  if (btnFlashcardDeckEditActive) {
    btnFlashcardDeckEditActive.disabled = !activeDeck;
  }
  if (btnFlashcardDeckDeleteActive) {
    btnFlashcardDeckDeleteActive.disabled = !activeDeck;
  }

  if (flashcardDeckEditor) {
    flashcardDeckEditor.hidden = !flashcardDeckEditorOpen;
  }
  if (flashcardDeckEditorEmpty) {
    flashcardDeckEditorEmpty.hidden = flashcardDeckEditorOpen;
  }
  if (flashcardDeckEditorOpen && flashcardDeckEditorTitle) {
    const editing = flashcardDeckEditorIsNew
      ? null
      : findFlashcardDeck(flashcardDeckFile, flashcardDeckEditorId);
    flashcardDeckEditorTitle.textContent = flashcardDeckEditorIsNew
      ? "Nuevo mazo"
      : `Notas del mazo: ${editing?.name ?? "mazo"}`;
  }
  if (flashcardDeckEditorHelp) {
    flashcardDeckEditorHelp.hidden = !flashcardDeckEditorOpen;
  }
  if (flashcardDeckNameInput && flashcardDeckEditorOpen) {
    flashcardDeckNameInput.value = flashcardDeckEditorName;
    flashcardDeckNameInput.maxLength = FLASHCARD_DECK_NAME_MAX_LENGTH;
  }
  if (flashcardDeckActivateOnSave && flashcardDeckEditorOpen) {
    const editingId = flashcardDeckEditorId;
    flashcardDeckActivateOnSave.checked =
      flashcardDeckEditorIsNew || (editingId !== null && editingId === activeFlashcardDeckId);
  }
  if (btnFlashcardDeckCancel) {
    btnFlashcardDeckCancel.hidden = !flashcardDeckEditorOpen ||
      (!flashcardDeckEditorIsNew && flashcardDeckEditorId === activeFlashcardDeckId);
  }
  updateFlashcardPagesDirtyState();
}

function openFlashcardDeckEditor(
  deckId: string,
  isNew: boolean,
  render = true
): void {
  const deck = findFlashcardDeck(flashcardDeckFile, deckId);
  if (!deck && !isNew) return;
  flashcardDeckEditorOpen = true;
  flashcardDeckEditorId = deck?.id ?? null;
  flashcardDeckEditorIsNew = isNew;
  flashcardDeckEditorBaseTitles = deck ? [...deck.pageTitles] : [];
  flashcardDeckEditorName = deck?.name ?? "";
  flashcardDeckEditorNameTouched = deck ? true : false;
  flashcardPagesDraftSelection.clear();
  for (const title of flashcardsManager.getPagesWithCards()) {
    // Un mazo nuevo parte de todas las notas: es más rápido desmarcar las que
    // sobran que marcar una a una en bóvedas grandes.
    flashcardPagesDraftSelection.set(
      title,
      isNew ? true : flashcardPageDefaultState(title)
    );
  }
  flashcardPagesCurrentPage = 1;
  if (render) {
    renderFlashcardDecksUI();
    renderFlashcardPagesFilter(false);
    flashcardDeckEditor?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }
}

async function openFlashcardDeckEditorChecked(
  deckId: string,
  isNew: boolean
): Promise<void> {
  if (!(await confirmDiscardFlashcardDeckDraft(deckId, isNew))) return;
  // Volver a abrir el mazo que ya está en el editor no debe borrar el borrador
  // (por ejemplo, al pulsar otra vez "Editar notas").
  if (!isNew && flashcardDeckEditorOpen && flashcardDeckEditorId === deckId) {
    flashcardDeckEditor?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    return;
  }
  openFlashcardDeckEditor(deckId, isNew);
}

function openNewFlashcardDeckEditor(): void {
  runDeckAction(() => openFlashcardDeckEditorChecked("", true));
}

function closeFlashcardDeckEditor(render = true): void {
  flashcardDeckEditorOpen = false;
  flashcardDeckEditorId = null;
  flashcardDeckEditorIsNew = false;
  flashcardDeckEditorBaseTitles = [];
  flashcardDeckEditorName = "";
  flashcardDeckEditorNameTouched = false;
  flashcardPagesDraftSelection.clear();
  if (render) {
    renderFlashcardDecksUI();
    renderFlashcardPagesFilter(false);
  }
}

/** ¿El editor abierto tiene un nombre o una selección distintos a los guardados? */
function flashcardDeckEditorHasUnsavedChanges(): boolean {
  if (!flashcardDeckEditorOpen) return false;
  if (flashcardDeckEditorIsNew) return true;
  const editing = findFlashcardDeck(flashcardDeckFile, flashcardDeckEditorId);
  if (!editing) return true;
  const name = normalizeFlashcardDeckName(
    flashcardDeckNameInput?.value ?? flashcardDeckEditorName
  );
  if (name !== editing.name) return true;
  // Sin notas escaneadas la selección del borrador estaría vacía por defecto:
  // no la interpretes como un cambio real.
  if (
    flashcardsManager.getPagesWithCards().length === 0 &&
    editing.pageTitles.length > 0
  ) {
    return false;
  }
  return !flashcardDeckPageTitlesEqual(
    currentFlashcardDeckEditorTitles(),
    savedFlashcardDeckEditorTitles(editing)
  );
}

async function confirmDiscardFlashcardDeckDraft(
  targetId: string | null,
  targetIsNew: boolean
): Promise<boolean> {
  if (!flashcardDeckEditorHasUnsavedChanges()) return true;
  if (!targetIsNew && flashcardDeckEditorId === targetId) return true;
  return confirmAction(
    "Hay cambios sin guardar en el mazo. ¿Quieres descartarlos?",
    "Descartar"
  );
}

async function refreshFlashcardDecksFromVault(force = false): Promise<void> {
  if (!desktopReady && !force) return;
  // No repintar el editor mientras el usuario tiene cambios sin guardar: el
  // refresco podría llegar al volver a Ajustes y borraría el borrador.
  if (!force && flashcardDeckEditorHasUnsavedChanges()) return;
  const token = ++flashcardDecksLoadToken;
  const previousActiveId = activeFlashcardDeckId;
  const previousFile = JSON.stringify(flashcardDeckFile);
  try {
    const loaded = await flashcardDeckRepository.loadWithMigration(
      flashcardVaultRoot(),
      flashcardPageFilter
    );
    if (token !== flashcardDecksLoadToken) return;
    const decksChanged =
      loaded.activeDeckId !== previousActiveId ||
      JSON.stringify(loaded.file) !== previousFile;
    flashcardDeckFile = loaded.file;
    activeFlashcardDeckId = loaded.activeDeckId;
    applyActiveFlashcardDeckFilter({
      restartSession: decksChanged,
      renderTree: false,
    });
    if (activeFlashcardDeckId) {
      openFlashcardDeckEditor(activeFlashcardDeckId, false, false);
    } else {
      closeFlashcardDeckEditor(false);
    }
    renderFlashcardDecksUI();
    renderFlashcardPagesFilter(false);
  } catch (error) {
    console.error("No se pudieron cargar los mazos:", error);
    showToast(
      error instanceof Error
        ? error.message
        : "No se pudieron cargar los mazos."
    );
  }
}

async function activateFlashcardDeck(deckId: string | null): Promise<void> {
  if (deckId !== null && !findFlashcardDeck(flashcardDeckFile, deckId)) return;
  if (!(await confirmDiscardFlashcardDeckDraft(deckId, false))) {
    renderFlashcardDecksUI();
    renderFlashcardPagesFilter(false);
    return;
  }
  activeFlashcardDeckId = deckId;
  flashcardDeckRepository.setActiveDeckId(flashcardVaultRoot(), deckId);
  applyActiveFlashcardDeckFilter({ restartSession: true, renderTree: false });
  if (deckId) {
    // Si ya estamos editando ese mismo mazo, conservar el borrador (podría
    // tener cambios sin guardar) en vez de reiniciarlo desde el archivo.
    if (!(flashcardDeckEditorOpen && flashcardDeckEditorId === deckId)) {
      openFlashcardDeckEditor(deckId, false, false);
    }
  } else {
    closeFlashcardDeckEditor(false);
  }
  renderFlashcardDecksUI();
  renderFlashcardPagesFilter(false);
  const deck = activeFlashcardDeck();
  showToast(deck ? `Repasando «${deck.name}»` : "Repasando todas las notas");
}

async function removeFlashcardDeck(deckId: string): Promise<void> {
  const deck = findFlashcardDeck(flashcardDeckFile, deckId);
  if (!deck) return;
  const confirmed = await confirmAction(
    `¿Eliminar el mazo «${deck.name}»? Las notas no se borrarán.`,
    "Eliminar"
  );
  if (!confirmed) return;

  flashcardDeckFile = deleteFlashcardDeck(flashcardDeckFile, deckId);
  if (activeFlashcardDeckId === deckId) {
    activeFlashcardDeckId = null;
    flashcardDeckRepository.setActiveDeckId(flashcardVaultRoot(), null);
  }
  if (flashcardDeckEditorId === deckId) {
    closeFlashcardDeckEditor(false);
  }
  applyActiveFlashcardDeckFilter({ restartSession: true, renderTree: false });
  if (activeFlashcardDeckId) {
    openFlashcardDeckEditor(activeFlashcardDeckId, false, false);
  }
  await persistFlashcardDeckFile();
  renderFlashcardDecksUI();
  renderFlashcardPagesFilter(false);
  showToast(`Mazo «${deck.name}» eliminado`);
}

async function saveFlashcardDeckEditor(): Promise<void> {
  if (!flashcardDeckEditorOpen || !flashcardDeckNameInput) return;
  const name = normalizeFlashcardDeckName(flashcardDeckNameInput.value);
  const error = validateFlashcardDeckName(
    name,
    flashcardDeckFile.decks,
    flashcardDeckEditorIsNew ? undefined : flashcardDeckEditorId ?? undefined
  );
  if (error) {
    if (flashcardPagesStatus) flashcardPagesStatus.textContent = error;
    return;
  }

  const selected = currentFlashcardDeckEditorTitles();
  const activate = flashcardDeckActivateOnSave?.checked ?? false;
  let targetDeck: FlashcardDeck;
  if (flashcardDeckEditorIsNew) {
    const added = addFlashcardDeck(flashcardDeckFile, name, selected);
    flashcardDeckFile = added.file;
    targetDeck = added.deck;
  } else if (flashcardDeckEditorId) {
    flashcardDeckFile = updateFlashcardDeck(
      flashcardDeckFile,
      flashcardDeckEditorId,
      { name, pageTitles: selected }
    );
    targetDeck =
      findFlashcardDeck(flashcardDeckFile, flashcardDeckEditorId) ??
      flashcardDeckFile.decks[flashcardDeckFile.decks.length - 1];
  } else {
    return;
  }

  if (activate) {
    activeFlashcardDeckId = targetDeck.id;
    flashcardDeckRepository.setActiveDeckId(flashcardVaultRoot(), targetDeck.id);
  }
  const shouldApply =
    activate || activeFlashcardDeckId === targetDeck.id;
  if (shouldApply) {
    applyActiveFlashcardDeckFilter({ restartSession: true, renderTree: false });
  }

  flashcardDeckEditorOpen = true;
  flashcardDeckEditorId = targetDeck.id;
  flashcardDeckEditorIsNew = false;
  flashcardDeckEditorBaseTitles = [...targetDeck.pageTitles];
  flashcardDeckEditorName = targetDeck.name;
  const saved = await persistFlashcardDeckFile();
  renderFlashcardDecksUI();
  renderFlashcardPagesFilter(false);
  if (saved) showToast(`Mazo «${targetDeck.name}» guardado`);
}

/** Renderiza el árbol de mazos formado por los títulos de las notas.
 * Cada nota es un mazo; `→` en el título separa mazos y submazos. La
 * selección se guarda como títulos exactos de notas, así que el árbol es solo
 * una capa de presentación sobre el mismo filtro de siempre. */
function showFlashcardPagesLoading(message = "Escaneando notas…"): void {
  if (!flashcardPagesList || !flashcardPagesContainer) return;
  flashcardPagesContainer.hidden = false;
  flashcardPagesList.replaceChildren();
  flashcardPagesTotalPages = 1;
  const loading = document.createElement("div");
  loading.className = "settings-help";
  loading.id = "flashcard-pages-loading";
  loading.style.margin = "0";
  loading.innerText = message;
  flashcardPagesList.appendChild(loading);
  if (btnFlashcardPagesSave) btnFlashcardPagesSave.disabled = true;
  if (flashcardPagesStatus) flashcardPagesStatus.textContent = "";
  const paginationEl = document.getElementById("flashcard-pages-pagination");
  if (paginationEl) paginationEl.hidden = true;
}

function updateFlashcardPagesProgress(progress: FlashcardLoadProgress): void {
  const loading = document.getElementById("flashcard-pages-loading");
  if (!loading) return;
  const total = Math.max(1, progress.totalPages);
  const percent = Math.min(100, Math.round((progress.scannedPages / total) * 100));
  loading.innerText = `Escaneando notas… ${percent}% (${progress.cards} ${
    progress.cards === 1 ? "tarjeta" : "tarjetas"
  })`;
}

function renderFlashcardPagesFilter(scanVault = true): void {
  if (!flashcardPagesList || !flashcardPagesContainer) return;

  if (!desktopReady) {
    showFlashcardPagesLoading("Preparando las notas…");
    return;
  }

  // Sin un mazo en edición no hay árbol que pintar: la sección muestra una
  // ayuda para elegir o crear un mazo.
  if (!flashcardDeckEditorOpen) {
    if (flashcardPagesContainer) flashcardPagesContainer.hidden = true;
    if (flashcardDeckEditor) flashcardDeckEditor.hidden = true;
    if (flashcardDeckEditorEmpty) flashcardDeckEditorEmpty.hidden = false;
    return;
  }

  const vaultPages = vault.getPages();
  const version = vault.getVersionView();
  // `getCachedCards` también devuelve la caché parcial (las tarjetas del
  // escaneo anterior) para las vistas que pueden pintar datos mientras se
  // completa un rescaneo incremental. El selector de mazos no puede usarla:
  // necesita la lista real de notas con tarjetas para que una tarjeta recién
  // creada aparezca sin reiniciar la aplicación (solo se reescanearán las
  // notas modificadas).
  const scanPages = flashcardScanPages(vaultPages);
  if (scanVault && !flashcardLoader.isFresh(scanPages, version, flashcardPageFilter)) {
    // Sin caché hay que escanear; `scanVault=false` solo evita reescanear
    // cuando ya hay datos, no deja la lista atascada en "Escaneando".
    // El estado de carga se pinta antes de arrancar: con un vault vacío el
    // escaneo termina de forma síncrona y su render debe ser el último.
    showFlashcardPagesLoading();
    // Si ya hay un escaneo en curso, `load` engancha este `onDone` al task
    // existente en lugar de arrancar otro; así la lista no se queda en
    // "Escaneando" cuando la caché está desactualizada.
    runFlashcardScan({
      order: flashcardReviewOrder,
      allowedTitles: flashcardPageFilter ?? undefined,
      onDone: () => renderFlashcardPagesFilter(false),
    });
    return;
  }

  const cached = flashcardLoader.getCachedCards(scanPages, version, flashcardPageFilter);
  // Segunda pasada (`scanVault=false`): el índice derivado puede haber dejado
  // tarjetas en el manager sin poblar la caché del loader. Se pinta con lo que
  // hay en vez de volver a pedir un escaneo (bucle infinito → stack overflow).
  if (!cached && scanVault) return;

  // Si la caché es válida pero el manager aún no la tiene (por ejemplo, tras
  // abrir Ajustes antes que Flashcards), aplicarla sin volver a escanear.
  if (cached && flashcardsManager.getAllCards() !== cached) {
    const active = flashcardsManager.getCurrentCard();
    flashcardsManager.setDetectedCards(
      cached,
      flashcardReviewOrder,
      active ? { cardId: active.id, revealed: flashcardsManager.isRevealed() } : undefined
    );
  }

  const pages = flashcardsManager.getPagesWithCards();
  const pageByNormalizedTitle = new Map(
    pages.map((title) => [normalizeDeckTitle(title).toLowerCase(), title])
  );

  // El borrador puede contener notas que ya no existen (borradas o renombradas).
  // Se descartan para no conservar selecciones fantasma; si solo cambió el
  // separador (`::` → `→`), se traslada la selección al título actual.
  for (const title of [...flashcardPagesDraftSelection.keys()]) {
    const actualTitle = pageByNormalizedTitle.get(normalizeDeckTitle(title).toLowerCase());
    if (!actualTitle) {
      flashcardPagesDraftSelection.delete(title);
    } else if (actualTitle !== title) {
      const selected = flashcardPagesDraftSelection.get(title) as boolean;
      flashcardPagesDraftSelection.delete(title);
      flashcardPagesDraftSelection.set(actualTitle, selected);
    }
  }

  // El mazo activo manda: su selección se resuelve contra las notas que existen
  // ahora. Un mazo vacío significa "ninguna nota", nunca "todas".
  if (activeFlashcardDeckId) {
    const deck = activeFlashcardDeck();
    if (deck) {
      const resolved = resolveFlashcardDeckPageTitles(deck, pages);
      if (!flashcardDeckPageTitlesEqual(resolved, flashcardPageFilter ?? [])) {
        flashcardPageFilter = resolved;
        try {
          localStorage.setItem(
            "sinnotas-flashcard-pages",
            JSON.stringify(flashcardPageFilter)
          );
        } catch {
          // El filtro sigue activo aunque no se pueda persistir.
        }
        flashcardsManager.setPageFilter(flashcardPageFilter);
      }
    }
  } else if (flashcardPageFilter !== null) {
    // Compatibilidad con el filtro antiguo (sin mazos): descartar notas que ya
    // no existen y resolver alias de separador (`::` → `→`).
    const validFilter = [
      ...new Set(
        flashcardPageFilter
          .map((title) => pageByNormalizedTitle.get(normalizeDeckTitle(title).toLowerCase()))
          .filter((title): title is string => Boolean(title))
      ),
    ];
    const filterChanged =
      validFilter.length !== flashcardPageFilter.length ||
      validFilter.some((title, index) => title !== flashcardPageFilter?.[index]);
    if (filterChanged) {
      flashcardPageFilter = flashcardPageFilter.length > 0 && validFilter.length === 0
        ? null
        : validFilter;
      try {
        localStorage.setItem(
          "sinnotas-flashcard-pages",
          JSON.stringify(flashcardPageFilter)
        );
      } catch {
        // Igual que arriba: la sesión actual no depende de localStorage.
      }
      flashcardsManager.setPageFilter(flashcardPageFilter);
    }
  }

  if (pages.length === 0) {
    flashcardPagesList.replaceChildren();
    flashcardPagesTotalPages = 1;
    const empty = document.createElement("div");
    empty.className = "settings-help";
    empty.style.margin = "0";
    empty.innerText = "No se encontraron notas con flashcards en el vault. El mazo se guardará vacío.";
    flashcardPagesList.appendChild(empty);
    flashcardPagesContainer.hidden = false;
    const paginationEl = document.getElementById("flashcard-pages-pagination");
    if (paginationEl) paginationEl.hidden = true;
    updateFlashcardPagesDirtyState();
    return;
  }
  flashcardPagesContainer.hidden = false;

  // Las fechas se piden en segundo plano; al llegar se reordena el árbol.
  if (flashcardPagesSortMode.startsWith("created-")) {
    void fillFlashcardPagesCreatedTimes(pages).then((changed) => {
      if (changed) renderFlashcardDecksPreservingScroll();
    });
  }

  // Una sola pasada por las tarjetas: getCardCountForPage filtraba allCards
  // por cada nota (O(notas × tarjetas)) en cada render del selector.
  const cardStats = flashcardsManager.getCardStatsByPage();
  // El selector de mazos solo ofrece notas que pasan el filtro global.
  const tree = buildDeckTree(pages.filter((title) => pageInGlobalScope(title)), {
    cardCount: (title) => cardStats.get(title)?.total ?? 0,
  });
  sortDeckTree(tree, createFlashcardDeckComparator(tree));
  const search = searchDeckTree(tree, flashcardPagesSearchText);
  const visibleRoots = visibleDeckRoots(tree, search);

  // Se pagina por mazos raíz completos: así un mazo y sus hijos nunca quedan
  // separados entre dos páginas. Lo contraído no ocupa espacio.
  const totalPages = Math.max(1, Math.ceil(visibleRoots.length / FLASHCARD_PAGES_PER_PAGE));
  flashcardPagesTotalPages = totalPages;
  if (flashcardPagesCurrentPage > totalPages) flashcardPagesCurrentPage = totalPages;
  if (flashcardPagesCurrentPage < 1) flashcardPagesCurrentPage = 1;
  const start = (flashcardPagesCurrentPage - 1) * FLASHCARD_PAGES_PER_PAGE;
  const pageRoots = visibleRoots.slice(start, start + FLASHCARD_PAGES_PER_PAGE);
  const rows = flattenDeckRows(pageRoots, search, (nodeId) =>
    flashcardDeckCollapsed.has(nodeId)
  );

  const paginationEl = document.getElementById("flashcard-pages-pagination");
  const prevBtn = document.getElementById("flashcard-pages-prev") as HTMLButtonElement | null;
  const nextBtn = document.getElementById("flashcard-pages-next") as HTMLButtonElement | null;
  const pageInfoEl = document.getElementById("flashcard-pages-page-info") as HTMLSpanElement | null;

  if (totalPages > 1 && paginationEl) {
    paginationEl.hidden = false;
    if (prevBtn) prevBtn.disabled = flashcardPagesCurrentPage === 1;
    if (nextBtn) nextBtn.disabled = flashcardPagesCurrentPage === totalPages;
    if (pageInfoEl) pageInfoEl.textContent = `Página ${flashcardPagesCurrentPage} de ${totalPages}`;
  } else if (paginationEl) {
    paginationEl.hidden = true;
  }

  flashcardPagesList.replaceChildren();

  if (visibleRoots.length === 0) {
    flashcardPagesTotalPages = 1;
    if (paginationEl) paginationEl.hidden = true;
    const empty = document.createElement("div");
    empty.className = "settings-help";
    empty.style.margin = "0";
    empty.innerText = "No hay mazos ni notas que coincidan con la búsqueda.";
    flashcardPagesList.appendChild(empty);
    updateFlashcardPagesDirtyState();
    return;
  }

  rows.forEach(({ node, depth }) => {
    appendFlashcardDeckRow(node, depth, search.matched.has(node.id));
  });

  updateFlashcardPagesDirtyState();
}

btnFlashcardPagesSelectAll.addEventListener("click", () => {
  flashcardsManager.getPagesWithCards().forEach((title) => {
    flashcardPagesDraftSelection.set(title, true);
  });
  updateFlashcardPagesDirtyState();
  renderFlashcardDecksPreservingScroll();
});

btnFlashcardPagesSelectNone.addEventListener("click", () => {
  flashcardsManager.getPagesWithCards().forEach((title) => {
    flashcardPagesDraftSelection.set(title, false);
  });
  updateFlashcardPagesDirtyState();
  renderFlashcardDecksPreservingScroll();
});

btnFlashcardPagesSave.addEventListener("click", saveFlashcardPagesSelection);

flashcardActiveDeckSelect?.addEventListener("change", () => {
  runDeckAction(() =>
    activateFlashcardDeck(
      flashcardActiveDeckSelect.value ? flashcardActiveDeckSelect.value : null
    )
  );
});
flashcardDeckSwitcher?.addEventListener("change", () => {
  runDeckAction(() =>
    activateFlashcardDeck(
      flashcardDeckSwitcher.value ? flashcardDeckSwitcher.value : null
    )
  );
});
btnFlashcardDeckNew?.addEventListener("click", openNewFlashcardDeckEditor);
btnFlashcardDeckEditActive?.addEventListener("click", () => {
  const deckId = activeFlashcardDeckId;
  if (deckId) {
    runDeckAction(() => openFlashcardDeckEditorChecked(deckId, false));
  }
});
btnFlashcardDeckDeleteActive?.addEventListener("click", () => {
  const deckId = activeFlashcardDeckId;
  if (deckId) runDeckAction(() => removeFlashcardDeck(deckId));
});
btnFlashcardDeckCancel?.addEventListener("click", () => {
  if (activeFlashcardDeckId) openFlashcardDeckEditor(activeFlashcardDeckId, false);
  else closeFlashcardDeckEditor();
});
flashcardDeckNameInput?.addEventListener("input", () => {
  flashcardDeckEditorName = flashcardDeckNameInput.value;
  flashcardDeckEditorNameTouched = true;
  updateFlashcardPagesDirtyState();
});
flashcardDeckActivateOnSave?.addEventListener("change", () => {
  updateFlashcardPagesDirtyState();
});

/** Sincroniza el valor del selector de orden con el estado persistido. */
function syncFlashcardPagesSortValue(): void {
  if (flashcardPagesSort) {
    flashcardPagesSort.value = flashcardPagesSortMode;
    syncCustomSelect(flashcardPagesSort);
  }
}

if (flashcardPagesSearch) {
  flashcardPagesSearch.addEventListener("input", () => {
    flashcardPagesSearchText = flashcardPagesSearch.value.trim();
    // La búsqueda redefine los resultados: volver a la primera página.
    flashcardPagesCurrentPage = 1;
    renderFlashcardPagesFilter(false);
    flashcardPagesList.scrollTop = 0;
  });
}

if (flashcardPagesSort) {
  syncFlashcardPagesSortValue();
  flashcardPagesSort.addEventListener("change", () => {
    const selected = flashcardPagesSort.value;
    flashcardPagesSortMode =
      selected !== null && FLASHCARD_PAGES_SORT_MODES.includes(selected as FlashcardPagesSortMode)
        ? (selected as FlashcardPagesSortMode)
        : "title-asc";
    localStorage.setItem(FLASHCARD_PAGES_SORT_STORAGE_KEY, flashcardPagesSortMode);
    // Cambiar la clasificación reinicia el paginado desde la primera página.
    flashcardPagesCurrentPage = 1;
    renderFlashcardPagesFilter(false);
    flashcardPagesList.scrollTop = 0;
  });
}

document.getElementById("flashcard-pages-prev")?.addEventListener("click", () => {
  if (flashcardPagesCurrentPage > 1) {
    flashcardPagesCurrentPage--;
    renderFlashcardPagesFilter(false);
    flashcardPagesList.scrollTop = 0;
  }
});

document.getElementById("flashcard-pages-next")?.addEventListener("click", () => {
  // Usa el total ya calculado con la búsqueda aplicada; el vault completo no
  // sirve cuando la lista visible está filtrada.
  if (flashcardPagesCurrentPage < flashcardPagesTotalPages) {
    flashcardPagesCurrentPage++;
    renderFlashcardPagesFilter(false);
    flashcardPagesList.scrollTop = 0;
  }
});

/** Lee la selección del editor de mazos (siempre como lista explícita). */
function readFlashcardDeckEditorSelection(): string[] {
  return flashcardsManager.getPagesWithCards().filter((title) =>
    flashcardPagesDraftSelection.has(title)
      ? flashcardPagesDraftSelection.get(title)
      : flashcardPageDefaultState(title)
  );
}

/**
 * Selección efectiva del editor: lo marcado más las notas que siguen en el
 * vault pero no aparecen en el árbol por no tener tarjetas ahora mismo.
 */
function currentFlashcardDeckEditorTitles(): string[] {
  const selected = readFlashcardDeckEditorSelection();
  const editing = flashcardDeckEditorIsNew
    ? null
    : findFlashcardDeck(flashcardDeckFile, flashcardDeckEditorId);
  if (!editing) return selected;
  const existing = vault.getPages().map((page) => page.title);
  return mergeFlashcardDeckSelection(
    selected,
    resolveFlashcardDeckPageTitles(editing, existing),
    existing,
    flashcardsManager.getPagesWithCards()
  );
}

/** Notas guardadas del mazo, resueltas contra el vault actual. */
function savedFlashcardDeckEditorTitles(deck: FlashcardDeck): string[] {
  return resolveFlashcardDeckPageTitles(
    deck,
    vault.getPages().map((page) => page.title)
  );
}

/** Valida el borrador y habilita el botón Guardar si hay cambios. */
function updateFlashcardPagesDirtyState(): void {
  if (!btnFlashcardPagesSave || !flashcardPagesStatus) return;
  if (!flashcardDeckEditorOpen) {
    btnFlashcardPagesSave.disabled = true;
    flashcardPagesStatus.textContent = "";
    return;
  }

  const name = flashcardDeckNameInput?.value ?? flashcardDeckEditorName;
  const nameError = validateFlashcardDeckName(
    name,
    flashcardDeckFile.decks,
    flashcardDeckEditorIsNew ? undefined : flashcardDeckEditorId ?? undefined
  );
  const selected = currentFlashcardDeckEditorTitles();
  const editingDeck = flashcardDeckEditorIsNew
    ? null
    : findFlashcardDeck(flashcardDeckFile, flashcardDeckEditorId);
  const savedTitles = editingDeck
    ? savedFlashcardDeckEditorTitles(editingDeck)
    : null;
  const dirty = flashcardDeckEditorIsNew
    ? true
    : !editingDeck ||
      normalizeFlashcardDeckName(name) !== editingDeck.name ||
      !flashcardDeckPageTitlesEqual(selected, savedTitles ?? []);

  btnFlashcardPagesSave.disabled = Boolean(nameError) || !dirty;
  const pristineNewName =
    flashcardDeckEditorIsNew &&
    !flashcardDeckEditorNameTouched &&
    !normalizeFlashcardDeckName(name);
  flashcardPagesStatus.textContent = nameError && !pristineNewName
    ? nameError
    : dirty && !nameError
      ? translate("Cambios sin guardar")
      : "";
}

/** Guarda el mazo abierto en el editor. */
function saveFlashcardPagesSelection(): void {
  runDeckAction(() => saveFlashcardDeckEditor());
}

/** Mazo cuyos ajustes se muestran en el panel FSRS (el activo por defecto). */
function selectedFSRSSettingsDeck(): FlashcardDeck | null {
  return findFlashcardDeck(flashcardDeckFile, flashcardFSRSDeckSelect.value);
}

/** Rellena el selector de mazo del panel FSRS con los mazos existentes. */
function renderFSRSDeckSelect(): void {
  const decks = [...flashcardDeckFile.decks].sort(
    (left, right) => left.name.localeCompare(right.name, "es", { sensitivity: "base" })
  );
  flashcardFSRSDeckSelect.replaceChildren();
  const none = document.createElement("option");
  none.value = "";
  none.textContent = "Todas las notas (mazo Todos)";
  flashcardFSRSDeckSelect.appendChild(none);
  for (const deck of decks) {
    const option = document.createElement("option");
    option.value = deck.id;
    option.textContent = deck.name;
    flashcardFSRSDeckSelect.appendChild(option);
  }
  flashcardFSRSDeckSelect.value = activeFlashcardDeckId ?? "";
  syncCustomSelect(flashcardFSRSDeckSelect);
}

function renderFSRSSettings(): void {
  renderFSRSDeckSelect();
  const selectedDeck = selectedFSRSSettingsDeck();
  const parameters = selectedDeck
    ? deckFSRSSettings(selectedDeck)
    : flashcardFSRSDefaultSettings;
  flashcardFSRSRetention.value = String(parameters.requestRetention);
  flashcardFSRSRetentionValue.value = `${Math.round(parameters.requestRetention * 100)}%`;
  flashcardFSRSMaximumInterval.value = String(parameters.maximumInterval);
  flashcardFSRSLearningSteps.value = formatLearningSteps(parameters.learningSteps);
  flashcardFSRSRelearningSteps.value = formatLearningSteps(parameters.relearningSteps);
  flashcardFSRSWeights.value = parameters.w.join(", ");
  const limits = deckDailyLimits(selectedDeck);
  flashcardLimitNew.value = String(limits.newPerDay);
  flashcardLimitReviews.value = String(limits.reviewsPerDay);
  flashcardLeechThreshold.value = String(deckLeechThreshold(selectedDeck));
  flashcardLeechActionSelect.value = deckLeechAction(selectedDeck);
  flashcardFSRSStatus.textContent = parameters.legacyWeights
    ? translate("Se conservaron los 17 pesos FSRS 4.5; FSRS 7 usa los valores predeterminados.")
    : "";
  if (flashcardFSRSScopeHelp) {
    flashcardFSRSScopeHelp.textContent = selectedDeck
      ? translate("Estás editando los ajustes del mazo «") + selectedDeck.name + translate("».")
      : translate(
          "Estás editando los ajustes globales: se aplican a las notas que no pertenecen a ningún mazo y a las sesiones con el mazo «Todos» activo."
        );
  }
}

async function saveFSRSSettings(useDefaults = false): Promise<void> {
  const selectedDeckId = flashcardFSRSDeckSelect.value;
  const selectedDeck = selectedFSRSSettingsDeck();
  const current = selectedDeck
    ? deckFSRSSettings(selectedDeck)
    : flashcardFSRSDefaultSettings;
  const learningSteps = useDefaults
    ? [...defaultFSRSParams.learningSteps]
    : parseLearningSteps(flashcardFSRSLearningSteps.value);
  const relearningSteps = useDefaults
    ? [...defaultFSRSParams.relearningSteps]
    : parseLearningSteps(flashcardFSRSRelearningSteps.value);
  const maximumInterval = useDefaults
    ? defaultFSRSParams.maximumInterval
    : parseMaximumInterval(flashcardFSRSMaximumInterval.value);
  const weights = useDefaults
    ? [...defaultFSRSParams.w]
    : flashcardFSRSWeights.value.split(/[,\s]+/).filter(Boolean).map(Number);
  if (
    !learningSteps ||
    !relearningSteps ||
    maximumInterval === null ||
    weights.length !== FSRS7_WEIGHT_COUNT ||
    weights.some((weight) => !Number.isFinite(weight) || weight < 0)
  ) {
    flashcardFSRSStatus.textContent = translate("Revisa los pasos y los 34 parámetros numéricos de FSRS.");
    return;
  }

  try {
    const parameters = normalizeFSRSParameters({
      ...current,
      w: weights,
      legacyWeights: undefined,
      requestRetention: useDefaults ? defaultFSRSParams.requestRetention : flashcardFSRSRetention.valueAsNumber,
      maximumInterval,
      learningSteps: useDefaults ? [...defaultFSRSParams.learningSteps] : learningSteps,
      relearningSteps: useDefaults ? [...defaultFSRSParams.relearningSteps] : relearningSteps,
    });
    let saved = true;
    const limits = normalizeDailyLimits({
      newPerDay: flashcardLimitNew.valueAsNumber,
      reviewsPerDay: flashcardLimitReviews.valueAsNumber,
    });
    const leechThreshold = normalizeLeechThreshold(flashcardLeechThreshold.valueAsNumber);
    const leechAction = normalizeLeechAction(flashcardLeechActionSelect.value);
    if (selectedDeckId) {
      // Los ajustes de recálculo son propios de cada mazo.
      flashcardDeckFile = updateFlashcardDeck(flashcardDeckFile, selectedDeckId, {
        fsrs: parameters,
        limits,
        leechThreshold,
        leechAction,
      });
      saved = await persistFlashcardDeckFile();
      if (selectedDeckId === activeFlashcardDeckId) {
        flashcardsManager.setFSRSParameters(parameters);
        flashcardsManager.setDailyLimits(limits);
      }
    } else {
      // Sin mazo activo se repasan todas las notas; conservamos la configuración
      // en la clave global legada para aplicaciones sin mazo.
      flashcardFSRSDefaultSettings = parameters;
      saveFSRSParameters(localStorage, parameters);
      writeDailyLimits(limits);
      writeLeechThreshold(leechThreshold);
      writeLeechAction(leechAction);
      flashcardsManager.setFSRSParameters(parameters);
      flashcardsManager.setDailyLimits(limits);
    }
    renderFSRSSettings();
    flashcardFSRSStatus.textContent = saved
      ? translate("Configuración FSRS guardada.")
      : translate("No se pudieron guardar los mazos.");
    if (currentView === "flashcards") updateFlashcardUI();
  } catch (error) {
    console.error("No se pudo guardar la configuración FSRS:", error);
    flashcardFSRSStatus.textContent = translate("No se pudo guardar la configuración FSRS.");
  }
}

flashcardFSRSRetention.addEventListener("input", () => {
  flashcardFSRSRetentionValue.value = `${Math.round(flashcardFSRSRetention.valueAsNumber * 100)}%`;
});
btnSimulateLoad?.addEventListener("click", () => {  if (!loadSimulationResult) return;
  const cards = flashcardsManager.getAllCardsCount();
  const capacity = flashcardLimitReviews.valueAsNumber;
  const result = simulateReviewLoad({
    cards,
    capacityPerDay: Number.isFinite(capacity) && capacity > 0 ? capacity : cards,
    desiredRetention: flashcardFSRSRetention.valueAsNumber,
    horizonDays: 365,
  });
  loadSimulationResult.textContent = `${translate("Repasos estimados al año")}: ${result.totalReviews} · ${translate("Pico de pendientes")}: ${result.peakBacklog} · ${translate("Días por encima del límite")}: ${result.daysOverCapacity}`;
});

/**
 * Filtro global de notas: lista blanca/negra y ámbito. La lista se pinta
 * paginada (20 por página) para bóvedas de miles de notas, igual que el
 * selector de mazos.
 */
const PAGE_SCOPE_PER_PAGE = 20;
let pageScopeIncluded = new Set<string>();
let pageScopeExcluded = new Set<string>();
let pageScopeIncludedLower = new Set<string>();
let pageScopeExcludedLower = new Set<string>();
let pageScopeCurrentPage = 1;

function refreshPageScopeLower(): void {
  pageScopeIncludedLower = new Set([...pageScopeIncluded].map((title) => title.toLowerCase()));
  pageScopeExcludedLower = new Set([...pageScopeExcluded].map((title) => title.toLowerCase()));
}

/** ¿La nota pasa el filtro global con el ámbito actual? */
function pageInGlobalScope(title: string): boolean {
  const key = title.toLowerCase();
  const scope = flashcardPageScopeSelect.value;
  if (scope !== "all" && pageScopeExcludedLower.has(key)) return false;
  if (scope === "whitelist" && !pageScopeIncludedLower.has(key)) return false;
  return true;
}

function currentPageScope(): FlashcardPageScopeSettings {
  return {
    scope:
      flashcardPageScopeSelect.value === "whitelist" ||
      flashcardPageScopeSelect.value === "blacklist"
        ? (flashcardPageScopeSelect.value as FlashcardPageScope)
        : "all",
    included: [...pageScopeIncluded],
    excluded: [...pageScopeExcluded],
  };
}

function applyPageScope(settings: FlashcardPageScopeSettings): void {
  flashcardsManager.setExcludedPages(settings.scope === "all" ? null : settings.excluded);
  flashcardsManager.setIncludedPages(settings.scope === "whitelist" ? settings.included : null);
  if (currentView === "flashcards") startFlashcardsSession();
}

function persistPageScope(): void {
  const settings = currentPageScope();
  writePageScopeSettings(settings);
  applyPageScope(settings);
  renderPageScopeList();
}

function renderPageScopeList(): void {
  const query = flashcardPageScopeSearch.value.trim().toLowerCase();
  const titles = vault
    .getPages()
    .map((page) => page.title)
    .sort((left, right) => left.localeCompare(right, "es", { sensitivity: "base" }))
    .filter((title) => !query || title.toLowerCase().includes(query));
  const totalPages = Math.max(1, Math.ceil(titles.length / PAGE_SCOPE_PER_PAGE));
  pageScopeCurrentPage = Math.min(Math.max(1, pageScopeCurrentPage), totalPages);
  const start = (pageScopeCurrentPage - 1) * PAGE_SCOPE_PER_PAGE;

  flashcardPageScopeList.replaceChildren(
    ...titles.slice(start, start + PAGE_SCOPE_PER_PAGE).map((title) => {
      const row = document.createElement("label");
      row.className = "flashcard-page-scope-row";
      const box = document.createElement("input");
      box.type = "checkbox";
      const key = title.toLowerCase();
      box.checked = pageScopeIncludedLower.has(key);
      box.indeterminate = !box.checked && pageScopeExcludedLower.has(key);
      box.addEventListener("change", () => {
        if (pageScopeIncludedLower.has(key)) {
          pageScopeIncluded.delete(title);
          pageScopeExcluded.add(title);
        } else if (pageScopeExcludedLower.has(key)) {
          pageScopeExcluded.delete(title);
        } else {
          pageScopeIncluded.add(title);
        }
        refreshPageScopeLower();
        persistPageScope();
      });
      const name = document.createElement("span");
      name.textContent = title;
      row.append(box, name);
      return row;
    })
  );
  flashcardPageScopeInfo.textContent = `${pageScopeCurrentPage} de ${totalPages}`;
  flashcardPageScopePrev.disabled = pageScopeCurrentPage <= 1;
  flashcardPageScopeNext.disabled = pageScopeCurrentPage >= totalPages;
}

function initGlobalPageScope(): void {
  const settings = readPageScopeSettings();
  flashcardPageScopeSelect.value = settings.scope;
  pageScopeIncluded = new Set(settings.included);
  pageScopeExcluded = new Set(settings.excluded);
  refreshPageScopeLower();
  applyPageScope(settings);
  renderPageScopeList();
}

flashcardPageScopeSelect.addEventListener("change", () => persistPageScope());
flashcardPageScopeSearch.addEventListener("input", () => {
  pageScopeCurrentPage = 1;
  renderPageScopeList();
});
flashcardPageScopePrev.addEventListener("click", () => {
  pageScopeCurrentPage -= 1;
  renderPageScopeList();
});
flashcardPageScopeNext.addEventListener("click", () => {
  pageScopeCurrentPage += 1;
  renderPageScopeList();
});
initGlobalPageScope();
flashcardFSRSDeckSelect.addEventListener("change", () => {
  renderFSRSSettings();
  syncCustomSelect(flashcardFSRSDeckSelect);
});
btnFlashcardFSRSSave.addEventListener("click", () => saveFSRSSettings());
btnFlashcardFSRSDefaults.addEventListener("click", () => {
  renderFSRSSettings();
  flashcardFSRSRetention.value = String(defaultFSRSParams.requestRetention);
  flashcardFSRSMaximumInterval.value = String(defaultFSRSParams.maximumInterval);
  flashcardFSRSLearningSteps.value = formatLearningSteps(defaultFSRSParams.learningSteps);
  flashcardFSRSRelearningSteps.value = formatLearningSteps(defaultFSRSParams.relearningSteps);
  flashcardFSRSWeights.value = defaultFSRSParams.w.join(", ");
  saveFSRSSettings(true);
});
renderFSRSSettings();

function renderFlashcardRecalcControls(): void {
  const reset = flashcardRecalcActionSelect.value === "reset";
  const reschedule = flashcardRecalcActionSelect.value === "reschedule";
  const convert = flashcardRecalcActionSelect.value === "convert";
  // El ancla solo tiene sentido al reprogramar; en el resto de acciones el
  // vencimiento se deriva de los datos almacenados.
  flashcardRecalcAnchorRow.hidden = !reschedule;
  flashcardRecalcHelp.textContent = translate(
    reset
      ? "Elimina las propiedades de programación FSRS y convierte todas las tarjetas en nuevas. Esta acción no se puede deshacer."
      : convert
        ? "Convierte las tarjetas con datos de FSRS-4.5 al formato FSRS-7: añade el rastro rápido (0.8 × estabilidad), normaliza el estado y recalcula los repasos. No modifica las tarjetas que ya son FSRS-7."
        : reschedule
          ? "Recalcula el intervalo y el vencimiento de las tarjetas en repaso usando la estabilidad de cada una y la retención configurada en su mazo."
          : "Recalcula la fecha de vencimiento usando la última revisión y el intervalo programado."
  );
  btnFlashcardRecalc.textContent = translate(
    reset
      ? "Restablecer propiedades"
      : convert
        ? "Convertir tarjetas"
        : reschedule
          ? "Reprogramar tarjetas"
          : "Recalcular fechas"
  );
}

flashcardRecalcActionSelect.addEventListener("change", () => {
  flashcardRecalcStatus.textContent = "";
  renderFlashcardRecalcControls();
});
renderFlashcardRecalcControls();

btnFlashcardRecalc.addEventListener("click", async () => {
  const action = flashcardRecalcActionSelect.value;
  if (action === "reset") {
    const confirmed = await confirmAction(
      "Se eliminará la programación FSRS de todas las tarjetas y volverán a contar como nuevas. El historial de repasos y las estadísticas se conservan. ¿Continuar?",
      "Restablecer propiedades"
    );
    if (!confirmed) return;
  } else if (action === "reschedule") {
    const confirmed = await confirmAction(
      "Se recalcularán intervalos y vencimientos de las tarjetas en repaso según la retención FSRS actual. ¿Continuar?",
      "Reprogramar tarjetas"
    );
    if (!confirmed) return;
  } else if (action === "convert") {
    const confirmed = await confirmAction(
      "Se convertirán las tarjetas con datos de FSRS-4.5 al formato FSRS-7. Se conservan estabilidad, dificultad, repasos, lapsos y pasos de aprendizaje; el rastro rápido se aproxima como 0.8 × estabilidad. Las tarjetas que ya son FSRS-7 no se modifican. ¿Continuar?",
      "Convertir tarjetas"
    );
    if (!confirmed) return;
  }

  flashcardRecalcStatus.textContent = "";
  flashcardRecalcActionSelect.disabled = true;
  flashcardRecalcAnchorSelect.disabled = true;
  btnFlashcardRecalc.disabled = true;
  btnFlashcardRecalc.textContent = translate("Procesando...");

  try {
    const anchor: "today" | "last-reviewed" =
      flashcardRecalcAnchorSelect.value === "last-reviewed" ? "last-reviewed" : "today";
    const result = await runFlashcardMaintenance({
      action: action as FlashcardMaintenanceAction,
      parameters: flashcardsManager.getFSRSParameters(),
      resolveDeckParameters: pageDeckFSRSSettings,
      pages: vault.getPages(),
      manager: flashcardsManager,
      anchor,
      now: new Date(),
      // propagateError: el informe debe contar solo páginas realmente escritas.
      savePage: (page) => vault.savePage(page, true),
      // F6.4: reset FSRS purga del ring esas tarjetas; no toca stats.
      purgeCards: (ids) => reviewProgress.purgeCards(ids),
      onProgress: (progress) => {
        flashcardRecalcStatus.textContent = `${translate("Procesando...")} ${progress.processed}/${progress.total} · ${progress.updatedCards} ${translate("actualizadas")}`;
      },
    });

    if (result.cancelled) {
      const message = translate("Recálculo cancelado.");
      flashcardRecalcStatus.textContent = message;
      showToast(message);
      return;
    }

    if (result.updatedCards > 0) {
      // Vuelve a escanear para que la cola y el explorador reflejen las
      // propiedades recién escritas, y repinta la vista actual.
      clearFlashcardDueRecheck();
      flashcardsManager.scanVault(vault.getPages(), flashcardReviewOrder);
      currentPage = vault.getPageByTitle(currentPage.title) || currentPage;
      if (currentView === "editor") renderEditor();
      renderSidebar();
      if (currentView === "flashcards") startFlashcardsSession();
    }

    let message =
      result.updatedCards > 0
        ? `${translate("Tarjetas actualizadas:")} ${result.updatedCards} · ${result.processed} ${translate("examinadas")}`
        : `${translate("Se examinaron")} ${result.processed} ${translate("tarjetas, pero ninguna necesitaba cambios.")}`;
    if (result.pastDueCards > 0) {
      message += ` ${translate("Aviso: algunas tarjetas quedan vencidas con el ancla actual. Usa «Desde hoy» para reprogramarlas desde ahora.").replace("{count}", String(result.pastDueCards))}`;
    }
    flashcardRecalcStatus.textContent = message;
    showToast(message);
  } catch (error) {
    console.error("No se pudieron recalcular las propiedades de las Flashcards:", error);
    const message = translate("No se pudieron actualizar las propiedades de las tarjetas.");
    flashcardRecalcStatus.textContent = message;
    showToast(message);
  } finally {
    flashcardRecalcActionSelect.disabled = false;
    flashcardRecalcAnchorSelect.disabled = false;
    btnFlashcardRecalc.disabled = false;
    renderFlashcardRecalcControls();
  }
});

// Gamepad Configuration
const gamepadMappingActionKeys = [
  "sinnotas-gamepad-btn-again",
  "sinnotas-gamepad-btn-hard",
  "sinnotas-gamepad-btn-good",
  "sinnotas-gamepad-btn-easy",
  "sinnotas-gamepad-btn-show-answer",
  "sinnotas-gamepad-btn-focus-mode",
  "sinnotas-gamepad-btn-undo-review",
  "sinnotas-gamepad-btn-redo-review",
] as const;

/** Mismo orden que los selects y que `gamepadMappingActionKeys`. */
const gamepadProfileActions: readonly GamepadActionId[] = [
  "again", "hard", "good", "easy", "showAnswer", "focusMode", "undo", "redo",
];
const GAMEPAD_PROFILE_KEY = "sinnotas-gamepad-profile-v1";

/** Perfil versionado y validado, con migración única de las claves antiguas. */
function loadGamepadProfile(): GamepadProfile {
  let profile = parseGamepadProfile(localStorage.getItem(GAMEPAD_PROFILE_KEY));
  if (!localStorage.getItem(GAMEPAD_PROFILE_KEY)) {
    const storedType = localStorage.getItem("sinnotas-gamepad-controller-type") || "";
    profile.controllerType = CONTROLLER_TYPE_OPTIONS.some((option) => option.value === storedType)
      ? (storedType as ControllerType | "")
      : "";
    profile.enabled = localStorage.getItem("sinnotas-gamepad-enabled") === "true";
    gamepadProfileActions.forEach((id, index) => {
      profile.bindings[id] = legacyGamepadBinding(
        localStorage.getItem(gamepadMappingActionKeys[index])
      );
    });
    localStorage.setItem(GAMEPAD_PROFILE_KEY, serializeGamepadProfile(profile));
  }
  return profile;
}

function persistGamepadProfile(): void {
  localStorage.setItem(GAMEPAD_PROFILE_KEY, serializeGamepadProfile(gamepadProfile));
}

const gamepadProfile = loadGamepadProfile();

/** Rellena el selector de tipo de mando. */
CONTROLLER_TYPE_OPTIONS.forEach((option) => {
  const el = document.createElement("option");
  el.value = option.value;
  el.textContent = option.label;
  gamepadControllerTypeSelect.appendChild(el);
});

/** Rellena cada select de mapeo con las etiquetas del tipo de mando elegido,
 * conservando el valor guardado si sigue siendo válido. */
function populateGamepadMappingSelects(): void {
  const connectedButtonCount = firstConnectedGamepad()?.buttons.length ?? 16;
  const savedButtonCount = gamepadProfileActions.reduce((count, id) => {
    const storedIndex = gamepadProfile.bindings[id];
    return storedIndex !== null ? Math.max(count, storedIndex + 1) : count;
  }, 16);
  const labels = buttonLabelsFor(
    gamepadControllerTypeSelect.value as ControllerType | "",
    Math.max(connectedButtonCount, savedButtonCount)
  );
  gamepadMappingSelects.forEach((select) => {
    const index = gamepadMappingSelects.indexOf(select);
    const previous = select.value ||
      (() => {
        const binding = gamepadProfile.bindings[gamepadProfileActions[index]];
        return binding === null ? "" : String(binding);
      })();
    select.replaceChildren();
    const none = document.createElement("option");
    none.value = "";
    none.textContent = translate("No asignado");
    select.appendChild(none);
    labels.forEach((label, index) => {
      const option = document.createElement("option");
      option.value = String(index);
      option.textContent = `${label}`;
      select.appendChild(option);
    });
    // Restaurar valor guardado solo si el índice sigue existiendo.
    select.value = previous;
  });
}

// Cargar el perfil validado (migra las claves antiguas la primera vez).
gamepadControllerTypeSelect.value = gamepadProfile.controllerType;
syncCustomSelect(gamepadControllerTypeSelect);
populateGamepadMappingSelects();
gamepadMappingSelects.forEach((select, index) => {
  const binding = gamepadProfile.bindings[gamepadProfileActions[index]];
  select.value = binding === null ? "" : String(binding);
});
gamepadMappingSelects.forEach((select) => syncCustomSelect(select));
gamepadEnabledCheckbox.checked = gamepadProfile.enabled;

function updateGamepadStatus(): void {
  const conflicts = conflictingGamepadBindings(gamepadProfile);
  const warning = conflicts.length > 0
    ? ` · ${translate("Mando con mapeo duplicado")} (${conflicts.map((entry) => entry.index).join(", ")})`
    : "";
  if (!gamepadEnabledCheckbox.checked) {
    gamepadStatusIndicator.textContent = `${translate("Mando desactivado")}${warning}`;
    gamepadStatusIndicator.style.color = "var(--ls-text-muted)";
    return;
  }
  const gp = firstConnectedGamepad();
  if (gp) {
    gamepadStatusIndicator.textContent = `${translate("Mando conectado")}: ${gp.id}${warning}`;
  } else {
    gamepadStatusIndicator.textContent = `${translate("Mando no detectado")}${warning}`;
  }
  gamepadStatusIndicator.style.color = gp
    ? "var(--ls-bullet-color)"
    : "var(--ls-text-muted)";
}

/** Acción de gamepad: solo se ejecuta en la vista de flashcards y,
 * para calificar, únicamente tras haber revelado la respuesta. */
function handleGamepadButton(index: number): void {
  if (currentView !== "flashcards" || flashcardExplorerActive) return;
  // Un índice duplicado no dispara ninguna acción: antes ganaba el primer
  // `if` y el usuario no tenía forma de saber qué se estaba ejecutando.
  if (conflictingGamepadBindings(gamepadProfile).some((entry) => entry.index === index)) return;
  const idx = String(index);
  if (idx === gamepadBtnShowAnswer.value) {
    if (!flashcardsManager.isRevealed()) handleRevealAnswer();
    return;
  }
  if (idx === gamepadBtnFocusMode.value) {
    flashcardFocusToggle.click();
    return;
  }
  if (idx === gamepadBtnUndoReview.value) {
    void undoLastReview();
    return;
  }
  if (idx === gamepadBtnRedoReview.value) {
    void redoLastReview();
    return;
  }
  // Calificar solo después de revelar (evita saltarse tarjetas por accidente).
  if (!flashcardsManager.isRevealed()) return;
  if (idx === gamepadBtnAgain.value) applyFSRSRating(1);
  else if (idx === gamepadBtnHard.value) applyFSRSRating(2);
  else if (idx === gamepadBtnGood.value) applyFSRSRating(3);
  else if (idx === gamepadBtnEasy.value) applyFSRSRating(4);
}

/** Desplaza la vista de Flashcards con el joystick (eje vertical). */
function handleGamepadAxes(gamepad: Gamepad): void {
  if (currentView !== "flashcards" || flashcardExplorerActive) return;
  const axes = gamepad.axes || [];
  let value = axes.length >= 2 ? axes[1] ?? 0 : 0;
  if (Math.abs(value) < 0.25 && axes.length >= 4) value = axes[3] ?? 0;
  if (!Number.isFinite(value) || Math.abs(value) < 0.25) return;

  const view = document.getElementById("view-flashcards");
  if (!view) return;
  // Primero el contenedor superior de la flashcard (#view-flashcards), que
  // envuelve cabecera, tarjeta y acciones: es el que debe desplazarse para ver
  // todo el contenido. El contenido interno (.flashcard-content) queda solo
  // como respaldo en modo focus, donde el panel superior tiene overflow hidden.
  const scrollRoot =
    findScrollableAncestor(view) ??
    view.querySelector<HTMLElement>(".flashcard-content");
  if (!scrollRoot) return;

  const maxScroll = scrollRoot.scrollHeight - scrollRoot.clientHeight;
  if (maxScroll <= 0) return;
  const speed = Math.sign(value) * Math.min(24, Math.ceil((Math.abs(value) - 0.25) * 40));
  const next = Math.max(0, Math.min(maxScroll, scrollRoot.scrollTop + speed));
  if (next === scrollRoot.scrollTop) return;
  scrollRoot.scrollTop = next;
}

function startGamepadPolling(): void {
  if (gamepadListener) return;
  // El listener usa detección de flanco: cada pulsación se dispara una sola
  // vez, aunque se mantenga el botón mantenido (evita el ráfago de toggles).
  gamepadListener = new GamepadListener(
    (buttonIndex) => handleGamepadButton(buttonIndex),
    (gamepad) => handleGamepadAxes(gamepad)
  );
  gamepadListener.start();
  updateGamepadStatus();
}

function stopGamepadPolling(): void {
  gamepadListener?.stop();
  gamepadListener = null;
  updateGamepadStatus();
}

gamepadEnabledCheckbox.addEventListener("change", () => {
  gamepadProfile.enabled = gamepadEnabledCheckbox.checked;
  persistGamepadProfile();
  if (gamepadEnabledCheckbox.checked) startGamepadPolling();
  else stopGamepadPolling();
});

gamepadMappingSelects.forEach((select, index) => {
  select.addEventListener("change", () => {
    const id = gamepadProfileActions[index];
    const parsed = Number(select.value);
    gamepadProfile.bindings[id] = select.value !== "" && Number.isInteger(parsed) && parsed >= 0
      ? parsed
      : null;
    persistGamepadProfile();
    updateGamepadStatus();
  });
});

gamepadControllerTypeSelect.addEventListener("change", () => {
  gamepadProfile.controllerType = gamepadControllerTypeSelect.value as ControllerType | "";
  persistGamepadProfile();
  populateGamepadMappingSelects();
});

// Botón "Detectar mando": los navegadores solo exponen gamepads tras un gesto
// del usuario, así que conviene un sondeo explícito con feedback.
btnGamepadDetect.addEventListener("click", () => {
  gamepadStatusIndicator.textContent = translate("Buscando gamepad... pulse un botón...");
  gamepadStatusIndicator.style.color = "var(--ls-text-muted)";
  let attempts = 0;
  const probe = window.setInterval(() => {
    attempts += 1;
    const gp = firstConnectedGamepad();
    if (gp || attempts >= 20) {
      clearInterval(probe);
      if (!gamepadEnabledCheckbox.checked) {
        gamepadEnabledCheckbox.checked = true;
        gamepadProfile.enabled = true;
        persistGamepadProfile();
        startGamepadPolling();
      } else {
        updateGamepadStatus();
      }
    }
  }, 250);
});

window.addEventListener("gamepadconnected", () => {
  populateGamepadMappingSelects();
  if (!gamepadEnabledCheckbox.checked) {
    gamepadEnabledCheckbox.checked = true;
    gamepadProfile.enabled = true;
    persistGamepadProfile();
    startGamepadPolling();
  } else {
    updateGamepadStatus();
  }
});
window.addEventListener("gamepaddisconnected", () => {
  populateGamepadMappingSelects();
  updateGamepadStatus();
});

if (gamepadEnabledCheckbox.checked) startGamepadPolling();
updateGamepadStatus();

pomodoroFocusDurationInput.addEventListener("change", () => {
  const value = Math.max(1, Math.min(120, Number(pomodoroFocusDurationInput.value) || 25));
  pomodoroFocusMinutes = value;
  pomodoroFocusDurationInput.value = String(value);
  localStorage.setItem("sinnotas-pomodoro-focus", String(value));
  void syncIdlePomodoroDuration();
});

pomodoroBreakDurationInput.addEventListener("change", () => {
  const value = Math.max(1, Math.min(60, Number(pomodoroBreakDurationInput.value) || 5));
  pomodoroBreakMinutes = value;
  pomodoroBreakDurationInput.value = String(value);
  localStorage.setItem("sinnotas-pomodoro-break", String(value));
  void syncIdlePomodoroDuration();
});

pomodoroLongBreakDurationInput.addEventListener("change", () => {
  const value = Math.max(1, Math.min(120, Number(pomodoroLongBreakDurationInput.value) || 15));
  pomodoroLongBreakMinutes = value;
  pomodoroLongBreakDurationInput.value = String(value);
  localStorage.setItem("sinnotas-pomodoro-long-break", String(value));
  void syncIdlePomodoroDuration();
});

pomodoroSessionsBeforeLongBreakInput.addEventListener("change", () => {
  const value = Math.max(1, Math.min(12, Number(pomodoroSessionsBeforeLongBreakInput.value) || 4));
  pomodoroSessionsBeforeLongBreak = value;
  pomodoroSessionsBeforeLongBreakInput.value = String(value);
  localStorage.setItem("sinnotas-pomodoro-sessions", String(value));
});

pomodoroShowHeadbarInput.addEventListener("change", () => {
  pomodoroHeadbarVisible = pomodoroShowHeadbarInput.checked;
  localStorage.setItem("sinnotas-pomodoro-headbar", String(pomodoroHeadbarVisible));
  renderPomodoro();
});

pomodoroSoundInput.addEventListener("change", () => {
  pomodoroSoundEnabled = pomodoroSoundInput.checked;
  localStorage.setItem("sinnotas-pomodoro-sound", String(pomodoroSoundEnabled));
  if (pomodoroGlowInput) {
    pomodoroGlowEnabled = pomodoroGlowInput.checked;
    localStorage.setItem("sinnotas-pomodoro-glow", String(pomodoroGlowEnabled));
  }
  // Crear/reanudar el contexto dentro del gesto del usuario evita que el
  // primer aviso quede bloqueado por la política de autoplay del WebView.
  if (pomodoroSoundEnabled) void pomodoroAudio();
});

pomodoroCountUpInput.addEventListener("change", () => {
  pomodoroCountUp = pomodoroCountUpInput.checked;
  localStorage.setItem("sinnotas-pomodoro-count-up", String(pomodoroCountUp));
  renderPomodoro();
});

pomodoroFocusSaveModeInput.addEventListener("change", () => {
  const mode = normalizeFocusSaveMode(pomodoroFocusSaveModeInput.value);
  pomodoroFocusSaveModeInput.value = mode;
  localStorage.setItem(FOCUS_SAVE_MODE_STORAGE_KEY, mode);
  syncCustomSelect(pomodoroFocusSaveModeInput);
});

function clearBlockProperties(blocks: BlockNode[]): number {
  let removed = 0;
  blocks.forEach((block) => {
    const { text, properties } = splitBlockProperties(block.content);
    removed += properties.length;
    block.content = text;
    removed += clearBlockProperties(block.children);
  });
  return removed;
}

[flashcardKeyAgain, flashcardKeyHard, flashcardKeyGood, flashcardKeyEasy].forEach((input) => {
  input.addEventListener("change", () => {
    const keys = normalizeRatingKeys([
      flashcardKeyAgain.value,
      flashcardKeyHard.value,
      flashcardKeyGood.value,
      flashcardKeyEasy.value,
    ]);
    [flashcardKeyAgain, flashcardKeyHard, flashcardKeyGood, flashcardKeyEasy].forEach((field, index) => {
      field.value = keys[index];
      localStorage.setItem(`sinnotas-${field.id}`, keys[index]);
    });
  });
});

btnClearBulletProperties.addEventListener("click", async () => {
  const confirmed = await confirmAction(
    "Se eliminarán las propiedades de todos los bullets y el Frontmatter de las páginas del vault activo. El texto de las notas y sus archivos se conservarán. ¿Continuar?",
    "Borrar propiedades"
  );
  if (!confirmed) return;

  const pages = vault.getPages();
  let removedProperties = 0;
  pages.forEach((page) => {
    removedProperties += clearBlockProperties(page.blocks);
    // El estado de fijadas no es una propiedad del usuario: se conserva aunque
    // se borre el resto del frontmatter para no perderlo al reiniciar.
    const pinnedFrontmatter = writePinnedToFrontmatter([], page.pinned, page.pinnedAt);
    removedProperties += (page.frontmatter?.length || 0) - pinnedFrontmatter.length;
    page.frontmatter = pinnedFrontmatter;
  });

  try {
    await Promise.all(pages.map((page) => vault.savePage(page)));
    if (currentPage) {
      currentPage = vault.getPageByTitle(currentPage.title) || currentPage;
      renderEditor();
    }
    renderSidebar();
    showToast(`Se borraron ${removedProperties} propiedad(es) del vault.`);
  } catch (error) {
    console.error("No se pudieron guardar todas las notas tras borrar sus propiedades:", error);
    showToast("No se pudieron guardar todas las notas. Revisa la consola y el estado del vault.");
  }
});

btnCleanUnusedAttachments.addEventListener("click", async () => {
  if (!isTauri()) {
    showToast("La limpieza de adjuntos requiere la aplicación de escritorio.");
    return;
  }

  const confirmed = await confirmAction(
    "Se revisarán todas las notas y se eliminarán de assets las imágenes que no estén referenciadas en ninguna página. Esta acción no se puede deshacer. ¿Continuar?",
    "Eliminar imágenes"
  );
  if (!confirmed) return;

  btnCleanUnusedAttachments.disabled = true;
  unusedAttachmentsStatus.textContent = "Guardando notas antes de revisar los adjuntos…";
  try {
    await Promise.all(vault.getPages().map((page) => vault.savePage(page)));
    await vault.flushPendingFileOperations();
    unusedAttachmentsStatus.textContent = "Buscando imágenes no usadas…";
    const report = await invoke<UnusedAttachmentsReport>("delete_unused_attachments");
    const removedCount = report.removed.length;
    let message: string;
    if (report.scanned === 0) {
      message = "No se encontraron imágenes en la carpeta assets.";
    } else if (removedCount === 0) {
      message = `No hay imágenes sin usar: las ${report.scanned} imágenes de assets están referenciadas.`;
    } else {
      message = `Se eliminaron ${removedCount} de ${report.scanned} imágenes sin usar. Se conservaron ${report.kept}.`;
    }
    if (report.failed.length > 0) {
      message += ` No se pudieron borrar ${report.failed.length} archivo(s).`;
      console.error("No se pudieron eliminar algunos adjuntos:", report.failed);
    }
    unusedAttachmentsStatus.textContent = message;
    showToast(removedCount > 0
      ? `Limpieza completada: ${removedCount} imagen(es) eliminada(s).`
      : "No había imágenes sin usar en assets.");
  } catch (error) {
    console.error("No se pudieron eliminar los adjuntos sin usar:", error);
    unusedAttachmentsStatus.textContent = "No se pudo completar la limpieza de adjuntos.";
    showToast("No se pudieron eliminar los adjuntos sin usar. Revisa la consola.");
  } finally {
    btnCleanUnusedAttachments.disabled = false;
  }
});

btnClearCache.addEventListener("click", async () => {
  const confirmed = await confirmAction(
    "Se borrarán los cachés web temporales y los datos de sesión de esta aplicación. Las notas, archivos y preferencias guardadas se conservarán.",
    "Borrar caché"
  );
  if (!confirmed) return;

  try {
    let deletedCount = 0;
    if ("caches" in window) {
      const cacheNames = await window.caches.keys();
      const deletedCaches = await Promise.all(
        cacheNames.map((cacheName) => window.caches.delete(cacheName))
      );
      deletedCount = deletedCaches.filter(Boolean).length;
    }
    sessionStorage.clear();
    showToast(
      `Caché temporal borrada${"caches" in window ? ` (${deletedCount} caché(s))` : ""}.`
    );
  } catch (error) {
    console.error("No se pudo borrar la caché temporal:", error);
    showToast("No se pudo borrar toda la caché temporal. Revisa la consola para más detalles.");
  }
});

btnDeleteAllSnapshots.addEventListener("click", async () => {
  if (!isTauri()) {
    showToast(translate("Los snapshots solo están disponibles en la aplicación de escritorio."));
    return;
  }
  const confirmed = await confirmAction(
    "Se borrarán todas las versiones guardadas de todas las notas en .sinnotas/chronos/. Las notas originales no se tocarán. ¿Continuar?",
    "Borrar todos"
  );
  if (!confirmed) return;

  btnDeleteAllSnapshots.disabled = true;
  try {
    await invoke<number>("delete_all_snapshots");
    showToast(translate("Todos los snapshots fueron eliminados."));
    await refreshActiveSnapshotNotesList();
    if (currentPage?.path) {
      await refreshSnapshotState();
      await refreshHistorySnapshots();
    }
  } catch (error) {
    console.error("No se pudieron borrar todos los snapshots:", error);
    showToast(translate("No se pudieron borrar los snapshots."));
  } finally {
    btnDeleteAllSnapshots.disabled = false;
  }
});

function reportProgressMaintenance(corrupt: number, repaired: number): void {
  if (corrupt === 0 && repaired === 0) {
    progressMaintenanceStatus.textContent = translate("Sin archivos corruptos.");
  } else if (repaired > 0) {
    progressMaintenanceStatus.textContent = `${translate("Archivos regenerados:")} ${repaired}`;
  } else {
    progressMaintenanceStatus.textContent = `${translate("Archivos corruptos:")} ${corrupt}`;
  }
}

btnDetectProgressCorruption.addEventListener("click", async () => {
  btnDetectProgressCorruption.disabled = true;
  try {
    const problems = await detectProgressProblems(progressMaintenanceBackend(vault.getActiveRootPath() ?? null));
    const corrupt = problems.filter((problem) => problem.status === "corrupt").length;
    reportProgressMaintenance(corrupt, 0);
    showToast(corrupt === 0
      ? translate("Sin archivos corruptos.")
      : `${translate("Archivos corruptos:")} ${corrupt}`);
  } catch (error) {
    console.error("No se pudo detectar corrupción de progreso:", error);
    showToast(translate("No se pudo completar la detección."));
  } finally {
    btnDetectProgressCorruption.disabled = false;
  }
});

btnRepairProgressCorruption.addEventListener("click", async () => {
  const confirmed = await confirmAction(
    translate("La regeneración repara la sintaxis si los números sobreviven; NO recupera contadores perdidos."),
    translate("Regenerar archivos de progreso")
  );
  if (!confirmed) return;
  btnRepairProgressCorruption.disabled = true;
  try {
    const report = await repairProgressProblems(progressMaintenanceBackend(vault.getActiveRootPath() ?? null));
    if (report.errors.length > 0) console.error("Errores al regenerar progreso:", report.errors);
    await reviewProgress.load(true);
    await pomodoroStore.load(true);
    renderFocusStatistics();
    renderFlashcardHeatmap();
    reportProgressMaintenance(report.corrupt.length, report.repaired.length);
    showToast(report.errors.length > 0
      ? translate("No se pudo completar la regeneración.")
      : report.repaired.length === 0
        ? translate("Sin archivos corruptos.")
        : `${translate("Archivos regenerados:")} ${report.repaired.length}`);
  } catch (error) {
    console.error("No se pudo regenerar el progreso:", error);
    showToast(translate("No se pudo completar la regeneración."));
  } finally {
    btnRepairProgressCorruption.disabled = false;
  }
});

btnAddBullet.addEventListener("click", () => {
  const flatBlocks = getAllBlocksFlat(currentPage.blocks);
  const lastBlock = flatBlocks[flatBlocks.length - 1];
  if (lastBlock) {
    const res = insertBlockAfter(currentPage.blocks, lastBlock.id, "");
    if (res) {
      currentPage.blocks = res.newTree;
      cursorState = { blockId: res.newBlockId, offset: 0 };
      vault.savePage(currentPage);
      renderBlocksTree();
      const newEditor = blocksContainer.querySelector<HTMLElement>(`.block-editor[data-id="${res.newBlockId}"]`);
      if (newEditor) {
        newEditor.focus();
      }
    }
  }
});

btnClearFlashcardStats.addEventListener("click", async () => {
  // F6.3: borra solo estadísticas de repaso; no toca ring, FSRS ni Pomodoro.
  const confirmed = await confirmAction(
    translate("Se borrarán las estadísticas de repaso. No se borrará el historial (ring de deshacer/rehacer), no se tocará Pomodoro y la programación FSRS de las tarjetas no se modificará. ¿Continuar?"),
    translate("Borrar estadísticas")
  );
  if (!confirmed) return;
  try {
    await reviewProgress.clearStats("all", new Date().getFullYear());
    renderFocusStatistics();
    renderFlashcardHeatmap();
    updateReviewHistoryButtons();

    showToast(translate("Estadísticas de repaso borradas."));
  } catch (error) {
    console.error("No se pudieron borrar las estadísticas de repaso:", error);
    showToast(translate("No se pudieron borrar las estadísticas de repaso."));
  }
});

btnClearReviewLog.addEventListener("click", async () => {
  // F6.1: borra stats + ring por ámbito; sin backup; no toca FSRS ni Pomodoro.
  const scope = await confirmLogDeletion(
    translate("Se borrará el historial de repasos (.sinnotas/progress/reviews/YYYY/MM.txt y .sinnotas/progress/review-ring.txt), incluidos los registros de otros dispositivos del ámbito elegido. No se puede deshacer. Las propiedades FSRS de las notas no se modifican. No se toca Pomodoro."),
    translate("Borrar historial de repasos")
  );
  if (!scope) return;
  try {
    await executeLogDeletion(scope, new Date().getFullYear());
    // Refresca panel, heatmap, historial y contadores.

    renderFocusStatistics();
    updateReviewHistoryButtons();
    renderFlashcardHeatmap();
    showToast(translate("Historial de repasos borrado."));
  } catch (error) {
    console.error("No se pudo borrar el historial de repasos:", error);
    showToast(translate("No se pudo borrar el historial de repasos."));
  }
});

btnClearFocusLog.addEventListener("click", async () => {
  const scope = await confirmLogDeletion(
    translate("Se borrará .sinnotas/progress/focus/YYYY/MM.txt del ámbito elegido. No se puede deshacer. No toca las estadísticas de repaso ni la programación FSRS."),
    translate("Borrar logs de enfoque")
  );
  if (!scope) return;
  try {
    await pomodoroStore.clearFocusScope(scope, new Date().getFullYear());
    statsFocusEntries = scope === "all"
      ? []
      : pomodoroStore.getStats().days.filter((day) => day.date.startsWith(`${statsYear}-`));
    renderFocusStatistics();
    showToast(translate("Logs de enfoque borrados."));
  } catch (error) {
    console.error("No se pudieron borrar los logs de enfoque:", error);
    showToast(translate("No se pudieron borrar los logs de enfoque."));
  }
});

interface FlashcardScopePickerOptions {
  listId: string;
  searchId: string;
  paginationId: string;
  prevId: string;
  nextId: string;
  infoId: string;
  statusId: string;
  emptyStatus: string;
  onRender?: () => void;
}

interface FlashcardScopePicker {
  selectedTitles: Set<string>;
  render(): void;
}

/**
 * Selector paginado reutilizable de notas y mazos. Es el mismo árbol que usa el
 * editor de mazos (búsqueda, contracción de submazos y paginación por raíces)
 * compartido por todas las acciones de borrado de flashcards.
 */
function createFlashcardScopePicker(options: FlashcardScopePickerOptions): FlashcardScopePicker {
  const list = document.getElementById(options.listId) as HTMLDivElement | null;
  const search = document.getElementById(options.searchId) as HTMLInputElement | null;
  const pagination = document.getElementById(options.paginationId);
  const prev = document.getElementById(options.prevId) as HTMLButtonElement | null;
  const next = document.getElementById(options.nextId) as HTMLButtonElement | null;
  const info = document.getElementById(options.infoId);
  const status = document.getElementById(options.statusId);

  const selectedTitles = new Set<string>();
  const collapsedNodes = new Set<string>();
  let searchText = "";
  let currentPage = 1;

  const updateStatus = (): void => {
    if (!status) return;
    const count = selectedTitles.size;
    status.textContent = count === 0
      ? translate(options.emptyStatus)
      : `${count} ${count === 1 ? translate("nota seleccionada") : translate("notas seleccionadas")}`;
  };

  const setDeckSelection = (node: DeckNode, selected: boolean): void => {
    for (const title of collectDeckPageTitles(node)) {
      if (selected) selectedTitles.add(title);
      else selectedTitles.delete(title);
    }
  };

  const render = (): void => {
    options.onRender?.();
    if (!list) return;
    list.replaceChildren();

    const pages = flashcardsManager.getPagesWithCards();
    if (pages.length === 0) {
      // Con la caché fresca y vacía, `load()` llama a `onDone` de forma
      // síncrona: volver a escanear aquí produciría una recursión infinita.
      // Solo se escanea si la caché no es fresca y no hay una tarea en curso.
      const fresh = flashcardLoader.isFresh(
        flashcardScanPages(vault.getPages()),
        vault.getVersionView(),
        flashcardPageFilter
      );
      const needsScan = !fresh && !flashcardLoader.isLoading();
      if (needsScan) {
        runFlashcardScan({
          allowedTitles: flashcardPageFilter ?? undefined,
          onDone: () => render(),
        });
      }
      const waiting = document.createElement("div");
      waiting.className = "settings-help";
      waiting.innerText = needsScan
        ? translate("Escaneando notas… la lista aparecerá en breve.")
        : translate("Sin tarjetas");
      list.appendChild(waiting);
      updateStatus();
      return;
    }

    const validTitles = new Set(pages.map((title) => normalizeDeckTitle(title).toLowerCase()));
    for (const title of [...selectedTitles]) {
      if (!validTitles.has(normalizeDeckTitle(title).toLowerCase())) selectedTitles.delete(title);
    }

    const tree = buildDeckTree(pages, {
      cardCount: (title) => flashcardsManager.getCardCountForPage(title),
    });
    sortDeckTree(tree, compareDeckNodesByName);
    const found = searchDeckTree(tree, searchText);
    const visibleRoots = visibleDeckRoots(tree, found);
    const totalPages = Math.max(1, Math.ceil(visibleRoots.length / FLASHCARD_PAGES_PER_PAGE));
    if (currentPage > totalPages) currentPage = totalPages;
    if (currentPage < 1) currentPage = 1;

    if (pagination) pagination.hidden = totalPages <= 1;
    if (prev) prev.disabled = currentPage === 1;
    if (next) next.disabled = currentPage === totalPages;
    if (info) info.textContent = `Página ${currentPage} de ${totalPages}`;

    if (visibleRoots.length === 0) {
      const empty = document.createElement("div");
      empty.className = "settings-help";
      empty.innerText = translate("No hay mazos ni notas que coincidan con la búsqueda.");
      list.appendChild(empty);
      updateStatus();
      return;
    }

    const start = (currentPage - 1) * FLASHCARD_PAGES_PER_PAGE;
    const rows = flattenDeckRows(
      visibleRoots.slice(start, start + FLASHCARD_PAGES_PER_PAGE),
      found,
      (nodeId) => collapsedNodes.has(nodeId)
    );

    rows.forEach(({ node, depth }) => {
      const row = document.createElement("div");
      row.className = "flashcard-deck-row";
      row.style.setProperty("--deck-depth", String(depth));
      row.setAttribute("role", "treeitem");
      row.setAttribute("aria-level", String(depth + 1));
      row.title = node.path.join(DECK_SEPARATOR);

      if (node.children.length > 0) {
        const collapsed = collapsedNodes.has(node.id);
        const toggle = document.createElement("button");
        toggle.type = "button";
        toggle.className = "flashcard-deck-toggle";
        toggle.setAttribute("aria-label", collapsed ? "Expandir mazo" : "Contraer mazo");
        toggle.setAttribute("aria-expanded", String(!collapsed));
        toggle.textContent = collapsed ? "▸" : "▾";
        toggle.addEventListener("click", () => {
          if (collapsedNodes.has(node.id)) collapsedNodes.delete(node.id);
          else collapsedNodes.add(node.id);
          render();
        });
        row.appendChild(toggle);
      } else {
        const spacer = document.createElement("span");
        spacer.className = "flashcard-deck-toggle is-placeholder";
        spacer.setAttribute("aria-hidden", "true");
        row.appendChild(spacer);
      }

      const label = document.createElement("label");
      label.className = "flashcard-deck-label";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.setAttribute("aria-label", node.path.join(DECK_SEPARATOR));
      const state = getDeckSelectionState(node, (title) => selectedTitles.has(title));
      checkbox.checked = state === "checked";
      checkbox.indeterminate = state === "indeterminate";
      checkbox.addEventListener("change", () => {
        setDeckSelection(node, checkbox.checked);
        render();
      });
      const name = document.createElement("span");
      name.className = "flashcard-deck-name";
      name.textContent = node.name;
      label.append(checkbox, name);
      row.appendChild(label);

      const count = document.createElement("span");
      count.className = "flashcard-deck-count";
      const cardLabel = translate(node.totalCardCount === 1 ? "tarjeta" : "tarjetas");
      const noteLabel = translate(node.totalPageCount === 1 ? "nota" : "notas");
      count.textContent = node.totalPageCount > 1
        ? `${node.totalCardCount} ${cardLabel} · ${node.totalPageCount} ${noteLabel}`
        : `${node.totalCardCount} ${cardLabel}`;
      row.appendChild(count);
      list.appendChild(row);
    });

    updateStatus();
  };

  search?.addEventListener("input", () => {
    searchText = search.value.trim();
    currentPage = 1;
    render();
  });
  prev?.addEventListener("click", () => {
    if (currentPage > 1) {
      currentPage -= 1;
      render();
    }
  });
  next?.addEventListener("click", () => {
    currentPage += 1;
    render();
  });

  return { selectedTitles, render };
}

const fsrsClearPicker = createFlashcardScopePicker({
  listId: "fsrs-clear-picker-list",
  searchId: "fsrs-clear-search",
  paginationId: "fsrs-clear-pagination",
  prevId: "fsrs-clear-prev",
  nextId: "fsrs-clear-next",
  infoId: "fsrs-clear-page-info",
  statusId: "fsrs-clear-selection-status",
  emptyStatus: "Ninguna nota seleccionada. Marca notas o mazos para borrar sus propiedades FSRS.",
});

function renderFsrsClearPicker(): void {
  fsrsClearPicker.render();
}

const flashcardClearPicker = createFlashcardScopePicker({
  listId: "flashcard-clear-picker-list",
  searchId: "flashcard-clear-search",
  paginationId: "flashcard-clear-pagination",
  prevId: "flashcard-clear-prev",
  nextId: "flashcard-clear-next",
  infoId: "flashcard-clear-page-info",
  statusId: "flashcard-clear-selection-status",
  emptyStatus: "Ninguna nota seleccionada. Marca notas o mazos para quitar sus marcadores de flashcard.",
});

flashcardClearTargetSelect?.addEventListener("change", () => {
  const selected = flashcardClearTargetSelect.value === "selected";
  flashcardClearPickerRow.hidden = !selected;
  if (selected) flashcardClearPicker.render();
  syncCustomSelect(flashcardClearTargetSelect);
});

fsrsClearTargetSelect.addEventListener("change", () => {
  fsrsClearCardRow.hidden = fsrsClearTargetSelect.value !== "one";
  if (fsrsClearTargetSelect.value === "one") renderFsrsClearPicker();
  syncCustomSelect(fsrsClearTargetSelect);
});

btnClearFsrsProperties.addEventListener("click", async () => {
  const all = fsrsClearTargetSelect.value !== "one";
  let selectedCards: Flashcard[] | undefined;
  if (!all) {
    selectedCards = flashcardsManager.getAllCards().filter((card) =>
      fsrsClearPicker.selectedTitles.has(card.pageTitle)
    );
    if (selectedCards.length === 0) {
      fsrsClearStatus.textContent = translate(
        "No hay tarjetas detectadas en las notas seleccionadas."
      );
      return;
    }
  }
  const target = all
    ? translate("todas las tarjetas")
    : `${selectedCards?.length ?? 0} ${translate("tarjeta(s) de las notas seleccionadas")}`;
  const confirmed = await confirmAction(
    `Se borrarán las propiedades FSRS de ${target}. Las tarjetas volverán a ser nuevas; el texto no se modifica. El proceso se hace por lotes. ¿Continuar?`,
    "Borrar propiedades FSRS"
  );
  if (!confirmed) return;

  btnClearFsrsProperties.disabled = true;
  fsrsClearStatus.textContent = translate("Procesando...");
  try {
    const result = await runFlashcardMaintenance({
      action: "reset",
      parameters: flashcardsManager.getFSRSParameters(),
      resolveDeckParameters: pageDeckFSRSSettings,
      pages: vault.getPages(),
      manager: flashcardsManager,
      cards: selectedCards,
      // propagateError: el informe debe contar solo páginas realmente escritas.
      savePage: (page) => vault.savePage(page, true),
      // F6.4: reset FSRS purga del ring esas tarjetas; no toca stats.
      purgeCards: (ids) => reviewProgress.purgeCards(ids),
      onProgress: (progress) => {
        fsrsClearStatus.textContent = `${translate("Tarjetas procesadas:")} ${progress.processed}/${progress.total} · ${progress.updatedCards} ${translate("actualizadas")}`;
      },
    });
    if (result.cancelled) {
      fsrsClearStatus.textContent = translate("Recálculo cancelado.");
      return;
    }
    if (result.updatedCards > 0) {
      invalidateChasquiIndex();
      clearFlashcardDueRecheck();
      flashcardsManager.scanVault(vault.getPages(), flashcardReviewOrder);
      if (currentView === "flashcards") startFlashcardsSession();
      renderFlashcardExplorer();
    }
    fsrsClearStatus.textContent = `${translate("Propiedades FSRS borradas de")} ${result.updatedCards} ${translate("tarjeta(s).")}`;
    showToast(fsrsClearStatus.textContent);
  } catch (error) {
    console.error("No se pudieron borrar las propiedades FSRS:", error);
    fsrsClearStatus.textContent = translate("No se pudieron actualizar las propiedades de las tarjetas.");
  } finally {
    btnClearFsrsProperties.disabled = false;
  }
});

btnClearAllFlashcards.addEventListener("click", async () => {
  const bySelection = flashcardClearTargetSelect?.value === "selected";
  const selected = bySelection ? flashcardClearPicker.selectedTitles : null;
  if (bySelection && (!selected || selected.size === 0)) {
    clearAllFlashcardsStatus.textContent = translate(
      "Selecciona al menos una nota o un mazo antes de quitar los marcadores."
    );
    return;
  }
  const targetText = bySelection
    ? `${selected?.size ?? 0} ${translate("notas seleccionadas")}`
    : translate("todas las notas del vault");
  const confirmed = await confirmAction(
    `Se quitarán los marcadores de flashcards de ${targetText} (#card, resaltados ==…==, cloze, separadores :: y datos de repaso). El contenido y la jerarquía de los bullets se conservarán. ¿Continuar?`,
    "Eliminar flashcards"
  );
  if (!confirmed) return;

  const pages = vault.getPages().filter(
    (page) => !selected || selected.has(page.title)
  );
  let removed = 0;
  pages.forEach((page) => {
    getAllBlocksFlat(page.blocks).forEach((block) => {
      if (!isFlashcardBlockContent(block.content)) return;
      const next = removeFlashcardMarkers(block.content);
      if (next === block.content) return;
      block.content = next;
      removed += 1;
    });
  });

  if (removed === 0) {
    clearAllFlashcardsStatus.textContent = bySelection
      ? "No se encontraron flashcards en las notas seleccionadas."
      : "No se encontraron flashcards en el vault.";
    showToast(clearAllFlashcardsStatus.textContent);
    return;
  }

  btnClearAllFlashcards.disabled = true;
  clearAllFlashcardsStatus.textContent = "Guardando notas…";
  try {
    await Promise.all(pages.map((page) => vault.savePage(page)));
    if (currentPage) {
      currentPage = vault.getPageByTitle(currentPage.title) || currentPage;
      renderEditor();
    }
    flashcardLoader.invalidate();
    renderSidebar();
    if (flashcardExplorerActive) {
      renderFlashcardExplorer();
    } else if (currentView === "flashcards") {
      // invalidate() no notifica al manager: la sesión ya abierta seguía con
      // las tarjetas borradas y permitía calificarlas sin guardar nada.
      startFlashcardsSession();
    }
    clearAllFlashcardsStatus.textContent = `Se quitaron los marcadores de ${removed} flashcard(s).`;
    showToast(`Flashcards eliminadas: ${removed}.`);
  } catch (error) {
    console.error("No se pudieron guardar las notas tras eliminar las flashcards:", error);
    clearAllFlashcardsStatus.textContent = "No se pudieron guardar todos los cambios.";
    showToast("No se pudieron guardar todos los cambios. Revisa la consola.");
  } finally {
    btnClearAllFlashcards.disabled = false;
  }
});

btnReloadApp.addEventListener("click", async () => {
  const confirmed = await confirmAction(
    "La interfaz se recargará. Las notas guardadas no se modificarán.",
    "Recargar"
  );
  if (!confirmed) return;

  window.location.reload();
});

/* ==================== ACTUALIZACIONES ==================== */
let updateSettingsReady = false;

function renderUpdateState(state: UpdateState): void {
  if (!updateCurrentVersion || !updateAvailableRow || !updateNewVersion || !btnCheckUpdates ||
      !btnInstallUpdate || !updateProgressWrap || !updateProgress || !updateProgressLabel ||
      !updateStatus || !updateNotesWrap || !updateNotes) {
    return;
  }

  updateCurrentVersion.textContent = state.currentVersion || "—";
  updateAvailableRow.hidden = !state.newVersion;
  updateNewVersion.textContent = state.newVersion ?? "—";

  const busy = state.status === "checking" || state.status === "downloading";
  btnCheckUpdates.disabled = busy;
  btnCheckUpdates.textContent = state.status === "checking" ? "Buscando…" : "Buscar actualizaciones";
  btnInstallUpdate.hidden = state.status !== "available";
  btnInstallUpdate.disabled = busy;
  btnInstallUpdate.textContent =
    getUpdatePlatform() === "android" ? "Descargar APK" : "Descargar e instalar";

  updateStatus.textContent = state.message ?? "";
  updateStatus.dataset.status = state.status;

  const showProgress =
    state.status === "downloading" || (state.status === "ready" && state.progress !== null);
  updateProgressWrap.hidden = !showProgress;
  if (showProgress) {
    if (state.progress === null) updateProgress.removeAttribute("value");
    else updateProgress.value = state.progress;
    const percent = state.progress === null ? "" : ` · ${Math.round(state.progress * 100)} %`;
    updateProgressLabel.textContent =
      state.totalBytes > 0
        ? `${formatBytes(state.receivedBytes)} / ${formatBytes(state.totalBytes)}${percent}`
        : `${formatBytes(state.receivedBytes)}${percent}`;
  }

  updateNotesWrap.hidden = !state.notes;
  updateNotes.textContent = state.notes;
}

async function initUpdateSettings(): Promise<void> {
  if (updateSettingsReady || !updateSettingsSection) return;
  updateSettingsReady = true;

  void getCurrentVersion().then((version) => {
    if (updateCurrentVersion && version) updateCurrentVersion.textContent = version;
  });

  await detectInstallKind();

  // En Android se descarga el APK y el backend lo guarda en
  // Descargas/SinNotas; la instalación es manual. Esto también cubre el
  // editor completo abierto desde la APK.

  // Snap, Flatpak y MSIX se actualizan desde la tienda. El actualizador de
  // Tauri no puede reemplazar esos paquetes (son de solo lectura y no usa la
  // tienda), así que se ocultan los botones en vez de ofrecer una acción que
  // fallaría.
  if (getUpdatePlatform() === "store") {
    if (updateAvailableRow) updateAvailableRow.hidden = true;
    if (updateProgressWrap) updateProgressWrap.hidden = true;
    if (updateNotesWrap) updateNotesWrap.hidden = true;
    if (btnCheckUpdates) btnCheckUpdates.hidden = true;
    if (btnInstallUpdate) btnInstallUpdate.hidden = true;
    const message = getStoreUpdateMessage();
    if (updateSettingsHelp) updateSettingsHelp.textContent = message;
    if (updateStatus) updateStatus.textContent = message;
    return;
  }

  if (getUpdatePlatform() === "unsupported") {
    updateSettingsSection.hidden = true;
    return;
  }

  subscribeUpdateState(renderUpdateState);
  btnCheckUpdates?.addEventListener("click", () => {
    void checkForUpdates();
  });
  btnInstallUpdate?.addEventListener("click", () => {
    void installAvailableUpdate();
  });
}

btnThemeSwitch.addEventListener("click", () => {
  const isLight = document.documentElement.getAttribute("data-theme") === "light";
  setTheme(!isLight);
});

settingsDropdownMenu.querySelectorAll<HTMLButtonElement>("[data-accent-option]").forEach((button) => {
  button.addEventListener("click", () => {
    const accent = button.dataset.accentOption;
    if (accent && accentColors.includes(accent as AccentColor)) setAccent(accent as AccentColor);
  });
});

pageWidthSlider.addEventListener("input", () => {
  setPageWidth(Number(pageWidthSlider.value));
});

settingsDropdownMenu.querySelectorAll<HTMLButtonElement>(".font-option-btn[data-font]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const font = btn.dataset.font as TypographyType;
    if (font) setFont(font);
  });
});

let settingsOverlayCloseTimer: number | null = null;

function openSettingsOverlay(): void {
  if (settingsOverlayCloseTimer !== null) {
    window.clearTimeout(settingsOverlayCloseTimer);
    settingsOverlayCloseTimer = null;
  }
  settingsOverlay.classList.remove("is-overlay-closing");
  settingsDropdownMenu.classList.remove("is-opening");
  mountOverlay(settingsOverlay);
  replayAnimation(settingsOverlay, "is-overlay-opening");
  replayAnimation(settingsDropdownMenu, "is-opening");

  const activeTab = settingsDropdownMenu
    .querySelector<HTMLButtonElement>("[data-settings-tab].active")
    ?.dataset.settingsTab;
  if (activeTab === "flashcards") {
    renderFlashcardPagesFilter(true);
    renderPageScopeList();
    settingsSplash.show();
    void refreshFlashcardDecksFromVault(false)
      .catch((error: unknown) => console.error("No se pudieron refrescar los mazos:", error))
      .finally(() => settingsSplash.hide());
  }
  // El overlay se desmonta del DOM al cerrarse: hay que repoblar la lista al
  // volver a abrirlo, aunque la pestaña ya estuviera seleccionada.
  if (activeTab === "focus") renderFocusStatistics();
  if (activeTab === "shortcuts") renderShortcutSettings();
  if (activeTab === "appearance") ensureSystemFontsLoaded();
  if (activeTab === "graph") syncGraphSettingsUi();
}

function closeSettingsOverlay(): void {
  settingsSplash.hide();
  if (
    !settingsOverlay.isConnected ||
    settingsOverlay.hidden ||
    settingsOverlayCloseTimer !== null
  ) {
    return;
  }
  settingsOverlay.classList.remove("is-overlay-opening");
  settingsDropdownMenu.classList.remove("is-opening");
  settingsOverlay.classList.add("is-overlay-closing");

  const finish = () => {
    settingsOverlayCloseTimer = null;
    settingsOverlay.classList.remove("is-overlay-closing");
    unmountOverlay(settingsOverlay);
  };
  const delay = motionDuration(OVERLAY_CLOSE_MS);
  if (delay === 0) {
    finish();
    return;
  }
  settingsOverlayCloseTimer = window.setTimeout(finish, delay);
}

btnSettingsToggle.addEventListener("click", (e) => {
  e.stopPropagation();
  const isOpen =
    settingsOverlay.isConnected && !settingsOverlay.classList.contains("is-overlay-closing");
  if (isOpen) closeSettingsOverlay();
  else openSettingsOverlay();
});

btnCloseSettings.addEventListener("click", (event) => {
  event.preventDefault();
  event.stopPropagation();
  closeSettingsOverlay();
});
settingsOverlay.addEventListener("click", (event) => {
  if (event.target === settingsOverlay) closeSettingsOverlay();
});

function closeHistoryModal(): void {
  historyModalOverlay.classList.remove("visible");
  unmountOverlay(historyModalOverlay);
}

function closeAllModalOverlays(): void {
  closeSettingsOverlay();
  closeHistoryModal();
  closeConceptMap();
  closeShortcutsModal();
  closeAppDialog();
  closeCardEditor();
  if (!imageOcclusionOverlay.hidden) closeImageOcclusionEditor();
  hideAllContextMenus();
}

historyModalOverlay.addEventListener("click", (event) => {
  if (event.target === historyModalOverlay) closeHistoryModal();
});

/* ==================== CONCEPT MAP ==================== */
let conceptMapHoverHideTimer: number | null = null;

function cancelConceptMapDetailHide(): void {
  if (conceptMapHoverHideTimer !== null) {
    window.clearTimeout(conceptMapHoverHideTimer);
    conceptMapHoverHideTimer = null;
  }
}

/** Oculta el detalle con una pequeña tolerancia para poder mover el ratón al panel. */
function scheduleConceptMapDetailHide(): void {
  cancelConceptMapDetailHide();
  conceptMapHoverHideTimer = window.setTimeout(() => {
    conceptMapHoverHideTimer = null;
    if (conceptMapNodeDetail) conceptMapNodeDetail.hidden = true;
    requestAnimationFrame(() => conceptMapView.refresh());
  }, 350);
}

function openConceptMap(): void {
  conceptMapTitle.innerText = currentPage.title;
  conceptMapSubtitle.innerText = "Haz clic en los nodos para explorar sus ramas";
  conceptMapView.onNodeClick = (nodeId, fullContent, block) => {
    cancelConceptMapDetailHide();
    showConceptMapNodeDetail(nodeId, fullContent, block);
  };
  conceptMapView.onNodeExpand = () => {
    cancelConceptMapDetailHide();
    if (conceptMapNodeDetail) conceptMapNodeDetail.hidden = true;
  };
  conceptMapView.onNodeHover = undefined;
  if (conceptMapNodeDetail) conceptMapNodeDetail.hidden = true;
  mountOverlay(conceptMapOverlay);
  conceptMapOverlay.classList.add("visible");
  requestAnimationFrame(() => conceptMapView.setPage(currentPage));
}

/** Muestra el contenido completo del bloque pulsado en el mapa conceptual. */
function showConceptMapNodeDetail(_nodeId: string, fullContent: string, block?: BlockNode): void {
  if (!conceptMapNodeDetail || !conceptMapNodeDetailBody) return;
  if (conceptMapNodeDetailTitle) {
    conceptMapNodeDetailTitle.textContent = block?.type === "image"
      ? "Imagen"
      : "Contenido del bullet";
  }
  const text = block?.type === "image"
    ? block.imageAlt?.trim() || "Imagen sin descripción"
    : stripCardTag(stripSystemProperties(block?.content || fullContent || "")).trim();
  conceptMapNodeDetailBody.textContent = text || "(Sin contenido de texto)";
  conceptMapNodeDetail.hidden = false;
  requestAnimationFrame(() => conceptMapView.refresh());
}

function closeConceptMap(): void {
  cancelConceptMapDetailHide();
  conceptMapOverlay.classList.remove("visible");
  unmountOverlay(conceptMapOverlay);
  if (conceptMapNodeDetail) conceptMapNodeDetail.hidden = true;
}

conceptMapNodeDetail?.addEventListener("mouseenter", cancelConceptMapDetailHide);
conceptMapNodeDetail?.addEventListener("mouseleave", scheduleConceptMapDetailHide);

btnConceptMap.addEventListener("click", openConceptMap);
btnCloseConceptMap.addEventListener("click", closeConceptMap);
btnConceptMapZoomIn.addEventListener("click", () => conceptMapView.zoomIn());
btnConceptMapZoomOut.addEventListener("click", () => conceptMapView.zoomOut());
btnConceptMapReset.addEventListener("click", () => conceptMapView.fit());
btnCloseConceptMapNode?.addEventListener("click", () => {
  if (conceptMapNodeDetail) conceptMapNodeDetail.hidden = true;
  requestAnimationFrame(() => conceptMapView.refresh());
});
conceptMapOverlay.addEventListener("click", (event) => {
  if (event.target === conceptMapOverlay) closeConceptMap();
});

function openShortcutsModal(): void {
  if (hasMountedModalExcept(shortcutsModalOverlay)) return;
  refreshShortcutModalBindings();
  mountOverlay(shortcutsModalOverlay);
  btnCloseShortcuts?.focus();
}

function closeShortcutsModal(): void {
  unmountOverlay(shortcutsModalOverlay);
}

function toggleShortcutsModal(): void {
  if (shortcutsModalOverlay.isConnected) {
    closeShortcutsModal();
  } else {
    openShortcutsModal();
  }
}

btnShortcuts?.addEventListener("click", () => {
  toggleShortcutsModal();
});
btnCloseShortcuts?.addEventListener("click", () => {
  closeShortcutsModal();
});
shortcutsModalOverlay.addEventListener("click", (event) => {
  if (event.target === shortcutsModalOverlay) closeShortcutsModal();
});


let pageExportCloseTimer: number | null = null;

function setPageExportMenuOpen(open: boolean): void {
  if (open) {
    if (pageExportCloseTimer !== null) {
      window.clearTimeout(pageExportCloseTimer);
      pageExportCloseTimer = null;
    }
    pageExportDropdown.classList.remove("is-menu-closing");
    pageExportDropdown.hidden = false;
    if (btnOpenCurrentWithApp) btnOpenCurrentWithApp.hidden = !isTauri();
    pageExportToggle.setAttribute("aria-expanded", "true");
    replayAnimation(pageExportDropdown, "is-menu-opening");
    return;
  }

  if (pageExportDropdown.hidden || pageExportCloseTimer !== null) return;
  pageExportDropdown.classList.remove("is-menu-opening");
  pageExportDropdown.classList.add("is-menu-closing");
  pageExportToggle.setAttribute("aria-expanded", "false");

  const finish = () => {
    pageExportCloseTimer = null;
    pageExportDropdown.classList.remove("is-menu-closing");
    pageExportDropdown.hidden = true;
  };
  const delay = motionDuration(MENU_CLOSE_MS);
  if (delay === 0) {
    finish();
    return;
  }
  pageExportCloseTimer = window.setTimeout(finish, delay);
}

pageExportToggle.addEventListener("click", (event) => {
  event.stopPropagation();
  const isOpen = !pageExportDropdown.hidden && pageExportCloseTimer === null;
  setPageExportMenuOpen(!isOpen);
});


pageExportDropdown.addEventListener("click", (event) => event.stopPropagation());
window.addEventListener("click", (event) => {
  if (!(event.target instanceof Node) || !pageExportDropdown.contains(event.target)) {
    setPageExportMenuOpen(false);
  }
});

/**
 * Exporta una nota como texto plano: diálogo nativo en Tauri y descarga en web.
 * La usan el menú «Exportar» del editor y la columna Acciones de Todas las páginas.
 */
async function exportPageAsPlainText(page: PageData): Promise<void> {
  const fileName = `${page.title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_") || "pagina"}.txt`;
  const contents = serializePageAsPlainText(page);
  if (isTauri()) {
    const savedPath = await invoke<string | null>("export_page_text", { contents, fileName });
    if (!savedPath) return;
    showToast("Página exportada como texto plano.");
    return;
  }
  const url = URL.createObjectURL(new Blob([contents], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(`Página exportada como ${fileName}.`);
}

document.getElementById("btn-export-current-text")?.addEventListener("click", async () => {
  setPageExportMenuOpen(false);
  try {
    await exportPageAsPlainText(currentPage);
  } catch (error) {
    console.error("No se pudo exportar la página como texto plano:", error);
    showToast("No se pudo exportar la página. Revisa la consola para más detalles.");
  }
});

btnOpenCurrentWithApp?.addEventListener("click", async () => {
  setPageExportMenuOpen(false);
  if (!isTauri()) return;
  const page = vault.getPages().find((item) => item.id === currentPage.id);
  if (!page) return;
  try {
    await vault.flushPendingSaves();
    await invoke("open_note_with_default_app", { filePath: page.path });
  } catch (error) {
    console.error("No se pudo abrir la nota con la aplicación predeterminada:", error);
    showToast("No se pudo abrir la nota con la aplicación predeterminada.");
  }
});

/**
 * Abre un enlace externo en el navegador del sistema. En Tauri se usa el
 * plugin opener; en la web se dispara un ancla `target="_blank"` para no
 * depender de `window.open`, que el bloqueador de ventanas suele bloquear.
 */
function openExternalAnchor(link: HTMLAnchorElement, errorMessage: string): void {
  const href = link.href;
  if (!isTauri()) {
    const anchor = document.createElement("a");
    anchor.href = href;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    return;
  }
  void openUrl(href).catch((error: unknown) => {
    console.error(errorMessage, error);
    showToast(errorMessage);
  });
}

const usageDocsLink = document.getElementById("btn-usage-docs") as HTMLAnchorElement | null;
const USAGE_DOCS_URL_ES =
  "https://github.com/wulflo/SinNotas/blob/master/docs/GUIA-DE-USO.md";
const USAGE_DOCS_URL_EN =
  "https://github.com/wulflo/SinNotas/blob/master/docs/USER-GUIDE.md";

/** La guía enlazada sigue el idioma de la interfaz (inglés para zh). */
function syncUsageDocsLink(): void {
  if (!usageDocsLink) return;
  usageDocsLink.href = currentLanguage() === "es" ? USAGE_DOCS_URL_ES : USAGE_DOCS_URL_EN;
}

syncUsageDocsLink();
onLanguageChange(syncUsageDocsLink);
usageDocsLink?.addEventListener("click", (event) => {
  event.preventDefault();
  openExternalAnchor(usageDocsLink, "No se pudo abrir la guía de uso en el navegador.");
});

/* ==================== SIDEBAR COLLAPSE / EXPAND ==================== */
const SIDEBAR_RAIL_WIDTH = 56;
const SIDEBAR_MIN_WIDTH = 300;
const SIDEBAR_MAX_WIDTH = 480;
let sidebarResizeActive = false;

function setSidebarWidth(width: number, persist = false): void {
  const maximum = Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, window.innerWidth * 0.5));
  const bounded = Math.round(Math.min(maximum, Math.max(SIDEBAR_MIN_WIDTH, width)));
  document.documentElement.style.setProperty("--ls-sidebar-width", `${bounded}px`);
  sidebarResizer.setAttribute("aria-valuenow", String(bounded));
  sidebarResizer.setAttribute("aria-valuemax", String(maximum));
  if (persist) {
    localStorage.setItem("sinnotas-sidebar-width", String(bounded - SIDEBAR_RAIL_WIDTH));
  }
}

const storedSidebarWidth = Number(localStorage.getItem("sinnotas-sidebar-width"));
if (Number.isFinite(storedSidebarWidth) && storedSidebarWidth > 0) {
  setSidebarWidth(storedSidebarWidth + SIDEBAR_RAIL_WIDTH);
}

sidebarResizer.addEventListener("pointerdown", (event) => {
  if (event.button !== 0 || sidebarLeft.classList.contains("is-collapsed")) return;
  event.preventDefault();
  sidebarResizeActive = true;
  document.body.classList.add("sidebar-resizing");
  sidebarResizer.setPointerCapture(event.pointerId);
  setSidebarWidth(event.clientX);
});

sidebarResizer.addEventListener("pointermove", (event) => {
  if (sidebarResizeActive) setSidebarWidth(event.clientX);
});

function finishSidebarResize(event: PointerEvent): void {
  if (!sidebarResizeActive) return;
  sidebarResizeActive = false;
  document.body.classList.remove("sidebar-resizing");
  const width = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--ls-sidebar-width"));
  setSidebarWidth(width, true);
  if (sidebarResizer.hasPointerCapture(event.pointerId)) sidebarResizer.releasePointerCapture(event.pointerId);
}

sidebarResizer.addEventListener("pointerup", finishSidebarResize);
sidebarResizer.addEventListener("pointercancel", finishSidebarResize);
sidebarResizer.addEventListener("keydown", (event) => {
  const current = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--ls-sidebar-width"));
  const step = event.shiftKey ? 40 : 10;
  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    event.preventDefault();
    setSidebarWidth(current + (event.key === "ArrowRight" ? step : -step), true);
  } else if (event.key === "Home" || event.key === "End") {
    event.preventDefault();
    setSidebarWidth(event.key === "Home" ? SIDEBAR_MIN_WIDTH : SIDEBAR_MAX_WIDTH, true);
  }
});

function initSidebarState() {
  if (document.body.classList.contains("mobile-full-editor")) {
    sidebarLeft.classList.remove("is-collapsed", "mobile-open");
    setSidebarToggleActive(false);
    return;
  }
  const collapsed = localStorage.getItem("sinnotas-sidebar-collapsed") === "true";
  if (collapsed) {
    sidebarLeft.classList.add("is-collapsed");
    setSidebarToggleActive(false);
  } else {
    sidebarLeft.classList.remove("is-collapsed");
    setSidebarToggleActive(true);
  }
}

function setSidebarToggleActive(active: boolean): void {
  btnToggleSidebar.classList.toggle("active", active);
  btnToggleSidebarCorner.classList.toggle("active", active);
}

function toggleSidebar() {
  if (document.body.classList.contains("mobile-full-editor")) {
    sidebarLeft.classList.remove("is-collapsed");
    const isOpen = sidebarLeft.classList.toggle("mobile-open");
    setSidebarToggleActive(isOpen);
    return;
  }
  const isCurrentlyCollapsed = sidebarLeft.classList.contains("is-collapsed");
  if (isCurrentlyCollapsed) {
    sidebarLeft.classList.remove("is-collapsed");
    setSidebarToggleActive(true);
    localStorage.setItem("sinnotas-sidebar-collapsed", "false");
  } else {
    sidebarLeft.classList.add("is-collapsed");
    setSidebarToggleActive(false);
    localStorage.setItem("sinnotas-sidebar-collapsed", "true");
  }
  repaintMainSurface();
}

btnToggleSidebar.addEventListener("click", toggleSidebar);
btnToggleSidebarCorner.addEventListener("click", toggleSidebar);

function closeMobileSidebar(): void {
  sidebarLeft.classList.remove("mobile-open");
  setSidebarToggleActive(false);
}

document.addEventListener("keydown", (event) => {
  if (matchesShortcut(event, "escape") && sidebarLeft.classList.contains("mobile-open")) {
    closeMobileSidebar();
  }
});

document.addEventListener("pointerdown", (event) => {
  if (!sidebarLeft.classList.contains("mobile-open")) return;
  const target = event.target as Node;
  if (
    sidebarLeft.contains(target) ||
    btnToggleSidebar.contains(target) ||
    btnToggleSidebarCorner.contains(target)
  ) return;
  closeMobileSidebar();
});

/* ==================== NAVIGATION & VIEWS ==================== */
function switchView(view: ViewType) {
  // Antes de cambiar de vista/nota, persistir las ediciones de texto pendientes.
  void vault.flushPendingSaves();
  if (view !== "flashcards") setFlashcardFocusMode(false);
  if (view !== "flashcards") clearFlashcardDueRecheck();
  if (view !== "editor") closeNoteFind(false);
  if (view !== "graph") closeGraphPreview();

  // El lector PDF puede compartir pantalla con el editor. La preferencia se
  // conserva aunque el usuario visite otras vistas; solo se aplica al volver
  // al PDF o al editor.
  const splitActive =
    pdfEditorSplitPreferred() && (view === "pdf" || view === "editor");
  document.body.classList.toggle("pdf-editor-split-active", splitActive);
  applyPdfEditorSplitRatio();
  updatePdfEditorSplitButton();
  currentView = view;

  // El editor (y el PDF cuando comparte pantalla) mantienen una nota abierta.
  // En el resto de vistas limpiamos el breadcrumb y ocultamos las acciones de
  // página para no arrastrar la última nota visitada.
  const hasOpenPage = view === "editor" || (view === "pdf" && splitActive);
  if (!hasOpenPage) setHeadbarTitle("");
  document.body.classList.toggle("no-active-page", !hasOpenPage);
  document.body.classList.toggle("editor-view-active", hasOpenPage);

  const navItems = [navEditor, navJournals, navFlashcards, navGraph, navKanban, navAllPages, navBibliography, navPdf, navProductivity];
  navItems.forEach((item) => item.classList.remove("active"));

  const panels = [viewEditor, viewJournals, viewFlashcards, viewGraph, viewKanban, viewAllPages, viewBibliography, viewPdf, viewProductivity];
  panels.forEach((p) => p.classList.remove("active-view"));

  if (view === "editor") {
    navEditor.classList.add("active");
    viewEditor.classList.add("active-view");
    graphView?.stopSimulation();
    // Registrar la apertura antes de pintar: así openPage, loadPage, atrás,
    // adelante y el botón Editor quedan cubiertos, y el renderSidebar() del
    // final de switchView ya ve la lista actualizada.
    touchRecentPage(currentPage);
    renderEditor();
    if (splitActive) {
      viewPdf.classList.add("active-view");
      navPdf.classList.add("active");
      void pdfView.onActivate();
    }
  } else if (view === "journals") {
    navJournals.classList.add("active");
    viewJournals.classList.add("active-view");
    graphView?.stopSimulation();
    renderJournalsView();
  } else if (view === "flashcards") {
    navFlashcards.classList.add("active");
    viewFlashcards.classList.add("active-view");
    graphView?.stopSimulation();
    startFlashcardsSession();
    // Refresca mazos por si otro equipo los cambió desde el último arranque.
    void refreshFlashcardDecksFromVault(false)
      .catch((error: unknown) => console.error("No se pudieron refrescar los mazos:", error));
    // Si otro dispositivo repasó tarjetas mientras esta vista estaba cerrada,
    // los cambios se cargan al entrar (sin interrumpir el editor).
    void synchronizeVaultFromDisk({ notify: false }).then((changed) => {
      if (!changed) updateReviewHistoryButtons();
    });
  } else if (view === "graph") {
    navGraph.classList.add("active");
    viewGraph.classList.add("active-view");
    renderGraphView();
  } else if (view === "kanban") {
    navKanban.classList.add("active");
    viewKanban.classList.add("active-view");
    graphView?.stopSimulation();
    renderKanbanBoard();
  } else if (view === "all-pages") {
    navAllPages.classList.add("active");
    viewAllPages.classList.add("active-view");
    graphView?.stopSimulation();
    renderAllPagesView();
  } else if (view === "bibliography") {
    navBibliography.classList.add("active");
    viewBibliography.classList.add("active-view");
    graphView?.stopSimulation();
    bibliographyView.onActivate();
  } else if (view === "pdf") {
    navPdf.classList.add("active");
    viewPdf.classList.add("active-view");
    graphView?.stopSimulation();
    if (splitActive) {
      viewEditor.classList.add("active-view");
      navEditor.classList.add("active");
      setHeadbarTitle(currentPage.title);
    }
    void pdfView.onActivate();
  } else if (view === "productivity") {
    navProductivity.classList.add("active");
    viewProductivity.classList.add("active-view");
    graphView?.stopSimulation();
    renderPomodoro();
    renderFlashcardHeatmap();
  }

  renderSidebar();
  recordNavigationHistory();
  noteScrollNav?.refresh();
}

navEditor.addEventListener("click", () => switchView("editor"));
navJournals.addEventListener("click", () => switchView("journals"));
navFlashcards.addEventListener("click", () => switchView("flashcards"));
navGraph.addEventListener("click", () => switchView("graph"));
navKanban.addEventListener("click", () => switchView("kanban"));
navAllPages.addEventListener("click", () => {
  resetAllPagesPage();
  switchView("all-pages");
});
navBibliography.addEventListener("click", () => switchView("bibliography"));
navPdf.addEventListener("click", () => switchView("pdf"));
navProductivity.addEventListener("click", () => switchView("productivity"));

/* ==================== PDF + EDITOR EN PARALELO ==================== */
const PDF_EDITOR_SPLIT_KEY = "sinnotas-pdf-editor-split";

function pdfEditorSplitPreferred(): boolean {
  try {
    return localStorage.getItem(PDF_EDITOR_SPLIT_KEY) === "true";
  } catch {
    return false;
  }
}

function pdfEditorSplitVisible(): boolean {
  return document.body.classList.contains("pdf-editor-split-active");
}

const PDF_EDITOR_SPLIT_RATIO_KEY = "sinnotas-pdf-editor-split-ratio";
const PDF_EDITOR_SPLIT_DEFAULT_RATIO = 50;
const PDF_EDITOR_SPLIT_MIN_PDF_PX = 280;
const PDF_EDITOR_SPLIT_MIN_EDITOR_PX = 300;
const PDF_EDITOR_SPLIT_DIVIDER_PX = 8;

const mainContainerEl = document.querySelector<HTMLElement>(".main-container");
const pdfEditorResizer = document.getElementById("pdf-editor-resizer");

let mainSurfaceRepaintFrame: number | null = null;
let mainSurfaceRepaintTimer: number | null = null;

/**
 * WebKitGTK conserva a veces mosaicos con el ancho anterior al colapsar la
 * sidebar o el panel de productividad, y deja zonas del fondo sin repintar.
 * Promover la superficie principal a una capa durante un frame obliga a
 * pintarla completa con su tamaño nuevo; después se retira para no dejar
 * capas permanentes ni alterar el posicionamiento de diálogos.
 */
function pulseMainSurface(): void {
  if (!mainContainerEl) return;
  mainContainerEl.style.willChange = "transform";
  mainContainerEl.style.transform = "translateZ(0)";
  void mainContainerEl.offsetWidth;
  mainSurfaceRepaintFrame = window.requestAnimationFrame(() => {
    mainContainerEl.style.removeProperty("transform");
    mainSurfaceRepaintFrame = window.requestAnimationFrame(() => {
      mainContainerEl.style.removeProperty("will-change");
      mainSurfaceRepaintFrame = null;
    });
  });
}

function repaintMainSurface(): void {
  if (!mainContainerEl) return;
  if (mainSurfaceRepaintFrame !== null) {
    window.cancelAnimationFrame(mainSurfaceRepaintFrame);
    mainSurfaceRepaintFrame = null;
  }
  if (mainSurfaceRepaintTimer !== null) {
    window.clearTimeout(mainSurfaceRepaintTimer);
  }
  pulseMainSurface();
  // La sidebar anima `margin-left` durante 250 ms: un segundo pulso al
  // terminar evita que WebKitGTK conserve mosaicos del ancho intermedio.
  mainSurfaceRepaintTimer = window.setTimeout(() => {
    mainSurfaceRepaintTimer = null;
    pulseMainSurface();
  }, 320);
}

let pdfEditorSplitRatio = readPdfEditorSplitRatio();

function readPdfEditorSplitRatio(): number {
  try {
    const raw = localStorage.getItem(PDF_EDITOR_SPLIT_RATIO_KEY);
    if (raw === null) return PDF_EDITOR_SPLIT_DEFAULT_RATIO;
    const value = Number.parseFloat(raw);
    if (!Number.isFinite(value)) return PDF_EDITOR_SPLIT_DEFAULT_RATIO;
    return Math.min(100, Math.max(0, value));
  } catch {
    return PDF_EDITOR_SPLIT_DEFAULT_RATIO;
  }
}

function persistPdfEditorSplitRatio(): void {
  try {
    localStorage.setItem(PDF_EDITOR_SPLIT_RATIO_KEY, String(pdfEditorSplitRatio));
  } catch {
    // La preferencia solo afecta a la sesión si localStorage no está disponible.
  }
}

/**
 * Límites relativos para que ninguno de los dos paneles quede inservible.
 * En ventanas estrechas los porcentajes se relajan, pero nunca se permite
 * que el divisor cruce al panel contrario.
 */
function pdfEditorSplitBounds(): { min: number; max: number } {
  const width = mainContainerEl?.clientWidth ?? window.innerWidth;
  if (!Number.isFinite(width) || width <= 0) return { min: 30, max: 70 };
  const min = Math.min(45, Math.max(20, (PDF_EDITOR_SPLIT_MIN_PDF_PX / width) * 100));
  const max = Math.max(
    55,
    Math.min(
      80,
      ((width - PDF_EDITOR_SPLIT_DIVIDER_PX - PDF_EDITOR_SPLIT_MIN_EDITOR_PX) / width) * 100
    )
  );
  return max > min ? { min, max } : { min: 30, max: 70 };
}

function applyPdfEditorSplitRatio(): void {
  const bounds = pdfEditorSplitBounds();
  const effective = Math.min(bounds.max, Math.max(bounds.min, pdfEditorSplitRatio));
  mainContainerEl?.style.setProperty("--pdf-editor-split-left", `${effective}%`);
  if (!pdfEditorResizer) return;
  pdfEditorResizer.setAttribute("aria-valuemin", String(Math.round(bounds.min)));
  pdfEditorResizer.setAttribute("aria-valuemax", String(Math.round(bounds.max)));
  pdfEditorResizer.setAttribute("aria-valuenow", String(Math.round(effective)));
  pdfEditorResizer.setAttribute(
    "aria-valuetext",
    `${Math.round(effective)} % para el documento, ${Math.round(100 - effective)} % para el editor`
  );
}

function setPdfEditorSplitRatio(value: number, persist: boolean): void {
  const bounds = pdfEditorSplitBounds();
  if (!Number.isFinite(value)) return;
  pdfEditorSplitRatio = Math.min(bounds.max, Math.max(bounds.min, value));
  applyPdfEditorSplitRatio();
  if (persist) persistPdfEditorSplitRatio();
}

function updatePdfEditorSplitButton(): void {
  if (!btnPdfToggleEditor) return;
  const active = pdfEditorSplitVisible();
  const label = translate(active ? "Ocultar editor" : "Editor al lado");
  const description = translate(
    active ? "Ocultar el editor lateral" : "Mostrar el editor al lado"
  );
  btnPdfToggleEditor.setAttribute("aria-pressed", String(active));
  btnPdfToggleEditor.classList.toggle("active", active);
  btnPdfToggleEditor.textContent = label;
  btnPdfToggleEditor.title = description;
  btnPdfToggleEditor.setAttribute("aria-label", description);
}

function applyPdfEditorSplit(active: boolean): void {
  applyPdfEditorSplitRatio();
  if (active) {
    // El panel de notas de referencia y el PDF comparten el mismo costado y
    // no deben intentar ocupar el ancho del editor a la vez.
    if (document.body.classList.contains("editor-split-active")) {
      closeReferencePane();
    }
    document.body.classList.add("pdf-editor-split-active");
    viewEditor.classList.add("active-view");
    viewPdf.classList.add("active-view");
    navEditor.classList.add("active");
    navPdf.classList.add("active");
    document.body.classList.remove("no-active-page");
    setHeadbarTitle(currentPage.title);
  } else {
    document.body.classList.remove("pdf-editor-split-active");
    if (currentView === "pdf") {
      viewEditor.classList.remove("active-view");
      navEditor.classList.remove("active");
      document.body.classList.add("no-active-page");
      setHeadbarTitle("");
    } else if (currentView === "editor") {
      viewPdf.classList.remove("active-view");
      navPdf.classList.remove("active");
    }
  }
  updatePdfEditorSplitButton();
  noteScrollNav?.refresh();
}

function setPdfEditorSplitPreference(active: boolean): void {
  try {
    localStorage.setItem(PDF_EDITOR_SPLIT_KEY, String(active));
  } catch {
    // La preferencia solo afecta a la sesión si localStorage no está disponible.
  }
  applyPdfEditorSplit(active);
}

pdfEditorResizer?.addEventListener("pointerdown", (event) => {
  if (!pdfEditorSplitVisible() || event.button !== 0) return;
  event.preventDefault();
  const resizer = event.currentTarget as HTMLElement;
  resizer.setPointerCapture(event.pointerId);
  resizer.classList.add("is-resizing");
  document.body.classList.add("pdf-editor-resizing");

  const onMove = (moveEvent: PointerEvent): void => {
    const rect = mainContainerEl?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const ratio =
      ((moveEvent.clientX - rect.left - PDF_EDITOR_SPLIT_DIVIDER_PX / 2) / rect.width) * 100;
    setPdfEditorSplitRatio(ratio, false);
  };

  const finish = (): void => {
    resizer.classList.remove("is-resizing");
    document.body.classList.remove("pdf-editor-resizing");
    resizer.removeEventListener("pointermove", onMove);
    resizer.removeEventListener("pointerup", finish);
    resizer.removeEventListener("pointercancel", finish);
    if (resizer.hasPointerCapture(event.pointerId)) {
      resizer.releasePointerCapture(event.pointerId);
    }
    persistPdfEditorSplitRatio();
  };

  resizer.addEventListener("pointermove", onMove);
  resizer.addEventListener("pointerup", finish);
  resizer.addEventListener("pointercancel", finish);
});

pdfEditorResizer?.addEventListener("dblclick", (event) => {
  event.preventDefault();
  setPdfEditorSplitRatio(PDF_EDITOR_SPLIT_DEFAULT_RATIO, true);
});

pdfEditorResizer?.addEventListener("keydown", (event) => {
  if (!pdfEditorSplitVisible()) return;
  const bounds = pdfEditorSplitBounds();
  const current = Math.min(bounds.max, Math.max(bounds.min, pdfEditorSplitRatio));
  const step = event.shiftKey ? 10 : 2;
  let next = current;
  if (event.key === "ArrowLeft") next = current - step;
  else if (event.key === "ArrowRight") next = current + step;
  else if (event.key === "Home") next = bounds.min;
  else if (event.key === "End") next = bounds.max;
  else return;
  event.preventDefault();
  setPdfEditorSplitRatio(next, true);
});

window.addEventListener("resize", applyPdfEditorSplitRatio);

applyPdfEditorSplitRatio();

btnPdfToggleEditor?.addEventListener("click", () => {
  const active = !pdfEditorSplitVisible();
  if (active) {
    // La vista PDF puede haberse abierto antes de que el editor se pintara.
    if (currentView !== "editor") renderEditor();
    setPdfEditorSplitPreference(true);
    void pdfView.onActivate();
  } else {
    setPdfEditorSplitPreference(false);
  }
});


/* ==================== OUTLINER EDITOR ==================== */
function isBlockElement(node: Node): boolean {
  if (!(node instanceof HTMLElement) || !["DIV", "P"].includes(node.tagName)) return false;
  // Los nodos atómicos de matemáticas/código se serializan con sus propios
  // delimitadores; no deben añadir saltos de línea extra a su alrededor.
  return node.dataset.mathSource === undefined && node.dataset.codeSource === undefined;
}

function serializeEditorNode(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent || "";
  if (node instanceof HTMLElement) {
    // Elementos de interfaz (por ejemplo la barra de acciones de una tabla) no
    // forman parte del contenido Markdown.
    if (node.dataset.editorUi !== undefined) return "";
    // Nodos atómicos generados al renderizar: se reconstruye el Markdown exacto.
    const mathSource = node.dataset.mathSource;
    if (mathSource !== undefined) {
      return node.dataset.mathDisplay === "true" ? `$$${mathSource}$$` : `$${mathSource}$`;
    }
    const codeSource = node.dataset.codeSource;
    if (codeSource !== undefined) {
      if (node.tagName === "CODE") return `\`${codeSource}\``;
      const language = node.dataset.codeLanguage || "";
      return `${"```"}${language}\n${codeSource}\n${"```"}`;
    }
  }
  if (node instanceof HTMLElement && node.tagName === "STRONG") {
    return `**${Array.from(node.childNodes).map(serializeEditorNode).join("")}**`;
  }
  if (node instanceof HTMLElement && node.tagName === "EM") {
    return `*${Array.from(node.childNodes).map(serializeEditorNode).join("")}*`;
  }
  if (node instanceof HTMLElement && node.tagName === "U") {
    return `<u>${Array.from(node.childNodes).map(serializeEditorNode).join("")}</u>`;
  }
  if (node instanceof HTMLElement && node.tagName === "MARK") {
    return `==${Array.from(node.childNodes).map(serializeEditorNode).join("")}==`;
  }
  if (
    node instanceof HTMLElement &&
    node.classList.contains("wikilink-anchor") &&
    node.dataset.wikilinkTitle
  ) {
    return `[[${node.dataset.wikilinkTitle}]]`;
  }
  if (node instanceof HTMLElement && node.tagName === "TABLE" && node.classList.contains("markdown-block-table")) {
    const rows = Array.from(node.querySelectorAll("tr"));
    return rows.map((row, rowIndex) => {
      const cells = Array.from(row.querySelectorAll("th, td"));
      const cellTexts = cells.map((cell) => escapeTableCell(serializeEditorNode(cell).trim()));
      const line = `| ${cellTexts.join(" | ")} |`;
      if (rowIndex === 0) {
        const separator = cells
          .map((cell) => {
            const alignment = cell instanceof HTMLElement ? cell.dataset.align : "";
            if (alignment === "center") return ":---:";
            if (alignment === "right") return "---:";
            if (alignment === "left") return ":---";
            return "---";
          })
          .join(" | ");
        return `${line}\n| ${separator} |`;
      }
      return line;
    }).join("\n");
  }
  if (node instanceof HTMLElement && node.classList.contains("query-result-container")) {
    const queryText = node.dataset.query || "";
    return `{{query ${queryText}}}`;
  }
  if (node instanceof HTMLBRElement) return "\n";

  return Array.from(node.childNodes).map((child, index) => {
    const separator = index > 0 && isBlockElement(child) ? "\n" : "";
    return separator + serializeEditorNode(child);
  }).join("");
}

function serializeEditorContent(editor: HTMLElement): string {
  return serializeEditorNode(editor);
}

const IMAGE_EXTENSION_PATTERN = /\.(?:png|jpe?g|webp|svg|gif|bmp)$/i;
const MAX_REMOTE_IMAGE_BYTES = 10 * 1024 * 1024;
const IMAGE_MIME_EXTENSIONS: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/svg+xml": "svg",
  "image/bmp": "bmp",
};

function isSupportedMarkdownImageSource(source: string): boolean {
  if (/^data:image\/(?:png|jpe?g|webp|svg\+xml|gif|bmp);/i.test(source)) return true;
  if (/^(?:https?:|blob:)/i.test(source)) {
    try {
      return IMAGE_EXTENSION_PATTERN.test(new URL(source).pathname);
    } catch {
      return false;
    }
  }
  return IMAGE_EXTENSION_PATTERN.test(source.split(/[?#]/, 1)[0]);
}

function getStandaloneMarkdownImage(content: string): { source: string; alt: string; text: string } | null {
  const trimmed = content.trim();
  const match = trimmed.match(/^!\[([^\]\r\n]*)\]\(([^()\r\n]+)\)\s*([\s\S]*)$/);
  const source = match?.[2].trim() || trimmed;
  if (!isSupportedMarkdownImageSource(source)) return null;
  const fileName = source.split(/[\\/]/).pop()?.split(/[?#]/, 1)[0] || "imagen";
  return {
    source,
    alt: match?.[1] || fileName.replace(/\.[^.]+$/, "") || "imagen",
    text: match?.[3].trim() || "",
  };
}

function imageBlockContent(image: { source: string; text: string }): string {
  return [image.source, ...(image.text ? [image.text] : [])].join("\n");
}

function ImageBlock(source: string, alt: string, blockId: string): HTMLImageElement {
  const image = document.createElement("img");
  image.className = "max-w-full h-auto rounded-lg block my-2 cursor-pointer shadow-sm hover:ring-2 hover:ring-blue-400";
  image.alt = alt || "Imagen";
  image.dataset.imageSource = source;
  image.loading = "lazy";
  image.decoding = "async";
  image.draggable = false;
  image.style.cursor = "pointer";
  image.title = alt || "Clic para editar oclusiones";
  image.addEventListener("pointerdown", (event) => event.preventDefault());
  // Comportamiento de siempre: clic sobre la imagen abre el editor de
  // oclusiones. El texto se edita haciendo clic FUERA de la imagen, en el
  // mismo bullet (ver `onEditAttachment` en `renderBlockNode`).
  image.addEventListener("click", (event) => {
    event.stopPropagation(); // no revelar el Markdown: la imagen abre oclusiones
    openImageOcclusionEditor(blockId, source);
  });
  let fallbackStarted = false;
  let fallbackUrl: string | null = null;
  const showLoadError = (url: string, error?: unknown) => {
    image.classList.add("image-block-failed");
    image.alt = `No se pudo cargar: ${source} (${url})`;
    image.title = `Falló la carga de ${source} desde ${url}`;
    console.error("Falló la carga de un bloque de imagen:", {
      source,
      url,
      vaultRoot: vault.getActiveRootPath(),
      error,
    });
  };
  const loadVaultBytes = async (): Promise<void> => {
    if (!isTauri()) {
      // Sin backend no hay lectura de bytes: avisar en la propia imagen en
      // vez de dejar un <img> sin src y sin ninguna pista visual.
      showLoadError(image.currentSrc || image.src || "URL vacía");
      return;
    }
    if (fallbackStarted) return;
    fallbackStarted = true;
    try {
      const bytes = await invoke<number[]>("read_image_data", { source });
      if (!image.isConnected) return;
      const extension = imageExtension(source) || "png";
      const mimeTypes: Record<string, string> = {
        png: "image/png",
        jpg: "image/jpeg",
        jpeg: "image/jpeg",
        webp: "image/webp",
        svg: "image/svg+xml",
        gif: "image/gif",
        bmp: "image/bmp",
      };
      const data = Uint8Array.from(bytes);
      fallbackUrl = URL.createObjectURL(new Blob([data.buffer], {
        type: mimeTypes[extension] || "application/octet-stream",
      }));
      image.addEventListener("load", () => {
        image.classList.remove("image-block-failed");
        if (fallbackUrl) URL.revokeObjectURL(fallbackUrl);
        fallbackUrl = null;
      }, { once: true });
      image.addEventListener("error", () => {
        showLoadError(fallbackUrl || image.src, new Error("Falló también la carga del recurso Blob."));
      }, { once: true });
      image.src = fallbackUrl;
    } catch (error) {
      showLoadError(image.currentSrc || image.src || "URL vacía", error);
    }
  };
  image.addEventListener("error", () => {
    if (fallbackStarted) {
      showLoadError(image.currentSrc || image.src || "URL vacía");
      return;
    }
    void loadVaultBytes();
  });
  image.addEventListener("load", () => {
    // apps similares evitan los saltos fijando el tamaño del embed: reservar las
    // dimensiones naturales impide que el contenido de abajo se desplace
    // cuando la imagen termina de cargar.
    if (image.naturalWidth && image.naturalHeight) {
      image.width = image.naturalWidth;
      image.height = image.naturalHeight;
    }
  }, { once: true });
  void resolveImageUrl(source).then((url) => {
    if (!url) throw new Error("No se pudo resolver la ruta de la imagen.");
    image.src = url;
  }).catch((error: unknown) => {
    console.error("No se pudo resolver la ruta de un bloque de imagen mediante asset:", {
      source,
      vaultRoot: vault.getActiveRootPath(),
      error,
    });
    void loadVaultBytes();
  });
  return image;
}

/** Última celda enfocada de cada tabla: el toolbar conserva el foco al
 * pulsarlo, así que sin este registro las acciones siempre caerían en la
 * primera. Se indexa por `blockId` (string estable) y no por el elemento
 * `<table>` del DOM, porque `renderMarkdownText()` recrea toda la tabla
 * tras cada edición y un `WeakMap<DOM, DOM>` perdería la referencia. */
const lastFocusedTableInfo = new Map<string, { tableIndex: number; rowIndex: number; colIndex: number }>();

// El toolbar de la tabla solo aparece mientras una de sus celdas está
// seleccionada. Un clic fuera limpia la selección y lo oculta de nuevo.
document.addEventListener(
  "pointerdown",
  (event) => {
    if (event.target instanceof Element && event.target.closest(".markdown-block-table, .table-toolbar")) return;
    document.querySelectorAll<HTMLTableCellElement>(".table-cell.is-selected").forEach((cell) => {
      cell.classList.remove("is-selected");
    });
    document.querySelectorAll<HTMLElement>(".markdown-table-wrapper.is-cell-selected").forEach((wrapper) => {
      wrapper.classList.remove("is-cell-selected");
    });
  },
  true
);

/** Fuerza el render enriquecido (source view off) al hacer clic fuera del editor. */
function leaveEditorSourceView(): void {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || !active.matches(".block-editor")) return;
  // El editor de imagen contiene Markdown *literal* (ruta con guiones bajos,
  // texto junto a la imagen). Renderizarlo aquí lo convertiría enHTML con
  // <em> y perdería los "_" del nombre del archivo al volver a guardar.
  if (active.matches(".block-image-editor")) return;
  renderMarkdownText(active, serializeEditorContent(active), false);
}

/**
 * El WebView de Tauri no siempre saca el foco de un contenteditable al hacer
 * clic en un elemento no enfocable (p. ej. el título o el fondo). Cerrar el
 * editor de imagen de forma explícita evita que se quede mostrando el Markdown
 * y que la vista previa siga oculta hasta cambiar de nota.
 */
function closeActiveImageEditor(target: EventTarget | null): void {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || !active.matches(".block-image-editor")) return;
  if (target instanceof Element && target.closest(".block-image-editor") === active) return;
  active.blur();
}

document.addEventListener("pointerdown", (event) => {
  if (event.target instanceof Element && event.target.closest(".block-editor")) return;
  leaveEditorSourceView();
  closeActiveImageEditor(event.target);
}, true);
window.addEventListener("blur", () => {
  leaveEditorSourceView();
  closeActiveImageEditor(null);
});

function createEditorTableCell(
  cell: HTMLTableCellElement,
  text: string,
  colIndex: number,
  alignment: MarkdownTableModel["alignments"][number]
): void {
  cell.className = "table-cell";
  cell.contentEditable = "true";
  cell.dataset.colIndex = String(colIndex);
  const rememberCell = () => {
    const table = cell.closest<HTMLTableElement>("table.markdown-block-table");
    const blockItem = cell.closest<HTMLElement>(".block-item");
    const blockId = blockItem?.dataset.id;
    if (!table || !blockId) return;
    const allRows = Array.from(table.querySelectorAll<HTMLTableRowElement>("tr"));
    const rowIndex = allRows.indexOf(cell.parentElement as HTMLTableRowElement);
    const colIndex = Number(cell.dataset.colIndex || "0");
    lastFocusedTableInfo.set(blockId, {
      tableIndex: Number(table.dataset.tableIndex || "0"),
      rowIndex,
      colIndex,
    });
    // Selección explícita de la celda: basta con clicarla, sin seleccionar texto.
    table.querySelectorAll<HTMLTableCellElement>(".table-cell.is-selected").forEach((other) => {
      if (other !== cell) other.classList.remove("is-selected");
    });
    cell.classList.add("is-selected");
    const wrapper = table.closest<HTMLElement>(".markdown-table-wrapper");
    document.querySelectorAll<HTMLElement>(".markdown-table-wrapper.is-cell-selected").forEach((other) => {
      if (other !== wrapper) other.classList.remove("is-cell-selected");
    });
    wrapper?.classList.add("is-cell-selected");
  };
  cell.addEventListener("mousedown", rememberCell);
  cell.addEventListener("focus", rememberCell);
  if (alignment) {
    cell.dataset.align = alignment;
    cell.classList.add(`markdown-align-${alignment}`);
  }
  const inlineContent = document.createElement("div");
  renderMarkdownText(inlineContent, text);
  cell.append(...Array.from(inlineContent.childNodes));
}

function buildEditorTable(table: MarkdownTableModel, tableIndex: number): HTMLTableElement {
  const element = document.createElement("table");
  element.className = "markdown-block-table";
  element.dataset.tableIndex = String(tableIndex);

  const thead = element.createTHead();
  const headerRow = document.createElement("tr");
  headerRow.className = "table-row";
  headerRow.dataset.rowIndex = "0";
  headerRow.draggable = true;
  table.header.forEach((text, colIndex) => {
    const cell = document.createElement("th");
    createEditorTableCell(cell, text, colIndex, table.alignments[colIndex] ?? null);
    headerRow.appendChild(cell);
  });
  thead.appendChild(headerRow);

  const tbody = element.createTBody();
  table.rows.forEach((row, rowIndex) => {
    const tr = document.createElement("tr");
    tr.className = "table-row";
    tr.dataset.rowIndex = String(rowIndex + 1);
    tr.draggable = true;
    row.forEach((text, colIndex) => {
      const cell = document.createElement("td");
      createEditorTableCell(cell, text, colIndex, table.alignments[colIndex] ?? null);
      tr.appendChild(cell);
    });
    tbody.appendChild(tr);
  });
  return element;
}

function createTableToolbar(table: HTMLTableElement): HTMLDivElement {
  const toolbar = document.createElement("div");
  toolbar.className = "table-toolbar";
  toolbar.dataset.editorUi = "true";
  toolbar.contentEditable = "false";
  toolbar.setAttribute("role", "toolbar");
  toolbar.setAttribute("aria-label", "Editar tabla");

  // Agrupados por contexto (insertar / mover / borrar), como recomiendan las
  // guías de Tiptap y Lexical: los controles se agrupan con separadores y
  // nunca tapan la tabla que se está editando.
  // Etiquetas cortas (iniciales) para que los 8 controles quepan en una fila;
  // el título/aria-label conserva la descripción completa y accesible.
  const actions: Array<{ action: TableEditAction; label: string; title: string; group: string }> = [
    { action: "add-row-below", label: "+F", title: "Añadir fila debajo", group: "add" },
    { action: "add-col-right", label: "+C", title: "Añadir columna a la derecha", group: "add" },
    { action: "move-row-up", label: "↑F", title: "Mover fila arriba", group: "move" },
    { action: "move-row-down", label: "↓F", title: "Mover fila abajo", group: "move" },
    { action: "move-col-left", label: "←C", title: "Mover columna a la izquierda", group: "move" },
    { action: "move-col-right", label: "C→", title: "Mover columna a la derecha", group: "move" },
    { action: "delete-row", label: "−F", title: "Eliminar fila", group: "delete" },
    { action: "delete-col", label: "−C", title: "Eliminar columna", group: "delete" },
  ];

  let previousGroup: string | null = null;
  for (const { action, label, title, group } of actions) {
    if (previousGroup !== null && previousGroup !== group) {
      const separator = document.createElement("span");
      separator.className = "table-toolbar-separator";
      separator.setAttribute("aria-hidden", "true");
      toolbar.appendChild(separator);
    }
    previousGroup = group;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "table-toolbar-button";
    button.textContent = label;
    button.title = title;
    button.setAttribute("aria-label", title);
    button.addEventListener("mousedown", (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      applyTableEditToBlockTable(table, action);
    });
    toolbar.appendChild(button);
  }
  return toolbar;
}

function activeTableCell(table: HTMLTableElement): HTMLTableCellElement | null {
  const focused = document.activeElement;
  if (focused instanceof HTMLTableCellElement && table.contains(focused)) return focused;
  // Si no hay foco directo, recuperar la última celda por blockId (sobrevive a
  // que renderMarkdownText recree el DOM de la tabla tras cada edición).
  const blockItem = table.closest<HTMLElement>(".block-item");
  const blockId = blockItem?.dataset.id;
  if (blockId && lastFocusedTableInfo.has(blockId)) {
    const { rowIndex, colIndex } = lastFocusedTableInfo.get(blockId)!;
    const allRows = Array.from(table.querySelectorAll<HTMLTableRowElement>("tr"));
    const row = allRows[rowIndex];
    if (row) {
      const cells = row.querySelectorAll<HTMLTableCellElement>(".table-cell");
      return cells[colIndex] ?? null;
    }
  }
  return table.querySelector<HTMLTableCellElement>(".table-cell");
}

function applyTableEditToBlockTable(table: HTMLTableElement, action: TableEditAction): void {
  const editor = table.closest<HTMLElement>(".block-editor");
  if (!editor) return;
  const blockItem = editor.closest<HTMLElement>(".block-item");
  const blockId = blockItem?.dataset.id;
  const location = blockId ? findNodeLocation(currentPage.blocks, blockId) : null;
  if (!location) return;

  const content = serializeEditorContent(editor);
  const tableIndex = Number(table.dataset.tableIndex || "0");
  const cells = table.querySelectorAll<HTMLTableCellElement>(".table-cell");
  const active = activeTableCell(table);
  const allRows = Array.from(table.querySelectorAll<HTMLTableRowElement>("tr"));
  const rowIndex = active?.parentElement
    ? allRows.indexOf(active.parentElement as HTMLTableRowElement)
    : 0;
  const colIndex = active ? Number(active.dataset.colIndex || "0") : 0;

  const next = editMarkdownTable(content, tableIndex, action, rowIndex, colIndex);
  if (next === content || cells.length === 0) return;

  const node = location.parentList[location.index];
  setVisibleBlockContent(node, next);
  void vault.savePage(currentPage);
  renderMarkdownText(editor, next);

  let targetRow = rowIndex;
  let targetCol = colIndex;
  if (action === "add-row-above") targetRow = rowIndex <= 0 ? 1 : rowIndex;
  else if (action === "add-row-below") targetRow = rowIndex + 1;
  else if (action === "delete-row") targetRow = Math.max(1, rowIndex);
  else if (action === "add-col-left") targetCol = colIndex;
  else if (action === "add-col-right") targetCol = colIndex + 1;
  else if (action === "delete-col") targetCol = Math.max(0, colIndex);
  else if (action === "move-row-up") targetRow = Math.max(1, rowIndex - 1);
  else if (action === "move-row-down") targetRow = rowIndex + 1;
  else if (action === "move-col-left") targetCol = Math.max(0, colIndex - 1);
  else if (action === "move-col-right") targetCol = colIndex + 1;

  const nextTable = editor.querySelectorAll<HTMLTableElement>("table.markdown-block-table")[tableIndex];
  const nextRows = nextTable ? Array.from(nextTable.querySelectorAll<HTMLTableRowElement>("tr")) : [];
  const nextCell =
    nextRows[Math.min(targetRow, nextRows.length - 1)]?.querySelectorAll<HTMLTableCellElement>(".table-cell")[
      Math.min(targetCol, Math.max(0, (nextRows[0]?.querySelectorAll(".table-cell").length || 1) - 1))
    ] ?? null;
  if (nextCell) {
    nextCell.classList.add("is-selected");
    nextCell.closest<HTMLElement>(".markdown-table-wrapper")?.classList.add("is-cell-selected");
    nextCell.focus();
    try {
      const range = document.createRange();
      range.selectNodeContents(nextCell);
      range.collapse(false);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    } catch {
      // Ignorar errores de selección en navegadores antiguos.
    }
  }
}

/** Celda seleccionada de un bloque; sobrevive a que renderMarkdownText recree el DOM. */
function selectedTableCellInfo(
  blockId: string
): { editor: HTMLElement; tableIndex: number; rowIndex: number; colIndex: number } | null {
  const info = lastFocusedTableInfo.get(blockId);
  if (!info) return null;
  const editor = Array.from(document.querySelectorAll<HTMLElement>(".block-editor")).find(
    (candidate) => candidate.closest<HTMLElement>(".block-item")?.dataset.id === blockId
  );
  if (!editor) return null;
  const tables = editor.querySelectorAll<HTMLTableElement>("table.markdown-block-table");
  const tableIndex = Math.min(info.tableIndex, Math.max(0, tables.length - 1));
  const rows = Array.from(tables[tableIndex]?.querySelectorAll<HTMLTableRowElement>("tr") ?? []);
  const cell = rows[info.rowIndex]?.querySelectorAll<HTMLTableCellElement>(".table-cell")[info.colIndex];
  if (!cell) return null;
  return { editor, tableIndex, rowIndex: info.rowIndex, colIndex: info.colIndex };
}

function focusTableCell(
  editor: HTMLElement,
  tableIndex: number,
  rowIndex: number,
  colIndex: number
): void {
  const table = editor.querySelectorAll<HTMLTableElement>("table.markdown-block-table")[tableIndex];
  const rows = Array.from(table?.querySelectorAll<HTMLTableRowElement>("tr") ?? []);
  const cell = rows[rowIndex]?.querySelectorAll<HTMLTableCellElement>(".table-cell")[colIndex];
  if (!cell) return;
  cell.classList.add("is-selected");
  cell.closest<HTMLElement>(".markdown-table-wrapper")?.classList.add("is-cell-selected");
  cell.focus({ preventScroll: true });
  try {
    const range = document.createRange();
    range.selectNodeContents(cell);
    range.collapse(false);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  } catch {
    // Ignorar errores de selección en navegadores antiguos.
  }
}

/** Aplica una edición solo a la celda seleccionada del bloque indicado. */
function updateSelectedTableCell(blockId: string, edit: (value: string) => string): boolean {
  const selected = selectedTableCellInfo(blockId);
  if (!selected) return false;
  const page = getContextPage();
  const location = findNodeLocation(page.blocks, blockId);
  if (!location) return false;
  const node = location.parentList[location.index];
  const content = getVisibleBlockContent(node.content);
  const next = editMarkdownTableCell(
    content,
    selected.tableIndex,
    selected.rowIndex,
    selected.colIndex,
    edit
  );
  if (next === content) return true;
  setVisibleBlockContent(node, next);
  void vault.savePage(page);
  renderMarkdownText(selected.editor, next);
  focusTableCell(selected.editor, selected.tableIndex, selected.rowIndex, selected.colIndex);
  return true;
}

type TableFormatAction = "bold" | "italic" | "underline" | "strike" | "code" | "clear" | "cloze";

function formatSelectedTableCell(
  blockId: string,
  format: TableFormatAction,
  start: number,
  end: number
): boolean {
  return updateSelectedTableCell(blockId, (value) => {
    const from = Math.max(0, Math.min(start, value.length));
    const to = Math.max(from, Math.min(end, value.length));
    if (format === "clear") return clearFormatting(value, from, to);
    if (format === "cloze") {
      const selectedText = to > from ? value.slice(from, to) : value;
      const wrapped = to > from
        ? `${value.slice(0, from)}==${selectedText}==${value.slice(to)}`
        : `==${value}==`;
      return wrapped.includes("#card") ? wrapped : `${wrapped} #card`;
    }
    return applyFormatting(value, format, from, to);
  });
}

function renderMarkdownText(
  editor: HTMLElement,
  content: string,
  isEditing = document.activeElement === editor
): void {
  const tableRanges = findMarkdownTableRanges(content);
  if (tableRanges.length > 0) {
    const fragment = document.createDocumentFragment();
    const appendRichSegment = (segment: string) => {
      if (!segment) return;
      const container = document.createElement("span");
      renderMarkdownText(container, segment);
      fragment.append(...Array.from(container.childNodes));
    };
    let currentPos = 0;
    tableRanges.forEach((range, tableIndex) => {
      appendRichSegment(content.slice(currentPos, range.index));
      const table = buildEditorTable(range.model, tableIndex);
      const wrapper = document.createElement("div");
      wrapper.className = "markdown-table-wrapper";
      wrapper.append(createTableToolbar(table), table);
      fragment.appendChild(wrapper);
      currentPos = range.index + range.length;
    });
    appendRichSegment(content.slice(currentPos));
    editor.replaceChildren(fragment);
    return;
  }

  const queryPattern = /\{\{query\s*([^\}]*)\}\}/;
  const queryMatch = content.match(queryPattern);
  if (queryMatch && !isEditing) {
    const queryIndex = queryMatch.index ?? 0;
    const queryText = queryMatch[1].trim();
    const beforeQuery = content.slice(0, queryIndex);
    const afterQuery = content.slice(queryIndex + queryMatch[0].length);

    const fragment = document.createDocumentFragment();
    if (beforeQuery) {
      const beforeContainer = document.createElement("span");
      renderMarkdownText(beforeContainer, beforeQuery);
      fragment.append(...Array.from(beforeContainer.childNodes));
    }

    const queryContainer = document.createElement("div");
    queryContainer.className = "query-result-container";
    queryContainer.dataset.query = queryText;

    const queryLabel = document.createElement("div");
    queryLabel.className = "query-label";
    queryLabel.title = queryText;
    queryContainer.appendChild(queryLabel);

    const resultsList = document.createElement("div");
    resultsList.className = "query-results";

    const queryBlockId = editor.dataset.id ?? "";
    const storedLimit = queryResultLimits.get(queryBlockId);
    const limit = storedLimit && storedLimit.text === queryText
      ? storedLimit.limit
      : QUERY_RESULT_PAGE_SIZE;
    const results = executeQuery(queryText, limit);
    // Cabecera legible: resumen humano de la sintaxis + contador acotado.
    if (queryText) {
      const description = describeQuery(queryText);
      const summaryParts =
        description.kind === "property"
          ? [
              translate("Propiedad"),
              description.key,
              description.value ? `= ${description.value}` : "",
            ]
          : description.kind === "link"
            ? [translate("Enlace"), description.text]
            : description.kind === "tag"
              ? [translate("Etiqueta"), `#${description.text}`]
              : description.kind === "title"
                ? [translate("Título"), `«${description.text}»`]
                : [];
      const summary = document.createElement("span");
      summary.className = "query-summary";
      summary.textContent = summaryParts.filter(Boolean).join(" ");
      const count = document.createElement("span");
      count.className = "query-count";
      count.textContent = `${results.length}${results.length >= limit ? "+" : ""}`;
      count.title = translate("Resultados");
      count.setAttribute("aria-label", `${translate("Resultados")}: ${count.textContent}`);
      queryLabel.append(summary, count);
    } else {
      queryLabel.remove();
    }
    if (results.length === 0) {
      if (!queryText) {
        const hint = document.createElement("div");
        hint.className = "query-hint";
        hint.textContent = translate("Escribe un título, o elige qué buscar:");
        const starters = document.createElement("div");
        starters.className = "query-starters";
        const addStarter = (label: string, token: string): void => {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "query-starter";
          button.textContent = label;
          button.addEventListener("pointerdown", (event) => event.preventDefault());
          button.addEventListener("click", (event) => {
            event.preventDefault();
            openQueryStarter(queryBlockId, token);
          });
          starters.appendChild(button);
        };
        addStarter(translate("Título"), "");
        addStarter(translate("Propiedad"), "prop:");
        addStarter(translate("Enlace"), "link:");
        resultsList.append(hint, starters);
      } else {
        const noResults = document.createElement("div");
        noResults.className = "query-no-results";
        noResults.textContent = translate("No se encontraron resultados");
        resultsList.appendChild(noResults);
      }
    } else {
      results.forEach(result => {
        const resultItem = document.createElement("div");
        resultItem.className = "query-result-item";
        const head = document.createElement("div");
        head.className = "query-result-head";
        const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        icon.setAttribute("viewBox", "0 0 24 24");
        icon.setAttribute("aria-hidden", "true");
        icon.classList.add("query-result-icon");
        const outline = document.createElementNS("http://www.w3.org/2000/svg", "path");
        outline.setAttribute("d", "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z");
        const fold = document.createElementNS("http://www.w3.org/2000/svg", "path");
        fold.setAttribute("d", "M14 3v5h5");
        icon.append(outline, fold);
        const link = document.createElement("a");
        link.className = "query-result-link";
        link.href = "#";
        link.dataset.wikilinkTitle = result.title;
        link.textContent = result.title;
        link.addEventListener("pointerdown", (event) => event.preventDefault());
        link.addEventListener("click", (e) => {
          e.preventDefault();
          const page = vault.getPages().find(p => p.title === result.title);
          if (page) {
            currentPage = page;
            renderBlocksTree();
            renderSidebar();
          }
        });
        head.append(icon, link);
        resultItem.appendChild(head);
        if (result.snippet) {
          const snippet = document.createElement("div");
          snippet.className = "query-result-snippet";
          snippet.textContent = result.snippet;
          resultItem.appendChild(snippet);
        }
        resultsList.appendChild(resultItem);
      });
      // Incremental: si la ventana está llena puede haber más resultados.
      if (results.length >= limit) {
        const more = document.createElement("button");
        more.type = "button";
        more.className = "query-show-more";
        more.textContent = translate("Mostrar más");
        more.addEventListener("pointerdown", (event) => event.preventDefault());
        more.addEventListener("click", (event) => {
          event.preventDefault();
          queryResultLimits.set(queryBlockId, {
            text: queryText,
            limit: limit + QUERY_RESULT_PAGE_SIZE,
          });
          renderBlocksTree();
        });
        resultsList.appendChild(more);
      }
    }

    queryContainer.appendChild(resultsList);
    fragment.appendChild(queryContainer);

    if (afterQuery) {
      const afterContainer = document.createElement("span");
      renderMarkdownText(afterContainer, afterQuery);
      fragment.append(...Array.from(afterContainer.childNodes));
    }

    editor.replaceChildren(fragment);
    return;
  }

  const fragment = document.createDocumentFragment();
  if (!isEditing) {
    // Bloques cercados y matemáticas en bloque: se renderizan como nodos
    // atómicos que conservan su fuente original para serializar sin pérdidas.
    const blockPattern = /(```+|~~~+)([^\n]*)\n([\s\S]*?)\n\1|(?<!\$)\$\$([\s\S]+?)\$\$(?!\$)/g;
    // El código en línea (`...`) es literal: un $$ dentro no abre bloque.
    const inlineCodeRanges: Array<[number, number]> = [];
    for (let cursor = 0; cursor < content.length; cursor += 1) {
      if (content[cursor] !== "`") continue;
      const close = content.indexOf("`", cursor + 1);
      if (close < 0) break;
      inlineCodeRanges.push([cursor, close + 1]);
      cursor = close;
    }
    const insideInlineCode = (index: number): boolean =>
      inlineCodeRanges.some(([start, end]) => index >= start && index < end);
    let lastBlockIndex = 0;
    let blockMatch: RegExpExecArray | null;
    while ((blockMatch = blockPattern.exec(content)) !== null) {
      // Solo se descarta la alternativa de matemáticas, no los bloques cercados.
      if (blockMatch[4] !== undefined && insideInlineCode(blockMatch.index)) continue;
      if (blockMatch.index > lastBlockIndex) {
        appendInlineMarkdown(fragment, content.slice(lastBlockIndex, blockMatch.index), false);
      }
      if (blockMatch[1] !== undefined && blockMatch[3] !== undefined) {
        const pre = document.createElement("pre");
        pre.className = "code-block";
        pre.contentEditable = "false";
        pre.dataset.codeSource = blockMatch[3];
        const language = (blockMatch[2] || "").trim();
        if (language) pre.dataset.codeLanguage = language;
        const codeEl = document.createElement("code");
        codeEl.textContent = blockMatch[3];
        pre.appendChild(codeEl);
        fragment.appendChild(pre);
      } else if (blockMatch[4] !== undefined) {
        const source = blockMatch[4].trim();
        const display = document.createElement("div");
        display.className = "math-display";
        display.contentEditable = "false";
        display.dataset.mathSource = source;
        display.dataset.mathDisplay = "true";
        display.innerHTML = renderMathToHtml(source, true);
        fragment.appendChild(display);
      }
      lastBlockIndex = blockPattern.lastIndex;
    }
    if (lastBlockIndex < content.length) {
      appendInlineMarkdown(fragment, content.slice(lastBlockIndex), false);
    }
  } else {
    // Mientras se edita se muestra el Markdown crudo: así el cursor y el
    // portapapeles trabajan sobre texto plano y no sobre nodos de KaTeX.
    appendInlineMarkdown(fragment, content, true);
  }
  editor.replaceChildren(fragment);
}

function appendInlineMarkdown(
  fragment: DocumentFragment,
  content: string,
  isEditing: boolean
): void {
  const inlinePattern =
    /`([^`\r\n]+)`|\[\[([^\]\r\n]+)\]\]|\*\*([^*\r\n]+)\*\*|\*([^*\r\n]+)\*|_([^_\r\n]+)_|<u>([^<\r\n]+)<\/u>|==([^=\r\n]+)==|(?<![\\$])\$(?!\$)([^$\r\n]+?)\$(?!\$)|(?<![\p{L}\p{N}_])#([\p{L}\p{N}_/-]{1,100})/gu;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = inlinePattern.exec(content)) !== null) {
    if (match.index > lastIndex) {
      fragment.appendChild(document.createTextNode(content.slice(lastIndex, match.index)));
    }

    if (isEditing) {
      fragment.appendChild(document.createTextNode(match[0]));
      lastIndex = inlinePattern.lastIndex;
      continue;
    }

    const inlineCode = match[1];
    const title = match[2]?.trim();
    const bold = match[3];
    const italic = match[4];
    const italicAlt = match[5];
    const underline = match[6];
    const highlight = match[7];
    const inlineMathSource = match[8];
    const hashtag = match[9];

    if (inlineCode !== undefined) {
      const codeEl = document.createElement("code");
      codeEl.className = "code-inline";
      codeEl.contentEditable = "false";
      codeEl.dataset.codeSource = inlineCode;
      codeEl.textContent = inlineCode;
      fragment.appendChild(codeEl);
    } else if (title) {
      const link = document.createElement("a");
      link.className = "wikilink-anchor";
      link.dataset.wikilinkTitle = title;
      link.href = "#";
      link.textContent = title;
      link.contentEditable = "false";
      link.setAttribute("role", "link");
      link.addEventListener("pointerdown", (event) => event.preventDefault());
      fragment.appendChild(link);
    } else if (inlineMathSource !== undefined) {
      const span = document.createElement("span");
      span.className = "math-inline";
      span.contentEditable = "false";
      span.dataset.mathSource = inlineMathSource;
      span.innerHTML = renderMathToHtml(inlineMathSource, false);
      fragment.appendChild(span);
    } else if (hashtag !== undefined) {
      // Etiquetas como #card: se muestran como pill con el color de acento.
      // El textContent conserva el "#" para serializar el Markdown sin cambios.
      const tag = document.createElement("span");
      tag.className = "editor-tag";
      tag.textContent = `#${hashtag}`;
      fragment.appendChild(tag);
    } else {
      const tagName = bold !== undefined ? "strong"
        : italic !== undefined || italicAlt !== undefined ? "em"
          : underline !== undefined ? "u"
            : "mark";
      const value = bold || italic || italicAlt || underline || highlight || "";
      const formatted = document.createElement(tagName);
      formatted.textContent = value;
      fragment.appendChild(formatted);
    }
    lastIndex = inlinePattern.lastIndex;
  }
  if (lastIndex < content.length) {
    fragment.appendChild(document.createTextNode(content.slice(lastIndex)));
  }
}

function wikilinksMatchEditor(editor: HTMLElement, content: string): boolean {
  if (document.activeElement === editor) return true;
  const expected = Array.from(content.matchAll(/\[\[([^\]\r\n]+)\]\]/g), (match) => match[1].trim());
  const rendered = Array.from(
    editor.querySelectorAll<HTMLElement>(".wikilink-anchor[data-wikilink-title]"),
    (link) => link.dataset.wikilinkTitle || ""
  );
  return expected.length === rendered.length && expected.every((title, index) => title === rendered[index]);
}

interface WikilinkAutocompleteState {
  editor: HTMLElement;
  blockId: string;
  linkStart: number;
  cursorEnd: number;
  query: string;
  selectedIndex: number;
}

let wikilinkAutocompleteMenu: HTMLDivElement | null = null;
let wikilinkAutocompleteState: WikilinkAutocompleteState | null = null;

function getWikilinkAutocompleteMenu(): HTMLDivElement {
  if (wikilinkAutocompleteMenu) return wikilinkAutocompleteMenu;
  wikilinkAutocompleteMenu = document.createElement("div");
  wikilinkAutocompleteMenu.className = "wikilink-autocomplete";
  wikilinkAutocompleteMenu.setAttribute("role", "listbox");
  wikilinkAutocompleteMenu.hidden = true;
  document.body.appendChild(wikilinkAutocompleteMenu);
  return wikilinkAutocompleteMenu;
}

function hideWikilinkAutocomplete(): void {
  if (wikilinkAutocompleteMenu) wikilinkAutocompleteMenu.hidden = true;
  wikilinkAutocompleteState = null;
}

/** Entrada del índice de títulos de `[[…]]`: título canónico + su forma en
 * minúsculas (sin recalcular por tecla). */
interface WikilinkTitleEntry {
  title: string;
  lower: string;
}

let wikilinkTitleIndex: WikilinkTitleEntry[] | null = null;
let wikilinkTitleIndexStructural = -1;

/**
 * Índice pre-ordenado de títulos para el autocompletado (3.3). Se reconstruye
 * solo cuando la versión ESTRUCTURAL del vault cambia (crear/borrar/renombrar
 * o volcado por deltas); las ediciones de contenido no lo tocan y la
 * comparación por tecla es O(1) antes del propio filtrado.
 * El array queda ordenado por título: los primeros 8 matches del recorrido
 * salen en el mismo orden que daba el `.sort()` anterior.
 */
function ensureWikilinkTitleIndex(): WikilinkTitleEntry[] {
  const structural = vault.getMutationVersion();
  if (wikilinkTitleIndex && wikilinkTitleIndexStructural === structural) {
    return wikilinkTitleIndex;
  }
  wikilinkTitleIndex = vault
    .getPages()
    .map((page) => ({ title: page.title, lower: page.title.toLocaleLowerCase() }))
    .sort((left, right) => left.title.localeCompare(right.title));
  wikilinkTitleIndexStructural = structural;
  return wikilinkTitleIndex;
}

function updateWikilinkAutocomplete(editor: HTMLElement, blockId: string): void {
  const content = serializeEditorContent(editor);
  const cursorEnd = getCaretOffset(editor);
  const linkStart = content.lastIndexOf("[[", cursorEnd - 1);
  if (
    linkStart < 0 ||
    content.slice(linkStart, cursorEnd).includes("]]") ||
    content.indexOf("]]", linkStart + 2) >= cursorEnd
  ) {
    if (wikilinkAutocompleteState?.editor === editor) hideWikilinkAutocomplete();
    return;
  }
  const query = content.slice(linkStart + 2, cursorEnd);
  if (/[\r\n\]]/.test(query)) {
    hideWikilinkAutocomplete();
    return;
  }

  const selection = window.getSelection();
  const caretRange = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
  if (!caretRange || !editor.contains(caretRange.startContainer)) return;
  caretRange.collapse(false);
  const caretRect = caretRange.getBoundingClientRect();
  const menu = getWikilinkAutocompleteMenu();
  // 3.3: el filtrado usa el índice PRE-ordenado y PRE-en-minúsculas de
  // títulos (regenerado cuando la bóveda cambia estructuralmente, no en cada
  // tecla: con 14k notas el sort por `localeCompare` por tecla era supersticioso).
  const index = ensureWikilinkTitleIndex();
  const lowerQuery = query.toLocaleLowerCase();
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const matchingPages: string[] = [];
  let exactMatch = false;
  for (const entry of index) {
    if (!exactMatch && entry.lower === normalizedQuery) exactMatch = true;
    if (entry.lower.includes(lowerQuery) && matchingPages.length < 8) {
      matchingPages.push(entry.title);
    }
  }
  const entries: Array<{ title: string; create: boolean }> = [];
  if (query.trim() && !exactMatch) entries.push({ title: query.trim(), create: true });
  matchingPages.forEach((title) => entries.push({ title, create: false }));

  wikilinkAutocompleteState = {
    editor,
    blockId,
    linkStart,
    cursorEnd,
    query,
    selectedIndex: 0,
  };
  menu.replaceChildren();
  if (entries.length === 0) {
    const empty = document.createElement("div");
    empty.className = "wikilink-autocomplete-empty";
    empty.textContent = translate("No hay notas coincidentes.");
    menu.appendChild(empty);
  } else {
    entries.forEach((entry, index) => {
      const option = document.createElement("button");
      option.type = "button";
      option.className = `wikilink-autocomplete-option${index === 0 ? " selected" : ""}`;
      option.setAttribute("role", "option");
      option.setAttribute("aria-selected", String(index === 0));
      option.dataset.index = String(index);
      option.dataset.title = entry.title;
      option.dataset.create = String(entry.create);
      option.textContent = entry.create
        ? `＋ ${translate("Crear nota")} "${entry.title}"`
        : `📄 ${entry.title}`;
      option.addEventListener("pointerdown", (event) => event.preventDefault());
      option.addEventListener("click", () => {
        void completeWikilink(entry.title, entry.create);
      });
      menu.appendChild(option);
    });
  }

  menu.hidden = false;
  const left = Math.max(8, Math.min(caretRect.left, window.innerWidth - 320));
  const top = Math.min(caretRect.bottom + 4, window.innerHeight - menu.offsetHeight - 8);
  menu.style.left = `${left}px`;
  menu.style.top = `${Math.max(8, top)}px`;
}

async function completeWikilink(title: string, create: boolean): Promise<void> {
  const state = wikilinkAutocompleteState;
  if (!state) return;
  const safeTitle = title.trim().replace(/[\[\]\r\n]/g, "");
  if (!safeTitle) return;
  let page = vault.getPageByTitle(safeTitle);
  if (!page && create) {
    page = vault.createPage(safeTitle);
    renderSidebar();
  }
  if (!page) return;

  const targetPage = findPageForBlock(state.blockId);
  const location = targetPage ? findNodeLocation(targetPage.blocks, state.blockId) : null;
  if (!targetPage || !location) {
    hideWikilinkAutocomplete();
    return;
  }
  const content = serializeEditorContent(state.editor);
  const replacement = `[[${page.title}]]`;
  const nextContent = content.slice(0, state.linkStart) + replacement + content.slice(state.cursorEnd);
  setVisibleBlockContent(location.parentList[location.index], nextContent);
  const nextCaret = state.linkStart + replacement.length;
  hideWikilinkAutocomplete();
  cursorState = { blockId: state.blockId, offset: nextCaret };
  try {
    await vault.savePage(targetPage);
    renderBlocksTree();
  } catch (error) {
    console.error("No se pudo guardar el Wikilink en la nota:", error);
    showToast("No se pudo guardar el Wikilink.");
  }
}

document.addEventListener("pointerdown", (event) => {
  if (wikilinkAutocompleteMenu && !wikilinkAutocompleteMenu.hidden) {
    if (event.target instanceof Node && !wikilinkAutocompleteMenu.contains(event.target) &&
      !(event.target instanceof Element && event.target.closest(".block-editor"))) {
      hideWikilinkAutocomplete();
    }
  }
  if (queryAutocompleteMenu && !queryAutocompleteMenu.hidden) {
    if (event.target instanceof Node && !queryAutocompleteMenu.contains(event.target) &&
      !(event.target instanceof Element && event.target.closest(".block-editor"))) {
      hideQueryAutocomplete();
    }
  }
});

/* ==================== AUTOCOMPLETADO DE {{query}} ==================== */

interface QueryAutocompleteState {
  editor: HTMLElement;
  blockId: string;
  tokenStart: number;
  cursorEnd: number;
  selectedIndex: number;
  suggestions: QuerySuggestion[];
}

let queryAutocompleteMenu: HTMLDivElement | null = null;
let queryAutocompleteSearch: HTMLInputElement | null = null;
let queryAutocompleteOptions: HTMLDivElement | null = null;
let queryAutocompleteState: QueryAutocompleteState | null = null;
let queryPropertyKeys: string[] | null = null;
let queryPropertyKeysStructural = -1;

function getQueryAutocompleteMenu(): HTMLDivElement {
  if (queryAutocompleteMenu) return queryAutocompleteMenu;

  const menu = document.createElement("div");
  // Reutiliza el estilo del autocompletado de [[…]]: mismo lenguaje visual.
  menu.className = "wikilink-autocomplete query-autocomplete";
  menu.hidden = true;

  // Cuadro de búsqueda propio: con bóvedas grandes la lista se filtra aquí
  // (tope de 8 opciones) en vez de renderizar todos los títulos.
  const search = document.createElement("input");
  search.type = "search";
  search.className = "query-autocomplete-search";
  search.placeholder = translate("Buscar propiedad o título…");
  search.setAttribute("aria-label", translate("Buscar propiedad o título…"));
  search.autocomplete = "off";
  search.spellcheck = false;
  search.addEventListener("input", () => {
    const state = queryAutocompleteState;
    if (!state) return;
    state.suggestions = suggestionsForToken(search.value);
    state.selectedIndex = 0;
    renderQueryMenuOptions(state.suggestions, 0);
  });
  search.addEventListener("keydown", (event) => {
    const state = queryAutocompleteState;
    if (!state) return;
    const total = state.suggestions.length;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (total === 0) return;
      const delta = event.key === "ArrowDown" ? 1 : -1;
      state.selectedIndex = (state.selectedIndex + delta + total) % total;
      renderQueryMenuOptions(state.suggestions, state.selectedIndex);
      queryAutocompleteOptions
        ?.querySelector<HTMLElement>(".wikilink-autocomplete-option.selected")
        ?.scrollIntoView({ block: "nearest" });
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      const selected = state.suggestions[state.selectedIndex];
      if (selected) completeQuerySuggestion(selected.insert);
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      hideQueryAutocomplete();
      state.editor.focus();
    }
  });

  const options = document.createElement("div");
  options.className = "query-options";
  options.setAttribute("role", "listbox");

  menu.append(search, options);
  document.body.appendChild(menu);
  queryAutocompleteMenu = menu;
  queryAutocompleteSearch = search;
  queryAutocompleteOptions = options;
  return menu;
}

function hideQueryAutocomplete(): void {
  if (queryAutocompleteMenu) queryAutocompleteMenu.hidden = true;
  queryAutocompleteState = null;
}

function suggestionsForToken(token: string): QuerySuggestion[] {
  return buildQuerySuggestions(token, {
    titles: ensureWikilinkTitleIndex().map((entry) => entry.title),
    propertyKeys: queryPropertyKeyIndex(),
    propertyValues: queryPropertyValueIndex,
  });
}

function renderQueryMenuOptions(
  suggestions: readonly QuerySuggestion[],
  selectedIndex: number
): void {
  const list = queryAutocompleteOptions;
  if (!list) return;
  list.replaceChildren();
  if (suggestions.length === 0) {
    const empty = document.createElement("div");
    empty.className = "wikilink-autocomplete-empty";
    empty.textContent = translate("No hay coincidencias.");
    list.appendChild(empty);
    return;
  }
  suggestions.forEach((suggestion, index) => {
    const option = document.createElement("button");
    option.type = "button";
    option.className = `wikilink-autocomplete-option${index === selectedIndex ? " selected" : ""}`;
    option.setAttribute("role", "option");
    option.setAttribute("aria-selected", String(index === selectedIndex));
    option.dataset.index = String(index);
    option.dataset.insert = suggestion.insert;
    const label = document.createElement("span");
    label.textContent =
      suggestion.kind === "property"
        ? `prop: ${suggestion.label}`
        : suggestion.kind === "value"
          ? `= ${suggestion.label}`
          : suggestion.label;
    option.appendChild(label);
    if (suggestion.hint) {
      const hint = document.createElement("span");
      hint.className = "query-autocomplete-hint";
      hint.textContent = suggestion.hint;
      option.appendChild(hint);
    }
    option.addEventListener("pointerdown", (event) => event.preventDefault());
    option.addEventListener("click", () => completeQuerySuggestion(suggestion.insert));
    list.appendChild(option);
  });
}

function queryPropertyKeyIndex(): string[] {
  const structural = vault.getMutationVersion();
  if (queryPropertyKeys && queryPropertyKeysStructural === structural) return queryPropertyKeys;
  queryPropertyKeys = allPagesPropertyKeys(vault.getPages());
  queryPropertyKeysStructural = structural;
  return queryPropertyKeys;
}

/** Valores distintos de una propiedad; O(notas) solo mientras se escribe el valor. */
function queryPropertyValueIndex(key: string): string[] {
  const values = new Set<string>();
  for (const page of vault.getPages()) {
    const value = pagePropertyValue(page, key)?.trim();
    if (value) values.add(value);
  }
  return [...values].sort((left, right) =>
    left.localeCompare(right, undefined, { sensitivity: "base" })
  );
}

/**
 * Valores ya usados para una propiedad en la bóveda, acotados y ordenados por
 * coincidencia: prefijo primero, luego el resto (búsqueda incremental).
 */
function propertyValueSuggestions(key: string, query: string, limit = 8): string[] {
  const trimmedKey = key.trim();
  if (!trimmedKey) return [];
  const values = new Set<string>();
  for (const page of vault.getPages()) {
    const value = pagePropertyValue(page, trimmedKey)?.trim();
    if (value) values.add(value);
    if (values.size >= 100) break;
  }
  const folded = query.trim().toLocaleLowerCase();
  return [...values]
    .filter((value) => value.toLocaleLowerCase().includes(folded))
    .sort((left, right) =>
      Number(right.toLocaleLowerCase().startsWith(folded)) -
        Number(left.toLocaleLowerCase().startsWith(folded)) ||
      left.localeCompare(right, undefined, { sensitivity: "base" })
    )
    .slice(0, limit);
}

function updateQueryAutocomplete(editor: HTMLElement, blockId: string): void {
  const content = serializeEditorContent(editor);
  const cursorEnd = getCaretOffset(editor);
  const token = queryTokenBeforeCaret(content.slice(0, cursorEnd));
  if (!token) {
    if (queryAutocompleteState?.editor === editor) hideQueryAutocomplete();
    return;
  }

  const selection = window.getSelection();
  const caretRange = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
  if (!caretRange || !editor.contains(caretRange.startContainer)) return;
  caretRange.collapse(false);
  const caretRect = caretRange.getBoundingClientRect();

  const suggestions = suggestionsForToken(token.token);
  if (suggestions.length === 0) {
    hideQueryAutocomplete();
    return;
  }

  queryAutocompleteState = {
    editor,
    blockId,
    tokenStart: token.start,
    cursorEnd,
    selectedIndex: 0,
    suggestions,
  };
  const menu = getQueryAutocompleteMenu();
  // Si el foco ya está en el buscador del menú, no se pisa lo que escribe.
  if (queryAutocompleteSearch && document.activeElement !== queryAutocompleteSearch) {
    queryAutocompleteSearch.value = token.token;
  }
  renderQueryMenuOptions(suggestions, 0);

  menu.hidden = false;
  const left = Math.max(8, Math.min(caretRect.left, window.innerWidth - 320));
  const top = Math.min(caretRect.bottom + 4, window.innerHeight - menu.offsetHeight - 8);
  menu.style.left = `${left}px`;
  menu.style.top = `${Math.max(8, top)}px`;
}

/**
 * Sustituye el token actual por la sugerencia. Se escribe en el DOM del editor
 * y se emite `input` para que el guardado diferido y el render de Markdown
 * sigan el mismo camino que una tecla.
 */
function completeQuerySuggestion(insert: string): void {
  const state = queryAutocompleteState;
  if (!state) return;
  const content = serializeEditorContent(state.editor);
  const nextContent =
    content.slice(0, state.tokenStart) + insert + content.slice(state.cursorEnd);
  state.editor.focus();
  state.editor.textContent = nextContent;
  setCaretOffset(state.editor, state.tokenStart + insert.length);
  state.editor.dispatchEvent(
    new InputEvent("input", { bubbles: true, inputType: "insertText", data: insert })
  );
  updateQueryAutocomplete(state.editor, state.blockId);
}

/** Abre el bloque `{{query}}` en edición con el token elegido y su menú. */
function openQueryStarter(blockId: string, token: string): void {
  const page = findPageForBlock(blockId);
  const location = page ? findNodeLocation(page.blocks, blockId) : null;
  if (!page || !location) return;
  const node = location.parentList[location.index];
  setVisibleBlockContent(node, token ? `{{query ${token}}}` : "{{query }}");
  void vault.savePage(page);
  renderBlocksTree();
  const item = [...document.querySelectorAll<HTMLElement>(".block-item")]
    .find((candidate) => candidate.dataset.id === blockId);
  const editor = item?.querySelector<HTMLElement>(".block-editor");
  if (!editor) return;
  editor.focus();
  // El foco puede conservar el contenedor ya renderizado: se deja el texto
  // crudo (coincide con lo guardado) para poder autocompletar sobre él.
  const raw = token ? `{{query ${token}}}` : "{{query }}";
  editor.textContent = raw;
  // El caret va DENTRO de la query (antes de `}}`), que es donde se escribe.
  setCaretOffset(editor, raw.endsWith("}}") ? raw.length - 2 : raw.length);
  updateQueryAutocomplete(editor, blockId);
  // El chip es una acción gráfica: el foco pasa al buscador del menú.
  queryAutocompleteSearch?.focus();
}

function getCaretOffset(element: HTMLElement): number {
  let offset = 0;
  const sel = window.getSelection();
  if (sel && sel.rangeCount > 0) {
    const range = sel.getRangeAt(0);
    const preCaretRange = range.cloneRange();
    preCaretRange.selectNodeContents(element);
    preCaretRange.setEnd(range.endContainer, range.endOffset);
    offset = serializeEditorNode(preCaretRange.cloneContents()).length;
  }
  return offset;
}

function getRenderedCaretOffset(element: HTMLElement): number {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return getCaretOffset(element);
  const range = selection.getRangeAt(0);
  const endpoint = range.endContainer;
  if (!element.contains(endpoint) && endpoint !== element) return getCaretOffset(element);

  let offset = 0;
  let found = false;
  const visit = (node: Node): void => {
    if (found) return;
    if (node === endpoint) {
      if (node.nodeType === Node.TEXT_NODE) {
        offset += Math.min(range.endOffset, node.textContent?.length || 0);
      } else {
        for (let index = 0; index < Math.min(range.endOffset, node.childNodes.length); index += 1) {
          offset += serializeEditorNode(node.childNodes[index]).length;
        }
      }
      found = true;
      return;
    }
    if (node.nodeType === Node.TEXT_NODE) {
      offset += node.textContent?.length || 0;
      return;
    }
    if (
      node instanceof HTMLElement &&
      (node.dataset.mathSource !== undefined || node.dataset.codeSource !== undefined)
    ) {
      offset += serializeEditorNode(node).length;
      return;
    }
    if (node instanceof HTMLElement && node.classList.contains("wikilink-anchor")) {
      offset += serializeEditorNode(node).length;
      return;
    }
    if (node instanceof HTMLBRElement) {
      offset += serializeEditorNode(node).length;
      return;
    }

    const delimiters = node instanceof HTMLElement
      ? node.tagName === "STRONG" ? ["**", "**"]
        : node.tagName === "EM" ? ["*", "*"]
          : node.tagName === "U" ? ["<u>", "</u>"]
            : node.tagName === "MARK" ? ["==", "=="]
              : null
      : null;
    if (delimiters) offset += delimiters[0].length;
    for (const child of Array.from(node.childNodes)) {
      visit(child);
      if (found) return;
    }
    if (delimiters) offset += delimiters[1].length;
  };
  visit(element);
  return found ? offset : getCaretOffset(element);
}

function setCaretOffset(element: HTMLElement, offset: number) {
  const sel = window.getSelection();
  if (!sel) return;

  const range = document.createRange();
  let current = 0;
  let found = false;

  function traverse(node: Node) {
    if (found) return;
    if (node.nodeType === Node.TEXT_NODE) {
      const len = (node.textContent || "").length;
      if (current + len >= offset) {
        range.setStart(node, Math.min(offset - current, len));
        range.collapse(true);
        found = true;
        return;
      }
      current += len;
    } else if (
      node instanceof HTMLElement &&
      (node.dataset.mathSource !== undefined || node.dataset.codeSource !== undefined)
    ) {
      const atomicLength = serializeEditorNode(node).length;
      if (offset <= current + atomicLength) {
        if (offset - current > atomicLength / 2) range.setStartAfter(node);
        else range.setStartBefore(node);
        range.collapse(true);
        found = true;
        return;
      }
      current += atomicLength;
    } else if (node instanceof HTMLElement && node.classList.contains("wikilink-anchor")) {
      const linkLength = serializeEditorNode(node).length;
      if (offset <= current + linkLength) {
        if (offset - current > linkLength / 2) range.setStartAfter(node);
        else range.setStartBefore(node);
        range.collapse(true);
        found = true;
        return;
      }
      current += linkLength;
    } else if (node instanceof HTMLImageElement && node.dataset.markdownSource) {
      const imageLength = serializeEditorNode(node).length;
      if (offset <= current + imageLength) {
        range.setStartBefore(node);
        range.collapse(true);
        found = true;
        return;
      }
      current += imageLength;
    } else if (node instanceof HTMLBRElement) {
      if (offset <= current + 1) {
        range.setStartBefore(node);
        range.collapse(true);
        found = true;
        return;
      }
      current += 1;
    } else {
      for (let i = 0; i < node.childNodes.length; i++) {
        traverse(node.childNodes[i]);
      }
    }
  }

  traverse(element);
  if (!found) {
    range.selectNodeContents(element);
    range.collapse(false);
  }

  sel.removeAllRanges();
  sel.addRange(range);
}

function setVisibleBlockContent(node: BlockNode, text: string): void {
  const { properties } = splitBlockProperties(node.content);
  const { prefix } = splitTaskPrefix(splitBlockProperties(node.content).text);
  node.content = `${prefix}${text}${properties.length ? `\n${properties.join("\n")}` : ""}`;
}

function ensureBlockCreatedAt(node: BlockNode): void {
  const { text, properties } = splitBlockProperties(node.content);
  if (properties.some((property) => /^created-at::/i.test(property))) return;
  properties.push(`created-at:: ${new Date().toISOString()}`);
  node.content = `${text}${text && properties.length ? "\n" : ""}${properties.join("\n")}`;
}

function cloneImageOcclusionRegion(region: ImageOcclusionRegion): ImageOcclusionRegion {
  return {
    ...region,
    ...(region.points ? { points: region.points.map(({ x, y }) => ({ x, y })) } : {}),
  };
}

function saveBlockImageOcclusions(
  node: BlockNode,
  source: string,
  regions: ImageOcclusionRegion[]
): void {
  node.content = saveBlockImageOcclusionsInContent(node.content, source, regions);
}

function imageAbsolutePath(source: string): string | null {
  const resolvedPath = resolvedImagePaths.get(source);
  if (resolvedPath) return resolvedPath;
  const localSource = source.startsWith("file://")
    ? decodeURIComponent(new URL(source).pathname)
    : source;
  const root = vault.getActiveRootPath();
  const candidatePath = /^(?:\/|[a-z]:[\\/])/i.test(localSource)
    ? localSource
    : root
      ? `${root.replace(/[\\/]+$/, "")}/${localSource.replace(/^[\\/]+/, "")}`
      : "";
  if (!candidatePath) return null;
  const slashPath = candidatePath.replace(/\\/g, "/");
  const driveMatch = slashPath.match(/^([a-z]:)\/?/i);
  const rooted = slashPath.startsWith("/") || driveMatch !== null;
  const pathBody = driveMatch ? slashPath.slice(driveMatch[0].length) : slashPath.replace(/^\/+/, "");
  const segments: string[] = [];
  pathBody.split("/").forEach((segment) => {
    if (!segment || segment === ".") return;
    if (segment === "..") {
      if (segments.length > 0 && segments[segments.length - 1] !== "..") segments.pop();
      else if (!rooted) segments.push(segment);
      return;
    }
    segments.push(segment);
  });
  const absolutePath = driveMatch
    ? `${driveMatch[1]}/${segments.join("/")}`
    : rooted
      ? `/${segments.join("/")}`
      : segments.join("/");
  return absolutePath || null;
}

function imageSourceUrl(source: string): string | null {
  if (isWebAttachmentSource(source)) return null; // requiere resolución async
  const remote = resolveAllowedRemoteImageUrl(source, window.location.href);
  if (remote) return remote;
  if (isRemoteImageSource(source)) return null;
  if (/^(?:javascript:|data:|vbscript:)/i.test(source)) return null;
  if (!isTauri()) return source;

  const absolutePath = imageAbsolutePath(source);
  if (!absolutePath) return null;
  return convertFileSrc(absolutePath);
}

async function resolveImageUrl(source: string): Promise<string | null> {
  if (!isTauri() && isWebAttachmentSource(source)) return getWebAttachmentUrl(source);
  const remote = resolveAllowedRemoteImageUrl(source, window.location.href);
  if (remote) return remote;
  if (isRemoteImageSource(source)) return null;
  if (/^(?:javascript:|data:|vbscript:)/i.test(source)) return null;
  if (!isTauri()) return imageSourceUrl(source);

  let decodedSource = source;
  try {
    decodedSource = source.startsWith("file://")
      ? decodeURIComponent(new URL(source).pathname)
      : decodeURIComponent(source);
  } catch (error) {
    if (error instanceof URIError) {
      console.warn(`La ruta de imagen contiene escapes URI inválidos: ${source}`);
    } else {
      throw error;
    }
  }
  const root = vault.getActiveRootPath();
  const sourcePath = /^(?:\/|[a-z]:[\\/])/i.test(decodedSource) || source.startsWith("file://")
    ? imageAbsolutePath(decodedSource) || decodedSource
    : root
      ? await join(root, decodedSource.replace(/^\.\//, "").replace(/\\/g, "/"))
      : decodedSource;
  if (platform() === "linux") {
    const cacheKey = `${root}\0${source}`;
    const cachedBlobUrl = resolvedImageFallbackUrls.get(cacheKey);
    if (cachedBlobUrl) return cachedBlobUrl;
    const bytes = await invoke<number[]>("read_image_data", { source: sourcePath });
    const blobUrl = createImageBlobUrl(bytes, imageExtension(decodedSource) || "png");
    resolvedImageFallbackUrls.set(cacheKey, blobUrl);
    return blobUrl;
  }
  const absolutePath = resolvedImagePaths.get(source) || resolvedImagePaths.get(decodedSource) ||
    await invoke<string>("resolve_image_path", { source: sourcePath });
  resolvedImagePaths.set(source, absolutePath);
  resolvedImagePaths.set(decodedSource, absolutePath);
  return convertFileSrc(absolutePath);
}

async function imageUrlLoads(url: string): Promise<void> {
  if (!(await probeImageUrl(url))) {
    throw new Error(`No se pudo cargar la imagen desde ${url}`);
  }
}

async function resolveDisplayImageUrl(source: string): Promise<string> {
  const cacheKey = `${vault.getActiveRootPath()}\0${source}`;
  const cachedFallbackUrl = resolvedImageFallbackUrls.get(cacheKey);
  if (cachedFallbackUrl) return cachedFallbackUrl;

  let assetError: unknown;
  try {
    const assetUrl = await resolveImageUrl(source);
    if (assetUrl) {
      await imageUrlLoads(assetUrl);
      return assetUrl;
    }
  } catch (error) {
    assetError = error;
  }

  if (isTauri()) {
    try {
      const bytes = await invoke<number[]>("read_image_data", { source });
      const extension = imageExtension(source) || "png";
      const blobUrl = createImageBlobUrl(bytes, extension);
      try {
        await imageUrlLoads(blobUrl);
      } catch (error) {
        URL.revokeObjectURL(blobUrl);
        throw error;
      }
      resolvedImageFallbackUrls.set(cacheKey, blobUrl);
      return blobUrl;
    } catch (error) {
      throw new Error(
        `Fallaron la URL de recurso y la lectura nativa de la imagen: ${source}. ` +
        `Recurso: ${String(assetError)}. Lectura nativa: ${String(error)}`
      );
    }
  }

  throw assetError instanceof Error
    ? assetError
    : new Error(`No se pudo resolver la imagen: ${source}`);
}

/**
 * Resuelve las imágenes de los bullets hijos de una flashcard. El HTML del
 * manager solo puede llevar la ruta del vault en `data-image-source`: el
 * WebView no la entendería como `src`, así que se usa el mismo resolvedor que
 * ya emplean el editor y las tarjetas de oclusión.
 */
function hydrateCardImages(container: HTMLElement | null): void {
  if (!container) return;
  for (const image of Array.from(container.querySelectorAll<HTMLImageElement>("img[data-image-source]"))) {
    const source = image.dataset.imageSource;
    if (!source) continue;
    void resolveDisplayImageUrl(source).then(
      (url) => { if (url) image.src = url; },
      (error) => console.debug("No se pudo cargar una imagen de la tarjeta:", source, error)
    );
  }
}

function clearResolvedImages(): void {
  resolvedImagePaths.clear();
  resolvedImageFallbackUrls.forEach((url) => URL.revokeObjectURL(url));
  resolvedImageFallbackUrls.clear();
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("No se pudo leer la imagen seleccionada."));
    }, { once: true });
    reader.addEventListener("error", () => reject(reader.error || new Error("Error al leer la imagen.")), { once: true });
    reader.readAsDataURL(file);
  });
}

function imageExtension(fileName: string): string | null {
  const cleanFileName = fileName.split(/[?#]/, 1)[0];
  if (!IMAGE_EXTENSION_PATTERN.test(cleanFileName)) return null;
  return cleanFileName.slice(cleanFileName.lastIndexOf(".") + 1).toLowerCase();
}

function timestampImageFileName(extension: string): string {
  const now = new Date();
  const twoDigits = (value: number) => String(value).padStart(2, "0");
  const threeDigits = (value: number) => String(value).padStart(3, "0");
  const timestamp = [
    now.getFullYear(),
    twoDigits(now.getMonth() + 1),
    twoDigits(now.getDate()),
  ].join("") + "_" + [
    twoDigits(now.getHours()),
    twoDigits(now.getMinutes()),
    twoDigits(now.getSeconds()),
  ].join("") + threeDigits(now.getMilliseconds());
  return `img_${timestamp}.${extension}`;
}

function dataUrlToImageFile(source: string): File | null {
  const match = /^data:(image\/[a-z0-9.+-]+)((?:;[^,]*)?),([\s\S]*)$/i.exec(source.trim());
  if (!match) return null;
  const mime = match[1].toLowerCase();
  const extension = IMAGE_MIME_EXTENSIONS[mime];
  if (!extension) return null;
  try {
    let bytes: Uint8Array;
    if (/;\s*base64(?:;|$)/i.test(match[2])) {
      const binary = atob(match[3].replace(/\s/g, ""));
      bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    } else {
      bytes = new TextEncoder().encode(decodeURIComponent(match[3]));
    }
    return new File([bytes.buffer as ArrayBuffer], timestampImageFileName(extension), { type: mime });
  } catch (error) {
    console.error("No se pudo convertir una imagen del portapapeles:", error);
    return null;
  }
}

function fileUrlToLocalPath(source: string): string | null {
  try {
    const url = new URL(source);
    if (url.protocol !== "file:") return null;
    let path = decodeURIComponent(url.pathname);
    if (/^\/[a-z]:\//i.test(path)) path = path.slice(1);
    return path || null;
  } catch {
    return null;
  }
}

async function readLimitedImageBlob(response: Response): Promise<Blob> {
  if (!response.body) {
    const blob = await response.blob();
    if (blob.size > MAX_REMOTE_IMAGE_BYTES) {
      throw new Error("La imagen remota es demasiado grande.");
    }
    return blob;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > MAX_REMOTE_IMAGE_BYTES) {
        await reader.cancel();
        throw new Error("La imagen remota es demasiado grande.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const contentType = (response.headers.get("content-type") || "").split(";")[0].trim();
  return new Blob(chunks as BlobPart[], { type: contentType });
}

async function imageSourceToFile(source: string): Promise<File | null> {
  const trimmed = source.trim();
  if (!trimmed) return null;
  if (/^data:image\//i.test(trimmed)) return dataUrlToImageFile(trimmed);
  // Se descarga la URL canónica devuelta por el saneador, la misma que se ha
  // validado, no la cadena original del portapapeles.
  const safeUrl = sanitizeRemoteImageUrl(trimmed, window.location.href);
  if (!safeUrl) {
    throw new Error("URL no permitida por motivos de seguridad.");
  }

  if (isTauri()) {
    // El WebView no puede elegir la IP de la conexión: Rust revalida la URL y
    // usa `resolve_to_addrs` con las IPs ya comprobadas (sin TOCTOU ni
    // DNS rebinding), manteniendo Host/SNI/certificado del hostname original.
    const payload = await fetchRemoteImageCmd(safeUrl);
    const bytes = new Uint8Array(payload.bytes);
    const extension = IMAGE_MIME_EXTENSIONS[payload.contentType]
      || imageExtension(new URL(safeUrl).pathname)
      || "png";
    return new File([bytes.buffer as ArrayBuffer], timestampImageFileName(extension), {
      type: payload.contentType,
    });
  }

  // Modo web puro: no hay backend que fije la IP; se conserva el saneado de
  // frontend, sin redirecciones y con cota de bytes.
  const response = await fetch(safeUrl, {
    redirect: "error",
    credentials: "omit",
    referrerPolicy: "no-referrer",
    headers: { Accept: "image/*" },
  });
  if (!response.ok) throw new Error(`La imagen respondió con ${response.status}.`);
  const declaredLength = Number(response.headers.get("content-length") || "");
  if (Number.isFinite(declaredLength) && declaredLength > MAX_REMOTE_IMAGE_BYTES) {
    throw new Error("La imagen remota es demasiado grande.");
  }
  const blob = await readLimitedImageBlob(response);
  if (!blob.type.startsWith("image/")) {
    throw new Error(`El contenido descargado no es una imagen (${blob.type || "sin tipo"}).`);
  }
  const extension = IMAGE_MIME_EXTENSIONS[blob.type]
    || imageExtension(new URL(safeUrl).pathname)
    || "png";
  return new File([blob], timestampImageFileName(extension), { type: blob.type });
}

async function insertClipboardImageSource(source: string, blockId: string, page?: PageData): Promise<void> {
  const targetPage = page || findPageForBlock(blockId) || currentPage;
  if (!findNodeLocation(targetPage.blocks, blockId)) {
    showToast("No se encontró el bloque donde insertar la imagen.");
    return;
  }

  const localPath = /^file:/i.test(source)
    ? fileUrlToLocalPath(source)
    : isTauri() && /^(?:\/|[a-z]:[\\/])/i.test(source) && imageExtension(source) !== null
      ? source
      : null;
  if (localPath) {
    if (!isTauri()) {
      showToast("La imagen del portapapeles solo se puede leer en la aplicación de escritorio.");
      return;
    }
    await insertDroppedImagePath(localPath, blockId, targetPage);
    return;
  }

  try {
    const file = await imageSourceToFile(source);
    if (!file) {
      showToast("No se pudo leer la imagen del portapapeles.");
      return;
    }
    await insertImageFile(file, blockId, false, targetPage);
  } catch (error) {
    console.error("No se pudo importar la imagen pegada desde el portapapeles:", error);
    showToast("No se pudo descargar la imagen pegada. Prueba a copiarla como archivo o a arrastrarla desde una carpeta.");
  }
}

async function insertImageBlock(source: string, fileName: string, blockId: string, page?: PageData): Promise<string> {
  const targetPage = page || findPageForBlock(blockId) || currentPage;
  const previousTree = targetPage.blocks;
  const targetLocation = findNodeLocation(previousTree, blockId);
  if (!targetLocation) throw new Error("No se encontró el bloque donde insertar la imagen.");
  const targetNode = targetLocation.parentList[targetLocation.index];
  const cursorOffset = getVisibleBlockContent(targetNode.content).length;
  const alt = fileName.replace(/\.[^.]+$/, "").replace(/[\[\]()\\]/g, "_") || "imagen";
  const result = insertImageBlockAfter(previousTree, blockId, source, alt);
  if (!result) throw new Error("No se encontró el bloque donde insertar la imagen.");

  // Si el bullet sobre el que se pegó estaba vacío, se sustituye por la imagen
  // en vez de dejar un bullet en blanco encima de ella.
  const wasEmptyBullet =
    targetNode.type === "text" &&
    getVisibleBlockContent(targetNode.content).trim() === "" &&
    targetNode.children.length === 0 &&
    splitBlockProperties(targetNode.content).properties.length === 0;

  targetPage.blocks = wasEmptyBullet
    ? removeBlock(result.newTree, blockId)
    : result.newTree;
  cursorState = wasEmptyBullet
    ? { blockId: result.newBlockId, offset: 0 }
    : { blockId, offset: cursorOffset };
  try {
    await vault.savePage(targetPage);
    renderBlocksTree();
    return result.newBlockId;
  } catch (error) {
    targetPage.blocks = previousTree;
    cursorState = null;
    renderBlocksTree();
    try {
      await vault.savePage(targetPage);
    } catch (rollbackError) {
      console.error("No se pudo restaurar la página tras fallar la inserción de imagen:", rollbackError);
    }
    throw error;
  }
}

function supportedImageExtension(file: File): string | null {
  if (file.type) return IMAGE_MIME_EXTENSIONS[file.type] || null;
  return imageExtension(file.name);
}

async function convertImageFileToPng(file: File): Promise<File | null> {
  if (file.type && !file.type.startsWith("image/")) return null;
  try {
    const bitmap = await createImageBitmap(file);
    try {
      if (bitmap.width <= 0 || bitmap.height <= 0) return null;
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const context = canvas.getContext("2d");
      if (!context) return null;
      context.drawImage(bitmap, 0, 0);
      const blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, "image/png");
      });
      if (!blob) return null;
      return new File([blob], timestampImageFileName("png"), { type: "image/png" });
    } finally {
      bitmap.close();
    }
  } catch {
    return null;
  }
}

async function insertImageFile(file: File, blockId: string, openOcclusionAfterInsert = false, page?: PageData): Promise<void> {
  const targetPage = page || findPageForBlock(blockId) || currentPage;
  let uploadFile = file;
  let extension = supportedImageExtension(uploadFile);
  if (!extension) {
    const converted = await convertImageFileToPng(file);
    if (!converted) {
      showToast("Formato de imagen no compatible. Usa PNG, JPG, WEBP, GIF, BMP o SVG.");
      return;
    }
    uploadFile = converted;
    extension = "png";
  }
  if (!findNodeLocation(targetPage.blocks, blockId)) {
    showToast("No se encontró el bloque donde insertar la imagen.");
    return;
  }
  const sizeLimit = isTauri() ? 5 * 1024 * 1024 : 512 * 1024;
  if (uploadFile.size === 0 || uploadFile.size > sizeLimit) {
    showToast(`La imagen debe pesar menos de ${isTauri() ? "5 MB" : "512 KB"} en este entorno.`);
    return;
  }

  try {
    let source: string;
    if (isTauri()) {
      const bytes = Array.from(new Uint8Array(await uploadFile.arrayBuffer()));
      const fileName = timestampImageFileName(extension);
      const savedImage = await invoke<SavedImagePath>("save_image", { fileName, bytes });
      source = savedImage.relativePath;
      resolvedImagePaths.set(source, savedImage.absolutePath);
    } else {
      // Modo web: guardar como attachment con ruta virtual, nunca base64 en
      // el contenido del bloque (apps similares).
      source = await saveWebAttachment(uploadFile, extension);
    }

    const insertedBlockId = await insertImageBlock(source, uploadFile.name, blockId, targetPage);
    showToast("Imagen insertada en el bloque.");
    if (openOcclusionAfterInsert && insertedBlockId) {
      openImageOcclusionEditor(insertedBlockId, source);
    }
  } catch (error) {
    console.error("No se pudo insertar la imagen:", error);
    showToast("No se pudo guardar la imagen en el vault.");
  }
}

async function insertPdfTextIntoEditor(text: string, source: string): Promise<void> {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return;

  const cursorBlockId = cursorState?.blockId;
  const targetBlockId = cursorBlockId && findNodeLocation(currentPage.blocks, cursorBlockId)
    ? cursorBlockId
    : getAllBlocksFlat(currentPage.blocks).slice(-1)[0]?.id;
  if (!targetBlockId) {
    throw new Error("No hay ningún bloque en la nota activa.");
  }

  const safeSource = source.replace(/\s+/g, " ").trim();
  const block: BlockNode = {
    id: generateId(),
    type: "text",
    content: `${cleaned}\npdf-source:: ${safeSource}`,
    children: [],
    collapsed: false,
  };
  const previousTree = currentPage.blocks;
  const newTree = insertBlocksAfter(previousTree, targetBlockId, [block]);
  if (!newTree) throw new Error("No se encontró el bloque donde insertar el texto.");

  currentPage.blocks = newTree;
  try {
    await vault.savePage(currentPage, true);
    renderBlocksTree();
    showToast("Texto del PDF insertado en la nota.");
  } catch (error) {
    currentPage.blocks = previousTree;
    renderBlocksTree();
    throw error;
  }
}

async function insertPdfCaptureIntoEditor(
  bytes: Uint8Array,
  fileName: string,
  openOcclusion: boolean,
): Promise<void> {
  const cursorBlockId = cursorState?.blockId;
  const targetBlockId = cursorBlockId && findNodeLocation(currentPage.blocks, cursorBlockId)
    ? cursorBlockId
    : getAllBlocksFlat(currentPage.blocks).slice(-1)[0]?.id;
  if (!targetBlockId) {
    throw new Error("No hay ningún bloque en la nota activa.");
  }

  const savedImage = await invoke<SavedImagePath>("pdf_save_capture", {
    fileName,
    bytes: Array.from(bytes),
  });
  resolvedImagePaths.set(savedImage.relativePath, savedImage.absolutePath);
  const insertedBlockId = await insertImageBlock(
    savedImage.relativePath,
    fileName,
    targetBlockId,
    currentPage,
  );
  showToast(
    openOcclusion
      ? "Captura insertada. Dibuja las áreas que quieras ocultar."
      : "Captura del PDF insertada en la nota.",
  );
  if (openOcclusion && insertedBlockId) {
    openImageOcclusionEditor(insertedBlockId, savedImage.relativePath);
  }
}

function confirmPdfDeletion(item: PdfListItem): Promise<boolean> {
  if (item.linked) {
    const message = item.missing
      ? `El enlace a «${item.title}» apunta a un archivo que ya no existe. ¿Quitar el enlace?`
      : `Se quitará «${item.title}» de Documentos. El PDF original seguirá en su ubicación y no se borrará.`;
    return confirmAction(message, "Quitar enlace");
  }
  return confirmAction(
    `Se eliminará «${item.title}» de la biblioteca del vault. Esta acción no se puede deshacer.`,
    "Eliminar PDF",
  );
}

/* ==================== BIBLIOGRAFÍA ==================== */

/**
 * Cada recurso vive en `bibliografia/<título>.md`. El título de la nota es el
 * nombre del archivo, así que se sanea y se desambigua antes de crearlo.
 */
function uniqueBibliographyTitle(rawTitle: string): string {
  const safe = sanitizeDeckTitle(rawTitle) || "Sin título";
  const pages = vault.getPages();
  const exists = (candidate: string): boolean => {
    const path = `bibliografia/${candidate}.md`.toLowerCase();
    const normalized = normalizeDeckTitle(candidate).toLowerCase();
    return pages.some(
      (page) =>
        page.path.toLowerCase() === path ||
        normalizeDeckTitle(page.title).toLowerCase() === normalized
    );
  };
  let title = safe;
  let counter = 2;
  while (exists(title)) title = `${safe} (${counter++})`;
  return title;
}

async function createBibliographyResource(
  input: CreateBibliographyInput
): Promise<BibliographyItem> {
  const title = uniqueBibliographyTitle(input.title);
  const now = Date.now();
  const page: PageData = {
    id: `p-${Math.random().toString(36).slice(2, 9)}`,
    title,
    path: `bibliografia/${title}.md`,
    updatedAt: new Date(now).toISOString().replace("T", " ").substring(0, 16),
    updatedAtMs: now,
    createdAtMs: now,
    revisions: [],
    frontmatter: createBibliographyFrontmatter({ ...input, title }),
    blocks: [
      {
        id: generateId(),
        type: "text",
        content: "",
        children: [],
        collapsed: false,
      },
    ],
  };
  await vault.savePage(page);
  return bibliographyItemFromPage(page);
}

async function updateBibliographyResource(
  item: BibliographyItem,
  patch: BibliographyPatch
): Promise<BibliographyItem> {
  const page = await vault.ensurePageLoaded(item.page);
  page.frontmatter = applyBibliographyPatch(page.frontmatter, patch);
  await vault.savePage(page);
  return bibliographyItemFromPage(page);
}

async function deleteBibliographyResource(item: BibliographyItem): Promise<void> {
  const wasOpen = currentPage.id === item.page.id;
  vault.deletePage(item.page.id);
  if (wasOpen) {
    currentPage = vault.getPages()[0] || vault.createPage("Bienvenido");
  }
  renderSidebar();
  if (currentView === "all-pages") renderAllPagesView();
}

async function createBibliographyLinkedNote(
  item: BibliographyItem,
  rawTitle: string
): Promise<PageData> {
  const title = sanitizeDeckTitle(rawTitle);
  if (!title) throw new Error("El título de la nota no es válido.");
  if (vault.getPageByTitle(title)) throw new Error("Ya existe una página con ese título.");

  const page = vault.createPage(title);
  page.frontmatter = createBibliographyNoteFrontmatter(item.page.title);
  page.blocks = [
    {
      id: generateId(),
      type: "text",
      content: bibliographyWikilink(item.page.title),
      children: [],
      collapsed: false,
    },
    {
      id: generateId(),
      type: "text",
      content: "",
      children: [],
      collapsed: false,
    },
  ];
  await vault.savePage(page);
  return page;
}

/** Mantiene el vínculo de las notas hijas cuando se renombra el recurso. */
async function updateBibliographyNoteParents(
  oldTitle: string,
  newTitle: string
): Promise<void> {
  const notes = vault
    .getPages()
    .filter(
      (page) =>
        page.title !== newTitle &&
        isBibliographyNotePage(page) &&
        bibliographyNoteParent(page) === oldTitle
    );
  for (const note of notes) {
    try {
      const page = await vault.ensurePageLoaded(note);
      page.frontmatter = setBibliographyNoteParent(page.frontmatter, newTitle);
      await vault.savePage(page);
    } catch (error) {
      console.error("No se pudo actualizar la nota hija de bibliografía:", error);
    }
  }
}

async function uploadBibliographyCover(file: File): Promise<string | null> {
  let uploadFile = file;
  let extension = supportedImageExtension(uploadFile);
  if (!isTauri()) {
    const safeCover = await normalizeRasterImageFile(file);
    if (!safeCover) {
      showToast(translate("Formato de imagen no compatible. Usa PNG, JPG, WEBP, GIF o BMP."));
      return null;
    }
    uploadFile = safeCover;
  } else if (!extension) {
    const converted = await convertImageFileToPng(file);
    if (!converted) {
      showToast(translate("Formato de imagen no compatible. Usa PNG, JPG, WEBP, GIF, BMP o SVG."));
      return null;
    }
    uploadFile = converted;
    extension = "png";
  }
  const sizeLimit = isTauri() ? 5 * 1024 * 1024 : 512 * 1024;
  if (uploadFile.size === 0 || uploadFile.size > sizeLimit) {
    showToast(
      `${translate("La imagen debe pesar menos de")} ${isTauri() ? "5 MB" : "512 KB"} ${translate(
        "en este entorno."
      )}`
    );
    return null;
  }
  try {
    if (!isTauri()) return await fileToDataUrl(uploadFile);
    const bytes = Array.from(new Uint8Array(await uploadFile.arrayBuffer()));
    const savedImage = await invoke<SavedImagePath>("save_image", {
      fileName: timestampImageFileName(extension ?? "png"),
      bytes,
    });
    resolvedImagePaths.set(savedImage.relativePath, savedImage.absolutePath);
    return savedImage.relativePath;
  } catch (error) {
    console.error("No se pudo guardar la portada de la bibliografía:", error);
    showToast(translate("No se pudo guardar la portada en el vault."));
    return null;
  }
}

async function resolveBibliographyCover(source: string): Promise<string | null> {
  try {
    return await resolveImageUrl(source);
  } catch (error) {
    console.error("No se pudo resolver la portada de la bibliografía:", error);
    return null;
  }
}

function createBibliographyHost(): BibliographyHost {
  return {
    getPages: () => vault.getPages(),
    createItem: (input) => createBibliographyResource(input),
    updateItem: (item, patch) => updateBibliographyResource(item, patch),
    deleteItem: (item) => deleteBibliographyResource(item),
    createLinkedNote: (item, title) => createBibliographyLinkedNote(item, title),
    openPage: (page) => {
      void openPage(page);
    },
    uploadCover: (file) => uploadBibliographyCover(file),
    resolveImage: (source) => resolveBibliographyCover(source),
    lookup: (query, mode) => lookupBibliography(query, mode),
    confirmDelete: (item) =>
      confirmAction(
        `${translate("Se eliminará de la bibliografía:")} «${item.page.title}». ${translate(
          "La nota Markdown y sus datos se borrarán del vault."
        )}`,
        translate("Eliminar recurso")
      ),
    notify: (message) => showToast(message),
  };
}


async function insertDroppedImagePath(sourcePath: string, blockId: string, page?: PageData): Promise<void> {
  const targetPage = page || findPageForBlock(blockId) || currentPage;
  const fileName = sourcePath.split(/[\\/]/).pop() || "";
  const extension = imageExtension(fileName);
  if (!extension) return;
  if (!isTauri()) return;
  if (!findNodeLocation(targetPage.blocks, blockId)) {
    showToast("No se encontró el bloque donde insertar la imagen.");
    return;
  }

  try {
    const savedImage = await invoke<SavedImagePath>("save_dropped_image", {
      sourcePath,
      fileName: timestampImageFileName(extension),
    });
    resolvedImagePaths.set(savedImage.relativePath, savedImage.absolutePath);
    await insertImageBlock(savedImage.relativePath, fileName, blockId, targetPage);
    showToast("Imagen copiada a assets/ e insertada en el bloque.");
  } catch (error) {
    console.error("No se pudo copiar la imagen arrastrada al vault:", error);
    showToast("No se pudo copiar la imagen al vault. Comprueba su formato y tamaño (máximo 5 MB).");
  }
}

function editorFromDropTarget(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  return target.closest<HTMLElement>(".block-editor, .block-item[data-id]");
}

let lastClipboardImagePasteAt = 0;
let lastClipboardTextPasteAt = 0;
let nativeClipboardPasteInFlight = false;

async function nativeClipboardImageFile(): Promise<File | null> {
  if (!isTauri()) return null;
  let clipboardImage: Awaited<ReturnType<typeof readClipboardImage>> | null = null;
  try {
    clipboardImage = await readClipboardImage();
    const [{ width, height }, rgba] = await Promise.all([
      clipboardImage.size(),
      clipboardImage.rgba(),
    ]);
    if (width <= 0 || height <= 0 || rgba.byteLength !== width * height * 4) return null;

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.putImageData(new ImageData(new Uint8ClampedArray(rgba), width, height), 0, 0);
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, "image/png");
    });
    if (!blob) return null;
    return new File([blob], timestampImageFileName("png"), { type: "image/png" });
  } catch {
    // Es normal que el portapapeles no contenga una imagen (por ejemplo, al pegar texto).
    return null;
  } finally {
    if (clipboardImage) {
      await clipboardImage.close().catch(() => undefined);
    }
  }
}

async function pasteNativeClipboardImage(blockId: string, force = false, page?: PageData): Promise<boolean> {
  if (!isTauri() || nativeClipboardPasteInFlight) return false;
  if (
    !force &&
    (Date.now() - lastClipboardImagePasteAt < 800 || Date.now() - lastClipboardTextPasteAt < 800)
  ) {
    return false;
  }

  nativeClipboardPasteInFlight = true;
  try {
    const file = await nativeClipboardImageFile();
    if (!file) return false;
    if (
      !force &&
      (Date.now() - lastClipboardImagePasteAt < 1200 || Date.now() - lastClipboardTextPasteAt < 1200)
    ) {
      return false;
    }
    await insertImageFile(file, blockId, false, page);
    lastClipboardImagePasteAt = Date.now();
    return true;
  } finally {
    nativeClipboardPasteInFlight = false;
  }
}

async function insertClipboardImageFile(file: File, blockId: string, page?: PageData): Promise<void> {
  if (supportedImageExtension(file)) {
    await insertImageFile(file, blockId, false, page);
    return;
  }

  if (isTauri()) {
    if (nativeClipboardPasteInFlight || Date.now() - lastClipboardImagePasteAt < 800) return;
    if (await pasteNativeClipboardImage(blockId, true, page)) return;
  }

  const converted = await convertImageFileToPng(file);
  if (!converted) {
    showToast("Formato de imagen no compatible. Usa PNG, JPG, WEBP, GIF, BMP o SVG.");
    return;
  }
  await insertImageFile(converted, blockId, false, page);
}

function clipboardImageFile(clipboard: DataTransfer | null): File | null {
  if (!clipboard) return null;
  const directFile = Array.from(clipboard.files || []).find((candidate) =>
    candidate.type.startsWith("image/") || imageExtension(candidate.name) !== null
  );
  if (directFile) return directFile;

  return Array.from(clipboard.items || [])
    .filter((item) => item.kind === "file")
    .map((item) => item.getAsFile())
    .find((candidate): candidate is File =>
      candidate !== null &&
      (candidate.type.startsWith("image/") || imageExtension(candidate.name) !== null)
    ) || null;
}

function clipboardHtmlImageSource(clipboard: DataTransfer | null): string | null {
  const html = clipboard?.getData("text/html");
  if (html && DOMPurify.isSupported) {
    try {
      // DOMPurify es la única ruta: los regex de respaldo eran incompletos y
      // CodeQL los marcaba con razón. Solo se conserva el atributo src/srcset
      // de un <img>; el HTML saneado nunca se inserta en el DOM.
      const sanitizedHtml = DOMPurify.sanitize(html, {
        ALLOWED_TAGS: ["img"],
        ALLOWED_ATTR: ["src", "srcset"],
      });
      const documentFragment = new DOMParser().parseFromString(sanitizedHtml, "text/html");
      const image = documentFragment.querySelector("img");
      const source = image?.getAttribute("src")?.trim()
        || image?.getAttribute("srcset")?.split(",")[0]?.trim().split(/\s+/)[0]
        || "";
      if (source) {
        if (/^data:image\//i.test(source)) return source;
        // Solo imágenes remotas http(s) públicas; imageSourceToFile repite la
        // validación antes de descargar.
        if (isAllowedRemoteImageUrl(source, window.location.href)) {
          return new URL(source, window.location.href).href;
        }
      }
    } catch (error) {
      console.warn("No se pudo interpretar el HTML del portapapeles:", error);
    }
  }

  const uriList = clipboard?.getData("text/uri-list")
    ?.split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line && !line.startsWith("#"));
  if (uriList && (/^file:/i.test(uriList) || IMAGE_EXTENSION_PATTERN.test(uriList))) {
    return uriList;
  }

  const text = clipboard?.getData("text/plain")?.trim();
  if (
    text &&
    (
      /^data:image\//i.test(text) ||
      /^(?:blob:|https?:|file:)/i.test(text) ||
      (IMAGE_EXTENSION_PATTERN.test(text) && !/\s/.test(text))
    )
  ) {
    return text;
  }
  return null;
}

blocksContainer.addEventListener("dragover", (event: DragEvent) => {
  if (!event.dataTransfer?.types.includes("Files")) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = "copy";
});

blocksContainer.addEventListener("drop", (event: DragEvent) => {
  const files = Array.from(event.dataTransfer?.files || []).filter((file) =>
    imageExtension(file.name) !== null || file.type.startsWith("image/")
  );
  const editor = editorFromDropTarget(event.target);
  if (!files.length || !editor?.dataset.id) return;

  event.preventDefault();
  for (const file of files) void insertImageFile(file, editor.dataset.id);
});

// Con `dragDropEnabled: false` (necesario para el HTML5 DnD en Windows) el
// WebView gestiona los archivos soltados como un navegador: fuera del editor
// navegaría al archivo. Se cancela el gesto para conservar la app montada.
window.addEventListener("dragover", (event: DragEvent) => {
  if (!event.dataTransfer?.types.includes("Files")) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = "copy";
});

window.addEventListener("drop", (event: DragEvent) => {
  if (!event.dataTransfer?.types.includes("Files")) return;
  event.preventDefault();
});

function readEditorSelection(editor: HTMLElement, blockId: string): { start: number; end: number } | null {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null;

  const range = selection.getRangeAt(0);
  if (!editor.contains(range.startContainer) || !editor.contains(range.endContainer)) return null;

  const prefixRange = range.cloneRange();
  prefixRange.selectNodeContents(editor);
  prefixRange.setEnd(range.startContainer, range.startOffset);
  const start = serializeEditorNode(prefixRange.cloneContents()).length;
  const end = start + serializeEditorNode(range.cloneContents()).length;
  lastEditorSelection = { blockId, start, end };
  return { start, end };
}

/**
 * Inserta texto plano en la posición del caret del editor, sin HTML del
 * portapapeles: `insertText` escribe nodos de texto, y el contenido nuevo
 * vivirá en el modelo Markdown (con su saneado al renderizar).
 */
function pasteTextInputIntoEditor(editor: HTMLElement, text: string): void {
  const MAX_PASTE_TEXT_LENGTH = 200_000;
  if (text.length > MAX_PASTE_TEXT_LENGTH) {
    showToast(translate("El texto pegado era demasiado largo y se recortó."));
  }
  const bounded = text.length > MAX_PASTE_TEXT_LENGTH ? text.slice(0, MAX_PASTE_TEXT_LENGTH) : text;
  editor.focus();
  if (!document.execCommand("insertText", false, bounded)) {
    console.warn("No se pudo insertar el texto pegado.");
  }
}

function setContextSelection(editor: HTMLElement, blockId: string): void {
  const selection = readEditorSelection(editor, blockId) ||
    (lastEditorSelection?.blockId === blockId
      ? { start: lastEditorSelection.start, end: lastEditorSelection.end }
      : null);
  if (selection) {
    contextSelectionRange = selection;
    return;
  }
  // Sin selección se recuerda el caret: «Añadir ecuación» inserta ahí.
  const caret = getCaretOffset(editor);
  contextSelectionRange = { start: caret, end: caret };
}

/** Página que contiene un bloque, incluso si no es la página del editor principal. */
function findPageForBlock(blockId: string): PageData | null {
  if (findNodeLocation(currentPage.blocks, blockId)) return currentPage;
  if (contextTargetPage && findNodeLocation(contextTargetPage.blocks, blockId)) return contextTargetPage;
  for (const page of vault.getPages()) {
    if (findNodeLocation(page.blocks, blockId)) return page;
  }
  return null;
}

function getContextPage(): PageData {
  return contextTargetPage || currentPage;
}

/** Página a la que pertenece la selección actual de bullets. */
function getSelectionPage(): PageData {
  const firstSelected = selectedBulletIds[0];
  return (firstSelected && findPageForBlock(firstSelected)) || currentPage;
}

function getSelectedContextText(): string | null {
  if (!contextTargetBlockId) return null;
  const page = getContextPage();
  const location = findNodeLocation(page.blocks, contextTargetBlockId);
  if (!location) return null;
  const content = getVisibleBlockContent(location.parentList[location.index].content);
  const { start, end } = contextSelectionRange;
  return end > start && end <= content.length ? content.slice(start, end) : null;
}

function serializeBlockSubtree(block: BlockNode, depth = 0): string {
  const { text: rawText, properties } = splitBlockProperties(block.content);
  const visibleContent = rawText;
  const indentation = "  ".repeat(depth);
  let lines: string[];
  if (block.type === "image") {
    const [imageSource, ...extraLines] = visibleContent.split(/\r?\n/);
    lines = [`${indentation}- ![${block.imageAlt || "imagen"}](${imageSource})`];
    // El texto que acompaña a la imagen va en líneas continuadas del mismo
    // bullet, con sangría suficiente para que el parser lo reasocie a él.
    extraLines.forEach((line) => lines.push(`${indentation}  ${line}`));
  } else {
    lines = [`${indentation}- ${visibleContent}`];
  }
  properties.forEach((property) => lines.push(`${indentation}${property}`));
  block.children.forEach((child) => {
    lines.push(serializeBlockSubtree(child, depth + 1));
  });
  return lines.join("\n");
}

async function writeClipboardText(text: string): Promise<void> {
  // En Tauri la Clipboard API del WebView puede rechazar la escritura; el
  // plugin nativo es la ruta fiable (permiso `clipboard-manager:allow-write-text`).
  if (isTauri()) {
    try {
      await writeTauriClipboardText(text);
      return;
    } catch (error) {
      console.warn("El portapapeles nativo no está disponible; se intentará la API web:", error);
    }
  }
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
  } catch (error) {
    console.warn("El portapapeles moderno no está disponible; se intentará el respaldo:", error);
  }

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  const copied = document.execCommand("copy");
  textarea.remove();
  if (!copied) throw new Error("El WebView rechazó la copia al portapapeles.");
}

function parseBulletClipboard(markdown: string): BlockNode[] {
  const roots: BlockNode[] = [];
  const stack: Array<{ indent: number; block: BlockNode }> = [];
  let lastBlock: BlockNode | null = null;

  markdown.split(/\r?\n/).forEach((line) => {
    if (!line.trim()) return;
    const bullet = line.match(/^(\s*)(?:[-*+]|\d+\.)\s+(.*)$/);
    if (!bullet) {
      if (lastBlock && /^[\w-]+::\s*.*$/i.test(line.trim())) {
        lastBlock.content += `\n${line.trim()}`;
      } else if (lastBlock) {
        lastBlock.content += `\n${line.trim()}`;
      } else {
        const block: BlockNode = {
          id: generateId(),
          type: "text",
          content: line.trim(),
          children: [],
          collapsed: false,
        };
        roots.push(block);
        lastBlock = block;
      }
      return;
    }

    const indent = bullet[1].replace(/\t/g, "  ").length;
    const content = bullet[2];
    const image = getStandaloneMarkdownImage(content);
    const block: BlockNode = {
      id: generateId(),
      type: image ? "image" : "text",
      content: image ? imageBlockContent(image) : content,
      ...(image ? { imageAlt: image.alt } : {}),
      children: [],
      collapsed: false,
    };
    while (stack.length > 0 && stack[stack.length - 1].indent >= indent) stack.pop();
    if (stack.length > 0) stack[stack.length - 1].block.children.push(block);
    else roots.push(block);
    stack.push({ indent, block });
    lastBlock = block;
  });

  return roots;
}

async function cutSelectedBullets(page: PageData = getSelectionPage()): Promise<void> {
  if (await copySelectedBullets(page) && selectedBulletIds.length > 0) {
    await deleteSelectedBullets(page);
  }
}

async function pasteBulletClipboard(targetBlockId: string, clipboardText: string, page: PageData = currentPage): Promise<void> {
  const blocks = parseBulletClipboard(clipboardText);
  if (blocks.length === 0) return;
  const newTree = insertBlocksAfter(page.blocks, targetBlockId, blocks);
  if (!newTree) return;
  const previousTree = page.blocks;
  page.blocks = newTree;
  selectedBulletIds = [];
  bulletSelectionAnchorId = null;
  cursorState = { blockId: blocks[blocks.length - 1].id, offset: getVisibleBlockContent(blocks[blocks.length - 1].content).length };
  try {
    await vault.savePage(page, true);
    renderBlocksTree();
    showToast("Bullets pegados conservando su jerarquía.");
  } catch (error) {
    console.error("No se pudieron pegar los bullets:", error);
    page.blocks = previousTree;
    cursorState = null;
    renderBlocksTree();
    showToast("No se pudieron pegar los bullets en el vault.");
  }
}

function getBulletEditorRoots(): HTMLElement[] {
  const roots: HTMLElement[] = [blocksContainer];
  const journalsContainer = document.getElementById("journals-container");
  if (journalsContainer) roots.push(journalsContainer);
  return roots;
}

function refreshBulletSelection(): void {
  const selected = new Set(selectedBulletIds);
  getBulletEditorRoots().forEach((root) => {
    root.querySelectorAll<HTMLElement>(".block-item[data-id]").forEach((item) => {
      const isSelected = selected.has(item.dataset.id || "");
      item.classList.toggle("is-selected", isSelected);
      item.querySelector<HTMLElement>(":scope > .block-row")?.classList.toggle("is-selected", isSelected);
    });
  });
}

function getBoxSelectionOverlay(): HTMLDivElement {
  if (boxSelectionOverlay) return boxSelectionOverlay;
  boxSelectionOverlay = document.createElement("div");
  boxSelectionOverlay.className = "bullet-selection-box";
  boxSelectionOverlay.hidden = true;
  document.body.appendChild(boxSelectionOverlay);
  return boxSelectionOverlay;
}

function clearBulletSelection(): void {
  selectedBulletIds = [];
  bulletSelectionAnchorId = null;
  refreshBulletSelection();
}

function selectBulletRange(anchorId: string, focusId: string, extend = false, page: PageData = currentPage): void {
  const visible = getFlatVisibleBlocks(page.blocks);
  const anchorIndex = visible.findIndex((block) => block.id === anchorId);
  const focusIndex = visible.findIndex((block) => block.id === focusId);
  if (anchorIndex < 0 || focusIndex < 0) return;
  if (!extend) bulletSelectionAnchorId = anchorId;
  const start = Math.min(anchorIndex, focusIndex);
  const end = Math.max(anchorIndex, focusIndex);
  const selected = new Set(extend ? selectedBulletIds : []);
  visible.slice(start, end + 1).forEach((block) => selected.add(block.id));
  selectedBulletIds = visible.filter((block) => selected.has(block.id)).map((block) => block.id);
  refreshBulletSelection();
}

/** Ctrl/Cmd+clic alterna un bullet en la selección sin borrar los demás. */
function toggleBulletSelection(id: string, page: PageData = currentPage): void {
  const visible = getFlatVisibleBlocks(page.blocks);
  const order = new Map(visible.map((block, index) => [block.id, index]));
  if (!order.has(id)) return;
  const index = selectedBulletIds.indexOf(id);
  if (index >= 0) {
    selectedBulletIds = selectedBulletIds.filter((selected) => selected !== id);
  } else {
    selectedBulletIds = [...selectedBulletIds, id].sort(
      (left, right) => (order.get(left) ?? 0) - (order.get(right) ?? 0)
    );
  }
  bulletSelectionAnchorId = id;
  refreshBulletSelection();
}

async function copySelectedBullets(page: PageData = getSelectionPage()): Promise<boolean> {
  const roots = getSelectedBlockRoots(page.blocks, new Set(selectedBulletIds));
  if (roots.length === 0) return false;
  const text = roots.map((block) => serializeBlockSubtree(block)).filter(Boolean).join("\n");
  if (!text) return false;
  try {
    await writeClipboardText(text);
    showToast("Bullets copiados al portapapeles.");
    return true;
  } catch (error) {
    console.error("No se pudieron copiar los bullets seleccionados:", error);
    showToast("No se pudieron copiar los bullets seleccionados.");
    return false;
  }
}

async function deleteSelectedBullets(page: PageData = getSelectionPage()): Promise<void> {
  const ids = new Set(selectedBulletIds);
  if (ids.size === 0) return;
  const previousTree = page.blocks;
  const previousFlat = getFlatVisibleBlocks(previousTree);
  const firstSelectedIndex = previousFlat.findIndex((block) => ids.has(block.id));
  const nextFocus = previousFlat.slice(firstSelectedIndex + 1).find((block) => !ids.has(block.id)) ||
    [...previousFlat.slice(0, firstSelectedIndex)].reverse().find((block) => !ids.has(block.id));
  const nextTree = removeBlocks(previousTree, ids);
  page.blocks = nextTree;
  selectedBulletIds = [];
  bulletSelectionAnchorId = null;
  cursorState = nextFocus && findNodeLocation(nextTree, nextFocus.id)
    ? { blockId: nextFocus.id, offset: 0 }
    : { blockId: nextTree[0].id, offset: 0 };
  try {
    await vault.savePage(page);
    renderBlocksTree();
  } catch (error) {
    console.error("No se pudieron eliminar los bullets seleccionados:", error);
    page.blocks = previousTree;
    cursorState = null;
    renderBlocksTree();
    void vault.savePage(page).catch((restoreError: unknown) => {
      console.error("No se pudo persistir el árbol restaurado de bullets:", restoreError);
    });
    showToast("No se pudieron eliminar los bullets seleccionados.");
  }
}

/** Indenta todos los bullets seleccionados un nivel (Tab con selección múltiple). */
function indentSelectedBullets(page: PageData = getSelectionPage()): boolean {
  const ids = new Set(selectedBulletIds);
  if (ids.size === 0) return false;
  const newTree = indentBlocks(page.blocks, ids);
  if (!newTree) return false;
  page.blocks = newTree;
  void vault.savePage(page);
  renderBlocksTree();
  return true;
}

/** Desindenta todos los bullets seleccionados un nivel (Shift+Tab con selección múltiple). */
function outdentSelectedBullets(page: PageData = getSelectionPage()): boolean {
  const ids = new Set(selectedBulletIds);
  if (ids.size === 0) return false;
  const newTree = outdentBlocks(page.blocks, ids);
  if (!newTree) return false;
  page.blocks = newTree;
  void vault.savePage(page);
  renderBlocksTree();
  return true;
}

/**
 * Quita una única región de la propiedad `image-occlusions::` conservando el
 * resto de oclusiones y el contenido del bloque.
 */
function removeImageOcclusionMarker(content: string, region: ImageOcclusionRegion): string {
  const propertyMatch = content.match(
    /(^|\n)([ \t]*)image-occlusions::\s*(\[[^\n]*\])/i
  );
  if (!propertyMatch || propertyMatch.index === undefined) return content;

  let rawRegions: unknown;
  try {
    rawRegions = JSON.parse(propertyMatch[3]);
  } catch {
    return content;
  }
  if (!Array.isArray(rawRegions)) return content;

  const index = rawRegions.findIndex((candidate) => {
    const normalized = normalizeImageOcclusionRegion(candidate);
    return normalized !== null && occlusionRegionsMatch(normalized, region);
  });
  if (index < 0) return content;

  rawRegions.splice(index, 1);
  const newline = propertyMatch[1] || "";
  const indentation = propertyMatch[2] || "";
  const replacement = rawRegions.length > 0
    ? `${newline}${indentation}image-occlusions:: ${JSON.stringify(rawRegions)}`
    : "";
  const start = propertyMatch.index;
  const next = content.slice(0, start) + replacement + content.slice(start + propertyMatch[0].length);
  return rawRegions.length > 0 ? next : next.replace(/\n{3,}/g, "\n\n").trim();
}

/** Selecciona todos los bullets visibles de una página. */
function selectAllBullets(page: PageData = currentPage): void {
  const visible = getFlatVisibleBlocks(page.blocks);
  if (visible.length === 0) return;
  selectedBulletIds = visible.map((block) => block.id);
  bulletSelectionAnchorId = visible[0].id;
  refreshBulletSelection();
}

/**
 * Objetivo de los atajos de tarjetas: selección de bullets, bullet enfocado o
 * cursor guardado (en ese orden). Antes solo se miraban la selección y el
 * cursor guardado: al hacer clic en otro bullet sin seleccionarlo, el atajo
 * seguía actuando sobre el bullet editado anteriormente.
 */
function cardTargetIds(page: PageData): Set<string> {
  const active = document.activeElement;
  const focusedEditor = active instanceof HTMLElement
    ? active.closest<HTMLElement>(".block-editor[data-id]")
    : null;
  const focusedId = focusedEditor?.dataset.id ?? null;
  const ids = resolveCardTargetIds(page, {
    selectedIds: selectedBulletIds,
    cursorId: cursorState?.blockId ?? null,
    focusedId,
  });
  // Si manda el foco real, actualizar también el cursor guardado para que el
  // render posterior no devuelva el foco al bullet equivocado.
  if (focusedEditor && focusedId && ids.has(focusedId)) {
    cursorState = { blockId: focusedId, offset: getCaretOffset(focusedEditor) };
  }
  return ids;
}

/** Elimina las flashcards de los bullets seleccionados sin borrar su contenido. */
function deleteFlashcardsInSelection(page: PageData = getSelectionPage()): boolean {
  const ids = cardTargetIds(page);
  if (ids.size === 0) {
    showToast(translate("Selecciona un bullet o coloca el cursor en él para quitar flashcards."));
    return false;
  }
  let changed = false;
  getAllBlocksFlat(page.blocks).forEach((block) => {
    if (!ids.has(block.id) || !isFlashcardBlockContent(block.content)) return;
    const next = removeFlashcardMarkers(block.content);
    if (next === block.content) return;
    block.content = next;
    changed = true;
  });
  if (!changed) {
    showToast(translate("La selección no contiene flashcards que eliminar."));
    return false;
  }
  void vault.savePage(page);
  invalidateChasquiIndex();
  renderBlocksTree();
  refreshBulletSelection();
  showToast(translate("Flashcards eliminadas; el contenido se conservó."));
  return true;
}

/** Incrusta #card en el bloque de mayor jerarquía de la selección. */
function createBasicCardFromSelection(page: PageData = getSelectionPage()): boolean {
  const ids = cardTargetIds(page);
  if (ids.size === 0) {
    showToast(translate("Selecciona un bullet o coloca el cursor en él para crear una tarjeta."));
    return false;
  }
  // Solo el bloque superior: marcar todos los seleccionados convertía también
  // cada descendant en tarjeta y rompía la jerarquía esperada del outliner.
  const target = getHighestSelectedRoot(page.blocks, ids);
  if (!target || target.type === "image") {
    showToast(translate("El bloque principal no puede convertirse en tarjeta."));
    return false;
  }
  const visible = getVisibleBlockContent(target.content);
  if (!visible.trim()) {
    showToast(translate("El bullet está vacío; escribe algo antes de crear la tarjeta."));
    return false;
  }
  // `#card`, `::`, cloze y oclusiones ya generan tarjeta: añadir `#card`
  // cambiaría la pregunta y la huella del diario (ver skill fsrs7-audit).
  if (isFlashcardBlockContent(target.content)) {
    showToast(translate("Este bullet ya genera una tarjeta (#card, ::, ==…==, {{…}} o una oclusión)."));
    return false;
  }
  setVisibleBlockContent(target, `${visible.trim()} #card`);
  ensureBlockCreatedAt(target);
  void vault.savePage(page);
  // El índice debe recalcularse: una tarjeta nueva cambia la ventana de IDs.
  invalidateChasquiIndex();
  renderBlocksTree();
  refreshBulletSelection();
  showToast(translate("Tarjeta básica creada en el bloque principal."));
  return true;
}

/** El marcador del bullet se centra verticalmente cuando el bloque lleva tabla. */
function syncBlockTableAlignment(editor: HTMLElement, row: HTMLElement): void {
  row.classList.toggle(
    "has-table",
    !!editor.querySelector(".markdown-block-table, .markdown-table-wrapper")
  );
}

function renderBlockNode(node: BlockNode, parent: HTMLElement, page: PageData = currentPage) {
  const item = document.createElement("div");
  item.className = `block-item${selectedBulletIds.includes(node.id) ? " is-selected" : ""}`;
  item.dataset.id = node.id;
  item.dataset.pageId = page.id;

  const hasChildren = node.children && node.children.length > 0;

  const row = document.createElement("div");
  row.className = `block-row${selectedBulletIds.includes(node.id) ? " is-selected" : ""}`;

  // Handle (Chevron + Bullet)
  const handle = document.createElement("div");
  handle.className = "block-bullet-handle";
  // Superficie de arrastre amplia: mantener clic izquierdo sobre el tirador
  // mueve el bullet (o todos los seleccionados), como en otros outliners.
  handle.draggable = true;
  handle.title = "Mantén pulsado y arrastra para mover; suelta sobre otro bullet para anidar";

  const { text: contentWithoutProperties, properties } = splitBlockProperties(node.content);
  if (properties.length > 0) {
    const propertyDetails = document.createElement("details");
    propertyDetails.className = "block-properties";
    propertyDetails.draggable = false;
    const summary = document.createElement("summary");
    summary.title = "Mostrar propiedades del bullet";
    summary.setAttribute("aria-label", "Mostrar propiedades del bullet");
    const propertyList = document.createElement("div");
    propertyList.className = "block-properties-list";
    properties.forEach((property) => {
      const propertyItem = document.createElement("div");
      propertyItem.innerText = property;
      propertyList.appendChild(propertyItem);
    });
    propertyDetails.append(summary, propertyList);
    handle.appendChild(propertyDetails);
  }

  const toggle = document.createElement("span");
  toggle.className = `collapse-toggle ${hasChildren ? "" : "is-hidden"} ${node.collapsed ? "is-collapsed" : ""
    }`;
  toggle.innerHTML = "▼";
  toggle.draggable = false;
  toggle.addEventListener("click", (e) => {
    e.stopPropagation();
    page.blocks = toggleCollapse(page.blocks, node.id);
    vault.savePage(page);
    renderBlocksTree();
  });
  handle.appendChild(toggle);

  const bullet = document.createElement("div");
  bullet.className = `bullet-dot ${hasChildren && node.collapsed ? "has-collapsed-children" : ""}`;
  bullet.draggable = false;
  bullet.title = "Arrastra para mover; suelta sobre otro bullet para anidar";
  bullet.addEventListener("click", (event: MouseEvent) => {
    if (suppressNextBulletClick) {
      suppressNextBulletClick = false;
      return;
    }
    if (event.shiftKey) {
      selectBulletRange(bulletSelectionAnchorId || node.id, node.id, false, page);
    } else if (event.ctrlKey || event.metaKey) {
      toggleBulletSelection(node.id, page);
    } else {
      clearBulletSelection();
      bulletSelectionAnchorId = node.id;
    }
    const editor = item.querySelector<HTMLElement>(".block-editor");
    editor?.focus();
  });
  bullet.addEventListener("contextmenu", (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (!selectedBulletIds.includes(node.id)) {
      selectBulletRange(node.id, node.id, false, page);
    }
    contextTargetBlockId = node.id;
    contextTargetPage = page;
    contextImageSource = null;
    contextSelectionRange = { start: 0, end: 0 };
    showBulletContextMenu(event.clientX, event.clientY);
  });
  handle.addEventListener("dragstart", (event: DragEvent) => {
    if (!event.dataTransfer) return;
    // Si el bullet ya está en una selección múltiple se arrastra el grupo;
    // si no, se selecciona él solo antes de empezar el arrastre.
    const sourceIds = selectedBulletIds.includes(node.id)
      ? getSelectedBlockRoots(page.blocks, new Set(selectedBulletIds)).map((root) => root.id)
      : [node.id];
    if (!selectedBulletIds.includes(node.id)) {
      clearBulletSelection();
      selectedBulletIds = [node.id];
      bulletSelectionAnchorId = node.id;
      refreshBulletSelection();
    }
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("application/x-sinnotas-block-list", JSON.stringify(sourceIds));
    event.dataTransfer.setData("application/x-sinnotas-block", sourceIds[0]);
    event.dataTransfer.setData("text/plain", sourceIds[0]);
    // Un gesto iniciado en el handle no debe seguir vivo como selección por caja.
    pendingTextDragSelection = null;
    pendingBoxSelection = null;
    boxSelectionStart = null;
    pointerSelectionActive = false;
    document.body.classList.remove("is-bullet-selecting");
    suppressNextBulletClick = true;
    const root = item.closest<HTMLElement>(".blocks-tree") ?? blocksContainer;
    root.querySelectorAll<HTMLElement>(".block-item.is-dragging").forEach((element) => {
      element.classList.remove("is-dragging");
    });
    sourceIds.forEach((id) => {
      root.querySelector<HTMLElement>(`.block-item[data-id="${id}"]`)?.classList.add("is-dragging");
    });
  });
  bullet.addEventListener("dragend", () => {
    const root = item.closest<HTMLElement>(".blocks-tree") ?? blocksContainer;
    root.querySelectorAll(".block-item.is-dragging, .block-row.drop-target-before, .block-row.drop-target-after, .block-row.drop-target-inside")
      .forEach((element) => element.classList.remove(
        "is-dragging",
        "drop-target-before",
        "drop-target-after",
        "drop-target-inside"
      ));
  });
  item.addEventListener("dragover", (event: DragEvent) => {
    if (!event.dataTransfer?.types.includes("application/x-sinnotas-block")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    const rowElement = item.querySelector<HTMLElement>(":scope > .block-row");
    if (!rowElement) return;
    rowElement.classList.remove("drop-target-before", "drop-target-after", "drop-target-inside");
    const targetIsBullet = event.target instanceof Element && !!event.target.closest(".bullet-dot");
    const bounds = rowElement.getBoundingClientRect();
    const relativeY = (event.clientY - bounds.top) / Math.max(bounds.height, 1);
    const position = targetIsBullet || (relativeY >= 0.3 && relativeY <= 0.7)
      ? "inside"
      : relativeY < 0.3 ? "before" : "after";
    rowElement.classList.add(`drop-target-${position}`);
  });
  item.addEventListener("dragleave", (event: DragEvent) => {
    if (event.relatedTarget instanceof Node && item.contains(event.relatedTarget)) return;
    item.querySelector<HTMLElement>(":scope > .block-row")?.classList.remove(
      "drop-target-before",
      "drop-target-after",
      "drop-target-inside"
    );
  });
  item.addEventListener("drop", (event: DragEvent) => {
    const rawList = event.dataTransfer?.getData("application/x-sinnotas-block-list");
    const singleId = event.dataTransfer?.getData("application/x-sinnotas-block");
    let sourceIds: string[] = [];
    if (rawList) {
      try {
        const parsed: unknown = JSON.parse(rawList);
        if (Array.isArray(parsed)) sourceIds = parsed.filter((id): id is string => typeof id === "string");
      } catch {
        sourceIds = [];
      }
    }
    if (sourceIds.length === 0 && singleId) sourceIds = [singleId];
    if (sourceIds.length === 0) return;
    event.preventDefault();
    event.stopPropagation();
    const rowElement = item.querySelector<HTMLElement>(":scope > .block-row");
    if (!rowElement) return;
    const classes = rowElement.classList;
    const position = classes.contains("drop-target-inside")
      ? "inside"
      : classes.contains("drop-target-before") ? "before" : "after";
    const newTree = moveBlocksTo(page.blocks, new Set(sourceIds), node.id, position);
    if (!newTree) return;
    const previousTree = page.blocks;
    page.blocks = newTree;
    cursorState = { blockId: sourceIds[0], offset: 0 };
    void (async () => {
      try {
        await vault.savePage(page);
        renderBlocksTree();
        selectedBulletIds = sourceIds.filter((id) => findNodeLocation(page.blocks, id) !== null);
        bulletSelectionAnchorId = sourceIds[0];
        refreshBulletSelection();
      } catch (error) {
        console.error("No se pudo guardar el nuevo orden de los bullets:", error);
        page.blocks = previousTree;
        cursorState = null;
        renderBlocksTree();
        showToast("No se pudo guardar el nuevo orden de los bullets.");
      }
    })();
  });
  handle.appendChild(bullet);
  row.appendChild(handle);

  if (node.type === "image") {
    row.classList.add("has-image");
    const visible = splitBlockProperties(node.content).text;
    const visibleLines = visible.split(/\r?\n/);
    let source = (visibleLines[0] || "").trim();
    let alt = node.imageAlt || "Imagen";
    let text = visibleLines.slice(1).join("\n").trim();

    // Vista previa: imagen y, solo si hay texto, una línea debajo. Sin texto
    // no se reserva ningún hueco.
    const preview = document.createElement("div");
    preview.className = "block-image-preview";
    const imageLine = document.createElement("div");
    imageLine.className = "block-image-line";
    imageLine.appendChild(handle);
    const createBlockImage = (imgSource: string, imgAlt: string): HTMLImageElement => {
      const element = ImageBlock(imgSource, imgAlt, node.id);
      element.classList.add("block-image-node");
      element.addEventListener("contextmenu", (event) => {
        event.preventDefault();
        event.stopPropagation();
        contextTargetBlockId = node.id;
        contextTargetPage = page;
        contextImageSource = imgSource;
        contextSelectionRange = { start: 0, end: 0 };
        showBlockContextMenu(event.clientX, event.clientY);
      });
      return element;
    };
    let image = createBlockImage(source, alt);
    imageLine.appendChild(image);
    preview.appendChild(imageLine);
    const previewText = document.createElement("div");
    previewText.className = "block-image-preview-text";
    previewText.hidden = !text;
    renderMarkdownText(previewText, text);
    preview.appendChild(previewText);

    // Un único editor, como en apps similares: al editar el bloque se ve todo
    // su Markdown (ruta incluida); al salir vuelve la vista previa.
    const editor = document.createElement("div");
    editor.className = "block-editor block-image-editor";
    editor.contentEditable = "true";
    editor.spellcheck = false;
    editor.dataset.id = node.id;
    editor.textContent = buildAttachmentMarkdown({ source, alt, text });

    // El tirador/bullet se comparte entre la vista previa y el editor: se
    // mueve al renglón que esté visible para que la viñeta no desaparezca
    // mientras se edita el Markdown del bloque.
    const editLine = document.createElement("div");
    editLine.className = "block-image-line block-image-edit-line";
    editLine.appendChild(editor);

    // PR #9404: guardar scrollTop, mutar, restaurar scrollTop en el
    // mismo tick. Fijar la altura del renglón es antiestético y no evita el
    // salto del contenedor; lo que importa es no perder la posición de scroll.
    const scrollRoot = row.closest<HTMLElement>(".content-scroll");
    const withPreservedScroll = (change: () => void): void => {
      const savedTop = scrollRoot?.scrollTop ?? 0;
      change();
      if (scrollRoot) scrollRoot.scrollTop = savedTop;
    };

    const startEditing = (): void => {
      withPreservedScroll(() => {
        editingImageBlocks.add(node.id);
        editLine.prepend(handle);
        preview.hidden = true;
        editor.hidden = false;
        editor.textContent = buildAttachmentMarkdown({ source, alt, text });
      });
      editor.focus({ preventScroll: true });
      setCaretOffset(editor, editor.textContent?.length ?? 0);
    };
    const stopEditing = (): void => {
      withPreservedScroll(() => {
        editingImageBlocks.delete(node.id);
        imageLine.prepend(handle);
        preview.hidden = false;
        editor.hidden = true;
      });
    };
    editor.hidden = !editingImageBlocks.has(node.id);
    preview.hidden = editingImageBlocks.has(node.id);
    if (editingImageBlocks.has(node.id)) editLine.prepend(handle);

    // El tirador tiene su propio pointerdown: listener directo y en captura.
    handle.addEventListener("click", (event) => {
      event.stopPropagation();
      startEditing();
    }, true);
    preview.addEventListener("click", (event) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("img.block-image-node")) return; // clic = oclusiones
      startEditing();
    });

    editor.addEventListener("input", () => {
      const loc = findNodeLocation(page.blocks, node.id);
      if (!loc) return;
      const raw = (editor.innerText || editor.textContent || "").replace(/\r\n?/g, "\n");
      const parsed = parseImageAttachment(raw);
      if (!parsed) return;
      ({ source, alt, text } = parsed);
      const currentNode = loc.parentList[loc.index];
      currentNode.imageAlt = alt;
      setVisibleBlockContent(currentNode, `${source}${text ? `\n${text}` : ""}`);
      vault.scheduleSavePage(page);
    });
    editor.addEventListener("keydown", (event: KeyboardEvent) => {
      handleEditorKeyDown(event, node.id, page, editor);
    });
    editor.addEventListener("blur", () => {
      void vault.flushPendingSaves();
      const raw = (editor.innerText || editor.textContent || "").replace(/\r\n?/g, "\n");
      const edited = resolveEditedAttachment(raw);
      const loc = findNodeLocation(page.blocks, node.id);
      if (!loc) return;
      const currentNode = loc.parentList[loc.index];
      if (edited.kind === "image") {
        ({ source, alt, text } = edited.attachment);
        currentNode.imageAlt = alt;
        setVisibleBlockContent(currentNode, `${source}${text ? `\n${text}` : ""}`);
        // Tauri no repinta un <img> cuyo src falló antes. Sustituir solo ese
        // elemento fuerza una carga nueva sin reconstruir el árbol (que
        // reiniciaba el scroll) ni comerse el clic sobre otro bullet.
        const fresh = createBlockImage(source, alt);
        image.replaceWith(fresh);
        image = fresh;
        renderMarkdownText(previewText, text);
        previewText.hidden = !text;
        stopEditing();
        vault.scheduleSavePage(page);
      } else {
        currentNode.type = "text";
        delete currentNode.imageAlt;
        setVisibleBlockContent(currentNode, edited.text);
        stopEditing();
        void vault.savePage(page).then(() => renderBlocksTree());
      }
    });
    row.append(preview, editLine);
  } else {
    const editorWrap = document.createElement("div");
    editorWrap.className = "block-editor-wrap";

    const isTodo = /^(TODO|LATER)\s+/i.test(node.content);
    const isDoing = /^(DOING|NOW)\s+/i.test(node.content);
    const isDone = /^DONE\s+/i.test(node.content);

    if (isTodo || isDoing || isDone) {
      const taskPill = document.createElement("span");
      taskPill.className = `task-pill ${isTodo ? "todo" : isDoing ? "doing" : "done"}`;
      taskPill.innerText = isTodo ? "TODO" : isDoing ? "DOING" : "DONE";
      taskPill.addEventListener("click", () => {
        node.content = toggleTaskStatus(node.content);
        void vault.savePage(page);
        renderBlocksTree();
      });
      editorWrap.appendChild(taskPill);
    }

    const editor = document.createElement("div");
    editor.className = `block-editor ${isDone ? "block-content-done" : ""}`;
    editor.contentEditable = "true";
    editor.spellcheck = false;
    editor.dataset.id = node.id;
    editor.dataset.placeholder = "Escribe algo...";
    const headingLevel = properties.find((property) => /^heading::\s*h?[1-6]\b/i.test(property))
      ?.match(/^heading::\s*h?([1-6])\b/i)?.[1];
    if (headingLevel) {
      editor.dataset.heading = headingLevel;
    }
    const textColor = properties.find((property) => /^color::\s*#[\da-f]{6}\b/i.test(property))
      ?.match(/^color::\s*(#[\da-f]{6})\b/i)?.[1];
    const backgroundColor = properties.find((property) => /^background-color::\s*#[\da-f]{6}\b/i.test(property))
      ?.match(/^background-color::\s*(#[\da-f]{6})\b/i)?.[1];
    if (textColor) editor.style.color = textColor;
    if (backgroundColor) {
      editor.style.backgroundColor = `${backgroundColor}22`;
      editor.style.borderRadius = "6px";
      editor.style.paddingInline = "4px";
    }

    const rawContent = splitTaskPrefix(contentWithoutProperties).text;
    renderMarkdownText(editor, rawContent);
    syncBlockTableAlignment(editor, row);

    editor.addEventListener("input", () => {
      const loc = findNodeLocation(page.blocks, node.id);
      if (!loc) return;
      const currentNode = loc.parentList[loc.index];
      const content = serializeEditorContent(editor);
      const standaloneImage = getStandaloneMarkdownImage(content);
      if (standaloneImage) {
        const previousContent = currentNode.content;
        const previousType = currentNode.type;
        const previousAlt = currentNode.imageAlt;
        currentNode.type = "image";
        currentNode.imageAlt = standaloneImage.alt;
        setVisibleBlockContent(currentNode, imageBlockContent(standaloneImage));
        cursorState = null;
        void vault.savePage(page).then(() => renderBlocksTree()).catch((error: unknown) => {
          console.error("No se pudo convertir el bullet en imagen:", error);
          currentNode.content = previousContent;
          currentNode.type = previousType;
          if (previousAlt === undefined) delete currentNode.imageAlt;
          else currentNode.imageAlt = previousAlt;
          cursorState = { blockId: node.id, offset: content.length };
          void vault.savePage(page).catch((rollbackError: unknown) => {
            console.error("No se pudo restaurar el bullet de texto:", rollbackError);
          });
          renderBlocksTree();
          showToast("No se pudo guardar el bloque de imagen.");
        });
        return;
      }

      currentNode.type = "text";
      delete currentNode.imageAlt;
      const caretOffset = getCaretOffset(editor);
      const wasFlashcard = isFlashcardBlockContent(currentNode.content);
      setVisibleBlockContent(currentNode, content);
      if (!wasFlashcard && isFlashcardBlockContent(currentNode.content)) {
        ensureBlockCreatedAt(currentNode);
      }
      if (
        content !== getVisibleBlockContent(currentNode.content) ||
        !wikilinksMatchEditor(editor, content)
      ) {
        renderMarkdownText(editor, getVisibleBlockContent(currentNode.content), true);
        syncBlockTableAlignment(editor, row);
        setCaretOffset(editor, caretOffset);
      }
      vault.scheduleSavePage(page);
      updateWikilinkAutocomplete(editor, node.id);
      updateQueryAutocomplete(editor, node.id);
      updateSlashMenu(editor, node.id);
    });

    editor.addEventListener("focus", () => {
      const content = serializeEditorContent(editor);
      const offset = getRenderedCaretOffset(editor);
      renderMarkdownText(editor, content, true);
      syncBlockTableAlignment(editor, row);
      setCaretOffset(editor, offset);
      updateSlashMenu(editor, node.id);
    });
    editor.addEventListener("blur", () => {
      void vault.flushPendingSaves();
      const content = serializeEditorContent(editor);
      // En WebViews `document.activeElement` durante blur no es fiable: el
      // estado de edición se pasa explícitamente para que el bloque vuelva a
      // renderizarse siempre (wikilinks inclusive).
      renderMarkdownText(editor, content, false);
      syncBlockTableAlignment(editor, row);
      if (wikilinkAutocompleteState?.editor === editor) hideWikilinkAutocomplete();
      if (queryAutocompleteState?.editor === editor) {
        // El foco puede pasar al buscador del propio menú: no cerrarlo.
        window.setTimeout(() => {
          if (queryAutocompleteState?.editor !== editor) return;
          if (queryAutocompleteMenu?.contains(document.activeElement)) return;
          hideQueryAutocomplete();
        }, 0);
      }
      if (slashMenuState?.editor === editor) hideSlashMenu();
    });

    editor.addEventListener("mouseup", (event: MouseEvent) => {
      const selection = readEditorSelection(editor, node.id);
      if (!selection && event.button === 0 && lastEditorSelection?.blockId === node.id) {
        lastEditorSelection = null;
      }
    });
    editor.addEventListener("keyup", (event) => {
      const selection = readEditorSelection(editor, node.id);
      if (!selection && lastEditorSelection?.blockId === node.id) lastEditorSelection = null;
      if (event.key === "Escape") return;
      if (
        (event.key === "ArrowDown" || event.key === "ArrowUp") &&
        ((wikilinkAutocompleteState &&
          wikilinkAutocompleteMenu &&
          !wikilinkAutocompleteMenu.hidden) ||
          (queryAutocompleteState &&
            queryAutocompleteMenu &&
            !queryAutocompleteMenu.hidden))
      ) {
        return;
      }
      updateWikilinkAutocomplete(editor, node.id);
      updateQueryAutocomplete(editor, node.id);
    });

    editor.addEventListener("click", (event) => {
      const target = event.target instanceof Element
        ? event.target.closest<HTMLElement>(".wikilink-anchor[data-wikilink-title]")
        : null;
      const title = target?.dataset.wikilinkTitle;
      if (title) {
        event.preventDefault();
        event.stopPropagation();
        hideWikilinkAutocomplete();
        loadPage(title);
        return;
      }
      if (event.shiftKey) {
        selectBulletRange(bulletSelectionAnchorId || node.id, node.id, false, page);
      } else if (event.ctrlKey || event.metaKey) {
        toggleBulletSelection(node.id, page);
      } else {
        clearBulletSelection();
        bulletSelectionAnchorId = node.id;
      }
    });

    editor.addEventListener("contextmenu", (event) => {
      const target = event.target instanceof HTMLElement
        ? event.target.closest<HTMLTableCellElement>(".table-cell")
        : null;
      if (target) {
        event.preventDefault();
        event.stopPropagation();
        const table = target.closest<HTMLTableElement>(".markdown-block-table");
        if (table) {
          contextTargetBlockId = node.id;
          contextTargetPage = page;
          // Los offsets del menú se calculan dentro de la celda, no del bloque,
          // para que el formato no se aplique a toda la tabla.
          setContextSelection(target, node.id);
          showTableContextMenu(table, target, event.clientX, event.clientY);
        }
      }
    });

    editor.addEventListener("mousedown", (event) => {
      const rowHandle = event.target instanceof HTMLElement
        ? event.target.closest<HTMLTableRowElement>(".table-row")
        : null;
      // Calcular el desplazamiento respecto a la fila/celda, no al nodo interno
      // que recibió el evento: si el clic cae sobre un <strong>/<span> dentro de
      // la celda, event.offsetX se mide desde ese nodo y el "asa" no responde.
      if (rowHandle && event.clientX - rowHandle.getBoundingClientRect().left < 12) {
        const row = rowHandle;
        draggedRow = row;
        row.style.opacity = "0.5";
        event.preventDefault();
      }

      const colHandle = event.target instanceof HTMLElement
        ? event.target.closest<HTMLTableCellElement>(".table-cell")
        : null;
      if (colHandle && event.clientY - colHandle.getBoundingClientRect().top < 12) {
        draggedColIndex = parseInt(colHandle.dataset.colIndex || "0");
        event.preventDefault();
      }
    });

    editor.addEventListener("mouseup", (event) => {
      if (draggedRow) {
        const targetRow = event.target instanceof HTMLElement
          ? event.target.closest<HTMLElement>(".table-row")
          : null;
        if (targetRow && targetRow !== draggedRow) {
          const table = draggedRow.closest<HTMLTableElement>(".markdown-block-table");
          if (table) {
            const fromIndex = parseInt(draggedRow.dataset.rowIndex || "0");
            const toIndex = parseInt(targetRow.dataset.rowIndex || "0");
            moveTableRow(table, fromIndex, toIndex);
            saveTableChanges(editor);
          }
        }
        draggedRow.style.opacity = "1";
        draggedRow = null;
      }

      if (draggedColIndex !== null) {
        const targetCell = event.target instanceof HTMLElement
          ? event.target.closest<HTMLTableCellElement>(".table-cell")
          : null;
        if (targetCell) {
          const table = targetCell.closest<HTMLTableElement>(".markdown-block-table");
          if (table) {
            const toIndex = parseInt(targetCell.dataset.colIndex || "0");
            if (toIndex !== draggedColIndex) {
              moveTableColumn(table, draggedColIndex, toIndex);
              saveTableChanges(editor);
            }
          }
        }
        draggedColIndex = null;
      }
    });

    editor.addEventListener("keydown", (event: KeyboardEvent) => {
      handleEditorKeyDown(event, node.id, page, editor);
    });
    editor.addEventListener("paste", (event: ClipboardEvent) => {
      const file = clipboardImageFile(event.clipboardData);
      const imageSource = file ? null : clipboardHtmlImageSource(event.clipboardData);
      if (file || imageSource) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (file) {
          if (supportedImageExtension(file)) lastClipboardImagePasteAt = Date.now();
          void insertClipboardImageFile(file, node.id, page);
          return;
        }
        if (imageSource) {
          lastClipboardImagePasteAt = Date.now();
          void insertClipboardImageSource(imageSource, node.id, page);
        }
        return;
      }

      const text = event.clipboardData?.getData("text/plain");
      if (text) {
        lastClipboardTextPasteAt = Date.now();
        return;
      }
      if (isTauri()) void pasteNativeClipboardImage(node.id, false, page);
    });
    editor.addEventListener("paste", (event: ClipboardEvent) => {
      const text = event.clipboardData?.getData("text/plain");
      if (!text || (!selectedBulletIds.length && !/^\s*(?:[-*+]|\d+\.)\s+/m.test(text))) return;
      // Para listas de bullets de origen rico: el HTML se convierte con lista
      // blanca a Markdown antes de la reconstrucción jerárquica, así el
      // pegado respeta la indentación y el formato inline permitido.
      const html = event.clipboardData?.getData("text/html") || "";
      const richBulletText = html ? sanitizePastedHtmlToMarkdown(html) : "";
      // Preferir la versión whitelisted del HTML cuando conserva la lista; así
      // el pegado rico respeta la indentación y el formato inline permitido.
      const textList = richBulletText && /^\s*(?:[-*+]|\d+\.)\s+/m.test(richBulletText)
        ? richBulletText
        : /^\s*(?:[-*+]|\d+\.)\s+/m.test(text || "") ? text : "";
      if (!textList) return;
      event.preventDefault();
      // El pegado rich de bullets ya se resuelve aquí con la jerarquía; se
      // corta la burbuja para que el pegado textual seguro del document no
      // duplique el contenido.
      event.stopImmediatePropagation();
      void pasteBulletClipboard(node.id, textList, page);
    });

    editor.addEventListener("contextmenu", (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();

      contextTargetBlockId = node.id;
      contextTargetPage = page;
      contextImageSource = null;
      setContextSelection(editor, node.id);
      showBlockContextMenu(event.clientX, event.clientY);
    });

    editorWrap.appendChild(editor);
    row.appendChild(editorWrap);
  }
  item.appendChild(row);

  if (hasChildren) {
    const childrenContainer = document.createElement("div");
    childrenContainer.className = `block-children ${node.collapsed ? "is-hidden" : ""}`;
    for (const child of node.children) {
      renderBlockNode(child, childrenContainer, page);
    }
    item.appendChild(childrenContainer);
  }

  parent.appendChild(item);
}

let scrollRestoreToken = 0;
/** Bloques imagen que deben abrirse en modo edición tras un re-render. */
const editingImageBlocks = new Set<string>();

function renderBlocksTree(forcedScrollTop?: number) {
  // Vaciar el árbol colapsa el contenido y reinicia el scroll del contenedor.
  // Guardamos y restauramos la posición para que acciones como crear una
  // flashcard no lleven al usuario al inicio de la página. El editor de imagen
  // pasa explícitamente el scroll que tenía antes del blur.
  const scrollRoot = blocksContainer.closest<HTMLElement>(".content-scroll");
  const previousScrollTop = forcedScrollTop ?? scrollRoot?.scrollTop ?? 0;
  const activeBlock = document.activeElement?.closest<HTMLElement>(".block-item[data-id]");
  const anchorBlockId = activeBlock?.dataset.id || cursorState?.blockId || null;
  const previousAnchorTop = activeBlock?.dataset.id === anchorBlockId
    ? activeBlock.getBoundingClientRect().top
    : anchorBlockId
      ? Array.from(blocksContainer.querySelectorAll<HTMLElement>(".block-item[data-id]"))
        .find((block) => block.dataset.id === anchorBlockId)
        ?.getBoundingClientRect().top ?? null
      : null;
  // Las imágenes nuevas no tienen dimensiones hasta que cargan: sin reservar
  // su tamaño, el layout cambia después de restaurar el scroll y la vista da
  // un salto (visible al indentar bullets con imágenes).
  const imageSizes = new Map<string, { width: number; height: number }>();
  blocksContainer.querySelectorAll<HTMLImageElement>("img[data-image-source]").forEach((image) => {
    if (image.naturalWidth && image.naturalHeight) {
      imageSizes.set(image.dataset.imageSource || "", {
        width: image.naturalWidth,
        height: image.naturalHeight,
      });
    }
  });

  blocksContainer.innerHTML = "";
  for (const block of currentPage.blocks) {
    renderBlockNode(block, blocksContainer, currentPage);
  }
  blocksContainer.querySelectorAll<HTMLImageElement>("img[data-image-source]").forEach((image) => {
    const size = imageSizes.get(image.dataset.imageSource || "");
    if (size) {
      image.width = size.width;
      image.height = size.height;
    }
  });
  refreshBulletSelection();

  if (cursorState) {
    const target = blocksContainer.querySelector<HTMLElement>(
      `.block-editor[data-id="${cursorState.blockId}"]`
    );
    if (target) {
      target.focus({ preventScroll: true });
      setCaretOffset(target, cursorState.offset);
    }
  }

  if (scrollRoot) {
    const token = ++scrollRestoreToken;
    // Solo restauramos el scroll que nosotros mismos pusimos. Si el usuario
    // desplaza la nota mientras tanto (rueda, barra o teclado), el valor actual
    // deja de coincidir y no se debe pisar: hacerlo produce el "tirón" al
    // editar una imagen que no está al principio de la nota.
    let userScrolled = false;
    const markUserScroll = (event?: Event): void => {
      if (token !== scrollRestoreToken) return;
      // Tab/Shift+Tab al indentar y la escritura no desplazan la nota: si se
      // cuentan como scroll se cancela la restauración y el bullet situado
      // bajo una imagen da un salto.
      if (event instanceof KeyboardEvent && !isUserScrollKey(event)) return;
      userScrolled = true;
    };
    scrollRoot.addEventListener("wheel", markUserScroll, { passive: true });
    scrollRoot.addEventListener("touchmove", markUserScroll, { passive: true });
    scrollRoot.addEventListener("keydown", markUserScroll);
    scrollRoot.addEventListener("pointerdown", markUserScroll);
    const restore = (): void => {
      if (token !== scrollRestoreToken || !scrollRoot.isConnected || userScrolled) return;
      scrollRoot.scrollTop = previousScrollTop;
      const anchor = anchorBlockId
        ? Array.from(blocksContainer.querySelectorAll<HTMLElement>(".block-item[data-id]"))
          .find((block) => block.dataset.id === anchorBlockId)
        : null;
      scrollRoot.scrollTop = scrollTopPreservingAnchor(
        previousScrollTop,
        previousAnchorTop,
        anchor?.getBoundingClientRect().top ?? null
      );
    };
    restore();
    // Corrige la posición después del layout síncrono, pero deja que scroll
    // anchoring gestione las cargas de imágenes que terminan más tarde.
    requestAnimationFrame(() => {
      restore();
      requestAnimationFrame(() => {
        restore();
        scrollRoot.removeEventListener("wheel", markUserScroll);
        scrollRoot.removeEventListener("touchmove", markUserScroll);
        scrollRoot.removeEventListener("keydown", markUserScroll);
        scrollRoot.removeEventListener("pointerdown", markUserScroll);
      });
    });
  }

  // Cuando la vista de Diarios está activa, los bloques visibles se muestran
  // en #journals-container (el editor principal queda oculto). Así que hay que
  // refrescar también esa vista para que los cambios estructurales (Enter,
  // indentar, borrar, colapsar...) se vean de inmediato sin recargar la app.
  if (currentView === "journals") {
    renderJournalsView();
    if (cursorState) {
      const journalEditor = viewJournals.querySelector<HTMLElement>(
        `.block-editor[data-id="${cursorState.blockId}"]`
      );
      if (journalEditor) {
        journalEditor.focus();
        setCaretOffset(journalEditor, cursorState.offset);
      }
    }
  }
}

function beginBoxSelection(event: PointerEvent, root: HTMLElement): void {
  // Redimensionar un panel no debe iniciar la selección por caja del editor.
  if (
    document.body.classList.contains("reference-resizing") ||
    document.body.classList.contains("sidebar-resizing")
  ) {
    return;
  }
  clearBulletSelection();
  window.getSelection()?.removeAllRanges();
  boxSelectionRoot = root;
  boxSelectionScrollRoot = findScrollableAncestor(root);
  boxSelectionStart = { x: event.clientX, y: event.clientY };
  pendingBoxSelection = null;
  const overlay = getBoxSelectionOverlay();
  overlay.hidden = false;
  overlay.style.left = `${event.clientX}px`;
  overlay.style.top = `${event.clientY}px`;
  overlay.style.width = "0";
  overlay.style.height = "0";
  pointerSelectionActive = true;
  document.body.classList.add("is-bullet-selecting");
  event.preventDefault();
}

function installBlockSelectionHandler(root: HTMLElement): void {
  root.addEventListener("pointerdown", (event: PointerEvent) => {
    if (event.button !== 0 || !(event.target instanceof Element)) return;
    if (event.target === root && !event.shiftKey) {
      beginBoxSelection(event, root);
      return;
    }
    const row = event.target.closest<HTMLElement>(".block-row");
    const item = row?.closest<HTMLElement>(".block-item");
    const id = item?.dataset.id;
    if (!row || !id) return;
    if (event.target.closest(".collapse-toggle, .block-properties")) return;
    const targetIsHandle = !!event.target.closest(".block-bullet-handle");
    const targetIsEditorOrBullet = event.target.closest(".block-editor, .bullet-dot, .block-bullet-handle");
    if (targetIsHandle) {
      // El tirador es superficie de arrastre: no puede iniciar selección por
      // caja. Un clic simple selecciona el bullet y conserva la selección
      // múltiple si ya estaba incluido, para poder arrastrar el grupo.
      if (event.shiftKey) {
        selectBulletRange(bulletSelectionAnchorId || id, id);
      } else if (event.ctrlKey || event.metaKey) {
        toggleBulletSelection(id);
      } else if (!selectedBulletIds.includes(id)) {
        clearBulletSelection();
        selectedBulletIds = [id];
        bulletSelectionAnchorId = id;
        refreshBulletSelection();
      }
      return;
    }
    if (targetIsEditorOrBullet && !event.shiftKey) {
      // Un arrastre vertical sobre el texto se convertirá en selección por caja
      // (con auto-scroll). Un clic o un arrastre horizontal conserva el caret y
      // la selección de texto nativa.
      if (event.target.closest(".block-editor")) {
        pendingTextDragSelection = { x: event.clientX, y: event.clientY, root };
      }
      return;
    }
    if (event.shiftKey) {
      selectBulletRange(bulletSelectionAnchorId || id, id);
    } else if (event.ctrlKey || event.metaKey) {
      toggleBulletSelection(id);
    } else {
      clearBulletSelection();
      bulletSelectionAnchorId = id;
      selectedBulletIds = [id];
      refreshBulletSelection();
    }
    if (!event.target.closest(".block-editor")) {
      item.querySelector<HTMLElement>(":scope > .block-row .block-editor")?.focus();
    }
    pointerSelectionActive = true;
    // Un arrastre que empieza en el fondo de una fila también puede convertirse
    // en selección por caja: así no hace falta acertar en un hueco de la fila.
    if (!targetIsEditorOrBullet && !event.shiftKey) {
      pendingBoxSelection = { x: event.clientX, y: event.clientY, root };
      document.body.classList.add("is-bullet-selecting");
    }
  });
}

installBlockSelectionHandler(blocksContainer);
{
  const journalsContainer = document.getElementById("journals-container");
  if (journalsContainer) installBlockSelectionHandler(journalsContainer);
}

// Zona vacía alrededor de los bullets (debajo del último, márgenes del lienzo).
// Al arrastrar desde aquí se dibuja la caja de selección aunque el puntero no
// empiece exactamente sobre el contenedor de bloques.
[document.querySelector<HTMLElement>("#view-editor .content-scroll"),
  document.querySelector<HTMLElement>("#view-journals .content-scroll")].forEach((scrollRoot) => {
  if (!scrollRoot) return;
  scrollRoot.addEventListener("pointerdown", (event: PointerEvent) => {
    if (event.button !== 0 || !(event.target instanceof Element)) return;
    const view = scrollRoot.closest<HTMLElement>(".view-panel");
    if (!view || !view.classList.contains("active-view")) return;
    if (
      event.target.closest(
        ".block-row, .block-editor, .bullet-dot, .collapse-toggle, .block-properties, " +
          ".page-title-row, .page-properties-container, .references-panel, .journal-calendar, " +
          ".journal-date-badge, button, a, input, textarea, select, [contenteditable='true']"
      )
    ) {
      return;
    }
    const root = currentView === "journals"
      ? document.getElementById("journals-container")
      : blocksContainer;
    if (root) beginBoxSelection(event, root);
  });
});

/** Actualiza la caja y la selección con la posición actual del puntero. */
function applyBoxSelection(x: number, y: number): void {
  if (!boxSelectionStart) return;
  const left = Math.min(boxSelectionStart.x, x);
  const top = Math.min(boxSelectionStart.y, y);
  const width = Math.abs(x - boxSelectionStart.x);
  const height = Math.abs(y - boxSelectionStart.y);
  const root = boxSelectionRoot ?? blocksContainer;
  const scrollRoot = boxSelectionScrollRoot ?? findScrollableAncestor(root);
  const overlay = getBoxSelectionOverlay();
  // El rectángulo de selección puede anclarse arriba del área visible al
  // hacer scroll. Para que la caja no tape el encabezado ni la barra lateral,
  // se recorta solo su representación visual; la selección real conserva el
  // rectángulo completo.
  let overlayTop = top;
  let overlayHeight = height;
  if (scrollRoot) {
    const bounds = scrollRoot.getBoundingClientRect();
    const visibleTop = Math.max(top, bounds.top);
    const visibleBottom = Math.min(top + height, bounds.bottom);
    overlayTop = visibleTop;
    overlayHeight = Math.max(0, visibleBottom - visibleTop);
  }
  overlay.style.left = `${left}px`;
  overlay.style.top = `${overlayTop}px`;
  overlay.style.width = `${width}px`;
  overlay.style.height = `${overlayHeight}px`;

  const selectionRect = new DOMRect(left, top, width, height);
  const selected: string[] = [];
  root.querySelectorAll<HTMLElement>(".block-item[data-id]").forEach((item) => {
    if (!item.offsetParent) return;
    const row = item.querySelector<HTMLElement>(":scope > .block-row");
    const id = item.dataset.id;
    if (!row || !id) return;
    const rect = row.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    if (
      rect.right >= selectionRect.left &&
      rect.left <= selectionRect.right &&
      rect.bottom >= selectionRect.top &&
      rect.top <= selectionRect.bottom
    ) selected.push(id);
  });
  selectedBulletIds = selected;
  refreshBulletSelection();
}

/**
 * Busca el contenedor que realmente desplaza el contenido. No siempre es
 * `.content-scroll`: en algunas vistas el scroll lo hace el panel o una capa
 * intermedia, y el auto-scroll debe funcionar igualmente.
 */
/** Encuentra el contenedor que scrollea la nota en el modo actual.
 *
 * En el editor normal es `.content-scroll`; al abrir el panel de referencias
 * pasa a ser `.canvas-wrapper`. Se resuelve en cada actualización para que los
 * botones sigan al contenedor correcto sin reconfigurar listeners. */
function findNoteScrollRoot(): HTMLElement | null {
  if (!viewEditor.classList.contains("active-view")) return null;
  let current: HTMLElement | null = blocksContainer;
  while (current && current !== viewEditor) {
    const { overflowY } = getComputedStyle(current);
    if (/(auto|scroll|overlay)/.test(overflowY)) return current;
    current = current.parentElement;
  }
  return null;
}

function initNoteScrollNav(): void {
  if (!noteScrollNavEl || !btnNoteScrollTop || !btnNoteScrollBottom) return;
  const canvas = viewEditor.querySelector<HTMLElement>(".canvas-wrapper");
  const titleRow = viewEditor.querySelector<HTMLElement>(".page-title-row");
  const references = document.getElementById("references-section");
  const observe = [
    blocksContainer,
    pagePropertiesContainer,
    canvas,
    titleRow,
    references,
  ].filter((element): element is HTMLElement => element !== null);

  noteScrollNav = installNoteScrollNav({
    nav: noteScrollNavEl,
    topButton: btnNoteScrollTop,
    bottomButton: btnNoteScrollBottom,
    getScrollRoot: findNoteScrollRoot,
    isActive: () => viewEditor.classList.contains("active-view"),
    observe,
  });
}

function findScrollableAncestor(root: HTMLElement | null): HTMLElement | null {
  let current: HTMLElement | null = root;
  while (current) {
    const style = getComputedStyle(current);
    if (
      /(auto|scroll)/.test(style.overflowY) &&
      current.scrollHeight > current.clientHeight + 1
    ) {
      return current;
    }
    current = current.parentElement;
  }
  return null;
}

/**
 * Desplaza el lienzo cuando el puntero se acerca al borde durante una
 * selección por caja, para poder abarcar bullets fuera de la vista.
 */
function scheduleBoxAutoScroll(): void {
  if (boxSelectionScrollFrame !== null) return;
  const step = () => {
    boxSelectionScrollFrame = null;
    if (!pointerSelectionActive || !boxSelectionStart || !boxSelectionPointer) return;
    const root = boxSelectionRoot ?? blocksContainer;
    const scrollRoot = boxSelectionScrollRoot ?? findScrollableAncestor(root);
    if (!scrollRoot) return;
    const rect = scrollRoot.getBoundingClientRect();
    const edge = 48;
    let delta = 0;
    if (boxSelectionPointer.y > rect.bottom - edge) {
      delta = Math.min(28, Math.ceil((boxSelectionPointer.y - (rect.bottom - edge)) / 2) + 4);
    } else if (boxSelectionPointer.y < rect.top + edge) {
      delta = -Math.min(28, Math.ceil(((rect.top + edge) - boxSelectionPointer.y) / 2) + 4);
    }
    if (delta === 0) return;
    const previous = scrollRoot.scrollTop;
    scrollRoot.scrollTop = previous + delta;
    const scrolled = scrollRoot.scrollTop - previous;
    if (scrolled === 0) return;
    // El ancla de la selección vive en el contenido, no en la pantalla: al
    // desplazar el lienzo, la caja sigue cubriendo los bullets que ya han
    // pasado por el puntero en lugar de quedarse solo con los visibles.
    boxSelectionStart.y -= scrolled;
    applyBoxSelection(boxSelectionPointer.x, boxSelectionPointer.y);
    boxSelectionScrollFrame = requestAnimationFrame(step);
  };
  boxSelectionScrollFrame = requestAnimationFrame(step);
}

window.addEventListener("pointermove", (event: PointerEvent) => {
  if (pendingTextDragSelection) {
    const dx = event.clientX - pendingTextDragSelection.x;
    const dy = event.clientY - pendingTextDragSelection.y;
    if (Math.hypot(dx, dy) < 8) return;
    // Solo los arrastres claramente verticales seleccionan bullets. Los
    // horizontales siguen sirviendo para seleccionar texto dentro del bullet.
    if (Math.abs(dy) < Math.abs(dx) * 1.15) {
      pendingTextDragSelection = null;
      return;
    }
    const pending = pendingTextDragSelection;
    pendingTextDragSelection = null;
    clearBulletSelection();
    window.getSelection()?.removeAllRanges();
    boxSelectionRoot = pending.root;
    boxSelectionScrollRoot = findScrollableAncestor(pending.root);
    boxSelectionStart = { x: pending.x, y: pending.y };
    boxSelectionPointer = { x: event.clientX, y: event.clientY };
    pendingBoxSelection = null;
    pointerSelectionActive = true;
    document.body.classList.add("is-bullet-selecting");
    getBoxSelectionOverlay().hidden = false;
    applyBoxSelection(event.clientX, event.clientY);
    scheduleBoxAutoScroll();
    return;
  }

  if (!pointerSelectionActive) return;
  if (pendingBoxSelection) {
    const dx = event.clientX - pendingBoxSelection.x;
    const dy = event.clientY - pendingBoxSelection.y;
    if (Math.hypot(dx, dy) < 5) return;
    const pending = pendingBoxSelection;
    pendingBoxSelection = null;
    boxSelectionRoot = pending.root;
    boxSelectionScrollRoot = findScrollableAncestor(pending.root);
    boxSelectionStart = { x: pending.x, y: pending.y };
    window.getSelection()?.removeAllRanges();
    document.body.classList.add("is-bullet-selecting");
    getBoxSelectionOverlay().hidden = false;
  }
  if (boxSelectionStart) {
    boxSelectionPointer = { x: event.clientX, y: event.clientY };
    applyBoxSelection(event.clientX, event.clientY);
    scheduleBoxAutoScroll();
    return;
  }
  const item = document.elementFromPoint(event.clientX, event.clientY)
    ?.closest<HTMLElement>(".block-item[data-id]");
  const id = item?.dataset.id;
  if (id && bulletSelectionAnchorId) {
    selectBulletRange(bulletSelectionAnchorId, id);
  }
});

function finishPointerSelection(): void {
  pointerSelectionActive = false;
  pendingBoxSelection = null;
  pendingTextDragSelection = null;
  boxSelectionStart = null;
  boxSelectionRoot = null;
  boxSelectionScrollRoot = null;
  boxSelectionPointer = null;
  if (boxSelectionScrollFrame !== null) {
    cancelAnimationFrame(boxSelectionScrollFrame);
    boxSelectionScrollFrame = null;
  }
  document.body.classList.remove("is-bullet-selecting");
  if (boxSelectionOverlay) boxSelectionOverlay.hidden = true;
}

window.addEventListener("pointerup", finishPointerSelection);
window.addEventListener("pointercancel", finishPointerSelection);

// Mientras se seleccionan bullets, no permitir que el navegador reinicie una
// selección de texto nativa (por ejemplo, al arrastrar desde el texto).
document.addEventListener("selectstart", (event) => {
  if (pointerSelectionActive || boxSelectionStart) event.preventDefault();
});

document.addEventListener("keydown", (event: KeyboardEvent) => {
  if (!imageOcclusionOverlay.hidden) return;
  if (selectedBulletIds.length === 0) return;
  const target = event.target;
  if (target instanceof HTMLElement && (
    target.matches("input, textarea, select") ||
    (target.isContentEditable && target.matches(".block-editor"))
  )) return;

  const hasTextSelection = Boolean(window.getSelection() && !window.getSelection()?.isCollapsed);

  // Atajos de tarjetas y selección masiva cuando el foco no está en un editor
  // de bloque (por ejemplo, tras una selección por caja). Se consulta el
  // registro para que respeten las combinaciones cambiadas en Ajustes > Atajos.
  if (matchesShortcut(event, "selectAll")) {
    event.preventDefault();
    selectAllBullets();
    return;
  }
  if (matchesShortcut(event, "createCard")) {
    event.preventDefault();
    createBasicCardFromSelection();
    return;
  }
  if (matchesShortcut(event, "removeCards")) {
    event.preventDefault();
    deleteFlashcardsInSelection();
    return;
  }

  // Indentar/desindentar/borrar con foco fuera del editor. Antes solo se hacía
  // con más de un bullet seleccionado, así que un único bullet imagen (que no
  // tiene `.block-editor`) no respondía a Tab/Shift+Tab.
  // El arrastre de ratón puede dejar una selección de texto nativa residual,
  // así que estas operaciones no dependen de hasTextSelection.
  if (selectedBulletIds.length >= 1) {
    if (matchesShortcut(event, "indent")) {
      event.preventDefault();
      indentSelectedBullets();
      return;
    }
    if (matchesShortcut(event, "outdent")) {
      event.preventDefault();
      outdentSelectedBullets();
      return;
    }
    if (event.key === "ArrowRight" && event.altKey) {
      event.preventDefault();
      indentSelectedBullets();
      return;
    }
    if (event.key === "ArrowLeft" && event.altKey) {
      event.preventDefault();
      outdentSelectedBullets();
      return;
    }
    if (matchesShortcut(event, "deleteBullets") || event.key === "Backspace") {
      event.preventDefault();
      void deleteSelectedBullets();
      return;
    }
  }

  if (!hasTextSelection && matchesShortcut(event, "copyBullets")) {
    event.preventDefault();
    void copySelectedBullets();
  } else if (!hasTextSelection && matchesShortcut(event, "cutBullets")) {
    event.preventDefault();
    void cutSelectedBullets();
  } else if (!hasTextSelection && (matchesShortcut(event, "deleteBullets") || event.key === "Backspace")) {
    event.preventDefault();
    void deleteSelectedBullets();
  }
});

/* ==================== UNDO / REDO (Ctrl+Z / Ctrl+Y) ==================== */
/**
 * Aplica un snapshot al documento actual y vuelve a renderizar el árbol.
 * Se marca como "restaurando" para que el hook onBeforeSave no vuelva a
 * empujar el snapshot en la pila de deshacer.
 */
function applyHistoryEntry(entry: { blocks: BlockNode[]; title: string }): void {
  documentHistory.beginRestore();
  try {
    currentPage.blocks = cloneTree(entry.blocks);
    // El título solo cambia vía renombrado explícito; no se revierte aquí.
    cursorState = currentPage.blocks[0]
      ? { blockId: currentPage.blocks[0].id, offset: 0 }
      : null;
    clearBulletSelection();
    renderBlocksTree();
    void vault.savePage(currentPage);
    documentHistory.markApplied(currentPage.id, currentPage.blocks, currentPage.title);
  } finally {
    documentHistory.endRestore();
  }
}

function performUndo(): void {
  if (currentView === "flashcards") {
    void undoLastReview();
    return;
  }
  const entry = documentHistory.undo(currentPage.id, currentPage.blocks, currentPage.title);
  if (!entry) {
    showToast(translate("No hay cambios que deshacer."));
    return;
  }
  applyHistoryEntry(entry);
  showToast(translate("Cambio deshecho."));
}

function performRedo(): void {
  if (currentView === "flashcards") {
    void redoLastReview();
    return;
  }
  const entry = documentHistory.redo(currentPage.id, currentPage.blocks, currentPage.title);
  if (!entry) {
    showToast(translate("No hay cambios que rehacer."));
    return;
  }
  applyHistoryEntry(entry);
  showToast(translate("Cambio rehecho."));
}

document.addEventListener("keydown", (event: KeyboardEvent) => {
  if (!imageOcclusionOverlay.hidden) return;
  const mod = event.ctrlKey || event.metaKey;
  const key = event.key.toLowerCase();
  const isUndo = matchesShortcut(event, "undo");
  // Ctrl+Shift+Z es la alternativa estándar de rehacer (no reasignable).
  const isRedo = matchesShortcut(event, "redo") || (mod && key === "z" && event.shiftKey);
  if (!isUndo && !isRedo) return;

  const target = event.target;
  // En campos nativos (input, textarea, select) se deja el deshacer del navegador.
  if (target instanceof HTMLElement && target.matches("input, textarea, select")) return;
  // En otros contenteditable (p. ej. el título de la página) también es nativo.
  if (target instanceof HTMLElement && target.isContentEditable && !target.matches(".block-editor")) return;

  event.preventDefault();
  if (isUndo) performUndo();
  else performRedo();
});

/** Intención pendiente de "Pegar sin formato" (Ctrl+Shift+V). */
let pendingPlainPaste = false;

function consumePendingPlainPaste(): boolean {
  const pending = pendingPlainPaste;
  pendingPlainPaste = false;
  return pending;
}

// El paste no lleva modificadores: Ctrl+Shift+V se marca aquí un instante
// antes de que llegue el evento paste (keydown en profundidad documental).
document.addEventListener(
  "keydown",
  (event: KeyboardEvent) => {
    if (matchesShortcut(event, "pastePlain")) {
      pendingPlainPaste = true;
      return;
    }
    // Otras teclas descartan la intención pendiente; mantener Shift no.
    if (event.key !== "Shift") pendingPlainPaste = false;
  },
  true
);

// La intención se consume al soltar la tecla para que no se pegue en agua
// con otro pegado posterior (p. ej. el flujo de bullets o el menú).
document.addEventListener(
  "keyup",
  (event: KeyboardEvent) => {
    const parts = getBinding("pastePlain").split("+");
    const plainKey = parts[parts.length - 1] || "V";
    if (event.key.toLowerCase() === plainKey.toLowerCase() || !event.shiftKey) {
      pendingPlainPaste = false;
    }
  },
  true
);

document.addEventListener("paste", (event: ClipboardEvent) => {
  const target = event.target;
  if (!(target instanceof HTMLElement) || !target.isContentEditable || !target.matches(".block-editor")) return;
  // Otras rutas (imágenes, listas de bullets) ya se encargaron o se encargan:
  // si la acción ya quedó interceptada, no hay nada que hacer aquí.
  if (event.defaultPrevented) return;
  // Los eventos paste no exponen modificadores de forma fiable: Ctrl+Shift+V
  // ("Pegar sin formato") se detectó en el keydown previo y quedó marcado.
  const plainOnly = consumePendingPlainPaste();
  const file = clipboardImageFile(event.clipboardData);
  const imageSource = file ? null : clipboardHtmlImageSource(event.clipboardData);
  if (!file && !imageSource) {
    const text = event.clipboardData?.getData("text/plain");
    if (text) {
      lastClipboardTextPasteAt = Date.now();
      // Pegado seguro: el portapapeles es dato no confiable y el pegado
      // nativo de contenteditable inserta HTML del origen (spans con color
      // y tamaño, líneas vacías de más, fuentes…). Lo reemplazamos por texto
      // plano: el HTML del portapapeles se convierte a Markdown con lista
      // blanca (negrita, cursiva, subrayado, tachado, código, listas con
      // indentación). "Pegar sin formato" (Ctrl+Shift+V) usa solo text/plain.
      event.preventDefault();
      const html = plainOnly ? "" : event.clipboardData?.getData("text/html") || "";
      const sanitized = plainOnly ? "" : sanitizePastedHtmlToMarkdown(html);
      pasteTextInputIntoEditor(target, sanitized || text);
      return;
    }
    let blockId = cursorState?.blockId && findNodeLocation(currentPage.blocks, cursorState.blockId)
      ? cursorState.blockId
      : "";
    if (!blockId) blockId = getAllBlocksFlat(currentPage.blocks)[0]?.id || "";
    if (blockId && isTauri()) void pasteNativeClipboardImage(blockId);
    return;
  }

  event.preventDefault();
  event.stopImmediatePropagation();
  let blockId = cursorState?.blockId && findNodeLocation(currentPage.blocks, cursorState.blockId)
    ? cursorState.blockId
    : "";
  if (!blockId) {
    const flatBlocks = getAllBlocksFlat(currentPage.blocks);
    blockId = flatBlocks[0]?.id || "";
  }
  if (!blockId) return;
  if (file) {
    if (supportedImageExtension(file)) lastClipboardImagePasteAt = Date.now();
    void insertClipboardImageFile(file, blockId);
  } else if (imageSource) {
    lastClipboardImagePasteAt = Date.now();
    void insertClipboardImageSource(imageSource, blockId);
  }
});

document.addEventListener("keydown", (event: KeyboardEvent) => {
  if (!isTauri() || event.altKey || !(event.ctrlKey || event.metaKey)) return;
  if (event.key.toLowerCase() !== "v") return;
  const target = event.target;
  if (!(target instanceof HTMLElement) || !target.isContentEditable) return;

  window.setTimeout(() => {
    let blockId = target.closest<HTMLElement>(".block-item[data-id]")?.dataset.id || "";
    if (!blockId && cursorState?.blockId && findNodeLocation(currentPage.blocks, cursorState.blockId)) {
      blockId = cursorState.blockId;
    }
    if (!blockId) blockId = getAllBlocksFlat(currentPage.blocks)[0]?.id || "";
    if (blockId) void pasteNativeClipboardImage(blockId);
  }, 60);
}, true);

document.addEventListener("paste", (event: ClipboardEvent) => {
  if (!selectedBulletIds.length) return;
  const target = event.target;
  if (target instanceof HTMLElement && (
    target.matches("input, textarea, select") ||
    (target.isContentEditable && target.matches(".block-editor"))
  )) return;
  const text = event.clipboardData?.getData("text/plain");
  const anchorId = selectedBulletIds[0];
  if (!text || !anchorId) return;
  event.preventDefault();
  void pasteBulletClipboard(anchorId, text);
});

document.getElementById("ctx-insert-image")?.addEventListener("click", () => {
  const blockId = contextTargetBlockId;
  if (!blockId) return;
  imageInsertTargetBlockId = blockId;
  imageInsertOpensOcclusion = false;
  hideAllContextMenus();
  imageFileInput.click();
});

function openEquationEditorFromContext(): void {
  const blockId = contextTargetBlockId;
  if (!blockId) return;
  const page = getContextPage();
  const location = findNodeLocation(page.blocks, blockId);
  if (!location) return;
  const visible = getVisibleBlockContent(location.parentList[location.index].content);
  const { start, end } = contextSelectionRange;
  const caret = Math.min(Math.max(start, end), visible.length);
  // Si el cursor está dentro de una ecuación existente, se edita y se reemplaza.
  const existing = findEquationAtCaret(visible, caret);
  const rangeStart = existing ? existing.start : Math.min(start, end);
  const rangeEnd = existing ? existing.end : Math.max(start, end);
  hideAllContextMenus();
  openEquationEditor({
    initialLatex: existing?.latex,
    initialMode: existing?.mode,
    onInsert: (latex, mode) => {
      const current = findNodeLocation(page.blocks, blockId);
      if (!current) return;
      const node = current.parentList[current.index];
      const result = insertEquationText(
        getVisibleBlockContent(node.content),
        rangeStart,
        rangeEnd,
        latex,
        mode
      );
      setVisibleBlockContent(node, result.text);
      // `vault.onBeforeSave` registra el estado previo: un solo paso de undo.
      void vault.savePage(page);
      renderBlocksTree();
      const editor = [...document.querySelectorAll<HTMLElement>(".block-item")]
        .find((item) => item.dataset.id === blockId)
        ?.querySelector<HTMLElement>(".block-editor");
      if (!editor) return;
      editor.focus({ preventScroll: true });
      setCaretOffset(editor, result.caret);
      cursorState = { blockId, offset: result.caret };
    },
  });
}

document
  .getElementById("ctx-text-equation")
  ?.addEventListener("click", openEquationEditorFromContext);

imageFileInput.addEventListener("change", () => {
  const file = imageFileInput.files?.[0];
  const blockId = imageInsertTargetBlockId;
  const openOcclusion = imageInsertOpensOcclusion;
  imageFileInput.value = "";
  imageInsertTargetBlockId = null;
  imageInsertOpensOcclusion = false;
  if (file && blockId) void insertImageFile(file, blockId, openOcclusion);
});

const slashCommands = [
  { id: "table", label: "Insertar tabla", keywords: "tabla table" },
  ...Array.from({ length: 6 }, (_, index) => ({
    id: `heading-${index + 1}`,
    label: `Encabezado H${index + 1}`,
    keywords: `heading titulo h${index + 1}`,
  })),
  { id: "image", label: "Insertar imagen / adjunto", keywords: "imagen image archivo adjunto" },
  { id: "task", label: "Alternar tarea (TODO / DOING / DONE)", keywords: "tarea task todo" },
  { id: "cloze", label: "Crear hueco Cloze", keywords: "flashcard cloze hueco" },
  { id: "flashcard", label: "Crear Flashcard (#card)", keywords: "flashcard tarjeta card" },
  { id: "clear-properties", label: "Borrar propiedades del bullet", keywords: "propiedades properties clear borrar" },
  { id: "query", label: "Insertar query / consulta", keywords: "query consulta buscar búsqueda search tag etiqueta" },
  { id: "equation", label: "Insertar ecuación", keywords: "ecuación equation formula latex math" },
  { id: "occlusion", label: "Insertar imagen y crear oclusión", keywords: "imagen oclusion occlusion" },
  ...[
    ["dc2626", "rojo"],
    ["2563eb", "azul"],
    ["16a34a", "verde"],
    ["ca8a04", "amarillo"],
    ["9333ea", "morado"],
  ].flatMap(([color, name]) => [
    { id: `color-text-${color}`, label: `Texto ${name}`, keywords: `color texto ${name}` },
    { id: `color-background-${color}`, label: `Fondo ${name}`, keywords: `color fondo ${name}` },
  ]),
];

function getSlashMenu(): HTMLDivElement {
  if (slashMenu) return slashMenu;
  slashMenu = document.createElement("div");
  slashMenu.className = "slash-command-menu";
  slashMenu.hidden = true;
  slashMenu.setAttribute("role", "listbox");
  slashMenu.setAttribute("aria-label", "Comandos");
  document.body.appendChild(slashMenu);
  return slashMenu;
}

function hideSlashMenu(): void {
  if (slashMenu) slashMenu.hidden = true;
  slashMenuState = null;
}

function updateSlashMenu(editor: HTMLElement, blockId: string): void {
  if (document.activeElement !== editor) {
    if (slashMenuState?.editor === editor) hideSlashMenu();
    return;
  }
  const text = serializeEditorContent(editor);
  const caret = getCaretOffset(editor);
  const beforeCaret = text.slice(0, caret);
  const match = beforeCaret.match(/(?:^|\s)\/([^\s/]*)$/);
  if (!match) {
    if (slashMenuState?.editor === editor) hideSlashMenu();
    return;
  }
  const slashOffset = caret - match[0].length + match[0].lastIndexOf("/");
  slashMenuState = {
    editor,
    blockId,
    start: slashOffset,
    end: caret,
    query: match[1].toLowerCase(),
    selectedIndex: 0,
  };

  const menu = getSlashMenu();
  const results = slashCommands.filter((command) =>
    `${command.label} ${command.keywords}`.toLowerCase().includes(slashMenuState?.query || "")
  );
  menu.replaceChildren();
  if (results.length === 0) {
    const empty = document.createElement("div");
    empty.className = "slash-command-empty";
    empty.textContent = "No se encontraron comandos";
    menu.appendChild(empty);
  } else {
    results.forEach((command, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `slash-command-option${index === 0 ? " selected" : ""}`;
      button.textContent = command.label;
      button.setAttribute("role", "option");
      button.setAttribute("aria-selected", String(index === 0));
      button.addEventListener("mousedown", (event) => event.preventDefault());
      button.addEventListener("click", () => {
        if (!slashMenuState) return;
        void executeSlashCommand(command.id);
      });
      menu.appendChild(button);
    });
  }
  const selection = window.getSelection();
  const caretRect = selection?.rangeCount ? selection.getRangeAt(0).getBoundingClientRect() : null;
  const editorRect = editor.getBoundingClientRect();
  const left = Math.max(8, Math.min((caretRect?.left || editorRect.left), window.innerWidth - 300));
  const top = Math.min((caretRect?.bottom || editorRect.bottom) + 6, window.innerHeight - 300);
  menu.style.left = `${left}px`;
  menu.style.top = `${Math.max(8, top)}px`;
  menu.hidden = false;
}

function setBlockProperty(blockId: string, propertyName: string, value: string | null, page: PageData = findPageForBlock(blockId) || currentPage): void {
  const location = findNodeLocation(page.blocks, blockId);
  if (!location) return;
  const node = location.parentList[location.index];
  const { text, properties } = splitBlockProperties(node.content);
  const retained = properties.filter((property) => !property.toLowerCase().startsWith(`${propertyName.toLowerCase()}::`));
  if (value !== null) retained.push(`${propertyName}:: ${value}`);
  node.content = `${text}${retained.length ? `\n${retained.join("\n")}` : ""}`;
}

function applyHeading(blockId: string, level: number | null, page: PageData = findPageForBlock(blockId) || currentPage): void {
  const targets = selectedBulletIds.length > 1 && selectedBulletIds.includes(blockId)
    ? selectedBulletIds
    : [blockId];
  targets.forEach((targetId) => setBlockProperty(targetId, "heading", level === null ? null : `H${level}`, page));
  const location = findNodeLocation(page.blocks, blockId);
  if (location) {
    cursorState = {
      blockId,
      offset: getVisibleBlockContent(location.parentList[location.index].content).length,
    };
  }
  void vault.savePage(page);
  hideSlashMenu();
  hideAllContextMenus();
  renderBlocksTree();
}

function applyBlockColor(blockId: string, color: string | null, mode: "text" | "background", page: PageData = findPageForBlock(blockId) || currentPage): void {
  const targets = selectedBulletIds.length > 1 && selectedBulletIds.includes(blockId)
    ? selectedBulletIds
    : [blockId];
  targets.forEach((targetId) =>
    setBlockProperty(targetId, mode === "text" ? "color" : "background-color", color, page)
  );
  const location = findNodeLocation(page.blocks, blockId);
  if (location) {
    cursorState = {
      blockId,
      offset: getVisibleBlockContent(location.parentList[location.index].content).length,
    };
  }
  void vault.savePage(page);
  hideSlashMenu();
  hideAllContextMenus();
  renderBlocksTree();
}

async function executeSlashCommand(commandId: string): Promise<void> {
  const state = slashMenuState;
  if (!state) return;
  const page = findPageForBlock(state.blockId) || currentPage;
  const location = findNodeLocation(page.blocks, state.blockId);
  if (!location) {
    hideSlashMenu();
    return;
  }
  const node = location.parentList[location.index];
  const visibleText = getVisibleBlockContent(node.content);
  const withoutCommand = visibleText.slice(0, state.start) + visibleText.slice(state.end);
  hideSlashMenu();

  if (commandId === "image" || commandId === "occlusion") {
    setVisibleBlockContent(node, withoutCommand);
    await vault.savePage(page);
    renderBlocksTree();
    imageInsertTargetBlockId = state.blockId;
    imageInsertOpensOcclusion = commandId === "occlusion";
    imageFileInput.click();
    return;
  }
  if (commandId === "table") {
    const prefix = withoutCommand.trim();
    const table = "| Columna 1 | Columna 2 |\n| --- | --- |\n| Celda | Celda |";
    setVisibleBlockContent(node, prefix ? `${prefix}\n${table}` : table);
    cursorState = { blockId: state.blockId, offset: getVisibleBlockContent(node.content).length };
    void vault.savePage(page);
    renderBlocksTree();
    return;
  }
  if (commandId.startsWith("heading-")) {
    setVisibleBlockContent(node, withoutCommand);
    applyHeading(state.blockId, Number(commandId.slice("heading-".length)));
    return;
  }
  const colorCommand = commandId.match(/^color-(text|background)-([\da-f]{6})$/);
  if (colorCommand) {
    setVisibleBlockContent(node, withoutCommand);
    applyBlockColor(state.blockId, `#${colorCommand[2]}`, colorCommand[1] === "text" ? "text" : "background");
    return;
  }
  if (commandId === "task") {
    setVisibleBlockContent(node, withoutCommand);
    node.content = toggleTaskStatus(node.content);
  } else if (commandId === "flashcard") {
    setVisibleBlockContent(node, `${withoutCommand.trim()} #card`.trim());
    ensureBlockCreatedAt(node);
  } else if (commandId === "cloze") {
    const selected = state.editor.dataset.id === state.blockId
      ? readEditorSelection(state.editor, state.blockId)
      : null;
    const start = selected?.start ?? 0;
    const end = selected?.end ?? 0;
    const content = withoutCommand.trim();
    setVisibleBlockContent(
      node,
      end > start && end <= content.length
        ? `${content.slice(0, start)}==${content.slice(start, end)}==${content.slice(end)} #card`
        : `==${content || "texto"}== #card`
    );
    ensureBlockCreatedAt(node);
  } else if (commandId === "clear-properties") {
    const { text } = splitBlockProperties(node.content);
    setVisibleBlockContent(node, text);
    cursorState = { blockId: state.blockId, offset: text.length };
    void vault.savePage(page);
    renderBlocksTree();
    return;
  } else if (commandId === "equation") {
    // Quita el comando «/…» y abre el editor en esa posición.
    const visible = getVisibleBlockContent(node.content);
    const start = Math.max(0, visible.lastIndexOf("/"));
    const rest = visible.slice(start + 1);
    const space = rest.indexOf(" ");
    const end = space >= 0 ? start + 1 + space : visible.length;
    const cleaned = visible.slice(0, start) + visible.slice(end);
    setVisibleBlockContent(node, cleaned);
    contextTargetBlockId = state.blockId;
    contextTargetPage = page;
    contextSelectionRange = {
      start: Math.min(start, cleaned.length),
      end: Math.min(start, cleaned.length),
    };
    void vault.savePage(page);
    renderBlocksTree();
    openEquationEditorFromContext();
    return;
  } else if (commandId === "query") {
    const queryText = withoutCommand.trim();
    setVisibleBlockContent(node, `${withoutCommand.trim()} {{query ${queryText}}}`.trim());
    cursorState = { blockId: state.blockId, offset: getVisibleBlockContent(node.content).length };
    void vault.savePage(page);
    renderBlocksTree();
    return;
  }
  cursorState = { blockId: state.blockId, offset: getVisibleBlockContent(node.content).length };
  void vault.savePage(page);
  renderBlocksTree();
}

function handleSlashMenuKeyDown(event: KeyboardEvent): boolean {
  if (!slashMenuState || !slashMenu || slashMenu.hidden) return false;
  const options = Array.from(slashMenu.querySelectorAll<HTMLButtonElement>(".slash-command-option"));
  if (event.key === "Escape") {
    event.preventDefault();
    hideSlashMenu();
    return true;
  }
  if ((event.key === "ArrowDown" || event.key === "ArrowUp") && options.length) {
    event.preventDefault();
    const delta = event.key === "ArrowDown" ? 1 : -1;
    slashMenuState.selectedIndex = (slashMenuState.selectedIndex + delta + options.length) % options.length;
    options.forEach((option, index) => {
      const selected = index === slashMenuState?.selectedIndex;
      option.classList.toggle("selected", selected);
      option.setAttribute("aria-selected", String(selected));
    });
    options[slashMenuState.selectedIndex].scrollIntoView({ block: "nearest" });
    return true;
  }
  if (event.key === "Enter" && options.length) {
    event.preventDefault();
    options[slashMenuState.selectedIndex].click();
    return true;
  }
  return false;
}

function handleEditorKeyDown(e: KeyboardEvent, blockId: string, page: PageData = currentPage, editorElement?: HTMLElement) {
  const root = editorElement?.closest<HTMLElement>(".blocks-tree") ?? blocksContainer;
  const editor = editorElement ?? root.querySelector<HTMLElement>(
    `.block-editor[data-id="${blockId}"]`
  );
  if (!editor) return;

  if (e.key !== "Enter" || e.shiftKey) enterOutdentedBlockId = null;

  if (handleSlashMenuKeyDown(e)) return;

  if (queryAutocompleteState?.editor === editor && queryAutocompleteMenu && !queryAutocompleteMenu.hidden) {
    const options = Array.from(
      queryAutocompleteMenu.querySelectorAll<HTMLButtonElement>(".wikilink-autocomplete-option")
    );
    if (matchesShortcut(e, "escape")) {
      e.preventDefault();
      hideQueryAutocomplete();
      return;
    }
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && options.length > 0) {
      e.preventDefault();
      const delta = e.key === "ArrowDown" ? 1 : -1;
      queryAutocompleteState.selectedIndex =
        (queryAutocompleteState.selectedIndex + delta + options.length) % options.length;
      options.forEach((option, index) => {
        const selected = index === queryAutocompleteState?.selectedIndex;
        option.classList.toggle("selected", selected);
        option.setAttribute("aria-selected", String(selected));
      });
      options[queryAutocompleteState.selectedIndex].scrollIntoView({ block: "nearest" });
      return;
    }
    if ((e.key === "Enter" || e.key === "Tab") && options.length > 0) {
      e.preventDefault();
      const selected = options[queryAutocompleteState.selectedIndex];
      if (selected.dataset.insert) completeQuerySuggestion(selected.dataset.insert);
      return;
    }
  }

  if (wikilinkAutocompleteState?.editor === editor && wikilinkAutocompleteMenu && !wikilinkAutocompleteMenu.hidden) {
    const options = Array.from(
      wikilinkAutocompleteMenu.querySelectorAll<HTMLButtonElement>(".wikilink-autocomplete-option")
    );
    if (matchesShortcut(e, "escape")) {
      e.preventDefault();
      hideWikilinkAutocomplete();
      return;
    }
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && options.length > 0) {
      e.preventDefault();
      const delta = e.key === "ArrowDown" ? 1 : -1;
      wikilinkAutocompleteState.selectedIndex =
        (wikilinkAutocompleteState.selectedIndex + delta + options.length) % options.length;
      options.forEach((option, index) => {
        const selected = index === wikilinkAutocompleteState?.selectedIndex;
        option.classList.toggle("selected", selected);
        option.setAttribute("aria-selected", String(selected));
      });
      options[wikilinkAutocompleteState.selectedIndex].scrollIntoView({ block: "nearest" });
      return;
    }
    if (e.key === "Enter" && options.length > 0) {
      e.preventDefault();
      const selected = options[wikilinkAutocompleteState.selectedIndex];
      if (selected.dataset.title) {
        void completeWikilink(selected.dataset.title, selected.dataset.create === "true");
      }
      return;
    }
  }

  const offset = getCaretOffset(editor);
  const textLen = serializeEditorContent(editor).length;
  const hasTextSelection = Boolean(window.getSelection() && !window.getSelection()?.isCollapsed);
  const hasBulletSelection = selectedBulletIds.length > 0;

  // Selección múltiple de bullets: las operaciones de grupo (indentar,
  // desindentar, borrar) tienen prioridad sobre las de un solo bloque y
  // funcionan aunque haya una selección de texto nativa residual (creada,
  // p. ej., por un arrastre real de ratón sobre los bullets).
  if (selectedBulletIds.length > 1) {
    if (matchesShortcut(e, "indent")) {
      e.preventDefault();
      indentSelectedBullets(page);
      return;
    }
    if (matchesShortcut(e, "outdent")) {
      e.preventDefault();
      outdentSelectedBullets(page);
      return;
    }
    if (e.key === "ArrowRight" && e.altKey) {
      e.preventDefault();
      indentSelectedBullets(page);
      return;
    }
    if (e.key === "ArrowLeft" && e.altKey) {
      e.preventDefault();
      outdentSelectedBullets(page);
      return;
    }
    if (matchesShortcut(e, "deleteBullets") || e.key === "Backspace") {
      e.preventDefault();
      void deleteSelectedBullets(page);
      return;
    }
  }

  if (hasBulletSelection && !hasTextSelection && matchesShortcut(e, "copyBullets")) {
    e.preventDefault();
    void copySelectedBullets(page);
    return;
  }

  if (hasBulletSelection && !hasTextSelection && matchesShortcut(e, "cutBullets")) {
    e.preventDefault();
    void cutSelectedBullets(page);
    return;
  }

  if (hasBulletSelection && !hasTextSelection && (matchesShortcut(e, "deleteBullets") || e.key === "Backspace")) {
    e.preventDefault();
    void deleteSelectedBullets(page);
    return;
  }

  // Atajos de selección masiva y tarjetas.
  // Ctrl/Cmd+Shift+A selecciona todos los bullets de la página; Ctrl/Cmd+A
  // amplía la selección actual a toda la página.
  if (
    matchesShortcut(e, "selectAll") ||
    (!e.shiftKey && (e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "a" && selectedBulletIds.length > 0)
  ) {
    e.preventDefault();
    selectAllBullets(page);
    return;
  }

  // Crear tarjeta básica desde la selección (o el bullet actual).
  if (matchesShortcut(e, "createCard")) {
    e.preventDefault();
    createBasicCardFromSelection(page);
    return;
  }

  // Quitar los marcadores de flashcard de la selección.
  if (matchesShortcut(e, "removeCards")) {
    e.preventDefault();
    deleteFlashcardsInSelection(page);
    return;
  }

  const selectUp = matchesShortcut(e, "selectAdjacentUp");
  const selectDown = matchesShortcut(e, "selectAdjacentDown");
  if (
    (selectUp && offset === 0) ||
    (selectDown && offset >= textLen)
  ) {
    const visible = getFlatVisibleBlocks(page.blocks);
    const currentIndex = visible.findIndex((block) => block.id === blockId);
    const nextIndex = currentIndex + (selectUp ? -1 : 1);
    const target = visible[nextIndex];
    if (target) {
      e.preventDefault();
      selectBulletRange(bulletSelectionAnchorId || blockId, target.id, false, page);
      const targetEditor = root.querySelector<HTMLElement>(
        `.block-editor[data-id="${target.id}"]`
      );
      if (targetEditor) {
        targetEditor.focus();
        setCaretOffset(
          targetEditor,
          selectUp ? serializeEditorContent(targetEditor).length : 0
        );
      }
    }
    return;
  }

  if (matchesShortcut(e, "newBullet")) {
    e.preventDefault();
    if (offset >= textLen) {
      // Enter en un bullet vacío: primero lo desindenta un nivel y, en el
      // Enter siguiente, crea un hermano en ese nivel. Así se puede salir de
      // una jerarquía sin usar Shift+Tab, como en outliners.
      const res = enterAtEnd(
        page.blocks,
        blockId,
        enterOutdentedBlockId === blockId
      );
      if (res) {
        page.blocks = res.newTree;
        enterOutdentedBlockId = res.outdented ? blockId : null;
        cursorState = res.newBlockId
          ? { blockId: res.newBlockId, offset: 0 }
          : { blockId, offset: 0 };
        vault.savePage(page);
        renderBlocksTree();
      }
    } else {
      enterOutdentedBlockId = null;
      const res = splitBlock(page.blocks, blockId, offset);
      if (res) {
        page.blocks = res.newTree;
        cursorState = { blockId: res.newBlockId, offset: 0 };
        vault.savePage(page);
        renderBlocksTree();
      }
    }
    return;
  }

  // 1. Mover a la derecha con Alt + Flecha Derecha
  if (e.key === "ArrowRight" && e.altKey) {
    e.preventDefault();
    const newTree = indentBlock(page.blocks, blockId);
    if (newTree) {
      page.blocks = newTree;
      cursorState = { blockId, offset };
      vault.savePage(page);
      renderBlocksTree();
    }
    return;
  }

 // 1b. Mover a la izquierda con Alt + Flecha Izquierda (simétrico de Alt+→).
 if (e.key === "ArrowLeft" && e.altKey) {
   e.preventDefault();
   const newTree = outdentBlock(page.blocks, blockId);
   if (newTree) {
     page.blocks = newTree;
     cursorState = { blockId, offset };
     vault.savePage(page);
     renderBlocksTree();
   }
   return;
 }

 // 2. Mover a la derecha con TAB simple (evalúa key o code)
if (matchesShortcut(e, "indent")) {
  e.preventDefault();
  const newTree = indentBlock(page.blocks, blockId);
  if (newTree) {
    page.blocks = newTree;
    cursorState = { blockId, offset };
    vault.savePage(page);
    renderBlocksTree();
  }
  return;
}

// 3. Mover a la izquierda con Shift + TAB (evalúa key o code)
if (matchesShortcut(e, "outdent")) {
  e.preventDefault();
  const newTree = outdentBlock(page.blocks, blockId);
  if (newTree) {
    page.blocks = newTree;
    cursorState = { blockId, offset };
    vault.savePage(page);
    renderBlocksTree();
  }
  return;
}

  if (matchesShortcut(e, "mergePrevious") && offset === 0) {
    const res = deleteOrMergeBlock(page.blocks, blockId);
    if (res) {
      e.preventDefault();
      page.blocks = res.newTree;
      cursorState = res.targetFocusId
        ? { blockId: res.targetFocusId, offset: res.cursorOffset }
        : null;
      vault.savePage(page);
      renderBlocksTree();
    }
    return;
  }

  if (e.key === "ArrowUp" && offset === 0) {
    const flat = getFlatVisibleBlocks(page.blocks);
    const idx = flat.findIndex((b) => b.id === blockId);
    if (idx > 0) {
      e.preventDefault();
      const prev = flat[idx - 1];
      const prevEl = root.querySelector<HTMLElement>(
        `.block-editor[data-id="${prev.id}"]`
      );
      if (prevEl) {
        prevEl.focus();
        setCaretOffset(prevEl, serializeEditorContent(prevEl).length);
      }
    }
  } else if (e.key === "ArrowDown" && offset >= textLen) {
    const flat = getFlatVisibleBlocks(page.blocks);
    const idx = flat.findIndex((b) => b.id === blockId);
    if (idx >= 0 && idx < flat.length - 1) {
      e.preventDefault();
      const next = flat[idx + 1];
      const nextEl = root.querySelector<HTMLElement>(
        `.block-editor[data-id="${next.id}"]`
      );
      if (nextEl) {
        nextEl.focus();
        setCaretOffset(nextEl, 0);
      }
    }
  }
}

let backlinksRenderToken = 0;

/**
 * Los retroenlaces recorren todos los bloques del vault. Se pintan en el
 * siguiente turno para que abrir una nota no espere a ese recorrido; el token
 * descarta resultados de una nota que ya no está abierta.
 */
function scheduleRenderBacklinks(): void {
  const token = ++backlinksRenderToken;
  const pageId = currentPage.id;
  window.setTimeout(() => {
    if (token !== backlinksRenderToken || currentPage.id !== pageId) return;
    renderBacklinks();
  }, 0);
}

function renderBacklinks() {
  // Los retroenlaces del Tauri salen de la caché de Rust (`find_backlinks`),
  // que ya trae los refs por nota extraídos en el parseo; el scan regex del
  // 100% de la bóveda solo queda para el modo web (sin backend).
  const token = backlinksRenderToken;
  const pageId = currentPage.id;
  const outgoing = collectOutgoingLinks(currentPage);
  if (outgoingCountBadge) outgoingCountBadge.innerText = outgoing.length.toString();
  if (outgoingLinksContainer) outgoingLinksContainer.innerHTML = "";
  paintOutgoingLinks(outgoing);

  const BACKLINK_PAGE_SIZE = 50;
  let loaded: Backlink[] = [];
  let total = 0;
  let visible = BACKLINK_PAGE_SIZE;
  let webBacklinks: Backlink[] = [];

  const makeCard = (ref: Backlink): HTMLElement => {
    const card = document.createElement("div");
    card.className = "backlink-card";
    const source = document.createElement("div");
    source.className = "backlink-source";
    source.append(
      createPageIcon(Boolean(vault.getPageByTitle(ref.source_page)?.isJournal)),
      ` ${ref.source_page} `
    );
    const lineInfo = document.createElement("span");
    lineInfo.style.color = "var(--ls-text-muted)";
    lineInfo.style.fontSize = scaledFontSize(11);
    lineInfo.textContent = `(línea ${ref.line_number})`;
    source.append(lineInfo);
    source.addEventListener("click", () => loadPage(ref.source_page));

    const snippet = document.createElement("div");
    snippet.className = "backlink-snippet";
    // Mismo render que el editor: LaTeX, markdown inline y wikilinks sin
    // corchetes (con alias si lo tienen), pero con destino navegable.
    snippet.innerHTML = renderBacklinkSnippetHtml(ref.snippet);
    wireBacklinkWikilinks(snippet, (title) => loadPage(title));
    card.append(source, snippet);
    return card;
  };

  const paint = (): void => {
    backlinksContainer.replaceChildren();
    if (loaded.length === 0) {
      backlinksContainer.innerHTML =
        '<div class="empty-backlinks">No hay retroenlaces vinculados a esta página.</div>';
      return;
    }
    const fragment = document.createDocumentFragment();
    for (const ref of loaded.slice(0, visible)) fragment.appendChild(makeCard(ref));
    backlinksContainer.appendChild(fragment);
    if (loaded.length < total) {
      const more = document.createElement("button");
      more.className = "font-option-btn";
      more.type = "button";
      more.textContent = translate("Mostrar más retroenlaces");
      more.addEventListener("click", () => {
        if (token !== backlinksRenderToken || currentPage.id !== pageId) return;
        const nextVisible = visible + BACKLINK_PAGE_SIZE;
        if (nextVisible <= loaded.length || !isTauri()) {
          visible = nextVisible;
          if (!isTauri()) {
            loaded = webBacklinks.slice(0, visible);
          }
          paint();
          return;
        }
        void findBacklinksPageCmd(currentPage.title, loaded.length, BACKLINK_PAGE_SIZE)
          .then((page) => {
            if (token !== backlinksRenderToken || currentPage.id !== pageId) return;
            loaded = [...loaded, ...page.items];
            total = page.total;
            visible = nextVisible;
            paint();
          })
          .catch((error: unknown) => {
            console.error("No se pudieron cargar más retroenlaces:", error);
          });
      });
      backlinksContainer.appendChild(more);
    }
  };

  const applyBacklinks = (window: BacklinkPage): void => {
    if (token !== backlinksRenderToken || currentPage.id !== pageId) return;
    loaded = window.items;
    total = window.total;
    visible = BACKLINK_PAGE_SIZE;
    refCountBadge.innerText = window.total.toString();
    paint();
  };

  if (isTauri()) {
    findBacklinksPageCmd(currentPage.title, 0, BACKLINK_PAGE_SIZE)
      .then(applyBacklinks)
      .catch((error: unknown) => {
        console.error("No se pudo consultar retroenlaces del backend:", error);
        applyBacklinks({ items: [], total: 0 });
      });
    return;
  }
  webBacklinks = legacyScanBacklinks(currentPage.title);
  applyBacklinks({ items: webBacklinks.slice(0, BACKLINK_PAGE_SIZE), total: webBacklinks.length });
}

/** Escaneo retroenlaces en memoria: modo web/fallback sin backend. */
function legacyScanBacklinks(targetTitle: string): Backlink[] {
  const backlinks: Backlink[] = [];
  const pattern = new RegExp(`\\[\\[${targetTitle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\]\\]`, "i");
  vault.getPages().forEach((page) => {
    if (page.title.toLowerCase() === targetTitle.toLowerCase()) return;
    getAllBlocksFlat(page.blocks).forEach((block, index) => {
      if (pattern.test(block.content)) {
        backlinks.push({
          source_page: page.title,
          source_path: page.path,
          line_number: index + 1,
          snippet: block.content,
        });
      }
    });
  });
  return backlinks;
}

function paintOutgoingLinks(outgoing: ReturnType<typeof collectOutgoingLinks>): void {
  if (!outgoingLinksContainer) return;
  if (outgoing.length === 0) {
    outgoingLinksContainer.innerHTML =
      '<div class="empty-backlinks">Esta página no enlaza a ninguna otra nota.</div>';
    return;
  }

  for (const ref of outgoing) {
    const exists = Boolean(vault.getPageByTitle(ref.targetTitle));
    const card = document.createElement("div");
    card.className = `backlink-card outgoing-link-card${exists ? "" : " is-broken"}`;

    const target = document.createElement("div");
    target.className = "backlink-source";
    target.append(createOutgoingLinkIcon(), document.createTextNode(` ${ref.targetTitle}`));
    if (!exists) {
      const broken = document.createElement("span");
      broken.className = "outgoing-broken-badge";
      broken.textContent = translate("enlace roto");
      target.append(" ", broken);
    }
    const lineInfo = document.createElement("span");
    lineInfo.style.color = "var(--ls-text-muted)";
    lineInfo.style.fontSize = scaledFontSize(11);
    lineInfo.textContent = ` (${translate("línea")} ${ref.lineNumber})`;
    target.append(lineInfo);
    target.addEventListener("click", () => {
      if (!exists) showToast(`${translate("Creando la nota")} "${ref.targetTitle}"…`);
      loadPage(ref.targetTitle);
    });

    const snippet = document.createElement("div");
    snippet.className = "backlink-snippet";
    if (ref.alias) {
      const alias = document.createElement("span");
      alias.className = "outgoing-alias-label";
      alias.textContent = `${translate("Alias")}: ${ref.alias}`;
      snippet.appendChild(alias);
    }
    const rendered = document.createElement("span");
    rendered.innerHTML = renderBacklinkSnippetHtml(ref.snippet.trim());
    snippet.appendChild(rendered);
    wireBacklinkWikilinks(snippet, (title) => loadPage(title));

    card.appendChild(target);
    card.appendChild(snippet);
    outgoingLinksContainer.appendChild(card);
  }
}

const pendingEditorHydrations = new Set<string>();

/**
 * FASE 4: el arranque de metadatos y el historial de navegación pueden dejar
 * `currentPage` con `blocksLoaded === false`. `renderEditor` es sincrónico, así
 * que la nota se vería vacía hasta que otra acción forzara un repintado.
 * Rehidratamos en segundo plano y volvemos a pintar cuando llegan los bloques.
 */
function hydrateEditorPageIfNeeded(): void {
  if (!isTauri() || currentPage.blocksLoaded !== false) return;
  const page = currentPage;
  if (pendingEditorHydrations.has(page.id)) return;
  pendingEditorHydrations.add(page.id);
  void vault
    .ensurePageLoaded(page)
    .then((loaded) => {
      // Solo repintar si el usuario sigue en la misma nota y la lectura trajo
      // los bloques; si falló, no reintentamos en bucle.
      if (currentPage.id === page.id && loaded.blocksLoaded !== false) {
        if (currentPage !== loaded) currentPage = loaded;
        renderEditor();
      }
    })
    .catch((error: unknown) => {
      console.error("No se pudo rehidratar la nota abierta:", error);
    })
    .finally(() => {
      pendingEditorHydrations.delete(page.id);
    });
}

function renderEditor() {
  hydrateEditorPageIfNeeded();
  // Establecer la línea base del historial de deshacer para esta nota.
  documentHistory.seed(currentPage.id, currentPage.blocks, currentPage.title);
  // No pisar la edición del título que el usuario pueda tener en curso.
  if (document.activeElement !== pageTitleHeading) {
    pageTitleHeading.innerText = currentPage.title;
    lastValidPageTitle = currentPage.title;
  }
  setHeadbarTitle(currentPage.title);
  pagePropertiesContainer.replaceChildren();
  const frontmatter = currentPage.frontmatter || [];
  {
    // El panel está siempre presente: con la nota vacía muestra el editor
    // listo para añadir la primera propiedad.
    const properties = document.createElement("details");
    properties.className = "page-properties";
    const summary = document.createElement("summary");
    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    icon.classList.add("page-properties-icon");
    icon.setAttribute("viewBox", "0 0 24 24");
    icon.setAttribute("fill", "none");
    icon.setAttribute("stroke", "currentColor");
    icon.setAttribute("stroke-width", "1.8");
    icon.setAttribute("stroke-linecap", "round");
    icon.setAttribute("aria-hidden", "true");
    const iconPaths = ["M4 6h5m4 0h7", "M4 12h9m4 0h3", "M4 18h2m4 0h10"];
    for (const pathData of iconPaths) {
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", pathData);
      icon.appendChild(path);
    }
    for (const [cx, cy] of [[11, 6], [15, 12], [8, 18]] as const) {
      const knob = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      knob.setAttribute("cx", String(cx));
      knob.setAttribute("cy", String(cy));
      knob.setAttribute("r", "1.6");
      icon.appendChild(knob);
    }
    const label = document.createElement("span");
    label.className = "page-properties-label";
    label.textContent = translate("Propiedades");
    summary.append(icon, label);
    const status = document.createElement("p");
    status.className = "page-properties-status";
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    status.textContent = translate("Se guarda al salir del campo");

    const rowsContainer = document.createElement("div");
    rowsContainer.className = "page-properties-rows";
    let rows: PropertyRow[] = propertyRowsFromYaml(editableAllPagesYaml(frontmatter).split("\n"));
    let dirty = false;

    const renderRows = (): void => {
      rowsContainer.replaceChildren();
      rows.forEach((row, index) => {
        const rowEl = document.createElement("div");
        rowEl.className = "property-row";
        rowEl.dataset.index = String(index);

        const keyInput = document.createElement("input");
        keyInput.type = "text";
        keyInput.className = "property-row-key";
        keyInput.value = row.key;
        keyInput.placeholder = translate("Propiedad");
        keyInput.setAttribute("aria-label", translate("Propiedad"));
        keyInput.addEventListener("input", () => {
          row.key = keyInput.value;
          dirty = true;
        });

        const valueControl = document.createElement("input");
        const valueSlot = document.createElement("div");
        valueSlot.className = "property-row-value-wrap";
        valueSlot.appendChild(valueControl);
        if (row.type === "checkbox") {
          valueControl.type = "checkbox";
          valueControl.className = "property-row-checkbox";
          valueControl.checked = isCheckboxChecked(row.value);
          valueControl.setAttribute("aria-label", `${row.key}: ${row.value || "no"}`);
          valueControl.addEventListener("change", () => {
            row.value = checkboxValue(valueControl.checked);
            dirty = true;
          });
        } else {
          valueControl.type = "text";
          valueControl.className = "property-row-value";
          valueControl.value = row.value;
          valueControl.placeholder = translate("Valor");
          valueControl.setAttribute("aria-label", translate("Valor"));
          valueControl.setAttribute("role", "combobox");
          valueControl.setAttribute("aria-autocomplete", "list");
          valueControl.setAttribute("aria-expanded", "false");

          // Sugerencias de valor: valores ya usados para esa propiedad en la
          // bóveda, acotadas a 8 y con prefijo primero (búsqueda incremental).
          const suggestions = document.createElement("div");
          suggestions.className = "property-row-suggestions";
          suggestions.setAttribute("role", "listbox");
          suggestions.hidden = true;
          valueSlot.appendChild(suggestions);
          let activeSuggestion = -1;
          const closeSuggestions = (): void => {
            suggestions.hidden = true;
            activeSuggestion = -1;
            valueControl.setAttribute("aria-expanded", "false");
          };
          const renderSuggestions = (): void => {
            const matches = propertyValueSuggestions(row.key, valueControl.value);
            suggestions.replaceChildren();
            activeSuggestion = -1;
            if (matches.length === 0) {
              closeSuggestions();
              return;
            }
            matches.forEach((candidate) => {
              const option = document.createElement("button");
              option.type = "button";
              option.className = "property-row-suggestion";
              option.textContent = candidate;
              option.setAttribute("role", "option");
              option.addEventListener("pointerdown", (event) => event.preventDefault());
              option.addEventListener("click", () => {
                valueControl.value = candidate;
                row.value = candidate;
                dirty = true;
                closeSuggestions();
                valueControl.focus();
              });
              suggestions.appendChild(option);
            });
            suggestions.hidden = false;
            valueControl.setAttribute("aria-expanded", "true");
          };
          valueControl.addEventListener("input", () => {
            row.value = valueControl.value;
            dirty = true;
            renderSuggestions();
          });
          valueControl.addEventListener("focus", renderSuggestions);
          valueControl.addEventListener("blur", () => {
            // Cierre inmediato: las opciones usan pointerdown+preventDefault,
            // así que hacer clic en una sugerencia no dispara este blur.
            closeSuggestions();
          });
          valueControl.addEventListener("keydown", (event) => {
            const options = [
              ...suggestions.querySelectorAll<HTMLButtonElement>(".property-row-suggestion"),
            ];
            if (suggestions.hidden || options.length === 0) {
              if (event.key === "Escape") closeSuggestions();
              return;
            }
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              const delta = event.key === "ArrowDown" ? 1 : -1;
              activeSuggestion = (activeSuggestion + delta + options.length) % options.length;
              options.forEach((option, index) =>
                option.classList.toggle("is-active", index === activeSuggestion)
              );
              options[activeSuggestion].scrollIntoView({ block: "nearest" });
            } else if (event.key === "Enter" || event.key === "Tab") {
              if (activeSuggestion < 0) return;
              event.preventDefault();
              options[activeSuggestion].click();
            } else if (event.key === "Escape") {
              closeSuggestions();
            }
          });
        }

        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "property-row-remove";
        remove.textContent = "×";
        remove.title = translate("Quitar propiedad");
        remove.setAttribute("aria-label", `${translate("Quitar propiedad")}: ${row.key || index + 1}`);
        remove.addEventListener("click", () => {
          rows.splice(index, 1);
          dirty = true;
          renderRows();
        });

        rowEl.append(keyInput, valueSlot, remove);
        rowsContainer.appendChild(rowEl);
      });

      const add = document.createElement("button");
      add.type = "button";
      add.className = "property-row-add";
      add.textContent = `+ ${translate("Añadir propiedad")}`;
      add.addEventListener("click", () => {
        rows.push({ key: "", value: "", type: "text" });
        renderRows();
        const keys = rowsContainer.querySelectorAll<HTMLInputElement>(".property-row-key");
        keys[keys.length - 1]?.focus();
      });
      rowsContainer.appendChild(add);
    };

    const saveRows = async (): Promise<void> => {
      if (!dirty) return;
      const currentRows = rows.filter((row) => row.key.trim() !== "");
      let lines: string[];
      try {
        lines = normalizeAllPagesYaml(
          mergePropertyRowsIntoYaml(
            editableAllPagesYaml(currentPage.frontmatter).split("\n"),
            currentRows
          ).join("\n")
        );
      } catch (error) {
        status.classList.add("is-error");
        status.textContent = `${translate("El YAML no es válido.")} ${
          error instanceof Error ? error.message : ""
        }`.trim();
        return;
      }
      dirty = false;
      status.classList.remove("is-error");
      status.textContent = translate("Guardando...");
      const previous = currentPage.frontmatter;
      currentPage.frontmatter = writePinnedToFrontmatter(
        lines,
        currentPage.pinned,
        currentPage.pinnedAt
      );
      try {
        await vault.savePage(currentPage, true);
        status.textContent = translate("Propiedades guardadas.");
      } catch (error) {
        currentPage.frontmatter = previous;
        dirty = true;
        console.error("No se pudieron guardar las propiedades:", error);
        status.classList.add("is-error");
        status.textContent = translate("No se pudieron guardar las propiedades YAML.");
      }
    };

    rowsContainer.addEventListener("focusout", (event) => {
      if (event.relatedTarget instanceof Node && rowsContainer.contains(event.relatedTarget)) {
        return;
      }
      void saveRows();
    });
    rowsContainer.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        void saveRows();
      } else if (event.key === "Escape") {
        rows = propertyRowsFromYaml(editableAllPagesYaml(currentPage.frontmatter).split("\n"));
        dirty = false;
        renderRows();
      }
    });
    properties.addEventListener("toggle", () => {
      // Al abrir con la nota vacía se inserta la primera fila y se enfoca:
      // el usuario no tiene que buscar ningún botón extra.
      if (properties.open && rows.length === 0) {
        rows.push({ key: "", value: "", type: "text" });
        renderRows();
        rowsContainer.querySelector<HTMLInputElement>(".property-row-key")?.focus();
      }
    });

    renderRows();
    properties.append(summary, rowsContainer, status);
    pagePropertiesContainer.appendChild(properties);
  }
  renderBlocksTree();
  scheduleRenderBacklinks();
  refreshReferenceGraphForCurrentPage();
  noteScrollNav?.refresh();
  // Si la barra de búsqueda interna está abierta, sus coincidencias dependen
  // del contenido de la nota: recalcularlas al abrir otra página (T20).
  if (noteFindBar && !noteFindBar.hidden) runNoteFind(true);
}

async function loadPage(title: string): Promise<void> {
  let target = vault.getPageByTitle(title);
  if (!target) {
    target = vault.createPage(title);
  }
  currentPage = target;
  await showEditorPage();
}

configureJournalsView({ vault, loadPage });
configureCardEditor({
  findReviewCardBlock,
  getPages: () => vault.getPages(),
  savePage: (page, flush) => vault.savePage(page, flush),
  captureHistory: (id, blocks, title) => documentHistory.capture(id, blocks, title),
  getFlashcardsManager: () => flashcardsManager,
  getReviewOrder: () => flashcardReviewOrder,
  isFlashcardLoading: () => flashcardLoading,
  setImageOcclusionFromReview: (value) => { imageOcclusionFromReview = value; },
  openImageOcclusionEditor,
  updateFlashcardUI,
  mountOverlay,
  unmountOverlay,
});
configureGraphSettingsUi({ getGraphView: () => graphView });

/** Título libre para una nota nueva: «Nueva nota», «Nueva nota 2»… */
function uniquePageTitle(base: string): string {
  const used = new Set(vault.getPages().map((page) => page.title.toLocaleLowerCase()));
  if (!used.has(base.toLocaleLowerCase())) return base;
  for (let index = 2; ; index += 1) {
    const candidate = `${base} ${index}`;
    if (!used.has(candidate.toLocaleLowerCase())) return candidate;
  }
}

configureAllPagesView({
  getPages: () => vault.getPages(),
  getVersionView: () => vault.getVersionView(),
  deletePage: (id) => vault.deletePage(id),
  getView: () => currentView,
  getPage: () => currentPage,
  loadPage,
  pageDisplayTitle,
  flashcardPageCreatedMs,
  fillFlashcardPagesCreatedTimes,
  renderFlashcardPagesFilter,
  renderSidebar,
  showSidebarContextMenu,
  confirmAction,
  savePageFrontmatter: async (pageId, expectedFrontmatter, nextFrontmatter) => {
    const found = vault.getPages().find((page) => page.id === pageId);
    if (!found) throw new Error("No se encontró la página que se quiere editar.");
    const page = await vault.ensurePageLoaded(found, { pin: true });
    if (page.blocksLoaded === false) {
      throw new Error("No se pudo cargar la página para guardar sus propiedades.");
    }
    if ((page.frontmatter || []).join("\n") !== expectedFrontmatter.join("\n")) {
      throw new Error("Las propiedades de la página cambiaron mientras se editaban.");
    }
    const previousFrontmatter = page.frontmatter;
    const nextPageFrontmatter = writePinnedToFrontmatter(
      nextFrontmatter,
      page.pinned,
      page.pinnedAt
    );
    page.frontmatter = nextPageFrontmatter;
    try {
      await vault.savePage(page, true);
    } catch (saveError) {
      const current = vault.getPages().find((candidate) => candidate.id === pageId);
      if (current?.frontmatter === nextPageFrontmatter) {
        current.frontmatter = previousFrontmatter;
        try {
          await vault.savePage(current, true);
        } catch (rollbackError) {
          console.error("No se pudieron revertir las propiedades tras el error de guardado:", rollbackError);
        }
      }
      throw saveError;
    }
    if (currentPage.id === page.id) {
      currentPage = vault.getPages().find((candidate) => candidate.id === page.id) || page;
      renderEditor();
    }
    bibliographyView.onPagesChanged();
  },
  notify: showToast,
  exportPageAsText: async (page) => {
    const target = vault.getPages().find((candidate) => candidate.id === page.id) ?? page;
    const loaded = await vault.ensurePageLoaded(target, { pin: true });
    await exportPageAsPlainText(loaded);
  },
  createPage: async (title, properties) => {
    const page = vault.createPage(uniquePageTitle(title));
    if (properties.length > 0) {
      let frontmatter = page.frontmatter || [];
      for (const { key, value } of properties) {
        frontmatter = updateAllPagesYamlProperty(frontmatter, key, value);
      }
      page.frontmatter = writePinnedToFrontmatter(
        frontmatter,
        page.pinned,
        page.pinnedAt
      );
      await vault.savePage(page, true);
    }
    renderSidebar();
    return page;
  },
  scaledFontSize,
});
configureNavigationHistory({
  getView: () => currentView,
  getPage: () => currentPage,
  setPage: (page) => { currentPage = page; },
  clearCursor: () => { cursorState = null; },
  getPages: () => vault.getPages(),
  switchView: (view) => switchView(view),
});

async function openPage(page: PageData): Promise<void> {
  currentPage = page;
  await showEditorPage();
}

/** Ruta (normalizada relativa) de la nota abierta que nunca se descarga. */
let pinnedEditorPagePath: string | null = null;

async function showEditorPage(): Promise<void> {
  // FASE 4 (bloques bajo demanda): la nota abierta va pinned (el sweep del
  // LRU no la descarga) y la anterior vuelve a ser descartable.
  if (pinnedEditorPagePath) vault.unpinPage(pinnedEditorPagePath);
  pinnedEditorPagePath = currentPage.path;
  vault.pinPage(currentPage.path);
  if (currentPage.blocksLoaded === false && isTauri()) {
    await vault.ensurePageLoaded(currentPage, { pin: true });
  }
  // No enfocar el primer bloque al abrir la nota: eso dejaba su wikilink en
  // source view sin que el usuario hubiera hecho clic en él.
  cursorState = null;
  // La selección pertenece a la nota anterior: sin limpiarla, los atajos de
  // tarjetas seguían actuando sobre esa nota mientras se mostraba la nueva.
  clearBulletSelection();
  snapshotState = null;
  snapshotActivateForm.hidden = true;
  snapshotFormError.textContent = "";
  void refreshSnapshotState().then((state) => {
    if (!(state?.enabled && !state.expired && !state.clockAnomaly)) {
      syncSnapshotFormFromState();
    }
  });
  void refreshActiveSnapshotNotesList();
  switchView("editor");
}

/**
 * Confirma el título editado en el encabezado de la nota.
 * El título de una nota es su nombre de archivo, así que el cambio debe
 * renombrar el archivo y sincronizar título, ruta y contenido a la vez.
 */
async function commitPageTitleRename(): Promise<void> {
  // Si el usuario cambió de nota con el título a medio editar, el renombrado ya no aplica.
  if (pageTitleRenamePageId && pageTitleRenamePageId !== currentPage.id) return;

  const rawTitle = pageTitleHeading.innerText.trim();
  const newTitle = normalizeDeckTitle(rawTitle);

  const restoreTitle = (): void => {
    pageTitleHeading.innerText = lastValidPageTitle;
    setHeadbarTitle(lastValidPageTitle);
    currentPage.title = lastValidPageTitle;
    renderSidebar();
  };

  if (!newTitle) {
    restoreTitle();
    return;
  }

  // Si el usuario escribe `::`, `->` o `>`, el título se normaliza antes de
  // tocar el archivo: `:` y `>` no son válidos en Windows y `→` sí.
  if (rawTitle === lastValidPageTitle) {
    setHeadbarTitle(lastValidPageTitle);
    return;
  }
  if (newTitle === lastValidPageTitle) {
    pageTitleHeading.innerText = newTitle;
    setHeadbarTitle(newTitle);
    return;
  }
  if (newTitle !== rawTitle) pageTitleHeading.innerText = newTitle;

  const oldTitle = currentPage.title;
  const oldPath = currentPage.path;
  if (!(await vault.renamePage(currentPage.id, newTitle))) {
    showToast("No se pudo renombrar la nota.");
    restoreTitle();
    vault.savePage(currentPage);
    return;
  }

  renameFlashcardPageReferences(oldTitle, newTitle);
  void updateBibliographyNoteParents(oldTitle, newTitle);
  lastValidPageTitle = newTitle;
  currentPage.title = newTitle;
  // El registro de recientes se guarda por ruta: si la nota estaba en la
  // lista, hay que sustituir la ruta antigua por la nueva.
  currentPage.path = vault.getPageByTitle(newTitle)?.path ?? currentPage.path;
  replaceRecentPath(oldPath, currentPage.path);
  vault.savePage(currentPage);
  setHeadbarTitle(newTitle);
  renderSidebar();
}

pageTitleHeading.addEventListener("input", () => {
  setHeadbarTitle(pageTitleHeading.innerText.trim());
  renderSidebar();
  // Renombrar el archivo físico al nuevo título (con debounce para no saturar en cada tecla)
  if (pageTitleRenameTimer) clearTimeout(pageTitleRenameTimer);
  pageTitleRenamePageId = currentPage.id;
  pageTitleRenameTimer = window.setTimeout(commitPageTitleRename, 600);
});

pageTitleHeading.addEventListener("paste", (event) => {
  const clipboard = event.clipboardData;
  if (!clipboard) return;
  const plainText = clipboard.getData("text/plain");
  if (plainText === undefined) return;
  event.preventDefault();
  // El título es texto plano: se descarta cualquier formato y se evita que un
  // HTML pegado se cuele en un elemento contentEditable.
  const singleLine = plainText.replace(/\r\n?/g, " ").replace(/[\n\t]+/g, " ").replace(/\s+/g, " ").trim();
  if (!singleLine) return;
  insertPlainTextAtSelection(pageTitleHeading, singleLine);
});

pageTitleHeading.addEventListener("blur", () => {
  if (pageTitleRenameTimer) {
    clearTimeout(pageTitleRenameTimer);
    pageTitleRenameTimer = null;
  }
  commitPageTitleRename();
});

/* ==================== PAGE DELETION ==================== */
async function deleteCurrentPage() {
  const confirmed = await confirmAction(
    `¿Estás seguro de que deseas eliminar permanentemente la página "${currentPage.title}"?`,
    "Eliminar"
  );
  if (!confirmed) return;

  vault.deletePage(currentPage.id);
  // La nota borrada puede tener flashcards: actualizar el selector de notas
  // (y descartar selecciones fantasma) aunque Ajustes esté cerrado.
  renderFlashcardPagesFilter(true);
  const remaining = vault.getPages();
  if (remaining.length > 0) {
    currentPage = remaining[0];
  } else {
    currentPage = vault.createPage("Bienvenido");
  }

  showToast(translate("Página eliminada con éxito"));
  loadPage(currentPage.title);
}

btnDeletePage.addEventListener("click", deleteCurrentPage);

/* ==================== PAGE VERSION HISTORY / SNAPSHOTS ==================== */
const SNAPSHOT_POLL_INTERVAL_MS = 60_000;
const SNAPSHOT_MAX_DAYS = 30;
let snapshotState: SnapshotState | null = null;
let snapshotPollTimer: number | null = null;
let snapshotBusy = false;

/** Formatea una duración en milisegundos de forma legible y sin depender del reloj. */
function formatSnapshotRemaining(ms: number): string {
  const totalMinutes = Math.max(0, Math.ceil(ms / 60_000));
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const totalHours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (totalHours < 48) {
    return minutes > 0 ? `${totalHours} h ${minutes} min` : `${totalHours} h`;
  }
  const days = Math.floor(totalHours / 24);
  const restHours = totalHours % 24;
  return restHours > 0 ? `${days} d ${restHours} h` : `${days} d`;
}

function describeSnapshotState(state: SnapshotState | null): string {
  if (!state) return translate("Snapshots no disponibles fuera de la aplicación.");
  if (state.clockAnomaly) {
    return translate("Snapshots en pausa: el reloj del sistema retrocedió.");
  }
  if (state.enabled && !state.expired) {
    const limit = state.maxPerDay > 0
      ? `${translate("máx.")} ${state.maxPerDay} ${translate("al día")}`
      : translate("sin límite diario");
    return [
      translate("Snapshots activos"),
      `${translate("quedan")} ${formatSnapshotRemaining(state.remainingMs)}`,
      `${translate("cada")} ${state.intervalHours} h`,
      limit,
    ].join(" · ");
  }
  if (state.expired) {
    return translate("La ventana de snapshots expiró. Actívala de nuevo para seguir registrando versiones.");
  }
  return translate("Snapshots desactivados. Actívalos para registrar versiones automáticamente.");
}

function updateSnapshotUi(): void {
  const state = snapshotState;
  const active = Boolean(state?.enabled && !state.expired && !state.clockAnomaly);
  const statusText = describeSnapshotState(state);
  if (snapshotStatusText) snapshotStatusText.textContent = statusText;
  if (snapshotStateDot) {
    snapshotStateDot.classList.toggle("is-active", active);
    snapshotStateDot.classList.toggle("is-paused", Boolean(state?.clockAnomaly));
    snapshotStateDot.classList.toggle("is-off", !active && !state?.clockAnomaly);
    snapshotStateDot.title = statusText;
  }
  // Update toggle switches
  if (btnSnapshotToggle) {
    btnSnapshotToggle.checked = active;
    btnSnapshotToggle.setAttribute("aria-expanded", String(!active));
    const label = document.getElementById("snapshot-toggle-label") as HTMLSpanElement;
    if (label) label.textContent = translate(active ? "Desactivar snapshots" : "Activar snapshots");
  }
  // El interruptor es el único control de activación/desactivación. Cuando
  // está activo ocultamos la configuración; al desactivarlo vuelve a mostrarse.
  if (snapshotActivateForm) snapshotActivateForm.hidden = active;
  if (snapshotFolderHint) {
    snapshotFolderHint.textContent = state?.storageFolder
      ? `${translate("Carpeta")}: ${state.storageFolder}`
      : "";
  }
  void refreshActiveSnapshotNotesList();
}

function syncSnapshotFormFromState(): void {
  const state = snapshotState;
  const duration = state?.durationDays && state.durationDays > 0
    ? Math.min(SNAPSHOT_MAX_DAYS, state.durationDays)
    : 7;
  const interval = state?.intervalHours && state.intervalHours > 0 ? state.intervalHours : 4;
  const limit = state?.maxPerDay ?? 8;
  snapshotDurationDays.value = String(duration);
  snapshotIntervalHours.value = String(interval);
  snapshotLimitEnabled.checked = limit > 0;
  snapshotMaxPerDay.value = String(limit > 0 ? limit : 8);
  snapshotMaxPerDay.disabled = !snapshotLimitEnabled.checked;
  snapshotFormError.textContent = "";
}

function setSnapshotFormDisabled(disabled: boolean): void {
  snapshotDurationDays.disabled = disabled;
  snapshotIntervalHours.disabled = disabled;
  snapshotLimitEnabled.disabled = disabled;
  snapshotMaxPerDay.disabled = disabled || !snapshotLimitEnabled.checked;
}

function setSnapshotBusy(busy: boolean): void {
  snapshotBusy = busy;
  if (btnSnapshotToggle) btnSnapshotToggle.disabled = busy;
  setSnapshotFormDisabled(busy);
}

async function refreshSnapshotState(): Promise<SnapshotState | null> {
  if (!isTauri() || !currentPage?.path) {
    snapshotState = null;
    updateSnapshotUi();
    return null;
  }
  try {
    snapshotState = await invoke<SnapshotState>("get_snapshot_state", { filePath: currentPage.path });
  } catch (error) {
    console.error("No se pudo consultar el estado de los snapshots:", error);
    snapshotState = null;
  }
  updateSnapshotUi();
  return snapshotState;
}

/** Pregunta al backend si toca guardar snapshots. El backend decide siempre. */
async function tickSnapshots(): Promise<void> {
  if (!isTauri()) return;
  try {
    await invoke("tick_snapshots");
  } catch (error) {
    console.error("No se pudieron procesar los snapshots:", error);
  }
  await refreshSnapshotState();
}

function startSnapshotPolling(): void {
  if (snapshotPollTimer !== null) return;
  snapshotPollTimer = window.setInterval(() => {
    if (document.hidden) return;
    void tickSnapshots();
  }, SNAPSHOT_POLL_INTERVAL_MS);
}

/** Convierte el historial antiguo (`.sinnotas/revisions`) a `.sinnotas/chronos/`. */
async function migrateLegacySnapshotFiles(): Promise<void> {
  if (!isTauri()) return;
  try {
    await invoke("migrate_legacy_snapshots");
  } catch (error) {
    console.error("No se pudieron migrar los snapshots antiguos:", error);
  }
}

/** Lee el estado inicial y arranca el sondeo periódico del backend. */
async function initializeSnapshotSubsystem(): Promise<void> {
  await tickSnapshots();
  startSnapshotPolling();
}

/** Vuelve a leer la lista de snapshots de la nota actual si el modal está abierto. */
async function refreshHistorySnapshots(): Promise<void> {
  if (!historyModalOverlay.classList.contains("visible")) return;
  try {
    const revisions = await vault.getRevisions(currentPage, true);
    if (historyModalOverlay.classList.contains("visible")) renderRevisionsList(revisions);
  } catch (error) {
    console.error("No se pudo cargar el historial:", error);
    historyPreviewContent.textContent = translate("No se pudo cargar el historial.");
  }
  void refreshSnapshotState();
  void refreshActiveSnapshotNotesList();
}

function openHistoryModal() {
  runModalBoundary("el historial", closeHistoryModal, () => {
    historyModalTitle.innerText = translate(`Historial de Versiones: ${currentPage.title}`);
    historyRevisionsList.replaceChildren();
    const loading = document.createElement("div");
    loading.className = "empty-backlinks";
    loading.style.padding = "12px";
    loading.textContent = translate("Cargando…");
    historyRevisionsList.appendChild(loading);
    btnRestoreVersion.style.display = "none";
    mountOverlay(historyModalOverlay);
    historyModalOverlay.classList.add("visible");
  });
  void (async () => {
    await refreshSnapshotState();
    // Si la ventana está activa y toca guardar, registra la versión más reciente
    // antes de mostrar el historial. Nunca se salta el intervalo ni el límite.
    if (snapshotState?.enabled && !snapshotState.expired && !snapshotState.clockAnomaly) {
      await tickSnapshots();
    }
    await refreshSnapshotState();
    if (!(snapshotState?.enabled && !snapshotState.expired && !snapshotState.clockAnomaly)) {
      syncSnapshotFormFromState();
    }
    await refreshHistorySnapshots();
  })();
}

function renderRevisionsList(revisions: PageRevision[]) {
  historyRevisionsList.replaceChildren();

  if (revisions.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-backlinks";
    empty.style.padding = "12px";
    empty.textContent = translate("Sin snapshots previos aún.");
    historyRevisionsList.appendChild(empty);
    historyPreviewContent.textContent = translate(
      "Activa una ventana de snapshots o espera al siguiente intervalo para registrar versiones."
    );
    historyPreviewMeta.textContent = translate("Vista previa de la versión");
    btnRestoreVersion.style.display = "none";
    selectedRevisionId = null;
    return;
  }

  // El backend puede devolver hasta 2.000 revisiones; pintarlas todas crea
  // un botón por snapshot. Se muestra una ventana y se amplía a petición.
  const REVISION_PAGE_SIZE = 50;
  let visibleCount = REVISION_PAGE_SIZE;
  let selectedId = revisions.some((rev) => rev.id === selectedRevisionId)
    ? selectedRevisionId!
    : revisions[0].id;

  const paintRevisions = (): void => {
    historyRevisionsList.replaceChildren();
    const fragment = document.createDocumentFragment();
    for (const rev of revisions.slice(0, visibleCount)) {
      const item = document.createElement("button");
      item.type = "button";
      item.className = `revision-item ${rev.id === selectedId ? "active" : ""}`;
      const timestamp = document.createElement("div");
      timestamp.style.fontWeight = "600";
      timestamp.textContent = rev.timestamp;
      const summary = document.createElement("div");
      summary.style.color = "var(--ls-text-muted)";
      summary.style.fontSize = scaledFontSize(11);
      summary.textContent = translate(rev.summary || "Snapshot");
      item.append(timestamp, summary);
      item.addEventListener("click", () => {
        selectedId = rev.id;
        historyRevisionsList.querySelectorAll(".revision-item").forEach((el) => el.classList.remove("active"));
        item.classList.add("active");
        showRevisionPreview(rev.id, revisions);
      });
      fragment.appendChild(item);
    }
    historyRevisionsList.appendChild(fragment);
    if (revisions.length > visibleCount) {
      const more = document.createElement("button");
      more.className = "font-option-btn";
      more.type = "button";
      more.textContent = translate("Mostrar más snapshots");
      more.addEventListener("click", () => {
        visibleCount += REVISION_PAGE_SIZE;
        paintRevisions();
      });
      historyRevisionsList.appendChild(more);
    }
  };

  paintRevisions();
  showRevisionPreview(selectedId, revisions);
}

function showRevisionPreview(revId: string, revisions: PageRevision[]) {
  selectedRevisionId = revId;
  const rev = revisions.find((r) => r.id === revId);
  if (!rev) return;

  historyPreviewMeta.innerText = `${translate("Snapshot")}: ${rev.timestamp} (${rev.summary ? translate(rev.summary) : "—"})`;

  function formatOutline(blocks: BlockNode[], depth = 0): string {
    return blocks
      .map((b) => `${"  ".repeat(depth)}- ${b.content}\n${formatOutline(b.children || [], depth + 1)}`)
      .join("");
  }

  historyPreviewContent.innerText = formatOutline(rev.blocks);
  btnRestoreVersion.style.display = "inline-block";
}

// El interruptor activa o desactiva los snapshots directamente. Los campos de
// configuración solo se muestran cuando están desactivados, así que la acción
// de activar usa los valores visibles en ese momento.
function readSnapshotFormValues(): { durationDays: number; intervalHours: number; maxPerDay: number } | null {
  const durationDays = Math.trunc(Number(snapshotDurationDays.value));
  const intervalHours = Math.trunc(Number(snapshotIntervalHours.value));
  const maxPerDay = snapshotLimitEnabled.checked
    ? Math.trunc(Number(snapshotMaxPerDay.value))
    : 0;

  if (!Number.isFinite(durationDays) || durationDays < 1 || durationDays > SNAPSHOT_MAX_DAYS) {
    snapshotFormError.textContent = translate("La duración debe estar entre 1 y 30 días.");
    return null;
  }
  if (!Number.isFinite(intervalHours) || intervalHours < 1 || intervalHours > 168) {
    snapshotFormError.textContent = translate("El intervalo debe estar entre 1 y 168 horas.");
    return null;
  }
  if (snapshotLimitEnabled.checked && (!Number.isFinite(maxPerDay) || maxPerDay < 1 || maxPerDay > 96)) {
    snapshotFormError.textContent = translate("El límite diario debe estar entre 1 y 96 snapshots.");
    return null;
  }

  return { durationDays, intervalHours, maxPerDay };
}

async function activateSnapshotsFromForm(): Promise<void> {
  if (snapshotBusy || !currentPage?.path) return;
  const values = readSnapshotFormValues();
  if (!values) {
    // El interruptor ya cambió visualmente: devolverlo a su estado real.
    updateSnapshotUi();
    return;
  }

  setSnapshotBusy(true);
  snapshotFormError.textContent = "";
  try {
    snapshotState = await invoke<SnapshotState>("activate_snapshots", {
      filePath: currentPage.path,
      ...values,
    });
    updateSnapshotUi();
    showToast(translate("Snapshots activados."));
    await tickSnapshots();
    await refreshHistorySnapshots();
  } catch (error) {
    console.error("No se pudieron activar los snapshots:", error);
    snapshotFormError.textContent = translate("No se pudieron activar los snapshots. Revisa el vault e inténtalo de nuevo.");
    updateSnapshotUi();
  } finally {
    setSnapshotBusy(false);
  }
}

function handleSnapshotToggle(enable: boolean): void {
  if (snapshotBusy || !currentPage?.path) return;
  if (enable) {
    void activateSnapshotsFromForm();
    return;
  }

  void (async () => {
    const confirmed = await confirmAction(
      "Desactivar los snapshots de esta nota eliminará todas las versiones guardadas. ¿Continuar?",
      "Desactivar y eliminar"
    );
    if (!confirmed) {
      updateSnapshotUi();
      return;
    }
    setSnapshotBusy(true);
    try {
      snapshotState = await invoke<SnapshotState>("disable_snapshots", { filePath: currentPage.path });
      updateSnapshotUi();
      syncSnapshotFormFromState();
      showToast(translate("Snapshots desactivados."));
      await refreshHistorySnapshots();
    } catch (error) {
      console.error("Error al cambiar estado de snapshots:", error);
      showToast(translate("No se pudieron desactivar los snapshots."));
      updateSnapshotUi();
    } finally {
      setSnapshotBusy(false);
    }
  })();
}

if (btnSnapshotToggle) {
  btnSnapshotToggle.addEventListener("change", () => {
    handleSnapshotToggle(btnSnapshotToggle.checked);
  });
}

snapshotLimitEnabled.addEventListener("change", () => {
  snapshotMaxPerDay.disabled = snapshotBusy || !snapshotLimitEnabled.checked;
  if (snapshotLimitEnabled.checked && !snapshotMaxPerDay.value) {
    snapshotMaxPerDay.value = "8";
  }
});

snapshotActivateForm.addEventListener("submit", (event) => {
  event.preventDefault();
  void activateSnapshotsFromForm();
});

btnRestoreVersion.addEventListener("click", async () => {
  if (!selectedRevisionId) return;
  const confirmed = await confirmAction("¿Deseas restaurar la nota a esta versión?", "Restaurar");
  if (!confirmed) return;

  try {
    const restored = await vault.restoreSnapshot(currentPage, selectedRevisionId);
    if (!restored) {
      showToast(translate("No se pudo restaurar el snapshot."));
      return;
    }
    currentPage.blocks = restored.blocks;
    currentPage.frontmatter = restored.frontmatter;
    applyPinnedFrontmatter(currentPage);
    documentHistory.seed(currentPage.id, currentPage.blocks, currentPage.title);
    renderBlocksTree();
    closeHistoryModal();
    showToast(translate("¡Nota restaurada con éxito a la versión seleccionada!"));
  } catch (error) {
    console.error("No se pudo restaurar el snapshot:", error);
    showToast(translate("No se pudo restaurar el snapshot."));
  }
});

btnPageHistory.addEventListener("click", openHistoryModal);
btnCloseHistory.addEventListener("click", closeHistoryModal);
async function refreshActiveSnapshotNotesList(): Promise<void> {
  if (!isTauri() || !snapshotActiveNotesList) {
    if (snapshotActiveNotesList) snapshotActiveNotesList.replaceChildren();
    return;
  }
  try {
    const notes = await invoke<SnapshotActiveNote[]>("list_active_snapshot_notes");
    snapshotActiveNotesList.replaceChildren();
    if (notes.length === 0) {
      const empty = document.createElement("div");
      empty.className = "settings-help";
      empty.style.margin = "0";
      empty.textContent = translate("No hay notas con snapshots activos.");
      snapshotActiveNotesList.appendChild(empty);
      return;
    }
    for (const note of notes) {
      const row = document.createElement("div");
      row.className = "snapshot-note-row";

      const info = document.createElement("div");
      info.className = "snapshot-note-info";

      const title = document.createElement("div");
      title.className = "snapshot-note-title";
      title.title = note.notePath;
      title.textContent = note.noteTitle;

      const meta = document.createElement("div");
      meta.className = "snapshot-note-meta";
      const remaining = formatSnapshotRemaining(note.remainingMs);
      const versionLabel = translate(note.snapshotCount === 1 ? "versión guardada" : "versiones guardadas");
      meta.textContent = `${note.snapshotCount} ${versionLabel} · ${translate("Quedan")} ${remaining} · ${translate("Cada")} ${note.intervalHours} h`;

      info.append(title, meta);

      const actions = document.createElement("div");
      actions.className = "snapshot-note-actions";

      const openBtn = document.createElement("button");
      openBtn.type = "button";
      openBtn.className = "font-option-btn";
      openBtn.textContent = translate("Abrir historial de esta nota");
      openBtn.addEventListener("click", () => {
        closeSettingsOverlay();
        loadPage(note.noteTitle);
        setTimeout(() => openHistoryModal(), 200);
      });

      const deleteBtn = document.createElement("button");
      deleteBtn.type = "button";
      deleteBtn.className = "font-option-btn snapshot-danger";
      deleteBtn.textContent = translate("Borrar snapshots");
      deleteBtn.addEventListener("click", async () => {
        const confirmed = await confirmAction(
          `Borrar todas las versiones guardadas de "${note.noteTitle}". ¿Continuar?`,
          "Borrar"
        );
        if (!confirmed) return;
        try {
          await invoke("delete_note_snapshots", { filePath: note.notePath });
          showToast(translate("Snapshots eliminados."));
          await refreshActiveSnapshotNotesList();
          if (currentPage?.path === note.notePath) {
            await refreshSnapshotState();
            await refreshHistorySnapshots();
          }
        } catch (error) {
          console.error("No se pudieron borrar los snapshots:", error);
          showToast(translate("No se pudieron borrar los snapshots."));
        }
      });

      actions.append(openBtn, deleteBtn);
      row.append(info, actions);
      snapshotActiveNotesList.appendChild(row);
    }
  } catch (error) {
    console.error("No se pudo listar los snapshots activos:", error);
    if (snapshotActiveNotesList) {
      snapshotActiveNotesList.replaceChildren();
      const errorEl = document.createElement("div");
      errorEl.className = "settings-help";
      errorEl.style.margin = "0";
      errorEl.textContent = "No se pudo cargar el seguimiento de snapshots.";
      snapshotActiveNotesList.appendChild(errorEl);
    }
  }
}

btnOpenSnapshotHistory.addEventListener("click", () => {
  closeSettingsOverlay();
  openHistoryModal();
});

/* ==================== KANBAN BOARD VIEW ==================== */
function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return `${hours}h ${minutes}m`;
}

completionProgress.addEventListener("animationend", () => {
  completionProgress.classList.remove("is-active");
});

function localDayStart(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function parseTaskDueDateValue(value: string): Date | null {
  const dateOnly = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (dateOnly) {
    const date = new Date(
      Number(dateOnly[1]),
      Number(dateOnly[2]) - 1,
      Number(dateOnly[3])
    );
    return Number.isFinite(date.getTime()) ? date : null;
  }
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return null;
  return localDayStart(new Date(timestamp));
}

function taskDueUrgency(value: string): number {
  const due = parseTaskDueDateValue(value);
  if (!due) return 0;
  const days = Math.round((due.getTime() - localDayStart(new Date()).getTime()) / 86_400_000);
  return Math.max(0, Math.min(1, 1 - days / 21));
}

function formatTaskDueDate(value: string): string {
  const due = parseTaskDueDateValue(value);
  if (!due) return value;
  return due.toLocaleDateString(currentLanguage(), {
    day: "numeric",
    month: "short",
    ...(due.getFullYear() === new Date().getFullYear() ? {} : { year: "2-digit" as const }),
  });
}

function applyTaskDueTint(card: HTMLElement, dueDate: string): void {
  const urgency = taskDueUrgency(dueDate);
  const surface = Math.round(urgency * 10);
  const text = Math.round(urgency * 22);
  const border = Math.round(35 + urgency * 55);
  card.classList.add("has-due");
  card.style.setProperty("--due-surface", `${surface}%`);
  card.style.setProperty("--due-surface-rest", `${100 - surface}%`);
  card.style.setProperty("--due-text", `${text}%`);
  card.style.setProperty("--due-text-rest", `${100 - text}%`);
  card.style.setProperty("--due-border", `${border}%`);
  card.style.setProperty("--due-border-rest", `${100 - border}%`);
}

interface TaskDueDateTarget {
  pageTitle: string;
  blockId: string;
  dueDate?: string;
}

function taskDueDateInputValue(value?: string): string {
  return value?.match(/^\d{4}-\d{2}-\d{2}/)?.[0] || "";
}

async function promptTaskDueDate(target: TaskDueDateTarget): Promise<void> {
  const value = await showTextDialog(
    translate("Fecha de vencimiento"),
    translate("Fecha"),
    taskDueDateInputValue(target.dueDate),
    {
      inputType: "date",
      allowEmpty: true,
      message: translate("Déjalo vacío para quitar la fecha."),
    }
  );
  if (value === null) return;
  if (value && !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    showToast(translate("Fecha no válida"));
    return;
  }
  saveTaskDueDate(target, value || null);
}

function saveTaskDueDate(target: TaskDueDateTarget, value: string | null): void {
  const page = vault.getPageByTitle(target.pageTitle);
  if (!page) {
    showToast(translate("No se encontró la nota de la tarea."));
    return;
  }
  const location = findNodeLocation(page.blocks, target.blockId);
  if (!location) {
    showToast(translate("No se encontró la tarea."));
    return;
  }
  const node = location.parentList[location.index];
  const { text, properties } = splitBlockProperties(node.content);
  const retained = properties.filter((property) => !/^task-due::/i.test(property.trim()));
  if (value) retained.push(`task-due:: ${value}`);
  node.content = `${text}${retained.length ? `\n${retained.join("\n")}` : ""}`;
  void vault.savePage(page).then(() => {
    if (currentPage.id === page.id && currentView === "editor") renderBlocksTree();
    if (currentView === "kanban") renderKanbanBoard();
    showToast(translate(value ? "Fecha de vencimiento actualizada." : "Fecha de vencimiento eliminada."));
  }).catch((error: unknown) => {
    console.error("No se pudo guardar la fecha de vencimiento:", error);
    showToast(translate("No se pudo guardar la fecha de vencimiento."));
  });
}

type KanbanVirtualLists = Record<KanbanStatus, VirtualList<KanbanTask>>;
let kanbanVirtualLists: KanbanVirtualLists | null = null;

/** Máximo de tareas montadas por columna y página. El tablero escanea todas
 * las tareas (es barato) pero solo entrega a la lista virtual una página. */
const KANBAN_TASKS_PER_PAGE = 50;
const kanbanCurrentPage: Record<KanbanStatus, number> = { todo: 1, doing: 1, done: 1 };

function kanbanPageFor(status: KanbanStatus, tasks: KanbanTask[]): KanbanTask[] {
  const totalPages = Math.max(1, Math.ceil(tasks.length / KANBAN_TASKS_PER_PAGE));
  if (kanbanCurrentPage[status] > totalPages) kanbanCurrentPage[status] = totalPages;
  if (kanbanCurrentPage[status] < 1) kanbanCurrentPage[status] = 1;
  const start = (kanbanCurrentPage[status] - 1) * KANBAN_TASKS_PER_PAGE;

  const pagination = document.getElementById(`kanban-${status}-pagination`);
  const prev = document.getElementById(`kanban-${status}-prev`) as HTMLButtonElement | null;
  const next = document.getElementById(`kanban-${status}-next`) as HTMLButtonElement | null;
  const info = document.getElementById(`kanban-${status}-page-info`);
  if (pagination) pagination.hidden = totalPages <= 1;
  if (prev) prev.disabled = kanbanCurrentPage[status] === 1;
  if (next) next.disabled = kanbanCurrentPage[status] === totalPages;
  if (info) {
    info.textContent = `${kanbanCurrentPage[status]}/${totalPages}`;
    info.setAttribute(
      "aria-label",
      `${translate("Página")} ${kanbanCurrentPage[status]}/${totalPages}`
    );
  }

  return tasks.slice(start, start + KANBAN_TASKS_PER_PAGE);
}

document.querySelectorAll<HTMLButtonElement>("[data-kanban-page-step]").forEach((button) => {
  button.addEventListener("click", () => {
    const status = button.id.match(/^kanban-(todo|doing|done)-/)?.[1] as KanbanStatus | undefined;
    const step = Number(button.dataset.kanbanPageStep ?? 0);
    if (!status || !step) return;
    kanbanCurrentPage[status] += step;
    renderKanbanBoard();
  });
});

function getKanbanVirtualLists(): KanbanVirtualLists {
  if (kanbanVirtualLists) return kanbanVirtualLists;
  const create = (id: string): VirtualList<KanbanTask> => {
    const element = document.getElementById(id) as HTMLDivElement;
    return new VirtualList<KanbanTask>({
      scroller: element,
      host: element,
      renderItem: (task) => createKanbanCard(task),
      estimateHeight: 96,
      gap: 8,
      overscan: 400,
      keyFor: (task) => task.id,
    });
  };
  kanbanVirtualLists = {
    todo: create("kanban-todo-list"),
    doing: create("kanban-doing-list"),
    done: create("kanban-done-list"),
  };
  return kanbanVirtualLists;
}

function createKanbanCard(task: KanbanTask): HTMLElement {
  const card = document.createElement("div");
  card.className = `kanban-card kanban-card-${task.status}`;
  if (task.dueDate && task.status !== "done") applyTaskDueTint(card, task.dueDate);
  card.draggable = true;
  card.dataset.taskId = task.id;
  card.setAttribute("aria-grabbed", "false");
  card.addEventListener("dragstart", (event) => {
    draggedKanbanTask = task;
    card.classList.add("is-dragging");
    card.setAttribute("aria-grabbed", "true");
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", task.id);
    }
  });
  card.addEventListener("dragend", () => {
    draggedKanbanTask = null;
    card.classList.remove("is-dragging");
    card.setAttribute("aria-grabbed", "false");
    document.querySelectorAll(".kanban-column.drop-target").forEach((column) => {
      column.classList.remove("drop-target");
    });
  });

  const text = document.createElement("div");
  text.className = "kanban-card-text markdown-rendered";
  text.innerHTML = renderMarkdownToHtml(task.text);

  const footer = document.createElement("div");
  footer.className = "kanban-card-footer";

  const pill = document.createElement("span");
  pill.className = "kanban-source-pill";
  pill.append(
    createPageIcon(Boolean(vault.getPageByTitle(task.pageTitle)?.isJournal)),
    ` ${task.pageTitle}`
  );
  pill.addEventListener("click", () => {
    loadPage(task.pageTitle);
  });

  footer.appendChild(pill);

  const dueButton = document.createElement("button");
  dueButton.type = "button";
  dueButton.className = "kanban-due-badge";
  dueButton.addEventListener("click", (event) => {
    event.stopPropagation();
    void promptTaskDueDate(task);
  });
  if (task.dueDate) {
    const dueLabel = formatTaskDueDate(task.dueDate);
    const editLabel = translate("Editar fecha de vencimiento");
    dueButton.innerText = `📅 ${dueLabel}`;
    dueButton.title = `${editLabel}: ${dueLabel}`;
    dueButton.setAttribute("aria-label", `${editLabel}: ${dueLabel}`);
    if (task.status === "done") {
      dueButton.classList.add("is-done");
    } else {
      const urgency = taskDueUrgency(task.dueDate);
      const textMix = Math.round(45 + urgency * 45);
      const surfaceMix = Math.round(7 + urgency * 9);
      dueButton.style.setProperty("--due-badge-text", `${textMix}%`);
      dueButton.style.setProperty("--due-badge-text-rest", `${100 - textMix}%`);
      dueButton.style.setProperty("--due-badge-surface", `${surfaceMix}%`);
      dueButton.style.setProperty("--due-badge-surface-rest", `${100 - surfaceMix}%`);
    }
  } else {
    const assignLabel = translate("Asignar fecha de vencimiento");
    dueButton.classList.add("is-empty");
    dueButton.innerText = "📅";
    dueButton.title = assignLabel;
    dueButton.setAttribute("aria-label", assignLabel);
  }
  footer.appendChild(dueButton);

  if (task.status === "doing" && task.doingStartedAt) {
    const elapsed = Math.floor((Date.now() - Date.parse(task.doingStartedAt)) / 1000);
    const durationText = formatDuration(elapsed);
    const durationBadge = document.createElement("span");
    durationBadge.className = "kanban-duration-badge";
    durationBadge.innerText = `⏱️ ${durationText}`;
    footer.appendChild(durationBadge);
  } else if (task.status === "done" && task.doingDurationSeconds) {
    const durationText = formatDuration(task.doingDurationSeconds);
    const durationBadge = document.createElement("span");
    durationBadge.className = "kanban-duration-badge";
    durationBadge.innerText = `✅ ${durationText}`;
    footer.appendChild(durationBadge);
  }

  card.appendChild(text);
  card.appendChild(footer);
  return card;
}

function renderKanbanBoard() {
  const countTodo = document.getElementById("count-todo") as HTMLSpanElement;
  const countDoing = document.getElementById("count-doing") as HTMLSpanElement;
  const countDone = document.getElementById("count-done") as HTMLSpanElement;
  const totalCount = document.getElementById("kanban-total-count") as HTMLSpanElement;

  const allTasks = kanbanManager.scanTasks(vault.getPages(), vault.getVersionView());
  totalCount.innerText = `${allTasks.length} tareas activas`;

  const todoTasks = kanbanManager.getTasksByStatus("todo");
  const doingTasks = kanbanManager.getTasksByStatus("doing");
  const doneTasks = kanbanManager.getTasksByStatus("done");

  countTodo.innerText = todoTasks.length.toString();
  countDoing.innerText = doingTasks.length.toString();
  countDone.innerText = doneTasks.length.toString();

  const lists = getKanbanVirtualLists();
  lists.todo.setItems(kanbanPageFor("todo", todoTasks));
  lists.doing.setItems(kanbanPageFor("doing", doingTasks));
  lists.done.setItems(
    kanbanPageFor("done", kanbanHideCompleted.checked ? [] : doneTasks)
  );

  // FASE 4-D: con el boot de metadatos las tareas llegan al revés que el
  // scan (el stream hidrata los lotes); cada hidratación re-pinta y el
  // rescan incremental procesa solo las notas recién hidratadas (epoch
  // centinela), así que re-renderizar es barato.
  void ensureKanbanContentLoaded();
}

/**
 * Borra las tareas DONE completadas hace más de los días elegidos. Se agrupa
 * por nota, se guarda una vez por página y se revierte el árbol en memoria si
 * falla la escritura. Las tareas sin `done-at::` no se tocan.
 */
async function cleanCompletedKanbanTasks(days: 7 | 30): Promise<void> {
  if (kanbanCleanInFlight) return;
  const candidates = completedTasksToRemove(
    kanbanManager.getTasksByStatus("done"),
    days,
    Date.now()
  );
  if (candidates.length === 0) {
    showToast(translate("No hay tareas completadas hace más de ese tiempo"));
    return;
  }
  const confirmed = await confirmAction(
    translate("¿Borrar las tareas completadas hace más de los días elegidos? Solo se quitan las tareas DONE con fecha anterior al límite. El deshacer es por nota."),
    translate("Confirmar acción")
  );
  if (!confirmed) return;

  kanbanCleanInFlight = true;
  kanbanCleanButtons.forEach((button) => { button.disabled = true; });
  let removed = 0;
  try {
    for (const [pageId, tasks] of groupTasksByPage(
      candidates,
      vault.getPages().map((candidate) => candidate.id)
    )) {
      const page = vault.getPages().find((candidate) => candidate.id === pageId);
      if (!page) continue;
      await vault.ensurePageLoaded(page, { pin: true });
      if (page.blocksLoaded === false) continue;

      // El task puede estar desactualizado: comprobar el bloque real antes de borrar.
      const ids = tasks
        .filter((task) => {
          const location = findNodeLocation(page.blocks, task.blockId);
          return Boolean(location && /^DONE\s/i.test(location.parentList[location.index].content));
        })
        .map((task) => task.blockId);
      if (ids.length === 0) continue;

      const previous = page.blocks;
      page.blocks = removeBlocks(page.blocks, new Set(ids));
      try {
        await vault.savePage(page, true);
        removed += ids.length;
      } catch (error) {
        page.blocks = previous;
        throw error;
      }
      // Ceder el hilo entre notas mantiene la UI fluida con bóvedas grandes.
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
    renderKanbanBoard();
    showToast(`${translate("Tareas eliminadas")}: ${removed}`);
  } catch (error) {
    console.error("No se pudieron borrar las tareas completadas:", error);
    showToast(translate("No se pudo borrar todas las tareas"));
    renderKanbanBoard();
  } finally {
    kanbanCleanInFlight = false;
    kanbanCleanButtons.forEach((button) => { button.disabled = false; });
  }
}

/** Stream de hidratación de notas para el tablero Kanban (boot de metadatos). */
let kanbanContentStream: Promise<void> | null = null;
const KANBAN_HYDRATION_BATCH = 96;

function ensureKanbanContentLoaded(): void {
  if (!isTauri() || !isMetadataOnlyBoot()) return;
  if (kanbanContentStream) return;
  kanbanContentStream = (async () => {
    const pending = vault.getPages().filter((page) => page.blocksLoaded === false);
    for (let offset = 0; offset < pending.length; offset += KANBAN_HYDRATION_BATCH) {
      if (currentView !== "kanban") break;
      const batch = pending.slice(offset, offset + KANBAN_HYDRATION_BATCH);
      await vault.loadPagesCached(batch);
      if (currentView !== "kanban") break;
      renderKanbanBoard();
    }
  })().finally(() => {
    kanbanContentStream = null;
  });
}

async function updateTaskState(task: KanbanTask, newStatus: KanbanStatus) {
  if (task.status === newStatus) return;
  const formatted = KanbanManager.formatBlockWithStatus(task.content, newStatus);
  const newContent = formatted;
  await vault.updateBlockContent(task.pageTitle, task.blockId, newContent);
  renderKanbanBoard();
}

/**
 * Añade una tarea al tablero escribiéndola como bullet en la nota diaria de la
 * fecha elegida. La fecha por defecto es hoy y también se guarda como fecha de
 * vencimiento de la tarea.
 */
async function promptNewKanbanTask(status: KanbanStatus): Promise<void> {
  const text = await showTextDialog(
    translate("Nueva tarea"),
    translate("Título de la tarea"),
    "",
    { message: translate("Se añadirá a la nota diaria de la fecha indicada.") }
  );
  if (!text) return;

  const today = localDateKey(new Date());
  const dateValue = await showTextDialog(
    translate("Fecha de la nota diaria"),
    translate("Fecha"),
    today,
    {
      inputType: "date",
      allowEmpty: true,
      message: translate("Déjalo vacío para usar la fecha de hoy."),
    }
  );
  if (dateValue === null) return;

  const date = dateValue || today;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    showToast(translate("Fecha no válida"));
    return;
  }

  const prefix = status === "todo" ? "TODO" : status === "doing" ? "DOING" : "DONE";
  const content = KanbanManager.formatBlockWithStatus(
    `${prefix} ${text}\ntask-due:: ${date}`,
    status
  );

  try {
    const journal = vault.createJournal(date);
    const saved = await vault.appendBlockToPage(journal.title, content);
    if (!saved) {
      showToast(translate("No se pudo añadir la tarea."));
      return;
    }
    renderKanbanBoard();
    showToast(translate("Tarea añadida a la nota diaria."));
  } catch (error) {
    console.error("No se pudo añadir la tarea al diario:", error);
    showToast(translate("No se pudo añadir la tarea."));
  }
}

/* ==================== BLOCK CONTEXT MENU ==================== */
function closeContextSubmenu(submenu: HTMLElement): void {
  submenu.classList.remove("is-open");
  submenu.querySelector<HTMLElement>(".context-submenu-trigger")?.setAttribute("aria-expanded", "false");
  const panel = submenu.querySelector<HTMLElement>(".context-submenu-panel");
  if (panel) panel.style.top = "";
}

function closeAllContextSubmenus(menu?: HTMLElement): void {
  const root = menu ?? document;
  root.querySelectorAll<HTMLElement>(".context-submenu.is-open").forEach(closeContextSubmenu);
}

function positionContextSubmenu(submenu: HTMLElement): void {
  const menu = submenu.closest<HTMLElement>(".custom-context-menu");
  const panel = submenu.querySelector<HTMLElement>(".context-submenu-panel");
  if (!menu || !panel) return;

  panel.style.top = "-6px";
  const menuRect = menu.getBoundingClientRect();
  const submenuRect = submenu.getBoundingClientRect();
  const panelWidth = panel.offsetWidth;
  const spaceRight = window.innerWidth - menuRect.right;
  const spaceLeft = menuRect.left;
  menu.classList.toggle("submenus-left", spaceRight < panelWidth + 12 && spaceLeft > spaceRight);

  const panelHeight = panel.offsetHeight;
  const minTop = 8 - submenuRect.top;
  const maxTop = window.innerHeight - 8 - panelHeight - submenuRect.top;
  let top = -6;
  if (top > maxTop) top = maxTop;
  if (top < minTop) top = minTop;
  panel.style.top = `${top}px`;
}

function openContextSubmenu(submenu: HTMLElement): void {
  const menu = submenu.closest<HTMLElement>(".custom-context-menu");
  menu?.querySelectorAll<HTMLElement>(".context-submenu.is-open").forEach((other) => {
    if (other !== submenu) closeContextSubmenu(other);
  });
  submenu.classList.add("is-open");
  submenu.querySelector<HTMLElement>(".context-submenu-trigger")?.setAttribute("aria-expanded", "true");
  positionContextSubmenu(submenu);
}

function initializeContextSubmenus(menu: HTMLElement): void {
  menu.querySelectorAll<HTMLElement>(".context-submenu").forEach((submenu) => {
    const trigger = submenu.querySelector<HTMLButtonElement>(".context-submenu-trigger");
    if (!trigger) return;
    let closeTimer: number | null = null;

    const cancelClose = () => {
      if (closeTimer !== null) {
        window.clearTimeout(closeTimer);
        closeTimer = null;
      }
    };
    const scheduleClose = () => {
      cancelClose();
      closeTimer = window.setTimeout(() => {
        closeTimer = null;
        closeContextSubmenu(submenu);
      }, 160);
    };

    submenu.addEventListener("mouseenter", () => {
      cancelClose();
      openContextSubmenu(submenu);
    });
    submenu.addEventListener("mouseleave", (event) => {
      if (event.relatedTarget instanceof Node && submenu.contains(event.relatedTarget)) return;
      scheduleClose();
    });
    trigger.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      cancelClose();
      openContextSubmenu(submenu);
      trigger.focus({ preventScroll: true });
    });
    trigger.addEventListener("keydown", (event) => {
      if (event.key === "ArrowRight" || event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        openContextSubmenu(submenu);
        submenu.querySelector<HTMLElement>(".context-submenu-panel .menu-item")?.focus();
      } else if (event.key === "ArrowLeft" || event.key === "Escape") {
        event.preventDefault();
        closeContextSubmenu(submenu);
        trigger.focus();
      }
    });
    submenu.querySelector<HTMLElement>(".context-submenu-panel")?.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "Escape") return;
      event.preventDefault();
      closeContextSubmenu(submenu);
      trigger.focus();
    });
    submenu.addEventListener("focusin", () => {
      cancelClose();
      openContextSubmenu(submenu);
    });
    submenu.addEventListener("focusout", (event) => {
      if (event.relatedTarget instanceof Node && submenu.contains(event.relatedTarget)) return;
      scheduleClose();
    });
  });
}

function positionContextMenu(menu: HTMLElement, x: number, y: number): void {
  const menuWidth = menu.offsetWidth;
  const menuHeight = menu.offsetHeight;
  const clampedX = Math.max(10, Math.min(x, window.innerWidth - menuWidth - 10));
  const clampedY = Math.max(10, Math.min(y, window.innerHeight - menuHeight - 10));
  menu.style.left = `${clampedX}px`;
  menu.style.top = `${clampedY}px`;
}

function getTableContextMenu(): HTMLDivElement {
  if (tableContextMenu) return tableContextMenu;
  tableContextMenu = document.createElement("div");
  tableContextMenu.className = "custom-context-menu table-context-menu";
  tableContextMenu.innerHTML = `
    <div class="menu-item" data-action="add-row-above">
      <span>Añadir fila arriba</span>
    </div>
    <div class="menu-item" data-action="add-row-below">
      <span>Añadir fila abajo</span>
    </div>
    <div class="menu-item" data-action="delete-row">
      <span>Eliminar fila</span>
    </div>
    <div class="menu-divider"></div>
    <div class="menu-item" data-action="add-col-left">
      <span>Añadir columna izquierda</span>
    </div>
    <div class="menu-item" data-action="add-col-right">
      <span>Añadir columna derecha</span>
    </div>
    <div class="menu-item" data-action="delete-col">
      <span>Eliminar columna</span>
    </div>
    <div class="menu-divider"></div>
    <div class="menu-item" data-action="move-row-up">
      <span>Mover fila arriba</span>
    </div>
    <div class="menu-item" data-action="move-row-down">
      <span>Mover fila abajo</span>
    </div>
    <div class="menu-item" data-action="move-col-left">
      <span>Mover columna izquierda</span>
    </div>
    <div class="menu-item" data-action="move-col-right">
      <span>Mover columna derecha</span>
    </div>
    <div class="menu-divider"></div>
    <div class="menu-item" data-action="fmt:bold">
      <span>Negrita</span>
    </div>
    <div class="menu-item" data-action="fmt:italic">
      <span>Cursiva</span>
    </div>
    <div class="menu-item" data-action="fmt:underline">
      <span>Subrayado</span>
    </div>
    <div class="menu-item" data-action="fmt:strike">
      <span>Tachado</span>
    </div>
    <div class="menu-item" data-action="fmt:code">
      <span>Código</span>
    </div>
    <div class="menu-item" data-action="fmt:cloze">
      <span>Cloze</span>
    </div>
    <div class="menu-item" data-action="fmt:clear">
      <span>Quitar formato</span>
    </div>
  `;
  document.body.appendChild(tableContextMenu);

  tableContextMenu.querySelectorAll<HTMLDivElement>(".menu-item").forEach(item => {
    item.addEventListener("click", () => {
      const action = item.dataset.action;
      if (action && tableContextMenuState) {
        handleTableAction(action, tableContextMenuState);
      }
      hideAllContextMenus();
    });
  });

  return tableContextMenu;
}

function showTableContextMenu(table: HTMLTableElement, cell: HTMLTableCellElement, x: number, y: number) {
  const menu = getTableContextMenu();
  cell.focus();
  const rows = Array.from(table.querySelectorAll<HTMLTableRowElement>("tr"));
  const rowIndex = cell.parentElement ? rows.indexOf(cell.parentElement as HTMLTableRowElement) : 0;
  const colIndex = parseInt(cell.dataset.colIndex || "0");
  tableContextMenuState = { table, targetCell: cell, rowIndex, colIndex };

  runModalBoundary("el menú contextual de tabla", hideAllContextMenus, () => {
    closeDisplayMenu(contextMenu);
    closeDisplayMenu(bulletContextMenu);
    closeDisplayMenu(sidebarContextMenu);
    openDisplayMenu(menu, "block");
    positionContextMenu(menu, x, y);
  });
}

function handleTableAction(
  action: string,
  state: { table: HTMLTableElement; targetCell: HTMLTableCellElement; rowIndex: number; colIndex: number }
) {
  if (action.startsWith("fmt:")) {
    const blockId = state.targetCell.closest<HTMLElement>(".block-item")?.dataset.id;
    if (!blockId) return;
    formatSelectedTableCell(
      blockId,
      action.slice(4) as TableFormatAction,
      contextSelectionRange.start,
      contextSelectionRange.end
    );
    return;
  }

  const { table } = state;
  const editor = table.closest<HTMLElement>(".block-editor");
  if (!editor) return;

  // Las acciones sobre filas/columnas se aplican al Markdown para mantener una
  // única fuente de verdad (y para que las alineaciones no se pierdan).
  applyTableEditToBlockTable(table, action as TableEditAction);
}

function moveTableRow(table: HTMLTableElement, fromIndex: number, toIndex: number) {
  const tbody = table.querySelector("tbody");
  if (!tbody) return;

  const rows = Array.from(tbody.querySelectorAll<HTMLTableRowElement>("tr"));
  const fromRow = rows[fromIndex - 1];
  const toRow = rows[toIndex - 1];
  if (!fromRow || !toRow || fromRow === toRow) return;

  if (toIndex < fromIndex) {
    tbody.insertBefore(fromRow, toRow);
  } else {
    tbody.insertBefore(fromRow, toRow.nextSibling);
  }

  updateTableRowIndices(table);
}

function moveTableColumn(table: HTMLTableElement, fromIndex: number, toIndex: number) {
  const allRows = Array.from(table.querySelectorAll("tr"));

  allRows.forEach(row => {
    const cells = Array.from(row.querySelectorAll("th, td"));
    if (fromIndex >= cells.length || toIndex >= cells.length) return;

    const cell = cells[fromIndex];
    if (toIndex < fromIndex) {
      row.insertBefore(cell, cells[toIndex]);
    } else {
      row.insertBefore(cell, cells[toIndex + 1]);
    }
  });

  updateTableColIndices(table);
}

function updateTableRowIndices(table: HTMLTableElement) {
  const thead = table.querySelector("thead");
  const tbody = table.querySelector("tbody");

  if (thead) {
    const headerRow = thead.querySelector("tr");
    if (headerRow) headerRow.dataset.rowIndex = "0";
  }

  if (tbody) {
    Array.from(tbody.querySelectorAll("tr")).forEach((row, index) => {
      row.dataset.rowIndex = String(index + 1);
    });
  }
}

function updateTableColIndices(table: HTMLTableElement) {
  const allRows = Array.from(table.querySelectorAll("tr"));

  allRows.forEach(row => {
    const cells = Array.from(row.querySelectorAll<HTMLElement>("th, td"));
    cells.forEach((cell, index) => {
      cell.dataset.colIndex = String(index);
    });
  });
}

function saveTableChanges(editor: HTMLElement) {
  const blockItem = editor.closest<HTMLElement>(".block-item");
  if (!blockItem) return;

  const blockId = blockItem.dataset.id;
  if (!blockId) return;

  const page = findPageForBlock(blockId);
  if (!page) return;
  const location = findNodeLocation(page.blocks, blockId);
  if (!location) return;

  const content = serializeEditorContent(editor);
  setVisibleBlockContent(location.parentList[location.index], content);

  void vault.savePage(page);
}

function showBlockContextMenu(x: number, y: number) {
  runModalBoundary("el menú contextual", hideAllContextMenus, () => {
    closeDisplayMenu(bulletContextMenu);
    closeDisplayMenu(sidebarContextMenu);
    if (tableContextMenu) closeDisplayMenu(tableContextMenu);
    contextMenu.classList.remove("submenus-left");
    closeAllContextSubmenus(contextMenu);
    contextTextSelection.hidden = getSelectedContextText() === null;
    // Con bullets seleccionados (pero sin selección de texto) ofrecer copiar el
    // subtree, igual que hace el menú del icono de bullet.
    const copyBullets = document.getElementById("ctx-copy-bullets");
    if (copyBullets) copyBullets.hidden = selectedBulletIds.length === 0 || getSelectedContextText() !== null;
    const copyBulletsLabel = document.getElementById("ctx-copy-bullets-label");
    if (copyBulletsLabel) {
      copyBulletsLabel.textContent = translate(
        "Copiar bullets"
      );
    }
    contextImageOcclusion.hidden = contextImageSource === null;
    const title = contextMenu.querySelector<HTMLElement>(".context-menu-title");
    if (title) title.textContent = translate(contextImageSource === null ? "Texto" : "Imagen");
    openDisplayMenu(contextMenu, "flex");
    positionContextMenu(contextMenu, x, y);
  });
}

function showBulletContextMenu(x: number, y: number) {
  runModalBoundary("el menú contextual", hideAllContextMenus, () => {
    closeDisplayMenu(contextMenu);
    closeDisplayMenu(sidebarContextMenu);
    if (tableContextMenu) closeDisplayMenu(tableContextMenu);
    bulletContextMenu.classList.remove("submenus-left");
    closeAllContextSubmenus(bulletContextMenu);
    contextTextSelection.hidden = true;
    contextImageOcclusion.hidden = true;
    contextSelectionRange = { start: 0, end: 0 };
    const hasMultipleBullets = selectedBulletIds.length > 1;
    const copyLabel = document.getElementById("ctx-copy-label");
    const cutLabel = document.getElementById("ctx-cut-label");
    const deleteLabel = document.getElementById("ctx-delete-label");
    if (copyLabel) copyLabel.textContent = translate(hasMultipleBullets ? "Copiar bullets" : "Copiar bullet");
    if (cutLabel) cutLabel.textContent = translate(hasMultipleBullets ? "Cortar bullets seleccionados" : "Cortar bullet");
    if (deleteLabel) deleteLabel.textContent = translate(hasMultipleBullets ? "Borrar bullets seleccionados" : "Borrar bullet");
    const dueItem = document.getElementById("ctx-due-date");
    const dueValue = document.getElementById("ctx-due-date-value");
    if (dueItem) {
      const location = contextTargetBlockId
        ? findNodeLocation(getContextPage().blocks, contextTargetBlockId)
        : null;
      const content = location ? location.parentList[location.index].content : "";
      const dueDate = location ? KanbanManager.parseTaskDueDate(content) : undefined;
      const isTask = /^(?:TODO|LATER|DOING|NOW|DONE)\s+/i.test(
        splitBlockProperties(content).text.trimStart()
      );
      dueItem.hidden = !isTask && !dueDate;
      if (dueValue) {
        dueValue.textContent = dueDate ? formatTaskDueDate(dueDate) : "";
        dueValue.hidden = !dueDate;
      }
    }
    openDisplayMenu(bulletContextMenu, "flex");
    positionContextMenu(bulletContextMenu, x, y);
  });
}

function showSidebarContextMenu(x: number, y: number, pageId: string, pageTitle: string) {
  runModalBoundary("el menú contextual", hideAllContextMenus, () => {
    hideAllContextMenus();
    sidebarContextPageId = pageId;
    sidebarContextPageTitle = pageTitle;

    // Etiqueta dinámica de fijar/desfijar según el estado actual de la página.
    const page = vault.getPages().find((item) => item.id === pageId);
    const pinLabel = document.getElementById("sctx-pin-label");
    if (pinLabel) {
      pinLabel.textContent = translate(page?.pinned ? "Desfijar nota" : "Fijar nota");
    }

    // Abrir con la app del sistema solo en la aplicación de escritorio. Se usa
    // display en vez de `hidden`: el CSS de .menu-item puede anularlo.
    const openSystemItem = document.getElementById("sctx-open-system");
    if (openSystemItem) openSystemItem.style.display = isTauri() ? "" : "none";

    openDisplayMenu(sidebarContextMenu, "flex");
    // Medir el menú ya visible para el anclaje; las constantes quedan como
    // respaldo si la medida no está disponible (display 0).
    const menuWidth = sidebarContextMenu.offsetWidth > 0 ? sidebarContextMenu.offsetWidth : 200;
    const menuHeight = sidebarContextMenu.offsetHeight > 0 ? sidebarContextMenu.offsetHeight : 186;
    const clampedX = Math.min(x, window.innerWidth - menuWidth - 10);
    const clampedY = Math.min(y, window.innerHeight - menuHeight - 10);

    sidebarContextMenu.style.left = `${clampedX}px`;
    sidebarContextMenu.style.top = `${clampedY}px`;
  });
}

function hideAllContextMenus() {
  closeDisplayMenu(contextMenu);
  closeDisplayMenu(bulletContextMenu);
  closeDisplayMenu(sidebarContextMenu);
  if (tableContextMenu) closeDisplayMenu(tableContextMenu);
  closeAllContextSubmenus();
  contextMenu.classList.remove("submenus-left");
  bulletContextMenu.classList.remove("submenus-left");
  contextTextSelection.hidden = true;
  const copyBullets = document.getElementById("ctx-copy-bullets");
  if (copyBullets) copyBullets.hidden = true;
  contextTargetBlockId = null;
  contextTargetPage = null;
  contextImageSource = null;
  contextImageOcclusion.hidden = true;
  tableContextMenuState = null;
}

window.addEventListener("click", (e) => {
  if (
    !contextMenu.contains(e.target as Node) &&
    !bulletContextMenu.contains(e.target as Node) &&
    !sidebarContextMenu.contains(e.target as Node) &&
    !(tableContextMenu && tableContextMenu.contains(e.target as Node))
  ) {
    hideAllContextMenus();
  }
});

const closeMenuOnAction = (event: MouseEvent) => {
  if (
    event.target instanceof Element &&
    event.target.closest(".menu-item, .fmt-btn") &&
    !event.target.closest(".context-submenu-trigger")
  ) {
    hideAllContextMenus();
  }
};
contextMenu.addEventListener("click", closeMenuOnAction);
bulletContextMenu.addEventListener("click", closeMenuOnAction);
sidebarContextMenu.addEventListener("click", closeMenuOnAction);
initializeContextSubmenus(contextMenu);
initializeContextSubmenus(bulletContextMenu);

/* El menú contextual de Navegación (Atrás/Adelante/Recargar) se eliminó: los
 * botones de la cabecera siguen haciendo lo mismo. Solo se suprime el menú
 * nativo del WebView en las zonas que no son campos de formulario, y se
 * cierran los menús propios que pudiera haber abiertos. */
const graphCanvasEl = document.getElementById("graph-canvas");
document.addEventListener("contextmenu", (event) => {
  if (graphCanvasEl && graphCanvasEl.contains(event.target as Node)) {
    event.preventDefault();
    return;
  }
  const target = event.target;
  const isFormField = target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLElement &&
      target.isContentEditable &&
      !target.closest(".block-editor"));
  if (isFormField) return;
  event.preventDefault();
  hideAllContextMenus();
});

async function copyOrCutContextSelection(cut: boolean): Promise<void> {
  const blockId = contextTargetBlockId;
  const selectedText = getSelectedContextText();
  if (!blockId || selectedText === null) return;
  const page = getContextPage();

  try {
    await writeClipboardText(selectedText);
  } catch (error) {
    console.error("No se pudo copiar la selección al portapapeles:", error);
    showToast("No se pudo acceder al portapapeles.");
    hideAllContextMenus();
    return;
  }

  if (cut) {
    const location = findNodeLocation(page.blocks, blockId);
    if (location) {
      const block = location.parentList[location.index];
      const content = getVisibleBlockContent(block.content);
      const { start, end } = contextSelectionRange;
      setVisibleBlockContent(block, content.slice(0, start) + content.slice(end));
      await vault.savePage(page);
      renderBlocksTree();
    }
  }
  hideAllContextMenus();
}

function deleteContextSelection(): void {
  const blockId = contextTargetBlockId;
  if (!blockId || getSelectedContextText() === null) return;
  const page = getContextPage();
  const location = findNodeLocation(page.blocks, blockId);
  if (location) {
    const block = location.parentList[location.index];
    const content = getVisibleBlockContent(block.content);
    const { start, end } = contextSelectionRange;
    setVisibleBlockContent(block, content.slice(0, start) + content.slice(end));
    void vault.savePage(page);
    renderBlocksTree();
  }
  hideAllContextMenus();
}

document.getElementById("ctx-text-copy")?.addEventListener("click", () => {
  void copyOrCutContextSelection(false);
});
document.getElementById("ctx-copy-bullets")?.addEventListener("click", () => {
  void copySelectedBullets();
  hideAllContextMenus();
});
document.getElementById("ctx-text-cut")?.addEventListener("click", () => {
  void copyOrCutContextSelection(true);
});
document.getElementById("ctx-text-delete")?.addEventListener("click", deleteContextSelection);
ctxIndentBtn?.addEventListener("click", () => {
  if (!currentPage) return;
  const ids = selectedBulletIds.length ? selectedBulletIds : (contextTargetBlockId ? [contextTargetBlockId] : []);
  if (ids.length === 0) return;
  const previousTree = currentPage.blocks;
  const newTree = indentBlocks(previousTree, new Set(ids));
  if (!newTree) return;
  currentPage.blocks = newTree;
  documentHistory.capture(currentPage.id, previousTree, currentPage.title);
  vault.savePage(currentPage);
  renderBlocksTree();
  contextMenu.classList.remove("visible");
});
ctxOutdentBtn?.addEventListener("click", () => {
  if (!currentPage) return;
  const ids = selectedBulletIds.length ? selectedBulletIds : (contextTargetBlockId ? [contextTargetBlockId] : []);
  if (ids.length === 0) return;
  const previousTree = currentPage.blocks;
  const newTree = outdentBlocks(previousTree, new Set(ids));
  if (!newTree) return;
  currentPage.blocks = newTree;
  documentHistory.capture(currentPage.id, previousTree, currentPage.title);
  vault.savePage(currentPage);
  renderBlocksTree();
  contextMenu.classList.remove("visible");
});
document.getElementById("ctx-text-paste")?.addEventListener("click", () => {
  void pasteContextSelection(true);
});
document.getElementById("ctx-text-paste-plain")?.addEventListener("click", () => {
  void pasteContextSelection(false);
});

/**
 * Lee el portapapeles para el menú (fuera del evento paste no hay
 * clipboardData): en el navegador se intenta la lectura rica de la Clipboard
 * API (con límite de tiempo); en Tauri se omite porque navigator.clipboard.read()
 * pide permiso al WebView2 en Windows y ese permiso no es necesario: el plugin
 * clipboard-manager ya está autorizado en capabilities/default.json. El
 * pegado con formato rico por teclado sigue usando event.clipboardData.
 */
async function readClipboardForPaste(): Promise<{ text: string; html: string } | null> {
  try {
    const clipboard = navigator.clipboard;
    if (!isTauri() && clipboard?.read) {
      const richRead = (async (): Promise<{ text: string; html: string } | null> => {
        const items = await clipboard.read();
        let text = "";
        let html = "";
        for (const item of items) {
          if (item.types.includes("text/plain")) {
            text = await (await item.getType("text/plain")).text();
          }
          if (item.types.includes("text/html")) {
            html = await (await item.getType("text/html")).text();
          }
        }
        return { text, html };
      })();
      const rich = await Promise.race([
        richRead.catch(() => null),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 1200)),
      ]);
      if (rich && (rich.text || rich.html)) return rich;
    }
  } catch {
    // Sin permiso o API no disponible: sigue el respaldo de solo texto.
  }
  try {
    if (isTauri()) {
      const text = await readClipboardText();
      return { text, html: "" };
    }
    if (navigator.clipboard?.readText) {
      return { text: await navigator.clipboard.readText(), html: "" };
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Pegado desde el menú contextual. Con formato: el HTML del portapapeles se
 * convierte con lista blanca a Markdown y las listas de bullets usan el
 * flujo de reconstrucción jerárquica del editor. Sin formato: solo el
 * text/plain crudo. En ambos casos el resultado vive en el modelo Markdown,
 * nunca HTML del portapapeles inyectado directo al DOM.
 */
async function pasteContextSelection(withFormat: boolean): Promise<void> {
  const blockId = contextTargetBlockId;
  hideAllContextMenus();
  if (!blockId) return;
  const page = getContextPage();
  const location = findNodeLocation(page.blocks, blockId);
  if (!location) return;
  const block = location.parentList[location.index];
  // En un bloque de imagen el pegado vive en su propio flujo auditado; aquí
  // el pegado de texto no debe tocar el contenido de imagen.
  if (block.type === "image") return;

  // En Tauri, usar el mismo camino que Ctrl+V: el plugin readImage ya tiene
  // permiso concedido (clipboard-manager:allow-read-image) y no dispara el
  // diálogo de permisos del WebView. force=true evita el debounce del pegado
  // por teclado; si no hay imagen, readImage falla en silencio y se continúa
  // con la ruta de texto de abajo.
  if (isTauri() && await pasteNativeClipboardImage(blockId, true, page)) return;

  const content = getVisibleBlockContent(block.content);
  const clipboard = await readClipboardForPaste();
  const payload = clipboard ? (withFormat
    ? (clipboard.html ? sanitizePastedHtmlToMarkdown(clipboard.html) || clipboard.text : clipboard.text)
    : clipboard.text) : "";
  if (!payload.trim()) {
    if (!clipboard) showToast(translate("No se pudo acceder al portapapeles."));
    return;
  }

  if (withFormat && /^\s*(?:[-*+]|\d+\.)\s+/m.test(payload)) {
    await pasteBulletClipboard(blockId, payload, page);
    return;
  }

  const { start, end } = contextSelectionRange;
  const caret = Math.min(end, content.length);
  setVisibleBlockContent(block, content.slice(0, start) + payload + content.slice(caret));
  await vault.savePage(page);
  renderBlocksTree();
}

// Format toolbar in context menu
contextMenu.querySelectorAll<HTMLButtonElement>(".fmt-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    if (!contextTargetBlockId) return;
    const page = getContextPage();
    const fmt = btn.dataset.fmt as "bold" | "italic" | "underline" | "strike" | "code";
    const loc = findNodeLocation(page.blocks, contextTargetBlockId);
    if (loc) {
      const node = loc.parentList[loc.index];
      setVisibleBlockContent(node, applyFormatting(
        getVisibleBlockContent(node.content),
        fmt,
        contextSelectionRange.start,
        contextSelectionRange.end
      ));
      vault.savePage(page);
      renderBlocksTree();
    }
    hideAllContextMenus();
  });
});

// Cloze Deletion Context Action
document.getElementById("ctx-cloze")?.addEventListener("click", () => {
  if (!contextTargetBlockId) return;
  const page = getContextPage();
  const loc = findNodeLocation(page.blocks, contextTargetBlockId);
  if (loc) {
    const node = loc.parentList[loc.index];
    const { start, end } = contextSelectionRange;
    const text = getVisibleBlockContent(node.content);
    if (end > start && end <= text.length) {
      const selected = text.slice(start, end);
      setVisibleBlockContent(node, text.slice(0, start) + `==${selected}==` + text.slice(end));
    } else {
      setVisibleBlockContent(node, `==${text}==`);
    }
    // El propio `==...==` ya genera tarjeta; no añadir `#card` si el bloque ya
    // era una tarjeta (p. ej. con `::`) para no cambiar su huella.
    if (!isFlashcardBlockContent(node.content)) {
      setVisibleBlockContent(node, `${getVisibleBlockContent(node.content)} #card`);
    }
    ensureBlockCreatedAt(node);
    vault.savePage(page);
    renderBlocksTree();
  }
  hideAllContextMenus();
});

// Convert to Flashcard
document.getElementById("ctx-flashcard")?.addEventListener("click", () => {
  if (!contextTargetBlockId) return;
  const page = getContextPage();
  const loc = findNodeLocation(page.blocks, contextTargetBlockId);
  if (loc) {
    const node = loc.parentList[loc.index];
    // Misma regla que el atajo: `::`, cloze y oclusiones ya son tarjetas y
    // añadir `#card` cambiaría la pregunta y la huella del diario.
    if (isFlashcardBlockContent(node.content)) {
      showToast(translate("El bloque principal ya es una tarjeta o está vacío."));
    } else {
      const text = getVisibleBlockContent(node.content);
      setVisibleBlockContent(node, `${text} #card`);
      ensureBlockCreatedAt(node);
      vault.savePage(page);
      renderBlocksTree();
    }
  }
  hideAllContextMenus();
});

// Quita los marcadores de flashcard conservando el contenido del bullet.
document.getElementById("ctx-remove-flashcard")?.addEventListener("click", () => {
  if (
    selectedBulletIds.length > 1 &&
    contextTargetBlockId &&
    selectedBulletIds.includes(contextTargetBlockId)
  ) {
    deleteFlashcardsInSelection();
    hideAllContextMenus();
    return;
  }
  if (!contextTargetBlockId) return;
  const page = getContextPage();
  const loc = findNodeLocation(page.blocks, contextTargetBlockId);
  if (loc) {
    const node = loc.parentList[loc.index];
    const next = isFlashcardBlockContent(node.content)
      ? removeFlashcardMarkers(node.content)
      : node.content;
    if (next === node.content) {
      showToast("Este bullet no es una flashcard.");
    } else {
      node.content = next;
      void vault.savePage(page);
      renderBlocksTree();
      showToast(translate("Flashcard eliminada; el contenido se conservó."));
    }
  }
  hideAllContextMenus();
});

// Toggle Task
document.getElementById("ctx-task")?.addEventListener("click", () => {
  if (!contextTargetBlockId) return;
  const page = getContextPage();
  const loc = findNodeLocation(page.blocks, contextTargetBlockId);
  if (loc) {
    const node = loc.parentList[loc.index];
    node.content = toggleTaskStatus(node.content);
    vault.savePage(page);
    renderBlocksTree();
  }
  hideAllContextMenus();
});

// Task due date
document.getElementById("ctx-due-date")?.addEventListener("click", () => {
  const blockId = contextTargetBlockId;
  if (!blockId) return;
  const page = getContextPage();
  const location = findNodeLocation(page.blocks, blockId);
  if (!location) return;
  const dueDate = KanbanManager.parseTaskDueDate(location.parentList[location.index].content);
  const pageTitle = page.title;
  hideAllContextMenus();
  void promptTaskDueDate({ pageTitle, blockId, dueDate });
});

contextMenu.querySelectorAll<HTMLButtonElement>("[data-heading]").forEach((button) => {
  button.addEventListener("click", () => {
    const level = Number(button.dataset.heading);
    if (contextTargetBlockId && level >= 1 && level <= 6) applyHeading(contextTargetBlockId, level);
  });
});

contextMenu.querySelectorAll<HTMLButtonElement>(".context-color-swatch[data-color]").forEach((button) => {
  button.addEventListener("click", () => {
    const color = button.dataset.color;
    const mode = contextMenu.querySelector<HTMLInputElement>('input[name="context-color-mode"]:checked')?.value;
    if (contextTargetBlockId && color && (mode === "text" || mode === "background")) {
      applyBlockColor(contextTargetBlockId, color, mode);
    }
  });
});

document.getElementById("ctx-clear-color")?.addEventListener("click", () => {
  if (!contextTargetBlockId) return;
  const page = getContextPage();
  setBlockProperty(contextTargetBlockId, "color", null, page);
  setBlockProperty(contextTargetBlockId, "background-color", null, page);
  void vault.savePage(page);
  renderBlocksTree();
  hideAllContextMenus();
});

// Clear inline formatting (bold, italic, underline, strike, code, cloze)
document.getElementById("ctx-clear-format")?.addEventListener("click", () => {
  if (!contextTargetBlockId) return;
  const page = getContextPage();
  const targets = selectedBulletIds.length > 1 && selectedBulletIds.includes(contextTargetBlockId)
    ? selectedBulletIds
    : [contextTargetBlockId];
  targets.forEach((targetId) => {
    const loc = findNodeLocation(page.blocks, targetId);
    if (!loc) return;
    const node = loc.parentList[loc.index];
    const isMulti = targets.length > 1;
    const range = isMulti ? { start: 0, end: 0 } : contextSelectionRange;
    setVisibleBlockContent(node, clearFormatting(
      getVisibleBlockContent(node.content),
      range.start,
      range.end
    ));
    // «Limpiar formato» también quita el encabezado: es una propiedad del
    // bloque, no formato inline, y antes sobrevivía a esta acción.
    setBlockProperty(targetId, "heading", null, page);
  });
  vault.savePage(page);
  renderBlocksTree();
  hideAllContextMenus();
});

document.getElementById("ctx-clear-heading")?.addEventListener("click", () => {
  if (!contextTargetBlockId) return;
  applyHeading(contextTargetBlockId, null);
});

// Move Up
document.getElementById("ctx-move-up")?.addEventListener("click", () => {
  if (!contextTargetBlockId) return;
  const page = getContextPage();
  const updated = moveBlockUp(page.blocks, contextTargetBlockId);
  if (updated) {
    page.blocks = updated;
    vault.savePage(page);
    renderBlocksTree();
  }
  hideAllContextMenus();
});

// Move Down
document.getElementById("ctx-move-down")?.addEventListener("click", () => {
  if (!contextTargetBlockId) return;
  const page = getContextPage();
  const updated = moveBlockDown(page.blocks, contextTargetBlockId);
  if (updated) {
    page.blocks = updated;
    vault.savePage(page);
    renderBlocksTree();
  }
  hideAllContextMenus();
});

async function copyOrCutContextTarget(cut: boolean): Promise<void> {
  const blockId = contextTargetBlockId;
  if (!blockId) return;
  const page = getContextPage();
  if (selectedBulletIds.length > 1) {
    try {
      const roots = getSelectedBlockRoots(page.blocks, new Set(selectedBulletIds));
      const markdown = roots.map((root) => serializeBlockSubtree(root)).join("\n");
      await writeClipboardText(markdown);
      if (cut) await deleteSelectedBullets(page);
      else showToast("Bullets seleccionados copiados.");
    } catch (error) {
      console.error("No se pudieron copiar los bullets seleccionados:", error);
      showToast("No se pudieron copiar los bullets seleccionados.");
    }
    hideAllContextMenus();
    return;
  }
  const location = findNodeLocation(page.blocks, blockId);
  if (!location) {
    hideAllContextMenus();
    return;
  }
  const block = location.parentList[location.index];

  try {
    await writeClipboardText(serializeBlockSubtree(block));
  } catch (error) {
    console.error("No se pudo copiar el contenido al portapapeles:", error);
    showToast("No se pudo acceder al portapapeles.");
    hideAllContextMenus();
    return;
  }

  if (cut) {
    page.blocks = removeBlock(page.blocks, blockId);
    void vault.savePage(page);
    renderBlocksTree();
  }
  hideAllContextMenus();
}

document.getElementById("ctx-copy")?.addEventListener("click", () => {
  void copyOrCutContextTarget(false);
});
document.getElementById("ctx-cut")?.addEventListener("click", () => {
  void copyOrCutContextTarget(true);
});

document.getElementById("ctx-delete")?.addEventListener("click", () => {
  const page = getContextPage();
  if (selectedBulletIds.length > 1) {
    void deleteSelectedBullets(page);
    hideAllContextMenus();
    return;
  }
  if (!contextTargetBlockId) return;
  const location = findNodeLocation(page.blocks, contextTargetBlockId);
  if (!location) {
    hideAllContextMenus();
    return;
  }
  page.blocks = removeBlock(page.blocks, contextTargetBlockId);
  vault.savePage(page);
  renderBlocksTree();
  hideAllContextMenus();
});

/** Ajusta la imagen al viewport sin agrandarla: el stage mide lo que mide la
 * imagen y las máscaras porcentuales siguen coincidiendo con lo dibujado. */
function fitOcclusionImageToViewport(): void {
  const viewport = document.getElementById("image-occlusion-viewport");
  if (!viewport || !imageOcclusionImage.naturalWidth || !imageOcclusionImage.naturalHeight) return;
  const vpStyle = getComputedStyle(viewport);
  const width = Math.max(0, viewport.clientWidth
    - parseFloat(vpStyle.paddingLeft) - parseFloat(vpStyle.paddingRight));
  const height = Math.max(0, viewport.clientHeight
    - parseFloat(vpStyle.paddingTop) - parseFloat(vpStyle.paddingBottom));
  const scale = occlusionFitScale(
    imageOcclusionImage.naturalWidth,
    imageOcclusionImage.naturalHeight,
    width,
    height
  );
  imageOcclusionImage.style.width = `${Math.round(imageOcclusionImage.naturalWidth * scale)}px`;
  imageOcclusionImage.style.height = `${Math.round(imageOcclusionImage.naturalHeight * scale)}px`;
}

window.addEventListener("resize", () => {
  if (!imageOcclusionOverlay.hidden) fitOcclusionImageToViewport();
});

function renderImageOcclusionEditor(): void {
  imageOcclusionLayer.replaceChildren();
  // Misma caja de referencia que imagePoint(): el rect de la imagen. Antes se
  // usaba el layer, que podía ser más ancho que la imagen y desplazaba la
  // punta del cursor respecto al borde dibujado.
  appendOcclusionMasks(
    imageOcclusionLayer,
    imageOcclusionRegions,
    imageOcclusionImage,
    "image-occlusion-mask",
    undefined,
    true
  );
  if (imageOcclusionDraft) {
    appendOcclusionMasks(
      imageOcclusionLayer,
      [imageOcclusionDraft],
      imageOcclusionImage,
      "image-occlusion-mask",
      undefined,
      true
    );
  }


  imageOcclusionSelectTool.classList.toggle("active", imageOcclusionTool === "select");
  imageOcclusionDrawTool.classList.toggle("active", imageOcclusionTool === "draw");
  imageOcclusionViewport.classList.toggle("is-selecting", imageOcclusionTool === "select");

  if (imageOcclusionMarqueePx) {
    imageOcclusionMarqueeEl.hidden = false;
    imageOcclusionMarqueeEl.style.left = `${imageOcclusionMarqueePx.x}px`;
    imageOcclusionMarqueeEl.style.top = `${imageOcclusionMarqueePx.y}px`;
    imageOcclusionMarqueeEl.style.width = `${imageOcclusionMarqueePx.width}px`;
    imageOcclusionMarqueeEl.style.height = `${imageOcclusionMarqueePx.height}px`;
  } else {
    imageOcclusionMarqueeEl.hidden = true;
  }

  occlusionGroupFrames(imageOcclusionRegions).forEach((frame) => {
    const box = document.createElement("div");
    box.className = "image-occlusion-group-frame";
    box.dataset.occlusionGroup = String(frame.cId);
    box.style.left = `${frame.x * 100}%`;
    box.style.top = `${frame.y * 100}%`;
    box.style.width = `${frame.width * 100}%`;
    box.style.height = `${frame.height * 100}%`;
    box.setAttribute("aria-hidden", "true");
    imageOcclusionLayer.appendChild(box);
  });

  const handleIndices = new Set(
    occlusionHandleIndices(selectedImageOcclusionIndices, selectedImageOcclusionIndex)
  );
  imageOcclusionRegions.forEach((region, index) => {
    const selection = document.createElement("div");
    selection.className = `image-occlusion-selection${selectedImageOcclusionIndices.has(index) ? " selected" : ""}`;
    selection.dataset.occlusionIndex = String(index);
    selection.style.left = `${region.x * 100}%`;
    selection.style.top = `${region.y * 100}%`;
    selection.style.width = `${region.width * 100}%`;
    selection.style.height = `${region.height * 100}%`;
    selection.style.transform = `rotate(${region.rotation || 0}deg)`;
    selection.setAttribute("aria-label", `${translate("Área")} ${index + 1}`);

    if (handleIndices.has(index)) {
      ["n", "ne", "e", "se", "s", "sw", "w", "nw"].forEach((edge) => {
        const handle = document.createElement("span");
        handle.className = `image-occlusion-resize-handle handle-${edge}`;
        handle.dataset.occlusionIndex = String(index);
        handle.dataset.occlusionHandle = edge;
        handle.setAttribute("aria-hidden", "true");
        selection.appendChild(handle);
      });
    }
    imageOcclusionLayer.appendChild(selection);
  });

  const selectedRegion = selectedImageOcclusionIndex === null
    ? null
    : imageOcclusionRegions[selectedImageOcclusionIndex] || null;
  const selectedHint = selectedRegion?.hint || "";
  if (imageOcclusionHintInput.value !== selectedHint) imageOcclusionHintInput.value = selectedHint;
  imageOcclusionHintInput.disabled = !selectedRegion;
  const selectedColor = selectedRegion?.color || imageOcclusionColorInput.value || "#4ade80";
  if (imageOcclusionColorInput.value !== selectedColor) imageOcclusionColorInput.value = selectedColor;
  document.querySelectorAll<HTMLButtonElement>(
    "#image-occlusion-scale-down, #image-occlusion-scale-up, #image-occlusion-rotate-left, #image-occlusion-rotate-right, " +
    "#image-occlusion-align-left, #image-occlusion-align-center, #image-occlusion-align-right, " +
    "#image-occlusion-align-top, #image-occlusion-align-middle, #image-occlusion-align-bottom"
  ).forEach((button) => {
    button.disabled = !selectedRegion;
  });
  document.querySelectorAll<HTMLButtonElement>(
    "#image-occlusion-distribute-horizontal, #image-occlusion-distribute-vertical"
  ).forEach((button) => {
    button.disabled = imageOcclusionRegions.length < 3;
  });
  imageOcclusionFinishPolygon.hidden = imageOcclusionShape !== "polygon" || imageOcclusionPolygonPoints.length < 3;

  imageOcclusionList.replaceChildren();
  if (imageOcclusionRegions.length === 0) {
    const empty = document.createElement("span");
    empty.className = "image-occlusion-empty";
    empty.innerText = "Todavía no hay áreas ocultas. Arrastra sobre la imagen para añadir una.";
    imageOcclusionList.appendChild(empty);
    return;
  }

  imageOcclusionGroupButton.disabled = selectedImageOcclusionIndices.size < 2;
  imageOcclusionUngroupButton.disabled = !Array.from(selectedImageOcclusionIndices).some(
    (index) => typeof imageOcclusionRegions[index]?.cId === "number"
  );

  imageOcclusionRegions.forEach((region, index) => {
    const row = document.createElement("div");
    row.className = `image-occlusion-list-item${selectedImageOcclusionIndices.has(index) ? " selected" : ""}`;
    row.dataset.regionIndex = String(index);
    const label = document.createElement("span");
    const groupSuffix = typeof region.cId === "number" ? ` · c${region.cId}` : "";
    label.innerText = `Área ${index + 1}${groupSuffix}`;
    // Clic en cualquier parte de la fila (no solo en el texto) para poder
    // seleccionar con Shift/Ctrl sin acertar justo en la etiqueta.
    row.addEventListener("click", (event) => {
      if (event.target instanceof Element && event.target.closest("button")) return;
      selectOcclusionRegion(index, event);
      renderImageOcclusionEditor();
    });
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "btn-icon";
    remove.title = `Eliminar área ${index + 1}`;
    remove.innerText = "×";
    // La eliminación se gestiona en el delegado del overlay para que la X
    // borre solo su fila, nunca toda la selección actual.
    row.append(label, remove);
    imageOcclusionList.appendChild(row);
  });
}

function openImageOcclusionEditor(blockId: string, source: string): void {
  const targetPage = findPageForBlock(blockId);
  const location = targetPage ? findNodeLocation(targetPage.blocks, blockId) : null;
  if (!location) {
    showToast("No se encontró el bloque de la imagen.");
    return;
  }
  runModalBoundary("el editor de oclusiones", closeImageOcclusionEditor, () => {
    const node = location.parentList[location.index];
    imageOcclusionTarget = { blockId, source };
    imageOcclusionRegions = parseImageOcclusions(node.content)
      .filter((region) => region.source === source)
      .map(cloneImageOcclusionRegion);
    resetOcclusionHistory();
    imageOcclusionDraft = null;
    imageOcclusionPolygonPoints = [];
    imageOcclusionPointerAction = null;
    selectedImageOcclusionIndex = null;
    selectedImageOcclusionIndices = new Set();
    occlusionSelectionAnchor = null;
    imageOcclusionShape = "rect";
    imageOcclusionTool = "draw";
    imageOcclusionMarquee = null;
  imageOcclusionMarqueePx = null;
  imageOcclusionMarqueeStartPx = null;
    imageOcclusionShapeSelect.value = "rect";
    syncCustomSelect(imageOcclusionShapeSelect);
    imageOcclusionModeSelect.value = parseOcclusionMode(node.content);
    syncCustomSelect(imageOcclusionModeSelect);
    imageOcclusionHintInput.value = "";
    imageOcclusionImage.removeAttribute("src");
    imageOcclusionOverlay.classList.add("image-block-loading");
    /* El editor abierto desde Repasar es el mismo editor nativo de escritorio
     * que el de hacer clic en una imagen: solo cambia qué se refrescaba al
     * guardar, no la superficie ni sus controles. */
    mountOverlay(imageOcclusionOverlay);
    imageOcclusionImage.onload = () => {
      if (imageOcclusionTarget?.blockId === blockId && imageOcclusionTarget.source === source) {
        imageOcclusionOverlay.classList.remove("image-block-loading", "image-block-load-error");
        fitOcclusionImageToViewport();
        renderImageOcclusionEditor();
      }
    };
    imageOcclusionImage.onerror = () => {
      if (imageOcclusionTarget?.blockId === blockId && imageOcclusionTarget.source === source) {
        console.error(`No se pudo cargar la imagen para crear oclusiones: ${source}`);
        closeImageOcclusionEditor();
        showToast("No se pudo cargar la imagen. Se cerró el editor de oclusiones.");
      }
    };
    void resolveDisplayImageUrl(source).then((url) => {
      if (imageOcclusionTarget?.blockId !== blockId || imageOcclusionTarget.source !== source) return;
      imageOcclusionImage.src = url;
    }).catch((error: unknown) => {
      if (imageOcclusionTarget?.blockId !== blockId || imageOcclusionTarget.source !== source) return;
      console.error("No se pudo resolver la ruta de imagen para las oclusiones:", error);
      closeImageOcclusionEditor();
      showToast("No se pudo abrir la imagen. Se cerró el editor de oclusiones.");
    });
    renderImageOcclusionEditor();
  });
}

async function saveImageOcclusionEditor(): Promise<void> {
  if (!imageOcclusionTarget) return;
  const targetPage = findPageForBlock(imageOcclusionTarget.blockId);
  const location = targetPage ? findNodeLocation(targetPage.blocks, imageOcclusionTarget.blockId) : null;
  if (!targetPage || !location) {
    showToast("No se encontró el bloque donde guardar las oclusiones.");
    return;
  }

  const saveButton = document.getElementById("btn-save-image-occlusion") as HTMLButtonElement;
  const saveLabel = document.getElementById("image-occlusion-save-label") as HTMLElement | null;
  const wasFromReview = imageOcclusionFromReview !== null;
  const originalLabel = saveLabel?.textContent ?? translate("Guardar");
  saveButton.disabled = true;
  if (saveLabel) saveLabel.textContent = translate("Guardando...");
  try {
    const node = location.parentList[location.index];
    const regionsToSave = assignOcclusionGroupIds(imageOcclusionRegions.map(cloneImageOcclusionRegion));
    saveBlockImageOcclusions(node, imageOcclusionTarget.source, regionsToSave);
    const mode = imageOcclusionModeSelect.value === "hide-all" ? "hide-all" : "hide-one";
    node.content = setOcclusionModeInContent(node.content, mode);
    if (regionsToSave.length > 0) ensureBlockCreatedAt(node);
    await vault.savePage(targetPage, true);
    if (wasFromReview) {
      documentHistory.capture(targetPage.id, targetPage.blocks, targetPage.title);
      const { cardId, revealed } = imageOcclusionFromReview!;
      clearFlashcardDueRecheck();
      flashcardsManager.refreshCard(vault.getPages(), cardId, flashcardReviewOrder, revealed);
      updateFlashcardUI();
    } else {
      renderBlocksTree();
      startFlashcardsSession();
    }
    showToast(`${imageOcclusionRegions.length} oclusión(es) guardada(s) en ${targetPage.title}.`);
    closeImageOcclusionEditor();
  } catch (error) {
    console.error("No se pudieron guardar las oclusiones:", error);
    showToast("No se pudieron guardar las oclusiones. Revisa los permisos de escritura del vault e inténtalo de nuevo.");
  } finally {
    saveButton.disabled = false;
    if (saveLabel) saveLabel.textContent = originalLabel;
  }
}

function closeImageOcclusionEditor(): void {
  unmountOverlay(imageOcclusionOverlay);
  imageOcclusionOverlay.classList.remove("is-review-occlusion");
  imageOcclusionFromReview = null;
  const saveOcclusionLabel = document.getElementById("image-occlusion-save-label") as HTMLElement | null;
  if (saveOcclusionLabel) saveOcclusionLabel.textContent = translate("Guardar");
  imageOcclusionTarget = null;
  imageOcclusionRegions = [];
  resetOcclusionHistory();
  imageOcclusionDraft = null;
  imageOcclusionMarquee = null;
  imageOcclusionMarqueePx = null;
  imageOcclusionMarqueeStartPx = null;
  imageOcclusionPointerAction = null;
  selectedImageOcclusionIndex = null;
  selectedImageOcclusionIndices = new Set();
  occlusionSelectionAnchor = null;
  imageOcclusionImage.onload = null;
  imageOcclusionImage.onerror = null;
  imageOcclusionImage.removeAttribute("src");
  imageOcclusionOverlay.classList.remove("image-block-loading", "image-block-load-error");
}

function imagePoint(event: PointerEvent): { x: number; y: number } | null {
  const bounds = imageOcclusionImage.getBoundingClientRect();
  if (bounds.width === 0 || bounds.height === 0) return null;
  return {
    x: Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)),
    y: Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height)),
  };
}

/** Punto sin acotar, relativo al viewport; sirve para pintar el marquee fuera
 *  de la imagen sin cambiar la selección de regiones (que sí usa 0..1). */
function occlusionViewportPoint(event: PointerEvent): { x: number; y: number } | null {
  const bounds = imageOcclusionViewport.getBoundingClientRect();
  if (bounds.width === 0 || bounds.height === 0) return null;
  return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
}

function regionWithPolygonBounds(
  source: string,
  points: Array<{ x: number; y: number }>,
  color: string,
  hint: string
): ImageOcclusionRegion {
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return {
    source,
    x,
    y,
    width: Math.max(0.01, Math.max(...xs) - x),
    height: Math.max(0.01, Math.max(...ys) - y),
    shape: "polygon",
    points: points.map((point) => ({ ...point })),
    color,
    hint,
  };
}

function nextOcclusionGroupId(): number {
  return nextOcclusionGroupIdFor(imageOcclusionRegions);
}

type OcclusionSelectionModifiers = { shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean };

/** Selección tipo explorador: clic fija el ancla, Shift selecciona el rango
 *  consecutivo desde el ancla y Ctrl alterna una región suelta. */
function selectOcclusionRegion(index: number, modifiers?: OcclusionSelectionModifiers): void {
  const shift = Boolean(modifiers?.shiftKey);
  const ctrl = Boolean(modifiers?.ctrlKey || modifiers?.metaKey);
  if (shift && occlusionSelectionAnchor !== null) {
    const start = Math.min(occlusionSelectionAnchor, index);
    const end = Math.max(occlusionSelectionAnchor, index);
    const next = new Set(ctrl ? selectedImageOcclusionIndices : [] as number[]);
    for (let current = start; current <= end; current += 1) next.add(current);
    selectedImageOcclusionIndices = next;
  } else if (ctrl) {
    if (selectedImageOcclusionIndices.has(index)) selectedImageOcclusionIndices.delete(index);
    else selectedImageOcclusionIndices.add(index);
    occlusionSelectionAnchor = index;
  } else {
    selectedImageOcclusionIndices = new Set([index]);
    occlusionSelectionAnchor = index;
  }
  // Las regiones agrupadas se seleccionan como una unidad (editor de oclusión).
  const anchorRegion = imageOcclusionRegions[index];
  if (typeof anchorRegion?.cId === "number") {
    imageOcclusionRegions.forEach((region, current) => {
      if (region.cId === anchorRegion.cId) selectedImageOcclusionIndices.add(current);
    });
  }
  const ordered = Array.from(selectedImageOcclusionIndices).sort((a, b) => a - b);
  selectedImageOcclusionIndex = ordered.length > 0 ? ordered[ordered.length - 1] : null;
}

/** Índices sobre los que actúan las herramientas: toda la selección (un
 *  grupo se selecciona completo) o la región principal si no hay selección. */
function editedOcclusionIndices(): number[] {
  if (selectedImageOcclusionIndices.size > 0) {
    return Array.from(selectedImageOcclusionIndices).sort((a, b) => a - b);
  }
  return selectedImageOcclusionIndex === null ? [] : [selectedImageOcclusionIndex];
}

function regionIntersectsMarquee(
  region: ImageOcclusionRegion,
  marquee: { x: number; y: number; width: number; height: number }
): boolean {
  return !(
    region.x + region.width < marquee.x ||
    region.x > marquee.x + marquee.width ||
    region.y + region.height < marquee.y ||
    region.y > marquee.y + marquee.height
  );
}

/** Selecciona las regiones que intersecan el marquee; Shift añade, Ctrl no
 *  se usa aquí (el marquee ya define el conjunto). */
function finishOcclusionMarquee(event: PointerEvent): void {
  if (!imageOcclusionMarquee) return;
  const matches = imageOcclusionRegions
    .map((region, index) => ({ region, index }))
    .filter(({ region }) => regionIntersectsMarquee(region, imageOcclusionMarquee!))
    .map(({ index }) => index);
  if (!event.shiftKey) {
    selectedImageOcclusionIndices = new Set();
    occlusionSelectionAnchor = null;
  }
  matches.forEach((index) => selectedImageOcclusionIndices.add(index));
  const ordered = Array.from(selectedImageOcclusionIndices).sort((a, b) => a - b);
  selectedImageOcclusionIndex = ordered.length > 0 ? ordered[ordered.length - 1] : null;
  if (matches.length > 0) occlusionSelectionAnchor = matches[0];
  imageOcclusionMarquee = null;
  imageOcclusionMarqueePx = null;
  imageOcclusionMarqueeStartPx = null;
}

function groupSelectedOcclusions(): void {
  if (selectedImageOcclusionIndices.size < 2) return;
  captureOcclusionHistory();
  const indices = Array.from(selectedImageOcclusionIndices).sort((a, b) => a - b);
  imageOcclusionRegions = groupOcclusionRegions(imageOcclusionRegions, indices);
  renderImageOcclusionEditor();
}

function ungroupSelectedOcclusions(): void {
  captureOcclusionHistory();
  imageOcclusionRegions = ungroupOcclusionRegions(
    imageOcclusionRegions,
    Array.from(selectedImageOcclusionIndices)
  );
  renderImageOcclusionEditor();
}

function finishOcclusionPolygon(): void {
  if (imageOcclusionPolygonPoints.length < 3 || !imageOcclusionTarget) return;
  captureOcclusionHistory();
  imageOcclusionRegions.push({
    ...regionWithPolygonBounds(
      imageOcclusionTarget.source,
      imageOcclusionPolygonPoints,
      imageOcclusionColorInput.value,
      ""
    ),
    cId: nextOcclusionGroupId(),
  });
  selectOcclusionRegion(imageOcclusionRegions.length - 1);
  imageOcclusionPolygonPoints = [];
  imageOcclusionDraft = null;
  renderImageOcclusionEditor();
}

function resizeOcclusionRegion(region: ImageOcclusionRegion, factor: number): ImageOcclusionRegion {
  const centerX = region.x + region.width / 2;
  const centerY = region.y + region.height / 2;
  const width = Math.min(1, region.width * factor);
  const height = Math.min(1, region.height * factor);
  const x = Math.max(0, Math.min(1 - width, centerX - width / 2));
  const y = Math.max(0, Math.min(1 - height, centerY - height / 2));
  const points = region.points?.map((point) => ({
    x: x + ((point.x - region.x) / region.width) * width,
    y: y + ((point.y - region.y) / region.height) * height,
  }));
  return { ...region, x, y, width, height, points };
}

function moveOcclusionRegion(
  region: ImageOcclusionRegion,
  nextX: number,
  nextY: number
): ImageOcclusionRegion {
  const x = Math.max(0, Math.min(1 - region.width, nextX));
  const y = Math.max(0, Math.min(1 - region.height, nextY));
  const dx = x - region.x;
  const dy = y - region.y;
  return {
    ...region,
    x,
    y,
    points: region.points?.map((point) => ({
      x: Math.max(0, Math.min(1, point.x + dx)),
      y: Math.max(0, Math.min(1, point.y + dy)),
    })),
  };
}

type ImageOcclusionAlignment = "left" | "center" | "right" | "top" | "middle" | "bottom";

function alignSelectedOcclusionRegion(alignment: ImageOcclusionAlignment): void {
  if (selectedImageOcclusionIndex === null) return;
  const region = imageOcclusionRegions[selectedImageOcclusionIndex];
  if (!region) return;
  captureOcclusionHistory();
  let x = region.x;
  let y = region.y;
  if (alignment === "left") x = 0;
  else if (alignment === "center") x = (1 - region.width) / 2;
  else if (alignment === "right") x = 1 - region.width;
  else if (alignment === "top") y = 0;
  else if (alignment === "middle") y = (1 - region.height) / 2;
  else if (alignment === "bottom") y = 1 - region.height;
  imageOcclusionRegions[selectedImageOcclusionIndex] = moveOcclusionRegion(region, x, y);
  renderImageOcclusionEditor();
}

function distributeOcclusionRegions(axis: "horizontal" | "vertical"): void {
  if (imageOcclusionRegions.length < 3) {
    showToast("Añade al menos tres áreas para poder distribuirlas.");
    return;
  }
  captureOcclusionHistory();

  const entries = imageOcclusionRegions
    .map((region, index) => ({ region, index }))
    .sort((left, right) => axis === "horizontal"
      ? left.region.x - right.region.x
      : left.region.y - right.region.y);
  const first = entries[0];
  const last = entries[entries.length - 1];
  const isHorizontal = axis === "horizontal";
  const start = isHorizontal ? first.region.x : first.region.y;
  const end = isHorizontal
    ? last.region.x + last.region.width
    : last.region.y + last.region.height;
  const totalSize = entries.reduce(
    (sum, entry) => sum + (isHorizontal ? entry.region.width : entry.region.height),
    0
  );
  const gap = (end - start - totalSize) / (entries.length - 1);
  const firstCenter = isHorizontal
    ? first.region.x + first.region.width / 2
    : first.region.y + first.region.height / 2;
  const lastCenter = isHorizontal
    ? last.region.x + last.region.width / 2
    : last.region.y + last.region.height / 2;
  const centerStep = (lastCenter - firstCenter) / (entries.length - 1);

  let cursor = start + (isHorizontal ? first.region.width : first.region.height) + gap;
  entries.forEach((entry, position) => {
    if (position === 0 || position === entries.length - 1) return;
    const size = isHorizontal ? entry.region.width : entry.region.height;
    const coordinate = gap >= 0
      ? cursor
      : firstCenter + centerStep * position - size / 2;
    imageOcclusionRegions[entry.index] = isHorizontal
      ? moveOcclusionRegion(entry.region, coordinate, entry.region.y)
      : moveOcclusionRegion(entry.region, entry.region.x, coordinate);
    cursor += size + Math.max(0, gap);
  });

  renderImageOcclusionEditor();
  showToast(`Áreas distribuidas ${isHorizontal ? "horizontalmente" : "verticalmente"}.`);
}

imageOcclusionShapeSelect.addEventListener("change", () => {
  const shape = imageOcclusionShapeSelect.value;
  if (shape !== "rect" && shape !== "ellipse" && shape !== "polygon") return;
  imageOcclusionShape = shape;
  imageOcclusionPolygonPoints = [];
  imageOcclusionDraft = null;
  renderImageOcclusionEditor();
});

imageOcclusionColorInput.addEventListener("input", () => {
  editedOcclusionIndices().forEach((index) => {
    const region = imageOcclusionRegions[index];
    if (region) region.color = imageOcclusionColorInput.value;
  });
  renderImageOcclusionEditor();
});

imageOcclusionSelectTool.addEventListener("click", () => {
  imageOcclusionTool = "select";
  renderImageOcclusionEditor();
});
imageOcclusionDrawTool.addEventListener("click", () => {
  imageOcclusionTool = "draw";
  renderImageOcclusionEditor();
});
imageOcclusionGroupButton.addEventListener("click", groupSelectedOcclusions);
imageOcclusionUngroupButton.addEventListener("click", ungroupSelectedOcclusions);

// Atajos del editor tipo editor de oclusión: Ctrl+A selecciona todo, G agrupa.
document.addEventListener("keydown", (event) => {
  if (imageOcclusionOverlay.hidden) return;
  if (event.target instanceof HTMLElement && event.target.matches("input, textarea, select")) return;
  const mod = event.ctrlKey || event.metaKey;
  const key = event.key.toLowerCase();
  if (mod && key === "z" && !event.shiftKey) {
    event.preventDefault();
    undoOcclusionHistory();
    return;
  }
  if ((mod && key === "y") || (mod && key === "z" && event.shiftKey)) {
    event.preventDefault();
    redoOcclusionHistory();
    return;
  }
  if (event.key === "Delete" || event.key === "Backspace") {
    event.preventDefault();
    deleteSelectedOcclusionRegions();
    return;
  }
  if (mod && key === "a") {
    event.preventDefault();
    selectedImageOcclusionIndices = new Set(imageOcclusionRegions.map((_region, index) => index));
    selectedImageOcclusionIndex = imageOcclusionRegions.length > 0 ? imageOcclusionRegions.length - 1 : null;
    renderImageOcclusionEditor();
    return;
  }
  if (event.key.toLowerCase() === "g" && !event.ctrlKey && !event.metaKey && !event.altKey) {
    event.preventDefault();
    groupSelectedOcclusions();
  }
});

imageOcclusionHintInput.addEventListener("focus", captureOcclusionHistory);
imageOcclusionHintInput.addEventListener("input", () => {
  editedOcclusionIndices().forEach((index) => {
    const region = imageOcclusionRegions[index];
    if (region) region.hint = imageOcclusionHintInput.value;
  });
  renderImageOcclusionEditor();
});

imageOcclusionScaleDown.addEventListener("click", () => {
  captureOcclusionHistory();
  editedOcclusionIndices().forEach((index) => {
    const region = imageOcclusionRegions[index];
    if (region) imageOcclusionRegions[index] = resizeOcclusionRegion(region, 0.9);
  });
  renderImageOcclusionEditor();
});
imageOcclusionScaleUp.addEventListener("click", () => {
  captureOcclusionHistory();
  editedOcclusionIndices().forEach((index) => {
    const region = imageOcclusionRegions[index];
    if (region) imageOcclusionRegions[index] = resizeOcclusionRegion(region, 1.1);
  });
  renderImageOcclusionEditor();
});
const imageOcclusionRotationButtons = [
  [imageOcclusionRotateLeft, -15],
  [imageOcclusionRotateRight, 15],
] as const;
imageOcclusionRotationButtons.forEach(([button, angle]) => {
  button.addEventListener("click", () => {
    captureOcclusionHistory();
    editedOcclusionIndices().forEach((index) => {
      const region = imageOcclusionRegions[index];
      if (region) region.rotation = ((region.rotation || 0) + angle + 360) % 360;
    });
    renderImageOcclusionEditor();
  });
});
const imageOcclusionAlignmentButtons = [
  [imageOcclusionAlignLeft, "left"],
  [imageOcclusionAlignCenter, "center"],
  [imageOcclusionAlignRight, "right"],
  [imageOcclusionAlignTop, "top"],
  [imageOcclusionAlignMiddle, "middle"],
  [imageOcclusionAlignBottom, "bottom"],
] as const satisfies ReadonlyArray<readonly [HTMLButtonElement, ImageOcclusionAlignment]>;
imageOcclusionAlignmentButtons.forEach(([button, alignment]) => {
  button.addEventListener("click", () => {
    alignSelectedOcclusionRegion(alignment);
  });
});
imageOcclusionDistributeHorizontal.addEventListener("click", () => {
  distributeOcclusionRegions("horizontal");
});
imageOcclusionDistributeVertical.addEventListener("click", () => {
  distributeOcclusionRegions("vertical");
});
imageOcclusionFinishPolygon.addEventListener("click", finishOcclusionPolygon);

imageOcclusionLayer.addEventListener("pointerdown", (event) => {
  if (event.button !== 0 || imageOcclusionLayer.clientWidth === 0 || imageOcclusionLayer.clientHeight === 0) return;
  event.preventDefault();
  const point = imagePoint(event);
  if (!point) return;

  const handle = event.target instanceof Element
    ? event.target.closest<HTMLElement>("[data-occlusion-handle]")
    : null;
  const selection = event.target instanceof Element
    ? event.target.closest<HTMLElement>(".image-occlusion-selection")
    : null;
  const target = handle || selection;
  const regionIndex = target ? Number(target.dataset.occlusionIndex) : Number.NaN;

  if (Number.isInteger(regionIndex) && imageOcclusionRegions[regionIndex]) {
    if (event.shiftKey || event.ctrlKey || event.metaKey) {
      selectOcclusionRegion(regionIndex, event);
      renderImageOcclusionEditor();
      return;
    }
    // Con la herramienta Seleccionar, arrastrar desde una región todavía no
    // seleccionada debe iniciar el marquee (como en el editor de app), no
    // moverla. Para mover, primero se selecciona y luego se arrastra.
    if (imageOcclusionTool === "select" && !selectedImageOcclusionIndices.has(regionIndex)) {
      imageOcclusionPointerAction = { pointerId: event.pointerId, mode: "marquee", start: point };
      imageOcclusionMarquee = { x: point.x, y: point.y, width: 0, height: 0 };
      imageOcclusionLayer.setPointerCapture(event.pointerId);
      renderImageOcclusionEditor();
      return;
    }
    selectOcclusionRegion(regionIndex);
    const cloneRegion = (region: ImageOcclusionRegion): ImageOcclusionRegion => ({
      ...region,
      ...(region.points ? { points: region.points.map((vertex) => ({ ...vertex })) } : {}),
    });
    const originalRegion = cloneRegion(imageOcclusionRegions[regionIndex]);
    const clickedCId = imageOcclusionRegions[regionIndex].cId;
    const moveIndices = typeof clickedCId === "number"
      ? imageOcclusionRegions.flatMap((region, index) => (region.cId === clickedCId ? [index] : []))
      : selectedImageOcclusionIndices.has(regionIndex)
        ? Array.from(selectedImageOcclusionIndices)
        : [regionIndex];
    captureOcclusionHistory();
    imageOcclusionPointerAction = {
      pointerId: event.pointerId,
      mode: handle ? "resize" : "move",
      start: point,
      originalRegion,
      originalRegions: moveIndices.map((index) => cloneRegion(imageOcclusionRegions[index])),
      moveIndices,
      regionIndex,
      edge: handle?.dataset.occlusionHandle,
    };
    imageOcclusionLayer.setPointerCapture(event.pointerId);
    renderImageOcclusionEditor();
    return;
  }

  selectedImageOcclusionIndex = null;
  if (!event.shiftKey) selectedImageOcclusionIndices = new Set();
  if (imageOcclusionTool === "select") {
    imageOcclusionPointerAction = { pointerId: event.pointerId, mode: "marquee", start: point };
    imageOcclusionMarquee = { x: point.x, y: point.y, width: 0, height: 0 };
    const vpPoint = occlusionViewportPoint(event);
    imageOcclusionMarqueeStartPx = vpPoint;
    imageOcclusionMarqueePx = vpPoint ? { x: vpPoint.x, y: vpPoint.y, width: 0, height: 0 } : null;
    imageOcclusionLayer.setPointerCapture(event.pointerId);
    renderImageOcclusionEditor();
    return;
  }
  if (imageOcclusionShape === "polygon") {
    imageOcclusionPolygonPoints.push(point);
    imageOcclusionDraft = regionWithPolygonBounds(
      imageOcclusionTarget?.source || "",
      imageOcclusionPolygonPoints,
      imageOcclusionColorInput.value,
      ""
    );
    if (event.detail >= 2) finishOcclusionPolygon();
    else renderImageOcclusionEditor();
    return;
  }

  captureOcclusionHistory();
  imageOcclusionPointerAction = { pointerId: event.pointerId, mode: "draw", start: point };
  imageOcclusionDraft = {
    source: imageOcclusionTarget?.source || "",
    x: point.x,
    y: point.y,
    width: 0,
    height: 0,
    shape: imageOcclusionShape,
    color: imageOcclusionColorInput.value,
    hint: "",
  };
  imageOcclusionLayer.setPointerCapture(event.pointerId);
  renderImageOcclusionEditor();
});

imageOcclusionLayer.addEventListener("pointermove", (event) => {
  const action = imageOcclusionPointerAction;
  if (!action || action.pointerId !== event.pointerId) return;
  const point = imagePoint(event);
  if (!point) return;

  if (action.mode === "marquee") {
    imageOcclusionMarquee = {
      x: Math.min(action.start.x, point.x),
      y: Math.min(action.start.y, point.y),
      width: Math.abs(point.x - action.start.x),
      height: Math.abs(point.y - action.start.y),
    };
    const vpPoint = occlusionViewportPoint(event);
    if (vpPoint && imageOcclusionMarqueeStartPx) {
      imageOcclusionMarqueePx = {
        x: Math.min(imageOcclusionMarqueeStartPx.x, vpPoint.x),
        y: Math.min(imageOcclusionMarqueeStartPx.y, vpPoint.y),
        width: Math.abs(vpPoint.x - imageOcclusionMarqueeStartPx.x),
        height: Math.abs(vpPoint.y - imageOcclusionMarqueeStartPx.y),
      };
    }
  } else if (action.mode === "draw") {
    imageOcclusionDraft = {
      source: imageOcclusionTarget?.source || "",
      x: Math.min(action.start.x, point.x),
      y: Math.min(action.start.y, point.y),
      width: Math.abs(point.x - action.start.x),
      height: Math.abs(point.y - action.start.y),
      shape: imageOcclusionShape,
      color: imageOcclusionColorInput.value,
      hint: "",
    };
  } else if (action.originalRegion && action.regionIndex !== undefined) {
    const original = action.originalRegion;
    if (action.mode === "move") {
      // Un grupo (mismo cId) o una selección múltiple se mueve como una sola
      // unidad, con un único desplazamiento acotado a los límites de la imagen.
      const originals = action.originalRegions ?? [original];
      const indices = action.moveIndices ?? [action.regionIndex ?? 0];
      const minX = Math.min(...originals.map((region) => region.x));
      const minY = Math.min(...originals.map((region) => region.y));
      const maxX = Math.max(...originals.map((region) => region.x + region.width));
      const maxY = Math.max(...originals.map((region) => region.y + region.height));
      const dx = Math.max(-minX, Math.min(1 - maxX, point.x - action.start.x));
      const dy = Math.max(-minY, Math.min(1 - maxY, point.y - action.start.y));
      originals.forEach((source, position) => {
        const index = indices[position];
        if (index === undefined) return;
        imageOcclusionRegions[index] = {
          ...source,
          x: source.x + dx,
          y: source.y + dy,
          points: source.points?.map((vertex) => ({
            x: Math.max(0, Math.min(1, vertex.x + dx)),
            y: Math.max(0, Math.min(1, vertex.y + dy)),
          })),
        };
      });
    } else {
      const edge = action.edge || "";
      const left = edge.includes("w")
        ? Math.max(0, Math.min(original.x + original.width - 0.01, original.x + point.x - action.start.x))
        : original.x;
      const right = edge.includes("e")
        ? Math.min(1, Math.max(original.x + 0.01, original.x + original.width + point.x - action.start.x))
        : original.x + original.width;
      const top = edge.includes("n")
        ? Math.max(0, Math.min(original.y + original.height - 0.01, original.y + point.y - action.start.y))
        : original.y;
      const bottom = edge.includes("s")
        ? Math.min(1, Math.max(original.y + 0.01, original.y + original.height + point.y - action.start.y))
        : original.y + original.height;
      const resized = {
        ...original,
        x: left,
        y: top,
        width: right - left,
        height: bottom - top,
      };
      resized.points = original.points?.map((vertex) => ({
        x: left + ((vertex.x - original.x) / original.width) * resized.width,
        y: top + ((vertex.y - original.y) / original.height) * resized.height,
      }));
      imageOcclusionRegions[action.regionIndex] = resized;
    }
  }
  renderImageOcclusionEditor();
});

imageOcclusionLayer.addEventListener("pointerup", (event) => {
  const action = imageOcclusionPointerAction;
  if (!action || action.pointerId !== event.pointerId) return;
  if (action.mode === "marquee") finishOcclusionMarquee(event);
  if (action.mode === "draw" && imageOcclusionDraft) {
    const point = imagePoint(event);
    if (point) {
      const region: ImageOcclusionRegion = {
        ...imageOcclusionDraft,
        x: Math.min(action.start.x, point.x),
        y: Math.min(action.start.y, point.y),
        width: Math.abs(point.x - action.start.x),
        height: Math.abs(point.y - action.start.y),
      };
      if (region.width >= 0.01 && region.height >= 0.01) {
        imageOcclusionRegions.push({ ...region, cId: nextOcclusionGroupId() });
        selectOcclusionRegion(imageOcclusionRegions.length - 1);
      }
    }
  }
  imageOcclusionPointerAction = null;
  imageOcclusionDraft = null;
  renderImageOcclusionEditor();
});

imageOcclusionLayer.addEventListener("pointercancel", (event) => {
  if (imageOcclusionPointerAction?.pointerId !== event.pointerId) return;
  imageOcclusionPointerAction = null;
  imageOcclusionDraft = null;
  imageOcclusionMarquee = null;
  imageOcclusionMarqueePx = null;
  imageOcclusionMarqueeStartPx = null;
  renderImageOcclusionEditor();
});

imageOcclusionLayer.addEventListener("lostpointercapture", (event) => {
  if (imageOcclusionPointerAction?.pointerId !== event.pointerId) return;
  imageOcclusionPointerAction = null;
  imageOcclusionDraft = null;
  imageOcclusionMarquee = null;
  imageOcclusionMarqueePx = null;
  imageOcclusionMarqueeStartPx = null;
  renderImageOcclusionEditor();
});

// El marquee puede empezar también en el padding del viewport (fuera de la
// imagen), igual que el editor de app sobre el canvas completo. `imagePoint`
// acota las coordenadas a 0..1, así que el arrastre entra en la imagen.
imageOcclusionViewport.addEventListener("pointerdown", (event) => {
  // Fuera de la imagen el gesto siempre es selección, incluso en modo Dibujar:
  // es lo que hace el editor de app sobre el canvas y evita que el usuario
  // tenga que acordarse de cambiar de herramienta para agrupar regiones.
  if (event.button !== 0 || imageOcclusionOverlay.hidden) return;
  // El manejador de `imageOcclusionLayer` ya procesó (y previno) los gestos
  // que empiezan sobre la imagen. Tras reconstruir el DOM, `event.target`
  // queda desconectado y `closest('#image-occlusion-layer')` ya no sirve: sin
  // esta guarda el mismo pointerdown se convertía en marquee y rompía
  // dibujar, mover y redimensionar.
  if (event.defaultPrevented || imageOcclusionPointerAction) return;
  event.preventDefault();
  const point = imagePoint(event);
  if (!point) return;
  if (!event.shiftKey) {
    selectedImageOcclusionIndices = new Set();
    occlusionSelectionAnchor = null;
  }
  imageOcclusionPointerAction = { pointerId: event.pointerId, mode: "marquee", start: point };
  imageOcclusionMarquee = { x: point.x, y: point.y, width: 0, height: 0 };
  const vpPoint = occlusionViewportPoint(event);
  imageOcclusionMarqueeStartPx = vpPoint;
  imageOcclusionMarqueePx = vpPoint ? { x: vpPoint.x, y: vpPoint.y, width: 0, height: 0 } : null;
  imageOcclusionViewport.setPointerCapture(event.pointerId);
  renderImageOcclusionEditor();
});

imageOcclusionViewport.addEventListener("pointermove", (event) => {
  const action = imageOcclusionPointerAction;
  if (!action || action.pointerId !== event.pointerId || action.mode !== "marquee") return;
  const point = imagePoint(event);
  if (!point) return;
  imageOcclusionMarquee = {
    x: Math.min(action.start.x, point.x),
    y: Math.min(action.start.y, point.y),
    width: Math.abs(point.x - action.start.x),
    height: Math.abs(point.y - action.start.y),
  };
  const vpPoint = occlusionViewportPoint(event);
  if (vpPoint && imageOcclusionMarqueeStartPx) {
    imageOcclusionMarqueePx = {
      x: Math.min(imageOcclusionMarqueeStartPx.x, vpPoint.x),
      y: Math.min(imageOcclusionMarqueeStartPx.y, vpPoint.y),
      width: Math.abs(vpPoint.x - imageOcclusionMarqueeStartPx.x),
      height: Math.abs(vpPoint.y - imageOcclusionMarqueeStartPx.y),
    };
  }
  // El arrastre iniciado en el padding del viewport captura el puntero aquí,
  // así que el handler del layer no pinta; sin este render el marquee queda
  // invisible hasta que termina el gesto.
  if (imageOcclusionViewport.hasPointerCapture(event.pointerId)) renderImageOcclusionEditor();
});

imageOcclusionViewport.addEventListener("pointerup", (event) => {
  const action = imageOcclusionPointerAction;
  if (!action || action.pointerId !== event.pointerId || action.mode !== "marquee") return;
  finishOcclusionMarquee(event);
  imageOcclusionPointerAction = null;
  renderImageOcclusionEditor();
});

for (const type of ["pointercancel", "lostpointercapture"] as const) {
  imageOcclusionViewport.addEventListener(type, (event) => {
    if (imageOcclusionPointerAction?.pointerId !== event.pointerId) return;
    imageOcclusionPointerAction = null;
    imageOcclusionMarquee = null;
  imageOcclusionMarqueePx = null;
  imageOcclusionMarqueeStartPx = null;
    renderImageOcclusionEditor();
  });
}

document.getElementById("ctx-image-occlusion")?.addEventListener("click", () => {
  const targetBlockId = contextTargetBlockId;
  const source = contextImageSource;
  hideAllContextMenus();
  if (targetBlockId && source) openImageOcclusionEditor(targetBlockId, source);
});

imageOcclusionOverlay.addEventListener("click", (event) => {
  const target = event.target instanceof Element ? event.target : null;
  if (!target) return;
  const closeButton = target.closest("#btn-close-image-occlusion, #btn-cancel-image-occlusion");
  if (closeButton) {
    event.preventDefault();
    event.stopPropagation();
    closeImageOcclusionEditor();
    return;
  }
  if (target.closest("#btn-save-image-occlusion")) {
    event.preventDefault();
    event.stopPropagation();
    void saveImageOcclusionEditor();
    return;
  }
  const removeButton = target.closest<HTMLButtonElement>(".image-occlusion-list-item button");
  if (removeButton) {
    event.preventDefault();
    event.stopPropagation();
    const index = Number(removeButton.closest<HTMLElement>(".image-occlusion-list-item")?.dataset.regionIndex);
    if (!Number.isInteger(index) || !imageOcclusionRegions[index] || imageOcclusionPointerAction) return;
    captureOcclusionHistory();
    imageOcclusionRegions.splice(index, 1);
    selectedImageOcclusionIndices = new Set(
      Array.from(selectedImageOcclusionIndices)
        .filter((selected) => selected !== index)
        .map((selected) => selected > index ? selected - 1 : selected)
    );
    if (selectedImageOcclusionIndex === index) selectedImageOcclusionIndex = null;
    else if (selectedImageOcclusionIndex !== null && selectedImageOcclusionIndex > index) {
      selectedImageOcclusionIndex -= 1;
    }
    occlusionSelectionAnchor = null;
    renderImageOcclusionEditor();
    showToast("Área de oclusión eliminada.");
  }
});
imageOcclusionOverlay.addEventListener("click", (event) => {
  if (event.target === imageOcclusionOverlay) closeImageOcclusionEditor();
});

/* ==================== SIDEBAR CONTEXT MENU ACTIONS ==================== */
document.getElementById("sctx-open")?.addEventListener("click", () => {
  const page = vault.getPages().find((item) => item.id === sidebarContextPageId);
  if (page) openPage(page);
  hideAllContextMenus();
});

document.getElementById("sctx-open-system")?.addEventListener("click", async () => {
  // Capturar el id antes de cerrar el menú (hideAllContextMenus lo limpia).
  const pageId = sidebarContextPageId;
  hideAllContextMenus();
  if (!pageId) return;
  const page = vault.getPages().find((item) => item.id === pageId);
  if (!page) return;
  try {
    // Vuelcar primero los guardados pendientes: así la .md en disco contiene
    // la última edición cuando se abre fuera de la app.
    await vault.flushPendingSaves();
    await invoke("open_note_with_default_app", { filePath: page.path });
  } catch (error) {
    console.error("No se pudo abrir la nota con la aplicación predeterminada:", error);
    showToast(translate("No se pudo abrir la nota con la aplicación predeterminada."));
  }
});

document.getElementById("sctx-rename")?.addEventListener("click", async () => {
  if (!sidebarContextPageId || !sidebarContextPageTitle) return;
  const pageId = sidebarContextPageId;
  const oldTitle = sidebarContextPageTitle;
  hideAllContextMenus();
  const newName = await showTextDialog("Renombrar nota", "Nombre de la nota", oldTitle, {
    validate: (value) => validatePageTitle(value, pageId),
  });
  const newTitle = newName ? normalizeDeckTitle(newName) : "";
  if (newTitle && newTitle !== oldTitle) {
    const oldPath = vault.getPageByTitle(oldTitle)?.path;
    const renamed = await vault.renamePage(pageId, newTitle);
    if (!renamed) {
      showToast("No se pudo renombrar la nota.");
      return;
    }
    renameFlashcardPageReferences(oldTitle, newTitle);
    void updateBibliographyNoteParents(oldTitle, newTitle);
    const newPath = vault.getPageByTitle(newTitle)?.path;
    if (currentPage.id === pageId) {
      currentPage.title = newTitle;
      currentPage.path = newPath ?? currentPage.path;
      pageTitleHeading.innerText = newTitle;
      setHeadbarTitle(newTitle);
      lastValidPageTitle = newTitle;
    }
    // Si la nota estaba en Recientes, sustituir su ruta (por id o no).
    if (oldPath && newPath) replaceRecentPath(oldPath, newPath);
    renderSidebar();
    if (currentView === "all-pages") renderAllPagesView();
    bibliographyView.onPagesChanged();
    showToast(`Página renombrada a "${newTitle}"`);
  }
});

document.getElementById("sctx-copy-link")?.addEventListener("click", async () => {
  const pageTitle = sidebarContextPageTitle;
  hideAllContextMenus();
  if (!pageTitle) return;
  // navigator.clipboard no está disponible en todos los WebView: se usa el
  // helper con respaldo (textarea + execCommand) y se avisa si falla.
  try {
    await writeClipboardText(`[[${pageTitle}]]`);
    showToast(`${translate("Enlace copiado al portapapeles")}: [[${pageTitle}]]`);
  } catch (error) {
    console.warn("No se pudo copiar el enlace de la nota:", error);
    showToast(translate("No se pudo copiar el enlace."));
  }
});

document.getElementById("sctx-pin")?.addEventListener("click", async () => {
  if (!sidebarContextPageId || !sidebarContextPageTitle) return;
  const pageId = sidebarContextPageId;
  const pageTitle = sidebarContextPageTitle;
  hideAllContextMenus();
  const found = vault.getPages().find((item) => item.id === pageId);
  if (!found) return;
  // Una nota nunca abierta puede llegar metadata-only; savePage ignora esas
  // notas, así que hay que hidratarla antes de escribir el frontmatter.
  const page = await vault.ensurePageLoaded(found, { pin: true });
  page.pinned = !page.pinned;
  page.pinnedAt = page.pinned ? new Date().toISOString() : undefined;
  // El backend solo persiste frontmatter y bloques: sin estas líneas la
  // fijada se perdía al cerrar y reabrir la app en Tauri.
  page.frontmatter = writePinnedToFrontmatter(page.frontmatter, page.pinned, page.pinnedAt);
  await vault.savePage(page);
  renderSidebar();
  if (currentView === "all-pages") renderAllPagesView();
  bibliographyView.onPagesChanged();
  showToast(page.pinned ? `Página "${pageTitle}" fijada` : `Página "${pageTitle}" desfijada`);
});

document.getElementById("sctx-delete")?.addEventListener("click", async () => {
  if (!sidebarContextPageId || !sidebarContextPageTitle) return;
  const pageId = sidebarContextPageId;
  const pageTitle = sidebarContextPageTitle;
  const confirmed = await confirmAction(
    `¿Estás seguro de que deseas eliminar la página "${pageTitle}"?`,
    "Eliminar"
  );
  if (confirmed) {
    vault.deletePage(pageId);
    // La nota eliminada puede aportar flashcards: refrescar el selector de
    // notas y descartar selecciones que ya no existen.
    renderFlashcardPagesFilter(true);
    renderSidebar();
    if (currentView === "all-pages") renderAllPagesView();
    bibliographyView.onPagesChanged();
    if (currentPage.id === pageId) {
      const remaining = vault.getPages();
      loadPage(remaining[0]?.title || "Bienvenido");
    }
    showToast(`Página "${pageTitle}" eliminada`);
  }
  hideAllContextMenus();
});

/* ==================== FLASHCARDS SESSION (FSRS-7) ==================== */
const cardProgressEl = document.getElementById("card-progress") as HTMLSpanElement;
const cardProgressLabel = document.getElementById("card-progress-label") as HTMLSpanElement;
const cardProgressRingValue = document.getElementById("card-progress-ring-value") as unknown as SVGCircleElement;
const cardTypePill = document.getElementById("card-type-pill") as HTMLSpanElement;
const cardSourceEl = document.getElementById("card-source") as HTMLSpanElement;
const cardFsrsBadge = document.getElementById("card-fsrs-badge") as HTMLSpanElement;
const cardLeechPill = document.getElementById("card-leech-pill") as HTMLSpanElement | null;
const cardSuspendedPill = document.getElementById("card-suspended-pill") as HTMLSpanElement | null;
const cardQuestionEl = document.getElementById("card-question") as HTMLDivElement;
const cardAnswerEl = document.getElementById("card-answer") as HTMLDivElement;
const cardParentContextEl = document.getElementById("card-parent-context") as HTMLDivElement | null;
const cardParentArrowEl = document.getElementById("card-parent-arrow") as HTMLSpanElement | null;
const btnShowAnswer = document.getElementById("btn-show-answer") as HTMLButtonElement;
const btnEditFlashcard = document.getElementById("btn-edit-flashcard") as HTMLButtonElement | null;

/**
 * En cloze la respuesta contiene el texto completo con los huecos resueltos.
 * Al revelarla se oculta la pregunta para no mostrar a la vez el hueco vacío y
 * el hueco resuelto. El resto de tipos conserva pregunta y respuesta visibles.
 */
function syncClozeRevealLayout(card: Flashcard | null, revealed: boolean): void {
  const clozeOnly = card?.cardType === "cloze" && revealed;
  cardQuestionEl.classList.toggle("cloze-hidden", clozeOnly);
  cardAnswerEl.classList.toggle("cloze-only", clozeOnly);
  // El anverso de las tarjetas básicas se muestra un 20 % más grande que el
  // reverso; las cloze mantienen el mismo tamaño en ambos lados.
  flashcardReviewPane.classList.toggle("is-basic", card?.cardType === "basic");
}
const fsrsActions = document.getElementById("fsrs-actions") as HTMLDivElement;
const flashcardReviewTab = document.getElementById("tab-flashcard-review") as HTMLButtonElement;
const flashcardExplorerTab = document.getElementById("tab-flashcard-explorer") as HTMLButtonElement;
const flashcardReviewPane = document.getElementById("flashcard-review-pane") as HTMLDivElement;
const flashcardExplorerPane = document.getElementById("flashcard-explorer-pane") as HTMLDivElement;
const flashcardExplorerList = document.getElementById("flashcard-explorer-list") as HTMLDivElement;
const flashcardExplorerCount = document.getElementById("flashcard-explorer-count") as HTMLSpanElement;
const flashcardExplorerHead = document.getElementById("flashcard-explorer-head") as HTMLDivElement;
const flashcardExplorerSearch = document.getElementById("flashcard-explorer-search") as HTMLInputElement;
const flashcardExplorerPagination = document.getElementById("flashcard-explorer-pagination") as HTMLDivElement;
const flashcardExplorerPrev = document.getElementById("flashcard-explorer-prev") as HTMLButtonElement;
const flashcardExplorerNext = document.getElementById("flashcard-explorer-next") as HTMLButtonElement;
const flashcardExplorerPageInfo = document.getElementById("flashcard-explorer-page-info") as HTMLSpanElement;
let flashcardExplorerActive = false;
const FLASHCARD_EXPLORER_PAGE_SIZE = 50;
const FLASHCARD_EXPLORER_SORT_STORAGE_KEY = "sinnotas-flashcard-explorer-sort";
const FLASHCARD_EXPLORER_DIRECTION_STORAGE_KEY = "sinnotas-flashcard-explorer-sort-direction";
const FLASHCARD_EXPLORER_WIDTHS_STORAGE_KEY = "sinnotas-flashcard-explorer-widths";
let flashcardExplorerSearchText = "";
let flashcardExplorerPage = 1;
let flashcardExplorerSearchTimer: number | null = null;
let flashcardExplorerProgressRenderTimer: number | null = null;

/* Columnas de la tabla del explorador: una tarjeta por fila, anchos
   arrastrables y orden por clic en la cabecera (sin selector aparte). */
type FlashcardExplorerColumnId = "card" | "page" | "type" | "state" | "due" | "last" | "created";
interface FlashcardExplorerColumn {
  id: FlashcardExplorerColumnId;
  label: string;
  minWidth: number;
  defaultWidth: number;
}
const FLASHCARD_EXPLORER_COLUMNS: FlashcardExplorerColumn[] = [
  { id: "card", label: "Tarjeta", minWidth: 120, defaultWidth: 260 },
  { id: "page", label: "Nota", minWidth: 80, defaultWidth: 120 },
  { id: "type", label: "Tipo", minWidth: 60, defaultWidth: 70 },
  { id: "state", label: "Estado", minWidth: 80, defaultWidth: 96 },
  { id: "due", label: "Próximo repaso", minWidth: 90, defaultWidth: 116 },
  { id: "last", label: "Último repaso", minWidth: 90, defaultWidth: 116 },
  { id: "created", label: "Creada", minWidth: 90, defaultWidth: 100 },
];

function readExplorerColumnWidths(): Record<FlashcardExplorerColumnId, number> {
  const widths = Object.fromEntries(
    FLASHCARD_EXPLORER_COLUMNS.map((column) => [column.id, column.defaultWidth])
  ) as Record<FlashcardExplorerColumnId, number>;
  try {
    const stored: unknown = JSON.parse(
      localStorage.getItem(FLASHCARD_EXPLORER_WIDTHS_STORAGE_KEY) || "null"
    );
    if (!stored || typeof stored !== "object") return widths;
    for (const column of FLASHCARD_EXPLORER_COLUMNS) {
      const value = (stored as Record<string, unknown>)[column.id];
      if (typeof value === "number" && Number.isFinite(value)) {
        widths[column.id] = Math.max(column.minWidth, Math.min(600, Math.round(value)));
      }
    }
  } catch {
    // Sin almacenamiento válido se usan los anchos por defecto.
  }
  return widths;
}

const flashcardExplorerColumnWidths = readExplorerColumnWidths();

function applyFlashcardExplorerColumnWidths(): void {
  flashcardExplorerPane.style.setProperty(
    "--flashcard-explorer-columns",
    FLASHCARD_EXPLORER_COLUMNS.map((column) => `${flashcardExplorerColumnWidths[column.id]}px`).join(" ")
  );
}

function setFlashcardExplorerColumnWidth(
  id: FlashcardExplorerColumnId,
  width: number,
  persist = false
): void {
  const column = FLASHCARD_EXPLORER_COLUMNS.find((entry) => entry.id === id);
  if (!column) return;
  flashcardExplorerColumnWidths[id] = Math.round(
    Math.max(column.minWidth, Math.min(600, width))
  );
  applyFlashcardExplorerColumnWidths();
  flashcardExplorerScrollbar.update();
  if (persist) {
    try {
      localStorage.setItem(
        FLASHCARD_EXPLORER_WIDTHS_STORAGE_KEY,
        JSON.stringify(flashcardExplorerColumnWidths)
      );
    } catch {
      // El ancho sigue aplicado en la sesión.
    }
  }
}

interface FlashcardExplorerSortState {
  column: FlashcardExplorerColumnId;
  direction: "asc" | "desc";
}

function readFlashcardExplorerSort(): FlashcardExplorerSortState {
  const raw = localStorage.getItem(FLASHCARD_EXPLORER_SORT_STORAGE_KEY);
  // Migra las claves del selector retirado.
  const migrated = raw === "due-date" ? "due" : raw === "last-reviewed" ? "last" : raw === "created-at" ? "created" : raw;
  const column = FLASHCARD_EXPLORER_COLUMNS.some((entry) => entry.id === migrated)
    ? (migrated as FlashcardExplorerColumnId)
    : "due";
  const direction = localStorage.getItem(FLASHCARD_EXPLORER_DIRECTION_STORAGE_KEY) === "desc"
    ? "desc"
    : "asc";
  return { column, direction };
}

let flashcardExplorerSort = readFlashcardExplorerSort();

function persistFlashcardExplorerSort(): void {
  try {
    localStorage.setItem(FLASHCARD_EXPLORER_SORT_STORAGE_KEY, flashcardExplorerSort.column);
    localStorage.setItem(FLASHCARD_EXPLORER_DIRECTION_STORAGE_KEY, flashcardExplorerSort.direction);
  } catch {
    // La sesión mantiene el orden.
  }
}

/** Renderiza solo las tarjetas visibles: con 15.000 tarjetas, crear un nodo
 * por tarjeta bloqueaba la interfaz ~79 s y disparaba la memoria a 3,3 GB. */
const flashcardExplorerVirtual = new VirtualList<Flashcard>({
  scroller: flashcardExplorerPane,
  host: flashcardExplorerList,
  renderItem: (card) => createFlashcardExplorerRow(card),
  estimateHeight: 42,
  gap: 2,
  overscan: 400,
  keyFor: (card) => card.id,
  emptyText: "No se encontraron tarjetas en las notas del vault.",
});

/** Barras horizontales virtuales: la nativa no se puede acortar ni estilar. */
const flashcardExplorerScrollbar = installHorizontalScrollbar({
  scroller: flashcardExplorerPane,
  host: flashcardExplorerPane.parentElement ?? flashcardExplorerPane,
});
const allPagesTableContainer = document.getElementById("all-pages-table-container");
const allPagesViewPanel = document.getElementById("view-all-pages");
if (allPagesTableContainer && allPagesViewPanel) {
  installHorizontalScrollbar({
    scroller: allPagesTableContainer,
    host: allPagesViewPanel,
    placement: "below",
  });
}

/* ==================== FILTROS DEL EXPLORADOR ==================== */
const flashcardFiltersToggle = document.getElementById(
  "flashcard-explorer-filters-toggle"
) as HTMLButtonElement;
const flashcardFiltersPanel = document.getElementById(
  "flashcard-explorer-filters"
) as HTMLDivElement;
const flashcardFilterTreeHost = document.getElementById("flashcard-filter-tree") as HTMLDivElement;
const flashcardFilterCount = document.getElementById("flashcard-filter-count") as HTMLSpanElement;

const FLASHCARD_FILTER_STORAGE_KEY = "sinnotas-flashcard-filter-tree";

function readFlashcardFilterTree(): FlashcardFilterNode {
  try {
    const raw = localStorage.getItem(FLASHCARD_FILTER_STORAGE_KEY);
    return normalizeFlashcardFilterTree(raw ? JSON.parse(raw) : null);
  } catch {
    return emptyFlashcardFilterGroup();
  }
}

let flashcardFilterTree = readFlashcardFilterTree();

const FILTER_FIELD_LABELS: Record<FlashcardFilterField, string> = {
  state: "Estado",
  suspended: "Suspensión",
  leeched: "Sanguijuela",
  due: "Vencimiento",
};
const FILTER_VALUE_LABELS: Record<FlashcardFilterField, Record<string, string>> = {
  state: {
    new: "Nueva",
    learning: "En aprendizaje",
    young: "Joven",
    mature: "Madura",
    suspended: "Suspendida",
  },
  suspended: { yes: "Suspendida", no: "No suspendida" },
  leeched: { yes: "Sanguijuela" },
  due: { due: "Vencida", "not-due": "No vencida" },
};

function flashcardFilterFieldLabel(field: FlashcardFilterField): string {
  return translate(FILTER_FIELD_LABELS[field]);
}
function flashcardFilterValueLabel(field: FlashcardFilterField, value: string): string {
  return translate(FILTER_VALUE_LABELS[field][value] ?? value);
}
function flashcardFilterActive(): boolean {
  return countFlashcardFilterLeaves(flashcardFilterTree) > 0;
}

function updateFlashcardFilterChrome(): void {
  const active = countFlashcardFilterLeaves(flashcardFilterTree);
  flashcardFilterCount.hidden = active === 0;
  flashcardFilterCount.textContent = String(active);
  flashcardFiltersToggle.classList.toggle("active", active > 0);
}

function commitFlashcardFilter(tree: FlashcardFilterNode): void {
  flashcardFilterTree = tree;
  try {
    localStorage.setItem(FLASHCARD_FILTER_STORAGE_KEY, JSON.stringify(tree));
  } catch {
    // Sin almacenamiento el filtro sigue activo en la sesión.
  }
  renderFlashcardFilterEditor();
  updateFlashcardFilterChrome();
  flashcardExplorerPage = 1;
  renderFlashcardExplorer();
}

function makeFilterField(
  id: string,
  labelText: string,
  options: Array<{ value: string; label: string }>,
  value: string,
  onChange: (value: string) => void
): HTMLElement {
  const wrapper = document.createElement("div");
  wrapper.className = "all-pages-modal-field";
  const select = document.createElement("select");
  select.id = id;
  if (labelText) {
    const label = document.createElement("label");
    label.htmlFor = id;
    label.textContent = labelText;
    wrapper.appendChild(label);
  }
  for (const option of options) {
    const element = document.createElement("option");
    element.value = option.value;
    element.textContent = option.label;
    select.appendChild(element);
  }
  select.value = value;
  select.addEventListener("change", () => onChange(select.value));
  wrapper.append(select);
  return wrapper;
}

function renderFlashcardFilterRow(
  container: HTMLElement,
  leaf: FlashcardFilterNode & { kind: "filter" }
): void {
  const row = document.createElement("div");
  row.className = "all-pages-filter-row";

  const field = makeFilterField(
    `flashcard-filter-field-${leaf.id}`,
    translate("Tipo"),
    FLASHCARD_FILTER_FIELDS.map((value) => ({
      value,
      label: flashcardFilterFieldLabel(value),
    })),
    leaf.field,
    (value) => {
      const nextField = value as FlashcardFilterField;
      commitFlashcardFilter(
        updateFlashcardFilterNode(flashcardFilterTree, leaf.id, (node) =>
          node.kind === "filter"
            ? { ...node, field: nextField, value: FLASHCARD_FILTER_VALUES[nextField][0] }
            : node
        )
      );
    }
  );

  const value = makeFilterField(
    `flashcard-filter-value-${leaf.id}`,
    translate("Valor"),
    FLASHCARD_FILTER_VALUES[leaf.field].map((option) => ({
      value: option,
      label: flashcardFilterValueLabel(leaf.field, option),
    })),
    leaf.value,
    (next) =>
      commitFlashcardFilter(
        updateFlashcardFilterNode(flashcardFilterTree, leaf.id, (node) =>
          node.kind === "filter" ? { ...node, value: next } : node
        )
      )
  );

  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "font-option-btn";
  remove.textContent = "×";
  remove.title = translate("Quitar filtro");
  remove.addEventListener("click", () =>
    commitFlashcardFilter(removeFlashcardFilterNode(flashcardFilterTree, leaf.id))
  );

  row.append(field, value, remove);
  container.appendChild(row);
}

function renderFlashcardFilterGroup(
  container: HTMLElement,
  group: FlashcardFilterNode & { kind: "group" },
  depth: number
): void {
  const groupEl = document.createElement("div");
  groupEl.className = `all-pages-filter-group${depth > 0 ? " is-nested" : ""}`;

  const header = document.createElement("div");
  header.className = "all-pages-filter-group-header";
  const logicField = makeFilterField(
    depth === 0 ? "flashcard-filter-logic" : `flashcard-filter-logic-${group.id}`,
    "",
    [
      { value: "and", label: translate("Todas las condiciones (and)") },
      { value: "or", label: translate("Cualquiera de las condiciones (or)") },
    ],
    group.logic,
    (value) =>
      commitFlashcardFilter(
        updateFlashcardFilterNode(flashcardFilterTree, group.id, (node) =>
          node.kind === "group" ? { ...node, logic: value === "or" ? "or" : "and" } : node
        )
      )
  );
  // Sin etiqueta visible: el nombre accesible va en el select.
  logicField
    .querySelector("select")
    ?.setAttribute("aria-label", translate("Coincidir condiciones"));
  header.appendChild(logicField);
  if (depth > 0) {
    const removeGroup = document.createElement("button");
    removeGroup.type = "button";
    removeGroup.className = "font-option-btn";
    removeGroup.textContent = "×";
    removeGroup.title = translate("Quitar grupo");
    removeGroup.addEventListener("click", () =>
      commitFlashcardFilter(removeFlashcardFilterNode(flashcardFilterTree, group.id))
    );
    header.appendChild(removeGroup);
  }
  groupEl.appendChild(header);

  for (const child of group.children) {
    if (child.kind === "filter") renderFlashcardFilterRow(groupEl, child);
    else renderFlashcardFilterGroup(groupEl, child, depth + 1);
  }

  const actions = document.createElement("div");
  actions.className = "all-pages-filter-group-actions";
  const addFilter = document.createElement("button");
  addFilter.type = "button";
  addFilter.className = "font-option-btn";
  addFilter.textContent = `+ ${translate("Añadir filtro")}`;
  addFilter.addEventListener("click", () =>
    commitFlashcardFilter(
      appendToFlashcardFilterGroup(flashcardFilterTree, group.id, {
        kind: "filter",
        id: createFlashcardFilterId(),
        field: "state",
        value: "new",
      })
    )
  );
  const addGroup = document.createElement("button");
  addGroup.type = "button";
  addGroup.className = "font-option-btn";
  addGroup.textContent = `+ ${translate("Añadir grupo de filtros")}`;
  addGroup.addEventListener("click", () =>
    commitFlashcardFilter(
      appendToFlashcardFilterGroup(flashcardFilterTree, group.id, emptyFlashcardFilterGroup("or"))
    )
  );
  actions.append(addFilter, addGroup);
  groupEl.appendChild(actions);
  container.appendChild(groupEl);
}

function renderFlashcardFilterEditor(): void {
  flashcardFilterTreeHost.replaceChildren();
  if (flashcardFilterTree.kind !== "group") return;
  renderFlashcardFilterGroup(flashcardFilterTreeHost, flashcardFilterTree, 0);
  flashcardFilterTreeHost
    .querySelectorAll<HTMLSelectElement>("select")
    .forEach((select) => migrateSelect(select));
}

flashcardFiltersToggle.addEventListener("click", () => {
  const open = flashcardFiltersPanel.hidden;
  flashcardFiltersPanel.hidden = !open;
  flashcardFiltersToggle.setAttribute("aria-expanded", String(open));
});
onLanguageChange(() => {
  renderFlashcardFilterEditor();
  updateFlashcardFilterChrome();
});
updateFlashcardFilterChrome();
renderFlashcardFilterEditor();

const intAgain = document.getElementById("int-again") as HTMLElement;
const intHard = document.getElementById("int-hard") as HTMLElement;
const intGood = document.getElementById("int-good") as HTMLElement;
const intEasy = document.getElementById("int-easy") as HTMLElement;

function currentLocalDate(): string {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}


/**
 * Reinicia el progreso diario (repasos de hoy, tiempo de enfoque y puntos del
 * átomo) cuando cambia la fecha local. Los repasos totales se conservan.
 */
function resetFlashcardDailyProgress(): boolean {
  const today = currentLocalDate();
  if (flashcardProgressStats.date === today) return false;

  flashcardProgressStats.date = today;
  flashcardProgressStats.reviewsToday = 0;
  flashcardProgressStats.focusSeconds = 0;
  saveFlashcardProgressStats();

  renderFlashcardHeatmap();
  return true;
}

/** Programa el reinicio diario a las 00:00 y lo repite cada día. */
function scheduleFlashcardDailyReset(): void {
  const now = new Date();
  const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1, 0);
  window.setTimeout(() => {
    resetFlashcardDailyProgress();
    scheduleFlashcardDailyReset();
  }, Math.max(1000, nextMidnight.getTime() - now.getTime()));
}

function installFlashcardDailyResetWatchers(): void {
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) resetFlashcardDailyProgress();
  });
  window.addEventListener("focus", () => resetFlashcardDailyProgress());
}

function saveFlashcardProgressStats(): void {
  try {
    localStorage.setItem(flashcardProgressStorageKey, JSON.stringify(flashcardProgressStats));
  } catch (error) {
    console.error("No se pudieron guardar las estadísticas de repaso:", error);
  }
}

function loadFlashcardProgressStats(): void {
  const stored = localStorage.getItem(flashcardProgressStorageKey);
  if (stored) {
    try {
      const value: unknown = JSON.parse(stored);
      if (value && typeof value === "object") {
        const candidate = value as Partial<FlashcardProgressStats>;
        const totalReviews = Number.isSafeInteger(candidate.totalReviews) && candidate.totalReviews! >= 0
          ? candidate.totalReviews!
          : 0;
        flashcardProgressStats = {
          date: typeof candidate.date === "string" ? candidate.date : currentLocalDate(),
          reviewsToday: Number.isSafeInteger(candidate.reviewsToday) && candidate.reviewsToday! >= 0
            ? candidate.reviewsToday!
            : 0,
          totalReviews,
          focusSeconds: Number.isSafeInteger(candidate.focusSeconds) && candidate.focusSeconds! >= 0
            ? candidate.focusSeconds!
            : 0,
          totalFocusSeconds: Number.isSafeInteger(candidate.totalFocusSeconds) && candidate.totalFocusSeconds! >= 0
            ? candidate.totalFocusSeconds!
            : 0,
        };
      }
    } catch (error) {
      console.error("No se pudieron leer las estadísticas de repaso guardadas:", error);
    }
  }
  if (flashcardProgressStats.date !== currentLocalDate()) {
    resetFlashcardDailyProgress();
  }

}

function saveFlashcardHeatmapSettings(): void {
  localStorage.setItem(flashcardHeatmapSettingsKey, JSON.stringify({
    year: flashcardHeatmapYear,
  }));
}

function renderFlashcardHeatmap(): void {
  const today = currentLocalDate();
  const currentYear = Number(today.slice(0, 4));
  const earliestYear = Number(defaultHeatmapStart(today, 365).slice(0, 4));
  if (
    !Number.isInteger(flashcardHeatmapYear) ||
    flashcardHeatmapYear < earliestYear ||
    flashcardHeatmapYear > currentYear
  ) {
    flashcardHeatmapYear = currentYear;
  }
  // El historial conserva hasta un año: se ofrecen esos años, del más reciente
  // al más antiguo. Cada opción es el año completo (enero–diciembre).
  const years = Array.from(
    { length: currentYear - earliestYear + 1 },
    (_value, index) => currentYear - index
  );
  const yearsKey = years.join(",");
  if (flashcardHeatmapYearSelect.dataset.years !== yearsKey) {
    flashcardHeatmapYearSelect.dataset.years = yearsKey;
    flashcardHeatmapYearSelect.replaceChildren(
      ...years.map((year) => new Option(String(year), String(year)))
    );
  }
  flashcardHeatmapYearSelect.value = String(flashcardHeatmapYear);
  syncCustomSelect(flashcardHeatmapYearSelect);

  // Quipu colgante: cordel horizontal arriba y doce hilos verticales con un
  // nudo por semana, teñido con el acento según los días estudiados.
  const startDate = `${flashcardHeatmapYear}-01-01`;
  const endDate = `${flashcardHeatmapYear}-12-31`;
  const months = buildReviewHeatmapYearFromStats(
    reviewProgress.getStatsCounters(),
    startDate,
    endDate
  );
  const quipu = buildReviewHeatmapQuipuFromMonths(months);
  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("viewBox", "0 0 260 180");
  svg.classList.add("heatmap-quipu");

  flashcardHeatmapGrid.replaceChildren();

  const spine = document.createElementNS(svgNS, "path");
  spine.setAttribute("d", "M 12 20 L 248 20");
  spine.classList.add("heatmap-quipu-spine");
  svg.appendChild(spine);

  let daysStudied = 0;
  quipu.threads.forEach((thread) => {
    // El hilo se dibuja solo entre nudos: así no se ve atravesando su interior.
    const halfHeight = quipu.knotSize.height / 2;
    const gaps: Array<[number, number]> = [];
    if (thread.knots.length > 0) {
      gaps.push([20, thread.knots[0].y - halfHeight]);
      for (let i = 1; i < thread.knots.length; i += 1) {
        gaps.push([thread.knots[i - 1].y + halfHeight, thread.knots[i].y - halfHeight]);
      }
    }
    gaps.forEach(([fromY, toY]) => {
      if (toY <= fromY) return;
      const segment = document.createElementNS(svgNS, "path");
      segment.setAttribute("d", `M ${thread.x} ${fromY.toFixed(2)} L ${thread.x} ${toY.toFixed(2)}`);
      segment.classList.add("heatmap-quipu-cord");
      svg.appendChild(segment);
    });

    const anchor = document.createElementNS(svgNS, "circle");
    anchor.setAttribute("cx", String(thread.x));
    anchor.setAttribute("cy", "20");
    anchor.setAttribute("r", "1.6");
    anchor.classList.add("heatmap-quipu-anchor");
    svg.appendChild(anchor);

    thread.knots.forEach((knot) => {
      daysStudied += knot.daysStudied;
      const group = document.createElementNS(svgNS, "g");
      group.classList.add("heatmap-quipu-knot");

      const { width, height, radius } = quipu.knotSize;
      const ring = document.createElementNS(svgNS, "rect");
      ring.setAttribute("x", (knot.x - width / 2).toFixed(2));
      ring.setAttribute("y", (knot.y - height / 2).toFixed(2));
      ring.setAttribute("width", String(width));
      ring.setAttribute("height", String(height));
      ring.setAttribute("rx", String(radius));
      ring.classList.add("heatmap-quipu-knot-ring");
      const title = document.createElementNS(svgNS, "title");
      title.textContent = `${knot.weekStart}: ${knot.daysStudied}/7 ${translate("días con repasos")}`;
      ring.appendChild(title);
      group.appendChild(ring);

      // El nudo nace vacío y se llena desde el centro con el acento.
      const fill = document.createElementNS(svgNS, "rect");
      fill.setAttribute("x", (knot.x - (width * knot.intensity) / 2).toFixed(2));
      fill.setAttribute("y", (knot.y - (height * knot.intensity) / 2).toFixed(2));
      fill.setAttribute("width", (width * knot.intensity).toFixed(2));
      fill.setAttribute("height", (height * knot.intensity).toFixed(2));
      fill.setAttribute("rx", String(radius));
      fill.classList.add("heatmap-quipu-knot-fill");
      group.appendChild(fill);

      svg.appendChild(group);
    });
  });
  flashcardHeatmapGrid.appendChild(svg);
  // El badge cuenta días con actividad, no repasos: miles de repasos pueden
  // concentrarse en pocos días y el número dejaría de ser informativo.
  flashcardHeatmapTotal.textContent = `${daysStudied} ${translate("días")}`;
  flashcardHeatmapGrid.setAttribute(
    "aria-label",
    `${daysStudied} ${translate("días")} · ${flashcardHeatmapYear}`
  );
}

flashcardHeatmapYearSelect.addEventListener("change", () => {
  flashcardHeatmapYear =
    Number(flashcardHeatmapYearSelect.value) ||
    Number(currentLocalDate().slice(0, 4));
  saveFlashcardHeatmapSettings();
  renderFlashcardHeatmap();
});

/**
 * Un único AudioContext, creado de forma perezosa. Crear uno por pitido agota
 * recursos en WebView y, además, la política de autoplay exige que el primero
 * se cree dentro de un gesto del usuario (Iniciar, Pausar o el propio ajuste).
 */
function pomodoroAudio(): AudioContext | null {
  try {
    if (!pomodoroAudioContextRef) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      pomodoroAudioContextRef = new AudioCtx();
    }
    if (pomodoroAudioContextRef.state === "suspended") {
      void pomodoroAudioContextRef.resume();
    }
    return pomodoroAudioContextRef;
  } catch {
    return null;
  }
}

/** Aviso corto: dos notas ascendentes al terminar enfoque, descendentes al descanso. */
function playPomodoroChime(kind: "focus-end" | "break-end"): void {
  if (!pomodoroSoundEnabled) return;
  const ctx = pomodoroAudio();
  if (!ctx) return;
  const now = ctx.currentTime;
  const frequencies = kind === "focus-end" ? [660, 880] : [520, 392];
  frequencies.forEach((frequency, index) => {
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    const start = now + index * 0.18;
    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.18, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.35);
    oscillator.connect(gain).connect(ctx.destination);
    oscillator.start(start);
    oscillator.stop(start + 0.4);
  });
}

function pomodoroState(): PomodoroState {
  return pomodoroStore.getPomodoroState();
}

function pomodoroIsFocus(): boolean {
  return pomodoroState().phase === "focus";
}

/** Duración de la fase según el estado compartido y las preferencias. */
function pomodoroActiveDurationSeconds(): number {
  const phase = pomodoroState().phase;
  if (phase === "long-break") return pomodoroLongBreakMinutes * 60;
  if (phase === "short-break") return pomodoroBreakMinutes * 60;
  return pomodoroFocusMinutes * 60;
}

async function syncIdlePomodoroDuration(): Promise<void> {
  const state = pomodoroState();
  if (state.status !== "idle") return;
  const duration = pomodoroActiveDurationSeconds();
  const iso = new Date().toISOString();
  await pomodoroStore.saveState({
    ...state,
    updatedAt: iso,
    heartbeatAt: iso,
    durationSeconds: duration,
    remainingSeconds: duration,
  });
  renderPomodoro();
}

function renderPomodoro(): void {
  const state = pomodoroState();
  const totalSeconds = Math.max(1, state.durationSeconds || pomodoroActiveDurationSeconds());
  const remaining = pomodoroRemainingSeconds(state);
  const elapsedSeconds = Math.max(0, Math.min(totalSeconds, totalSeconds - remaining));
  const progress = elapsedSeconds / totalSeconds;
  const displayedSeconds = pomodoroCountUp ? elapsedSeconds : remaining;
  const timeString = formatPomodoroClock(displayedSeconds, pomodoroCountUp, totalSeconds >= 3600);
  pomodoroClockValue.textContent = timeString;
  pomodoroClock.style.setProperty("--pomodoro-progress", String(progress * 100));
  renderPomodoroBeads(pomodoroBeads, progress);

  const inFocus = state.phase === "focus";
  const isLongBreak = state.phase === "long-break";
  const isShortBreak = state.phase === "short-break";
  pomodoroFocusButton?.setAttribute("aria-pressed", String(inFocus));
  pomodoroShortBreak?.setAttribute("aria-pressed", String(isShortBreak));
  pomodoroLongBreak?.setAttribute("aria-pressed", String(isLongBreak));
  if (pomodoroSkipButton) pomodoroSkipButton.disabled = pomodoroCountUp;
  pomodoroClock.classList.toggle("is-break", !inFocus);
  pomodoroClock.classList.toggle("is-count-up", pomodoroCountUp);
  pomodoroClock.title = pomodoroCountUp
    ? `Tiempo transcurrido de ${Math.round(totalSeconds / 60)} min`
    : `Tiempo restante de ${Math.round(totalSeconds / 60)} min`;
  pomodoroModeLabel.textContent = inFocus
    ? translate("Enfoque")
    : translate(isLongBreak ? "Descanso largo" : "Descanso corto");

  const isRunning = state.status === "running";
  const isPaused = state.status === "paused";
  const toggleLabel = translate(
    isRunning ? "Pausar" : isPaused ? "Continuar" : "Iniciar"
  );
  pomodoroToggle.title = toggleLabel;
  pomodoroToggle.setAttribute("aria-label", toggleLabel);
  pomodoroToggle.querySelector<SVGElement>(".pomodoro-icon-play")?.toggleAttribute("hidden", isRunning);
  pomodoroToggle.querySelector<SVGElement>(".pomodoro-icon-pause")?.toggleAttribute("hidden", !isRunning);

  pomodoroShortBreak?.classList.toggle("active", isShortBreak);
  pomodoroLongBreak?.classList.toggle("active", isLongBreak);

  headbarPomodoro.hidden = !pomodoroHeadbarVisible;
  const headbarState = pomodoroHeadbarState({
    isRunning,
    isPaused,
    isCountUp: pomodoroCountUp,
    mode: inFocus ? "focus" : "break",
    focusCompleted: !inFocus && !pomodoroCountUp,
  });
  headbarPomodoroClock.classList.toggle("is-paused", headbarState === "paused");
  headbarPomodoroClock.classList.toggle("is-complete", headbarState === "complete");
  const actionLabel = translate(
    headbarState === "paused"
      ? "Continuar Pomodoro"
      : isRunning ? "Pausar Pomodoro" : "Iniciar Pomodoro"
  );
  headbarPomodoroClock.title = actionLabel;
  headbarPomodoroClock.setAttribute("aria-label", `${timeString} · ${actionLabel}`);
}

function renderCardProgress(text: string, current: number, total: number): void {
  cardProgressLabel.textContent = text;
  const progress = total > 0 ? Math.max(0, Math.min(1, current / total)) : 0;
  cardProgressRingValue.style.setProperty("--progress-offset", String(56.55 * (1 - progress)));
}

/** Deja una fase cargada en el reloj, sin arrancarla. */
async function preparePomodoroPhase(
  phase: PomodoroState["phase"],
  durationSeconds = pomodoroActiveDurationSeconds()
): Promise<void> {
  await stopPomodoro();
  const now = new Date().toISOString();
  const duration = Math.max(1, Math.floor(durationSeconds));
  await pomodoroStore.saveState({
    ...pomodoroState(),
    updatedAt: now,
    heartbeatAt: now,
    deviceId: pomodoroStore.getDeviceId(),
    phase,
    status: "idle",
    startedAt: "",
    durationSeconds: duration,
    remainingSeconds: duration,
  });
  pomodoroFocusCommit.discard();
  renderPomodoro();
}

/** Salta a la siguiente fase del ciclo (solo en modo regresivo). */
async function skipPomodoro(): Promise<void> {
  if (pomodoroCountUp) return;
  const state = pomodoroState();
  const finished = state.status !== "idle" && pomodoroRemainingSeconds(state) <= 0;
  if (state.phase === "focus") {
    if (finished) {
      await pomodoroStore.recordCompletedSession();
      const sessionIndex = state.sessionIndex + 1;
      const now = new Date().toISOString();
      await pomodoroStore.saveState({ ...state, sessionIndex, updatedAt: now, heartbeatAt: now });
    }
    const long = finished && (state.sessionIndex + 1) % pomodoroSessionsBeforeLongBreak === 0;
    await preparePomodoroPhase(long ? "long-break" : "short-break");
  } else {
    await preparePomodoroPhase("focus");
  }
}

/** Pausa el reloj local y guarda el estado compartido. */
async function stopPomodoro(): Promise<void> {
  if (pomodoroTimerId !== null) {
    window.clearInterval(pomodoroTimerId);
    pomodoroTimerId = null;
    // F10: en `on-complete` la pausa conserva el acumulador; solo el modo
    // heredado `continuous` sigue haciendo flush al pausar.
    if (pomodoroIsFocus()) {
      const seconds = pomodoroFocusCommit.onPause();
      if (seconds > 0) {
        await pomodoroStore.recordFocusSeconds(seconds);
        renderFocusStatistics();
      }
    }
  }
  await pomodoroStore.pausePomodoro();
  renderPomodoro();
}

/** Ilumina la topbar al cerrar un ciclo, con el color del aro correspondiente. */
function flashHeadbarPomodoroCycle(kind: "focus" | "short-break" | "long-break"): void {
  if (!pomodoroGlowEnabled) return;
  const variable = kind === "focus"
    ? "--pomodoro-focus-color"
    : kind === "long-break"
      ? "--pomodoro-green-color"
      : "--pomodoro-break-color";
  const color = getComputedStyle(pomodoroClock).getPropertyValue(variable).trim()
    || getComputedStyle(document.documentElement).getPropertyValue("--ls-accent").trim();
  headbarEl?.style.setProperty("--pomodoro-glow-color", color);
  headbarPomodoroGlow?.style.setProperty("--pomodoro-glow-color", color);
  headbarEl?.classList.remove("pomodoro-cycle");
  headbarPomodoroGlow?.classList.remove("is-active");
  void headbarPomodoroGlow?.offsetWidth;
  headbarEl?.classList.add("pomodoro-cycle");
  headbarPomodoroGlow?.classList.add("is-active");
  if (headbarGlowTimer !== null) window.clearTimeout(headbarGlowTimer);
  headbarGlowTimer = window.setTimeout(() => {
    headbarEl?.classList.remove("pomodoro-cycle");
    headbarPomodoroGlow?.classList.remove("is-active");
    headbarGlowTimer = null;
  }, 1500);
}

async function completePomodoroPhase(): Promise<void> {
  if (pomodoroTimerId !== null) {
    window.clearInterval(pomodoroTimerId);
    pomodoroTimerId = null;
  }
  const state = pomodoroState();
  const now = new Date();
  const iso = now.toISOString();
  if (state.phase === "focus") {
    // F10: commit único al terminar de forma natural, atribuido al instante
    // de finalización. En `continuous` el acumulador ya se vació al pausar.
    const seconds = pomodoroFocusCommit.onComplete();
    if (seconds > 0) await pomodoroStore.recordFocusSeconds(seconds, now);
    if (shouldCommitFocusOnComplete()) saveFlashcardProgressStats();
    await pomodoroStore.recordCompletedSession(now);
    const sessionIndex = state.sessionIndex + 1;
    const long = sessionIndex % pomodoroSessionsBeforeLongBreak === 0;
    const phase: PomodoroState["phase"] = long ? "long-break" : "short-break";
    const duration = long ? pomodoroLongBreakMinutes * 60 : pomodoroBreakMinutes * 60;
    await pomodoroStore.saveState({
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
    flashHeadbarPomodoroCycle(phase);
    playPomodoroChime("focus-end");
    showToast(translate(
      long
        ? "Ciclo completado. Disfruta de un descanso largo."
        : "Pomodoro completado. Tómate un descanso corto."
    ));
  } else {
    const finishedKind: "long-break" | "short-break" = state.phase;
    const duration = pomodoroFocusMinutes * 60;
    await pomodoroStore.saveState({
      ...state,
      updatedAt: iso,
      heartbeatAt: iso,
      startedAt: iso,
      phase: "focus",
      status: "running",
      durationSeconds: duration,
      remainingSeconds: duration,
    });
    flashHeadbarPomodoroCycle(finishedKind);
    playPomodoroChime("break-end");
    showToast(translate("Descanso completado. ¡A seguir repasando!"));
  }
  renderFocusStatistics();
  renderPomodoro();
}

async function startPomodoro(): Promise<void> {
  if (pomodoroTimerId !== null) return;
  if (pomodoroSoundEnabled) void pomodoroAudio();
  const state = pomodoroState();
  const resuming = state.status === "paused"
    || (state.status === "running" && pomodoroRemainingSeconds(state) > 0);
  const commitOnComplete = shouldCommitFocusOnComplete();
  // F10: al reanudar una pausa se conserva el foco pendiente; en modo
  // `continuous` ya se había escrito al pausar y el acumulador está a 0.
  pomodoroFocusCommit.onStart(!resuming);
  if (resuming) {
    await pomodoroStore.resumePomodoro();
  } else {
    const duration = pomodoroActiveDurationSeconds();
    await pomodoroStore.startPomodoro(state.phase, duration);
  }
  pomodoroHeartbeatTicks = 0;
  pomodoroTimerId = window.setInterval(() => {
    const current = pomodoroState();
    if (current.status !== "running") {
      if (pomodoroTimerId !== null) window.clearInterval(pomodoroTimerId);
      pomodoroTimerId = null;
      renderPomodoro();
      return;
    }
    const remaining = pomodoroRemainingSeconds(current);
    if (current.phase === "focus" && current.ownerDeviceId === pomodoroStore.getDeviceId()) {
      resetFlashcardDailyProgress();
      flashcardProgressStats.focusSeconds += 1;
      flashcardProgressStats.totalFocusSeconds += 1;
      pomodoroFocusCommit.add(1);

      if (focusTotalMinutesEl) {
        focusTotalMinutesEl.textContent = String(Math.floor(flashcardProgressStats.totalFocusSeconds / 60));
      }
      // F10: en `on-complete` el espejo legacy se escribe una sola vez al
      // completar; en `continuous` se mantiene la cadencia de 15 ticks.
      if (!commitOnComplete && flashcardProgressStats.focusSeconds % 15 === 0) {
        saveFlashcardProgressStats();
      }
    }
    pomodoroHeartbeatTicks += 1;
    if (pomodoroHeartbeatTicks % 5 === 0) {
      if (current.ownerDeviceId === pomodoroStore.getDeviceId()) void pomodoroStore.heartbeat();
      else void pomodoroStore.loadPomodoro(true).then(renderPomodoro);
    }
    if (remaining <= 0) {
      void completePomodoroPhase();
      return;
    }
    renderPomodoro();
  }, 1000);
  renderPomodoro();
}

pomodoroToggle.addEventListener("click", () => {
  if (pomodoroTimerId === null) void startPomodoro();
  else void stopPomodoro();
});

headbarPomodoroClock.addEventListener("click", () => {
  if (pomodoroTimerId === null) void startPomodoro();
  else void stopPomodoro();
});

pomodoroReset.addEventListener("click", () => {
  void (async () => {
    if (pomodoroTimerId !== null) {
      window.clearInterval(pomodoroTimerId);
      pomodoroTimerId = null;
    }
    pomodoroFocusCommit.discard();
    await pomodoroStore.resetPomodoro();
    const duration = pomodoroFocusMinutes * 60;
    await pomodoroStore.saveState({
      ...pomodoroState(),
      phase: "focus",
      durationSeconds: duration,
      remainingSeconds: duration,
    });
    renderPomodoro();
  })();
});

pomodoroShortBreak?.addEventListener("click", () => {
  void preparePomodoroPhase("short-break");
});
pomodoroLongBreak?.addEventListener("click", () => {
  void preparePomodoroPhase("long-break");
});
pomodoroFocusButton?.addEventListener("click", () => {
  void preparePomodoroPhase("focus");
});
pomodoroSkipButton?.addEventListener("click", () => {
  void skipPomodoro();
});

function setFlashcardFocusMode(enabled: boolean): void {
  if (flashcardExplorerActive && enabled) return;
  document.getElementById("app")?.classList.toggle("flashcard-focus-mode", enabled);
  flashcardFocusToggle.setAttribute("aria-pressed", String(enabled));
  flashcardFocusToggle.classList.toggle("active", enabled);
  // El botón es un icono: su título y aria-label ya se traducen con data-i18n.
  repaintMainSurface();
}

flashcardFocusToggle.addEventListener("click", () => {
  setFlashcardFocusMode(!document.getElementById("app")?.classList.contains("flashcard-focus-mode"));
});

function scheduleFlashcardExplorerProgressRender(): void {
  if (flashcardExplorerProgressRenderTimer !== null) return;
  // Repintar el explorador en cada lote reordena miles de tarjetas; 350 ms es
  // suficiente para que se vea el avance sin competir con el escaneo.
  flashcardExplorerProgressRenderTimer = window.setTimeout(() => {
    flashcardExplorerProgressRenderTimer = null;
    if (flashcardExplorerActive) renderFlashcardExplorer();
  }, 350);
}

interface EnsureFlashcardScanOptions {
  order?: FlashcardReviewOrder;
  /** Títulos del mazo activo; `undefined` = toda la bóveda. */
  allowedTitles?: readonly string[];
  preserve?: { cardId: string; revealed: boolean };
  onProgress?: (progress: FlashcardLoadProgress) => void;
  onDone?: (cards: readonly Flashcard[]) => void;
}

/**
 * Escaneo en segundo plano sin rechazos sueltos: un error aquí llegaría al
 * manejador global, que cierra el diálogo abierto (Ajustes) y muestra el aviso.
 */
function runFlashcardScan(options: EnsureFlashcardScanOptions = {}): void {
  void ensureFlashcardScan(options).catch((error: unknown) => {
    console.error("Falló el escaneo de Flashcards:", error);
  });
}

/**
 * Punto único de entrada al escaneo de flashcards. Reutiliza la caché o la
 * carga en curso y reparte el trabajo en lotes para no bloquear la interfaz.
 */
/** Páginas que aportan tarjetas al mazo activo. */
function flashcardScanPages(pages: PageData[]): PageData[] {
  const filter = flashcardPageFilter;
  return filter ? pages.filter((page) => filter.includes(page.title)) : pages;
}

let chasquiLoadInFlight = false;
let lastChasquiLoadAt = 0;
let chasquiLoadPromise: Promise<readonly Flashcard[]> | null = null;
let flashcardScanSeq = 0;
/** `learn-ahead` fijo en 0: no hay control en la UI que lo active. */
const flashcardLearnAheadMs = 0;
/** El índice ya entregó tarjetas: el explorador no debe pedir otro escaneo. */
let chasquiCardsReady = false;

/** invalidate tras crear/borrar tarjetas para que la ventana de IDs se recalcule. */
function invalidateChasquiIndex(): void {
  chasquiCardsReady = false;
  chasquiLoadInFlight = false;
  chasquiLoadPromise = null;
  lastChasquiLoadAt = 0;
  flashcardScanSeq += 1;
}

async function ensureFlashcardScan(options: EnsureFlashcardScanOptions = {}): Promise<readonly Flashcard[]> {
  if (!desktopReady) return flashcardsManager.getAllCards();
  // Si hay carga en curso, esperarla; no pintar callback viejo.
  if (chasquiLoadInFlight && chasquiLoadPromise) {
    await chasquiLoadPromise.catch(() => null);
    const cards = flashcardsManager.getAllCards();
    options.onDone?.(cards);
    return cards;
  }
  // El explorador vuelve a pedir un escaneo al terminar; sin esta guarda, la
  // consulta al índice se repetía en bucle.
  if (Date.now() - lastChasquiLoadAt < 1000) {
    const cards = flashcardsManager.getAllCards();
    options.onDone?.(cards);
    return cards;
  }
  // chaski (índice derivado): si el índice está listo, construimos la cola solo
  // con las notas de la ventana de IDs. Si no, seguimos con el escaneo clásico.
  const work = (async (): Promise<readonly Flashcard[]> => {
    const scanSeq = ++flashcardScanSeq;
    const isStale = (): boolean => scanSeq !== flashcardScanSeq;
    chasquiLoadInFlight = true;
    lastChasquiLoadAt = Date.now();
    setFlashcardLoading(true);
    try {
      const cards = await loadFlashcardsFromIndex(
        vault,
        flashcardsManager,
        flashcardPageFilter ?? [],
        options.order ?? flashcardReviewOrder,
        options.preserve,
        () => !isStale(),
        (chunk) => vault.loadPagesCached(chunk)
      );
      if (isStale()) return flashcardsManager.getAllCards();
      if (!cards) {
        chasquiCardsReady = false;
        if (import.meta.env.DEV) console.info("[chasqui] Desktop: índice vacío, fallback a scanPages");
        return await legacyEnsureFlashcardScan(options, isStale);
      }
      chasquiCardsReady = true;
      if (import.meta.env.DEV) console.info(`[chasqui] Desktop: ${cards.length} tarjetas desde índice`);
      setFlashcardLoading(false);
      options.onDone?.(cards);
      if (currentView === "flashcards" && !flashcardExplorerActive) updateFlashcardUI();
      return cards;
    } catch (error: unknown) {
      if (isStale()) return flashcardsManager.getAllCards();
      console.error("[chasqui] Desktop: falló la carga desde índice", error);
      return await legacyEnsureFlashcardScan(options, isStale);
    }
  })();
  chasquiLoadPromise = work;
  try {
    return await work;
  } finally {
    if (chasquiLoadPromise === work) {
      chasquiLoadPromise = null;
      chasquiLoadInFlight = false;
    }
    setFlashcardLoading(false);
    // El placeholder de carga no debe sobrevivir al escaneo (tampoco si se
    // cancela): sin esto quedaba «Preparando flashcards… 0%» hasta cambiar de
    // sección y volver.
    if (
      flashcardLoadingPlaceholderShown &&
      currentView === "flashcards" &&
      !flashcardExplorerActive
    ) {
      updateFlashcardUI();
    }
  }
}

function legacyEnsureFlashcardScan(
  options: EnsureFlashcardScanOptions = {},
  isStale: () => boolean = () => false
): Promise<readonly Flashcard[]> {
  const pages = flashcardScanPages(vault.getPages());
  const version = vault.getVersionView();
  const cached = flashcardLoader.getCachedCards(pages, version, flashcardPageFilter);
  // Si ya hay una sesión visible (aunque sea la pantalla de completado) no se
  // pinta "Escaneando": al volver de otra ventana la tarjeta debe quedarse
  // quieta hasta que el nuevo escaneo termine (T18).
  const sessionActive = flashcardsManager.getCardsCount() > 0;
  if (!cached && !sessionActive) setFlashcardLoading(true);

  return new Promise((resolve) => {
    let settled = false;
    flashcardLoader.load(pages, version, {
      order: options.order ?? flashcardReviewOrder,
      allowedTitles: options.allowedTitles,
      existingTitles: vault.getPages().map((page) => page.title),
      preserve: options.preserve,
      onProgress: (progress) => {
        if (isStale()) return;
        setFlashcardLoading(!progress.done);
        updateFlashcardPagesProgress(progress);
        options.onProgress?.(progress);
        if (currentView === "flashcards") {
          if (flashcardExplorerActive) {
            scheduleFlashcardExplorerProgressRender();
          } else if (!progress.done && !sessionActive) {
            updateFlashcardLoadingState(progress);
          }
        }
      },
      onDone: (cards) => {
        if (settled) return;
        settled = true;
        setFlashcardLoading(false);
        const stale = isStale();
        if (!stale) options.onDone?.(cards);
        resolve(stale ? flashcardsManager.getAllCards() : cards);
      },
    });
  });
}

function updateFlashcardLoadingState(progress: FlashcardLoadProgress): void {
  flashcardLoadingPlaceholderShown = true;
  const total = Math.max(1, progress.totalPages);
  const percent = Math.min(100, Math.round((progress.scannedPages / total) * 100));
  cardProgressEl.hidden = false;
  renderCardProgress(
    `Escaneando ${progress.scannedPages}/${progress.totalPages}`,
    progress.scannedPages,
    progress.totalPages
  );
  cardTypePill.style.display = "inline-block";
  cardTypePill.innerText = "CARGANDO";
  cardSourceEl.innerText = "Leyendo tus notas…";
  cardFsrsBadge.innerText = `${progress.cards} tarjetas encontradas`;
  syncCardParentContext(null);
  cardQuestionEl.replaceChildren();
  cardQuestionEl.innerText = `Preparando flashcards… ${percent}%`;
  cardAnswerEl.replaceChildren();
  cardAnswerEl.style.display = "none";
  cardAnswerEl.classList.remove("visible");
  syncClozeRevealLayout(null, false);
  btnShowAnswer.style.display = "none";
  fsrsActions.classList.remove("visible");
}

function renderFlashcardSessionResult(): void {
  setFlashcardLoading(false);
  flashcardLoadingPlaceholderShown = false;
  if (flashcardsManager.getCardsCount() === 0) {
    const allCardCount = flashcardsManager.getAllCardsCount();
    const filterActive = flashcardPageFilter !== null;
    const filterEmpty = flashcardPageFilter?.length === 0;
    cardProgressEl.hidden = false;
    renderCardProgress("0", 0, 0);
    cardTypePill.style.display = "none";
    cardSourceEl.innerText =
      allCardCount === 0
        ? "Sin tarjetas"
        : filterActive
          ? "Sin tarjetas pendientes en las notas seleccionadas"
          : "Sin tarjetas pendientes";
    cardFsrsBadge.innerText = "";
    syncCardParentContext(null);
    cardQuestionEl.innerText =
      allCardCount === 0
        ? "No se encontraron flashcards con #card, :: o huecos Cloze (==...==) en tus notas."
        : filterEmpty
          ? "No hay ninguna nota seleccionada para el repaso. Marca y guarda las notas en Ajustes › Flashcards."
          : filterActive
            ? "No hay tarjetas pendientes en las notas seleccionadas. Vuelve cuando llegue su fecha de vencimiento o amplía la selección de notas."
            : "No hay tarjetas pendientes de repaso. Vuelve cuando llegue su fecha de vencimiento.";
    cardAnswerEl.style.display = "none";
    syncClozeRevealLayout(null, false);
    btnShowAnswer.style.display = "none";
    fsrsActions.classList.remove("visible");
    if (allCardCount > 0) scheduleFlashcardDueRecheck();
    return;
  }

  cardTypePill.style.display = "inline-block";
  updateFlashcardUI();
}

async function startFlashcardsSession(preserve?: { cardId: string; revealed: boolean }): Promise<void> {
  clearFlashcardDueRecheck();
  // Sync reset: cola limpia sin tocar FSRS en disco, conservando la tarjeta
  // actual si sigue en la cola. Cambiar de sección y volver no debe saltar a
  // otra tarjeta ni rebarajar el orden «mixed».
  const activeCard = flashcardsManager.getCurrentCard();
  const keep = preserve ?? (activeCard
    ? { cardId: activeCard.id, revealed: flashcardsManager.isRevealed() }
    : undefined);
  flashcardsManager.resetReviewQueue(flashcardReviewOrder, keep);
  loadFlashcardProgressStats();
  renderPomodoro();
  const pages = flashcardScanPages(vault.getPages());
  const version = vault.getVersionView();
  const cached = flashcardLoader.getCachedCards(pages, version, flashcardPageFilter);
  if (!cached && flashcardsManager.getCardsCount() === 0) {
    updateFlashcardLoadingState(
      flashcardLoader.isLoading()
        ? flashcardLoader.getProgress()
        : {
            scannedPages: 0,
            totalPages: pages.length,
            cards: 0,
            done: false,
            fromCache: false,
          }
    );
  }

  let renderedFinalResult = false;
  try {
    await ensureFlashcardScan({
      order: flashcardReviewOrder,
      allowedTitles: flashcardPageFilter ?? undefined,
      preserve: keep,
      onDone: () => {
        renderFlashcardPagesFilter(false);
        // El explorador solo se pinta cuando su pestaña está visible. Entrar en
        // "Repasar" ya no reconstruye miles de tarjetas que nadie está mirando.
        if (flashcardExplorerActive) renderFlashcardExplorer();
        renderFlashcardSessionResult();
        renderedFinalResult = true;
      },
    });
    // No dejar "Preparando/Escaneando 0%" si `onDone` no se invoca (early/stale/no desktop).
    if (!renderedFinalResult) {
      renderFlashcardPagesFilter(false);
      if (flashcardExplorerActive) renderFlashcardExplorer();
      renderFlashcardSessionResult();
    }
  } finally {
    // Incluso si render falla, no quedar atrapada en `flashcardLoading`.
    setFlashcardLoading(false);
  }
}

function showFlashcardPanel(showExplorer: boolean) {
  if (showExplorer) setFlashcardFocusMode(false);
  flashcardExplorerActive = showExplorer;
  flashcardReviewTab.classList.toggle("active", !showExplorer);
  flashcardExplorerTab.classList.toggle("active", showExplorer);
  flashcardReviewTab.setAttribute("aria-selected", String(!showExplorer));
  flashcardExplorerTab.setAttribute("aria-selected", String(showExplorer));
  flashcardReviewPane.hidden = showExplorer;
  flashcardExplorerPane.hidden = !showExplorer;
  flashcardExplorerPane.closest(".flashcards-container")?.classList.toggle("is-explorer", showExplorer);
  cardProgressEl.hidden = showExplorer;
  flashcardFocusToggle.hidden = showExplorer;
  if (showExplorer) {
    renderFlashcardExplorer();
  } else {
    clearFlashcardDueRecheck();
    refreshDueFlashcardQueue();
    updateFlashcardUI();
  }
}

flashcardReviewTab.addEventListener("click", () => showFlashcardPanel(false));
flashcardExplorerTab.addEventListener("click", () => showFlashcardPanel(true));

flashcardExplorerSearch.addEventListener("input", () => {
  flashcardExplorerSearchText = flashcardExplorerSearch.value.trim();
  flashcardExplorerPage = 1;
  flashcardExplorerVirtual.scrollToTop();
  if (flashcardExplorerSearchTimer !== null) {
    window.clearTimeout(flashcardExplorerSearchTimer);
  }
  // 120 ms: suficiente para no ordenar 15.000 tarjetas en cada tecla.
  flashcardExplorerSearchTimer = window.setTimeout(() => {
    flashcardExplorerSearchTimer = null;
    renderFlashcardExplorer();
  }, 120);
});

flashcardExplorerPrev.addEventListener("click", () => {
  if (flashcardExplorerPage > 1) {
    flashcardExplorerPage -= 1;
    flashcardExplorerVirtual.scrollToTop();
    renderFlashcardExplorer();
  }
});

flashcardExplorerNext.addEventListener("click", () => {
  flashcardExplorerPage += 1;
  flashcardExplorerVirtual.scrollToTop();
  renderFlashcardExplorer();
});

function formatFlashcardDate(value?: string): string {
  if (!value) return "Sin registro";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Fecha no válida"
    : new Intl.DateTimeFormat(currentLanguage(), { dateStyle: "medium", timeStyle: "short" }).format(date);
}

/** Tope y paso del zoom del repaso de oclusiones (1×: tamaño normal). */
const OCCLUSION_ZOOM_MIN = 1;
const OCCLUSION_ZOOM_MAX = 4;
const OCCLUSION_ZOOM_STEP = 0.25;

function clampOcclusionZoom(value: number): number {
  return Math.max(OCCLUSION_ZOOM_MIN, Math.min(OCCLUSION_ZOOM_MAX, value));
}

function createImageOcclusionPreview(card: Flashcard, revealed: boolean): HTMLDivElement {
  const viewport = document.createElement("div");
  viewport.className = "flashcard-image-viewport";

  const preview = document.createElement("div");
  preview.className = "flashcard-image-preview";
  preview.classList.add("image-block-loading");
  // El desplazamiento del zoom vive en un hijo propio del viewport: así el tope
  // de altura solo limita el área de imagen, los controles de zoom quedan
  // siempre visibles (fuera del área desplazable) y la rueda del WebView puede
  // encadenar al contenedor interno en el eje del gesto.
  const scroller = document.createElement("div");
  scroller.className = "flashcard-image-scroller";
  scroller.appendChild(preview);
  viewport.appendChild(scroller);

  // Zoom de repaso: agranda la imagen y, con ella, la capa SVG de máscaras.
  // Ambas escalan en proporción exacta porque las máscaras se sitúan por
  // fracciones (viewBox normalizado al tamaño con el que se dibujaron), así
  // que siempre tapan el cloze aunque el contenedor crezca.
  const zoomLabel = document.createElement("output");
  zoomLabel.className = "flashcard-image-zoom-value";
  let zoom = 1;
  let baseHeight: number | null = null;

  const zoomWrap = document.createElement("div");
  zoomWrap.className = "flashcard-image-zoom-controls";
  const zoomOutButton = document.createElement("button");
  zoomOutButton.type = "button";
  zoomOutButton.className = "font-option-btn";
  zoomOutButton.title = "Reducir";
  zoomOutButton.textContent = "−";
  const zoomInButton = document.createElement("button");
  zoomInButton.type = "button";
  zoomInButton.className = "font-option-btn";
  zoomInButton.title = "Ampliar";
  zoomInButton.textContent = "+";
  zoomLabel.innerText = "100%";
  zoomWrap.append(zoomOutButton, zoomLabel, zoomInButton);

  const applyZoom = (next: number): void => {
    zoom = clampOcclusionZoom(next);
    zoomLabel.innerText = `${Math.round(zoom * 100)}%`;
    if (zoom === 1) {
      image.style.removeProperty("height");
      image.style.removeProperty("max-height");
      image.style.removeProperty("max-width");
      preview.style.removeProperty("max-width");
      viewport.classList.toggle("is-zoomed", false);
      zoomInButton.disabled = false;
      zoomOutButton.disabled = true;
    } else if (baseHeight !== null && baseHeight > 0) {
      image.style.maxHeight = "none";
      image.style.maxWidth = "none";
      image.style.height = `${Math.round(baseHeight * zoom)}px`;
      preview.style.maxWidth = "none";
      viewport.classList.toggle("is-zoomed", true);
      zoomInButton.disabled = zoom >= OCCLUSION_ZOOM_MAX;
      zoomOutButton.disabled = zoom <= OCCLUSION_ZOOM_MIN;
    }
  };

  const image = document.createElement("img");
  image.alt = "";
  image.decoding = "async";
  image.addEventListener("load", () => {
    preview.classList.remove("image-block-loading", "image-block-load-error");
    baseHeight = image.clientHeight;
    if (zoom !== 1) applyZoom(zoom);
  }, { once: true });
  image.addEventListener("error", () => {
    preview.classList.remove("image-block-loading");
    preview.classList.add("image-block-load-error");
    zoomWrap.hidden = true;
    console.error(`No se pudo cargar la imagen de oclusión para ${card.pageTitle}.`);
  }, { once: true });
  zoomInButton.addEventListener("click", () => applyZoom(zoom + OCCLUSION_ZOOM_STEP));
  zoomOutButton.addEventListener("click", () => applyZoom(zoom - OCCLUSION_ZOOM_STEP));
  zoomLabel.addEventListener("dblclick", () => applyZoom(1));
  zoomOutButton.disabled = true;
  preview.appendChild(image);
  if (card.imageSource) {
    void resolveDisplayImageUrl(card.imageSource).then((url) => {
      image.src = url;
    }).catch((error: unknown) => {
      preview.classList.remove("image-block-loading");
      preview.classList.add("image-block-load-error");
      console.error("No se pudo resolver una imagen de Flashcard:", error);
    });
  }
  if (card.imageOcclusion) {
    const allRegions = card.occlusionAllRegions?.length
      ? card.occlusionAllRegions
      : card.imageOcclusions?.length
        ? card.imageOcclusions
        : card.imageOcclusion
          ? [card.imageOcclusion]
          : [];
    // «Ocultar uno» destapa todo al responder; «ocultar todos» deja ocultos
    // los grupos distintos al preguntado (modo de Hide All, Guess One).
    const visibleMasks = selectOcclusionMasks(
      allRegions,
      card.imageOcclusion,
      card.occlusionMode ?? "hide-one",
      revealed
    );
    if (visibleMasks.length === 0) {
      viewport.appendChild(zoomWrap);
      return viewport;
    }
    const layer = document.createElement("div");
    layer.className = "flashcard-image-mask-layer";
    image.addEventListener("load", () => {
      appendOcclusionMasks(
        layer,
        visibleMasks,
        image,
        "image-occlusion-mask",
        revealed ? undefined : (card.imageOcclusions?.length ? card.imageOcclusions : card.imageOcclusion),
        // La capa se estira con la imagen: el zoom y los cambios de ventana
        // mantienen las máscaras alineadas con su zona.
        true
      );
    }, { once: true });
    preview.appendChild(layer);
  }
  // Pan con arrastre cuando el zoom saca parte de la imagen del contenedor.
  scroller.addEventListener("pointerdown", (event) => {
    if (!viewport.classList.contains("is-zoomed") || event.button !== 0) return;
    if (scroller.scrollWidth <= scroller.clientWidth && scroller.scrollHeight <= scroller.clientHeight) return;
    const startLeft = scroller.scrollLeft;
    const startTop = scroller.scrollTop;
    const startX = event.clientX;
    const startY = event.clientY;
    viewport.classList.add("is-panning");
    scroller.setPointerCapture(event.pointerId);
    const onMove = (moveEvent: PointerEvent): void => {
      moveEvent.preventDefault();
      scroller.scrollLeft = startLeft + startX - moveEvent.clientX;
      scroller.scrollTop = startTop + startY - moveEvent.clientY;
    };
    const onEnd = (): void => {
      viewport.classList.remove("is-panning");
      scroller.removeEventListener("pointermove", onMove);
      scroller.removeEventListener("pointerup", onEnd);
      scroller.removeEventListener("pointercancel", onEnd);
    };
    // Los move/up/cancel se retargetizan al elemento capturado: deben ir en el
    // scroller, no en el viewport.
    scroller.addEventListener("pointermove", onMove);
    scroller.addEventListener("pointerup", onEnd);
    scroller.addEventListener("pointercancel", onEnd);
  });
  // Ctrl/rueda + también hace zoom sobre la propia imagen (rueda sola: desplaza
  // el área de imagen internamente).
  scroller.addEventListener("wheel", (event) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    applyZoom(zoom + (event.deltaY > 0 ? -OCCLUSION_ZOOM_STEP : OCCLUSION_ZOOM_STEP));
  }, { passive: false });
  viewport.appendChild(zoomWrap);
  return viewport;
}

/** Valor comparable de una tarjeta para la columna indicada. */
function flashcardExplorerSortValue(
  card: Flashcard,
  column: FlashcardExplorerColumnId
): number | string {
  switch (column) {
    case "card":
      return plainFlashcardPreview(card).toLocaleLowerCase();
    case "page":
      return card.pageTitle.toLocaleLowerCase();
    case "type":
      return card.cardType;
    case "state":
      return ["learning", "new", "young", "mature", "suspended"].indexOf(flashcardStateBucket(card));
    case "due":
      return card.dueMs ?? (card.dueDate ? parseIsoMs(card.dueDate) : Number.POSITIVE_INFINITY);
    case "last":
      return card.lastReviewedMs
        ?? (card.fsrs.lastReviewDate ? parseIsoMs(card.fsrs.lastReviewDate) : Number.POSITIVE_INFINITY);
    case "created": {
      const time = card.createdAt ? parseIsoMs(card.createdAt) : Number.NaN;
      return Number.isFinite(time) ? time : Number.POSITIVE_INFINITY;
    }
  }
}

/** Orden actual del explorador, estable ante empates por nota e id. */
function compareFlashcardExplorerCards(left: Flashcard, right: Flashcard): number {
  const leftValue = flashcardExplorerSortValue(left, flashcardExplorerSort.column);
  const rightValue = flashcardExplorerSortValue(right, flashcardExplorerSort.column);
  const compare =
    typeof leftValue === "number" && typeof rightValue === "number"
      ? leftValue - rightValue
      : String(leftValue).localeCompare(String(rightValue));
  const tie =
    compare ||
    left.pageTitle.localeCompare(right.pageTitle) ||
    left.id.localeCompare(right.id);
  return flashcardExplorerSort.direction === "desc" ? -tie : tie;
}

/** Abre la nota de una tarjeta del explorador y enfoca su bullet. */
async function openFlashcardBlock(card: Flashcard): Promise<void> {
  const page = vault.getPageByTitle(card.pageTitle);
  if (!page) {
    showToast(translate("No se encontró la nota de la tarjeta."));
    return;
  }
  await loadPage(page.title);
  const location = findNodeLocation(currentPage.blocks, card.blockId);
  const fallback = location ? null : findReviewCardBlock(card);
  if (!location && !fallback) {
    showToast(translate("No se encontró el bullet de la tarjeta."));
    return;
  }
  cursorState = { blockId: location ? card.blockId : fallback!.block.id, offset: 0 };
  clearBulletSelection();
  renderBlocksTree();
  const editor = blocksContainer.querySelector<HTMLElement>(
    `.block-editor[data-id="${cursorState.blockId}"]`
  );
  editor?.scrollIntoView({ block: "center" });
}

/* ==================== TABLA DEL EXPLORADOR ==================== */
const EXPLORER_MENU_ICONS = {
  note: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><path d="M14 2v6h6"></path></svg>',
  focus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v3M12 18v3M3 12h3M18 12h3"></path><circle cx="12" cy="12" r="5"></circle><circle cx="12" cy="12" r="1.5"></circle></svg>',
  edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4z"></path></svg>',
  suspend: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5v14M15 5v14"></path></svg>',
  reactivate: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 5 11 7-11 7z"></path></svg>',
  delete: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"></path><path d="M10 11v5M14 11v5"></path></svg>',
} as const;

/** Tarjetas marcadas en el explorador (Ctrl/Cmd y Shift). */
const explorerSelectedCardIds = new Set<string>();
let explorerSelectionAnchorId: string | null = null;
/** Orden visible de la página actual, para rangos con Shift. */
let explorerVisibleCardIds: string[] = [];
/** Tarjetas del último render, por id (menú contextual y acciones). */
let explorerCardsById = new Map<string, Flashcard>();
let explorerContextMenu: HTMLDivElement | null = null;

/** Texto plano de la tarjeta para la fila (una línea, sin HTML). */
function plainFlashcardPreview(card: Flashcard): string {
  if (card.cardType === "image-occlusion") return translate("Imagen");
  const holder = document.createElement("div");
  holder.innerHTML = sanitizeHtml(card.question);
  return (holder.textContent || "").replace(/\s+/g, " ").trim() || translate("Sin contenido");
}

function flashcardTypeLabel(card: Flashcard): string {
  return card.cardType === "image-occlusion"
    ? translate("Imagen")
    : card.cardType === "cloze"
      ? translate("Cloze")
      : translate("Básica");
}

/** Marca compacta de sanguijuela: icono con nombre accesible, no una píldora. */
function createLeechBadge(): HTMLElement {
  const badge = document.createElement("span");
  badge.className = "flashcard-explorer-leech";
  badge.title = translate("Sanguijuela");
  badge.setAttribute("aria-label", translate("Sanguijuela"));
  badge.innerHTML =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 2l1.5 2M16 2l-1.5 2M9 7h6a4 4 0 0 1 4 4v2a7 7 0 0 1-14 0v-2a4 4 0 0 1 4-4z"></path><path d="M3 11h3M18 11h3M4 16h3M17 16h3M12 8v11"></path></svg>';
  return badge;
}

function createFlashcardStateChip(card: Flashcard): HTMLElement {
  const bucket = flashcardStateBucket(card);
  const labels: Record<string, string> = {
    new: "Nueva",
    learning: "En aprendizaje",
    young: "Joven",
    mature: "Madura",
    suspended: "Suspendida",
  };
  const chip = document.createElement("span");
  chip.className = `flashcard-state-chip is-${bucket}`;
  chip.textContent = translate(labels[bucket] ?? bucket);
  return chip;
}

/** Una fila de la tabla: una tarjeta por línea. */
function createFlashcardExplorerRow(card: Flashcard): HTMLElement {
  const row = document.createElement("div");
  row.className = "flashcard-explorer-row";
  row.dataset.cardId = card.id;
  row.tabIndex = 0;
  row.setAttribute("role", "row");
  row.classList.toggle("is-selected", explorerSelectedCardIds.has(card.id));
  row.classList.toggle("is-suspended", Boolean(card.suspended));
  row.classList.toggle("is-leeched", Boolean(card.leeched));

  const appendCell = (
    column: FlashcardExplorerColumnId,
    content?: Node | string
  ): HTMLElement => {
    const cell = document.createElement("div");
    cell.className = `flashcard-explorer-cell cell-${column}`;
    cell.dataset.col = column;
    cell.setAttribute("role", "cell");
    if (typeof content === "string") cell.textContent = content;
    else if (content) cell.appendChild(content);
    row.appendChild(cell);
    return cell;
  };

  const cardCell = appendCell("card");
  const preview = document.createElement("span");
  preview.className = "flashcard-explorer-card-text";
  preview.textContent = plainFlashcardPreview(card);
  cardCell.appendChild(preview);
  if (card.leeched) cardCell.appendChild(createLeechBadge());

  appendCell("page", card.pageTitle);
  appendCell("type", flashcardTypeLabel(card));
  appendCell("state").appendChild(createFlashcardStateChip(card));
  appendCell("due", formatFlashcardDate(card.dueDate));
  appendCell("last", formatFlashcardDate(card.fsrs.lastReviewDate));
  appendCell("created", formatFlashcardDate(card.createdAt));

  row.addEventListener("click", (event) => {
    // El clic izquierdo solo selecciona; el menú es del clic derecho.
    selectExplorerCard(card, event);
  });
  row.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    if (!explorerSelectedCardIds.has(card.id)) {
      explorerSelectedCardIds.clear();
      explorerSelectedCardIds.add(card.id);
      explorerSelectionAnchorId = card.id;
      refreshExplorerSelection();
    }
    openExplorerMenuAt(event.clientX, event.clientY);
  });
  row.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    selectExplorerCard(card, { ctrlKey: false, metaKey: false, shiftKey: false });
    const box = row.getBoundingClientRect();
    openExplorerMenuAt(box.left + 24, box.top + box.height / 2);
  });
  return row;
}

function refreshExplorerSelection(): void {
  flashcardExplorerList.querySelectorAll<HTMLElement>(".flashcard-explorer-row").forEach((row) => {
    row.classList.toggle("is-selected", explorerSelectedCardIds.has(row.dataset.cardId || ""));
  });
}

function selectExplorerCard(
  card: Flashcard,
  event: Pick<MouseEvent, "ctrlKey" | "metaKey" | "shiftKey">
): void {
  if (event.shiftKey && explorerSelectionAnchorId) {
    const from = explorerVisibleCardIds.indexOf(explorerSelectionAnchorId);
    const to = explorerVisibleCardIds.indexOf(card.id);
    if (from >= 0 && to >= 0) {
      explorerSelectedCardIds.clear();
      explorerVisibleCardIds
        .slice(Math.min(from, to), Math.max(from, to) + 1)
        .forEach((id) => explorerSelectedCardIds.add(id));
    }
  } else if (event.ctrlKey || event.metaKey) {
    if (explorerSelectedCardIds.has(card.id)) explorerSelectedCardIds.delete(card.id);
    else explorerSelectedCardIds.add(card.id);
    explorerSelectionAnchorId = card.id;
  } else {
    explorerSelectedCardIds.clear();
    explorerSelectedCardIds.add(card.id);
    explorerSelectionAnchorId = card.id;
  }
  refreshExplorerSelection();
}

function selectedExplorerCards(): Flashcard[] {
  return [...explorerSelectedCardIds]
    .map((id) => explorerCardsById.get(id))
    .filter((card): card is Flashcard => Boolean(card));
}

function hideExplorerContextMenu(): void {
  explorerContextMenu?.remove();
  explorerContextMenu = null;
}

interface ExplorerMenuItem {
  label: string;
  icon: keyof typeof EXPLORER_MENU_ICONS;
  danger?: boolean;
  disabled?: boolean;
  action: () => void;
}

/** Menú contextual tokenizado: acciones simples o de lote si hay selección. */
function openExplorerMenuAt(x: number, y: number): void {
  const cards = selectedExplorerCards();
  if (cards.length === 0) return;
  hideExplorerContextMenu();
  const menu = document.createElement("div");
  menu.className = "custom-context-menu flashcard-explorer-menu";
  menu.setAttribute("role", "menu");
  menu.style.display = "flex";

  for (const entry of explorerMenuItems(cards)) {
    const item = document.createElement("div");
    item.className = `menu-item${entry.danger ? " is-danger" : ""}${entry.disabled ? " is-disabled" : ""}`;
    item.setAttribute("role", "menuitem");
    item.setAttribute("aria-disabled", String(Boolean(entry.disabled)));
    item.tabIndex = 0;
    const icon = document.createElement("span");
    icon.className = "flashcard-explorer-menu-icon";
    icon.innerHTML = EXPLORER_MENU_ICONS[entry.icon];
    const label = document.createElement("span");
    label.textContent = entry.label;
    item.append(icon, label);
    const run = (): void => {
      if (entry.disabled) return;
      hideExplorerContextMenu();
      entry.action();
    };
    item.addEventListener("click", run);
    item.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      run();
    });
    menu.appendChild(item);
  }

  document.body.appendChild(menu);
  const box = menu.getBoundingClientRect();
  menu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - box.width - 10))}px`;
  menu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - box.height - 10))}px`;
  explorerContextMenu = menu;
  menu.querySelector<HTMLElement>(".menu-item")?.focus();
}

function explorerMenuItems(cards: Flashcard[]): ExplorerMenuItem[] {
  if (cards.length > 1) {
    const suspended = cards.filter((card) => card.suspended);
    const active = cards.filter((card) => !card.suspended);
    const items: ExplorerMenuItem[] = [
      {
        label: translate("Suspender"),
        icon: "suspend",
        disabled: active.length === 0,
        action: () => void setExplorerCardsSuspended(active, true),
      },
      {
        label: translate("Reactivar"),
        icon: "reactivate",
        disabled: suspended.length === 0,
        action: () => void setExplorerCardsSuspended(suspended, false),
      },
    ];
    items.push({
      label: `${translate("Eliminar tarjeta")} (${cards.length})`,
      icon: "delete",
      danger: true,
      action: () => void deleteFlashcardsFromExplorer(cards),
    });
    return items;
  }

  const card = cards[0];
  const items: ExplorerMenuItem[] = [
    { label: translate("Ver nota"), icon: "note", action: () => void loadPage(card.pageTitle) },
    { label: translate("Ver flashcards en su nota"), icon: "focus", action: () => void openFlashcardBlock(card) },
    {
      label: card.cardType === "image-occlusion" ? translate("Editar oclusión") : translate("Editar tarjeta"),
      icon: "edit",
      action: () => openCardEditorFor(card),
    },
  ];
  if (card.suspended) {
    items.push({ label: translate("Reactivar"), icon: "reactivate", action: () => void setExplorerCardsSuspended([card], false) });
  } else {
    items.push({ label: translate("Suspender"), icon: "suspend", action: () => void setExplorerCardsSuspended([card], true) });
  }
  items.push({ label: translate("Eliminar tarjeta"), icon: "delete", danger: true, action: () => void deleteFlashcardsFromExplorer([card]) });
  return items;
}

document.addEventListener("pointerdown", (event) => {
  if (explorerContextMenu && !explorerContextMenu.contains(event.target as Node)) {
    hideExplorerContextMenu();
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && explorerContextMenu) hideExplorerContextMenu();
});

/** Suspende o reactiva varias tarjetas agrupando el guardado por nota. */
async function setExplorerCardsSuspended(cards: Flashcard[], suspended: boolean): Promise<void> {
  const touched = new Map<string, PageData>();
  const previousContent = new Map<BlockNode, string>();
  const previousFrontmatter = new Map<string, string[] | undefined>();
  for (const card of cards) {
    const page = vault.getPages().find((candidate) => candidate.title === card.pageTitle);
    if (!page) continue;
    const location = findNodeLocation(page.blocks, card.blockId);
    if (!location) continue;
    const node = location.parentList[location.index];
    if (!previousContent.has(node)) previousContent.set(node, node.content);
    node.content = suspended ? markSuspendedBlock(node.content) : clearSuspendedBlock(node.content);
    if (!suspended) {
      if (!previousFrontmatter.has(page.id)) previousFrontmatter.set(page.id, page.frontmatter);
      page.frontmatter = clearSuspendedFrontmatter(page.frontmatter);
    }
    touched.set(page.id, page);
  }
  if (touched.size === 0) return;
  try {
    for (const page of touched.values()) await vault.savePage(page, true);
    flashcardLoader.invalidate();
    invalidateChasquiIndex();
    renderFlashcardExplorer();
    void startFlashcardsSession();
    showToast(
      suspended
        ? translate(cards.length > 1 ? "Tarjetas suspendidas." : "Tarjeta suspendida.")
        : translate(cards.length > 1 ? "Tarjetas reactivadas." : "Tarjeta reactivada.")
    );
  } catch (error) {
    previousContent.forEach((content, node) => {
      node.content = content;
    });
    for (const page of touched.values()) {
      if (previousFrontmatter.has(page.id)) {
        page.frontmatter = previousFrontmatter.get(page.id);
      }
    }
    console.error("No se pudo cambiar la suspensión de la tarjeta:", error);
    showToast(translate("No se pudo cambiar la suspensión de la tarjeta."));
    renderFlashcardExplorer();
  }
}

/** Elimina una o varias tarjetas quitando sus marcadores, sin borrar el texto. */
async function deleteFlashcardsFromExplorer(cards: Flashcard[]): Promise<void> {
  const touched = new Map<string, PageData>();
  for (const card of cards) {
    const page = vault.getPages().find((candidate) => candidate.title === card.pageTitle);
    if (!page) continue;
    const location = findNodeLocation(page.blocks, card.blockId);
    if (!location) continue;
    const node = location.parentList[location.index];
    const next = card.cardType === "image-occlusion" && card.imageOcclusion
      ? removeImageOcclusionMarker(node.content, card.imageOcclusion)
      : isFlashcardBlockContent(node.content)
        ? removeFlashcardMarkers(node.content)
        : node.content;
    if (next === node.content) continue;
    node.content = next;
    touched.set(page.id, page);
  }
  if (touched.size === 0) {
    showToast(translate("No se pudieron quitar los marcadores de la tarjeta."));
    return;
  }
  try {
    for (const page of touched.values()) await vault.savePage(page, true);
    flashcardLoader.invalidate();
    invalidateChasquiIndex();
    runFlashcardScan({
      onDone: () => {
        if (currentView === "flashcards") renderFlashcardExplorer();
      },
    });
    showToast(
      translate(
        cards.length > 1
          ? "Tarjetas eliminadas; el contenido se conservó."
          : "Tarjeta eliminada; el contenido se conservó."
      )
    );
  } catch (error) {
    console.error("No se pudo eliminar la tarjeta:", error);
    showToast(translate("No se pudo guardar el cambio en el vault."));
  }
}

/** Cabecera de la tabla: orden por clic y asas de ancho por columna. */
function renderFlashcardExplorerHead(): void {
  flashcardExplorerHead.replaceChildren();
  for (const column of FLASHCARD_EXPLORER_COLUMNS) {
    const cell = document.createElement("div");
    cell.className = "flashcard-explorer-head-cell";
    cell.dataset.col = column.id;
    cell.setAttribute("role", "columnheader");
    const active = flashcardExplorerSort.column === column.id;
    cell.setAttribute(
      "aria-sort",
      active ? (flashcardExplorerSort.direction === "asc" ? "ascending" : "descending") : "none"
    );

    const button = document.createElement("button");
    button.type = "button";
    button.className = "flashcard-explorer-sort-button";
    button.dataset.direction = active ? flashcardExplorerSort.direction : "none";
    button.textContent = translate(column.label);
    button.addEventListener("click", () => {
      flashcardExplorerSort = {
        column: column.id,
        direction:
          flashcardExplorerSort.column === column.id && flashcardExplorerSort.direction === "asc"
            ? "desc"
            : "asc",
      };
      persistFlashcardExplorerSort();
      renderFlashcardExplorerHead();
      flashcardExplorerPage = 1;
      flashcardExplorerVirtual.scrollToTop();
      renderFlashcardExplorer();
    });

    const resizer = document.createElement("span");
    resizer.className = "flashcard-explorer-col-resizer";
    resizer.dataset.col = column.id;
    resizer.setAttribute("role", "separator");
    resizer.setAttribute("aria-orientation", "vertical");
    resizer.tabIndex = 0;
    resizer.setAttribute("aria-label", `${translate("Redimensionar columna")}: ${translate(column.label)}`);
    resizer.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      const delta = event.key === "ArrowRight" ? 10 : -10;
      setFlashcardExplorerColumnWidth(column.id, flashcardExplorerColumnWidths[column.id] + delta, true);
    });

    cell.append(button, resizer);
    flashcardExplorerHead.appendChild(cell);
  }
}

flashcardExplorerHead.addEventListener("pointerdown", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement) || !target.classList.contains("flashcard-explorer-col-resizer")) {
    return;
  }
  const id = target.dataset.col as FlashcardExplorerColumnId | undefined;
  if (!id) return;
  event.preventDefault();
  const startX = event.clientX;
  const startWidth = flashcardExplorerColumnWidths[id];
  target.setPointerCapture(event.pointerId);
  target.classList.add("is-resizing");
  document.body.classList.add("explorer-column-resizing");
  const onMove = (moveEvent: PointerEvent): void => {
    setFlashcardExplorerColumnWidth(id, startWidth + moveEvent.clientX - startX);
  };
  const finish = (): void => {
    target.classList.remove("is-resizing");
    document.body.classList.remove("explorer-column-resizing");
    target.removeEventListener("pointermove", onMove);
    target.removeEventListener("pointerup", finish);
    target.removeEventListener("pointercancel", finish);
    setFlashcardExplorerColumnWidth(id, flashcardExplorerColumnWidths[id], true);
  };
  target.addEventListener("pointermove", onMove);
  target.addEventListener("pointerup", finish);
  target.addEventListener("pointercancel", finish);
});

applyFlashcardExplorerColumnWidths();
renderFlashcardExplorerHead();

function flashcardSearchHaystack(card: Flashcard): string {
  if (card.searchText) return card.searchText;
  return normalizeDeckSearchText(
    `${card.pageTitle} ${card.question} ${card.answer}`.replace(/<[^>]*>/g, " ")
  );
}

function renderFlashcardExplorer(): void {
  if (!flashcardExplorerActive) return;

  const pages = flashcardScanPages(vault.getPages());
  const version = vault.getVersionView();
  // getCachedCards() devuelve las cartas también en estado "partial": usarlas
  // aquí sin comprobar isFresh() mostraba datos viejos tras calificar/deshacer.
  const fresh = flashcardLoader.isFresh(pages, version, flashcardPageFilter);
  const cached = fresh ? flashcardLoader.getCachedCards(pages, version, flashcardPageFilter) : null;
  const loading = flashcardLoader.isLoading();
  const willStartScan = desktopReady && !cached && !loading && !fresh && !chasquiCardsReady;
  // Cuando la cola salió del índice, el loader clásico no tiene caché: las
  // tarjetas viven en el manager y son la fuente del explorador.
  const sourceCards = chasquiCardsReady
    ? flashcardsManager.getAllCards()
    : cached ?? (loading ? flashcardLoader.getCardsForDisplay() : []);
  const searchToken = normalizeDeckSearchText(flashcardExplorerSearchText);
  const searched = searchToken
    ? sourceCards.filter((card) => flashcardSearchHaystack(card).includes(searchToken))
    : sourceCards;
  const hasFilter = flashcardFilterActive();
  const now = Date.now();
  const filtered = hasFilter
    ? searched.filter((card) => matchesFlashcardFilter(card, flashcardFilterTree, now))
    : searched;

  // Un solo comparador por render: evita ~200.000 Date.parse por cambio de
  // orden con 15.000 tarjetas.
  const ordered = [...filtered].sort(compareFlashcardExplorerCards);

  const total = ordered.length;
  const totalPages = Math.max(1, Math.ceil(total / FLASHCARD_EXPLORER_PAGE_SIZE));
  if (flashcardExplorerPage > totalPages) flashcardExplorerPage = totalPages;
  if (flashcardExplorerPage < 1) flashcardExplorerPage = 1;
  const start = (flashcardExplorerPage - 1) * FLASHCARD_EXPLORER_PAGE_SIZE;
  const pageCards = ordered.slice(start, start + FLASHCARD_EXPLORER_PAGE_SIZE);
  explorerCardsById = new Map(ordered.map((card) => [card.id, card]));
  explorerVisibleCardIds = pageCards.map((card) => card.id);
  const availableIds = new Set(explorerCardsById.keys());
  [...explorerSelectedCardIds].forEach((id) => {
    if (!availableIds.has(id)) explorerSelectedCardIds.delete(id);
  });

  const progress = loading ? flashcardLoader.getProgress() : null;
  const progressLabel = progress
    ? ` · ${Math.round((progress.scannedPages / Math.max(1, progress.totalPages)) * 100)}%`
    : "";
  if (total === 0 && (loading || willStartScan) && !searchToken && !hasFilter) {
    flashcardExplorerCount.innerText = "Preparando tarjetas…";
  } else if (searchToken || hasFilter) {
    flashcardExplorerCount.innerText =
      `${total} de ${sourceCards.length} ${sourceCards.length === 1 ? "tarjeta" : "tarjetas"}${progressLabel}`;
  } else {
    const noun = total === 1 ? "tarjeta" : "tarjetas";
    flashcardExplorerCount.innerText = `${total} ${noun}${loading ? " (cargando)" : ""}${progressLabel}`;
  }

  const emptyText = (loading || willStartScan) && total === 0
    ? "Preparando tarjetas…"
    : hasFilter
      ? "No hay tarjetas que coincidan con los filtros."
      : searchToken
        ? "No hay tarjetas que coincidan con la búsqueda."
        : "No se encontraron tarjetas en las notas del vault.";
  flashcardExplorerVirtual.setEmptyText(emptyText);
  flashcardExplorerVirtual.setItems(pageCards);
  flashcardExplorerScrollbar.update();

  if (totalPages > 1) {
    flashcardExplorerPagination.hidden = false;
    flashcardExplorerPrev.disabled = flashcardExplorerPage === 1;
    flashcardExplorerNext.disabled = flashcardExplorerPage === totalPages;
    flashcardExplorerPageInfo.textContent = `Página ${flashcardExplorerPage} de ${totalPages}`;
  } else {
    flashcardExplorerPagination.hidden = true;
  }

  // Si se abre el explorador antes de que el escaneo arranque (por ejemplo,
  // desde una restauración de vista), iniciarlo aquí sin bloquear.
  if (willStartScan) {
    runFlashcardScan({
      order: flashcardReviewOrder,
      allowedTitles: flashcardPageFilter ?? undefined,
      onDone: () => {
        if (flashcardExplorerActive) renderFlashcardExplorer();
      },
    });
  }
}

/**
 * Muestra el bullet padre como contexto de la tarjeta, con el mismo render
 * Markdown saneado que la pregunta y la respuesta.
 */
function syncCardParentContext(card: Flashcard | null): void {
  if (!cardParentContextEl) return;
  const content = card?.parentContent?.trim() || "";
  cardParentContextEl.replaceChildren();
  if (content) {
    const text = document.createElement("span");
    text.innerHTML = sanitizeHtml(content);
    cardParentContextEl.appendChild(text);
  }
  cardParentContextEl.hidden = content.length === 0;
  if (cardParentArrowEl) cardParentArrowEl.hidden = content.length === 0;
}

/** Cancela el rechequeo periódico de tarjetas vencidas. */
function clearFlashcardDueRecheck(): void {
  if (flashcardDueRecheckTimer !== null) {
    window.clearTimeout(flashcardDueRecheckTimer);
    flashcardDueRecheckTimer = null;
  }
  flashcardDueRecheckAt = null;
  flashcardDueScheduleChecked = false;
}

/**
 * Si la cola terminó pero alguna tarjeta ya venció (p. ej. un "Otra vez" con
 * paso corto), la reconstruye y vuelve a pintar. Devuelve true si hubo cambios.
 */
function refreshDueFlashcardQueue(): boolean {
  if (flashcardsManager.getAllCardsCount() === 0) return false;
  // No reañadir tarjetas mientras se recarga/re-escanea o se persiste.
  if (vaultSyncInFlight || flashcardLoading || pendingReviewSave) return false;
  if (flashcardsManager.appendDueCards(new Date(), flashcardLearnAheadMs) === 0) return false;
  updateFlashcardUI();
  return true;
}

/**
 * Programa una sola comprobación para el vencimiento más cercano. Los pasos
 * cortos vuelven a entrar puntualmente, sin recorrer toda la colección cada
 * 30 segundos mientras se espera.
 */
function scheduleFlashcardDueRecheck(dueAtHint?: number): void {
  if (currentView !== "flashcards" || flashcardExplorerActive || flashcardLoading) return;
  // No programar antes de persistir (`pendingReviewSave`); `.finally` limpia y reprograma.
  if (pendingReviewSave) return;
  if (dueAtHint !== undefined) {
    if (
      flashcardDueRecheckTimer !== null &&
      flashcardDueRecheckAt !== null &&
      flashcardDueRecheckAt <= dueAtHint
    ) return;
    clearFlashcardDueRecheck();
    flashcardDueRecheckAt = dueAtHint;
  } else {
    if (flashcardDueRecheckTimer !== null || flashcardDueScheduleChecked) return;
    flashcardDueScheduleChecked = true;
    const nextDueMs = flashcardsManager.getNextDueMs(Date.now(), flashcardLearnAheadMs);
    if (nextDueMs === null) return;
    flashcardDueRecheckAt = nextDueMs;
  }
  const dueAt = flashcardDueRecheckAt;
  if (dueAt === null) return;
  const delay = Math.min(2_147_483_647, Math.max(0, dueAt - flashcardLearnAheadMs - Date.now()));
  flashcardDueRecheckTimer = window.setTimeout(() => {
    flashcardDueRecheckTimer = null;
    flashcardDueRecheckAt = null;
    flashcardDueScheduleChecked = false;
    if (currentView !== "flashcards" || flashcardLoading || flashcardExplorerActive) return;
    if (vaultSyncInFlight) return;
    if (refreshDueFlashcardQueue()) return;
    scheduleFlashcardDueRecheck();
  }, delay);
}

function updateFlashcardUI() {
  updateReviewHistoryButtons();
  if (btnEditFlashcard) btnEditFlashcard.hidden = true;
  if (flashcardLoading) return;
  flashcardLoadingPlaceholderShown = false;
  const card = flashcardsManager.getCurrentCard();
  if (card) flashcardsManager.materializeCard(card);
  // updateFlashcardUI siempre deja la respuesta oculta hasta pulsar "Mostrar".
  syncClozeRevealLayout(card, false);

  if (!card) {
    if (
      !vaultSyncInFlight && !flashcardLoading &&
      flashcardDueRecheckTimer === null &&
      !flashcardDueScheduleChecked &&
      refreshDueFlashcardQueue()
    ) return; // `refreshDueFlashcardQueue` pasa `flashcardLearnAheadMs`.
    scheduleFlashcardDueRecheck();
    renderCardProgress(`0`, flashcardsManager.getUniqueCardCount(), flashcardsManager.getUniqueCardCount());
    cardTypePill.innerText = "FSRS";
    cardSourceEl.innerText = "🎉 ¡Completado!";
    cardFsrsBadge.innerText = "";
    syncCardParentContext(null);
    cardQuestionEl.innerText = "¡Has completado todas las tarjetas pendientes con FSRS-7!";
    cardAnswerEl.classList.remove("visible");
    btnShowAnswer.style.display = "inline-block";
    btnShowAnswer.innerText = "Reiniciar Sesión";
    btnShowAnswer.onclick = () => {
      flashcardsManager.restart();
      btnShowAnswer.innerText = "Mostrar Respuesta (Espacio)";
      btnShowAnswer.onclick = handleRevealAnswer;
      updateFlashcardUI();
    };
    fsrsActions.classList.remove("visible");
    return;
  }

  scheduleFlashcardDueRecheck();
  // Pending count; no `reviewCards.length` inflado por re-entradas.
  renderCardProgress(
    `${flashcardsManager.getPendingCount()}`,
    flashcardsManager.getReviewedEntryCount(),
    flashcardsManager.getUniqueCardCount()
  );
  cardTypePill.innerText = card.cardType === "image-occlusion"
    ? "IMAGEN"
    : card.cardType === "cloze"
      ? "CLOZE"
      : "BÁSICA";
  cardSourceEl.textContent = card.pageTitle;
  cardFsrsBadge.innerText = `S: ${card.fsrs.stability}d • D: ${card.fsrs.difficulty} • Reps: ${card.fsrs.reps}`;
  if (cardLeechPill) {
    cardLeechPill.hidden = !card.leeched;
    cardLeechPill.textContent = translate("Sanguijuela");
    cardLeechPill.title = translate("Tarjeta marcada como sanguijuela; reactívala para quitar la marca");
  }
  if (cardSuspendedPill) {
    cardSuspendedPill.hidden = !card.suspended;
    cardSuspendedPill.textContent = translate("Suspendida");
    cardSuspendedPill.title = translate("Tarjeta suspendida: no entra en la cola hasta reactivarla");
  }
  if (btnEditFlashcard) {
    const label = card.cardType === "image-occlusion" ? "Editar oclusión" : "Editar tarjeta";
    btnEditFlashcard.hidden = false;
    btnEditFlashcard.title = translate(label);
    btnEditFlashcard.setAttribute("aria-label", translate(label));
  }
  syncCardParentContext(card);

  cardQuestionEl.replaceChildren();
  cardAnswerEl.replaceChildren();
  cardAnswerEl.style.display = "";
  if (card.cardType === "image-occlusion") {
    const preview = createImageOcclusionPreview(card, false);
    cardQuestionEl.appendChild(preview);
    cardAnswerEl.textContent = card.answer || "";
  } else {
    cardQuestionEl.innerHTML = sanitizeHtml(card.question);
    cardAnswerEl.innerHTML = sanitizeHtml(card.answer);
    hydrateCardImages(cardQuestionEl);
    hydrateCardImages(cardAnswerEl);
  }
  cardAnswerEl.classList.remove("visible");

  const previews = flashcardsManager.getRatingPreviews();
  if (previews) {
    intAgain.innerText = previews[1].intervalText;
    intHard.innerText = previews[2].intervalText;
    intGood.innerText = previews[3].intervalText;
    intEasy.innerText = previews[4].intervalText;
  }

  btnShowAnswer.style.display = "inline-block";
  btnShowAnswer.innerText = "Mostrar Respuesta (Espacio)";
  btnShowAnswer.onclick = handleRevealAnswer;
  fsrsActions.classList.remove("visible");
}

onLanguageChange(() => {
  renderSidebar();
  renderFlashcardRecalcControls();
  syncCustomSelect(pomodoroFocusSaveModeInput);
  updatePdfEditorSplitButton();
  if (currentView === "flashcards") {
    renderFlashcardExplorer();
    updateFlashcardUI();
  } else if (currentView === "journals") {
    renderJournalsView();
  } else if (currentView === "bibliography") {
    bibliographyView.onActivate();
  }
  if (graphPreviewPageTitle) {
    const page = vault.getPageByTitle(graphPreviewPageTitle);
    if (page) renderGraphPreviewContent(page);
  }
});

function handleRevealAnswer() {
  if (flashcardLoading) return;
  flashcardsManager.reveal();
  const card = flashcardsManager.getCurrentCard();
  cardQuestionEl.classList.remove("image-occlusion-active");
  if (card?.cardType === "image-occlusion") {
    const preview = cardQuestionEl.querySelector(".flashcard-image-preview") as HTMLDivElement;
    const layer = preview?.querySelector(".flashcard-image-mask-layer") as HTMLDivElement;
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
      true
    );
    // «Ocultar uno» destapa todo al responder; «ocultar todos, pedir uno»
    // destapa solo el grupo preguntado y deja las demás zonas ocultas.
    layer?.replaceChildren();
    if (layer && visibleMasks.length > 0) {
      appendOcclusionMasks(
        layer,
        visibleMasks,
        preview.querySelector("img") ?? undefined,
        "image-occlusion-mask",
        undefined,
        true
      );
    }
  }
  syncClozeRevealLayout(card, true);
  cardAnswerEl.classList.add("visible");
  btnShowAnswer.style.display = "none";
  fsrsActions.classList.add("visible");
}

btnShowAnswer.addEventListener("click", handleRevealAnswer);

flashcardReviewUndo.addEventListener("click", () => {
  void undoLastReview();
});
flashcardReviewRedo.addEventListener("click", () => {
  void redoLastReview();
});
flashcardSyncButton.addEventListener("click", () => {
  void synchronizeVaultFromDisk({ notify: true, force: true });
});

document.querySelectorAll<HTMLButtonElement>(".btn-fsrs").forEach((btn) => {
  btn.addEventListener("click", () => {
    const rating = parseInt(btn.dataset.rating || "3", 10) as FSRSRating;
    const rect = btn.getBoundingClientRect();
    applyFSRSRating(rating, true, {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    });
  });
});

const celebrationCanvas = document.getElementById("celebration-canvas") as HTMLCanvasElement | null;
let celebrationFrame: number | null = null;

/**
 * Recompensa breve al calificar "Fácil". Es puramente decorativa: no toca el
 * DOM de la tarjeta ni bloquea la siguiente, y se cancela si se vuelve a
 * lanzar (T4).
 */
function launchEasyCelebration(origin?: { x: number; y: number }): void {
  const canvas = celebrationCanvas;
  if (!canvas) return;
  const reduced =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduced) return;

  const context = canvas.getContext("2d");
  if (!context) return;

  if (celebrationFrame !== null) {
    window.cancelAnimationFrame(celebrationFrame);
    celebrationFrame = null;
  }

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = window.innerWidth;
  const height = window.innerHeight;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  context.setTransform(dpr, 0, 0, dpr, 0, 0);
  context.clearRect(0, 0, width, height);
  canvas.classList.add("is-active");

  const accent =
    getComputedStyle(document.documentElement).getPropertyValue("--ls-accent").trim() ||
    "#3b82f6";
  const colors = [accent, "#ffffff", "#facc15"];
  const startX = origin?.x ?? width / 2;
  const startY = origin?.y ?? height / 2;
  const duration = 820;
  const particles = Array.from({ length: 26 }, () => {
    const angle = Math.random() * Math.PI * 2;
    const speed = 2.2 + Math.random() * 3.4;
    return {
      x: startX,
      y: startY,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 1.4,
      size: 2 + Math.random() * 2.6,
      color: colors[Math.floor(Math.random() * colors.length)],
      rotation: Math.random() * Math.PI,
      spin: (Math.random() - 0.5) * 0.28,
    };
  });

  const started = performance.now();
  const draw = (now: number): void => {
    const elapsed = now - started;
    const progress = Math.min(1, elapsed / duration);
    context.clearRect(0, 0, width, height);
    const fade = 1 - progress;
    context.globalAlpha = Math.max(0, fade);
    particles.forEach((particle) => {
      particle.x += particle.vx;
      particle.y += particle.vy;
      particle.vy += 0.12;
      particle.vx *= 0.99;
      particle.rotation += particle.spin;
      context.save();
      context.translate(particle.x, particle.y);
      context.rotate(particle.rotation);
      context.fillStyle = particle.color;
      context.fillRect(-particle.size / 2, -particle.size / 2, particle.size, particle.size * 1.7);
      context.restore();
    });
    context.globalAlpha = 1;

    if (progress < 1) {
      celebrationFrame = window.requestAnimationFrame(draw);
    } else {
      celebrationFrame = null;
      context.clearRect(0, 0, width, height);
      canvas.classList.remove("is-active");
    }
  };
  celebrationFrame = window.requestAnimationFrame(draw);
}

/** Cadena de guardado del repaso en curso; se espera antes de cambiar de bóveda. */
let pendingReviewSave: Promise<void> | null = null;

function applyFSRSRating(
  rating: FSRSRating,
  persist = true,
  celebrationOrigin?: { x: number; y: number }
) {
  // La vista se está reemplazando con cambios de otro dispositivo: calificar
  // ahora guardaría la página antigua sobre la versión recién leída.
  if (vaultSyncInFlight || isVaultSwitching || reviewHistoryActionInFlight || flashcardLoading) return;
  const card = flashcardsManager.getCurrentCard();
  if (!card) return;
  // Solo se acepta una calificación después de haber revelado la respuesta.
  // Evita que una tecla o botón accidental salte a la siguiente tarjeta.
  if (!flashcardsManager.isRevealed()) return;

  const result = flashcardsManager.rate(rating, persist);
  if (result) {
    // No `scheduleFlashcardDueRecheck` hasta `savePage` + `reviewProgress.record`.
    // Las stats anónimas y el ring los escribe `record()` de forma atómica; si
    // falla, revierte sus archivos y aquí se restaura la nota.
    const target = findReviewCardBlock(card);
    if (target) {
      const { page, block } = target;
      const previousContent = block.content;
      const before = FlashcardsManager.readScheduleSnapshot(previousContent);
      block.content = FlashcardsManager.updateBlockFSRS(
        previousContent,
        result.fsrs,
        result.intervalDays,
        result.easeFactor
      );
      const after = FlashcardsManager.readScheduleSnapshot(block.content);
      let shouldScheduleDueAfterPersist = false;
      const saveChain = vault
        .savePage(page, true)
        .then(() =>
          reviewProgress.record({
            pageId: page.id,
            blockId: card.blockId,
            cardId: card.id,
            cardFingerprint: FlashcardsManager.cardFingerprint(previousContent, card.cardType),
            at: result.fsrs.lastReviewDate,
            rating,
            before,
            after,
          })
        )
        .then(async () => {
          shouldScheduleDueAfterPersist = persist && result.card.dueMs !== undefined;
          if (rating === 4 && persist) launchEasyCelebration(celebrationOrigin);
          updateReviewHistoryButtons();
          renderFlashcardHeatmap();
          renderFocusStatistics();
          // Sanguijuela: al llegar al umbral se marca la nota y sale de la cola.
          // Va con su try/catch para no revertir un repaso ya guardado.
          if (
            persist &&
            isLeechLapses(result.fsrs.lapses, deckLeechThreshold(activeFlashcardDeck())) &&
            !isLeechPage(page)
          ) {
            page.frontmatter = markLeechFrontmatter(page.frontmatter);
            if (deckLeechAction(activeFlashcardDeck()) === "suspend") {
              page.frontmatter = markSuspendedFrontmatter(page.frontmatter);
            }
            try {
              await vault.savePage(page, true);
              flashcardLoader.invalidate();
              showToast(
                translate(
                  "Sanguijuela: la tarjeta falló muchas veces. Se marcó con leech: true; puedes reactivarla desde el explorador."
                )
              );
            } catch (leechError: unknown) {
              console.error("No se pudo marcar la sanguijuela en la nota:", leechError);
            }
          }
        })
        .catch(async (error: unknown) => {
          // Sin diario no hay deshacer posible: devuelve la tarjeta a su
          // programación anterior **y vuelve a guardar la nota**, que ya había
          // sido escrita por el primer savePage.
          block.content = previousContent;
          flashcardsManager.updateCardInSession(card.id, previousContent, card.id, true);
          clearFlashcardDueRecheck();
          updateFlashcardUI();
          try {
            await vault.savePage(page, true);
          } catch (rollbackError: unknown) {
            console.error("No se pudo deshacer el repaso en la nota:", rollbackError);
            showToast(translate("No se pudo guardar el repaso. Revisa los permisos de la bóveda."));
          }
          console.error("No se pudo guardar el repaso en .sinnotas/progress/review-*.txt:", error);
          showToast(translate("No se pudo guardar el repaso. Revisa los permisos de la bóveda."));
        });
      pendingReviewSave = saveChain;
      void saveChain.finally(() => {
        if (pendingReviewSave === saveChain) pendingReviewSave = null;
        // `scheduleFlashcardDueRecheck` DESPUÉS savePage + reviewProgress.record.
        if (shouldScheduleDueAfterPersist && result.card.dueMs !== undefined) {
          scheduleFlashcardDueRecheck(result.card.dueMs);
        }
      });
    }
  }

  updateFlashcardUI();
  if (settingsOverlay.isConnected
    && document.querySelector<HTMLButtonElement>("[data-settings-tab].active")?.dataset.settingsTab === "focus"
    && !document.querySelector<HTMLElement>('[data-focus-settings-content="statistics"]')?.hidden) {
    renderFocusStatistics();
  }
}

/**
 * Encuentra la nota de una tarjeta usando el `page.id` incrustado en su id
 * (`fc-<tipo>-<page.id>-<b-N>`) antes que el título, que puede estar repetido.
 * También valida la huella del bloque para no escribir en otra tarjeta si el
 * `b-N` se reasignó al recargar la nota.
 */
function findReviewCardBlock(
  card: Flashcard
): { page: PageData; block: BlockNode } | null {
  return findReviewCardTarget(card, vault.getPages(), {
    findPageByTitle: (title) => vault.getPageByTitle(title),
  });
}

/**
 * Localiza la tarjeta de un repaso del diario.
 *
 * Los ids de bloque (`b-N`) se asignan por índice al parsear cada nota
 * (`src-tauri/src/lib.rs`), así que cambian al insertar o borrar un bullet.
 * Confiar solo en `blockId` puede aplicar la programación de un repaso a otra
 * tarjeta. Por eso se valida la instantánea esperada y, si el bloque ya no
 * coincide, se busca por la huella estable de la tarjeta en toda la bóveda.
 */
function locateReviewBlock(
  event: ReviewProgressEvent,
  expected: CardScheduleSnapshot = event.after
): { page: PageData; block: BlockNode } | null {
  return locateReviewBlockShared(event, vault.getPages(), {
    findPageByTitle: (title) => vault.getPageByTitle(title),
    expected,
  });
}

/**
 * Aplica el estado anterior (deshacer) o posterior (rehacer) de un repaso.
 * Solo actúa si la programación actual coincide con el estado esperado: si
 * otro equipo repasó la misma tarjeta después, no se pisa ese cambio.
 */
async function applyReviewSnapshot(
  event: ReviewProgressEvent,
  direction: "undo" | "redo"
): Promise<boolean> {
  const expected = direction === "undo" ? event.after : event.before;
  const next = direction === "undo" ? event.before : event.after;
  const target = locateReviewBlock(event, expected);
  if (!target) {
    showToast(translate("No se encontró la tarjeta del último repaso."));
    return false;
  }
  const current = FlashcardsManager.readScheduleSnapshot(target.block.content);
  if (!FlashcardsManager.scheduleSnapshotsEqual(current, expected)) {
    showToast(
      translate(
        "La tarjeta cambió en otro dispositivo o nota; no se puede aplicar ese repaso."
      )
    );
    return false;
  }

  const previousContent = target.block.content;
  target.block.content = FlashcardsManager.applyScheduleSnapshot(target.block.content, next);
  documentHistory.beginRestore();
  try {
    await vault.savePage(target.page, true);
    documentHistory.markApplied(target.page.id, target.page.blocks, target.page.title);
    return true;
  } catch (error) {
    target.block.content = previousContent;
    console.error("No se pudo guardar el cambio de repaso:", error);
    showToast(translate("No se pudo guardar el cambio de repaso."));
    return false;
  } finally {
    documentHistory.endRestore();
  }
}

/**
 * F5.2/F5.4: las stats ya las movió `commitUndo`/`commitRedo` en el store;
 * solo se repinta, sin puntos ni contadores locales duplicados.
 */
function refreshReviewStatsViews(): void {
  renderFlashcardHeatmap();
  if (settingsOverlay.isConnected
    && document.querySelector<HTMLButtonElement>("[data-settings-tab].active")?.dataset.settingsTab === "focus"
    && !document.querySelector<HTMLElement>('[data-focus-settings-content="statistics"]')?.hidden) {
    renderFocusStatistics();
  }
}

/**
 * Refresca la cola de repaso tras deshacer o rehacer un repaso.
 *
 * El guard por vista es imprescindible: el gamepad puede invocar deshacer o
 * rehacer desde otras vistas, donde la sesión de flashcards no está activa.
 * El nombre de la función lo explicita, sin restringir el resto del flujo.
 *
 * - Deshacer: la sesión vuelve a la tarjeta del repaso deshecho, con la
 *   respuesta oculta y lista para puntuarse de nuevo; deshacer varias veces
 *   retrocede tarjeta a tarjeta. Se pasa `event.cardId` como tarjeta activa
 *   para que quede como actual tras reconstruir la cola.
 * - Rehacer: el repaso se vuelve a aplicar y la sesión avanza a la tarjeta
 *   siguiente de la cola. `getNextCardId` se calcula ANTES de refrescar porque
 *   `refreshCardSchedule` reconstruye la cola y muda los índices.
 *
 * En ambos casos la respuesta queda oculta (revealed false) y no se abre el
 * editor. Si el refresco falla, se reinicia la sesión (fallback previo).
 */
function refreshFlashcardsAfterReviewChange(
  event: ReviewProgressEvent,
  direction: "undo" | "redo"
): void {
  if (currentView !== "flashcards") return;
  const expected = direction === "undo" ? event.after : event.before;
  const target = locateReviewBlock(event, expected);
  if (!target) {
    startFlashcardsSession();
    return;
  }

  // `event.cardId` contiene un `b-N` que puede haber cambiado; se recalcula
  // conservando el prefijo de tipo y el índice de oclusión.
  const currentCardId = reviewCardIdForBlock(event.cardId, event.blockId, target.block.id);
  const nextId = direction === "redo" ? flashcardsManager.getNextCardId(currentCardId) : null;
  const activeCardId = direction === "undo" ? currentCardId : (nextId ?? currentCardId);

  // No se reconstruye la cola: la sesión conserva sus tarjetas y su orden.
  const refreshed = flashcardsManager.updateCardInSession(
    currentCardId,
    target.block.content,
    activeCardId,
    false
  );
  if (!refreshed) startFlashcardsSession();
  clearFlashcardDueRecheck();
  updateFlashcardUI();
  renderFlashcardExplorer();
}

async function undoLastReview(): Promise<void> {
  if (vaultSyncInFlight || isVaultSwitching || reviewHistoryActionInFlight) return;
  reviewHistoryActionInFlight = true;
  updateReviewHistoryButtons();
  try {
    const event = reviewProgress.takeUndo(reviewProgress.getDeviceId());
    if (!event) {
      showToast(translate("No hay ningún repaso reciente que deshacer."));
      return;
    }

    let transitioned: boolean;
    try {
      transitioned = await persistReviewSnapshotTransition(
        () => applyReviewSnapshot(event, "undo"),
        () => reviewProgress.commitUndo(event),
        () => applyReviewSnapshot(event, "redo")
      );
    } catch (error) {
      console.error("No se pudo guardar el diario al deshacer el repaso:", error);
      showToast(translate("No se pudo guardar el historial de repasos."));
      return;
    }
    if (!transitioned) {
      reviewProgress.restoreUndo(event);
      return;
    }

    refreshReviewStatsViews();
    refreshFlashcardsAfterReviewChange(event, "undo");
    showToast(translate("Último repaso deshecho."));
  } finally {
    reviewHistoryActionInFlight = false;
    updateReviewHistoryButtons();
  }
}

async function redoLastReview(): Promise<void> {
  if (vaultSyncInFlight || isVaultSwitching || reviewHistoryActionInFlight) return;
  reviewHistoryActionInFlight = true;
  updateReviewHistoryButtons();
  try {
    const event = reviewProgress.takeRedo(reviewProgress.getDeviceId());
    if (!event) {
      showToast(translate("No hay ningún repaso que rehacer."));
      return;
    }

    let transitioned: boolean;
    try {
      transitioned = await persistReviewSnapshotTransition(
        () => applyReviewSnapshot(event, "redo"),
        () => reviewProgress.commitRedo(event),
        () => applyReviewSnapshot(event, "undo")
      );
    } catch (error) {
      console.error("No se pudo guardar el diario al rehacer el repaso:", error);
      showToast(translate("No se pudo guardar el historial de repasos."));
      return;
    }
    if (!transitioned) {
      reviewProgress.restoreRedo(event);
      return;
    }

    refreshReviewStatsViews();
    refreshFlashcardsAfterReviewChange(event, "redo");
    showToast(translate("Repaso rehecho."));
  } finally {
    reviewHistoryActionInFlight = false;
    updateReviewHistoryButtons();
  }
}

function updateReviewHistoryButtons(): void {
  const inFlashcards = currentView === "flashcards";
  const blocked = !inFlashcards || reviewHistoryActionInFlight || vaultSyncInFlight;
  if (flashcardReviewUndo) flashcardReviewUndo.disabled = blocked || !reviewProgress.canUndo(reviewProgress.getDeviceId());
  if (flashcardReviewRedo) flashcardReviewRedo.disabled = blocked || !reviewProgress.canRedo(reviewProgress.getDeviceId());
}

/* ==================== GRAPH VIEW ==================== */
function formatGraphPreviewText(text: string): string {
  return text
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_match: string, target: string, alias?: string) => alias || target)
    .replace(/\{\{(?:c\d+::|cloze\s+)?(.*?)\}\}/gi, "$1")
    .replace(/\*\*(.*?)\*\*|__(.*?)__/g, "$1$2")
    .replace(/\*(.*?)\*|_(.*?)_/g, "$1$2")
    .replace(/~~(.*?)~~|==(.*?)==/g, "$1$2")
    .replace(/`([^`]+)`/g, "$1")
    .trim();
}

function renderGraphPreviewContent(page: PageData): void {
  graphPreviewKickerEl.textContent = page.isJournal ? translate("Diario") : translate("Página");
  graphPreviewTitleEl.textContent = page.title;
  graphPreviewBodyEl.replaceChildren();

  const appendBlock = (block: BlockNode, depth: number): void => {
    const rawText = block.type === "image"
      ? block.imageAlt || translate("Imagen")
      : getVisibleBlockContent(block.content);
    const text = formatGraphPreviewText(rawText);

    if (text) {
      const line = document.createElement("div");
      line.className = "graph-preview-block";
      line.style.setProperty("--graph-preview-depth", String(Math.min(depth, 8)));

      const marker = document.createElement("span");
      marker.className = "graph-preview-marker";
      marker.textContent = block.type === "image" ? "▣" : "•";

      const content = document.createElement("span");
      content.className = "graph-preview-text";
      content.textContent = text;

      line.append(marker, content);
      graphPreviewBodyEl.appendChild(line);
    }

    block.children.forEach((child) => appendBlock(child, depth + 1));
  };

  page.blocks.forEach((block) => appendBlock(block, 0));

  if (!graphPreviewBodyEl.childElementCount) {
    const empty = document.createElement("p");
    empty.className = "graph-preview-empty";
    empty.textContent = translate("Esta nota no tiene contenido.");
    graphPreviewBodyEl.appendChild(empty);
  }
}

function closeGraphPreview(): void {
  if (graphPreviewTransitionTimer !== null) {
    window.clearTimeout(graphPreviewTransitionTimer);
    graphPreviewTransitionTimer = null;
  }
  graphPreviewEl.classList.remove("is-open", "is-switching");
  graphPreviewEl.setAttribute("aria-hidden", "true");
  graphPreviewPageTitle = null;
  graphView?.selectNode(null);
}

function showGraphPreview(pageTitle: string): void {
  const page = vault.getPageByTitle(pageTitle);
  if (!page) return;

  // FASE 4-D: con el boot de metadatos (4-E) la nota puede estar descargada;
  // rehidrata en segundo plano y re-pinta el detalle cuando llegue.
  if (page.blocksLoaded === false && isTauri()) {
    void vault.ensurePageLoaded(page).then(() => {
      if (graphPreviewPageTitle !== page.title) return;
      const hydrated = vault.getPageByTitle(page.title);
      if (hydrated?.blocks?.length) renderGraphPreviewContent(hydrated);
    });
  }

  if (graphPreviewPageTitle === page.title && graphPreviewEl.classList.contains("is-open")) {
    closeGraphPreview();
    return;
  }

  if (graphPreviewTransitionTimer !== null) {
    window.clearTimeout(graphPreviewTransitionTimer);
    graphPreviewTransitionTimer = null;
  }

  const wasOpen = graphPreviewEl.classList.contains("is-open");
  graphPreviewPageTitle = page.title;
  graphView?.selectNode(page.title);
  graphPreviewEl.setAttribute("aria-hidden", "false");

  // Renderizar siempre el contenido de la nota seleccionada de inmediato. Si
  // se retrasaba, los clics rápidos entre nodos dejaban durante un instante el
  // título/cuerpo de la nota anterior (o incluso uno ya descartado).
  renderGraphPreviewContent(page);

  if (wasOpen) {
    graphPreviewEl.classList.add("is-switching");
    // Dos frames: uno para aplicar opacity 0 y otro para animar la entrada.
    requestAnimationFrame(() => {
      requestAnimationFrame(() => graphPreviewEl.classList.remove("is-switching"));
    });
    return;
  }

  void graphPreviewEl.offsetWidth;
  graphPreviewEl.classList.add("is-open");
}

graphPreviewCloseButton.addEventListener("click", closeGraphPreview);
graphPreviewOpenButton.addEventListener("click", () => {
  if (!graphPreviewPageTitle) return;
  const title = graphPreviewPageTitle;
  closeGraphPreview();
  loadPage(title);
});
document.addEventListener("keydown", (event) => {
  if (matchesShortcut(event, "escape") && graphPreviewEl.classList.contains("is-open")) {
    closeGraphPreview();
  }
});

/** Identifica la reconstrucción del grafo en curso: solo la última pinta. */
let graphEdgesRun = 0;

interface GraphLinksEntry {
  path: string;
  title: string;
  targets: string[];
}

/**
 * Pide la adyacencia al backend. Devuelve null cuando no hay backend con
 * caché activa (web, o bóveda SAF sin caché): el grafo cae entonces al
 * recuento JS de siempre.
 */
async function buildGraphEdges(): Promise<Map<string, string[]> | null> {
  if (!isTauri()) return null;
  try {
    const entries = await invoke<GraphLinksEntry[]>("graph_links");
    const adjacency = new Map<string, string[]>();
    entries.forEach((entry) => adjacency.set(entry.title, entry.targets));
    return adjacency;
  } catch (error) {
    console.debug("graph_links no disponible; recuento JS del grafo:", error);
    return null;
  }
}

async function applyGraphPages(): Promise<void> {
  if (!graphView) return;
  const run = ++graphEdgesRun;
  const edges = await buildGraphEdges();
  // El backend puede responder tarde: si mientras tanto se lanzó otra
  // reconstrucción, esta ya está obsoleta.
  if (run !== graphEdgesRun || !graphView) return;

  const allPages = vault.getPages();
  if (graphNeighborhoodOrigin) {
    const connected = connectedPageTitles(
      allPages,
      graphNeighborhoodOrigin,
      1,
      edges ?? undefined
    );
    graphView.updateData(
      allPages.filter((page) => connected.has(page.title)),
      edges ?? undefined
    );
    graphView.selectNode(graphNeighborhoodOrigin);
    graphView.centerOn(graphNeighborhoodOrigin);
  } else {
    graphView.updateData(allPages, edges ?? undefined);
  }
  graphRenderedNeighborhood = graphNeighborhoodOrigin;
  graphDataVersion = vault.getMutationVersion();
  // Captura de epochs por nota: el contenido de una nota ya no mueve la
  // versión estructural, así que la frescura del grafo se comprueba contra
  // esta captura (renderGraphView usa collectPageChanges).
  graphEpochs = vault.capturePageVersions();
  if (btnGraphShowAll) {
    btnGraphShowAll.hidden = graphNeighborhoodOrigin === null;
    if (graphNeighborhoodLabel) {
      graphNeighborhoodLabel.textContent = graphNeighborhoodOrigin
        ? `${translate("Vecindad")}: ${graphNeighborhoodOrigin}`
        : translate("Ver todo el grafo");
    }
  }
}

function clearGraphNeighborhood(): void {
  graphNeighborhoodOrigin = null;
  if (currentView === "graph") {
    renderGraphView();
    graphView?.resetView();
  }
}

function renderGraphView() {
  if (!graphView) {
    graphView = new GraphView("graph-canvas", (targetTitle: string) => {
      showGraphPreview(targetTitle);
    });
    (window as any).__graphClickBackground = () => closeGraphPreview();
  }
  graphView.resize();
  graphView.notifyVisible();
  // Repintar solo cuando la bóveda cambió (estructural: reemplazo/borrado/
  // renombrado/delta; o contenido: epoch de alguna nota) o cuando se entra/
  // sale de la vecindad. Volver a la pestaña del grafo ya no reconstruye
  // nodos, enlaces y lotes de revelado desde cero (con vaults grandes eso
  // congelaba la interfaz un instante en cada visita).
  const structural = vault.getMutationVersion();
  const contentChanged =
    graphEpochs === null || vault.collectPageChanges(graphEpochs).length > 0;
  if (
    structural !== graphDataVersion ||
    contentChanged ||
    graphRenderedNeighborhood !== graphNeighborhoodOrigin
  ) {
    applyGraphPages();
  }
  syncGraphSettingsUiIfPanelOpen();
}

btnGraphShowAll?.addEventListener("click", clearGraphNeighborhood);





/* ==================== SIDEBAR & OMNIBAR (SMART SEARCH) ==================== */
/* ==================== BARRA LATERAL: FIJADAS Y RECIENTES ==================== */

/** Iconos de módulo: solo los usados por la lista lateral (los del omnibar son suyos). */
const SIDEBAR_JOURNAL_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="17" rx="2"></rect><path d="M16 2v4M8 2v4M3 9h18"></path><path d="M8 13h3M8 17h6"></path></svg>';
const SIDEBAR_PAGE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><path d="M14 2v6h6M8 13h8M8 17h8"></path></svg>';

/** Máximo de notas en Recientes: las 20 aperturas más recientes. */
const RECENT_PAGES_LIMIT = 20;
const SIDEBAR_PANEL_STORAGE_KEY = "sinnotas-sidebar-panel";
type SidebarPanel = "recent" | "pinned" | "search";
const storedSidebarPanel = localStorage.getItem(SIDEBAR_PANEL_STORAGE_KEY);
let sidebarPanel: SidebarPanel =
  storedSidebarPanel === "pinned" || storedSidebarPanel === "index"
    ? "pinned"
    : storedSidebarPanel === "search"
      ? "search"
      : "recent";

/**
 * Rutas de las últimas notas abiertas (la más reciente primero). Se guardar
 * por vault (clave `sinnotas-recent-pages:<vaultPathKey>`) y se resuelven
 * por ruta, así que sobreviven al reinicio y no dependen de ids efímeros.
 */
let recentPagePaths: string[] = [];

function recentPagesStorageKey(): string {
  return `sinnotas-recent-pages:${vaultPathKey(vault.getActiveRootPath() ?? "local")}`;
}

/** Lee la lista de recientes del vault activo; JSON dañado → lista vacía. */
function loadRecentPages(): void {
  try {
    const raw = localStorage.getItem(recentPagesStorageKey());
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (!Array.isArray(parsed)) {
      recentPagePaths = [];
      return;
    }
    recentPagePaths = parsed
      .filter((path): path is string => typeof path === "string")
      .slice(0, RECENT_PAGES_LIMIT);
  } catch {
    recentPagePaths = [];
  }
}

function saveRecentPages(): void {
  try {
    localStorage.setItem(
      recentPagesStorageKey(),
      JSON.stringify(recentPagePaths.slice(0, RECENT_PAGES_LIMIT))
    );
  } catch {
    // Almacenamiento lleno o bloqueado: la lista sigue activa en memoria.
  }
}

/**
 * Registra la apertura de una nota (la más reciente va primero). Ignora las
 * páginas ajenas al vault activo (por id) para que un toque durante una
 * transición de bóveda no contamine la lista de la bóveda nueva.
 */
function touchRecentPage(page: PageData): void {
  if (!page.path) return;
  if (!vault.getPages().some((candidate) => candidate.id === page.id)) return;
  recentPagePaths = [
    page.path,
    ...recentPagePaths.filter((path) => path !== page.path),
  ].slice(0, RECENT_PAGES_LIMIT);
  saveRecentPages();
}

/** Mantiene Recientes al renombrar una nota, conservando su posición. */
function replaceRecentPath(oldPath: string, newPath: string): void {
  const index = recentPagePaths.indexOf(oldPath);
  if (index < 0 || !newPath) return;
  recentPagePaths[index] = newPath;
  // Evita duplicados si el nuevo título coincide con otro ya en la lista.
  recentPagePaths = recentPagePaths.filter(
    (path, position) => position === index || path !== newPath
  );
  saveRecentPages();
}

/** Construye el elemento de la lista lateral sin engancharlo a ningún padre. */
function buildSidebarItem(page: PageData): HTMLElement {
  const item = document.createElement("div");
  item.className = `nav-item vault-tree-page ${currentView === "editor" && page.id === currentPage.id ? "active" : ""
    }${page.pinned ? " sidebar-pinned" : ""}`;
  const pageLabel = pageDisplayTitle(page);
  const icon = document.createElement("span");
  icon.className = "vault-tree-page-icon";
  icon.innerHTML = page.isJournal ? SIDEBAR_JOURNAL_ICON : SIDEBAR_PAGE_ICON;
  const label = document.createElement("span");
  label.className = "vault-tree-page-label";
  label.title = pageLabel;
  label.textContent = pageLabel;
  item.append(icon, label);

  item.addEventListener("click", () => {
    openPage(page);
  });

  // Right Click Context Menu on Sidebar Page
  item.addEventListener("contextmenu", (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    showSidebarContextMenu(e.clientX, e.clientY, page.id, page.title);
  });

  return item;
}

function renderSidebar() {
  const scrollTop = sidebarPagesList.scrollTop;
  activeVaultName.innerText = vault.getActiveVaultName();
  const tabs: Array<[HTMLButtonElement, SidebarPanel]> = [
    [sidebarRecentTab, "recent"],
    [sidebarPinnedTab, "pinned"],
    [sidebarSearchTab, "search"],
  ];
  for (const [tab, panel] of tabs) {
    tab.classList.toggle("active", sidebarPanel === panel);
    tab.setAttribute("aria-pressed", String(sidebarPanel === panel));
  }
  const isSearch = sidebarPanel === "search";
  const panelLabel = document.getElementById("sidebar-panel-label");
  if (panelLabel) {
    panelLabel.textContent = translate(
      sidebarPanel === "search" ? "Buscar" : sidebarPanel === "pinned" ? "Fijadas" : "Recientes"
    );
  }
  sidebarSearchPanel.hidden = !isSearch;
  sidebarPagesList.hidden = isSearch;
  if (isSearch) return;

  sidebarPagesList.innerHTML = "";
  const { pinned, recent } = selectSidebarPages(vault.getPages(), recentPagePaths);
  const visiblePages = sidebarPanel === "pinned" ? pinned : recent;

  if (visiblePages.length === 0) {
    const emptyHint = document.createElement("div");
    emptyHint.className = "sidebar-empty-hint";
    emptyHint.textContent = translate(
      sidebarPanel === "pinned"
        ? "No hay notas fijadas."
        : "Abre una nota para verla aquí"
    );
    sidebarPagesList.appendChild(emptyHint);
  } else {
    visiblePages.forEach((page) =>
      sidebarPagesList.appendChild(buildSidebarItem(page))
    );
  }
  sidebarPagesList.scrollTop = scrollTop;
}

function setSidebarPanel(panel: SidebarPanel): void {
  sidebarPanel = panel;
  localStorage.setItem(SIDEBAR_PANEL_STORAGE_KEY, panel);
  sidebarPagesList.scrollTop = 0;
  renderSidebar();
}

/** Cambia al panel de búsqueda y deja el foco (y los resultados) listos. */
function focusSidebarSearch(): void {
  sidebarSearchInput.focus();
  sidebarSearchInput.select();
  updateOmnibarDropdown();
}

sidebarRecentTab.addEventListener("click", () => setSidebarPanel("recent"));
sidebarPinnedTab.addEventListener("click", () => setSidebarPanel("pinned"));
sidebarSearchTab.addEventListener("click", (event) => {
  // Sin esto, el click llegaría al listener global con el desplegable recién
  // abierto y lo cerraría (el botón queda fuera del input y del desplegable).
  event.stopPropagation();
  setSidebarPanel("search");
  focusSidebarSearch();
});

/* Carrusel compacto de paneles: flechas que recorren Recientes → Fijadas →
   Buscar. Las pestañas conservan sus ids y estado activo. */
const SIDEBAR_PANEL_ORDER: SidebarPanel[] = ["recent", "pinned", "search"];
function cycleSidebarPanel(delta: number): void {
  const index = SIDEBAR_PANEL_ORDER.indexOf(sidebarPanel);
  const next =
    SIDEBAR_PANEL_ORDER[
      (index + delta + SIDEBAR_PANEL_ORDER.length) % SIDEBAR_PANEL_ORDER.length
    ];
  setSidebarPanel(next);
  if (next === "search") focusSidebarSearch();
}
document.getElementById("sidebar-panel-prev")?.addEventListener("click", () => cycleSidebarPanel(-1));
document.getElementById("sidebar-panel-next")?.addEventListener("click", () => cycleSidebarPanel(1));

/* ==================== VAULT MANAGER ==================== */
function vaultPathKey(rootPath: string): string {
  const normalized = rootPath.replace(/\\/g, "/").replace(/\/+$/, "");
  return /^[A-Za-z]:\//.test(normalized) ? normalized.toLowerCase() : normalized;
}

function loadVaultRegistry(): RegisteredVault[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(VAULT_REGISTRY_KEY) || "[]");
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    return parsed.flatMap((entry) => {
      if (!entry || typeof entry !== "object") return [];
      const candidate = entry as Partial<RegisteredVault>;
      if (typeof candidate.rootPath !== "string" || !candidate.rootPath.trim()) return [];
      const rootPath = candidate.rootPath.replace(/[\\/]+$/, "");
      const key = vaultPathKey(rootPath);
      if (seen.has(key)) return [];
      seen.add(key);
      return [{
        rootPath,
        name: typeof candidate.name === "string" && candidate.name.trim()
          ? candidate.name.trim()
          : "Vault",
        lastOpenedAt: typeof candidate.lastOpenedAt === "number" ? candidate.lastOpenedAt : 0,
      }];
    });
  } catch (error) {
    console.warn("No se pudo leer la lista de bóvedas:", error);
    return [];
  }
}

function persistVaultRegistry(): void {
  try {
    localStorage.setItem(VAULT_REGISTRY_KEY, JSON.stringify(registeredVaults));
  } catch (error) {
    console.warn("No se pudo guardar la lista de bóvedas:", error);
  }
}

function registerKnownVault(rootPath: string, name: string): void {
  const cleanRoot = rootPath.replace(/[\\/]+$/, "");
  if (!cleanRoot) return;
  const key = vaultPathKey(cleanRoot);
  const existing = registeredVaults.find((entry) => vaultPathKey(entry.rootPath) === key);
  const entry: RegisteredVault = {
    rootPath: existing?.rootPath || cleanRoot,
    name: name.trim() || existing?.name || "Vault",
    lastOpenedAt: Date.now(),
  };
  if (existing) Object.assign(existing, entry);
  else registeredVaults.push(entry);
  registeredVaults.sort((left, right) => right.lastOpenedAt - left.lastOpenedAt);
  persistVaultRegistry();
  renderVaultManager();
}

function renderVaultManager(): void {
  const activeRootPath = vault.getActiveRootPath();
  const activeKey = activeRootPath ? vaultPathKey(activeRootPath) : null;
  vaultManagerList.replaceChildren();

  if (registeredVaults.length === 0) {
    const empty = document.createElement("div");
    empty.className = "vault-manager-empty";
    empty.textContent = isTauri()
      ? "Todavía no hay bóvedas registradas. Añade una carpeta para empezar."
      : "La gestión de varias bóvedas está disponible en la aplicación de escritorio.";
    vaultManagerList.appendChild(empty);
  }

  registeredVaults.forEach((entry) => {
    const entryKey = vaultPathKey(entry.rootPath);
    const isActive = activeKey === entryKey;
    const row = document.createElement("div");
    row.className = `vault-manager-item${isActive ? " is-active" : ""}`;

    const openButton = document.createElement("button");
    openButton.type = "button";
    openButton.className = "vault-manager-open";
    openButton.title = isActive ? `${entry.name} (bóveda activa)` : `Abrir ${entry.name}`;
    openButton.addEventListener("click", () => {
      if (isActive) {
        closeVaultManager();
        return;
      }
      void openVaultAtPath(entry.rootPath);
    });

    const icon = document.createElement("span");
    icon.className = "vault-manager-icon";
    icon.textContent = isActive ? "📂" : "📁";

    const details = document.createElement("span");
    details.className = "vault-manager-details";
    const name = document.createElement("span");
    name.className = "vault-manager-name";
    name.textContent = entry.name;
    const path = document.createElement("span");
    path.className = "vault-manager-path";
    path.textContent = entry.rootPath;
    details.append(name, path);
    openButton.append(icon, details);

    if (isActive) {
      const badge = document.createElement("span");
      badge.className = "vault-manager-badge";
      badge.textContent = "Activa";
      openButton.appendChild(badge);
    }

    row.appendChild(openButton);

    if (!isActive) {
      const removeButton = document.createElement("button");
      removeButton.type = "button";
      removeButton.className = "vault-manager-remove";
      removeButton.title = `Quitar ${entry.name} de la lista`;
      removeButton.setAttribute("aria-label", `Quitar ${entry.name} de la lista`);
      removeButton.textContent = "×";
      removeButton.addEventListener("click", () => {
        void removeVaultFromManager(entry);
      });
      row.appendChild(removeButton);
    }

    vaultManagerList.appendChild(row);
  });

  btnAddVault.disabled = !isTauri();
  if (!isTauri()) {
    vaultManagerStatus.textContent = "La gestión de varias bóvedas requiere la aplicación de escritorio.";
  } else if (registeredVaults.length === 0) {
    vaultManagerStatus.textContent = "Añade una carpeta existente como bóveda.";
  } else {
    vaultManagerStatus.textContent = "Haz clic en una bóveda para abrirla.";
  }
}

async function removeVaultFromManager(entry: RegisteredVault): Promise<void> {
  if (!isTauri()) return;
  const activeRootPath = vault.getActiveRootPath();
  if (activeRootPath && vaultPathKey(activeRootPath) === vaultPathKey(entry.rootPath)) {
    showToast("No puedes quitar la bóveda que está activa.");
    return;
  }
  const confirmed = await confirmAction(
    `¿Quitar "${entry.name}" de la lista de bóvedas? La carpeta y sus notas no se eliminarán.`,
    "Quitar"
  );
  if (!confirmed) return;
  registeredVaults = registeredVaults.filter(
    (candidate) => vaultPathKey(candidate.rootPath) !== vaultPathKey(entry.rootPath)
  );
  persistVaultRegistry();
  renderVaultManager();
  showToast(`"${entry.name}" se quitó de la lista de bóvedas.`);
}

async function openVaultAtPath(rootPath: string): Promise<void> {
  if (!isTauri()) {
    showToast("La gestión de varias bóvedas requiere la aplicación de escritorio.");
    return;
  }
  if (isVaultSwitching) return;

  const activeRootPath = vault.getActiveRootPath();
  if (activeRootPath && vaultPathKey(activeRootPath) === vaultPathKey(rootPath)) {
    closeVaultManager();
    return;
  }

  isVaultSwitching = true;
  btnAddVault.disabled = true;
  vaultManagerStatus.textContent = "Abriendo bóveda…";
  try {
    // Un repaso recién calificado debe terminar de escribirse en su bóveda
    // antes de cambiar el root que usa el backend.
    if (pendingReviewSave) await pendingReviewSave.catch(() => undefined);
    await vault.flushPendingFileOperations();
    const snapshot = await invoke<VaultSnapshot>("load_vault", {
      rootPath,
      metadataOnly: isMetadataOnlyBoot(),
    });
    stampVaultSyncBaseline(snapshot);
    clearResolvedImages();
    vault.replaceVault(snapshot.pages, snapshot.rootPath, snapshot.vaultName);
    flashcardLoader.invalidate();
    await purgeLegacyReviewLogsOnce({
      rootPath: snapshot.rootPath,
      pages: vault.getPages(),
      savePage: (page) => vault.savePage(page, true),
      tauri: isTauri(),
    });
    await reviewProgress.load(true);
    updateReviewHistoryButtons();
    renderFlashcardHeatmap();
    await vault.migrateLegacyRevisions();
    await migrateLegacySnapshotFiles();
    // Un vault elegido puede estar vacío: se crea la nota activa dentro del
    // vault ya sustituido para que no quede una referencia huérfana.
    currentPage = vault.ensureNonEmpty() ?? snapshot.pages[0] ?? vault.getPages()[0];
    loadRecentPages();
    // Los mazos son por bóveda: recargar los del vault recién abierto.
    await refreshFlashcardDecksFromVault(true);
    switchView("editor");
    renderFlashcardPagesFilter();
    resetNavigationHistory();
    registerKnownVault(snapshot.rootPath, snapshot.vaultName);
    closeVaultManager();
    await initializeSnapshotSubsystem();
    showToast(`Bóveda activa: ${snapshot.vaultName}`);
    if (snapshot.skipped && snapshot.skipped.length > 0) {
      showToast(`Se omitieron ${snapshot.skipped.length} notas (errores de lectura/permisos/tamaño).`);
    }
  } catch (error) {
    console.error("No se pudo abrir la bóveda seleccionada:", error);
    vaultManagerStatus.textContent = "No se pudo abrir la bóveda. Revisa que la carpeta siga existiendo.";
    showToast("No se pudo abrir la bóveda. Revisa los permisos de la carpeta e inténtalo de nuevo.");
  } finally {
    isVaultSwitching = false;
    btnAddVault.disabled = !isTauri();
  }
}

function openVaultManager(): void {
  const activeRootPath = vault.getActiveRootPath();
  if (activeRootPath && isTauri()) {
    registerKnownVault(activeRootPath, vault.getActiveVaultName());
  } else {
    renderVaultManager();
  }
  mountOverlay(vaultManagerOverlay);
  btnCloseVaultManager.focus();
}

function closeVaultManager(): void {
  unmountOverlay(vaultManagerOverlay);
}

async function selectVaultFolder(): Promise<void> {
  if (!isTauri()) {
    showToast("La selección de bóvedas requiere la aplicación de escritorio.");
    return;
  }

  try {
    const selectedPath = await invoke<string | null>("pick_vault_root");
    if (!selectedPath) return;
    await openVaultAtPath(selectedPath);
  } catch (error) {
    console.error("No se pudo seleccionar la carpeta de la bóveda:", error);
    showToast("No se pudo abrir la carpeta seleccionada. Revisa los permisos e inténtalo de nuevo.");
  }
}

btnSelectVault.addEventListener("click", () => {
  openVaultManager();
});
btnCloseVaultManager.addEventListener("click", closeVaultManager);
btnAddVault.addEventListener("click", () => {
  void selectVaultFolder();
});
vaultManagerOverlay.addEventListener("click", (event) => {
  if (event.target === vaultManagerOverlay) closeVaultManager();
});

/* Omnibar Search & Quick Creator Dropdown */
let selectedDropdownIndex = 0;
let searchResultsCloseTimer: number | null = null;
let searchResultsPendingClear = false;
/** Títulos coincidentes: también se pintan por tandas (bóvedas grandes). */
const TITLE_RESULTS_CHUNK = 10;
let titleMatches: PageData[] = [];
let titleMatchesShown = 0;
/** Índice incremental de etiquetas: red de seguridad en web y bóvedas SAF;
 *  en las bóvedas locales de Tauri las sirve Rust desde la caché de metadatos. */
const tagSearchIndex = new TagSearchIndex();

/** Iconos del omnibar, con el mismo trazo que el resto de la interfaz. */
const OMNIBAR_ICONS = {
  note: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><path d="M14 2v6h6M8 13h8M8 17h8"></path></svg>',
  journal: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="17" rx="2"></rect><path d="M16 2v4M8 2v4M3 9h18"></path><path d="M8 13h3M8 17h6"></path></svg>',
  content: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h10"></path></svg>',
  create: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"></path></svg>',
} as const;

type OmnibarSectionKind = "titles" | "tags" | "content";
const OMNIBAR_SECTIONS: OmnibarSectionKind[] = ["titles", "tags", "content"];

/**
 * Devuelve (creándola si hace falta) la sección del desplegable y mantiene el
 * orden canónico títulos → etiquetas → contenido, aunque las últimas lleguen
 * después por el debounce. La cabecera es pegajosa al hacer scroll.
 */
function ensureOmnibarSection(
  kind: OmnibarSectionKind,
  label: string,
  count: number
): HTMLElement {
  let section = searchResultsDropdown.querySelector<HTMLElement>(
    `[data-omnibar-section="${kind}"]`
  );
  if (!section) {
    section = document.createElement("section");
    section.className = "search-dropdown-section";
    section.dataset.omnibarSection = kind;
    const nextKind = OMNIBAR_SECTIONS.slice(OMNIBAR_SECTIONS.indexOf(kind) + 1).find(
      (candidate) =>
        searchResultsDropdown.querySelector(`[data-omnibar-section="${candidate}"]`) !== null
    );
    const next = nextKind
      ? searchResultsDropdown.querySelector(`[data-omnibar-section="${nextKind}"]`)
      : null;
    if (next) searchResultsDropdown.insertBefore(section, next);
    else searchResultsDropdown.appendChild(section);
    const header = document.createElement("div");
    header.className = "search-dropdown-section-title";
    section.appendChild(header);
  }
  const header = section.querySelector<HTMLElement>(".search-dropdown-section-title")!;
  header.replaceChildren();
  const name = document.createElement("span");
  name.textContent = label;
  const badge = document.createElement("span");
  badge.className = "search-dropdown-section-count";
  badge.textContent = String(count);
  header.append(name, badge);
  return section;
}

/** Icono de fila con el mismo tamaño que el árbol de páginas. */
function omnibarIcon(name: keyof typeof OMNIBAR_ICONS): HTMLElement {
  const icon = document.createElement("span");
  icon.className = "search-dropdown-item-icon";
  icon.innerHTML = OMNIBAR_ICONS[name];
  return icon;
}

function openSearchResults(): void {
  if (searchResultsCloseTimer !== null) {
    window.clearTimeout(searchResultsCloseTimer);
    searchResultsCloseTimer = null;
  }
  const wasVisible = searchResultsDropdown.classList.contains("visible");
  const wasClosing = searchResultsDropdown.classList.contains("is-menu-closing");
  searchResultsPendingClear = false;
  searchResultsDropdown.classList.remove("is-menu-closing");
  searchResultsDropdown.classList.add("visible");
  if (!wasVisible || wasClosing) {
    replayAnimation(searchResultsDropdown, "is-menu-opening");
  }
}

function closeSearchResults(clear = false): void {
  searchResultsPendingClear = searchResultsPendingClear || clear;
  if (!searchResultsDropdown.classList.contains("visible")) {
    if (searchResultsPendingClear) {
      searchResultsDropdown.innerHTML = "";
      searchResultsPendingClear = false;
    }
    return;
  }
  if (searchResultsCloseTimer !== null) return;

  searchResultsDropdown.classList.remove("is-menu-opening");
  searchResultsDropdown.classList.add("is-menu-closing");

  const finish = () => {
    searchResultsCloseTimer = null;
    searchResultsDropdown.classList.remove("visible");
    searchResultsDropdown.classList.remove("is-menu-closing");
    if (searchResultsPendingClear) {
      searchResultsDropdown.innerHTML = "";
      searchResultsPendingClear = false;
    }
  };
  const delay = motionDuration(MENU_CLOSE_MS);
  if (delay === 0) {
    finish();
    return;
  }
  searchResultsCloseTimer = window.setTimeout(finish, delay);
}

/** Limpia el buscador y devuelve la pista del panel de búsqueda. */
function clearSidebarSearchInput(): void {
  sidebarSearchInput.value = "";
  sidebarSearchHint.hidden = false;
}

function updateOmnibarDropdown() {
  const query = sidebarSearchInput.value.trim();
  sidebarSearchHint.hidden = query.length > 0;

  if (!query) {
    closeSearchResults(true);
    // Consulta vacía: solo cancela la búsqueda de contenido pendiente.
    scheduleContentSearch("");
    return;
  }

  const pages = vault.getPages();
  const lowerQuery = query.toLowerCase();
  const matches = pages.filter((p) => p.title.toLowerCase().includes(lowerQuery));
  const exactMatch = pages.some((p) => p.title.toLowerCase() === lowerQuery);

  searchResultsDropdown.innerHTML = "";
  openSearchResults();
  selectedDropdownIndex = 0;

  // 1. Option to create note if no exact match
  if (!exactMatch) {
    const createItem = document.createElement("div");
    createItem.className = "search-dropdown-item create-new";
    const createLabel = document.createElement("span");
    createLabel.className = "search-dropdown-create-label";
    createLabel.append(document.createTextNode(`${translate("Crear nota")} `));
    const createTitle = document.createElement("strong");
    createTitle.textContent = `"${query}"`;
    createLabel.appendChild(createTitle);
    createItem.append(omnibarIcon("create"), createLabel);
    createItem.addEventListener("click", () => {
      const newPage = vault.createPage(query);
      clearSidebarSearchInput();
      closeSearchResults(true);
      showToast(`Nota "${query}" creada`);
      loadPage(newPage.title);
    });
    searchResultsDropdown.appendChild(createItem);
  }

  // 2. Matching existing pages (en tandas, como los resultados de contenido).
  appendTitleMatchChunk(matches);

  highlightDropdownItem(0);
  // Resultados "En el contenido": con debonce para no competir con los
  // resultados por título (que pintan al instante).
  scheduleContentSearch(query);
}

/**
 * Pinta la siguiente tanda de notas cuyo título coincide. Con `reset` se
 * reemplaza la lista completa al cambiar la consulta; si no, solo se añaden
 * nuevas filas. Nunca se crea un nodo por nota de golpe.
 */
function appendTitleMatchChunk(reset: PageData[] | null = null): void {
  if (reset) {
    titleMatches = reset;
    titleMatchesShown = 0;
  }
  if (titleMatches.length === 0) {
    searchResultsDropdown.querySelector('[data-omnibar-section="titles"]')?.remove();
    return;
  }
  const section = ensureOmnibarSection("titles", translate("Notas"), titleMatches.length);
  section.querySelector(".search-dropdown-more-titles")?.remove();
  const end = Math.min(titleMatchesShown + TITLE_RESULTS_CHUNK, titleMatches.length);

  for (let i = titleMatchesShown; i < end; i++) {
    const m = titleMatches[i];
    const item = document.createElement("div");
    item.className = "search-dropdown-item search-dropdown-note";
    const pageLabel = pageDisplayTitle(m);
    const result = document.createElement("span");
    result.className = "search-dropdown-page";
    const label = document.createElement("span");
    label.className = "vault-tree-page-label";
    label.title = pageLabel;
    label.textContent = pageLabel;
    result.append(omnibarIcon(m.isJournal ? "journal" : "note"), label);
    item.appendChild(result);
    // Espacio horizontal útil: la carpeta desambigua notas con el mismo título.
    const directory = m.path.split("/").slice(0, -1).join("/");
    if (directory) {
      const meta = document.createElement("span");
      meta.className = "search-dropdown-item-meta";
      meta.title = directory;
      meta.textContent = directory;
      item.appendChild(meta);
    }
    item.addEventListener("click", () => {
      clearSidebarSearchInput();
      closeSearchResults(true);
      loadPage(m.title);
    });
    section.appendChild(item);
  }
  titleMatchesShown = end;

  if (titleMatchesShown < titleMatches.length) {
    const more = document.createElement("button");
    more.type = "button";
    more.className = "search-dropdown-item search-dropdown-more search-dropdown-more-titles";
    more.textContent = `${translate("Mostrar más notas")} (${titleMatches.length - titleMatchesShown})`;
    more.addEventListener("click", (event) => {
      event.stopPropagation();
      appendTitleMatchChunk();
      sidebarSearchInput.focus();
      highlightDropdownItem(selectedDropdownIndex);
    });
    section.appendChild(more);
  }
}

/* ==================== BÚSQUEDA DE CONTENIDO (OMNIBAR) ==================== */

/** Índice en memoria del contenido del vault; se reconstruye solo al cambiar la versión. */
const contentSearchIndex = new ContentSearchIndex();
let contentSearchTimer: number | null = null;
/** Identifica la búsqueda en curso: solo la última respuesta del backend pinta. */
let contentSearchRun = 0;
/** Resultados de contenido: se pintan por tandas para no montarlos todos. */
const CONTENT_RESULTS_CHUNK = 10;
let contentHits: ContentHit[] = [];
let contentHitsShown = 0;
let contentHitsQuery = "";

function cancelScheduledContentSearch(): void {
  if (contentSearchTimer !== null) {
    clearTimeout(contentSearchTimer);
    contentSearchTimer = null;
  }
}

/**
 * Lanza la búsqueda de contenido con debonce de 150 ms y un mínimo de 2
 * caracteres. Con la consulta vacía solo cancela lo pendiente.
 */
function scheduleContentSearch(query: string): void {
  cancelScheduledContentSearch();
  if (query.trim().length < 2) return;
  contentSearchTimer = window.setTimeout(() => {
    contentSearchTimer = null;
    void runContentSearch(query);
  }, 150);
}

/**
 * FASE 4-B: en Tauri la búsqueda vive en Rust (`search_content`, índice
 * plegado con mantenimiento O(delta)); el hit trae la página en variante
 * metadata, pero el bloque ganador va COMPLETO, suficiente para pintar el
 * fragmento sin rehidratar nada. Con backend sin caché activa (p. ej. bóveda
 * SAF) o en web, escala al índice del front (criterios idénticos). Las
 * etiquetas siguen la misma regla: `search_tags` en Rust o el índice del front.
 */
async function runContentSearch(query: string): Promise<void> {
  const run = ++contentSearchRun;
  let hits: ContentHit[] | null = null;
  let tags: TagMatch[] | null = null;
  if (isTauri()) {
    const [hitsResult, tagsResult] = await Promise.allSettled([
      invoke<ContentHit[]>("search_content", { query, limit: 25 }),
      invoke<TagMatch[]>("search_tags", { query, limit: TAG_RESULTS_LIMIT }),
    ]);
    if (hitsResult.status === "fulfilled") hits = hitsResult.value;
    else console.debug("search_content no disponible; índice del front:", hitsResult.reason);
    if (tagsResult.status === "fulfilled") tags = tagsResult.value;
  }
  if (!hits) {
    // Antes de cada búsqueda se refresca el índice con las versiones por nota
    // (incremental): si nada cambió desde la última llamada, es gratis.
    contentSearchIndex.update(vault.getPages(), vault.getVersionView());
    hits = contentSearchIndex.search(query);
  }
  if (!tags) {
    tagSearchIndex.update(vault.getPages(), vault.getVersionView());
    tags = tagSearchIndex.search(query, TAG_RESULTS_LIMIT);
  }
  // El backend puede responder tarde (siempre async ahora): si mientras
  // tanto se lanzó otra búsqueda, esta respuesta ya está obsoleta.
  if (run !== contentSearchRun) return;
  renderTagMatches(query, tags);
  renderContentResults(query, hits);
}

/**
 * Añade la sección "Etiquetas (N)": una fila por etiqueta con el número de
 * notas que la usan. Al tocarla se escribe `#etiqueta` en el buscador y la
 * búsqueda incremental sigue como siempre (sin filtros ocultos).
 */
function renderTagMatches(query: string, tags: TagMatch[]): void {
  if (tags.length === 0) return;
  if (sidebarSearchInput.value.trim() !== query) return;
  if (searchResultsCloseTimer !== null) return;
  if (!searchResultsDropdown.classList.contains("visible")) return;

  const section = ensureOmnibarSection("tags", translate("Etiquetas"), tags.length);
  for (const match of tags) {
    const item = document.createElement("div");
    item.className = "search-dropdown-item search-dropdown-tag";
    const chip = document.createElement("span");
    chip.className = "search-dropdown-tag-chip";
    chip.textContent = `#${match.tag}`;
    const meta = document.createElement("span");
    meta.className = "search-dropdown-item-meta";
    meta.textContent = `${match.count} ${translate(match.count === 1 ? "nota" : "notas")}`;
    item.append(chip, meta);
    item.addEventListener("click", (event) => {
      // La fila se reemplaza al re-buscar: sin esto el click llegaría al
      // listener global con un nodo ya desmontado y cerraría el desplegable.
      event.stopPropagation();
      sidebarSearchInput.value = `#${match.tag} `;
      sidebarSearchInput.focus();
      sidebarSearchInput.dispatchEvent(new Event("input", { bubbles: true }));
    });
    section.appendChild(item);
  }
}

/**
 * Añade la sección "En el contenido (N)" al desplegable. Se descarta si la
 * consulta del input ya no es la buscada (el debonce puede quedar obsoleto)
 * o si no hay coincidencias. El título va sin el prefijo diario/journal y los
 * fragmentos se pintan con textContent y mark: nunca con HTML del contenido
 * de una nota.
 */
function renderContentResults(query: string, hits: ContentHit[]): void {
  if (hits.length === 0) return;
  if (sidebarSearchInput.value.trim() !== query) return;
  if (searchResultsCloseTimer !== null) return;
  if (!searchResultsDropdown.classList.contains("visible")) return;

  contentHits = hits;
  contentHitsShown = 0;
  contentHitsQuery = query;

  ensureOmnibarSection("content", translate("En el contenido"), hits.length);

  appendContentHitChunk();

  // Reaplica la selección vigente para que flechas y Enter funcionen también
  // sobre los resultados de contenido (y sobre «Mostrar más»).
  highlightDropdownItem(selectedDropdownIndex);
}

/**
 * Añade la siguiente tanda de resultados de contenido al desplegable. Quita el
 * botón anterior y lo vuelve a poner si quedan hits, de modo que nunca se
 * montan más de `CONTENT_RESULTS_CHUNK` nuevos nodos por interacción.
 */
function appendContentHitChunk(): void {
  const section = searchResultsDropdown.querySelector<HTMLElement>(
    '[data-omnibar-section="content"]'
  );
  if (!section) return;
  section.querySelector(".search-dropdown-more-results")?.remove();

  const end = Math.min(contentHitsShown + CONTENT_RESULTS_CHUNK, contentHits.length);
  for (let i = contentHitsShown; i < end; i++) {
    const hit = contentHits[i];
    const item = document.createElement("div");
    item.className = "search-dropdown-item search-dropdown-content";

    const head = document.createElement("div");
    head.className = "search-dropdown-content-head";
    const title = document.createElement("strong");
    title.textContent = hit.page.title.replace(/^(?:diario|journal)\s+/i, "");
    head.append(omnibarIcon("content"), title);
    if (hit.count > 1) {
      const count = document.createElement("span");
      count.className = "search-dropdown-content-count";
      count.textContent = String(hit.count);
      count.title = `${hit.count} ${translate("coincidencias")}`;
      head.appendChild(count);
    }

    // Se renderiza el bloque COMPLETO y se recorta ya en el DOM: recortar el
    // Markdown antes de renderizar dejaba `**` sin cerrar y negritas cruzadas.
    const excerpt = createRenderedSnippet(
      visibleBlockText(hit.block.content),
      contentHitsQuery
    );

    const expand = document.createElement("button");
    expand.type = "button";
    expand.className = "search-dropdown-expand";
    expand.textContent = translate("Ver bloque completo");
    expand.hidden = true;
    expand.addEventListener("click", (event) => {
      event.stopPropagation();
      toggleFullContentBlock(item, hit, expand);
    });

    item.append(head, excerpt, expand);
    item.addEventListener("click", () => openContentHit(hit, contentHitsQuery));
    section.appendChild(item);
  }
  contentHitsShown = end;

  if (contentHitsShown < contentHits.length) {
    const more = document.createElement("button");
    more.type = "button";
    more.className = "search-dropdown-item search-dropdown-more search-dropdown-more-results";
    more.textContent = `${translate("Mostrar más resultados")} (${contentHits.length - contentHitsShown})`;
    more.addEventListener("click", (event) => {
      event.stopPropagation();
      appendContentHitChunk();
      // El foco vuelve al input: las flechas siguen recorriendo la lista.
      sidebarSearchInput.focus();
      highlightDropdownItem(selectedDropdownIndex);
    });
    section.appendChild(more);
  }

  // El botón «Ver bloque completo» solo aparece si el fragmento se recortó.
  requestAnimationFrame(refineContentSnippets);
}

/** Muestra u oculta el bloque completo dentro del propio resultado. */
function toggleFullContentBlock(
  item: HTMLElement,
  hit: ContentHit,
  button: HTMLButtonElement
): void {
  const existing = item.querySelector<HTMLElement>(".search-dropdown-full-block");
  if (existing) {
    existing.remove();
    item.classList.remove("is-expanded");
    button.textContent = translate("Ver bloque completo");
    return;
  }
  const full = document.createElement("div");
  full.className = "search-dropdown-full-block";
  full.innerHTML = renderMarkdownToHtml(visibleBlockText(hit.block.content));
  item.appendChild(full);
  item.classList.add("is-expanded");
  button.textContent = translate("Ocultar bloque");
  requestAnimationFrame(refineContentSnippets);
}

/** Ajusta la visibilidad de «Ver bloque completo» tras medir el fragmento. */
function refineContentSnippets(): void {
  searchResultsDropdown.querySelectorAll<HTMLElement>(".search-dropdown-content").forEach((item) => {
    const snippet = item.querySelector<HTMLElement>(".search-dropdown-snippet");
    const button = item.querySelector<HTMLButtonElement>(".search-dropdown-expand");
    if (!snippet || !button) return;
    button.hidden = !item.classList.contains("is-expanded") && snippet.scrollHeight <= snippet.clientHeight + 1;
  });
}

/**
 * Abre la nota del resultado y deja el cursor en el bloque coincidente. El
 * ajuste de scroll va en un requestAnimationFrame para que el DOM del editor
 * ya esté pintado cuando se busque el `.block-item`.
 */
function openContentHit(hit: ContentHit, query = ""): void {
  clearSidebarSearchInput();
  closeSearchResults(true);
  // FASE 4-B: el hit del backend trae la página en variante metadata y con
  // ruta ABSOLUTA de Rust (`to_page_data_metadata`); `PageData.path` del
  // vault es RELATIVA, así que el match de la copia registrada se hace por
  // id estable (mismo hash de ruta canónica) y por título. Con el boot de
  // metadatos (4-E) la copia del vault llega `blocksLoaded: false` y
  // `openPage` rehidrata vía `ensurePageLoaded` antes del render.
  const storedPage =
    vault.getPages().find((page) => page.id === hit.page.id) ??
    vault.getPages().find((page) => page.title === hit.page.title);
  openPage(storedPage ?? hit.page);
  cursorState = { blockId: hit.block.id, offset: 0 };
  requestAnimationFrame(() => {
    // CSS.escape: los ids de bloque pueden contener caracteres del selector.
    let item = document.querySelector<HTMLElement>(
      `.block-item[data-id="${CSS.escape(hit.block.id)}"]`
    );
    if (!item) return;

    // Si el bloque vive dentro de un padre colapsado, el editor no lo pinta.
    if (expandAncestorsToBlock(currentPage.blocks, hit.block.id)) {
      renderBlocksTree();
      const refreshed = document.querySelector<HTMLElement>(
        `.block-item[data-id="${CSS.escape(hit.block.id)}"]`
      );
      if (!refreshed) return;
      item = refreshed;
    }

    item.scrollIntoView({ behavior: "smooth", block: "center" });
    item.classList.remove("search-hit-pulse");
    // Reinicia la animación si se pulsea dos veces el mismo bloque.
    void item.offsetWidth;
    item.classList.add("search-hit-pulse");
    item.addEventListener("animationend", () => item.classList.remove("search-hit-pulse"), {
      once: true,
    });

    const editor = item.querySelector<HTMLElement>(".block-editor");
    if (!editor) return;
    const range = locateMatch(
      editor.textContent || "",
      query,
      hit.index,
      hit.matchLength
    );
    if (range) selectEditorRange(editor, range.start, range.end);
  });
}

/**
 * Expande los ancestros colapsados de un bloque. Devuelve true si cambió el
 * estado de algún nodo, para que el llamador vuelva a pintar el árbol.
 */
function expandAncestorsToBlock(blocks: BlockNode[], targetId: string): boolean {
  const walk = (nodes: BlockNode[], ancestors: BlockNode[]): boolean => {
    for (const node of nodes) {
      if (node.id === targetId) {
        let changed = false;
        ancestors.forEach((ancestor) => {
          if (ancestor.collapsed) {
            ancestor.collapsed = false;
            changed = true;
          }
        });
        return changed;
      }
      if (node.children.length > 0 && walk(node.children, [...ancestors, node])) {
        return true;
      }
    }
    return false;
  };
  return walk(blocks, []);
}

/** Selecciona un rango de texto plano dentro de un `contenteditable`. */
function createTextRange(editor: HTMLElement, start: number, end: number): Range | null {
  const range = document.createRange();
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
  let current = 0;
  let started = false;
  let node = walker.nextNode();
  while (node) {
    const length = node.textContent?.length || 0;
    if (!started && start <= current + length) {
      range.setStart(node, Math.max(0, start - current));
      started = true;
    }
    if (started && end <= current + length) {
      range.setEnd(node, Math.max(0, end - current));
      break;
    }
    current += length;
    node = walker.nextNode();
  }
  return started ? range : null;
}

function selectEditorRange(editor: HTMLElement, start: number, end: number): void {
  const selection = window.getSelection();
  if (!selection) return;
  const range = createTextRange(editor, start, end);
  if (!range) return;
  selection.removeAllRanges();
  selection.addRange(range);
}

/* ==================== BUSCAR DENTRO DE LA NOTA (T20) ==================== */
let noteFindMatches: NoteMatch[] = [];
let noteFindIndex = -1;
let noteFindQuery = "";
let noteFindDebounce: number | null = null;
let noteFindPreviousFocus: HTMLElement | null = null;
let noteFindUsedNativeSelection = false;
const noteFindOptions = { caseSensitive: false, wholeWord: false };

function updateNoteFindCount(): void {
  if (!noteFindCount) return;
  noteFindCount.textContent =
    noteFindMatches.length === 0 ? "0/0" : `${noteFindIndex + 1}/${noteFindMatches.length}`;
  const hasMatches = noteFindMatches.length > 0;
  if (btnNoteFindReplace) btnNoteFindReplace.disabled = !hasMatches;
  if (btnNoteFindReplaceAll) btnNoteFindReplaceAll.disabled = !hasMatches;
}

/** Borra el resaltado nativo o de la Highlight API sin tocar el contenido. */
function clearNoteFindHighlight(): void {
  const highlights = (CSS as unknown as { highlights?: Map<string, unknown> } | undefined)
    ?.highlights;
  highlights?.delete("note-find-active");
  if (noteFindUsedNativeSelection) {
    window.getSelection()?.removeAllRanges();
    noteFindUsedNativeSelection = false;
  }
  blocksContainer
    .querySelectorAll<HTMLElement>(".note-find-current")
    .forEach((item) => item.classList.remove("note-find-current"));
}

/**
 * La Highlight API pinta el rango sin mover el foco (el usuario sigue
 * escribiendo en la barra). Si el WebView no la soporta se usa una selección
 * nativa como respaldo.
 */
function setNoteFindHighlight(range: Range): void {
  const HighlightCtor = (window as unknown as { Highlight?: new (range: Range) => unknown })
    .Highlight;
  const highlights = (CSS as unknown as { highlights?: Map<string, unknown> } | undefined)
    ?.highlights;
  if (typeof HighlightCtor === "function" && highlights) {
    highlights.set("note-find-active", new HighlightCtor(range));
    return;
  }
  const selection = window.getSelection();
  if (!selection) return;
  selection.removeAllRanges();
  selection.addRange(range);
  noteFindUsedNativeSelection = true;
}

function runNoteFind(resetIndex = true): void {
  if (!noteFindBar || noteFindBar.hidden || !noteFindInput) return;
  noteFindQuery = noteFindInput.value;
  noteFindMatches = noteFindQuery
    ? findMatchesInBlocks(currentPage.blocks, noteFindQuery, noteFindOptions)
    : [];
  clearNoteFindHighlight();

  if (noteFindMatches.length === 0) {
    noteFindIndex = -1;
    updateNoteFindCount();
    return;
  }
  noteFindIndex =
    resetIndex || noteFindIndex < 0
      ? 0
      : Math.min(noteFindIndex, noteFindMatches.length - 1);
  showNoteFindMatch(noteFindIndex);
}

function showNoteFindMatch(index: number): void {
  const match = noteFindMatches[index];
  if (!match) return;
  noteFindIndex = index;
  clearNoteFindHighlight();

  // Un bullet dentro de un padre colapsado no existe en el DOM: se expande y
  // se repinta antes de buscar su editor.
  if (expandAncestorsToBlock(currentPage.blocks, match.blockId)) {
    renderBlocksTree();
  }

  const item = blocksContainer.querySelector<HTMLElement>(
    `.block-item[data-id="${CSS.escape(match.blockId)}"]`
  );
  if (!item) {
    updateNoteFindCount();
    return;
  }

  const reduced =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  item.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
  item.classList.add("note-find-current");

  const editor = item.querySelector<HTMLElement>(".block-editor");
  const range = editor
    ? locateMatch(
        editor.textContent || "",
        noteFindQuery,
        match.start,
        match.end - match.start
      )
    : null;

  // Mantener el foco en la barra permite pulsar Enter para seguir saltando.
  noteFindInput?.focus({ preventScroll: true });
  if (editor && range) {
    const domRange = createTextRange(editor, range.start, range.end);
    if (domRange) setNoteFindHighlight(domRange);
  }
  updateNoteFindCount();
}

function moveNoteFind(delta: number): void {
  if (noteFindMatches.length === 0) return;
  const next =
    (noteFindIndex + delta + noteFindMatches.length) % noteFindMatches.length;
  showNoteFindMatch(next);
}

/**
 * Reemplaza la coincidencia actual (o todas) dentro del texto visible de los
 * bloques. Las propiedades `clave::` se conservan tal cual.
 */
function replaceNoteFind(all: boolean): void {
  if (!noteFindBar || noteFindBar.hidden || !noteFindReplaceInput) return;
  if (noteFindMatches.length === 0) return;
  const replacement = noteFindReplaceInput.value;
  const targets = all
    ? [...noteFindMatches]
    : noteFindMatches[noteFindIndex]
      ? [noteFindMatches[noteFindIndex]]
      : [];
  if (targets.length === 0) return;

  const byBlock = new Map<string, NoteMatch[]>();
  for (const match of targets) {
    const list = byBlock.get(match.blockId) ?? [];
    list.push(match);
    byBlock.set(match.blockId, list);
  }

  let replaced = 0;
  for (const [blockId, list] of byBlock) {
    const location = findNodeLocation(currentPage.blocks, blockId);
    if (!location) continue;
    const node = location.parentList[location.index];
    const { text, properties } = splitBlockProperties(node.content);
    let next = text;
    // De atrás hacia delante: los offsets anteriores no se desplazan.
    for (const match of [...list].sort((left, right) => right.start - left.start)) {
      if (match.end > next.length) continue;
      next = `${next.slice(0, match.start)}${replacement}${next.slice(match.end)}`;
      replaced += 1;
    }
    node.content = properties.length > 0 ? `${next}\n${properties.join("\n")}` : next;
  }
  if (replaced === 0) return;

  void vault
    .savePage(currentPage)
    .then(() => {
      renderBlocksTree();
      // En «reemplazar uno» el índice se conserva y salta a la siguiente.
      runNoteFind(all);
      showToast(`${translate("Reemplazos aplicados:")} ${replaced}`);
    })
    .catch((error: unknown) => {
      console.error("No se pudieron reemplazar las coincidencias:", error);
      showToast(translate("No se pudieron reemplazar las coincidencias."));
    });
}

/** La búsqueda interna solo tiene sentido si el panel del editor está visible. */
function noteFindAvailable(): boolean {
  return viewEditor.classList.contains("active-view");
}

/** Abre Ctrl/Cmd+F solo dentro del editor y sin robar el buscar del navegador. */
function openNoteFind(): void {
  if (!noteFindBar || !noteFindInput || !noteFindAvailable()) return;
  if (!noteFindBar.hidden) {
    // Ya estaba abierta: no sustituir el foco previo por el propio input.
    noteFindInput.focus();
    noteFindInput.select();
    runNoteFind(true);
    return;
  }
  noteFindPreviousFocus =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;

  const selection = window.getSelection();
  if (selection && !selection.isCollapsed && selection.rangeCount > 0) {
    const anchor = selection.anchorNode;
    const selected = selection.toString();
    if (
      anchor &&
      blocksContainer.contains(anchor) &&
      selected.length > 0 &&
      selected.length <= 120 &&
      !selected.includes("\n")
    ) {
      noteFindInput.value = selected;
    }
  }

  noteFindBar.hidden = false;
  noteFindInput.focus();
  noteFindInput.select();
  runNoteFind(true);
}

function closeNoteFind(restoreFocus = true): void {
  if (!noteFindBar || noteFindBar.hidden) return;
  if (noteFindDebounce !== null) {
    window.clearTimeout(noteFindDebounce);
    noteFindDebounce = null;
  }
  noteFindBar.hidden = true;
  clearNoteFindHighlight();
  noteFindMatches = [];
  noteFindIndex = -1;
  noteFindQuery = "";

  if (restoreFocus) {
    const previous =
      noteFindPreviousFocus &&
      noteFindPreviousFocus !== noteFindInput &&
      noteFindPreviousFocus.isConnected
        ? noteFindPreviousFocus
        : blocksContainer.querySelector<HTMLElement>(".block-editor");
    previous?.focus({ preventScroll: true });
  }
  noteFindPreviousFocus = null;
}

noteFindInput?.addEventListener("input", () => {
  if (noteFindDebounce !== null) window.clearTimeout(noteFindDebounce);
  noteFindDebounce = window.setTimeout(() => {
    noteFindDebounce = null;
    runNoteFind(true);
  }, 120);
});

noteFindInput?.addEventListener("keydown", (event: KeyboardEvent) => {
  if (event.key === "Enter") {
    event.preventDefault();
    event.stopPropagation();
    moveNoteFind(event.shiftKey ? -1 : 1);
  } else if (event.key === "ArrowDown") {
    event.preventDefault();
    event.stopPropagation();
    moveNoteFind(1);
  } else if (event.key === "ArrowUp") {
    event.preventDefault();
    event.stopPropagation();
    moveNoteFind(-1);
  } else if (matchesShortcut(event, "escape")) {
    event.preventDefault();
    event.stopPropagation();
    closeNoteFind();
  }
});

noteFindBar?.addEventListener("keydown", (event: KeyboardEvent) => {
  // Evita que Enter/Escape lleguen a los atajos globales del editor.
  if (event.key === "Enter" || event.key === "Escape") event.stopPropagation();
});

btnNoteFindPrev?.addEventListener("click", () => moveNoteFind(-1));
btnNoteFindNext?.addEventListener("click", () => moveNoteFind(1));
btnNoteFindClose?.addEventListener("click", () => closeNoteFind());
btnNoteFindOpen?.addEventListener("click", () => openNoteFind());

const toggleNoteFindOption = (
  button: HTMLButtonElement | null,
  key: "caseSensitive" | "wholeWord"
): void => {
  if (!button) return;
  const pressed = button.getAttribute("aria-pressed") === "true";
  button.setAttribute("aria-pressed", String(!pressed));
  noteFindOptions[key] = !pressed;
  runNoteFind(true);
};
btnNoteFindReplace?.addEventListener("click", () => replaceNoteFind(false));
btnNoteFindReplaceAll?.addEventListener("click", () => replaceNoteFind(true));
btnNoteFindCase?.addEventListener("click", () => toggleNoteFindOption(btnNoteFindCase, "caseSensitive"));
btnNoteFindWord?.addEventListener("click", () => toggleNoteFindOption(btnNoteFindWord, "wholeWord"));
noteFindReplaceInput?.addEventListener("keydown", (event: KeyboardEvent) => {
  if (event.key === "Enter") {
    event.preventDefault();
    event.stopPropagation();
    replaceNoteFind(false);
  } else if (matchesShortcut(event, "escape")) {
    event.preventDefault();
    event.stopPropagation();
    closeNoteFind();
  }
});


/* ==================== VISTA DIVIDIDA: PANEL DE REFERENCIA (T7, fase 1) ==================== */
/** Punto de corte del panel apilado; debe coincidir con el CSS. */
const REFERENCE_STACK_BREAKPOINT = 960;
const SPLIT_VIEW_FLAG_KEY = "sinnotas-split-view";
const SPLIT_REFERENCE_KEY = "sinnotas-split-reference-page";
const SPLIT_REFERENCE_LIST_KEY = "sinnotas-split-reference-pages";
const SPLIT_OPEN_KEY = "sinnotas-split-open";
const MAX_REFERENCE_NOTES = 2;
/** Resultados montados por tanda en el buscador de notas de referencia. */
const REFERENCE_RESULTS_CHUNK = 20;

/** Flag de emergencia: `localStorage["sinnotas-split-view"] = "false"` lo oculta. */
function splitViewEnabled(): boolean {
  return localStorage.getItem(SPLIT_VIEW_FLAG_KEY) !== "false";
}

function readReferenceNoteTitles(): string[] {
  const normalize = (values: unknown[]): string[] => {
    const seen = new Set<string>();
    const titles: string[] = [];
    for (const value of values) {
      if (typeof value !== "string") continue;
      const title = value.trim();
      if (!title || seen.has(title) || titles.length >= MAX_REFERENCE_NOTES) continue;
      seen.add(title);
      titles.push(title);
    }
    return titles;
  };

  try {
    const raw = localStorage.getItem(SPLIT_REFERENCE_LIST_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const titles = normalize(parsed);
        return titles.length > 0 ? titles : [""];
      }
    }
    // Migración desde la clave antigua de una sola nota de referencia.
    const legacy = localStorage.getItem(SPLIT_REFERENCE_KEY)?.trim();
    if (legacy) return [legacy];
  } catch {
    // Un localStorage corrupto no debe impedir abrir el panel.
  }
  return [""];
}

let referenceNoteTitles: string[] = readReferenceNoteTitles();

/* Ancho ajustable del panel de referencias, igual que la sidebar izquierda. */
const referencePaneResizer = document.getElementById(
  "reference-pane-resizer"
) as HTMLElement | null;
const REFERENCE_PANE_MIN_WIDTH = 280;
const REFERENCE_PANE_MAX_WIDTH = 720;
let referenceResizeActive = false;
let referenceResizeStartX = 0;
let referenceResizeStartWidth = 0;
let referencePaneWidth = 0;

/** Cancela la selección o el arrastre nativo mientras se redimensiona. */
function blockNativeSelection(event: Event): void {
  event.preventDefault();
}

function setReferencePaneWidth(width: number, persist = false): void {
  if (!referencePane || !referencePaneResizer) return;
  const maximum = Math.min(
    REFERENCE_PANE_MAX_WIDTH,
    Math.max(REFERENCE_PANE_MIN_WIDTH, window.innerWidth * 0.6)
  );
  const bounded = Math.round(Math.min(maximum, Math.max(REFERENCE_PANE_MIN_WIDTH, width)));
  referencePaneWidth = bounded;
  // Variable CSS (no flex-basis inline): en modo apilado el ancho no aplica y
  // la regla de la media query puede ignorarlo sin pelearse con un inline.
  // Va en la raíz para que la navegación flotante de la nota también la lea.
  document.documentElement.style.setProperty("--reference-pane-width", `${bounded}px`);
  referencePaneResizer.setAttribute("aria-valuenow", String(bounded));
  referencePaneResizer.setAttribute("aria-valuemax", String(maximum));
  if (persist) {
    localStorage.setItem("sinnotas-reference-pane-width", String(bounded));
  }
}

const storedReferencePaneWidth = Number(
  localStorage.getItem("sinnotas-reference-pane-width")
);
if (Number.isFinite(storedReferencePaneWidth) && storedReferencePaneWidth > 0) {
  setReferencePaneWidth(storedReferencePaneWidth);
}

referencePaneResizer?.addEventListener("pointerdown", (event) => {
  if (event.button !== 0 || !referencePane) return;
  if (window.matchMedia(`(max-width: ${REFERENCE_STACK_BREAKPOINT}px)`).matches) return;
  event.preventDefault();
  referenceResizeActive = true;
  referenceResizeStartX = event.clientX;
  referenceResizeStartWidth = referencePane.getBoundingClientRect().width;
  document.body.classList.add("reference-resizing");
  // El editor vecino es contenteditable y `user-select:none` no siempre basta:
  // bloquear selectstart/dragstart evita el cuadro de selección al arrastrar.
  document.addEventListener("selectstart", blockNativeSelection, true);
  document.addEventListener("dragstart", blockNativeSelection, true);
  window.getSelection()?.removeAllRanges();
  referencePaneResizer.setPointerCapture(event.pointerId);
});

referencePaneResizer?.addEventListener("pointermove", (event) => {
  if (!referenceResizeActive) return;
  // El panel está a la derecha: arrastrar hacia la izquierda lo ensancha.
  setReferencePaneWidth(
    referenceResizeStartWidth - (event.clientX - referenceResizeStartX)
  );
});

function finishReferenceResize(event: PointerEvent): void {
  if (!referenceResizeActive) return;
  referenceResizeActive = false;
  document.body.classList.remove("reference-resizing");
  document.removeEventListener("selectstart", blockNativeSelection, true);
  document.removeEventListener("dragstart", blockNativeSelection, true);
  if (referencePaneWidth > 0) setReferencePaneWidth(referencePaneWidth, true);
  if (referencePaneResizer?.hasPointerCapture(event.pointerId)) {
    referencePaneResizer.releasePointerCapture(event.pointerId);
  }
}

referencePaneResizer?.addEventListener("pointerup", finishReferenceResize);
referencePaneResizer?.addEventListener("pointercancel", finishReferenceResize);
referencePaneResizer?.addEventListener("keydown", (event) => {
  if (!referencePane) return;
  const current = referencePane.getBoundingClientRect().width;
  const step = event.shiftKey ? 40 : 10;
  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    event.preventDefault();
    setReferencePaneWidth(current + (event.key === "ArrowLeft" ? step : -step), true);
  } else if (event.key === "Home" || event.key === "End") {
    event.preventDefault();
    setReferencePaneWidth(
      event.key === "Home" ? REFERENCE_PANE_MIN_WIDTH : REFERENCE_PANE_MAX_WIDTH,
      true
    );
  }
});

function persistReferenceNoteTitles(): void {
  const titles = referenceNoteTitles
    .map((title) => title.trim())
    .filter((title, index, all) => Boolean(title) && all.indexOf(title) === index)
    .slice(0, MAX_REFERENCE_NOTES);
  try {
    localStorage.setItem(SPLIT_REFERENCE_LIST_KEY, JSON.stringify(titles));
    localStorage.removeItem(SPLIT_REFERENCE_KEY);
  } catch {
    // La selección sigue funcionando durante la sesión.
  }
}

/** Pinta una nota como texto enriquecido; doble clic (o Enter) edita el bloque. */
function renderReferenceBlocks(
  nodes: BlockNode[],
  container: HTMLElement,
  page: PageData,
  depth = 0
): void {
  nodes.forEach((node) => {
    const wrapper = document.createElement("div");
    wrapper.className = "reference-block";
    wrapper.style.setProperty("--reference-depth", String(Math.min(depth, 12)));

    if (node.type === "image") {
      const image = document.createElement("div");
      image.className = "reference-block-image";
      image.textContent = `🖼 ${node.imageAlt?.trim() || "Imagen"}`;
      wrapper.appendChild(image);
    } else {
      const content = document.createElement("div");
      content.className = "reference-block-content markdown-rendered";
      content.dataset.blockId = node.id;
      content.dataset.placeholder = translate("Escribe algo...");
      paintReferenceBlock(content, node);
      content.tabIndex = 0;
      content.setAttribute("role", "button");
      content.setAttribute("aria-label", translate("Editar bloque de referencia"));
      content.title = translate("Doble clic para editar");
      content.addEventListener("click", () => mountReferenceBlockEditor(content, node, page));
      content.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== "F2") return;
        if (content.dataset.editing === "true") return;
        event.preventDefault();
        mountReferenceBlockEditor(content, node, page);
      });
      wrapper.appendChild(content);
    }

    if (node.children.length > 0) {
      const children = document.createElement("div");
      children.className = "reference-children";
      renderReferenceBlocks(node.children, children, page, depth + 1);
      if (children.childElementCount > 0) wrapper.appendChild(children);
    }

    if (wrapper.childElementCount > 0) container.appendChild(wrapper);
  });
}

/** Cursor pendiente tras una operación estructural en una referencia. */
let referenceCursor: { pageId: string; blockId: string; offset: number } | null = null;

/** Elemento editable de un bloque de referencia (por id estable). */
function referenceBlockElement(blockId: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(
    `.reference-block-content[data-block-id="${CSS.escape(blockId)}"]`
  );
}

/** Vista formateada y saneada del bloque (fuera de edición). */
function paintReferenceBlock(content: HTMLElement, node: BlockNode): void {
  content.innerHTML = sanitizeHtml(
    renderMarkdownToHtml(splitBlockProperties(node.content).text)
  );
}

/**
 * Convierte un bloque de referencia en editor de texto con el mismo modelo que
 * la nota en foco: Markdown crudo mientras se edita, guardado por la ruta del
 * vault y operaciones de árbol compartidas (Enter, Tab, Backspace).
 */
function mountReferenceBlockEditor(
  content: HTMLElement,
  node: BlockNode,
  page: PageData,
  offset?: number
): void {
  if (content.dataset.editing === "true") return;
  content.dataset.editing = "true";
  content.contentEditable = "true";
  content.spellcheck = false;
  content.setAttribute("role", "textbox");
  content.setAttribute("aria-multiline", "true");
  content.textContent = splitBlockProperties(node.content).text;
  content.focus();
  setCaretOffset(content, offset ?? content.textContent.length);

  const controller = new AbortController();
  const { signal } = controller;
  content.addEventListener(
    "input",
    () => {
      setVisibleBlockContent(node, serializeEditorContent(content));
      vault.scheduleSavePage(page);
    },
    { signal }
  );
  content.addEventListener(
    "paste",
    (event) => {
      event.preventDefault();
      const text = event.clipboardData?.getData("text/plain") ?? "";
      document.execCommand("insertText", false, text);
    },
    { signal }
  );
  content.addEventListener(
    "keydown",
    (event) => handleReferenceBlockKeyDown(event, page, node, content),
    { signal }
  );
  content.addEventListener(
    "blur",
    () => {
      controller.abort();
      content.dataset.editing = "false";
      content.contentEditable = "false";
      content.setAttribute("role", "button");
      void vault.flushPendingSaves();
      paintReferenceBlock(content, node);
    },
    { signal }
  );
}

/** Restaura foco y cursor tras reconstruir las ranuras. */
function focusReferenceBlock(page: PageData, blockId: string, offset: number): void {
  referenceCursor = { pageId: page.id, blockId, offset };
  requestAnimationFrame(() => {
    const cursor = referenceCursor;
    if (!cursor || cursor.blockId !== blockId) return;
    referenceCursor = null;
    const element = referenceBlockElement(blockId);
    const location = findNodeLocation(page.blocks, blockId);
    if (!element || !location) return;
    mountReferenceBlockEditor(element, location.parentList[location.index], page, offset);
  });
}

/** Enter/Tab/Backspace con las mismas operaciones de árbol del editor. */
function handleReferenceBlockKeyDown(
  event: KeyboardEvent,
  page: PageData,
  node: BlockNode,
  editor: HTMLElement
): void {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    const result = splitBlock(page.blocks, node.id, getCaretOffset(editor));
    if (!result) return;
    page.blocks = result.newTree;
    void vault.savePage(page);
    renderReferenceSlots();
    focusReferenceBlock(page, result.newBlockId, 0);
    return;
  }
  if (event.key === "Tab") {
    event.preventDefault();
    const offset = getCaretOffset(editor);
    const tree = event.shiftKey
      ? outdentBlock(page.blocks, node.id)
      : indentBlock(page.blocks, node.id);
    if (!tree) return;
    page.blocks = tree;
    void vault.savePage(page);
    renderReferenceSlots();
    focusReferenceBlock(page, node.id, offset);
    return;
  }
  if (event.key === "Backspace" && getCaretOffset(editor) === 0) {
    event.preventDefault();
    const result = deleteOrMergeBlock(page.blocks, node.id);
    if (!result) return;
    page.blocks = result.newTree;
    void vault.savePage(page);
    renderReferenceSlots();
    if (result.targetFocusId) {
      focusReferenceBlock(page, result.targetFocusId, result.cursorOffset);
    }
  }
}

function referencePageChoices(): PageData[] {
  return vault
    .getPages()
    .filter((page) => page.title !== currentPage.title)
    .slice()
    .sort((a, b) =>
      pageDisplayTitle(a).localeCompare(pageDisplayTitle(b), currentLanguage(), {
        numeric: true,
        sensitivity: "base",
      })
    );
}

function referencePageMatches(query: string): PageData[] {
  const tokens = fold(query).split(/\s+/).filter(Boolean);
  const pages = referencePageChoices();
  if (tokens.length === 0) return pages;
  return pages.filter((page) => {
    const haystack = fold(`${pageDisplayTitle(page)}\u0000${page.title}\u0000${page.path}`);
    return tokens.every((token) => haystack.includes(token));
  });
}

function updateReferencePaneChrome(): void {
  if (referencePaneCount) {
    const count = referenceNoteTitles.filter(Boolean).length;
    referencePaneCount.textContent = `${count}/${MAX_REFERENCE_NOTES}`;
  }
  if (btnAddReferencePane) {
    btnAddReferencePane.hidden = referenceNoteTitles.length >= MAX_REFERENCE_NOTES;
    btnAddReferencePane.disabled = referenceNoteTitles.length >= MAX_REFERENCE_NOTES;
  }
}

function selectReferenceNote(index: number, title: string): void {
  if (index < 0 || index >= referenceNoteTitles.length) return;
  referenceNoteTitles[index] = title;
  persistReferenceNoteTitles();
  renderReferenceSlots();
}

/** Crea el buscador de una ranura de referencia con resultados filtrados. */
function createReferenceNotePicker(
  index: number,
  selectedTitle: string,
  actions: HTMLElement[] = []
): HTMLElement {
  const picker = document.createElement("div");
  picker.className = "reference-note-picker";

  // El valor guardado es el título interno; en el buscador mostramos el mismo
  // título legible que aparece en la lista (p. ej. la fecha de un diario).
  const selectedPage = selectedTitle ? vault.getPageByTitle(selectedTitle) : null;
  const selectedDisplayTitle = selectedPage
    ? pageDisplayTitle(selectedPage)
    : selectedTitle;

  const search = document.createElement("div");
  search.className = "reference-note-search";

  const icon = document.createElement("span");
  icon.className = "reference-note-search-icon";
  icon.innerHTML =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>';

  const input = document.createElement("input");
  input.type = "search";
  input.className = "reference-note-search-input";
  input.placeholder = translate("Buscar nota de referencia…");
  input.setAttribute("aria-label", translate("Buscar nota de referencia"));
  input.autocomplete = "off";
  input.spellcheck = false;
  input.value = selectedDisplayTitle;
  if (selectedDisplayTitle) input.title = selectedDisplayTitle;

  const results = document.createElement("div");
  results.className = "reference-note-results";
  results.setAttribute("role", "listbox");
  results.hidden = true;

  // La ranura recorta su contenido: limitar la altura de la lista al espacio
  // real evita que las últimas opciones queden fuera de la vista.
  const fitResultsToSlot = (): void => {
    const slot = picker.closest(".reference-slot");
    const top = results.getBoundingClientRect().top;
    const bottom = slot ? slot.getBoundingClientRect().bottom : window.innerHeight;
    const available = bottom - top - 8;
    results.style.maxHeight = `${Math.max(72, Math.min(230, available))}px`;
  };

  let activeChoices: PageData[] = [];

  const hideResults = (): void => {
    results.hidden = true;
    results.replaceChildren();
  };

  const choose = (title: string): void => {
    hideResults();
    const page = vault.getPageByTitle(title);
    const displayTitle = page ? pageDisplayTitle(page) : title;
    input.value = displayTitle;
    input.title = displayTitle;
    selectReferenceNote(index, title);
  };

  const renderResults = (query: string): void => {
    activeChoices = referencePageMatches(query);
    results.replaceChildren();
    if (activeChoices.length === 0) {
      const empty = document.createElement("div");
      empty.className = "reference-note-results-empty";
      empty.textContent = translate("No hay notas coincidentes.");
      results.appendChild(empty);
      results.hidden = false;
      fitResultsToSlot();
      return;
    }

    // Solo se monta un trozo de la lista: con vaults grandes crear un botón
    // por nota congelaba la interfaz al enfocar el buscador.
    const createOption = (page: PageData): HTMLButtonElement => {
      const option = document.createElement("button");
      option.type = "button";
      option.className = "reference-note-option";
      option.setAttribute("role", "option");
      option.setAttribute("aria-selected", String(page.title === selectedTitle));
      const label = document.createElement("span");
      label.className = "reference-note-option-title";
      label.textContent = pageDisplayTitle(page);
      const meta = document.createElement("span");
      meta.className = "reference-note-option-meta";
      meta.textContent = page.isJournal ? translate("Diario") : translate("Página");
      option.append(label, meta);
      // `pointerdown` evita que el blur del input cierre la lista antes del clic.
      option.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        choose(page.title);
      });
      return option;
    };

    let shown = 0;
    const appendChunk = (): void => {
      const more = results.querySelector<HTMLButtonElement>(".reference-note-more");
      if (more) more.remove();
      const chunk = activeChoices.slice(shown, shown + REFERENCE_RESULTS_CHUNK);
      chunk.forEach((page) => results.appendChild(createOption(page)));
      shown += chunk.length;
      if (shown < activeChoices.length) {
        const moreButton = document.createElement("button");
        moreButton.type = "button";
        moreButton.className = "reference-note-more";
        moreButton.textContent = translate("Mostrar más") +
          ` (${activeChoices.length - shown})`;
        moreButton.addEventListener("pointerdown", (event) => event.preventDefault());
        moreButton.addEventListener("click", (event) => {
          event.preventDefault();
          event.stopPropagation();
          appendChunk();
          fitResultsToSlot();
        });
        results.appendChild(moreButton);
      }
    };
    appendChunk();
    results.hidden = false;
    fitResultsToSlot();
  };

  let searchDebounce: number | null = null;
  input.addEventListener("focus", () => {
    if (selectedDisplayTitle && input.value === selectedDisplayTitle) input.select();
    renderResults("");
  });
  input.addEventListener("input", () => {
    if (searchDebounce !== null) window.clearTimeout(searchDebounce);
    searchDebounce = window.setTimeout(() => renderResults(input.value), 120);
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      const first = activeChoices[0];
      if (first && !results.hidden) choose(first.title);
    } else if (event.key === "Escape") {
      hideResults();
      input.value = selectedDisplayTitle;
      input.title = selectedDisplayTitle;
      input.blur();
    }
  });
  input.addEventListener("blur", () => {
    window.setTimeout(hideResults, 120);
  });

  search.append(icon, input, ...actions);
  picker.append(search, results);
  return picker;
}

function createReferenceSlot(index: number, selectedTitle: string): HTMLElement {
  const slot = document.createElement("section");
  slot.className = "reference-slot";
  slot.dataset.referenceIndex = String(index);
  slot.setAttribute("aria-label", `${translate("Nota de referencia")} ${index + 1}`);

  const header = document.createElement("header");
  header.className = "reference-slot-header";

  const label = document.createElement("span");
  label.className = "reference-slot-label";
  label.textContent = `${translate("Referencia")} ${index + 1}`;

  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "btn-icon reference-slot-remove";
  remove.title = translate("Quitar nota de referencia");
  remove.setAttribute("aria-label", translate("Quitar nota de referencia"));
  remove.textContent = "×";
  remove.addEventListener("click", () => {
    referenceNoteTitles.splice(index, 1);
    if (referenceNoteTitles.length === 0) referenceNoteTitles = [""];
    persistReferenceNoteTitles();
    renderReferenceSlots();
  });

  header.append(label);

  // La × vive en la misma línea que el buscador, no en la cabecera.
  const picker = createReferenceNotePicker(index, selectedTitle, [remove]);

  const body = document.createElement("div");
  body.className = "reference-slot-body";

  const page = selectedTitle ? vault.getPageByTitle(selectedTitle) : null;
  if (!selectedTitle) {
    const empty = document.createElement("div");
    empty.className = "reference-pane-empty";
    empty.textContent = translate("Busca y elige una nota para verla aquí.");
    body.appendChild(empty);
  } else if (!page) {
    const missing = document.createElement("div");
    missing.className = "reference-pane-empty";
    missing.textContent = translate("Esta nota ya no existe en la bóveda.");
    body.appendChild(missing);
  } else {
    const pageBody = document.createElement("div");
    pageBody.className = "reference-page";
    renderReferenceBlocks(page.blocks, pageBody, page);
    if (pageBody.childElementCount === 0) {
      const empty = document.createElement("div");
      empty.className = "reference-pane-empty";
      empty.textContent = translate("Esta nota no tiene contenido.");
      body.appendChild(empty);
    } else {
      body.appendChild(pageBody);
    }
  }

  // En arranque metadata-only los bloques pueden no estar residentes: sin
  // esta rehidratación, "ver sin truncar" mostraría una nota vacía.
  if (page && page.blocksLoaded === false) {
    void vault.ensurePageLoaded(page).then(() => {
      if (referenceNoteTitles[index] === selectedTitle && referencePane && !referencePane.hidden) {
        renderReferenceSlots();
      }
    }).catch((error: unknown) => {
      console.error("No se pudo cargar la nota de referencia:", error);
    });
  }

  slot.append(header, picker, body);
  return slot;
}

function renderReferenceSlots(): void {
  if (!referenceSlots) return;
  referenceSlots.replaceChildren();
  referenceNoteTitles.forEach((title, index) => {
    referenceSlots.appendChild(createReferenceSlot(index, title));
  });
  updateReferencePaneChrome();
}

/** Carga las notas de referencia elegidas en el panel derecho. */
function renderReferencePane(title?: string): void {
  if (!referencePane) return;
  if (title) {
    const clean = title.trim();
    if (clean && clean !== currentPage.title && !referenceNoteTitles.includes(clean)) {
      if (referenceNoteTitles.length === 0) {
        referenceNoteTitles = [clean];
      } else if (!referenceNoteTitles[0]) {
        referenceNoteTitles[0] = clean;
      } else if (referenceNoteTitles.length < MAX_REFERENCE_NOTES) {
        referenceNoteTitles.push(clean);
      } else {
        referenceNoteTitles[0] = clean;
      }
    }
  }
  if (referenceNoteTitles.length === 0) referenceNoteTitles = [""];
  if (referenceNoteTitles.length > MAX_REFERENCE_NOTES) {
    referenceNoteTitles = referenceNoteTitles.slice(0, MAX_REFERENCE_NOTES);
  }
  persistReferenceNoteTitles();
  renderReferenceSlots();
}

function openReferencePane(title?: string): void {
  if (!splitViewEnabled() || !referencePane) return;
  // El PDF lateral ya ocupa el costado del editor.
  if (document.body.classList.contains("pdf-editor-split-active")) return;
  document.body.classList.add("editor-split-active");
  referencePane.hidden = false;
  if (referencePaneResizer) referencePaneResizer.hidden = false;
  btnSplitView?.classList.add("active");
  btnSplitView?.setAttribute("aria-pressed", "true");
  localStorage.setItem(SPLIT_OPEN_KEY, "true");
  renderReferencePane(title);
  // En modo apilado (ventana estrecha) el panel va arriba del editor: si el
  // usuario estaba desplazado en la nota, hay que traerlo a la vista.
  if (window.matchMedia(`(max-width: ${REFERENCE_STACK_BREAKPOINT}px)`).matches) {
    requestAnimationFrame(() => referencePane.scrollIntoView({ block: "nearest" }));
  }
  noteScrollNav?.refresh();
}

function closeReferencePane(): void {
  if (!referencePane) return;
  document.body.classList.remove("editor-split-active");
  referencePane.hidden = true;
  if (referencePaneResizer) referencePaneResizer.hidden = true;
  btnSplitView?.classList.remove("active");
  btnSplitView?.setAttribute("aria-pressed", "false");
  localStorage.setItem(SPLIT_OPEN_KEY, "false");
  hideReferenceGraph();
  noteScrollNav?.refresh();
}

let referenceGraphView: GraphView | null = null;
let referenceGraphRun = 0;
/** Última nota pintada en el grafo de la sidebar (evita renders redundantes). */
let referenceGraphOrigin: string | null = null;

/** Dibuja en la sidebar derecha la vecindad de 1 salto de la nota abierta. */
async function renderReferenceGraph(): Promise<void> {
  if (!referenceGraphSection || referenceGraphSection.hidden) return;
  if (referenceGraphSection.classList.contains("is-collapsed")) return;
  if (!referenceGraphView) {
    referenceGraphView = new GraphView("reference-graph-canvas", (title) => {
      loadPage(title);
    });
  }
  const run = ++referenceGraphRun;
  const edges = await buildGraphEdges();
  if (run !== referenceGraphRun || !referenceGraphView) return;
  const origin = currentPage?.title ?? null;
  referenceGraphView.updateData(
    referenceGraphPages(vault.getPages(), origin, edges ?? undefined),
    edges ?? undefined
  );
  referenceGraphView.resetView();
  if (origin) {
    referenceGraphView.selectNode(origin);
    referenceGraphView.centerOn(origin);
  }
  referenceGraphView.resize();
  referenceGraphOrigin = origin;
}

/**
 * Al cambiar de nota en el editor, el grafo de la sidebar debe seguir a la
 * nota abierta. Se llama desde renderEditor(), punto común de loadPage,
 * openPage, historial y restauración; con el panel cerrado no hace nada.
 */
function refreshReferenceGraphForCurrentPage(): void {
  if (!referenceGraphSection || referenceGraphSection.hidden) return;
  if (referenceGraphSection.classList.contains("is-collapsed")) return;
  if ((currentPage?.title ?? null) === referenceGraphOrigin) return;
  void renderReferenceGraph();
}

/** Abre las referencias con el grafo en la parte superior. */
function showReferenceGraph(): void {
  if (!referenceGraphSection || !splitViewEnabled()) return;
  openReferencePane();
  referenceGraphSection.hidden = false;
  void renderReferenceGraph();
  noteScrollNav?.refresh();
}

function hideReferenceGraph(): void {
  if (referenceGraphSection) referenceGraphSection.hidden = true;
  referenceGraphRun += 1;
}

btnToggleReferenceGraph?.addEventListener("click", () => {
  if (!referenceGraphSection) return;
  const collapsed = referenceGraphSection.classList.toggle("is-collapsed");
  const label = translate(collapsed ? "Mostrar grafo" : "Ocultar grafo");
  btnToggleReferenceGraph.title = label;
  btnToggleReferenceGraph.setAttribute("aria-label", label);
  btnToggleReferenceGraph.setAttribute("aria-expanded", String(!collapsed));
  if (!collapsed) void renderReferenceGraph();
  noteScrollNav?.refresh();
});

/** Restaura el panel tras recargar; solo si el flag sigue activo. */
function restoreEditorSplitView(): void {
  if (!btnSplitView) return;
  // En el editor completo de Android el botón está oculto por CSS; tampoco
  // debe reaparecer el panel de referencias guardado de otra sesión.
  if (document.body.classList.contains("mobile-full-editor")) return;
  if (!splitViewEnabled()) {
    btnSplitView.hidden = true;
    return;
  }
  if (localStorage.getItem(SPLIT_OPEN_KEY) !== "true") return;
  requestAnimationFrame(() => showReferenceGraph());
}

btnSplitView?.addEventListener("click", () => {
  if (!referencePane) return;
  // Una sola acción «Ver referencias»: abre la sidebar derecha con el grafo
  // de la nota actual arriba y las notas vinculadas debajo.
  if (referencePane.hidden) showReferenceGraph();
  else closeReferencePane();
});
btnCloseReferencePane?.addEventListener("click", closeReferencePane);
btnAddReferencePane?.addEventListener("click", () => {
  if (referenceNoteTitles.length >= MAX_REFERENCE_NOTES) return;
  referenceNoteTitles.push("");
  renderReferenceSlots();
});

if (!splitViewEnabled() && btnSplitView) btnSplitView.hidden = true;
btnSplitView?.setAttribute("aria-pressed", String(!referencePane?.hidden));

function highlightDropdownItem(index: number) {

  const items = searchResultsDropdown.querySelectorAll<HTMLDivElement>(".search-dropdown-item");
  if (items.length === 0) return;

  items.forEach((it, idx) => {
    it.classList.toggle("selected", idx === index);
  });
  selectedDropdownIndex = index;
}

sidebarSearchInput.addEventListener("input", updateOmnibarDropdown);

sidebarSearchInput.addEventListener("keydown", (e: KeyboardEvent) => {
  const items = searchResultsDropdown.querySelectorAll<HTMLDivElement>(".search-dropdown-item");

  if (e.key === "ArrowDown") {
    e.preventDefault();
    if (items.length > 0) {
      const next = (selectedDropdownIndex + 1) % items.length;
      highlightDropdownItem(next);
      items[next].scrollIntoView({ block: "nearest" });
    }
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    if (items.length > 0) {
      const prev = (selectedDropdownIndex - 1 + items.length) % items.length;
      highlightDropdownItem(prev);
      items[prev].scrollIntoView({ block: "nearest" });
    }
  } else if (e.key === "Enter") {
    e.preventDefault();
    if (items.length > 0 && selectedDropdownIndex < items.length) {
      items[selectedDropdownIndex].click();
    } else {
      const title = sidebarSearchInput.value.trim();
      if (title) {
        const newPage = vault.createPage(title);
        clearSidebarSearchInput();
        closeSearchResults(true);
        loadPage(newPage.title);
      }
    }
  } else if (matchesShortcut(e, "escape")) {
    closeSearchResults();
  }
});

window.addEventListener("click", (e) => {
  if (!sidebarSearchInput.contains(e.target as Node) && !searchResultsDropdown.contains(e.target as Node)) {
    closeSearchResults();
  }
});

/* ==================== GLOBAL KEYBOARD SHORTCUTS ==================== */
window.addEventListener("keydown", (e: KeyboardEvent) => {
  if (matchesShortcut(e, "findInNote")) {
    const target = e.target instanceof HTMLElement ? e.target : null;
    const inAnotherField =
      target !== null &&
      target !== noteFindInput &&
      (target.matches("input, textarea, select") ||
        (target.isContentEditable && !target.closest("#view-editor")));
    if (noteFindAvailable() && !hasMountedModal() && !inAnotherField) {
      e.preventDefault();
      e.stopPropagation();
      openNoteFind();
      return;
    }
  }

  if (matchesShortcut(e, "escape") && noteFindBar && !noteFindBar.hidden) {
    e.preventDefault();
    closeNoteFind();
    return;
  }

  if (matchesShortcut(e, "shortcuts")) {
    // No abrir atajos encima de otro diálogo (ajustes, historial, etc.).
    if (hasMountedModalExcept(shortcutsModalOverlay)) return;
    e.preventDefault();
    toggleShortcutsModal();
    return;
  }

  if (matchesShortcut(e, "escape") && wikilinkAutocompleteMenu && !wikilinkAutocompleteMenu.hidden) {
    hideWikilinkAutocomplete();
  }
  if (matchesShortcut(e, "escape") && slashMenu && !slashMenu.hidden) {
    hideSlashMenu();
  }
  if (matchesShortcut(e, "sidebar")) {
    e.preventDefault();
    toggleSidebar();
    return;
  }

  if (matchesShortcut(e, "searchPage")) {
    e.preventDefault();
    if (sidebarLeft.classList.contains("is-collapsed")) {
      toggleSidebar();
    }
    setSidebarPanel("search");
    focusSidebarSearch();
    return;
  }

  if (matchesShortcut(e, "escape")) {
    closeAllModalOverlays();
    hideAllContextMenus();
    closeSearchResults();
  }

  // No interceptar atajos de flashcards mientras se escribe en un campo editable
  // (evita que una tecla tecleada en un input/ editor salte o califique tarjetas).
  const flashcardKeyboardTarget = e.target;
  const isTypingInField =
    flashcardKeyboardTarget instanceof HTMLElement &&
    (flashcardKeyboardTarget.matches("input, textarea, select") ||
      flashcardKeyboardTarget.isContentEditable);

  if (currentView === "flashcards" && !flashcardExplorerActive && !isTypingInField) {
    if (matchesShortcut(e, "revealAnswer") && !flashcardsManager.isRevealed()) {
      e.preventDefault();
      handleRevealAnswer();
      return;
    }
    if (flashcardsManager.isRevealed()) {
      const [keyAgain, keyHard, keyGood, keyEasy] = normalizeRatingKeys([
        flashcardKeyAgain.value,
        flashcardKeyHard.value,
        flashcardKeyGood.value,
        flashcardKeyEasy.value,
      ]);
      const pressed = e.key.toLowerCase();

      if (pressed === keyAgain) applyFSRSRating(1);
      else if (pressed === keyHard) applyFSRSRating(2);
      else if (pressed === keyGood) applyFSRSRating(3);
      else if (pressed === keyEasy) applyFSRSRating(4);
    }
  }
}, true);

/* ==================== SINCRONIZACIÓN ENTRE DISPOSITIVOS ==================== */
let vaultSyncInFlight = false;
let lastVaultSyncAt = 0;
let vaultFocusSyncTimer: number | null = null;

/**
 * Baseline de sincronización con disco (ver synchronizeVaultFromDisk): se
 * estampa con cada `load_vault` y con cada delta externo aplicado.
 */
interface VaultSyncBaseline {
  /** Fingerprint del backend al estampar (null: desconocido). */
  fingerprint: number | null;
  /** Revision externa del runtime al estampar (deltas del watcher). */
  externalRevision: number;
  /** vault.getOwnWriteEpoch() al estampar (ediciones propias de la sesión). */
  ownWriteEpoch: number;
}
const vaultSyncBaseline: VaultSyncBaseline = {
  fingerprint: null,
  externalRevision: -1,
  ownWriteEpoch: 0,
};

/** Estampa el baseline tras una carga completa (`load_vault`). */
function stampVaultSyncBaseline(snapshot: VaultSnapshot): void {
  vaultSyncBaseline.fingerprint = snapshot.fingerprint ?? null;
  vaultSyncBaseline.externalRevision = snapshot.externalRevision ?? -1;
  vaultSyncBaseline.ownWriteEpoch = vault.getOwnWriteEpoch();
}

/**
 * Una vuelta desde otra ventana puede disparar `focus` y `visibilitychange` a
 * la vez. Se unifican en una sola sincronización diferida: así no se lanza un
 * `load_vault` doble ni se reescribe la tarjeta activa dos veces (T18).
 */
function scheduleVaultFocusSync(): void {
  if (document.hidden) return;
  if (currentView !== "flashcards" && currentView !== "editor") return;
  if (vaultFocusSyncTimer !== null) window.clearTimeout(vaultFocusSyncTimer);
  vaultFocusSyncTimer = window.setTimeout(() => {
    vaultFocusSyncTimer = null;
    if (document.hidden) return;
    if (currentView !== "flashcards" && currentView !== "editor") return;
    // El editor de oclusiones mide la imagen viva: no recargar debajo.
    if (!imageOcclusionOverlay.hidden) return;
    void synchronizeVaultFromDisk({ notify: false }).then((changed) => {
      if (changed || currentView !== "flashcards" || flashcardLoading) return;
      // Al volver puede haber vencido una tarjeta mientras la ventana estaba
      // en segundo plano; reconstruir la cola sin salir de la sesión (T23).
      if (!flashcardsManager.getCurrentCard() && !flashcardExplorerActive) {
        refreshDueFlashcardQueue();
      }
    });
  }, 300);
}


/**
 * Vuelve a leer la bóveda desde disco y aplica cambios externos (por ejemplo,
 * repasos hechos en el móvil). Antes de leer se vacían las escrituras
 * pendientes para no pisar una edición local. Solo se usa estando en
 * Flashcards, de modo que nunca interrumpe la escritura en el editor.
 */
async function synchronizeVaultFromDisk(options: { notify?: boolean; force?: boolean } = {}): Promise<boolean> {
  if (!isTauri() || isVaultSwitching || vaultSyncInFlight) return false;
  if (!options.force && Date.now() - lastVaultSyncAt < 1500) return false;
  if (currentView !== "flashcards" && currentView !== "editor") return false;

  vaultSyncInFlight = true;
  // No appendDueCards mientras se recarga/rescanea; startFlashcardsSession reconstruye cola.
  clearFlashcardDueRecheck();
  updateReviewHistoryButtons();
  try {
    // 1) Volcar escrituras propias pendientes: el disco queda igualado a la
    //    sesión y `ownWriteEpoch` avanza (solo si escribió algo).
    //    No `load_vault` antes de `savePage` + `reviewProgress.record`.
    //    Incluye los guardados DIFERIDOS del editor (debounce de 300 ms):
    //    recargar de disco con ellos pendientes los descartaba en memoria
    //    (las oclusiones recién creadas desaparecían hasta reiniciar).
    await vault.flushPendingSaves();
    await vault.flushPendingFileOperations();
    if (pendingReviewSave) await pendingReviewSave;
    await vault.flushPendingFileOperations();

    // 2) Cheque de frescura O(notas) en el backend. Reglas:
    //    - Revision externa igual al baseline => el watcher no reportó
    //      cambios ajenos desde la última estampada (y las ediciones propias
    //      ya están volcadas en el paso 1).
    //    - Fingerprint igual al baseline cubre el caso "sin ediciones
    //      propias, pero el editor de antes dejó el cache al día por vías
    //      que no suben la revision" (p. ej. guardar/borrar/renombrar
    //      propios): también saltamos.
    //    - Ediciones propias frenan el skip: explican un fingerprint que
    //      difiere aunque no haya cambios externos.
    if (!options.force) {
      let state: VaultSyncState | null = null;
      try {
        state = await invoke<VaultSyncState>("vault_sync_state");
      } catch (error) {
        console.error("vault_sync_state no disponible; se relee la bóveda:", error);
      }
      if (state) {
        const externalUnchanged = state.externalRevision === vaultSyncBaseline.externalRevision;
        const ownWritesSinceStamp = vault.getOwnWriteEpoch() !== vaultSyncBaseline.ownWriteEpoch;
        const fingerprintUnchanged =
          state.fingerprint !== null &&
          state.fingerprint === vaultSyncBaseline.fingerprint;
        if (externalUnchanged && (ownWritesSinceStamp || fingerprintUnchanged)) {
          lastVaultSyncAt = Date.now();
          if (options.notify) showToast(translate("La bóveda ya está sincronizada."));
          return false;
        }
      }
    }

    // 3) Recarga completa (camino lento, solo si hubo cambios externos).
    const snapshot = await invoke<VaultSnapshot>("load_vault", {
      rootPath: vault.getActiveRootPath(),
      metadataOnly: isMetadataOnlyBoot(),
    });
    lastVaultSyncAt = Date.now();
    stampVaultSyncBaseline(snapshot);

    const activePagePath = currentPage.path;
    // Si el editor tiene el foco, conserva bloque y caret al repintar.
    const focusedEditor =
      document.activeElement instanceof HTMLElement &&
      document.activeElement.classList.contains("block-editor")
        ? document.activeElement
        : null;
    const focusedBlockId = focusedEditor?.dataset.id ?? null;
    const focusedOffset = focusedEditor ? getCaretOffset(focusedEditor) : 0;
    clearResolvedImages();
    vault.replaceVault(snapshot.pages, snapshot.rootPath, snapshot.vaultName);
    // Si el watcher detectó que el disco se vació, se crea una nota en el vault
    // nuevo; si no, ensureNonEmpty no escribe nada.
    vault.ensureNonEmpty();
    flashcardLoader.invalidate();
    invalidateChasquiIndex();
    // El vault se recargó: releeer recientes para descartar rutas que dejaron
    // de existir en disco.
    loadRecentPages();
    // Los mazos también viajan con el vault: recargarlos si otro equipo los
    // cambió. No se pisa un editor con cambios sin guardar.
    await refreshFlashcardDecksFromVault(false);
    await reviewProgress.load(true);
    if (settingsOverlay.isConnected
      && document.querySelector<HTMLButtonElement>("[data-settings-tab].active")?.dataset.settingsTab === "focus") {
      renderFocusStatistics();
    }
    updateReviewHistoryButtons();
    renderFlashcardHeatmap();
    const nextPage =
      vault.getPages().find((page) => page.path === activePagePath) ||
      vault.getPageByTitle(currentPage.title) ||
      vault.getPages()[0];
    if (nextPage) {
      currentPage = nextPage;
      lastValidPageTitle = currentPage.title;
      if (isTauri()) {
        // FASE 4: el replaceVault limpió el LRU; la nota abierta vuelve a ir
        // pinned y rehidrata antes de seedear historial/renderizar.
        if (pinnedEditorPagePath) vault.unpinPage(pinnedEditorPagePath);
        pinnedEditorPagePath = currentPage.path;
        vault.pinPage(currentPage.path);
      }
    }
    documentHistory.clearAll();
    if (nextPage) {
      if (currentPage.blocksLoaded === false && isTauri()) {
        await vault.ensurePageLoaded(currentPage, { pin: true });
      }
      documentHistory.seed(currentPage.id, currentPage.blocks, currentPage.title);
    }
    renderSidebar();
    renderFlashcardPagesFilter(false);
    if (currentView === "flashcards") {
      // Un solo escaneo: antes se hacía `startFlashcardsSession()` y después
      // `refreshCard()`, recorriendo las 1.500 notas dos veces seguidas.
      // `Sincronizar cambios de bóveda` = sync + reset + rebuild; NO preserve
      // activeCard por defecto. `1 de N`; `preserve` solo si existe tras rebuild.
      await startFlashcardsSession();
    } else {
      // Editor: la nota abierta se repinta con lo releído del disco y se
      // devuelve el foco/caret al bloque donde estaba.
      renderEditor();
      if (focusedBlockId) {
        const restored = document.querySelector<HTMLElement>(
          `.block-editor[data-id="${focusedBlockId}"]`
        );
        if (restored) {
          restored.focus({ preventScroll: true });
          setCaretOffset(restored, focusedOffset);
        }
      }
    }
    if (snapshot.skipped && snapshot.skipped.length > 0) {
      showToast(`Se omitieron ${snapshot.skipped.length} notas (errores de lectura/permisos/tamaño).`);
    } else if (options.notify) {
      showToast(translate("Bóveda sincronizada con los últimos cambios."));
    }
    return true;
  } catch (error) {
    console.error("No se pudo sincronizar la bóveda desde disco:", error);
    if (options.notify) showToast(translate("No se pudo sincronizar la bóveda."));
    return false;
  } finally {
    vaultSyncInFlight = false;
    updateReviewHistoryButtons();
  }
}


function normalizeDeltaPath(path: string): string {
  return path.replace(/\\/g, "/").replace(/\/+$/, "");
}

let vaultCacheDeltaListenerReady = false;

/**
 * Escucha los cambios que el watcher nativo de Rust detecta fuera de la app
 * (por ejemplo, al editar el vault con otro editor). El delta llega ya
 * parseado y solo se aplica al vault en memoria.
 */
async function installVaultCacheDeltaListener(): Promise<void> {
  if (!isTauri() || vaultCacheDeltaListenerReady) return;
  try {
    await listen<VaultCacheDelta>("vault-cache-delta", ({ payload }) => {
      if (!payload || isVaultSwitching) return;
      const activeRoot = vault.getActiveRootPath();
      if (!activeRoot || normalizeDeltaPath(activeRoot) !== normalizeDeltaPath(payload.rootPath)) return;

      // Mientras se escribe en el editor, la nota abierta no se reemplaza:
      // el DOM y el cursor siguen mandando hasta el próximo guardado/recarga.
      const editingOpenPage = currentView === "editor" || currentView === "journals";
      const result = vault.applyExternalDelta(payload, {
        skipPaths: editingOpenPage ? [currentPage.path] : [],
      });
      if (!result.changed.length && !result.added.length && !result.removed.length) return;

      // El delta se aplicó en memoria: la revision del backend ya conoce
      // estos cambios externos; estampamos para que el cheque de frescura
      // de synchronizeVaultFromDisk no relea la bóveda entera.
      vaultSyncBaseline.externalRevision = payload.revision;
      vaultSyncBaseline.ownWriteEpoch = vault.getOwnWriteEpoch();

      // Sin invalidate(): applyExternalDelta sube los epochs de las notas
      // del delta, y las cachés incrementales (flashcards, Kanban, búsqueda)
      // reescanean solo esas notas en su próxima verificación de frescura.

      if (!editingOpenPage) {
        const previousPath = currentPage.path;
        const updated = vault.getPages().find((page) => page.path === previousPath);
        if (updated) {
          currentPage = updated;
          lastValidPageTitle = currentPage.title;
        } else if (result.removed.includes(previousPath)) {
          currentPage = vault.getPages()[0] || currentPage;
          lastValidPageTitle = currentPage.title;
        }
      }

      renderSidebar();
      if (currentView === "flashcards") {
        renderFlashcardPagesFilter(false);
      } else if (currentView === "kanban") {
        renderKanbanBoard();
      } else if (currentView === "all-pages") {
        renderAllPagesView();
      }

      // La evaluación de datos del grafo se agenda en el siguiente frame para
      // no competir con la física ni con la escritura del usuario. La
      // adyacencia ya no sale de escanear bloques en JS: se pide a Rust
      // (`graph_links`) vía applyGraphPages, que re-aplica la vecindad.
      if (currentView === "graph" && typeof requestAnimationFrame === "function") {
        requestAnimationFrame(() => {
          void applyGraphPages();
        });
      }
    });
    vaultCacheDeltaListenerReady = true;
  } catch (error) {
    console.error("No se pudo escuchar los cambios externos del vault:", error);
  }
}

function isAndroidDesktopRuntime(): boolean {
  const platform = (import.meta.env.TAURI_ENV_PLATFORM || "").toLowerCase();
  return isTauri() && (platform === "android" || /android/i.test(navigator.userAgent));
}

async function initializeNativeVault(): Promise<void> {
  if (!isTauri()) return;

  clearResolvedImages();
  let savedRootPath = vault.getActiveRootPath();
  if (isAndroidDesktopRuntime() && !savedRootPath) {
    try {
      savedRootPath = await invoke<string | null>("pick_vault_root");
    } catch (error) {
      console.error("No se pudo abrir el selector de bóvedas de Android:", error);
      showToast("No se pudo abrir el selector de carpetas. Se usará la bóveda interna.");
    }
  }
  try {
    const snapshot = await invoke<VaultSnapshot>("load_vault", {
      rootPath: savedRootPath,
      metadataOnly: isMetadataOnlyBoot(),
    });
    stampVaultSyncBaseline(snapshot);
    if (snapshot.pages.length > 0 || savedRootPath) {
      vault.replaceVault(snapshot.pages, snapshot.rootPath, snapshot.vaultName);
      flashcardLoader.invalidate();
      // La migración de revisiones se hace después del primer pintado.
      currentPage =
        vault.ensureNonEmpty() ??
        vault.getPageByTitle(currentPage.title) ??
        snapshot.pages[0] ??
        vault.getPages()[0];
      registerKnownVault(snapshot.rootPath, snapshot.vaultName);
      if (snapshot.skipped && snapshot.skipped.length > 0) {
        showToast(`Se omitieron ${snapshot.skipped.length} notas (errores de lectura/permisos/tamaño).`);
      }
      return;
    }

    vault.setActiveVault(snapshot.rootPath, snapshot.vaultName);
    registerKnownVault(snapshot.rootPath, snapshot.vaultName);
    const initialSaves = vault.getPages().map((page) => {
      if (!page.path.startsWith(snapshot.rootPath)) {
        page.path = `${snapshot.rootPath.replace(/[\\/]+$/, "")}/${page.path.replace(/^[\\/]+/, "")}`;
      }
      return vault.savePage(page);
    });
    await Promise.all(initialSaves);
    currentPage = vault.getPageByTitle(currentPage.title) || vault.getPages()[0];
    if (snapshot.skipped && snapshot.skipped.length > 0) {
      showToast(`Se omitieron ${snapshot.skipped.length} notas (errores de lectura/permisos/tamaño).`);
    }
  } catch (error) {
    console.error("No se pudo inicializar el almacenamiento del vault:", error);
    showToast("No se pudo acceder al vault local de la aplicación.");
  }
}

/** Ejecuta trabajo pesado después del primer pintado real. */
function scheduleAfterFirstPaint(task: () => void, delay = 0): void {
  const run = () => window.setTimeout(task, delay);
  if (typeof requestAnimationFrame === "function") {
    requestAnimationFrame(() => requestAnimationFrame(run));
  } else {
    window.setTimeout(task, delay);
  }
}

/**
 * Pinta una vez las vistas que aún no se han abierto, en tiempo ocioso. Así el
 * primer cambio de vista no paga a la vez el escaneo de datos y la creación
 * del DOM. No cambia la vista activa ni el historial de navegación.
 */
function schedulePrewarmHiddenViews(): void {
  if (!desktopReady) return;

  const tasks: Array<{ view: ViewType; run: () => void }> = [
    { view: "journals", run: renderJournalsView },
    { view: "all-pages", run: renderAllPagesView },
    { view: "kanban", run: renderKanbanBoard },
  ];
  const pending = tasks.filter((task) => task.view !== currentView);

  const scheduleNext = (): void => {
    if (pending.length === 0) return;
    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(runNext, { timeout: 3000 });
    } else {
      window.setTimeout(runNext, 120);
    }
  };

  const runNext = (): void => {
    const task = pending.shift();
    if (!task) return;
    if (task.view !== currentView) {
      try {
        task.run();
      } catch (error) {
        console.error(`No se pudo precalentar la vista ${task.view}:`, error);
      }
    }
    scheduleNext();
  };

  scheduleNext();
}

/**
 * Reemplaza los selectores desplegables nativos por el estilo de la app
 * (`CustomSelect`). Los controles siguen leyendo/escribiendo `select.value`
 * y escuchando "change", así que el resto del código no cambia.
 */
function migrateDesktopSelects(): void {
  migrateSelect(languageSelect);
  migrateSelect(systemFontSelect);
  migrateSelect(flashcardReviewOrderSelect);
  migrateSelect(flashcardLeechActionSelect);
  migrateSelect(flashcardRecalcActionSelect);
  migrateSelect(flashcardRecalcAnchorSelect);
  migrateSelect(flashcardFSRSDeckSelect);
  migrateSelect(flashcardPagesSort);
  migrateSelect(flashcardActiveDeckSelect);
  migrateSelect(flashcardDeckSwitcher);
  migrateSelect(flashcardHeatmapYearSelect);
  migrateSelect(fsrsClearTargetSelect);
  migrateSelect(flashcardClearTargetSelect);
  migrateSelect(imageOcclusionShapeSelect);
  migrateSelect(imageOcclusionModeSelect);
  migrateSelect(gamepadControllerTypeSelect);
  gamepadMappingSelects.forEach((select) => migrateSelect(select));
  migrateSelect(pomodoroFocusSaveModeInput);
  migrateSelect(pomodoroFocusDurationInput);
  migrateSelect(pomodoroBreakDurationInput);
  migrateSelect(pomodoroLongBreakDurationInput);
  migrateSelect(pomodoroSessionsBeforeLongBreakInput);
  if (appDialogScope) migrateSelect(appDialogScope);
}

/** Migra imágenes antiguas guardadas como data: en modo web a attachments. */
async function migrateWebDataUrlAttachments(): Promise<void> {
  if (isTauri()) return;
  const flag = "sinnotas-web-attachments-migrated-v1";
  if (localStorage.getItem(flag)) return;
  const jobs: Array<Promise<void>> = [];
  for (const page of vault.getPages()) {
    const walk = (blocks: BlockNode[]): void => {
      for (const block of blocks) {
        const firstLine = block.content.split(/\r?\n/, 1)[0].trim();
        if (block.type === "image" && /^data:image\//i.test(firstLine)) {
          const file = dataUrlToImageFile(firstLine);
          if (file) {
            const extension = (file.type.split("/")[1] || "png").replace("+xml", "");
            jobs.push(saveWebAttachment(file, extension).then((path) => {
              const [, ...rest] = block.content.split(/\r?\n/);
              block.content = [path, ...rest].join("\n");
              return vault.savePage(page);
            }));
          }
        }
        walk(block.children || []);
      }
    };
    walk(page.blocks || []);
  }
  try {
    await Promise.all(jobs);
  } finally {
    localStorage.setItem(flag, "1");
  }
  if (jobs.length > 0) renderBlocksTree();
}

/**
 * Instala una sola vez la imagen de la tarjeta de oclusión incluida en las
 * notas semilla. La ruta es la misma en web (attachment de IndexedDB) y en
 * Tauri (`assets/seed-occlusion.png` dentro de la bóveda). Un fallo no debe
 * impedir el arranque: la nota sigue siendo editable sin la imagen.
 */
async function ensureSeedImage(): Promise<void> {
  await installSeedImage({
    isTauri: isTauri(),
    // No tocar bóvedas del usuario que no traen las notas instaladas por defecto.
    hasSeedNote: () => vault.getPages().some((page) => page.id === "p-flashcards"),
    saveImage: async (fileName, bytes) => {
      await invoke("save_image", { fileName, bytes: Array.from(bytes) });
    },
    saveAttachment: saveWebAttachmentAt,
    onError: (error) => {
      console.warn("No se pudo instalar la imagen de ejemplo de la bóveda:", error);
    },
  });
}

async function initializeDesktopApp(): Promise<void> {
  migrateDesktopSelects();
  initThemeAndTypography();
  initNoteScrollNav();
  await initUpdateSettings();
  loadFlashcardProgressStats();
  scheduleFlashcardDailyReset();
  installFlashcardDailyResetWatchers();
  renderPomodoro();
  initSidebarState();
  await installVaultCacheDeltaListener();
  await initializeNativeVault();
  await migrateWebDataUrlAttachments();
  await ensureSeedImage();
  // La bóveda (web o nativa) ya está activa: cargar el registro de recientes
  // de este vault antes del primer renderSidebar().
  loadRecentPages();
  desktopReady = true;
  // Cargar los mazos del vault antes de la primera sesión de repaso. Si es la
  // primera vez, migra la selección antigua a un mazo "Selección anterior".
  await refreshFlashcardDecksFromVault(true);
  updateReviewHistoryButtons();

  // No bloquear el primer pintado esperando el diario de repasos. Los botones
  // de deshacer/rehacer se habilitan solos cuando termina la lectura.
  pomodoroStore.subscribe(() => renderPomodoro());
  void pomodoroStore.loadPomodoro().then(async () => {
    if (pomodoroState().status === "idle") await syncIdlePomodoroDuration();
    renderPomodoro();
    renderFocusStatistics();
  });
  const readSharedPomodoro = (): void => {
    if (document.hidden) return;
    void pomodoroStore.loadPomodoro(true).then(renderPomodoro).catch(() => undefined);
  };
  window.addEventListener("focus", readSharedPomodoro);
  document.addEventListener("visibilitychange", readSharedPomodoro);
  const reviewProgressReady = reviewProgress
    .load(true)
    .then(() => {
      updateReviewHistoryButtons();
      renderFlashcardHeatmap();
    })
    .catch((error) => {
      console.error("No se pudo cargar el historial de repasos:", error);
    });

  window.addEventListener("focus", scheduleVaultFocusSync);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) scheduleVaultFocusSync();
  });
  // Los diarios se crean únicamente cuando el usuario pulsa una fecha en el
  // calendario. Antes se creaba el diario de hoy en cada arranque, lo que
  // ensuciaba el vault y la lista de páginas sin intervención del usuario.
  renderSidebar();

  // Tras recargar la app, volver a la última nota y vista abierta en lugar de
  // abrir siempre la primera página (o un diario que no estaba en uso).
  const lastNavigation = readLastNavigation();
  let restored = false;
  if (lastNavigation) {
    const page = vault.getPages().find((candidate) => candidate.id === lastNavigation.pageId);
    if (page) {
      currentPage = page;
      restored = true;
    }
  }

  // FASE 4: la última nota abierta puede venir del boot de metadatos sin
  // bloques. Rehidratarla antes del primer render evita que el editor quede
  // vacío (y que parezca que sus bullets están colapsados) hasta la primera
  // interacción. También la dejamos pinned como hace `showEditorPage`.
  const pdfSplit = pdfEditorSplitPreferred();
  const willRenderEditor = shouldRenderEditorOnBoot(restored, lastNavigation, pdfSplit);
  if (needsEditorHydration(willRenderEditor, currentPage.blocksLoaded, isTauri())) {
    if (pinnedEditorPagePath) vault.unpinPage(pinnedEditorPagePath);
    pinnedEditorPagePath = currentPage.path;
    vault.pinPage(currentPage.path);
    currentPage = await vault.ensurePageLoaded(currentPage);
  }

  if (restored && lastNavigation) {
    if (lastNavigation.view === "editor") {
      renderEditor();
    } else {
      // Si el PDF recuerda el modo de edición en paralelo, el editor debe
      // estar pintado antes de mostrar ambos paneles.
      if (lastNavigation.view === "pdf" && pdfSplit) {
        renderEditor();
      }
      switchView(lastNavigation.view);
    }
  } else {
    renderEditor();
  }
  recordNavigationHistory();
  restoreEditorSplitView();
  updatePdfEditorSplitButton();

  scheduleAfterFirstPaint(() => {
    // Precarga de flashcards en segundo plano. Si el usuario entra antes en la
    // vista, `startFlashcardsSession` adelanta el escaneo y este temporizador
    // se convierte en un no-op.
    window.setTimeout(() => {
      if (!desktopReady) return;
      const pages = flashcardScanPages(vault.getPages());
      const version = vault.getVersionView();
      if (flashcardLoader.isFresh(pages, version, flashcardPageFilter) || flashcardLoader.isLoading()) return;
      runFlashcardScan({
        order: flashcardReviewOrder,
        allowedTitles: flashcardPageFilter ?? undefined,
        onDone: () => {
          renderFlashcardPagesFilter(false);
          if (flashcardExplorerActive) renderFlashcardExplorer();
        },
      });
    }, 1200);

    // Snapshots y migración no son necesarios para pintar ni editar.
    void vault
      .migrateLegacyRevisions()
      .then(() => migrateLegacySnapshotFiles())
      .then(() => initializeSnapshotSubsystem())
      .catch((error) => {
        console.error("No se pudo inicializar el subsistema de snapshots:", error);
      });

    // Precalienta las vistas ocultas una vez que la app ya responde.
    window.setTimeout(() => schedulePrewarmHiddenViews(), 2500);

    void reviewProgressReady;
  });
}

// El módulo se importa dinámicamente desde `main.ts`; si el documento ya
// terminó de cargarse, arrancamos de inmediato en lugar de esperar un evento
// que ya ocurrió.
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => {
    void initializeDesktopApp().finally(hideAppSplash);
  }, { once: true });
} else {
  void initializeDesktopApp().finally(hideAppSplash);
}
