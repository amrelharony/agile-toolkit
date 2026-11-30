// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The quiz-room kit's barrel gives a tool page `QuizRoomHost` and types
 * only, as the show-room and vote-room barrels do: a value re-export of the
 * participant's room or the views would put the room hook, the realtime
 * code and the QR code in every quiz tool's first load, undoing the host's
 * dynamic load of its open room.
 */

const BARREL = path.join(process.cwd(), "src/components/collab/quiz-room/index.ts");

describe("the quiz-room barrel", () => {
  const src = readFileSync(BARREL, "utf8");
  const exportsFrom = Array.from(
    src.matchAll(/export\s+(type\s+)?\{([^}]*)\}\s+from\s+"([^"]+)"/g),
    (m) => ({ typeOnly: Boolean(m[1]), names: m[2], from: m[3] })
  );

  it("re-exports values from the host's entry point only", () => {
    expect(exportsFrom.filter((e) => !e.typeOnly).map((e) => e.from)).toEqual(["./quiz-room-host"]);
    expect(src).not.toMatch(/export\s+\*/);
    expect(src).not.toMatch(/^\s*import\s/m);
  });

  it("names QuizRoomHost as its one value, with the others' types", () => {
    const host = exportsFrom.find((e) => !e.typeOnly)!;
    const values = host.names
      .split(",")
      .map((n) => n.trim())
      .filter((n) => n && !n.startsWith("type "));
    expect(values).toEqual(["QuizRoomHost"]);
    const typeFiles = exportsFrom.filter((e) => e.typeOnly).map((e) => e.from);
    expect(typeFiles).toEqual(
      expect.arrayContaining(["./quiz-join-room", "./quiz-board", "./quiz-big-screen-view"])
    );
  });
});
