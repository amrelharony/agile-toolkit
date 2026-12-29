import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC = path.resolve(__dirname, "../../src");
/** What a module imports at once: not `import type`, and not `import()`. */
const FROM = /^\s*(?:import|export)\s+(?!type\b)(?:[^;"']*?\bfrom\s+)?["']([^"']+)["']/gm;

function fileOf(from: string, name: string): string | undefined {
  const base = name.startsWith("@/")
    ? path.join(SRC, name.slice(2))
    : name.startsWith(".")
      ? path.resolve(path.dirname(from), name)
      : undefined;
  return base && [".ts", ".tsx", "/index.ts", "/index.tsx"].map((e) => base + e).find(existsSync);
}

/** The way from a page to `target`, or nothing when the page doesn't load it at once. */
function wayTo(page: string, target: string): string[] | undefined {
  const cameFrom = new Map<string, string | undefined>([[page, undefined]]);
  // A Map's forEach also visits what is added on the way.
  cameFrom.forEach((_, file) => {
    for (const [, name] of Array.from(readFileSync(file, "utf8").matchAll(FROM))) {
      const next = fileOf(file, name);
      if (next && !cameFrom.has(next)) cameFrom.set(next, file);
    }
  });
  if (!cameFrom.has(target)) return undefined;
  const way: string[] = [];
  for (let at: string | undefined = target; at; at = cameFrom.get(at))
    way.unshift(path.relative(SRC, at));
  return way;
}

describe("the pages a guest opens, often on a phone", () => {
  // The list brings an icon for each of the 160 tools: about 45 kB for a picture or two.
  it.each([
    "guest-home-client.tsx",
    "join/join-client.tsx",
    "canvas/[boardId]/guest-canvas-client.tsx",
    "planning-poker/[roomCode]/guest-poker-client.tsx",
    "kudos/[entityId]/guest-kudos-client.tsx",
  ])("%s doesn't load the list of tools (use ToolPictureById)", (page) => {
    const way = wayTo(
      path.join(SRC, "app/(guest)/guest", page),
      path.join(SRC, "lib/constants/tools.ts")
    );
    expect(way).toBeUndefined();
  });

  it("finds the list where a page does load it", () => {
    const way = wayTo(
      path.join(SRC, "components/layout/sidebar.tsx"),
      path.join(SRC, "lib/constants/tools.ts")
    );
    expect(way).toBeDefined();
  });
});
