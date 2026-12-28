/**
 * Shared LLM-provider types.
 *
 * Kept deliberately tiny so this module can live in the eager bundle (it's
 * imported by the status chip + use-active-llm hook). The actual adapter
 * implementations live in `./adapters/*` and are dynamic-imported via
 * `./registry.ts` so non-AI users pay zero bundle cost.
 */

export type ProviderId = "anthropic" | "openai" | "gemini" | "glm";

/** The price of a million input tokens and of a million output tokens. */
export type TokenPrice = readonly [input: number, output: number];

/** One row of the price table. */
export interface ModelInfo {
  id: string;
  label: string;
  /**
   * Per million tokens, as printed on the vendor's price page and in that
   * page's currency (PRICE_LISTS). Absent when the page gives none: a price
   * nobody published isn't guessed.
   */
  price?: TokenPrice;
  /** What a request costs instead when its prompt is longer than `over` tokens. */
  longPrompt?: { over: number; price: TokenPrice };
  /** A price change the vendor has announced, and the day it starts (YYYY-MM-DD). */
  nextPrice?: { from: string; price: TokenPrice };
  /** The most output tokens the model takes, when that is less than our own ceiling. */
  maxOutputTokens?: number;
  /** The day the vendor shuts it down (YYYY-MM-DD). From that day it isn't offered. */
  endsOn?: string;
}

export interface ProviderConfig {
  apiKey: string;
  model: string;
}

export interface LlmCallParams {
  prompt: string;
  system?: string;
  signal: AbortSignal;
  /** Streaming callback — fired per chunk of decoded text. */
  onChunk: (text: string) => void;
}

/**
 * Why an answer ended.
 *   finished: the model was done.
 *   cut_off: it reached the output limit; thinking counts toward that.
 *   refused: the model declined.
 *   blocked: the provider's own filter stopped it.
 *   stopped: it ended early for another reason, or the stream just closed.
 */
export type AnswerEnding = "finished" | "cut_off" | "refused" | "blocked" | "stopped";

export interface LlmCallResult {
  /** Best-effort token counts; providers vary. -1 means unknown. Output
   *  includes the tokens the model spent on thinking: they are billed too. */
  inputTokens: number;
  outputTokens: number;
  /** Absent when the provider gave a reason we don't know. */
  ending?: AnswerEnding;
  /** The model the reply names, when it names one (./model-name). */
  model?: string;
}

export interface LlmAdapter {
  id: ProviderId;
  /** Models exposed in the settings UI. Lazy importing keeps the pricing
   *  table out of the eager bundle. */
  models: readonly ModelInfo[];
  /** Default model id to seed the settings dropdown with. */
  defaultModelId: string;
  call(params: LlmCallParams, cfg: ProviderConfig, maxOutputTokens: number): Promise<LlmCallResult>;
  /** Cheap auth-only probe used by the "Test" button. Throws on failure. */
  testKey(cfg: ProviderConfig): Promise<void>;
}

// ──────────────────────────────────────────────────────────────────────
// Error taxonomy
//
// Adapters throw one of these so the UI can render specific toasts
// without parsing raw provider responses or risking key exposure in
// the error message.
// ──────────────────────────────────────────────────────────────────────

export class LlmAuthError extends Error {
  readonly code = "auth" as const;
  constructor(message = "Invalid API key") {
    super(message);
    this.name = "LlmAuthError";
  }
}

export class LlmRateLimitError extends Error {
  readonly code = "rate_limit" as const;
  /** Seconds to wait per the provider's Retry-After header (best effort). */
  readonly retryAfterSeconds: number | null;
  constructor(retryAfterSeconds: number | null, message = "Rate limited") {
    super(message);
    this.name = "LlmRateLimitError";
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export class LlmCorsError extends Error {
  readonly code = "cors" as const;
  constructor(message = "Browser blocked the request (CORS)") {
    super(message);
    this.name = "LlmCorsError";
  }
}

export class LlmAbortError extends Error {
  readonly code = "abort" as const;
  constructor(message = "Aborted") {
    super(message);
    this.name = "LlmAbortError";
  }
}

export class LlmNetworkError extends Error {
  readonly code = "network" as const;
  /** HTTP status when known. */
  readonly status?: number;
  constructor(message = "Network error", status?: number) {
    super(message);
    this.name = "LlmNetworkError";
    this.status = status;
  }
}

/**
 * The provider doesn't serve this model to this key: it was shut down, never
 * existed, or the key's project can't use it. The key itself is fine, so the
 * UI says to pick another model.
 */
export class LlmModelError extends Error {
  readonly code = "model" as const;
  readonly model: string;
  constructor(model: string, message = "Model not found") {
    super(message);
    this.name = "LlmModelError";
    this.model = model;
  }
}

/**
 * The provider refused the output limit sent: the model takes fewer tokens, or
 * the limit and the prompt together don't fit. The table knows the caps of its
 * own rows; a model typed by hand can have a lower one.
 */
export class LlmLimitError extends Error {
  readonly code = "limit" as const;
  readonly limit: number;
  constructor(limit: number, message = "Output limit too high") {
    super(message);
    this.name = "LlmLimitError";
    this.limit = limit;
  }
}

export type LlmError =
  | LlmAuthError
  | LlmRateLimitError
  | LlmCorsError
  | LlmAbortError
  | LlmNetworkError
  | LlmModelError
  | LlmLimitError;

/** Type-guard helper — adapters throw `Error` so the UI needs to test the
 *  `code` field instead of `instanceof` checks (which break across HMR
 *  module replacement). */
export function isLlmError(e: unknown): e is LlmError {
  return (
    e instanceof Error &&
    typeof (e as Error & { code?: unknown }).code === "string" &&
    ["auth", "rate_limit", "cors", "abort", "network", "model", "limit"].includes(
      (e as Error & { code: string }).code
    )
  );
}
