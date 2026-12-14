/**
 * Estado compartido del Pomodoro — `.sinnotas/progress/pomodoro-state.txt`.
 *
 * Una sola línea, último escritor gana, con heartbeat. Desktop y Mobile leen y
 * escriben el mismo archivo; solo el dispositivo propietario incrementa
 * `focus-stats.txt`. Si el heartbeat tiene más de 12 h, el estado se considera
 * idle para evitar sesiones zombis.
 */

export const POMODORO_STATE_VERSION = 1;
export const POMODORO_STATE_PATH = ".sinnotas/progress/pomodoro-state.txt";
export const POMODORO_STATE_HEADER = `SINNOTAS-POMODORO-STATE:v${POMODORO_STATE_VERSION}`;
export const POMODORO_STALE_MS = 12 * 60 * 60 * 1000;

export type PomodoroPhase = "focus" | "short-break" | "long-break";
export type PomodoroStatus = "idle" | "running" | "paused";

export interface PomodoroState {
  updatedAt: string;
  deviceId: string;
  ownerDeviceId: string;
  phase: PomodoroPhase;
  status: PomodoroStatus;
  /** ISO del inicio; `""` cuando está idle. */
  startedAt: string;
  durationSeconds: number;
  remainingSeconds: number;
  sessionIndex: number;
  heartbeatAt: string;
}

export type PomodoroStateErrorCode =
  | "bad-header"
  | "unsupported-version"
  | "invalid-line"
  | "invalid-state";

export interface PomodoroStateParseError {
  code: PomodoroStateErrorCode;
  message: string;
}

export type PomodoroStateParseResult =
  | { ok: true; state: PomodoroState }
  | { ok: false; error: PomodoroStateParseError };

const FIELD_COUNT = 10;
const DEVICE_PATTERN = /^[^\s|]{0,128}$/;
const PHASES = new Set<PomodoroPhase>(["focus", "short-break", "long-break"]);
const STATUSES = new Set<PomodoroStatus>(["idle", "running", "paused"]);

function isValidIso(value: string): boolean {
  return value.length > 0 && Number.isFinite(Date.parse(value));
}

function parseCount(value: string): number | undefined {
  if (!/^\d+$/.test(value)) return undefined;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : undefined;
}

/** Estado inicial estable para un archivo vacío. */
export function emptyPomodoroState(): PomodoroState {
  return {
    updatedAt: new Date(0).toISOString(),
    deviceId: "",
    ownerDeviceId: "",
    phase: "focus",
    status: "idle",
    startedAt: "",
    durationSeconds: 25 * 60,
    remainingSeconds: 25 * 60,
    sessionIndex: 0,
    heartbeatAt: new Date(0).toISOString(),
  };
}

function parseStateLine(line: string): PomodoroState | undefined {
  const fields = line.split("|");
  if (fields.length !== FIELD_COUNT) return undefined;
  const [
    updatedAt,
    deviceId,
    ownerDeviceId,
    phase,
    status,
    startedAt,
    durationRaw,
    remainingRaw,
    sessionRaw,
    heartbeatAt,
  ] = fields;
  if (!isValidIso(updatedAt) || !isValidIso(heartbeatAt)) return undefined;
  if (!DEVICE_PATTERN.test(deviceId) || !DEVICE_PATTERN.test(ownerDeviceId)) return undefined;
  if (!PHASES.has(phase as PomodoroPhase) || !STATUSES.has(status as PomodoroStatus)) {
    return undefined;
  }
  const durationSeconds = parseCount(durationRaw);
  const remainingSeconds = parseCount(remainingRaw);
  const sessionIndex = parseCount(sessionRaw);
  if (durationSeconds === undefined || remainingSeconds === undefined || sessionIndex === undefined) {
    return undefined;
  }
  if (durationSeconds <= 0 || remainingSeconds > durationSeconds) return undefined;
  if (status !== "idle" && !isValidIso(startedAt)) return undefined;
  if (status === "idle" && startedAt.length > 0 && !isValidIso(startedAt)) return undefined;
  return {
    updatedAt,
    deviceId,
    ownerDeviceId,
    phase: phase as PomodoroPhase,
    status: status as PomodoroStatus,
    startedAt,
    durationSeconds,
    remainingSeconds,
    sessionIndex,
    heartbeatAt,
  };
}

