import type { GuardConfig } from "./types.js";

export interface RulePack {
  sensitivePaths: string[];
  testPatterns: string[];
}

/**
 * Small, opinionated defaults per stack. Packs only add paths and test patterns;
 * they never change weights or thresholds. Enable with `packs: [node, python]`.
 */
export const PACKS: Record<string, RulePack> = {
  node: {
    sensitivePaths: [
      "**/package.json",
      "**/pnpm-lock.yaml",
      "**/package-lock.json",
      "**/yarn.lock",
      "**/.npmrc",
      "**/tsconfig*.json",
      "**/vite.config.*",
      "**/webpack.config.*"
    ],
    testPatterns: ["**/*.test.ts", "**/*.test.tsx", "**/*.test.js", "**/*.spec.ts", "**/*.spec.tsx", "**/__tests__/**", "**/vitest.config.*", "**/jest.config.*"]
  },
  python: {
    sensitivePaths: [
      "**/pyproject.toml",
      "**/requirements*.txt",
      "**/poetry.lock",
      "**/Pipfile*",
      "**/setup.py",
      "**/alembic/**",
      "**/settings.py",
      "**/.env*"
    ],
    testPatterns: ["**/test_*.py", "**/*_test.py", "**/tests/**", "**/conftest.py"]
  },
  go: {
    sensitivePaths: ["**/go.mod", "**/go.sum", "**/migrations/**", "**/*.sql"],
    testPatterns: ["**/*_test.go"]
  },
  java: {
    sensitivePaths: ["**/pom.xml", "**/build.gradle*", "**/application*.yml", "**/application*.properties", "**/src/main/resources/**"],
    testPatterns: ["**/src/test/**", "**/*Test.java", "**/*Tests.java", "**/*IT.java"]
  },
  iac: {
    sensitivePaths: ["**/*.tf", "**/*.tfvars", "**/helm/**", "**/charts/**", "**/k8s/**", "**/kubernetes/**", "**/docker-compose*.yml", "**/Dockerfile*", "**/.github/workflows/**"],
    testPatterns: ["**/tests/**", "**/*.test.ts", "**/policy/**"]
  }
};

export const PACK_NAMES = Object.keys(PACKS);

export function isKnownPack(name: string): boolean {
  return Object.prototype.hasOwnProperty.call(PACKS, name);
}

export function applyPacks(config: GuardConfig, packs: string[] | undefined): GuardConfig {
  if (!packs || packs.length === 0) return config;
  const sensitive = new Set(config.sensitivePaths);
  const tests = new Set(config.testPatterns);
  for (const name of packs) {
    if (!isKnownPack(name)) {
      throw new Error(`Unknown rule pack "${name}". Known packs: ${PACK_NAMES.join(", ")}`);
    }
    const pack = PACKS[name];
    pack.sensitivePaths.forEach((p) => sensitive.add(p));
    pack.testPatterns.forEach((p) => tests.add(p));
  }
  return { ...config, sensitivePaths: [...sensitive], testPatterns: [...tests], packs };
}
