import { describe, expect, it } from "vitest";
import { cn, TEXT_SIZES } from "@/lib/utils";
import config from "../../tailwind.config";

describe("cn", () => {
  it("keeps an outline's style beside its width", () => {
    expect(cn("outline outline-2 outline-offset-2 outline-accent")).toBe(
      "outline outline-2 outline-offset-2 outline-accent"
    );
    expect(cn("focus-visible:outline", "focus-visible:outline-2")).toBe(
      "focus-visible:outline focus-visible:outline-2"
    );
  });

  it("still lets the later outline win", () => {
    expect(cn("outline", "outline-none")).toBe("outline-none");
    expect(cn("outline-dashed", "outline")).toBe("outline");
    expect(cn("outline-1", "outline-2")).toBe("outline-2");
    expect(cn("outline-1", "outline-[3px]")).toBe("outline-[3px]");
    expect(cn("outline-danger", "outline-accent")).toBe("outline-accent");
  });

  it("keeps one of our text sizes beside a colour, and the later of two sizes", () => {
    expect(cn("text-fluid-h3 font-bold", "text-accent")).toBe(
      "text-fluid-h3 font-bold text-accent"
    );
    expect(cn("text-text text-caption")).toBe("text-text text-caption");
    expect(cn("text-sm", "text-fluid-h2")).toBe("text-fluid-h2");
    expect(cn("text-caption", "text-base")).toBe("text-base");
  });

  it("knows every text size there is", () => {
    const sizes = config.theme?.extend?.fontSize ?? config.theme?.fontSize ?? {};
    expect([...TEXT_SIZES].sort()).toEqual(Object.keys(sizes).sort());
  });
});
