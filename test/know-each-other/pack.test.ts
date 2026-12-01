import { describe, expect, it } from "vitest";
import { toBase64Url } from "@/lib/realtime/vote-room/crypto";
import { encodeQr } from "@/lib/qr/encode";
import { KNOW_SETTINGS_INITIAL, type KnowSettings } from "@/lib/know-each-other/state";
import {
  KNOW_FILL_PATH,
  KNOW_PACK_MAX_CHARS,
  KNOW_PASTE_MAX_CHARS,
  KNOW_REPLIES_MAX,
  KNOW_REPLY_LINK_MAX,
  KNOW_REPLY_MAX_CHARS,
  KNOW_REPLY_PREFIX,
  KNOW_PART_TOO_LONG,
  defaultFillAsk,
  fillAskFor,
  fillAskFromHash,
  fillLink,
  findKnowReplyCodes,
  makeFillLink,
  missingCodes,
  newKnowReplyId,
  packFillAsk,
  readFillAsk,
  readPastedReplies,
  readReplyCode,
  replyCodes,
  replyLink,
  type FillAsk,
  type KnowReply,
} from "@/lib/know-each-other/pack";
import { KNOW_MAX } from "@/lib/stores/workspace-types";

/**
 * Know Each Other's fill-in links and reply codes (P3.4 chain C): the ask
 * a link carries (the starter lists left out, so it fits a QR code), the
 * reply code that comes back (one code, or one per part when it doesn't
 * fit), and pasted replies grouped by reply id. Every read is hostile:
 * unknown keys, text over its cap, bad base64url, lone surrogates and bad
 * ids are refused, never repaired into something else.
 */

/** A code typed by hand: any JSON text as base64url, with no cleaning. */
const raw = (value: unknown) =>
  toBase64Url(new TextEncoder().encode(typeof value === "string" ? value : JSON.stringify(value)));

/** n characters of 3-byte text (each is 3 bytes in UTF-8). */
const wide = (n: number) => "あ".repeat(n);
const english = (n: number, seed = "a") => `${seed}${"x".repeat(Math.max(0, n - seed.length))}`;

const settings = (over: Partial<KnowSettings> = {}): KnowSettings => ({
  ...KNOW_SETTINGS_INITIAL,
  ...over,
});

/** n prompts at their caps, with ids as the page makes them ("k" and 8). */
const lines = (n: number, prefix: string, label = 40, text = 160) =>
  Array.from({ length: n }, (_, i) => ({
    id: `k${prefix}${String(i).padStart(7, "0")}`,
    label: english(label, `${prefix}${i} `),
    text: english(text, `${prefix}${i} q `),
  }));