/** Normaliza un heartbeat viejo a idle, conservando autor y fase. */
export function normalizeStalePomodoroState(
  state: PomodoroState,
  now = Date.now()
): PomodoroState {
  if (state.status === "idle") return state;
  const heartbeat = Date.parse(state.heartbeatAt);
  if (!Number.isFinite(heartbeat) || now - heartbeat <= POMODORO_STALE_MS) return state;
  return {
    ...state,
    status: "idle",
    startedAt: "",
    remainingSeconds: state.durationSeconds,
  };
}

/**
 * Corrige un estado justo antes de escribirlo. Un `running`/`paused` sin
 * `startedAt` (o con contadores fuera de rango) hacía que el archivo recién
 * escrito ya no se pudiera volver a leer, bloqueando el Pomodoro en todas las
 * superficies. Un estado válido se devuelve intacto.
 */
export function normalizePomodoroStateForSave(
  state: PomodoroState,
  now = Date.now()
): PomodoroState {
  const fallbackIso = new Date(now).toISOString();
  const updatedAt =
    typeof state.updatedAt === "string" && isValidIso(state.updatedAt)
      ? state.updatedAt
      : fallbackIso;
  const heartbeatAt =
    typeof state.heartbeatAt === "string" && isValidIso(state.heartbeatAt)
      ? state.heartbeatAt
      : updatedAt;
  const durationSeconds =
    Number.isSafeInteger(state.durationSeconds) && state.durationSeconds > 0
      ? state.durationSeconds
      : 25 * 60;
  const remainingSeconds = Math.max(
    0,
    Math.min(
      durationSeconds,
      Number.isSafeInteger(state.remainingSeconds)
        ? state.remainingSeconds
        : durationSeconds
    )
  );
  const sessionIndex =
    Number.isSafeInteger(state.sessionIndex) && state.sessionIndex >= 0
      ? state.sessionIndex
      : 0;
  const phase = PHASES.has(state.phase) ? state.phase : "focus";
  const status = STATUSES.has(state.status) ? state.status : "idle";
  const startedAt =
    status === "idle"
      ? ""
      : typeof state.startedAt === "string" && isValidIso(state.startedAt)
        ? state.startedAt
        : updatedAt;
  const deviceId =
    typeof state.deviceId === "string" && DEVICE_PATTERN.test(state.deviceId)
      ? state.deviceId
      : "";
  const ownerDeviceId =
    typeof state.ownerDeviceId === "string" && DEVICE_PATTERN.test(state.ownerDeviceId)
      ? state.ownerDeviceId
      : deviceId;
  return {
    updatedAt,
    deviceId,
    ownerDeviceId,
    phase,
    status,
    startedAt,
    durationSeconds,
    remainingSeconds,
    sessionIndex,
    heartbeatAt,
  };
}

/** Parsea sin lanzar; un archivo corrupto no se debe reescribir. */
export function parsePomodoroState(
  raw: string | null | undefined,
  now = Date.now()
): PomodoroStateParseResult {
  if (!raw || raw.trim().length === 0) {
    return { ok: true, state: emptyPomodoroState() };
  }
  const lines = raw.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim().length > 0);
  const header = (lines.shift() ?? "").trim();
  if (header !== POMODORO_STATE_HEADER) {
    if (header.startsWith("SINNOTAS-POMODORO-STATE:v")) {
      return {
        ok: false,
        error: { code: "unsupported-version", message: `Versión no soportada: ${header}` },
      };
    }
    return {
      ok: false,
      error: { code: "bad-header", message: "Falta la cabecera SINNOTAS-POMODORO-STATE:v1." },
    };
  }
  if (lines.length === 0) {
    return { ok: true, state: emptyPomodoroState() };
  }
  if (lines.length !== 1) {
    return {
      ok: false,
      error: { code: "invalid-line", message: "El estado del Pomodoro debe tener una sola línea." },
    };
  }
  const state = parseStateLine(lines[0].trim());
  if (!state) {
    return {
      ok: false,
      error: { code: "invalid-state", message: "Línea de estado del Pomodoro inválida." },
    };
  }
  return { ok: true, state: normalizeStalePomodoroState(state, now) };
}

