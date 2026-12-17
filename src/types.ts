import { FSRSItem } from "./editor/fsrs";

export interface BlockNode {
  id: string;
  type: "text" | "image";
  content: string;
  imageAlt?: string;
  children: BlockNode[];
  collapsed?: boolean;
}

export interface PageRevision {
  id: string;
  timestamp: string;
  blocks: BlockNode[];
  summary: string;
  /** Instante UTC en milisegundos, si el backend pudo determinarlo. */
  createdAt?: number;
}

export interface SnapshotState {
  notePath: string;
  enabled: boolean;
  activatedAt: number;
  expiresAt: number;
  durationDays: number;
  intervalHours: number;
  maxPerDay: number;
  lastRunAt: number;
  nextRunAt: number;
  remainingMs: number;
  expired: boolean;
  clockAnomaly: boolean;
  lastStatus: string;
  storageFolder: string;
  maxDays: number;
  snapshotCount: number;
}

export interface SnapshotActiveNote {
  notePath: string;
  noteTitle: string;
  snapshotCount: number;
  activatedAt: number;
  expiresAt: number;
  remainingMs: number;
  intervalHours: number;
  maxPerDay: number;
  lastRunAt: number;
  lastStatus: string;
}

export interface RestoredSnapshot {
  blocks: BlockNode[];
  frontmatter: string[];
}

export interface PageData {
  id: string;
  title: string;
  path: string;
  blocks: BlockNode[];
  frontmatter?: string[];
  isJournal?: boolean;
  journalDate?: string; // YYYY-MM-DD
  updatedAt?: string;
  /** Última modificación en ms Unix (enviada por Rust; más fiable que el string). */
  updatedAtMs?: number;
  /** Creación en ms Unix (birthtime o aproximación por modificación). */
  createdAtMs?: number;
  revisions?: PageRevision[];
  pinned?: boolean;
  pinnedAt?: string;
  /**
   * FASE 4: `false` cuando la página llegó del arranque metadata-only y sus
   * bloques NO están en memoria (se rehidratan con `read_pages_cached` vía
   * `vault.ensurePageLoaded`). `undefined`/`true` ⇒ bloques completos.
   */
  blocksLoaded?: boolean;
  /** Número de bloques top-level (servido por Rust desde el cacheo). */
  blockCount?: number;
}

export interface Backlink {
  source_page: string;
  source_path: string;
  line_number: number;
  snippet: string;
}

/**
 * Cambio incremental emitido por el watcher de Rust cuando otra aplicación
 * modifica el vault. `changed` trae las notas ya parseadas y `removed` las
 * rutas absolutas que dejaron de existir.
 */
export interface VaultCacheDelta {
  rootPath: string;
  changed: PageData[];
  removed: string[];
  revision: number;
}

/** Progreso local de repaso del día (se guarda en localStorage). */
export interface FlashcardProgressStats {
  date: string;
  reviewsToday: number;
  totalReviews: number;
  focusSeconds: number;
  totalFocusSeconds: number;
}

export interface CursorState {
  blockId: string;
  offset: number;
}

export type FlashcardType = "basic" | "cloze" | "image-occlusion";

