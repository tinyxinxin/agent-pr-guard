import type { SuspiciousHit } from "@agent-pr-guard/core";

export interface InlineSourceFile {
  path: string;
  hits: SuspiciousHit[];
}

export interface InlineComment {
  file: string;
  line: number;
  body: string;
}

const MARKER = "<!-- agent-pr-guard:inline -->";

/**
 * Converts suspicious-content hits with known new-file line numbers into
 * deduplicated inline review comments. Hits without a line number are dropped,
 * because GitHub rejects comments on unknown lines.
 */
export function toInlineComments(files: InlineSourceFile[]): InlineComment[] {
  const comments: InlineComment[] = [];
  const seen = new Set<string>();
  for (const file of files) {
    for (const hit of file.hits) {
      if (hit.lineNumber === undefined) continue;
      const key = `${file.path}:${hit.lineNumber}`;
      if (seen.has(key)) continue;
      seen.add(key);
      comments.push({
        file: file.path,
        line: hit.lineNumber,
        body: `${MARKER}\n**agent-pr-guard** flagged this added line: ${hit.label}\n\n\`${hit.line.slice(0, 120)}\``
      });
    }
  }
  return comments;
}
