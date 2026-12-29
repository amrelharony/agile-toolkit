import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import manifest from "@/app/manifest";
import { defaultToolCount } from "@/lib/tools/catalog";

const pub = (p: string) => join(process.cwd(), "public", p.replace(/^\//, ""));

describe("web app manifest", () => {
  it("makes the toolkit installable with real PNG icons, including a maskable one", () => {
    const m = manifest();
    expect(m.name).toBe("Agile Toolkit");
    expect(m.start_url).toBe("/");
    expect(m.display).toBe("standalone");
    const sizes = (m.icons ?? []).map((i) => i.sizes);
    expect(sizes).toContain("192x192");
    expect(sizes).toContain("512x512");
    expect((m.icons ?? []).some((i) => i.purpose === "maskable")).toBe(true);
    for (const icon of m.icons ?? []) {
      expect(existsSync(pub(icon.src)), icon.src).toBe(true);
      // PNG signature
      const png = readFileSync(pub(icon.src));
      expect(png.subarray(1, 4).toString(), icon.src).toBe("PNG");
      expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(icon.sizes);
    }
  });

  it("ships the iOS touch icon and a service worker that never caches API or auth routes", () => {
    const apple = readFileSync(pub("apple-touch-icon.png"));
    expect([apple.readUInt32BE(16), apple.readUInt32BE(20)]).toEqual([180, 180]);
    const tab = readFileSync(join(process.cwd(), "src/app/icon.svg"), "utf8");
    expect(tab).toContain("prefers-color-scheme:dark");
    expect(tab).toContain('class="wash"');
    const sw = readFileSync(pub("sw.js"), "utf8");
    expect(sw).toMatch(/NEVER_CACHE = \/\^\\\/\(api\|auth\|settings/);
    expect(sw).toContain('request.mode === "navigate"');
  });

  it("promises the number of tools the home page shows, not a stale round one", () => {
    const count = defaultToolCount();
    expect(count).toBeGreaterThan(50);
    expect(manifest().description).toMatch(new RegExp(`^${count} free tools for agile teams`));
  });
});
