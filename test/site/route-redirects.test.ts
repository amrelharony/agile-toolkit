// @vitest-environment node
/**
 * No route handler may send the browser to an address built from the request.
 * Behind the live server's proxy that address is https://localhost:<port>, so
 * the redirect only works on the server itself. redirectHere() takes a path.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { redirectHere } from "@/lib/server/redirect-here";

const app = path.join(process.cwd(), "src/app");
const routes = (readdirSync(app, { recursive: true }) as string[])
  .filter((file) => /(?:^|[\\/])route\.tsx?$/.test(file))
  .sort();

it("reads every route handler", () => {
  expect(routes.length).toBeGreaterThan(20);
});

it.each(routes)("%s redirects by path, if at all", (file) => {
  const text = readFileSync(path.join(app, file), "utf8");
  expect(text).not.toMatch(/\bResponse\.redirect\(|NextResponse\.redirect\(/);
});

it("sends the path as it is, and keeps the method", () => {
  const res = redirectHere("/retro?board=1#top");
  expect(res.status).toBe(307);
  expect(res.headers.get("location")).toBe("/retro?board=1#top");
});
