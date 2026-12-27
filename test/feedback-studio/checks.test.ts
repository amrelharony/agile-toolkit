// @vitest-environment node
/**
 * Feedback Studio's checks and composed note (lib/feedback-studio/checks):
 * the base's line cues in this tool's own sentences, each only where it
 * counts (a judgement or "you are…" in what was seen, an absolute anywhere,
 * a "but" after praise in a note to keep, an impact that names no one it
 * touched), the 120-word limit, a required part left empty, and the note
 * as tidy sentences.
 */

import { describe, expect, it } from "vitest";
import {
  composeFeedback,
  feedbackChecks,
  missingParts,
  noteWords,
  tidyPart,
} from "@/lib/feedback-studio/checks";

const texts = (c: { text: string }[]) => c.map((x) => x.text);

describe("tidyPart", () => {
  it("collapses spaces, capitalises, makes a lone i a capital and adds a closing mark", () => {
    expect(tidyPart("  in   yesterday's standup ")).toBe("In yesterday's standup.");
    expect(tidyPart("i felt unsure and i'm still unsure")).toBe(
      "I felt unsure and I'm still unsure."
    );
    expect(tidyPart("how did that land for you", { question: true })).toBe(
      "How did that land for you?"
    );
    expect(tidyPart("Done already!")).toBe("Done already!");
    expect(tidyPart("   ")).toBe("");
  });

  it("leaves a link or an e-mail address as typed, and an Arabic closing mark alone", () => {
    expect(tidyPart("https://files.example.com/a on the board")).toBe(
      "https://files.example.com/a on the board."
    );
    expect(tidyPart("lee@example.com asked twice")).toBe("lee@example.com asked twice.");
    expect(tidyPart("كيف كان ذلك؟", { question: true })).toBe("كيف كان ذلك؟");
    expect(tidyPart("شكرا")).toBe("شكرا.");
  });

  it("asks a question only in a part meant as one", () => {
    // A Situation's own prompt is "When and where it happened".
    expect(tidyPart("when we demoed to the stakeholders")).toBe(
      "When we demoed to the stakeholders."
    );
    // Someone named Will.
    expect(tidyPart("Will spoke over Priya twice")).toBe("Will spoke over Priya twice.");
    expect(tidyPart("how did that land for you")).toBe("How did that land for you.");
    expect(tidyPart("let's try it next sprint", { question: true })).toBe(
      "Let's try it next sprint."
    );
  });
});

describe("composeFeedback and questions", () => {
  it("ends the situation with a full stop and the closing ask with a question mark", () => {
    expect(
      composeFeedback({
        model: "sbi",
        parts: {
          situation: "when we demoed to the stakeholders",
          behaviour: "Will spoke over Priya twice",
          impact: "she stopped her update",
          next: "how did that feel from your side",
        },
      })
    ).toBe(
      "When we demoed to the stakeholders. Will spoke over Priya twice. She stopped her update. How did that feel from your side?"
    );
  });
});

describe("composeFeedback", () => {
  it("writes the filled parts in the model's order, each a sentence", () => {
    expect(
      composeFeedback({
        model: "sbi",
        parts: {
          impact: "she stopped her update",
          situation: "in this morning's standup",
          behaviour: "you spoke over Priya twice",
        },
      })
    ).toBe("In this morning's standup. You spoke over Priya twice. She stopped her update.");
    expect(composeFeedback({ model: "coin", parts: {} })).toBe("");
  });
});

describe("feedbackChecks", () => {
  it("asks for each required part left empty, and only those", () => {
    expect(texts(feedbackChecks("sbi", "change", { situation: "In the review" }))).toEqual([
      "Fill in What they did.",
      "Fill in Impact.",
    ]);
    expect(missingParts("sbi", { situation: "x" })).toEqual(["What they did", "Impact"]);
  });

  it("flags a judgement word or 'you are…' only in what was seen", () => {
    const c = feedbackChecks("sbi", "change", {
      situation: "In standup, which was rude",
      behaviour: "you were rude and you're careless with names",
      impact: "we lost ten minutes",
    });
    expect(c).toEqual([
      { partId: "behaviour", text: "“rude” is a judgement. Say what you saw or heard instead." },
      { partId: "behaviour", text: "“you're careless” describes the person, not what they did." },
    ]);
  });

  it("checks COIN's observation and the Wrap's 'what you noticed' as what was seen", () => {
    expect(
      texts(feedbackChecks("coin", "change", { observation: "the notes were sloppy" }))
    ).toContain("“sloppy” is a judgement. Say what you saw or heard instead.");
    expect(texts(feedbackChecks("wrap", "change", { seen: "your attitude in reviews" }))).toContain(
      "“attitude” is a judgement. Say what you saw or heard instead."
    );
  });

  it("flags an absolute word in any part", () => {
    const c = feedbackChecks("sbi", "change", {
      situation: "Every time we plan",
      behaviour: "you always arrive late",
      impact: "we never start on time",
    });
    expect(c.filter((x) => x.text.includes("hard to agree with"))).toEqual([
      {
        partId: "situation",
        text: "“Every time” is hard to agree with. Name one or two times instead.",
      },
      {
        partId: "behaviour",
        text: "“always” is hard to agree with. Name one or two times instead.",
      },
      { partId: "impact", text: "“never” is hard to agree with. Name one or two times instead." },
    ]);
  });

  it("flags a 'but' after praise only in a note about something to keep", () => {
    const parts = {
      situation: "In the demo",
      behaviour: "you gave a great demo, but went over time",
      impact: "the team understood it",
    };
    const but = "A “but” can cancel the praise before it. Keep praise and asks apart.";
    expect(texts(feedbackChecks("sbi", "keep", parts))).toContain(but);
    expect(texts(feedbackChecks("sbi", "change", parts))).not.toContain(but);
  });

  it("asks an impact to say what it did to you, the team or the work", () => {
    const line = "Say what it did to you, the team or the work.";
    const base = { situation: "In planning", behaviour: "you drew the flow on the board" };
    expect(texts(feedbackChecks("sbi", "keep", { ...base, impact: "it was clear" }))).toContain(
      line
    );
    expect(
      texts(feedbackChecks("sbi", "keep", { ...base, impact: "it helped me see the risk" }))
    ).not.toContain(line);
    expect(
      texts(feedbackChecks("sbi", "keep", { ...base, impact: "the team saw the risk" }))
    ).not.toContain(line);
  });

  it("says a note over 120 words is too long, counting every part", () => {
    const long = Array.from({ length: 41 }, () => "word").join(" ");
    const parts = { situation: long, behaviour: long, impact: `${long} for us` };
    expect(noteWords("sbi", parts)).toBe(125);
    expect(texts(feedbackChecks("sbi", "change", parts))).toContain(
      "Shorter lands better: this is 125 words."
    );
  });

  it("has nothing to say about a clear note", () => {
    expect(
      feedbackChecks("sbi", "keep", {
        situation: "In Tuesday's sprint review",
        behaviour: "you walked the stakeholders through the checkout step by step",
        impact: "they asked us sharper questions",
      })
    ).toEqual([]);
  });
});
