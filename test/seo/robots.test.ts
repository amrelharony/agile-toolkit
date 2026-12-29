// @vitest-environment node
import { describe, expect, it } from "vitest";
import robots from "@/app/robots";

/**
 * /robots.txt: the public tools are crawlable; the owner-only API and
 * settings, the auth flow, the squad-guest tree and the not-authorized
 * page are not. Named crawlers have separate rules for public artwork.
 * The sitemap entries point at the canonical domain.
 */

function groups() {
  const { rules } = robots();
  if (!Array.isArray(rules)) throw new Error("expected one rule block per audience");
  return rules;
}

function rule() {
  const group = groups().find((g) => g.userAgent === "*");
  if (!group) throw new Error("expected a rule block for every crawler");
  return group;
}

const AI_CRAWLERS = ["GPTBot", "CCBot", "ClaudeBot", "anthropic-ai", "Bytespider"];

function namedRule(agent: string) {
  const matches = groups().filter((g) => [g.userAgent].flat().includes(agent));
  // Multiple named groups would combine their restrictions.
  expect(matches, agent).toHaveLength(1);
  return matches[0];
}

describe("robots", () => {
  it("lets every crawler index the site root", () => {
    expect(rule().userAgent).toBe("*");
    expect(rule().allow).toBe("/");
  });

  it("keeps owner-only, auth and guest routes out of the index", () => {
    const disallow = rule().disallow;
    expect(disallow).toEqual(
      expect.arrayContaining(["/api/", "/auth/", "/settings/", "/guest/", "/not-authorized"])
    );
  });

  it("keeps /join and visitor live-room join links out of the index", () => {
    const disallow = [rule().disallow ?? []].flat();
    expect(disallow).toEqual(expect.arrayContaining(["/join"]));
    for (const path of ["/join", "/join/planning-poker/ABCDEFGHJKMN"]) {
      expect(disallow.some((prefix) => path.startsWith(prefix))).toBe(true);
    }
  });

  it("keeps the book readers' VIP link and page out of the index", () => {
    expect(rule().disallow).toEqual(expect.arrayContaining(["/vip"]));
  });

  it("keeps the estimator's page for a round without a meeting out of the index", () => {
    expect(rule().disallow).toEqual(expect.arrayContaining(["/planning-poker/estimate"]));
  });

  it("keeps the fill-in and play pages a facilitator's link opens out of the index", () => {
    expect(rule().disallow).toEqual(
      expect.arrayContaining(["/know-each-other/fill", "/icebreaker/play"])
    );
  });

  it("does not block any tool route", () => {
    const disallow = [rule().disallow ?? []].flat();
    for (const path of [
      "/",
      "/planning-poker",
      "/retro",
      "/comics",
      "/book",
      "/history",
      "/know-each-other",
      "/icebreaker",
    ]) {
      expect(disallow.some((prefix) => path.startsWith(prefix))).toBe(false);
    }
  });

  it("gives Google-Extended the public comics, book and media with all private exclusions", () => {
    const google = namedRule("Google-Extended");
    expect(google.allow).toBe("/");
    expect(google.disallow).toEqual(rule().disallow);
    const blocked = [google.disallow ?? []].flat();
    for (const path of ["/comics", "/comics?ep=27", "/book", "/media", "/media/cover.webp"]) {
      expect(
        blocked.some((prefix) => path.startsWith(prefix)),
        path
      ).toBe(false);
    }
  });

  it("lets PerplexityBot read public comics while keeping the book and media closed", () => {
    const bot = namedRule("PerplexityBot");
    expect(bot.allow).toBe("/");
    const blocked = [bot.disallow ?? []].flat();
    expect(blocked).toEqual(expect.arrayContaining([rule().disallow].flat()));
    // The only Allow is "/", so a matching prefix or exact path wins.
    const denied = (path: string) =>
      blocked.some((p) => (p.endsWith("$") ? path === p.slice(0, -1) : path.startsWith(p)));
    for (const path of ["/comics", "/comics?ep=27", "/comics/sitemap.xml", "/media-kit"]) {
      expect(denied(path), path).toBe(false);
    }
    for (const path of [
      "/comics/early?ep=38",
      "/book",
      "/media",
      "/media?v=1",
      "/media/cover.webp",
    ]) {
      expect(denied(path), path).toBe(true);
    }
  });

  it.each(AI_CRAWLERS)("keeps %s out of the comics, book, media and private paths", (agent) => {
    const group = namedRule(agent);
    expect(group.allow).toBe("/");
    expect(group.disallow).toEqual([...[rule().disallow].flat(), "/comics", "/book", "/media/"]);
  });

  it("keeps early comics closed in every group", () => {
    for (const group of groups()) expect(group.disallow).toContain("/comics/early");
  });

  it("points at both sitemaps on the canonical domain", () => {
    expect(robots().sitemap).toEqual([
      "https://agile.amrelharony.com/sitemap.xml",
      "https://agile.amrelharony.com/comics/sitemap.xml",
    ]);
  });
});
