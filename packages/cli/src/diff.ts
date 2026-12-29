import type { ChangedFile, PullRequestContext } from "@agent-pr-guard/core";

export interface ParsedDiff {
  files: ChangedFile[];
  additions: number;
  deletions: number;
}

/**
 * Parses the output of `git diff --no-color -U3 <range>` into changed-file records.
 * Keeps the per-file patch so the core rules can scan added lines.
 */
export function parseGitDiff(diff: string): ParsedDiff {
  const files: ChangedFile[] = [];
  const chunks = diff.split(/^diff --git /m).slice(1);
  for (const chunk of chunks) {
    const lines = chunk.split("\n");
    const header = lines[0] ?? "";
    const match = header.match(/^a\/(.+?) b\/(.+)$/);
    if (!match) continue;
    const oldPath = match[1];
    const newPath = match[2];

    let status: ChangedFile["status"] = "modified";
    let additions = 0;
    let deletions = 0;
    let binary = false;
    const patchLines: string[] = [];

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      if (line.startsWith("new file mode")) status = "added";
      else if (line.startsWith("deleted file mode")) status = "removed";
      else if (line.startsWith("rename from")) status = "renamed";
      else if (line.startsWith("copy from")) status = "copied";
      if (line.startsWith("Binary files ") || line === "GIT binary patch") binary = true;
      if (line.startsWith("+++") || line.startsWith("---")) patchLines.push(line);
      else if (line.startsWith("+") && !line.startsWith("+++")) {
        additions++;
        patchLines.push(line);
      } else if (line.startsWith("-") && !line.startsWith("---")) {
        deletions++;
        patchLines.push(line);
      } else if (line.startsWith("@@") || line.startsWith(" ")) {
        patchLines.push(line);
      }
    }

    files.push({
      path: newPath,
      previousPath: status === "renamed" || status === "copied" ? oldPath : undefined,
      status,
      additions,
      deletions,
      patch: patchLines.join("\n"),
      binary
    });
  }
  return {
    files,
    additions: files.reduce((s, f) => s + f.additions, 0),
    deletions: files.reduce((s, f) => s + f.deletions, 0)
  };
}

export interface GitHubPull {
  number: number;
  title: string;
  body: string | null;
  user: { login: string; type?: string } | null;
  base: { ref: string; sha: string };
  head: { ref: string; sha: string };
}

export interface GitHubFile {
  filename: string;
  previous_filename?: string;
  status: string;
  additions: number;
  deletions: number;
  patch?: string;
  changes: number;
}

export function toContext(pull: GitHubPull, files: GitHubFile[]): PullRequestContext {
  const statusMap: Record<string, ChangedFile["status"]> = {
    added: "added",
    modified: "modified",
    removed: "removed",
    renamed: "renamed",
    copied: "copied"
  };
  return {
    number: pull.number,
    title: pull.title,
    body: pull.body ?? "",
    author: pull.user?.login,
    authorIsBot: pull.user?.type === "Bot",
    baseRef: pull.base.ref,
    headRef: pull.head.ref,
    baseSha: pull.base.sha,
    headSha: pull.head.sha,
    files: files.map((f) => ({
      path: f.filename,
      previousPath: f.previous_filename,
      status: statusMap[f.status] ?? "unknown",
      additions: f.additions,
      deletions: f.deletions,
      patch: f.patch,
      binary: f.patch === undefined
    }))
  };
}
