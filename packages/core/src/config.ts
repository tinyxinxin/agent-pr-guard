import type { GuardConfig } from "./types.js";

export const DEFAULT_CONFIG: GuardConfig = {
  thresholds: { medium: 30, high: 65 },
  weights: {
    sensitivePath: 14,
    missingTests: 16,
    largeDiff: 8,
    dependencyChange: 6,
    ciChange: 10,
    migrationChange: 14,
    authCrypto: 16,
    binaryFile: 6,
    tooManyFiles: 8,
    suspiciousContent: 18
  },
  sensitivePaths: [
    "**/auth/**",
    "**/oauth/**",
    "**/payment/**",
    "**/payments/**",
    "**/billing/**",
    "**/*secret*",
    "**/*credential*",
    "**/.env*",
    "**/migrations/**",
    "**/.github/workflows/**",
    "**/infra/**",
    "**/terraform/**",
    "**/Dockerfile*"
  ],
  testPatterns: [
    "**/*.test.*",
    "**/*.spec.*",
    "**/__tests__/**",
    "**/test/**",
    "**/tests/**"
  ],
  largeDiffLines: 400,
  maxFiles: 30,
  blockOn: []
};