export function serializePomodoroState(state: PomodoroState): string {
  const line = [
    state.updatedAt,
    state.deviceId,
    state.ownerDeviceId,
    state.phase,
    state.status,
    state.startedAt,
    state.durationSeconds,
    state.remainingSeconds,
    state.sessionIndex,
    state.heartbeatAt,
  ].join("|");
  return `${POMODORO_STATE_HEADER}\n${line}\n`;
}

/** Último escritor gana; en empate, el heartbeat más reciente. */
export function mergePomodoroState(left: PomodoroState, right: PomodoroState): PomodoroState {
  const leftUpdated = Date.parse(left.updatedAt);
  const rightUpdated = Date.parse(right.updatedAt);
  if (rightUpdated > leftUpdated) return right;
  if (rightUpdated < leftUpdated) return left;
  const leftHeartbeat = Date.parse(left.heartbeatAt);
  const rightHeartbeat = Date.parse(right.heartbeatAt);
  return rightHeartbeat >= leftHeartbeat ? right : left;
}

/** Segundos restantes de la fase; en running descuenta desde el heartbeat. */
export function pomodoroRemainingSeconds(state: PomodoroState, now = Date.now()): number {
  const normalized = normalizeStalePomodoroState(state, now);
  let remaining = Math.max(0, normalized.remainingSeconds);
  if (normalized.status === "running") {
    const heartbeat = Date.parse(normalized.heartbeatAt);
    if (Number.isFinite(heartbeat)) {
      remaining -= Math.max(0, (now - heartbeat) / 1000);
    }
  }
  return Math.max(0, Math.min(normalized.durationSeconds, remaining));
}

/**
 * Reloj de la fase en `HH:MM:SS`, sin decimales, compartido por Desktop y
 * Mobile. En cuenta atrás redondea al alza para no mostrar `00:00:00` antes de
 * que acabe la fase; en cuenta ascendente muestra el segundo completado.
 */
export function formatPomodoroClock(
  seconds: number,
  countUp = false,
  forceHours = false
): string {
  const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const wholeSeconds = countUp ? Math.floor(safe) : Math.ceil(safe);
  const hours = Math.floor(wholeSeconds / 3600);
  const minutes = Math.floor((wholeSeconds % 3600) / 60);
  const secs = wholeSeconds % 60;
  // Sin el par de horas salvo que la fase programada las necesite.
  const parts = forceHours || hours > 0 ? [hours, minutes, secs] : [minutes, secs];
  return parts.map((part) => String(part).padStart(2, "0")).join(":");
}

/**
 * Progreso 0–1 de la fase actual. En `running` descuenta el tiempo transcurrido
 * desde el heartbeat; un heartbeat viejo cuenta como idle (0).
 */
export function pomodoroProgress(state: PomodoroState, now = Date.now()): number {
  const normalized = normalizeStalePomodoroState(state, now);
  if (normalized.status === "idle") return 0;
  const total = normalized.durationSeconds;
  if (!Number.isFinite(total) || total <= 0) return 0;
  let remaining = normalized.remainingSeconds;
  if (normalized.status === "running") {
    const heartbeat = Date.parse(normalized.heartbeatAt);
    if (Number.isFinite(heartbeat)) {
      remaining -= Math.max(0, (now - heartbeat) / 1000);
    }
  }
  const progress = (total - remaining) / total;
  return Math.max(0, Math.min(1, progress));
}
