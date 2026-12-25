import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";
import { CSP_HOSTS } from "@/lib/site/csp.mjs";
import type { WhiteboardEmbed } from "@/lib/stores/workspace-types";
import { embedFixture } from "./object-fixtures";

/**
 * A pasted YouTube, Loom or Figma link makes an embed. The site's
 * Content-Security-Policy refuses a frame of any host it doesn't list, and the
 * browser leaves a blank box where one was refused, so the board has to show
 * the link instead.
 */

const h = vi.hoisted(() => ({ allow: null as null | boolean }));

vi.mock("@/app/(tools)/canvas/lib/frame-allowed", async (original) => {
  const real = await original<typeof import("@/app/(tools)/canvas/lib/frame-allowed")>();
  return { frameAllowed: (url: string) => h.allow ?? real.frameAllowed(url) };
});

import { EmbedObject } from "@/app/(tools)/canvas/components/objects/embed-object";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";

const draw = (src: string, kind: WhiteboardEmbed["kind"]) =>
  render(
    <EmbedObject
      object={embedFixture({ src, kind }) as WhiteboardEmbed}
      selected={false}
      onPointerDown={() => {}}
    />
  ).container;

beforeEach(() => {
  h.allow = null;
  useCanvasStore.setState({ presentationFrameIndex: null });
});

describe("an embed on the board", () => {
  it.each([
    [
      "youtube",
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      "YouTube video",
      "youtube.com/watch?v=dQw4w9WgXcQ",
    ],
    [
      "loom",
      "https://www.loom.com/share/0123456789abcdef0123456789abcdef",
      "Loom video",
      "loom.com/share/0123456789abcdef0123456789abcdef",
    ],
    [
      "figma",
      "https://www.figma.com/design/AbC123/Checkout",
      "Figma file",
      "figma.com/design/AbC123/Checkout",
    ],
  ] as const)(
    "names a %s link the policy refuses, and says how it opens",
    (kind, src, name, shown) => {
      const box = draw(src, kind);
      expect(box.querySelector("iframe")).toBeNull();
      expect(box.textContent).toContain(name);
      expect(box.textContent).toContain(shown);
      expect(box.textContent).toContain("Open link");
    }
  );

  it("draws the frame of a host the policy lets in", () => {
    h.allow = true;
    const box = draw("https://www.youtube.com/watch?v=dQw4w9WgXcQ", "youtube");
    expect(box.querySelector("iframe")?.getAttribute("src")).toBe(
      "https://www.youtube.com/embed/dQw4w9WgXcQ"
    );
    expect(box.textContent).not.toContain("Open link");
  });

  it("keeps how it opens out of an exported picture, and its name and address in it", () => {
    const box = draw("https://www.youtube.com/watch?v=dQw4w9WgXcQ", "youtube");
    // What the picture exports leave out (lib/whiteboard/export's capture).
    box.querySelectorAll("[data-canvas-export-ignore]").forEach((el) => el.remove());
    expect(box.textContent).toBe("YouTube videoyoutube.com/watch?v=dQw4w9WgXcQ");
  });

  it("says how it opens only while there is a menu to open it from, not while presenting", () => {
    const box = draw("https://www.youtube.com/watch?v=dQw4w9WgXcQ", "youtube");
    act(() => useCanvasStore.setState({ presentationFrameIndex: 0 }));
    expect(box.textContent).toBe("YouTube videoyoutube.com/watch?v=dQw4w9WgXcQ");
    act(() => useCanvasStore.setState({ presentationFrameIndex: null }));
    expect(box.textContent).toContain("Open link");
  });

  it("names its frame for a screen reader as the board does", () => {
    h.allow = true;
    const box = draw("https://www.loom.com/share/0123456789abcdef0123456789abcdef", "loom");
    expect(box.querySelector("iframe")?.title).toBe("Loom video");
  });

  it("gives a link it can't show the same name, and its whole address", () => {
    const channel = `https://www.youtube.com/@agile-coaching/playlists?view=${"x".repeat(60)}`;
    const box = draw(channel, "youtube");
    expect(box.textContent).toBe(`YouTube video${channel.slice("https://www.".length)}`);
    expect(draw("", "generic").textContent).toBe("Web pageNo address");
  });

  it("doesn't offer to open a link it can't use", () => {
    const box = draw("javascript:alert(1)", "youtube");
    expect(box.querySelector("iframe")).toBeNull();
    expect(box.textContent).not.toContain("Open link");
  });
});

describe("which frames the policy lets in", () => {
  it("goes by the list the header is built from", async () => {
    const { frameAllowed } = await vi.importActual<
      typeof import("@/app/(tools)/canvas/lib/frame-allowed")
    >("@/app/(tools)/canvas/lib/frame-allowed");
    const listed = CSP_HOSTS.filter((x) => x.directives.includes("frame-src"));
    expect(listed.length).toBeGreaterThan(0);
    for (const x of listed) expect(frameAllowed(`${x.source}/page`)).toBe(true);
    expect(frameAllowed("https://www.youtube.com/embed/dQw4w9WgXcQ")).toBe(
      listed.some((x) => x.source === "https://www.youtube.com")
    );
    expect(frameAllowed("https://accounts.google.com.evil.example/x")).toBe(false);
    expect(frameAllowed("not a link")).toBe(false);
  });
});
