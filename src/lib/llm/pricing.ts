/**
 * Per-provider model catalog + cost estimation.
 *
 * Loaded only by the settings dialog and the run panel — both of which are
 * dynamic-imported — so this stays out of the eager bundle.
 *
 * Prices are per million tokens and in the vendor's own currency, as its page
 * prints them, so a row can be checked against the page at a glance.
 * PRICE_LISTS says which page that is and when it was last read: after you
 * compare a list with its page, move its date. Prices drift, and serve only
 * the estimates here — actual billing comes from the provider's invoice.
 *
 * In each list the vendor's current models come first, cheapest first; then
 * older ones that still answer. Keep the lists short: every row is one more to
 * keep right. Any other model can be typed under "Custom model id…". A row
 * whose vendor has named its last day carries it in `endsOn` and leaves the
 * picker by itself; ids that already stopped working are in ./retired-models.
 */

import { todayLocalISO } from "@/lib/utils/formatters";
import { undatedModel } from "./model-name";
import { answeredInstead, retiredModel } from "./retired-models";
import type { ModelInfo, ProviderId, TokenPrice } from "./types";

export interface PriceList {
  /** The vendor's own price page. */
  url: string;
  /** The day our rows were last compared with it (YYYY-MM-DD). */
  checkedOn: string;
  /** What the page prices in, when that isn't dollars, and how much of it a dollar buys. */
  currency?: { name: string; symbol: string; perUsd: number };
}

export const PRICE_LISTS: Record<ProviderId, PriceList> = {
  anthropic: {
    url: "https://platform.claude.com/docs/en/about-claude/pricing",
    checkedOn: "2026-12-23",
  },
  openai: {
    url: "https://developers.openai.com/api/docs/pricing",
    checkedOn: "2026-12-23",
  },
  gemini: {
    url: "https://aistudio.google.com/docs/pricing",
    checkedOn: "2026-12-23",
  },
  glm: {
    // Zhipu's own site, the one our adapter calls. Z.AI's is another shop,
    // with prices in dollars, and a key of one doesn't work on the other.
    url: "https://docs.bigmodel.cn/cn/guide/start/pricing",
    checkedOn: "2026-12-23",
    // From the ECB's reference rates of 22 December 2026: a euro was 7.1692
    // yuan and 1.0690 dollars (ecb.europa.eu/stats/eurofxref).
    currency: { name: "yuan", symbol: "¥", perUsd: 6.706 },
  },
};