describe("the ask a fill-in link carries", () => {
  it("leaves the starter lists out, so a default link is short and fits a QR code", () => {
    const made = makeFillLink(settings());
    expect(made.ok).toBe(true);
    if (!made.ok) return;
    expect(made.code.length).toBeLessThan(80);
    expect(made.path).toBe(`${KNOW_FILL_PATH}#ask=${made.code}`);
    expect(readFillAsk(made.code)).toEqual(defaultFillAsk());
    // A full address with a long name still fits a QR code.
    const named = makeFillLink(settings(), { host: "Priya Raman-Okonkwo" });
    expect(named.ok && encodeQr(fillLink(named.code, "https://agile.example.com"))).toBeTruthy();
  });

  it("carries the facilitator's name, and reads back exactly what it asks", () => {
    const made = makeFillLink(
      settings({
        manualPrompts: [{ id: "kabc12345", label: "Mornings", text: "How do you start the day?" }],
        factsAsked: 3,
        wordSetId: "how-i-work",
      }),
      { host: "  Priya  ", parts: ["manual", "facts", "words"] }
    );
    if (!made.ok) throw new Error(made.reason);
    const ask = readFillAsk(made.code)!;
    expect(ask).toEqual<FillAsk>({
      host: "Priya",
      parts: ["manual", "facts", "words"],
      manual: [{ id: "kabc12345", label: "Mornings", text: "How do you start the day?" }],
      map: [],
      factIdeas: defaultFillAsk().factIdeas,
      facts: 3,
      wordSetId: "how-i-work",
    });
  });

  it("round-trips custom maps and fact ideas, and keeps only the first three ideas", () => {
    const branches = lines(3, "b");
    const facts = lines(5, "f");
    const ask = fillAskFor(settings({ mapBranches: branches, factPrompts: facts }), {
      parts: ["map", "facts"],
    })!;
    expect(ask.factIdeas).toEqual(facts.slice(0, 3).map((f) => f.text));
    const packed = packFillAsk(ask);
    if (!packed.ok) throw new Error(packed.reason);
    expect(readFillAsk(packed.code)).toEqual(ask);
  });

  it("asks only for parts with something to ask, and says when nothing is left", () => {
    expect(makeFillLink(settings({ linkParts: [] }))).toEqual({
      ok: false,
      reason: "nothing_to_ask",
    });
    expect(
      makeFillLink(settings({ manualPrompts: [], factsAsked: 0 }), {
        parts: ["manual", "facts"],
      })
    ).toEqual({ ok: false, reason: "nothing_to_ask" });
    const ask = fillAskFor(settings({ factsAsked: 0 }))!;
    expect(ask.parts).toEqual(["manual", "map", "words"]);
    expect(ask.facts).toBe(0);
    // The settings' own parts, unless the caller names others.
    expect(fillAskFor(settings({ linkParts: ["map"] }))!.parts).toEqual(["map"]);
  });

  it("refuses a link past its cap: every list at its caps with all four parts is too long", () => {
    const full = settings({
      manualPrompts: lines(KNOW_MAX.prompts, "m"),
      mapBranches: lines(KNOW_MAX.branches, "b"),
      factPrompts: lines(KNOW_MAX.prompts, "f"),
      factsAsked: KNOW_MAX.facts,
    });
    expect(makeFillLink(full, { host: english(80) })).toEqual({ ok: false, reason: "too_long" });
    // Fewer parts fit.
    const manual = makeFillLink(full, { parts: ["manual"] });
    expect(manual.ok).toBe(true);
    if (manual.ok) expect(manual.code.length).toBeLessThanOrEqual(KNOW_PACK_MAX_CHARS);
  });

  it("reads an address with no #ask= as the starter lists, and an unreadable one as nothing", () => {
    expect(fillAskFromHash("")).toEqual(defaultFillAsk());
    expect(fillAskFromHash("#")).toEqual(defaultFillAsk());
    const made = makeFillLink(settings(), { host: "Priya" });
    if (!made.ok) throw new Error(made.reason);
    expect(fillAskFromHash(`#ask=${made.code}`)?.host).toBe("Priya");
    expect(fillAskFromHash(`#ask=${made.code.slice(0, -6)}`)).toBeNull();
    expect(fillAskFromHash("#ask=")).toBeNull();
    expect(fillAskFromHash("#ask=%%%")).toBeNull();
  });

  it("refuses hostile asks: unknown keys, other versions, bad parts, text over its cap", () => {
    const ok = { v: 1, p: "mw", f: 0, w: "with-people" };
    expect(readFillAsk(raw(ok))).not.toBeNull();
    for (const bad of [
      { ...ok, x: 1 },
      { ...ok, v: 2 },
      { ...ok, p: "" },
      { ...ok, p: "wm" },
      { ...ok, p: "mx" },
      { ...ok, f: 2 },
      { ...ok, p: "mfw", f: 0 },
      { v: 1, p: "f", f: 4 },
      { ...ok, w: "not-a-set" },
      { ...ok, p: "m", w: "with-people" },
      { ...ok, b: [["a", "Branch", "Q"]] },
      { ...ok, h: "Pri‮ya" },
      { ...ok, h: english(81) },
      { ...ok, m: [["Bad Id", "Label", "Question"]] },
      { ...ok, m: [["a", english(41), "Question"]] },
      { ...ok, m: [["a", "Label", english(161)]] },
      {
        ...ok,
        m: [
          ["a", "Same", "Q1"],
          ["b", " same ", "Q2"],
        ],
      },
      {
        ...ok,
        m: [
          ["a", "One", "Q1"],
          ["a", "Two", "Q2"],
        ],
      },
      { ...ok, m: [] },
      { v: 1, p: "f", f: 1, g: ["a", "b", "c", "d"] },
      { v: 1, p: "f", f: 1, g: [""] },
    ]) {
      expect(readFillAsk(raw(bad)), JSON.stringify(bad)).toBeNull();
    }
    expect(readFillAsk("not base64!")).toBeNull();
    expect(readFillAsk(raw("{not json"))).toBeNull();
    expect(readFillAsk("A".repeat(KNOW_PACK_MAX_CHARS + 1))).toBeNull();
  });

  it("strips hidden characters from the facilitator's own prompts, so the link still reads", () => {
    const made = makeFillLink(
      settings({
        manualPrompts: [
          { id: "ka0000000", label: "Mor‏nings", text: "How do you‮ start?" },
          // The same label once the mark is out: left out, as the reader refuses a repeat.
          { id: "kb0000000", label: "Mornings", text: "Again?" },
        ],
      }),
      { parts: ["manual"] }
    );
    if (!made.ok) throw new Error(made.reason);
    expect(readFillAsk(made.code)?.manual).toEqual([
      { id: "ka0000000", label: "Mornings", text: "How do you start?" },
    ]);
  });

  it("strips lone surrogates from what it reads", () => {
    const ask = readFillAsk(raw('{"v":1,"p":"m","f":0,"m":[["a","Hel\\ud800lo","Why?"]]}'));
    expect(ask?.manual).toEqual([{ id: "a", label: "Hello", text: "Why?" }]);
  });
});

