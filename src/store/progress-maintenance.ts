/**
 * Orquestación del mantenimiento de stats/ring: detectar sintaxis rota y
 * regenerarla con backup en memoria. No recupera contadores perdidos.
 */

import { isTauri } from "@tauri-apps/api/core";
import {
  REVIEW_RING_PATH,
  type ProgressFileReport,
  type ProgressFileSnapshot,
  type ProgressRepair,
  detectProgressCorruption,
  repairProgressFile,
} from "../editor/progress-maintenance";
import {
  listProgressFilesCmd,
  loadFocusStatsMonthlyCmd,
  loadReviewStatsMonthlyCmd,
  repairMonthlyStatsFileCmd,
  repairReviewRingFileCmd,
  readReviewRingCmd,
} from "../tauri/commands";
import {
  setReviewRingWeb,
  setReviewStatsMonthlyWeb,
  webReviewMonthlyKeys,
  webReviewRingKey,
} from "./review-stats-web";
import {
  setFocusStatsMonthlyWeb,
  webFocusMonthlyKeys,
} from "./pomodoro-web";

export interface ProgressMaintenanceBackend {
  list(): Promise<ProgressFileSnapshot[]>;
  write(file: string, contents: string): Promise<void>;
}

export interface ProgressMaintenanceReport {
  scanned: number;
  corrupt: ProgressFileReport[];
  repaired: ProgressRepair[];
  errors: string[];
}

const MONTH_PATH = /\.sinnotas\/progress\/(reviews|focus)\/(\d{4})\/(\d{2})\.txt$/;

function monthOf(file: string): { base: "reviews" | "focus"; year: number; month: number } | null {
  const match = MONTH_PATH.exec(file);
  if (!match) return null;
  return { base: match[1] as "reviews" | "focus", year: Number(match[2]), month: Number(match[3]) };
}

/** Backend Tauri: comandos de listado/lectura y reparación exacta. */
export function tauriProgressMaintenanceBackend(): ProgressMaintenanceBackend {
  return {
    async list() {
      const [reviewPaths, focusPaths] = await Promise.all([
        listProgressFilesCmd("reviews"),
        listProgressFilesCmd("focus"),
      ]);
      const monthly: ProgressFileSnapshot[] = [];
      for (const [paths, kind] of [
        [reviewPaths, "review"],
        [focusPaths, "focus"],
      ] as const) {
        for (const file of paths) {
          const month = monthOf(file);
          if (!month) continue;
          const contents =
            kind === "review"
              ? await loadReviewStatsMonthlyCmd(month.year, month.month)
              : await loadFocusStatsMonthlyCmd(month.year, month.month);
          monthly.push({ file, kind, contents });
        }
      }
      monthly.push({ file: REVIEW_RING_PATH, kind: "ring", contents: await readReviewRingCmd() });
      return monthly;
    },
    async write(file, contents) {
      if (file === REVIEW_RING_PATH) {
        await repairReviewRingFileCmd(contents);
        return;
      }
      const month = monthOf(file);
      if (!month) throw new Error("Ruta de progreso no válida.");
      await repairMonthlyStatsFileCmd(month.base, month.year, month.month, contents);
    },
  };
}

/** Backend web: claves mensuales de `localStorage`, con las mismas rutas lógicas. */
export function webProgressMaintenanceBackend(rootPath: string | null): ProgressMaintenanceBackend {
  const ringKey = webReviewRingKey(rootPath);
  const fileOf = (base: "reviews" | "focus", key: string): string | null => {
    const match = key.match(/(\d{4})-(\d{2})$/);
    return match ? `.sinnotas/progress/${base}/${match[1]}/${match[2]}.txt` : null;
  };
  return {
    async list() {
      const files: ProgressFileSnapshot[] = [];
      for (const [keys, base, kind] of [
        [webReviewMonthlyKeys(rootPath), "reviews", "review"],
        [webFocusMonthlyKeys(rootPath), "focus", "focus"],
      ] as const) {
        for (const key of keys) {
          const file = fileOf(base, key);
          if (file) files.push({ file, kind, contents: localStorage.getItem(key) });
        }
      }
      files.push({ file: REVIEW_RING_PATH, kind: "ring", contents: localStorage.getItem(ringKey) });
      return files;
    },
    async write(file, contents) {
      if (file === REVIEW_RING_PATH) {
        setReviewRingWeb(rootPath, contents);
        return;
      }
      const month = monthOf(file);
      if (!month) throw new Error("Ruta de progreso no válida.");
      if (month.base === "reviews") {
        setReviewStatsMonthlyWeb(rootPath, month.year, month.month, contents);
      } else {
        setFocusStatsMonthlyWeb(rootPath, month.year, month.month, contents);
      }
    },
  };
}

export function progressMaintenanceBackend(rootPath: string | null = null): ProgressMaintenanceBackend {
  return isTauri() ? tauriProgressMaintenanceBackend() : webProgressMaintenanceBackend(rootPath);
}

/** Solo detecta; no escribe nada. */
export async function detectProgressProblems(
  backend: ProgressMaintenanceBackend
): Promise<ProgressFileReport[]> {
  return detectProgressCorruption(await backend.list());
}

/**
 * Regenera solo archivos con sintaxis rota. Guarda el contenido original en
 * memoria antes de escribir y lo restaura si falla cualquiera de las escrituras.
 */
export async function repairProgressProblems(
  backend: ProgressMaintenanceBackend
): Promise<ProgressMaintenanceReport> {
  const files = await backend.list();
  const corrupt = detectProgressCorruption(files).filter((report) => report.status === "corrupt");
  const report: ProgressMaintenanceReport = { scanned: files.length, corrupt, repaired: [], errors: [] };
  if (corrupt.length === 0) return report;

  for (const problem of corrupt) {
    const original = files.find((file) => file.file === problem.file);
    if (!original || original.contents === null) continue;
    let rebuilt: { text: string; entries: number };
    try {
      rebuilt = repairProgressFile(problem.kind, original.contents);
    } catch (error) {
      report.errors.push(`${problem.file}: ${error instanceof Error ? error.message : String(error)}`);
      continue;
    }
    try {
      await backend.write(problem.file, rebuilt.text);
    } catch (error) {
      // Rollback de lo ya escrito; nunca se reescriben archivos sanos.
      for (const done of report.repaired) {
        await backend.write(done.file, done.before ?? "").catch(() => undefined);
      }
      report.errors.push(`${problem.file}: ${error instanceof Error ? error.message : String(error)}`);
      report.repaired = [];
      return report;
    }
    report.repaired.push({
      file: problem.file,
      kind: problem.kind,
      before: original.contents,
      after: rebuilt.text,
      entries: rebuilt.entries,
    });
  }
  return report;
}
