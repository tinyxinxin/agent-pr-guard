import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import "dotenv/config";
import { handleWebhook, readEnv, verifySignature, type PullRequestWebhook } from "./handler.js";

const PORT = Number(process.env.PORT ?? 3000);

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function send(res: ServerResponse, status: number, body: unknown): void {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  res.writeHead(status, { "content-type": typeof body === "string" ? "text/plain; charset=utf-8" : "application/json" });
  res.end(text);
}

const env = readEnv();

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);

    if (req.method === "GET" && url.pathname === "/health") {
      send(res, 200, { ok: true, service: "agent-pr-guard-github-app" });
      return;
    }

    if (req.method === "POST" && url.pathname === "/webhook") {
      const body = await readBody(req);
      const signature = req.headers["x-hub-signature-256"] as string | undefined;
      if (!verifySignature(body, signature, env.webhookSecret)) {
        send(res, 401, { error: "invalid signature" });
        return;
      }
      const eventName = req.headers["x-github-event"] as string | undefined;
      const payload = JSON.parse(body) as PullRequestWebhook;
      const outcome = await handleWebhook(eventName, payload, env);
      send(res, 200, outcome);
      return;
    }

    send(res, 404, { error: "not found" });
  } catch (error) {
    process.stderr.write(`[agent-pr-guard] ${(error as Error).stack ?? error}\n`);
    send(res, 500, { error: (error as Error).message });
  }
});

server.listen(PORT, () => {
  process.stdout.write(`agent-pr-guard GitHub App listening on :${PORT}\n`);
});
