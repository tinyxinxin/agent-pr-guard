import type { Evidence, GuardConfig, LlmConfig, LlmFinding, LlmReview, PullRequestContext } from "./types.js";

export const DEFAULT_LLM: LlmConfig = {
  enabled: false,
  minLevel: "high",
  maxFiles: 20,
  timeoutMs: 20000
};

function levelRank(level: string): number {
  return level === "high" ? 2 : level === "medium" ? 1 : 0;
}

function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max)}\n…[truncated]`;
}

/** Builds a compact, bounded prompt from file metadata and (truncated) patches. */
export function buildPrompt(pr: PullRequestContext, config: GuardConfig): { system: string; user: string } {
  const maxFiles = config.llm?.maxFiles ?? 20;
  const files = [...pr.files]
    .sort((a, b) => (b.additions + b.deletions) - (a.additions + a.deletions))
    .slice(0, maxFiles);
  const listed = files
    .map((f) => {
      const patch = f.patch ? truncate(f.patch, 1200) : "(no patch)";
      return `### ${f.path} (${f.status}, +${f.additions}/-${f.deletions})\n${patch}`;
    })
    .join("\n\n");
  return {
    system:
      "You are a cautious code reviewer. Review only the provided diff. Do not invent files or lines. Reply with strict JSON: " +
      '{"summary": string, "findings": [{"file": string, "line": number, "note": string, "severity": "info"|"warning"}]}. ' +
      "Keep findings short and concrete; return an empty array if nothing stands out.",
    user: `Pull request: ${pr.title ?? "(untitled)"}\nFiles (top ${files.length} by size):\n${listed}`
  };
}

function parseModelJson(content: string): { summary?: string; findings?: LlmFinding[] } | null {
  const trimmed = content.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    const parsed = JSON.parse(trimmed) as { summary?: unknown; findings?: unknown };
    const findings: LlmFinding[] = Array.isArray(parsed.findings)
      ? parsed.findings
          .filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null)
          .slice(0, 10)
          .map((x) => ({
            file: typeof x.file === "string" ? x.file : undefined,
            line: typeof x.line === "number" ? x.line : undefined,
            note: typeof x.note === "string" ? x.note.slice(0, 300) : "",
            severity: (x.severity === "warning" ? "warning" : "info") as LlmFinding["severity"]
          }))
          .filter((f) => f.note.length > 0)
      : [];
    return { summary: typeof parsed.summary === "string" ? parsed.summary.slice(0, 600) : undefined, findings };
  } catch {
    return null;
  }
}

/**
 * Optionally asks an OpenAI-compatible model for a second opinion. Never throws:
 * failures are reported in `status`/`reason` so the deterministic result stands.
 */
export async function reviewWithLlm(
  pr: PullRequestContext,
  config: GuardConfig,
  riskLevel: string,
  fetchImpl: typeof fetch = fetch
): Promise<LlmReview> {
  const cfg = { ...DEFAULT_LLM, ...(config.llm ?? {}) };
  if (!cfg.enabled) return { status: "skipped", reason: "llm review disabled" };
  if (levelRank(riskLevel) < levelRank(cfg.minLevel ?? "high")) {
    return { status: "skipped", reason: `risk level below minLevel (${cfg.minLevel})` };
  }
  const keyEnv = cfg.apiKeyEnv ?? "AGENT_PR_GUARD_LLM_API_KEY";
  const apiKey = process.env[keyEnv];
  if (!apiKey) return { status: "skipped", reason: `missing api key in $${keyEnv}` };
  if (!cfg.endpoint || !cfg.model) return { status: "error", reason: "missing llm.endpoint or llm.model" };

  const { system, user } = buildPrompt(pr, config);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), cfg.timeoutMs ?? 20000);
  try {
    const res = await fetchImpl(`${cfg.endpoint.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: cfg.model,
        temperature: 0,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user }
        ]
      }),
      signal: controller.signal
    });
    if (!res.ok) return { status: "error", model: cfg.model, reason: `HTTP ${res.status}` };
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const content = data.choices?.[0]?.message?.content;
    if (!content) return { status: "error", model: cfg.model, reason: "empty response" };
    const parsed = parseModelJson(content);
    if (!parsed) return { status: "error", model: cfg.model, reason: "response was not valid JSON" };
    return { status: "ok", model: cfg.model, summary: parsed.summary, findings: parsed.findings };
  } catch (error) {
    const message = (error as Error).name === "AbortError" ? "timeout" : (error as Error).message;
    return { status: "error", model: cfg.model, reason: message.slice(0, 200) };
  } finally {
    clearTimeout(timer);
  }
}

/** Attaches an LLM review to evidence (mutates a copy and returns it). */
export async function withLlmReview(
  evidence: Evidence,
  pr: PullRequestContext,
  config: GuardConfig,
  fetchImpl?: typeof fetch
): Promise<Evidence> {
  if (!config.llm?.enabled) return evidence;
  const review = await reviewWithLlm(pr, config, evidence.risk.level, fetchImpl);
  return { ...evidence, llmReview: review };
}
