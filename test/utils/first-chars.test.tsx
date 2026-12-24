import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { firstChars } from "@/lib/utils/first-chars";
import { MultiplayerChip } from "@/components/shared/multiplayer-chip";
import type { PresenceMember } from "@/lib/realtime/use-room";

/** An avatar's letters are characters a reader sees, never half of an emoji. */
describe("firstChars", () => {
  it.each([
    ["Sara", 1, "S"],
    ["Sara", 2, "Sa"],
    ["سارة", 1, "س"],
    ["🦊 Sara", 1, "🦊"],
    ["  🚀Omar", 2, "🚀O"],
    // Joined emoji, a flag, a skin tone and a letter with its accent stay whole.
    ["👩‍💻 Nadia", 1, "👩‍💻"],
    ["🇪🇬 Team", 1, "🇪🇬"],
    ["👋🏽", 1, "👋🏽"],
    ["E\u0301mile", 1, "E\u0301"],
    ["", 1, ""],
    ["   ", 1, ""],
  ])("of %j, %i", (name, count, first) => {
    expect(firstChars(name, count)).toBe(first);
  });
});

describe("the avatars", () => {
  it("shows a person's emoji whole in a room's chip", () => {
    render(
      <MultiplayerChip
        isConnected
        isLocalOnly={false}
        members={[{ id: "p1", name: "🦊 Sara", color: "#f59e0b" } as unknown as PresenceMember]}
      />
    );
    expect(screen.getByTitle("🦊 Sara").textContent).toBe("🦊");
  });

  it("never cut a name by its code units", () => {
    const SRC = path.resolve(__dirname, "../../src");
    const cuts = /name\b[^;{}]*\.(charAt\(0\)|slice\(0, [12]\))\.toUpperCase|=> w\[0\]/i;
    const found = ["app", "components"].flatMap((dir) =>
      readdirSync(path.join(SRC, dir), { recursive: true, encoding: "utf8" })
        .filter((f) => f.endsWith(".tsx"))
        .map((f) => path.join(dir, f))
        .filter((f) => cuts.test(readFileSync(path.join(SRC, f), "utf8")))
    );
    // Planning Poker first drops all but letters and digits, so no emoji is left to cut.
    expect(found).toEqual(["app/(tools)/planning-poker/session-screen.tsx"]);
  });
});
