/**
 * OpenAI-compatible chat-completions adapter.
 *
 * Shared by both OpenAI and Zhipu's GLM/BigModel — the wire format is
 * identical (chat/completions endpoint, Bearer auth, same SSE event shape),
 * only the base URL and model ids differ. Keeping it in one file means
 * the bug fixes and edge-case handling stay aligned between providers.
 *
 * SSE payloads look like:
 *   data: {"choices":[{"delta":{"content":" hello"}}]}
 *   data: {"choices":[{"delta":{},"finish_reason":"stop"}]}
 *   data: [DONE]
 *
 * Usage tokens arrive in the final non-[DONE] event when `stream_options:
 * { include_usage: true }` is set, which we always set.
 *
 * The last choice carries `finish_reason`, and a failure part way through an
 * answer arrives as `data: {"error":{...}}`.
 */

import {
  AnswerEnding,
  LlmAdapter,
  LlmAuthError,
  LlmCallParams,
  LlmCallResult,
  LlmLimitError,
  LlmModelError,
  LlmNetworkError,
  LlmRateLimitError,
  LlmStopReason,
  ProviderConfig,
  ProviderId,
} from "../types";
import { DEFAULT_MODEL_BY_PROVIDER, MODELS_BY_PROVIDER, outputLimitFor } from "../pricing";
import { refusesLimit } from "../limits";
import { pumpSseStream, safeFetch } from "../stream-sse";

/** `finish_reason`: OpenAI's, and the last two GLM's own. */
const ENDINGS: Readonly<Record<string, AnswerEnding | undefined>> = {
  stop: "finished",
  length: "cut_off",
  content_filter: "blocked",
  model_context_window_exceeded: "stopped",
  sensitive: "blocked",
  network_error: "stopped",
};

