/**
 * Why an answer ended. Every vendor says it in a field of a normal reply; the
 * adapters read it, and `endingNote` puts it into words. Replies here are
 * stand-ins in the vendors' documented shape.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { anthropicAdapter } from "@/lib/llm/adapters/anthropic";
import { geminiAdapter } from "@/lib/llm/adapters/gemini";
import { glmAdapter, openaiAdapter } from "@/lib/llm/adapters/openai-compatible";
import { cutToFit, endingNote, markedToFit, withEndingMark } from "@/lib/llm/ending";
import type { AnswerEnding, LlmAdapter } from "@/lib/llm/types";

const sse = (events: unknown[], done = false) =>
  events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("") + (done ? "data: [DONE]\n\n" : "");

const claude = (stop: string | null, text = "Half") =>
  sse([
    { type: "message_start", message: { usage: { input_tokens: 10 } } },
    { type: "content_block_delta", delta: { type: "text_delta", text } },
    ...(stop
      ? [{ type: "message_delta", delta: { stop_reason: stop }, usage: { output_tokens: 5 } }]
      : []),
  ]);
const chat = (reason: string | null, done = true) =>
  sse(
    [
      { choices: [{ delta: { content: "Half" }, finish_reason: null }] },
      ...(reason ? [{ choices: [{ delta: {}, finish_reason: reason }] }] : []),
      { choices: [], usage: { prompt_tokens: 10, completion_tokens: 5 } },
    ],
    done
  );
const gemini = (reason: string | undefined, extra: object = {}) =>
  sse([
    {
      candidates: [{ content: { parts: [{ text: "Half" }] }, finishReason: reason }],
      usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 },
      ...extra,
    },
  ]);

async function run(adapter: LlmAdapter, body: string) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(body, { status: 200 }))
  );
  let text = "";
  const result = await adapter.call(
    { prompt: "hi", signal: new AbortController().signal, onChunk: (t) => (text += t) },
    { apiKey: "not-a-key", model: "some-model" },
    1024
  );
  return { ...result, text };
}
afterEach(() => vi.unstubAllGlobals());

describe("what each vendor's reply says about its end", () => {
  const cases: [string, LlmAdapter, string, AnswerEnding | undefined][] = [
    ["Claude end_turn", anthropicAdapter, claude("end_turn"), "finished"],
    ["Claude max_tokens", anthropicAdapter, claude("max_tokens"), "cut_off"],
    ["Claude refusal", anthropicAdapter, claude("refusal"), "refused"],
    ["Claude, closed half way", anthropicAdapter, claude(null), "stopped"],
    ["Claude, a reason we don't know", anthropicAdapter, claude("something_new"), undefined],
    ["OpenAI stop", openaiAdapter, chat("stop"), "finished"],
    ["OpenAI length", openaiAdapter, chat("length"), "cut_off"],
    ["OpenAI content_filter", openaiAdapter, chat("content_filter"), "blocked"],
    ["OpenAI, closed half way", openaiAdapter, chat(null, false), "stopped"],
    ["OpenAI, done without a reason", openaiAdapter, chat(null), undefined],
    ["GLM length", glmAdapter, chat("length"), "cut_off"],
    ["GLM sensitive", glmAdapter, chat("sensitive"), "blocked"],
    ["GLM network_error", glmAdapter, chat("network_error"), "stopped"],
    ["Gemini STOP", geminiAdapter, gemini("STOP"), "finished"],
    ["Gemini MAX_TOKENS", geminiAdapter, gemini("MAX_TOKENS"), "cut_off"],
    ["Gemini SAFETY", geminiAdapter, gemini("SAFETY"), "blocked"],
    ["Gemini OTHER", geminiAdapter, gemini("OTHER"), "stopped"],
    ["Gemini, closed half way", geminiAdapter, gemini(undefined), "stopped"],
  ];
  it.each(cases)("%s", async (_name, adapter, body, ending) => {
    const result = await run(adapter, body);
    expect(result.text).toBe("Half");
    expect(result.ending).toBe(ending);
  });

  it("Gemini, a blocked prompt: no candidate, only a reason", async () => {
    const body = sse([
      {
        promptFeedback: { blockReason: "PROHIBITED_CONTENT" },
        usageMetadata: { promptTokenCount: 10 },
      },
    ]);
    expect(await run(geminiAdapter, body)).toEqual({
      text: "",
      inputTokens: 10,
      outputTokens: -1,
      ending: "blocked",
    });
  });
});

describe("Gemini's thinking tokens", () => {
  const usage = async (usageMetadata: object) =>
    (await run(geminiAdapter, gemini("STOP", { usageMetadata }))).outputTokens;

  it("count as output, because Google bills them as output", async () => {
    expect(
      await usage({ promptTokenCount: 10, candidatesTokenCount: 100, thoughtsTokenCount: 900 })
    ).toBe(1_000);
    // All of it went on thinking.
    expect(await usage({ promptTokenCount: 10, thoughtsTokenCount: 1024 })).toBe(1_024);
    // A reply without the field counts as before, and none at all is unknown.
    expect(await usage({ promptTokenCount: 10, candidatesTokenCount: 5 })).toBe(5);
    expect(await usage({ promptTokenCount: 10 })).toBe(-1);
  });
});

describe("endingNote", () => {
  const note = (ending: AnswerEnding | undefined, p: object = {}) =>
    endingNote(ending, {
      hasText: true,
      provider: "Claude",
      limit: 1_024,
      userLimit: 1_024,
      ...p,
    });

  it("is nothing for a whole answer, or for a reason we don't know", () => {
    expect(note("finished")).toBeNull();
    expect(note(undefined)).toBeNull();
  });

  it("names the user's limit, and where to raise it", () => {
    expect(note("cut_off")).toEqual({
      fact: "Cut off at your limit of 1,024 tokens.",
      advice: "Raise it in AI settings and run again.",
      inSettings: true,
      announce: "Response cut off at your limit of 1,024 tokens.",
    });
    expect(note("cut_off", { hasText: false })).toEqual({
      fact: "The model used all 1,024 tokens for thinking and wrote no answer.",
      advice: "Raise the limit in AI settings and run again.",
      inSettings: true,
      announce: "No response. The model used all 1,024 tokens for thinking and wrote no answer.",
    });
  });

  it("doesn't send people to raise a limit that can't go up", () => {
    expect(note("cut_off", { limit: 64_000, userLimit: 64_000 })).toMatchObject({
      fact: "Cut off at your limit of 64,000 tokens.",
      advice: "Ask for a shorter answer.",
      inSettings: false,
    });
    expect(note("cut_off", { limit: 4_000, userLimit: 16_000 })).toMatchObject({
      fact: "Cut off at 4,000 tokens, the most this model writes.",
      advice: "Ask for a shorter answer, or pick another model in AI settings.",
      inSettings: true,
    });
  });

  it("calls a refusal a refusal and a filter a filter", () => {
    expect(note("refused", { hasText: false })?.fact).toBe(
      "Claude declined to answer this prompt."
    );
    expect(note("refused")?.fact).toBe("Claude declined to go on, so the answer stops here.");
    expect(note("blocked", { hasText: false, provider: "Gemini" })?.fact).toBe(
      "Gemini's content filter blocked the answer."
    );
    expect(note("blocked")?.announce).toBe(
      "Response stopped. Claude's content filter stopped the answer here."
    );
  });

  it("never leaves an empty answer without a word", () => {
    for (const ending of ["finished", "stopped", undefined] as const) {
      expect(note(ending, { hasText: false })).toMatchObject({
        fact: "The model sent no answer.",
        advice: "Run it again.",
      });
    }
    expect(note("stopped")).toMatchObject({
      fact: "The answer stopped early.",
      advice: "Run it again for the rest.",
    });
  });
});

describe("withEndingMark", () => {
  it("adds the reason in brackets, and nothing to a whole answer", () => {
    expect(withEndingMark("Half", "Cut off at your limit of 1,024 tokens.")).toBe(
      "Half\n\n[Cut off at your limit of 1,024 tokens.]"
    );
    expect(withEndingMark("Whole", undefined)).toBe("Whole");
  });

  it("doesn't call it the reader's limit where colleagues read it", () => {
    const mark = (fact: string) => withEndingMark("Half", fact, true);
    expect(mark("Cut off at your limit of 1,024 tokens.")).toBe(
      "Half\n\n[Cut off at the output limit of 1,024 tokens.]"
    );
    expect(mark("The answer stopped early.")).toBe("Half\n\n[The answer stopped early.]");
  });
});

describe("cutToFit", () => {
  it("says that the log cut it, after what the provider said", () => {
    expect(cutToFit(4_000, undefined)).toBe("Cut to 4,000 characters to fit this log.");
    expect(cutToFit(8_000, "The answer stopped early.")).toBe(
      "The answer stopped early. Then cut to 8,000 characters to fit this log."
    );
  });
});

describe("markedToFit", () => {
  const FACT = "Cut off at your limit of 1,024 tokens.";

  it("keeps a text that fits as it is, with its mark if it has one", () => {
    expect(markedToFit("x".repeat(200), 200)).toBe("x".repeat(200));
    expect(markedToFit("Half", 200, FACT)).toBe(`Half\n\n[${FACT}]`);
  });

  it("says so when it cuts, and stays within the length with both facts", () => {
    expect(markedToFit("x".repeat(201), 200)).toMatch(
      /^x+\n\n\[Cut to 200 characters to fit this log\.\]$/
    );
    const both = markedToFit("x".repeat(199), 200, FACT);
    expect(both).toHaveLength(200);
    expect(both).toMatch(/^x+\n\n\[Cut off at .* Then cut to 200 characters to fit this log\.\]$/);
  });
});