/* ── Replies ─────────────────────────────────────────────────────────── */

const REPLY: KnowReply = {
  id: "abcd1234",
  name: "Maya",
  manual: [
    { headId: "reach-me", label: "Best ways to reach me", text: "Chat for quick things" },
    { headId: "", label: "Mornings", text: "Slow starts" },
  ],
  map: [{ headId: "fun", label: "What I do for fun", items: ["Hiking", "Baking"] }],
  facts: ["I once met a famous chef"],
  words: { setId: "with-people", picks: ["fair", "funny"] },
};

/** A reply with every part at its caps, in text of `chars`. */
const fullReply = (chars: (n: number) => string): KnowReply => ({
  id: "full0000",
  name: chars(KNOW_MAX.name),
  manual: Array.from({ length: KNOW_MAX.prompts }, (_, i) => ({
    headId: `k${String(i).padStart(8, "0")}`,
    label: `${i}${chars(KNOW_MAX.promptLabel - 1)}`,
    text: chars(KNOW_MAX.answer),
  })),
  map: Array.from({ length: KNOW_MAX.branches }, (_, i) => ({
    headId: `k${String(i).padStart(8, "1")}`,
    label: `${i}${chars(KNOW_MAX.promptLabel - 1)}`,
    items: Array.from({ length: KNOW_MAX.branchItems }, () => chars(KNOW_MAX.mapItem)),
  })),
  facts: Array.from({ length: KNOW_MAX.facts }, () => chars(KNOW_MAX.fact)),
  words: { setId: "what-i-bring", picks: ["curious", "reliable", "flexible", "decides"] },
});

