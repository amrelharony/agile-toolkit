// @vitest-environment node
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { metadata as history } from "@/app/(meta)/history/layout";
import { metadata as insights } from "@/app/(meta)/insights/layout";
import robots from "@/app/robots";
import { tools } from "@/lib/constants/tools";

/**
 * /sitemap.xml lists the landing page, the team page, the More tools shelf,
 * the privacy page and every public tool route, and stays sync: the stories have their own
 * /comics/sitemap.xml. The module is re-imported per case so a future
 * module-level read of the env can't make these tests pass by accident.
 */

const BASE = "https://agile.amrelharony.com";

/** The public pages the registry doesn't name. */
const SITE_PAGES = ["/team", "/more-tools", "/privacy"];

async function loadSitemap() {
  vi.resetModules();
  const { default: sitemap } = await import("@/app/sitemap");
  return sitemap();
}

async function loadSitemapUrls(): Promise<string[]> {
  return (await loadSitemap()).map((entry) => entry.url);
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("sitemap", () => {
  it("lists the landing page and every public tool path, the comics included", async () => {
    const urls = await loadSitemapUrls();
    const listed = tools.filter((t) => t.access !== "vip" && !t.pendingApproval);

    expect(urls).toContain(`${BASE}/`);
    for (const tool of listed) expect(urls).toContain(`${BASE}${tool.path}`);
    expect(urls).toContain(`${BASE}/comics`);
    expect(new Set(urls).size).toBe(urls.length);
    expect(urls).toHaveLength(listed.length + 1 + SITE_PAGES.length);
  });

  it("lists the team page, the More tools shelf and the privacy page, which no tool route covers", async () => {
    const urls = await loadSitemapUrls();
    const disallowed = [robots().rules].flat().flatMap((rule) => rule.disallow ?? []);
    for (const page of SITE_PAGES) {
      expect(urls).toContain(`${BASE}${page}`);
      // A page that exists, that crawlers may fetch and that doesn't say noindex.
      const dir = path.join(process.cwd(), "src/app/(meta)", page);
      expect(existsSync(path.join(dir, "page.tsx")), page).toBe(true);
      // Its metadata is in its layout (a client page) or in the page itself.
      for (const file of ["layout.tsx", "page.tsx"]) {
        if (!existsSync(path.join(dir, file))) continue;
        expect(readFileSync(path.join(dir, file), "utf8"), `${page} ${file}`).not.toMatch(
          /robots|noindex/
        );
      }
      expect(
        disallowed.filter((prefix) => page.startsWith(prefix)),
        page
      ).toEqual([]);
    }
  });

  it("leaves out pages about one browser's own activity, and the owner's", async () => {
    const urls = await loadSitemapUrls();
    for (const page of ["/history", "/insights", "/settings", "/vip"]) {
      expect(urls.filter((url) => url.startsWith(`${BASE}${page}`))).toEqual([]);
    }
  });

  it.each([
    ["/history", history],
    ["/insights", insights],
  ] as const)("lets crawlers read the noindex directive on %s", (route, metadata) => {
    expect(metadata.robots).toEqual({ index: false, follow: true });
    const rules = [robots().rules].flat().find((rule) => rule.userAgent === "*");
    expect(rules).toBeDefined();
    expect([rules?.disallow ?? []].flat().some((prefix) => route.startsWith(prefix))).toBe(false);
  });

  it("gives no dates: the registry holds none, and a made-up one is worse than none", async () => {
    for (const entry of await loadSitemap()) {
      expect(Object.keys(entry), entry.url).toEqual(["url"]);
    }
  });

  it("leaves out the VIP tools", async () => {
    const urls = await loadSitemapUrls();
    const vip = tools.filter((t) => t.access === "vip");
    expect(vip.length).toBeGreaterThan(0);
    for (const tool of vip) expect(urls).not.toContain(`${BASE}${tool.path}`);
  });

  it("leaves out a tool held back with pendingApproval, on the shelf or not", async () => {
    const actual =
      await vi.importActual<typeof import("@/lib/constants/tools")>("@/lib/constants/tools");
    const open = actual.tools.find((t) => t.access !== "vip" && t.shelf !== "more")!;
    const shelved = actual.tools.find((t) => t.access !== "vip" && t.shelf === "more")!;
    const held: (typeof tools)[number][] = [
      { ...open, id: "held-main", path: "/held-main", pendingApproval: true },
      { ...shelved, id: "held-shelf", path: "/held-shelf", pendingApproval: true },
    ];
    vi.doMock("@/lib/constants/tools", () => ({ ...actual, tools: [...actual.tools, ...held] }));
    try {
      const urls = await loadSitemapUrls();
      expect(urls).not.toContain(`${BASE}/held-main`);
      expect(urls).not.toContain(`${BASE}/held-shelf`);
      // The tools they were copied from are still listed.
      expect(urls).toContain(`${BASE}${open.path}`);
      expect(urls).toContain(`${BASE}${shelved.path}`);
    } finally {
      vi.doUnmock("@/lib/constants/tools");
    }
  });

  it("only emits absolute URLs on the production origin", async () => {
    const urls = await loadSitemapUrls();
    for (const url of urls) expect(url.startsWith(`${BASE}/`)).toBe(true);
  });
});
