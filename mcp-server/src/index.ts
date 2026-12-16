#!/usr/bin/env node

/**
 * Agile Toolkit MCP stdio relay.
 *
 * Reads JSON-RPC messages from stdin (newline-delimited), POSTs each to
 * the deployed Agile Toolkit's HTTP MCP endpoint with the configured
 * PAT, and writes the response to stdout.
 *
 * This is a PURE RELAY: it doesn't know what an action is, what the
 * tool list looks like, or how the toolkit's state is structured.
 * The action set always matches whatever the deployed server exposes
 * — no version skew possible between this binary and the live registry.
 *
 * Env:
 *   AGILE_TOOLKIT_PAT  — bearer token minted at /settings/access-tokens
 *   AGILE_TOOLKIT_URL  — base URL of the deployed app
 *                        (default: https://agile.amrelharony.com)
 *
 * Errors are logged to stderr (which Claude Desktop displays in its
 * developer console). A failed request is answered with a JSON-RPC error
 * under its own id, even when the upstream's error carries `id: null`; a
 * failed notification gets no answer.
 */

const PAT = process.env.AGILE_TOOLKIT_PAT;
const URL_BASE = (process.env.AGILE_TOOLKIT_URL ?? "https://agile.amrelharony.com").replace(
  /\/+$/,
  ""
);

if (!PAT) {
  process.stderr.write(
    "[agile-toolkit-mcp] missing AGILE_TOOLKIT_PAT env var. Mint a PAT at <your-app>/settings/access-tokens and set it.\n"
  );
  process.exit(1);
}

// Refuse to send the bearer PAT over plaintext HTTP. The default is HTTPS, but
// a misconfigured AGILE_TOOLKIT_URL would otherwise leak the token in the
// Authorization header to any network observer. localhost dev URLs are exempt.
function parseBaseUrl(raw: string): URL {
  try {
    return new URL(raw);
  } catch {
    process.stderr.write(`[agile-toolkit-mcp] invalid AGILE_TOOLKIT_URL: ${raw}\n`);
    process.exit(1);
  }
}
const PARSED_URL = parseBaseUrl(URL_BASE);
if (
  PARSED_URL.protocol !== "https:" &&
  PARSED_URL.hostname !== "localhost" &&
  PARSED_URL.hostname !== "127.0.0.1"
) {
  process.stderr.write(
    `[agile-toolkit-mcp] refusing to send the PAT to a non-HTTPS URL (${URL_BASE}). Use https:// or a localhost dev URL.\n`
  );
  process.exit(1);
}

const ENDPOINT = `${URL_BASE}/api/mcp`;
const FETCH_TIMEOUT_MS = 30_000;
const MAX_BUFFER_BYTES = 1_048_576; // 1 MiB — generous for any sane JSON-RPC line

interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: unknown;
}

interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