describe("reply codes", () => {
  it("round-trips a reply in one code, with a link to the facilitator's page", () => {
    const made = replyCodes(REPLY);
    if (!made.ok) throw new Error(made.problem);
    expect(made.codes).toHaveLength(1);
    const [code] = made.codes;
    expect(code.startsWith(KNOW_REPLY_PREFIX)).toBe(true);
    expect(readReplyCode(code)).toEqual({ id: REPLY.id, total: 1, reply: REPLY });
    expect(replyLink(code, "https://x.example")).toBe(
      `https://x.example/know-each-other#reply=${code}`
    );
    expect(code.length).toBeLessThan(KNOW_REPLY_LINK_MAX);
  });

  it("makes reply ids of 8 link-safe characters", () => {
    for (let i = 0; i < 20; i++) expect(newKnowReplyId()).toMatch(/^[A-Za-z0-9_-]{8}$/);
  });

  it("fits a whole reply at every cap in English in one code", () => {
    const made = replyCodes(fullReply((n) => english(n)));
    if (!made.ok) throw new Error(made.problem);
    expect(made.codes).toHaveLength(1);
    expect(made.codes[0].length).toBeLessThanOrEqual(KNOW_REPLY_MAX_CHARS);
  });

  it("splits a reply at every cap in 3-byte text into one code per part, each under the cap", () => {
    const reply = fullReply(wide);
    const made = replyCodes(reply);
    if (!made.ok) throw new Error(made.problem);
    expect(made.codes).toHaveLength(3);
    const read = made.codes.map((c) => readReplyCode(c)!);
    read.forEach((r, i) => {
      expect(made.codes[i].length).toBeLessThanOrEqual(KNOW_REPLY_MAX_CHARS);
      expect(r).toMatchObject({ id: reply.id, total: 3, reply: { name: reply.name } });
    });
    expect(read[0].reply.manual).toEqual(reply.manual);
    expect(read[1].reply.map).toEqual(reply.map);
    expect(read[2].reply).toMatchObject({ facts: reply.facts, words: reply.words });
    // Pasted together, they make the whole reply again.
    const pasted = readPastedReplies(made.codes.join("\n"));
    expect(pasted.groups).toHaveLength(1);
    expect(pasted.groups[0].reply).toEqual(reply);
    expect(missingCodes(pasted.groups[0])).toBe(0);
  });

  it("refuses a part too long for a code on its own", () => {
    const reply: KnowReply = {
      id: "long0000",
      name: "Maya",
      manual: Array.from({ length: 10 }, (_, i) => ({
        headId: "",
        label: `Prompt ${i}`,
        text: wide(600),
      })),
    };
    expect(replyCodes(reply)).toEqual({ ok: false, problem: KNOW_PART_TOO_LONG });
  });

  it("refuses hostile codes", () => {
    const ok = { v: 1, i: "abcd1234", t: 1, n: "Maya", g: ["A fact"] };
    const code = (body: unknown) => `${KNOW_REPLY_PREFIX}${raw(body)}`;
    expect(readReplyCode(code(ok))).not.toBeNull();
    for (const bad of [
      { ...ok, x: 1 },
      { ...ok, v: 2 },
      { ...ok, i: "short" },
      { ...ok, i: "abc/1234" },
      { ...ok, t: 0 },
      { ...ok, t: 4 },
      { ...ok, n: "" },
      { ...ok, n: "Ma\u0007ya" },
      { ...ok, n: english(81) },
      { ...ok, g: [] },
      { ...ok, g: ["one", "two", "three", "four"] },
      { ...ok, g: [english(121)] },
      { ...ok, g: ["My [secret] fact"] },
      { ...ok, m: [["Bad Id", "Label", "Answer"]] },
      { ...ok, m: [["a", "Label", english(281)]] },
      {
        ...ok,
        m: [
          ["a", "One", "x"],
          ["a", "Two", "y"],
        ],
      },
      {
        ...ok,
        m: [
          ["", "Same", "x"],
          ["", "same", "y"],
        ],
      },
      { ...ok, b: [["fun", "Fun", []]] },
      { ...ok, b: [["fun", "Fun", Array.from({ length: 7 }, () => "x")]] },
      { ...ok, b: [["fun", "Fun", [english(61)]]] },
      { ...ok, w: { s: "with-people", p: ["not-a-word"] } },
      { ...ok, w: { s: "with-people", p: ["fair", "fair"] } },
      { ...ok, w: { s: "with-people", p: ["fair", "funny", "honest", "tactful", "encouraging"] } },
      { ...ok, w: { s: "with-people", p: ["fair"], x: 1 } },
      { v: 1, i: "abcd1234", t: 1, n: "Maya" },
    ]) {
      expect(readReplyCode(code(bad)), JSON.stringify(bad)).toBeNull();
    }
    expect(readReplyCode(`AT1.${raw(ok)}`)).toBeNull();
    expect(readReplyCode(`${KNOW_REPLY_PREFIX}not base64!`)).toBeNull();
    expect(readReplyCode(`${KNOW_REPLY_PREFIX}${"A".repeat(KNOW_REPLY_MAX_CHARS)}`)).toBeNull();
    // A lone surrogate is stripped, never kept.
    expect(
      readReplyCode(
        `${KNOW_REPLY_PREFIX}${raw('{"v":1,"i":"abcd1234","t":1,"n":"Ma\\udc00ya","g":["x"]}')}`
      )?.reply.name
    ).toBe("Maya");
  });
});

