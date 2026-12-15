import { describe, expect, it } from "vitest";
import { defaultFSRSParams, FSRS7_WEIGHT_COUNT } from "./fsrs";
import {
  buildFSRSParametersFromForm,
  parseFSRSWeights,
  FSRS_SETTINGS_KEY,
  formatLearningSteps,
  loadFSRSParameters,
  normalizeFSRSParameters,
  parseLearningSteps,
  parseMaximumInterval,
  saveFSRSParameters,
  type StorageLike,


} from "./fsrs-settings";

function makeStorage(initial: Record<string, string> = {}): StorageLike {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
}

describe("FSRS settings", () => {
  it("loads defaults and persists normalized settings", () => {
    const storage = makeStorage();
    expect(loadFSRSParameters(storage)).toEqual(defaultFSRSParams);

    const saved = saveFSRSParameters(storage, {
      ...defaultFSRSParams,
      requestRetention: 0.94,
      maximumInterval: 1000,
    });
    expect(saved.requestRetention).toBe(0.94);
    expect(saved.maximumInterval).toBe(1000);
    expect(JSON.parse(storage.getItem(FSRS_SETTINGS_KEY) || "{}")).toEqual(saved);
    expect(loadFSRSParameters(storage)).toEqual(saved);
  });

  it("clamps scalar settings and falls back from an invalid weight vector", () => {
    const normalized = normalizeFSRSParameters({
      ...defaultFSRSParams,
      requestRetention: 1.2,
      maximumInterval: 0,
      learningSteps: [2],
      relearningSteps: [1],
      w: [1, 2],
    });
    expect(normalized.requestRetention).toBe(0.97);
    expect(normalized.maximumInterval).toBe(1);
    expect(normalized.learningSteps).toEqual(defaultFSRSParams.learningSteps);
    expect(normalized.relearningSteps).toEqual(defaultFSRSParams.relearningSteps);
    expect(normalized.w).toEqual(defaultFSRSParams.w);
  });

  it("preserva explícitamente los 17 pesos FSRS-4.5 sin aplicarlos a FSRS-7", () => {
    const legacy = Array.from({ length: 17 }, (_, index) => index + 0.5);
    const normalized = normalizeFSRSParameters({ ...defaultFSRSParams, w: legacy });

    expect(normalized.w).toEqual(defaultFSRSParams.w);
    expect(normalized.legacyWeights).toEqual(legacy);
    expect(normalizeFSRSParameters(normalized).legacyWeights).toEqual(legacy);
  });

  it("parses and formats minute, hour, day and empty learning steps", () => {
    expect(parseLearningSteps("1m 10m 2h")).toEqual([1 / 1440, 10 / 1440, 1 / 12]);
    expect(parseLearningSteps("1m 10m 2h 1d")).toBeNull();
    expect(parseLearningSteps("")).toEqual([]);
    expect(parseLearningSteps("1m nope")).toBeNull();
    expect(formatLearningSteps([1 / 1440, 10 / 1440, 1 / 12])).toBe("1m 10m 2h");
  });

  it("devuelve arrays nuevos al normalizar null y no comparte referencias", () => {
    const normalized = normalizeFSRSParameters(null);
    expect(normalized).toEqual(defaultFSRSParams);
    expect(normalized.w).not.toBe(defaultFSRSParams.w);
    expect(normalized.learningSteps).not.toBe(defaultFSRSParams.learningSteps);
    expect(normalized.relearningSteps).not.toBe(defaultFSRSParams.relearningSteps);

    normalized.learningSteps.push(99);
    normalized.w.push(1);
    expect(defaultFSRSParams.learningSteps).toHaveLength(2);
    expect(defaultFSRSParams.w).toHaveLength(FSRS7_WEIGHT_COUNT);
  });

  it("rechaza pasos desordenados o duplicados y conserva los válidos", () => {
    expect(
      normalizeFSRSParameters({ ...defaultFSRSParams, learningSteps: [10 / 1440, 1 / 1440] })
        .learningSteps
    ).toEqual(defaultFSRSParams.learningSteps);
    expect(
      normalizeFSRSParameters({ ...defaultFSRSParams, relearningSteps: [1 / 1440, 1 / 1440] })
        .relearningSteps
    ).toEqual(defaultFSRSParams.relearningSteps);
    expect(
      normalizeFSRSParameters({ ...defaultFSRSParams, learningSteps: [2 / 1440, 20 / 1440] })
        .learningSteps
    ).toEqual([2 / 1440, 20 / 1440]);
  });

  it("parsea pasos rechazando desorden, duplicados y pasos de un día", () => {
    expect(parseLearningSteps("10m 1m")).toBeNull();
    expect(parseLearningSteps("1m 1m")).toBeNull();
    expect(parseLearningSteps("1d")).toBeNull();
    expect(parseLearningSteps("2m 2m 3m")).toBeNull();
  });

  it("parsea el intervalo máximo con vacío, inválido y acotado", () => {
    expect(parseMaximumInterval("")).toBe(defaultFSRSParams.maximumInterval);
    expect(parseMaximumInterval("abc")).toBeNull();
    expect(parseMaximumInterval("12.7")).toBe(13);
    expect(parseMaximumInterval("0")).toBe(1);
    expect(parseMaximumInterval("999999")).toBe(36500);
  });
});
describe("parseFSRSWeights", () => {
  const valid = Array.from({ length: 34 }, (_value, index) => (index + 1) / 10);

  it("acepta 34 números separados por coma o espacio", () => {
    expect(parseFSRSWeights(valid.join(", "))).toEqual(valid);
    expect(parseFSRSWeights(valid.join(" "))).toEqual(valid);
  });

  it("rechaza recuento distinto, negativos y no numéricos", () => {
    expect(parseFSRSWeights(valid.slice(0, 33).join(","))).toBeNull();
    const negative = [...valid];
    negative[0] = -1;
    expect(parseFSRSWeights(negative.join(","))).toBeNull();
    const nan = [...valid];
    nan[1] = Number.NaN;
    expect(parseFSRSWeights(nan.join(","))).toBeNull();
    expect(parseFSRSWeights("hola")).toBeNull();
  });
});

