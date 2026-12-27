import { describe, expect, it } from "vitest";
import { pText } from "@/lib/analytics/p-text";

describe("pText", () => {
  it("gives the figure with its relation", () => {
    expect(pText(0.031)).toBe("p = 0.03");
    expect(pText(0.0312, 3)).toBe("p = 0.031");
    expect(pText(1)).toBe("p = 1.00");
  });

  it("never says a chance of 0", () => {
    expect(pText(0.0049)).toBe("p < 0.01");
    expect(pText(0)).toBe("p < 0.01");
    expect(pText(0.0004, 3)).toBe("p < 0.001");
    expect(pText(0.005)).toBe("p = 0.01");
  });
});
