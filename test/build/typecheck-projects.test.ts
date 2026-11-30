// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { PROJECTS, nodeOptionsFor } from "../../scripts/typecheck.mjs";

/**
 * The type check runs as two programs, one after the other (`npm run
 * typecheck`, and two steps in CI's static job): tsconfig.build.json for the
 * app and tsconfig.test.json for the tests and scripts. One program over
 * everything (tsconfig.json) needed about 4.9 GB of heap after the tools
 * plan's phase 2. These checks keep the two covering every file the full
 * project covers, so no file goes unchecked, and keep CI and the npm script
 * on the same programs. Nothing here runs tsc: the include and exclude
 * patterns are matched with TypeScript's own config parser.
 */

const ROOT = process.cwd();
const FULL = "tsconfig.json";
const BUILD = "tsconfig.build.json";
const TEST = "tsconfig.test.json";
/** In both programs on purpose: it only references Next's global types. */
const SHARED_ROOTS = new Set(["next-env.d.ts"]);

interface RawConfig {
  extends?: string;
  include?: string[];
  exclude?: string[];
}

function message(text: string | ts.DiagnosticMessageChain): string {
  return ts.flattenDiagnosticMessageText(text, "\n");
}

function raw(file: string): RawConfig {
  const { config, error } = ts.readConfigFile(path.join(ROOT, file), ts.sys.readFile);
  if (error) throw new Error(`${file}: ${message(error.messageText)}`);
  return config as RawConfig;
}

/** The root files a project matches (its include minus its exclude), as repo paths. */
function rootFiles(file: string): string[] {
  const parsed = ts.getParsedCommandLineOfConfigFile(
    path.join(ROOT, file),
    {},
    {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: (d) => {
        throw new Error(`${file}: ${message(d.messageText)}`);
      },
    }
  );
  if (!parsed) throw new Error(`${file} did not parse`);
  expect(parsed.errors.map((d) => message(d.messageText))).toEqual([]);
  return parsed.fileNames.map((f) => path.relative(ROOT, f).split(path.sep).join("/"));
}

describe("type-check projects", () => {
  it("runs the app program first, then the tests and scripts", () => {
    expect(PROJECTS).toEqual([BUILD, TEST]);
  });

  it("leaves only the tests and scripts out of the app program", () => {
    const full = raw(FULL);
    const build = raw(BUILD);
    expect(build.extends).toBe("./tsconfig.json");
    expect(build.include ?? full.include).toEqual(full.include);
    expect([...(build.exclude ?? [])].sort()).toEqual(
      [...(full.exclude ?? []), "test", "scripts"].sort()
    );
  });

  it("gives the tests and scripts a program of their own", () => {
    const full = raw(FULL);
    const test = raw(TEST);
    expect(test.extends).toBe("./tsconfig.json");
    expect(test.include).toEqual(
      expect.arrayContaining(["next-env.d.ts", "test/**/*.ts", "test/**/*.tsx", "scripts/**/*.ts"])
    );
    expect(test.exclude).toEqual(expect.arrayContaining(full.exclude ?? []));
    // The app files the tests import come in through their imports; the app
    // itself and next build's route types (.next/types) are the app program's.
    for (const pattern of test.include ?? []) {
      expect(pattern).not.toMatch(/^(src|\.next|\*\*)/);
    }
  });

  it("checks every file the full project covers in one of the programs", () => {
    const covered = new Set(PROJECTS.flatMap((p) => rootFiles(p)));
    const missing = rootFiles(FULL).filter((f) => !covered.has(f));
    expect(missing).toEqual([]);
    expect(covered.has("test/build/typecheck-projects.test.ts")).toBe(true);
  });

  it("checks each root file in one program only", () => {
    const owner = new Map<string, string>();
    const twice: string[] = [];
    for (const project of PROJECTS) {
      for (const file of rootFiles(project)) {
        if (SHARED_ROOTS.has(file)) continue;
        const first = owner.get(file);
        if (first) twice.push(`${file} (${first}, ${project})`);
        else owner.set(file, project);
      }
    }
    expect(twice).toEqual([]);
    const outside = rootFiles(TEST).filter(
      (f) => !SHARED_ROOTS.has(f) && !f.startsWith("test/") && !f.startsWith("scripts/")
    );
    expect(outside).toEqual([]);
  });

  it("names one of the programs in every tsc run in CI, and runs each of them", () => {
    const ci = readFileSync(path.join(ROOT, ".github/workflows/ci.yml"), "utf8");
    const runs = ci
      .split(/\r?\n/)
      .filter((line) => !line.trim().startsWith("#"))
      .filter((line) => /(^|[\s/"'])tsc(\.js)?(\s|$)/.test(line));
    expect(runs.length).toBeGreaterThan(0);
    const named = runs.map((line) => line.match(/\s-p\s+(\S+)/)?.[1] ?? `no -p: ${line.trim()}`);
    for (const project of named) expect(PROJECTS).toContain(project);
    expect(Array.from(new Set(named)).sort()).toEqual([...PROJECTS].sort());
    for (const line of runs) expect(line).toMatch(/--noEmit/);
  });

  it("gives each run the same heap as next build unless NODE_OPTIONS names one", () => {
    expect(nodeOptionsFor("")).toBe("--max-old-space-size=6144");
    expect(nodeOptionsFor("--trace-warnings")).toBe("--trace-warnings --max-old-space-size=6144");
    expect(nodeOptionsFor("--max-old-space-size=8192")).toBe("--max-old-space-size=8192");
  });

  it("is the typecheck npm script", () => {
    const pkg = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    expect(pkg.scripts.typecheck).toBe("node scripts/typecheck.mjs");
  });
});
