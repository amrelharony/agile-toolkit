// @vitest-environment node
import { expect, it, vi } from "vitest";
import { skipDeployment } from "../../scripts/ignore-deploy.mjs";

const env = {
  VERCEL_ENV: "production",
  VERCEL_GIT_PREVIOUS_SHA: "a".repeat(40),
  VERCEL_GIT_COMMIT_SHA: "b".repeat(40),
};

it("skips a docs and tests release only compared with the last successful deployment", () => {
  const git = vi.fn().mockReturnValue("README.md\0test/ui.test.ts\0docs/overview.md\0");
  expect(skipDeployment(env, git)).toBe(true);
  expect(git).toHaveBeenCalledWith(
    "git",
    [
      "diff",
      "--name-only",
      "-z",
      "--no-renames",
      env.VERCEL_GIT_PREVIOUS_SHA,
      env.VERCEL_GIT_COMMIT_SHA,
      "--",
    ],
    { encoding: "utf8" }
  );
});

it("builds on any runtime change, including a move into docs or a new unknown file", () => {
  for (const name of [
    "src/app/page.tsx",
    "public/test.md",
    "vercel.json",
    "new-data",
    "package-lock.json",
  ]) {
    expect(skipDeployment(env, vi.fn().mockReturnValue(name + "\0docs/setup.md\0"))).toBe(false);
  }
});

it("preserves previews, explicit rebuilds, first deploys and shallow clones", () => {
  const git = vi.fn().mockReturnValue("docs/readme.md\0");
  expect(skipDeployment({ ...env, VERCEL_ENV: "preview" }, git)).toBe(false);
  expect(skipDeployment({ ...env, VERCEL_GIT_PREVIOUS_SHA: "" }, git)).toBe(false);
  expect(skipDeployment({ ...env, VERCEL_GIT_PREVIOUS_SHA: env.VERCEL_GIT_COMMIT_SHA }, git)).toBe(
    false
  );
  expect(git).not.toHaveBeenCalled();
  expect(skipDeployment(env, git.mockReturnValue(""))).toBe(false);
  expect(
    skipDeployment(
      env,
      git.mockImplementation(() => {
        throw new Error("no history");
      })
    )
  ).toBe(false);
});
