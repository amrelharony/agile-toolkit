import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * What a paste finds (lib/whiteboard/clipboard, canvas round 2 PR 4), in
 * order: a copy of the board's objects on the system clipboard, then any
 * other text there, and the in-memory buffer only when the clipboard
 * can't be read. Pasting a list or a link used to bring back the last
 * canvas copy instead (the buffer was the fallback for any text that
 * wasn't ours).
 */

import { imageFixture, stickyFixture } from "./object-fixtures";

type Clip = typeof import("@/lib/whiteboard/clipboard");

const realClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");

/** A system clipboard holding `text`, written to by copies. */
function systemClipboard(text = "") {
  const clip = {
    text,
    readText: vi.fn(async () => clip.text),
    writeText: vi.fn(async (next: string) => {
      clip.text = next;
    }),
  };
  Object.defineProperty(navigator, "clipboard", { value: clip, configurable: true });
  return clip;
}

function noClipboardApi() {
  Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
}

// A fresh module each time: the buffer is module state.
let clip: Clip;
beforeEach(async () => {
  vi.resetModules();
  clip = await import("@/lib/whiteboard/clipboard");
});

afterEach(() => {
  if (realClipboard) Object.defineProperty(navigator, "clipboard", realClipboard);
  else Reflect.deleteProperty(navigator, "clipboard");
});

const note = () => stickyFixture({ id: "s1", boardId: "b1", x: 100, y: 100, content: "Copied" });

describe("a paste reads the clipboard", () => {
  it("as a copy of the board's objects when that's what it holds", async () => {
    systemClipboard();
    await clip.copyObjects([note()]);
    const read = await clip.readClipboard("b1", { author: { id: "me" } });
    expect(read.kind).toBe("objects");
    if (read.kind !== "objects") return;
    expect(read.objects).toHaveLength(1);
    expect(read.objects[0]).toMatchObject({ type: "sticky", content: "Copied", createdBy: "me" });
    expect(read.objects[0].id).not.toBe("s1");
  });

  it("as text when other text was copied since, never the older canvas copy", async () => {
    const system = systemClipboard();
    await clip.copyObjects([note()]);
    // Copied from chat afterwards.
    system.text = "Standups ran long\nDeploys failed";
    expect(await clip.readClipboard("b1")).toEqual({
      kind: "text",
      text: "Standups ran long\nDeploys failed",
    });
    expect(await clip.readClipboardObjects("b1")).toEqual([]);
  });

  it("as nothing when the clipboard holds no text (an image copied elsewhere)", async () => {
    const system = systemClipboard();
    await clip.copyObjects([note()]);
    system.text = "";
    expect(await clip.readClipboard("b1")).toEqual({ kind: "none" });
  });

  it("as the text a paste event brought, without reading it again", async () => {
    const system = systemClipboard("Older text");
    await clip.copyObjects([note()]);
    const ours = await clip.readClipboard("b1", { text: system.text });
    expect(ours.kind).toBe("objects");
    expect(await clip.readClipboard("b1", { text: "From chat" })).toEqual({
      kind: "text",
      text: "From chat",
    });
    expect(await clip.readClipboard("b1", { text: "" })).toEqual({ kind: "none" });
    expect(system.readText).not.toHaveBeenCalled();
  });

  it("from the buffer when the copy never reached the clipboard, whatever the event brought", async () => {
    noClipboardApi();
    await clip.copyObjects([note()]);
    expect((await clip.readClipboard("b1", { text: "Copied before that" })).kind).toBe("objects");
  });

  it("from the buffer when there's no Clipboard API", async () => {
    noClipboardApi();
    await clip.copyObjects([note()]);
    const read = await clip.readClipboard("b1");
    expect(read.kind).toBe("objects");
  });

  it("from the buffer when reading it is refused", async () => {
    const system = systemClipboard("old text");
    await clip.copyObjects([note()]);
    system.readText.mockRejectedValueOnce(new DOMException("denied", "NotAllowedError"));
    const read = await clip.readClipboard("b1");
    expect(read.kind).toBe("objects");
  });

  it("as nothing for an envelope with nothing valid in it, never its JSON as text", async () => {
    systemClipboard(
      JSON.stringify({ schema: "agile-toolkit/canvas-clipboard/v1", objects: [{ type: "bogus" }] })
    );
    expect(await clip.readClipboard("b1")).toEqual({ kind: "none" });
  });
});

describe("a copy too big for the system clipboard", () => {
  // Over the 4 MB the clipboard text is kept under.
  const big = () =>
    imageFixture({
      id: "img",
      boardId: "b1",
      src: `data:image/png;base64,${"A".repeat(4.3 * 1024 * 1024)}`,
    });

  it("leaves a mark there, so this tab's paste still finds it in the buffer", async () => {
    const system = systemClipboard("older text");
    await clip.copyObjects([big()]);
    expect(system.text.length).toBeLessThan(200);
    expect(JSON.parse(system.text)).toMatchObject({ objects: [] });
    const read = await clip.readClipboard("b1");
    expect(read.kind).toBe("objects");
    if (read.kind === "objects") expect(read.objects[0].type).toBe("image");
  });

  it("pastes nothing from another tab's mark (that buffer isn't this tab's)", async () => {
    const system = systemClipboard();
    await clip.copyObjects([big()]);
    const mark = system.text;
    vi.resetModules();
    const otherTab: Clip = await import("@/lib/whiteboard/clipboard");
    system.text = mark;
    expect(await otherTab.readClipboard("b1")).toEqual({ kind: "none" });
  });
});