describe("pasted replies", () => {
  const codesOf = (reply: KnowReply) => {
    const made = replyCodes(reply);
    if (!made.ok) throw new Error(made.problem);
    return made.codes;
  };

  it("finds codes in a message (a code, or the link it came in), each once", () => {
    const [code] = codesOf(REPLY);
    const text = `Hi! ${code}\nOr open https://x.example/know-each-other#reply=${code} thanks`;
    expect(findKnowReplyCodes(text)).toEqual([code]);
    const read = readPastedReplies(text);
    expect(read).toMatchObject({ found: 1, unreadable: 0, overflow: 0, tooMuch: false });
    expect(read.groups.map((g) => g.name)).toEqual(["Maya"]);
  });

  it("groups several replies, says which codes can't be read, and joins a late code to its reply", () => {
    const lee: KnowReply = { id: "lee00000", name: "Lee", facts: ["I juggle"] };
    const split = codesOf(fullReply(wide));
    const first = readPastedReplies(
      [codesOf(REPLY)[0], codesOf(lee)[0], split[0], `${KNOW_REPLY_PREFIX}garbage`].join(" ")
    );
    expect(first.unreadable).toBe(1);
    expect(first.groups.map((g) => g.name)).toEqual(["Maya", "Lee", fullReply(wide).name]);
    expect(missingCodes(first.groups[2])).toBe(2);
    const later = readPastedReplies(split.slice(1).join("\n"), first.groups);
    expect(later.groups).toHaveLength(3);
    expect(missingCodes(later.groups[2])).toBe(0);
    expect(later.groups[2].reply.map).toHaveLength(KNOW_MAX.branches);
    // The earlier list isn't changed in place.
    expect(missingCodes(first.groups[2])).toBe(2);
  });

  it("refuses a code that clashes with the rest of its reply", () => {
    const split = codesOf(fullReply(wide));
    const other = codesOf({ ...fullReply(wide), name: "Someone else" });
    const read = readPastedReplies([split[0], other[1]].join("\n"));
    expect(read.unreadable).toBe(1);
    expect(read.groups).toHaveLength(1);
  });

  it("reads at most 20 replies, and nothing from a paste over its cap", () => {
    const codes = Array.from(
      { length: KNOW_REPLIES_MAX + 2 },
      (_, i) => codesOf({ id: `p${String(i).padStart(7, "0")}`, name: `P${i}`, facts: ["x"] })[0]
    );
    const read = readPastedReplies(codes.join("\n"));
    expect(read.groups).toHaveLength(KNOW_REPLIES_MAX);
    expect(read.overflow).toBe(2);
    expect(readPastedReplies(`${codes[0]} ${"x".repeat(KNOW_PASTE_MAX_CHARS)}`)).toMatchObject({
      tooMuch: true,
      groups: [],
    });
  });
});
