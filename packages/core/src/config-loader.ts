import { readFile } from "node:fs/promises";
import { parse } from "yaml";
import { DEFAULT_CONFIG } from "./config.js";
import type { GuardConfig } from "./types.js";

export function mergeConfig(base: GuardConfig, override: Partial<GuardConfig>): GuardConfig {
  return {
    ...base,
    ...override,
    thresholds: { ...base.thresholds, ...(override.thresholds ?? {}) },
    weights: { ...base.weights, ...(override.weights ?? {}) },
    sensitivePaths: override.sensitivePaths ?? base.sensitivePaths,
    testPatterns: override.testPatterns ?? base.testPatterns,
    blockOn: override.blockOn ?? base.blockOn
  };
}

export async function loadConfigFile(path: string): Promise<GuardConfig> {
  const text = await readFile(path, "utf8");
  const raw = parse(text) as Partial<GuardConfig> | null;
  return mergeConfig(DEFAULT_CONFIG, raw ?? {});
}
