import { describe, expect, it } from "vitest";
import { axisName, cutToWidth } from "@/lib/charts/chart-text";

describe("cutToWidth", () => {
  it("cuts by width, so a name in capitals fits too, and never through an emoji", () => {
    expect(cutToWidth("Payments gateway", 148)).toBe("Payments gateway");
    // As many letters as fit in small ones run past the room in capitals.
    expect(cutToWidth("payments gateway migration", 148)).toMatch(/^payments gateway.*…$/);
    expect(cutToWidth("PAYMENTS GATEWAY MIGRATION", 148)).toBe("PAYMENTS GATEWA…");
    expect(cutToWidth("🚀".repeat(20), 148)).toBe(`${"🚀".repeat(8)}…`);
  });
});

/** A chart's name axis wraps at spaces only, so a name is cut to lines that fit it. */
describe("axisName", () => {
  it("leaves a name that fits alone", () => {
    expect(axisName("Code review", 112)).toBe("Code review");
    expect(axisName("Security review and sign-off", 120)).toBe("Security review and sign-off");
    expect(axisName("", 112)).toBe("");
  });

  it("cuts a word longer than its line, sooner in capitals", () => {
    expect(axisName("Verfügbarkeitsüberwachungsinfrastruktur", 112)).toBe("Verfügbarkeitsü…");
    expect(axisName("AUTHENTICATIONS", 112)).toMatch(/^AUTHENTIC.*…$/);
  });

  it("keeps a long name to two lines", () => {
    expect(
      axisName("Waiting for the security review and sign-off by the platform team", 112)
    ).toMatch(/^Waiting for the security rev.*…$/);
    expect(axisName("SECURITY REVIEW PLATFORM TEAM GATEWAY", 112)).toBe("SECURITY REVIEW PLATF…");
    // The last line is a cut word: it says so once.
    expect(axisName("New Verfügbarkeitsüberwachungsinfrastruktur team", 112)).toBe(
      "New Verfügbarkeitsü…"
    );
  });

  it("never splits an emoji", () => {
    expect(axisName("👩‍💻👩‍💻👩‍💻👩‍💻👩‍💻", 60)).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
  });
});
