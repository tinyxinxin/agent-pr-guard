import { readFile } from "node:fs/promises";
import { parse } from "yaml";
import { DEFAULT_CONFIG } from "./config.js";
import { applyPacks } from "./packs.js";
import type { GuardConfig, LlmConfig } from "./types.js";

export function mergeConfig(base: GuardConfig, override: Partial<GuardConfig>): GuardConfig {
  const llm: LlmConfig | undefined = override.llm ? { ...(base.llm ?? { enabled: false }), ...override.llm } : base.llm;
  const merged: GuardConfig = {
    ...base,
    ...override,
    thresholds: { ...base.thresholds, ...(override.thresholds ?? {}) },
    weights: { ...base.weights, ...(override.weights ?? {}) },
    sensitivePaths: override.sensitivePaths ?? base.sensitivePaths,
    testPatterns: override.testPatterns ?? base.testPatterns,
    blockOn: override.blockOn ?? base.blockOn,
    packs: override.packs ?? base.packs,
    llm
  };
  return applyPacks(merged, merged.packs);
}

export async function loadConfigFile(path: string): Promise<GuardConfig> {
  const text = await readFile(path, "utf8");
  const raw = parse(text) as Partial<GuardConfig> | null;
  return mergeConfig(DEFAULT_CONFIG, raw ?? {});
}

/** Parses a config object (used when configuration comes from a GitHub API response). */
export function parseConfigObject(raw: unknown): GuardConfig {
  const obj = (raw ?? {}) as Partial<GuardConfig>;
  return mergeConfig(DEFAULT_CONFIG, obj);
}