export interface Flashcard {
  id: string;
  pageTitle: string;
  blockId: string;
  cardType: FlashcardType;
  question: string;
  answer: string;
  fsrs: FSRSItem;
  lastIntervalDays: number;
  easeFactor: number;
  createdAt?: string;
  dueDate?: string;
  /** `dueDate` como epoch ms; evita `Date.parse` al ordenar la cola. */
  dueMs?: number;
  /** Valor de texto del que se derivó `dueMs`, para detectar mutaciones manuales. */
  dueDateMsSource?: string;
  /** `last-review` como epoch ms; evita `Date.parse` en `isDue`. */
  lastReviewedMs?: number;
  imageSource?: string;
  imageOcclusion?: ImageOcclusionRegion;
  /** Regiones del grupo preguntado (mismo `cId`). */
  imageOcclusions?: ImageOcclusionRegion[];
  /** Todas las regiones del bloque, necesarias para el modo «ocultar todos». */
  occlusionAllRegions?: ImageOcclusionRegion[];
  occlusionMode?: OcclusionMode;
  /** Texto del bullet padre, solo como contexto visual de la tarjeta. */
  parentContent?: string;
  /** La nota está marcada como sanguijuela (`leech: true`): fuera de la cola. */
  leeched?: boolean;
  /** La nota está suspendida (`suspended: true`): fuera de la cola. */
  suspended?: boolean;
  /** Texto plano normalizado para la búsqueda del explorador (no se persiste). */
  searchText?: string;
  /** Huella del texto sin FSRS; identifica la tarjeta aunque cambie el `b-N`. */
  fingerprint?: string;
  /** Markdown sin renderizar: se materializa solo para la tarjeta visible. */
  renderSource?: {
    question: string;
    answer: string;
    answerIsHtml?: boolean;
    cloze?: boolean;
    /** Eliminación `{{...}}` objetivo (1-based) cuando el bloque genera una tarjeta por llave. */
    clozeTarget?: number;
    extraHtml?: string;
    fallback?: string;
  };
}

export type OcclusionMode = "hide-one" | "hide-all";

export interface ImageOcclusionRegion {
  source: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Cloze: las regiones con el mismo cId se preguntan juntas. */
  cId?: number;
  shape?: "rect" | "ellipse" | "polygon";
  points?: Array<{ x: number; y: number }>;
  rotation?: number;
  color?: string;
  hint?: string;
}

export type KanbanStatus = "todo" | "doing" | "done";

export interface KanbanTask {
  id: string;
  pageTitle: string;
  blockId: string;
  text: string;
  content: string;
  status: KanbanStatus;
  dueDate?: string;
  doingStartedAt?: string;
  completedAt?: string;
  doingDurationSeconds?: number;
}

export type TypographyType = "sans" | "serif" | "mono" | "dyslexic" | "custom" | "system";

export type ViewType = "editor" | "journals" | "flashcards" | "graph" | "kanban" | "all-pages" | "bibliography" | "pdf" | "productivity";

/** Documento PDF dentro de `assets/pdfs/` o enlazado desde fuera del vault. */
export interface PdfListItem {
  /** Ruta relativa al vault o enlace interno (`link:<uuid>`). */
  relativePath: string;
  title: string;
  fileSize: number;
  /** Milisegundos desde Unix epoch. */
  modified: number;
  /** `true` si el documento vive fuera del vault y se accede por enlace. */
  linked: boolean;
  /** `true` si el archivo enlazado ya no existe en su ubicación original. */
  missing: boolean;
  /** Milisegundos desde Unix epoch; ausente/`null` significa sin caducidad. */
  expiresAt?: number | null;
}

export interface PdfPageInfo {
  index: number;
  widthPoints: number;
  heightPoints: number;
  label: string | null;
}

export interface PdfDocumentInfo {
  relativePath: string;
  title: string;
  pageCount: number;
  pages: PdfPageInfo[];
  fileSize: number;
  modified: number;
  /** `true` si el documento se abrió desde un enlace externo. */
  linked: boolean;
  /** Milisegundos desde Unix epoch; ausente/`null` significa sin caducidad. */
  expiresAt?: number | null;
}

/** Fragmento de texto de una página en coordenadas normalizadas (0..1). */
export interface PdfTextRun {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PdfTextPage {
  widthPoints: number;
  heightPoints: number;
  runs: PdfTextRun[];
}

export interface GraphNode {
  id: string;
  title: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  isJournal: boolean;
  connectionsCount: number;
  baseColor?: string | null;
  computedColor?: string;
}

export interface GraphLink {
  source: string;
  target: string;
}
