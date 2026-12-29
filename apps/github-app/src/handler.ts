import { createHmac, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createAppAuth } from "@octokit/auth-app";
import { Octokit } from "@octokit/rest";
import { parse } from "yaml";
import { analyze, buildEvidence, DEFAULT_CONFIG, parseConfigObject, scanSuspicious, withLlmReview } from "@agent-pr-guard/core";
import type { ChangedFile, Evidence, GuardConfig, GuardResult, PullRequestContext } from "@agent-pr-guard/core";
import { renderMarkdownForGitHub } from "./render.js";
import { toInlineComments, type InlineComment } from "./inline.js";

export interface AppEnv {
  appId: string;
  privateKey: string;
  webhookSecret: string;
}

export function readEnv(): AppEnv {
  const appId = process.env.GITHUB_APP_ID;
  const privateKey = (process.env.GITHUB_PRIVATE_KEY ?? "").replace(/\\n/g, "\n");
  const webhookSecret = process.env.GITHUB_WEBHOOK_SECRET;
  if (!appId || !privateKey || !webhookSecret) {
    throw new Error("GITHUB_APP_ID, GITHUB_PRIVATE_KEY and GITHUB_WEBHOOK_SECRET are required");
  }
  return { appId, privateKey, webhookSecret };
}

export function verifySignature(payload: string, signature: string | undefined, secret: string): boolean {
  if (!signature) return false;
  const expected = `sha256=${createHmac("sha256", secret).update(payload).digest("hex")}`;
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function appOctokit(installationId: number, env: AppEnv): Promise<Octokit> {
  const auth = createAppAuth({
    appId: env.appId,
    privateKey: env.privateKey,
    installationId
  });
  const { token } = await auth({ type: "installation" });
  return new Octokit({ auth: token });
}

export interface PullRequestWebhook {
  action: string;
  installation?: { id: number };
  repository: { owner: { login: string }; name: string };
  pull_request: {
    number: number;
    title: string;
    body: string | null;
    draft?: boolean;
    user: { login: string; type?: string } | null;
    base: { ref: string; sha: string };
    head: { ref: string; sha: string };
  };
}

const STATUS_MAP: Record<string, ChangedFile["status"]> = {
  added: "added",
  modified: "modified",
  removed: "removed",
  renamed: "renamed",
  copied: "copied"
};

export function contextFromPull(pr: PullRequestWebhook["pull_request"], files: Awaited<ReturnType<Octokit["rest"]["pulls"]["listFiles"]>>["data"]): PullRequestContext {
  return {
    number: pr.number,
    title: pr.title,
    body: pr.body ?? "",
    author: pr.user?.login,
    authorIsBot: pr.user?.type === "Bot",
    baseRef: pr.base.ref,
    headRef: pr.head.ref,
    baseSha: pr.base.sha,
    headSha: pr.head.sha,
    files: files.map((f) => ({
      path: f.filename,
      previousPath: f.previous_filename,
      status: STATUS_MAP[f.status] ?? "unknown",
      additions: f.additions,
      deletions: f.deletions,
      patch: f.patch,
      binary: f.patch === undefined
    }))
  };
}

export async function listAllFiles(octokit: Octokit, owner: string, repo: string, pullNumber: number) {
  const files: Awaited<ReturnType<Octokit["rest"]["pulls"]["listFiles"]>>["data"] = [];
  for (let page = 1; page <= 30; page++) {
    const { data } = await octokit.rest.pulls.listFiles({ owner, repo, pull_number: pullNumber, per_page: 100, page });
    files.push(...data);
    if (data.length < 100) break;
  }
  return files;
}

/**
 * Reads `.agent-pr-guard.yml` from the repository (at the PR head SHA) and falls
 * back to defaults when the file is absent or cannot be parsed.
 */
export async function loadRepoConfig(octokit: Octokit, owner: string, repo: string, ref: string): Promise<GuardConfig> {
  for (const path of [".agent-pr-guard.yml", ".agent-pr-guard.yaml"]) {
    try {
      const { data } = await octokit.rest.repos.getContent({ owner, repo, path, ref });
      if (Array.isArray(data) || data.type !== "file" || typeof data.content !== "string") continue;
      const raw = parse(Buffer.from(data.content, "base64").toString("utf8"));
      return parseConfigObject(raw);
    } catch {
      // file missing or unparsable: try next candidate / defaults
    }
  }
  return DEFAULT_CONFIG;
}

export interface ProcessResult {
  evidence: Evidence;
  result: GuardResult;
  commentId?: number;
  checkRunId?: number;
  inlineComments?: number;
  skipped?: string;
}

/** Builds inline comments from the same file records that were analyzed. */
export function inlineCommentsFor(context: PullRequestContext): InlineComment[] {
  return toInlineComments(
    context.files.map((f) => ({ path: f.path, hits: scanSuspicious(f.patch) }))
  );
}

export async function processPullRequest(
  octokit: Octokit,
  event: PullRequestWebhook,
  options: { comment: boolean } = { comment: true }
): Promise<ProcessResult> {
  const owner = event.repository.owner.login;
  const repo = event.repository.name;
  const pullNumber = event.pull_request.number;
  const files = await listAllFiles(octokit, owner, repo, pullNumber);
  const context = contextFromPull(event.pull_request, files);
  const config = await loadRepoConfig(octokit, owner, repo, event.pull_request.head.sha);
  if (process.env.AGENT_PR_GUARD_LLM_ENABLED === "true") {
    config.llm = { ...(config.llm ?? {}), enabled: true };
  }
  const result = analyze(context, config);
  let evidence = buildEvidence(context, result);
  evidence = await withLlmReview(evidence, context, config);
  const body = renderMarkdownForGitHub(evidence);

  let checkRunId: number | undefined;
  let commentId: number | undefined;
  let inlineCount = 0;
  if (options.comment) {
    const check = await octokit.rest.checks.create({
      owner,
      repo,
      name: "agent-pr-guard",
      head_sha: event.pull_request.head.sha,
      status: "completed",
      conclusion: result.decision === "block" ? "failure" : result.decision === "review" ? "neutral" : "success",
      output: {
        title: `risk ${evidence.risk.score}/100 (${evidence.risk.level})`,
        summary: body.slice(0, 65000)
      }
    });
    checkRunId = check.data.id;

    const marker = `<!-- agent-pr-guard:${pullNumber} -->`;
    const { data: comments } = await octokit.rest.issues.listComments({ owner, repo, issue_number: pullNumber, per_page: 100 });
    const previous = comments.find((c) => c.body?.includes(marker));
    if (previous) {
      await octokit.rest.issues.updateComment({ owner, repo, comment_id: previous.id, body: `${marker}\n${body}` });
      commentId = previous.id;
    } else {
      const created = await octokit.rest.issues.createComment({ owner, repo, issue_number: pullNumber, body: `${marker}\n${body}` });
      commentId = created.data.id;
    }

    // Inline comments for suspicious added lines (best effort; review-comment
    // permissions may be absent, so failures never break the summary comment).
    if (process.env.AGENT_PR_GUARD_INLINE_COMMENTS !== "false") {
      const inline = inlineCommentsFor(context);
      for (const c of inline.slice(0, 20)) {
        try {
          await octokit.rest.pulls.createReviewComment({
            owner,
            repo,
            pull_number: pullNumber,
            commit_id: event.pull_request.head.sha,
            path: c.file,
            line: c.line,
            side: "RIGHT",
            body: c.body
          });
          inlineCount++;
        } catch {
          // skip lines GitHub rejects (e.g. truncated patch, file removed)
        }
      }
    }
  }

  return { evidence, result, commentId, checkRunId, inlineComments: inlineCount };
}

export async function handleWebhook(eventName: string | undefined, payload: PullRequestWebhook, env: AppEnv): Promise<{ handled: boolean; name?: string; result?: string }> {
  if (eventName !== "pull_request") return { handled: false };
  if (!["opened", "synchronize", "reopened", "ready_for_review"].includes(payload.action)) return { handled: false };
  if (payload.pull_request.draft) return { handled: false };
  const installationId = payload.installation?.id;
  if (!installationId) return { handled: false };
  const octokit = await appOctokit(installationId, env);
  const res = await processPullRequest(octokit, payload);
  return {
    handled: true,
    name: res.evidence.tool.name,
    result: JSON.stringify({ decision: res.result.decision, score: res.evidence.risk.score, inlineComments: res.inlineComments ?? 0 })
  };
}

export async function readPrivateKeyFromFile(path: string): Promise<string> {
  return readFile(path, "utf8");
}