export const MODELS_BY_PROVIDER: Record<ProviderId, readonly ModelInfo[]> = {
  anthropic: [
    // Ids: https://platform.claude.com/docs/en/models/overview
    // Opus 4.5's last day: .../docs/en/about-claude/model-deprecations
    // Both read on 2026-12-23.
    {
      id: "claude-haiku-5-5",
      label: "Claude Haiku 5.5",
      price: [0.1, 0.5],
      longPrompt: { over: 100_000, price: [0.5, 2.5] },
    },
    { id: "claude-sonnet-5-6", label: "Claude Sonnet 5.6", price: [2, 10] },
    { id: "claude-opus-5-6", label: "Claude Opus 5.6", price: [4, 20] },
    { id: "claude-fable-5-2", label: "Claude Fable 5.2", price: [8, 40] },
    { id: "claude-opus-4-7", label: "Claude Opus 4.7", price: [5, 25] },
    { id: "claude-opus-4-6", label: "Claude Opus 4.6", price: [5, 25] },
    { id: "claude-sonnet-4-6", label: "Claude Sonnet 4.6", price: [3, 15] },
    { id: "claude-opus-4-5", label: "Claude Opus 4.5", price: [5, 25], endsOn: "2027-01-22" },
    { id: "claude-haiku-4-5", label: "Claude Haiku 4.5", price: [1, 5] },
  ],
  openai: [
    // Last days: https://developers.openai.com/api/docs/deprecations, read on
    // 2026-12-23. The output caps of the four older models are OpenAI's
    // long-standing figures, not read again that day.
    {
      id: "gpt-6-luna",
      label: "GPT-6 Luna",
      price: [0.1, 0.5],
      longPrompt: { over: 272_000, price: [0.2, 0.75] },
    },
    {
      id: "gpt-6.1-terra",
      label: "GPT-6.1 Terra",
      price: [1, 5],
      longPrompt: { over: 272_000, price: [2, 7.5] },
    },
    {
      id: "gpt-6.2-sol",
      label: "GPT-6.2 Sol",
      price: [2, 10],
      longPrompt: { over: 272_000, price: [4, 15] },
    },
    {
      id: "gpt-6.3-astra",
      label: "GPT-6.3 Astra",
      price: [8, 40],
      longPrompt: { over: 272_000, price: [16, 60] },
    },
    {
      id: "gpt-4.1",
      label: "GPT-4.1",
      price: [2, 8],
      maxOutputTokens: 32_768,
      endsOn: "2027-01-14",
    },
    {
      id: "gpt-4.1-mini",
      label: "GPT-4.1 mini",
      price: [0.4, 1.6],
      maxOutputTokens: 32_768,
      endsOn: "2027-01-14",
    },
    {
      id: "gpt-4o",
      label: "GPT-4o",
      price: [2.5, 10],
      maxOutputTokens: 16_384,
      endsOn: "2027-01-14",
    },
    {
      id: "gpt-4o-mini",
      label: "GPT-4o mini",
      price: [0.15, 0.6],
      maxOutputTokens: 16_384,
      endsOn: "2027-01-14",
    },
  ],
  gemini: [
    // Last days: https://aistudio.google.com/docs/deprecations, read on
    // 2026-12-23. 2.5 Flash-Lite answers only keys that used a 2.5 model before.
    { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite", price: [0.3, 2.5] },
    {
      id: "gemini-3.8-flash",
      label: "Gemini 3.8 Flash",
      price: [0.75, 3.75],
      nextPrice: { from: "2027-01-01", price: [1.5, 7.5] },
    },
    { id: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen", price: [1.5, 7.5] },
    { id: "gemini-4-neon", label: "Gemini 4 Neon", price: [3, 15] },
    { id: "gemini-4-carbon", label: "Gemini 4 Carbon", price: [4, 20] },
    { id: "gemini-2.5-flash-lite", label: "Gemini 2.5 Flash-Lite", price: [0.1, 0.4] },
  ],
  glm: [
    // In yuan. The page prices by the length of the prompt, and GLM-4.7 and
    // GLM-4.5-Air also by that of the answer: ours is the price for an answer
    // of 200 tokens or more, a shorter one costs less.
    // Ids: https://docs.bigmodel.cn/cn/guide/start/model-overview and the
    // `model` list of its chat-completion reference, read on 2026-12-23.
    // A row without a price isn't on the price page, but nothing says that the
    // model is gone. GLM-4-Air and GLM-4-Flash stand there as "-250414", the
    // snapshot, and have its price.
    { id: "glm-4.7-flash", label: "GLM-4.7 Flash", price: [0, 0] },
    { id: "glm-5.3-flash", label: "GLM-5.3 Flash", price: [0.8, 2.8] },
    {
      id: "glm-5.1",
      label: "GLM-5.1",
      price: [6, 24],
      longPrompt: { over: 32_000, price: [8, 28] },
    },
    { id: "glm-5.4", label: "GLM-5.4", price: [8, 28] },
    { id: "glm-5.3", label: "GLM-5.3", price: [8, 28] },
    { id: "glm-5", label: "GLM-5", price: [4, 18], longPrompt: { over: 32_000, price: [6, 22] } },
    {
      id: "glm-4.7",
      label: "GLM-4.7",
      price: [3, 14],
      longPrompt: { over: 32_000, price: [4, 16] },
    },
    { id: "glm-4.6", label: "GLM-4.6" },
    { id: "glm-4.5", label: "GLM-4.5" },
    {
      id: "glm-4.5-air",
      label: "GLM-4.5 Air",
      price: [0.8, 6],
      longPrompt: { over: 32_000, price: [1.2, 8] },
    },
    // Free, says its own page (.../cn/guide/models/free/glm-4.5-flash). The
    // same page announced its end for 30 January 2026, yet it's still in the
    // `model` list, so it stays.
    { id: "glm-4.5-flash", label: "GLM-4.5 Flash", price: [0, 0] },
    // Output: .../cn/guide/models/text/glm-4 gives GLM-4-Plus 4K tokens, and
    // the "-250414" of the other two 16K.
    { id: "glm-4-plus", label: "GLM-4 Plus", price: [5, 5], maxOutputTokens: 4_000 },
    { id: "glm-4-air", label: "GLM-4 Air", price: [0.5, 0.5], maxOutputTokens: 16_000 },
    { id: "glm-4-flash", label: "GLM-4 Flash", price: [0, 0], maxOutputTokens: 16_000 },
  ],
};

export const DEFAULT_MODEL_BY_PROVIDER: Record<ProviderId, string> = {
  // Defaults bias toward the cheap, fast, current-gen model in each family
  // so a first-time user's first Run doesn't surprise them with a flagship
  // bill. Power users can switch to a bigger model in two clicks.
  // test/llm/model-table.test.ts fails when one of them stops being offered.
  anthropic: "claude-haiku-5-5",
  openai: "gpt-6-luna",
  gemini: "gemini-3.5-flash-lite",
  glm: "glm-5.1",
};

/** Static UI metadata — names, websites. Safe to load eagerly. */
export const PROVIDER_META: Record<
  ProviderId,
  { name: string; company: string; website: string; keyHelpUrl: string; keyPrefix?: string }
> = {
  anthropic: {
    name: "Claude",
    company: "Anthropic",
    website: "https://www.anthropic.com",
    keyHelpUrl: "https://console.anthropic.com/settings/keys",
    keyPrefix: "sk-ant-",
  },
  openai: {
    name: "OpenAI",
    company: "OpenAI",
    website: "https://openai.com",
    keyHelpUrl: "https://platform.openai.com/api-keys",
    keyPrefix: "sk-",
  },
  gemini: {
    name: "Gemini",
    company: "Google",
    website: "https://ai.google.dev",
    keyHelpUrl: "https://aistudio.google.com/app/apikey",
  },
  glm: {
    name: "GLM (Zhipu)",
    company: "Zhipu",
    website: "https://open.bigmodel.cn",
    keyHelpUrl: "https://open.bigmodel.cn/usercenter/apikeys",
  },
};

/** Rough token estimate from raw text — `length/4` is the standard heuristic
 *  for English and slightly under-counts CJK. Good enough for a pre-send
 *  cost preview; the provider returns exact counts on response. */
export function estimateInputTokens(text: string): number {
  if (!text) return 0;
  return Math.ceil(text.length / 4);
}

export function findModel(provider: ProviderId, modelId: string): ModelInfo | undefined {
  return MODELS_BY_PROVIDER[provider].find((m) => m.id === modelId);
}

/** The models to offer on a day (YYYY-MM-DD): all but those shut down by then. */
export function offeredModels(
  provider: ProviderId,
  today: string = todayLocalISO()
): readonly ModelInfo[] {
  return MODELS_BY_PROVIDER[provider].filter((m) => !m.endsOn || today < m.endsOn);
}

/**
 * The row of a model, which also covers its snapshots, such as
 * "gpt-4o-2024-08-06": they share its price, its output cap and its last day.
 * One that was shut down before its model has no row.
 */
export function rowFor(provider: ProviderId, modelId: string): ModelInfo | undefined {
  const exact = findModel(provider, modelId);
  if (exact || retiredModel(provider, modelId)) return exact;
  return findModel(provider, undatedModel(modelId));
}

/** The output limit to send: the user's own, or the model's when it takes less. */
export function outputLimitFor(provider: ProviderId, modelId: string, limit: number): number {
  return Math.min(limit, rowFor(provider, modelId)?.maxOutputTokens ?? limit);
}

export interface CostOptions {
  /**
   * How long the prompt was, for models that charge more for long ones.
   * Defaults to `inputTokens`, which is right for one request. Pass 0 when the
   * tokens add up many requests.
   */
  promptTokens?: number;
  /** The day of use (YYYY-MM-DD), for a price that changes on a date. Defaults to today. */
  on?: string;
}

/**
 * The row whose price a request for `modelId` gets on that day: the answering
 * model's when the vendor passes the request on.
 */
export function pricedModel(
  provider: ProviderId,
  modelId: string,
  on: string = todayLocalISO()
): ModelInfo | undefined {
  return rowFor(provider, answeredInstead(provider, modelId, on) ?? modelId);
}

/** The price of a request whose prompt has that many tokens; 0 for the ordinary price. */
export function priceAt(
  model: ModelInfo,
  promptTokens: number,
  on: string = todayLocalISO()
): TokenPrice | undefined {
  if (model.longPrompt && promptTokens > model.longPrompt.over) return model.longPrompt.price;
  if (model.nextPrice && on >= model.nextPrice.from) return model.nextPrice.price;
  return model.price;
}

/**
 * What those tokens cost in US dollars, or null when we have no price for the
 * model: unknown isn't free, so the caller has to say which it is.
 */
export function estimateCostUsd(
  provider: ProviderId,
  modelId: string,
  inputTokens: number,
  outputTokens: number,
  { promptTokens = inputTokens, on = todayLocalISO() }: CostOptions = {}
): number | null {
  const model = pricedModel(provider, modelId, on);
  const price = model && priceAt(model, promptTokens, on);
  if (!price) return null;
  const inListCurrency = (inputTokens * price[0] + outputTokens * price[1]) / 1_000_000;
  return inListCurrency / (PRICE_LISTS[provider].currency?.perUsd ?? 1);
}

/** Formats a USD cost into a tight string for the UI (≤3 sig figs).
 *  Uses "<$0.001" for amounts that would otherwise show as "$0.000". */
export function formatCostUsd(usd: number): string {
  if (!Number.isFinite(usd) || usd <= 0) return "$0";
  if (usd < 0.001) return "<$0.001";
  if (usd < 0.01) return `$${usd.toFixed(4)}`;
  if (usd < 1) return `$${usd.toFixed(3)}`;
  return `$${usd.toFixed(2)}`;
}

/** formatCostUsd with the sign kept, for logged spend. formatCostUsd
 *  shows anything at or below zero as "$0", which suits a cost estimate
 *  but not a spend log: the generic workspace.token_spend actions and
 *  synced data can carry a negative row (a refund or credit), and it
 *  must read "-$2.00", not "$0". Zero and positive amounts read exactly
 *  as formatCostUsd has them. */
export function formatSignedCostUsd(usd: number): string {
  if (Number.isFinite(usd) && usd < 0) return `-${formatCostUsd(-usd)}`;
  return formatCostUsd(usd);
}