describe("buildFSRSParametersFromForm", () => {
  const form = {
    retention: 0.9,
    maximumInterval: "365",
    learningSteps: formatLearningSteps(defaultFSRSParams.learningSteps),
    relearningSteps: formatLearningSteps(defaultFSRSParams.relearningSteps),
    weights: defaultFSRSParams.w.join(", "),
    useDefaults: false,
  };

  it("construye los parámetros desde el formulario", () => {
    const params = buildFSRSParametersFromForm(defaultFSRSParams, form);
    expect(params?.requestRetention).toBe(0.9);
    expect(params?.maximumInterval).toBe(365);
    expect(params?.w).toHaveLength(34);
  });

  it("devuelve null si pesos, intervalo o pasos no son válidos", () => {
    expect(buildFSRSParametersFromForm(defaultFSRSParams, { ...form, weights: "1, 2" })).toBeNull();
    expect(buildFSRSParametersFromForm(defaultFSRSParams, { ...form, maximumInterval: "no-es-numero" })).toBeNull();
    expect(buildFSRSParametersFromForm(defaultFSRSParams, { ...form, learningSteps: "no" })).toBeNull();
  });

  it("usa los valores por defecto si se pide", () => {
    const params = buildFSRSParametersFromForm(defaultFSRSParams, {
      ...form,
      useDefaults: true,
      weights: "mal",
      retention: 0.5,
    });
    expect(params?.requestRetention).toBe(defaultFSRSParams.requestRetention);
    expect(params?.w).toEqual(defaultFSRSParams.w);
  });
});