function parseRetryAfter(h: Headers): number | null {
  const raw = h.get("retry-after");
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

/**
 * OpenAI reasoning-class models (the o-series, and every GPT from gpt-5 on)
 * REJECT `max_tokens` with HTTP 400 — the API expects
 * `max_completion_tokens` instead. Older chat models (gpt-3.5, gpt-4,
 * gpt-4o, gpt-4-turbo) still expect `max_tokens` and reject the
 * `max_completion_tokens` field on some endpoints, so we have to send
 * exactly one based on the model id.
 *
 * OpenAI's reference marks `max_tokens` as deprecated and says some reasoning
 * models refuse it, without naming the GPT-6 ones, so they get the current
 * field too.
 *
 * Matches at the START of the model id so suffixed variants like
 * `o1-2024-12-17`, `o3-mini`, `gpt-5-mini-2025`, `gpt-6-luna` and
 * `gpt-6.1-terra` all resolve correctly. Plain `gpt-4-...`, `gpt-4.1` and
 * `gpt-3.5-...` deliberately do NOT match because those are not reasoning
 * models.
 */
const OPENAI_REASONING_MODEL_RE = /^(?:o\d+|gpt-(?:[5-9]|\d{2,}))(?:[-.]|$)/i;

function isReasoningModel(modelId: string): boolean {
  return OPENAI_REASONING_MODEL_RE.test(modelId);
}

/**
 * Build the token-limit field for the request body keyed on whether the
 * model is a reasoning-class model. Returns an object suitable for
 * spreading into the JSON body.
 */
function tokenLimitField(modelId: string, maxTokens: number): Record<string, number> {
  return isReasoningModel(modelId)
    ? { max_completion_tokens: maxTokens }
    : { max_tokens: maxTokens };
}

/** `finish_reason` values that mean the answer isn't whole. The last three are GLM's. */
const STOPPED_BY_FINISH_REASON: Record<string, LlmStopReason | undefined> = {
  length: "limit",
  content_filter: "declined",
  model_context_window_exceeded: "limit",
  sensitive: "declined",
  network_error: "interrupted",
};

/**
 * AbortSignal.any() polyfill — older browsers (Safari < 17.5) lack it but
 * the project supports them. Returns a signal that aborts when ANY input
 * signal aborts. Used to combine the user's Stop button with our internal
 * `[DONE]` sentinel so a single pump call can terminate cleanly on either.
 */
function combineSignals(a: AbortSignal, b: AbortSignal): AbortSignal {
  if (typeof (AbortSignal as unknown as { any?: unknown }).any === "function") {
    return (AbortSignal as unknown as { any: (s: AbortSignal[]) => AbortSignal }).any([a, b]);
  }
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (a.aborted || b.aborted) controller.abort();
  else {
    a.addEventListener("abort", onAbort, { once: true });
    b.addEventListener("abort", onAbort, { once: true });
  }
  return controller.signal;
}

/**
 * The error codes that mean "no such model for this key". OpenAI sends
 * "model_not_found", with a 404 or, for a project that may not use the model,
 * a 403. Zhipu sends 1211 with a 400
 * (https://docs.bigmodel.cn/cn/faq/api-code, read 2026-12-23).
 */
const MODEL_ERROR_CODES: ReadonlySet<string> = new Set(["model_not_found", "1211"]);

/** The code in an error body shaped `{ "error": { "code": … } }`, or "". */
function errorCode(body: string): string {
  try {
    const parsed = JSON.parse(body) as { error?: { code?: unknown } } | null;
    return String(parsed?.error?.code ?? "");
  } catch {
    return "";
  }
}

async function raiseHttpError(
  provider: string,
  response: Response,
  model: string,
  outputLimit: number
): Promise<never> {
  let body = "";
  try {
    body = await response.text();
  } catch {
    /* ignore */
  }
  // Before the 401/403 check: a project without the model gets a 403, and its
  // key is fine.
  if (response.status === 404 || MODEL_ERROR_CODES.has(errorCode(body))) {
    throw new LlmModelError(model, `${provider} doesn't offer ${model} to this key`);
  }
  if (response.status === 401 || response.status === 403) {
    throw new LlmAuthError(`${provider} rejected the API key`);
  }
  if (response.status === 429) {
    throw new LlmRateLimitError(parseRetryAfter(response.headers), `${provider} rate limited`);
  }
  if (response.status === 400 && refusesLimit(body)) {
    throw new LlmLimitError(outputLimit, `${provider} refused the output limit`);
  }
  throw new LlmNetworkError(
    `${provider} ${response.status}: ${body.slice(0, 300) || response.statusText}`,
    response.status
  );
}

/**
 * True for the 400 a reasoning model can give when it runs out of room before
 * its first word, as on a 1-token probe. The key and the model are fine then.
 * (Reported for OpenAI models on Azure; OpenAI's own pages don't mention it.)
 */
async function ranOutOfRoom(response: Response): Promise<boolean> {
  if (response.status !== 400) return false;
  try {
    return /max_tokens or model output limit was reached/i.test(await response.clone().text());
  } catch {
    return false;
  }
}

/**
 * Factory — produces an adapter bound to a specific provider id and base URL.
 * Both produced adapters share the same code path; only model lists differ
 * (via the per-provider pricing table).
 */
function createOpenAiCompatible(
  providerId: ProviderId,
  displayName: string,
  baseUrl: string
): LlmAdapter {
  const endpoint = `${baseUrl}/chat/completions`;

  return {
    id: providerId,
    models: MODELS_BY_PROVIDER[providerId],
    defaultModelId: DEFAULT_MODEL_BY_PROVIDER[providerId],

    async call(
      params: LlmCallParams,
      cfg: ProviderConfig,
      maxOutputTokens: number
    ): Promise<LlmCallResult> {
      const messages: Array<{ role: string; content: string }> = [];
      if (params.system) messages.push({ role: "system", content: params.system });
      messages.push({ role: "user", content: params.prompt });

      const outputLimit = outputLimitFor(providerId, cfg.model, maxOutputTokens);
      const response = await safeFetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${cfg.apiKey}`,
        },
        body: JSON.stringify({
          model: cfg.model,
          stream: true,
          // OpenAI returns usage in the final SSE event only when this flag
          // is set; GLM tolerates the flag and returns usage similarly.
          stream_options: { include_usage: true },
          // Reasoning models (o-series, gpt-5 on) require `max_completion_tokens`
          // (the OpenAI API returns HTTP 400 for `max_tokens` on these
          // models). Older chat models still expect `max_tokens`. Pick at
          // request time so the same adapter handles both families.
          ...tokenLimitField(cfg.model, outputLimit),
          messages,
        }),
        signal: params.signal,
      });

      if (await ranOutOfRoom(response)) {
        return { inputTokens: -1, outputTokens: -1, ending: "cut_off" };
      }
      if (!response.ok) await raiseHttpError(displayName, response, cfg.model, outputLimit);

      let inputTokens = -1;
      let outputTokens = -1;
      let reason: string | null = null;
      let sawDone = false;
      let model: string | undefined;
      // OpenAI/GLM stream emit a final `[DONE]` sentinel — once seen we tell
      // the abort signal to terminate the reader cleanly. Throwing inside
      // the callback would leak the reader, so use an explicit AbortController.
      const doneSignal = new AbortController();
      const combinedSignal = combineSignals(params.signal, doneSignal.signal);

      await pumpSseStream(response, combinedSignal, (ev) => {
        if (ev.data === "[DONE]") {
          sawDone = true;
          doneSignal.abort();
          return;
        }
        let payload: unknown;
        try {
          payload = JSON.parse(ev.data);
        } catch {
          return;
        }
        if (!payload || typeof payload !== "object") return;
        const obj = payload as {
          model?: string;
          choices?: Array<{ delta?: { content?: string }; finish_reason?: string | null }>;
          usage?: { prompt_tokens?: number; completion_tokens?: number };
          error?: { type?: string; code?: string | number; message?: string };
        };
        if (obj.error) {
          stopped = "interrupted";
          // Worth another try, as long as no text would be lost.
          if (!answered && /rate_limit|overloaded/.test(`${obj.error.type} ${obj.error.code}`)) {
            busy = new LlmRateLimitError(null, obj.error.message || `${displayName} rate limited`);
          }
        }
        if (obj.usage) {
          if (typeof obj.usage.prompt_tokens === "number") inputTokens = obj.usage.prompt_tokens;
          if (typeof obj.usage.completion_tokens === "number")
            outputTokens = obj.usage.completion_tokens;
        }
        model = obj.model || model;
        reason = obj.choices?.[0]?.finish_reason || reason;
        const text = obj.choices?.[0]?.delta?.content;
        if (typeof text === "string" && text.length > 0) {
          answered = true;
          params.onChunk(text);
        }
        const reason = obj.choices?.[0]?.finish_reason;
        if (reason) ended = true;
        stopped = STOPPED_BY_FINISH_REASON[reason ?? ""] ?? stopped;
      }).catch((err: unknown) => {
        // The `[DONE]` abort is expected — re-throw anything else.
        if (doneSignal.signal.aborted && !params.signal.aborted) return;
        throw err;
      });

      // With neither a reason nor [DONE], the stream closed half way.
      const ending = reason ? ENDINGS[reason] : sawDone ? undefined : "stopped";
      return { inputTokens, outputTokens, ending, model };
    },

    async testKey(cfg: ProviderConfig): Promise<void> {
      // Minimal probe — most OpenAI-compatible servers accept max_tokens: 1.
      const response = await safeFetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${cfg.apiKey}`,
        },
        body: JSON.stringify({
          model: cfg.model,
          // Reasoning models reject `max_tokens` — see tokenLimitField above.
          ...tokenLimitField(cfg.model, 1),
          messages: [{ role: "user", content: "ping" }],
        }),
      });
      if (await ranOutOfRoom(response)) return;
      if (!response.ok) await raiseHttpError(displayName, response, cfg.model, 1);
      try {
        await response.text();
      } catch {
        /* ignore */
      }
    },
  };
}

export const openaiAdapter: LlmAdapter = createOpenAiCompatible(
  "openai",
  "OpenAI",
  "https://api.openai.com/v1"
);

export const glmAdapter: LlmAdapter = createOpenAiCompatible(
  "glm",
  "GLM (BigModel)",
  "https://open.bigmodel.cn/api/paas/v4"
);