async function forward(request: JsonRpcRequest): Promise<JsonRpcResponse | null> {
  // Notifications must never receive a response per JSON-RPC. A notification is
  // a request with NO `id` member — `"id": null` is a *real* request the server
  // must answer (echoing id:null). Detect by member presence, not value, so an
  // id:null request isn't silently dropped (which would hang the client).
  const isNotification = !("id" in request);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${PAT}`,
      },
      body: JSON.stringify(request),
      signal: controller.signal,
    });

    // 204 = notification ack; nothing to forward back to stdout.
    if (response.status === 204) return null;

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      // Notifications carry no `id`, so they must never produce stdout —
      // this check has to come BEFORE the answer below. The route answers
      // every non-2xx with a well-formed JSON-RPC envelope carrying
      // `id: null` (401 on a revoked/expired PAT, 413, 429), which used to
      // be relayed as is: the client got an unsolicited response for an id
      // it never issued, and the diagnostic naming the failing notification
      // was never written.
      if (isNotification) {
        process.stderr.write(
          `[agile-toolkit-mcp] notification ${request.method} got HTTP ${response.status}; suppressing response\n`
        );
        return null;
      }
      return refusal(request, response.status, text, response.headers.get("retry-after"));
    }

    return (await response.json()) as JsonRpcResponse;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (isNotification) {
      process.stderr.write(
        `[agile-toolkit-mcp] notification ${request.method} failed (${msg}); suppressing response\n`
      );
      return null;
    }
    const message = controller.signal.aborted
      ? `Request timed out after ${FETCH_TIMEOUT_MS}ms`
      : `Network error: ${msg}`;
    process.stderr.write(`[agile-toolkit-mcp] ${request.method} failed: ${message}\n`);
    return rpcError(request.id ?? null, -32000, message);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The answer to a request the upstream refused (any non-2xx), under the
 * request's own id.
 *
 * The route answers every refusal with a JSON-RPC envelope carrying
 * `id: null`, whether or not it has read the body: a 401 (missing, revoked or
 * expired PAT) comes before the body is read, an oversize 413 before or while
 * reading it, a Parse error 400 when it won't parse, and an Invalid Request
 * 400, a batch-too-large 413 or a 429 after it has parsed. Passed on as it
 * was, that envelope matched no request the client had sent, so the call
 * never settled and the client waited for good. The relay forwarded exactly
 * one request and knows its id, so it answers under that id, keeps the
 * route's code and wording, says what to do next, and logs the refusal to
 * stderr.
 */
function refusal(
  request: JsonRpcRequest,
  status: number,
  body: string,
  retryAfter: string | null
): JsonRpcResponse {
  const upstream = upstreamError(body);
  const detail = upstream?.message ?? (body.trim().slice(0, 200) || "no details");
  let message = `HTTP ${status}: ${detail}`;
  if (status === 401) {
    message += ` If the access token has expired or was revoked, mint a new one at ${URL_BASE}/settings/access-tokens and set AGILE_TOOLKIT_PAT to it.`;
  } else if (status === 429) {
    if (!retryAfter) message += " Try again in a minute.";
    else if (/^\d+$/.test(retryAfter)) message += ` Try again in ${retryAfter} seconds.`;
    else message += ` Try again after ${retryAfter}.`;
  }
  process.stderr.write(`[agile-toolkit-mcp] ${request.method} refused: ${message}\n`);
  return {
    jsonrpc: "2.0",
    id: request.id ?? null,
    error: {
      code: upstream?.code ?? -32000,
      message,
      data: retryAfter ? { httpStatus: status, retryAfter } : { httpStatus: status },
    },
  };
}

/** The `error` member of `body`, when the body is a JSON-RPC error envelope. */
function upstreamError(body: string): { code: number; message: string } | null {
  try {
    const parsed = JSON.parse(body) as Partial<JsonRpcResponse> | null;
    const error = parsed && parsed.jsonrpc === "2.0" ? parsed.error : undefined;
    if (error && typeof error.code === "number" && typeof error.message === "string") {
      return { code: error.code, message: error.message };
    }
  } catch {
    /* not JSON: the caller words it from the raw body */
  }
  return null;
}

function rpcError(id: string | number | null, code: number, message: string): JsonRpcResponse {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

function write(msg: JsonRpcResponse): void {
  process.stdout.write(JSON.stringify(msg) + "\n");
}

// Buffer stdin and parse newline-delimited JSON.
let buffer = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk: string) => {
  buffer += chunk;
  let idx: number;
  while ((idx = buffer.indexOf("\n")) !== -1) {
    const line = buffer.slice(0, idx).trim();
    buffer = buffer.slice(idx + 1);
    if (!line) continue;
    let request: JsonRpcRequest;
    try {
      request = JSON.parse(line) as JsonRpcRequest;
    } catch {
      process.stderr.write(`[agile-toolkit-mcp] dropped malformed line\n`);
      continue;
    }
    void forward(request)
      .then((resp) => {
        if (resp) write(resp);
      })
      .catch((err) => {
        // Defensive: forward() should always resolve to a JsonRpcResponse
        // via its internal try/catch, but a bug there would otherwise
        // surface as an unhandled rejection.
        process.stderr.write(
          `[agile-toolkit-mcp] forward rejected: ${err instanceof Error ? err.message : String(err)}\n`
        );
      });
  }
  // Cap only the UNTERMINATED remainder (a single huge line with no newline).
  // This runs AFTER draining complete lines so a chunk that both completes a
  // line and starts a long tail can't discard the complete, parseable message.
  if (buffer.length > MAX_BUFFER_BYTES) {
    process.stderr.write(
      `[agile-toolkit-mcp] dropped ${buffer.length} bytes (no newline within ${MAX_BUFFER_BYTES})\n`
    );
    buffer = "";
  }
});

process.stdin.on("end", () => {
  process.exit(0);
});

process.on("SIGTERM", () => process.exit(0));
process.on("SIGINT", () => process.exit(0));
