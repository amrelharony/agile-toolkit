// @vitest-environment node
import { beforeAll, describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

/**
 * What every visitor downloads must stay light. The action registry (its
 * actions and zod) serves the MCP server alone, so no page may carry it. It
 * used to ride along with the app shell and the mascot, adding ~100 KB brotli
 * to every page.
 *
 * Amr's panel shows the tool finder (visitor-guide), a chunk of its own that
 * Amr's chunk reaches only by a dynamic import (lazy-visitor-body) and
 * fetches ahead on every page, so the walk keeps it to the every-page rules.
 *
 * src/components/agent/comic/ holds the runtime-free comic parts (captions),
 * which every page may use.
 *
 * Instead of hand-kept file lists, the test walks the import graph: it
 * parses each module with the TypeScript parser, resolves `@/` and relative
 * specifiers to files, and follows static imports and re-exports
 * (`export … from`). It never follows an `import()` call, which is what
 * next/dynamic, React.lazy and the hand-written loaders all use: a dynamic
 * import is a chunk boundary. `import type` and all-`type` binding lists
 * are skipped, because the compiler drops them; a plain import used only
 * for types is still followed, so the walk errs on the strict side. Every
 * repo specifier must resolve, or a whole subtree would drop out unseen.
 */

const ROOT = process.cwd();

const APP_SHELL = "src/components/layout/app-shell.tsx";
const HEADER = "src/components/layout/header.tsx";
const MASCOT = "src/components/agent/mascot/mascot-assistant.tsx";
const MOMENT_CHIP = "src/components/notify/moment-chip.tsx";
const FINDER_LOADER = "src/components/agent/mascot/lazy-visitor-body.tsx";
const TOOL_FINDER = "src/components/agent/mascot/visitor-guide.tsx";
const REGISTER_ALL = "src/lib/actions/register-all.ts";
const TOOL_STORES = "src/lib/sync/tool-stores.ts";
const TOOL_STORES_LOADER = "src/lib/sync/load-tool-stores.ts";
const UTILS = "src/lib/utils.ts";
const COMIC_DIR = "src/components/agent/comic/";
const INK_DIRS = ["src/components/ink/", "src/lib/ink/"];

/**
 * The modules on every page. The app shell loads mascot-assistant with
 * next/dynamic, so the walk would stop there, but Amr mounts on every page:
 * it is a root of its own. So is the tool finder: Amr's chunk loads it with a
 * dynamic import, but fetches it ahead on every page.
 */
const EVERY_PAGE = [APP_SHELL, HEADER, MASCOT, TOOL_FINDER];

/**
 * What the tool finder takes out of Amr's own chunk (every page loads that
 * one, and its budget is tight): the finder itself and its data.
 */
const TOOL_FINDER_MODULES = [
  TOOL_FINDER,
  "src/lib/constants/jobs.ts",
  "src/lib/search/tool-search.ts",
  "src/lib/tools/guides/index.ts",
];

/** The first-load shell, without what it loads through next/dynamic. */
const STATIC_SHELL = [APP_SHELL, HEADER, MOMENT_CHIP];

/** The action registry, which the MCP server serves. */
const ACTION_RUNTIME = [REGISTER_ALL, "src/lib/actions/registry.ts"];

/**
 * Amr's geometry: his panel, sheet and dock maths and the figure's metrics.
 * The static shell takes only amr-corner.ts (no imports) for his corner and
 * his button's place; webpack keeps every used export of a module in the chunk
 * that holds it, so one shell import from amr-geometry ships all of it on
 * every first paint.
 */
const AMR_GEOMETRY = [
  "src/components/agent/mascot/amr-geometry.ts",
  "src/components/agent/mascot/engine/figure-metrics.ts",
];
const AMR_CORNER = "src/components/agent/mascot/amr-corner.ts";

/** Amr's sprite engine: the scene tables, the pose maths, the clips and the packs. */
const HEAVY_ENGINE = [
  "src/components/agent/mascot/mascot-packs.ts",
  "src/components/agent/mascot/engine/scenes.ts",
  "src/components/agent/mascot/engine/sprite-poses.ts",
  "src/components/agent/mascot/engine/clips.ts",
];

// ── The parser ──────────────────────────────────────────────────────────

interface Imports {
  /** Specifiers that ship in the importer's chunk: imports, re-exports, require(). */
  static: string[];
  /** Specifiers loaded with an `import()` call: next/dynamic, React.lazy, loaders. */
  lazy: string[];
}

function scriptKind(fileName: string): ts.ScriptKind {
  if (fileName.endsWith(".tsx")) return ts.ScriptKind.TSX;
  if (fileName.endsWith(".jsx")) return ts.ScriptKind.JSX;
  if (/\.[cm]?js$/.test(fileName)) return ts.ScriptKind.JS;
  return ts.ScriptKind.TS;
}

/** `{ type A, type B }`: every binding is a type, so the compiler drops the statement. */
function onlyTypes(bindings: ts.NamedImportBindings | ts.NamedExportBindings | undefined): boolean {
  if (!bindings || !(ts.isNamedImports(bindings) || ts.isNamedExports(bindings))) return false;
  return bindings.elements.length > 0 && bindings.elements.every((el) => el.isTypeOnly);
}

/** The specifiers a module imports, split into same-chunk and dynamic ones. */
function moduleImports(source: string, fileName = "inline.tsx"): Imports {
  const file = ts.createSourceFile(
    fileName,
    source,
    ts.ScriptTarget.Latest,
    false,
    scriptKind(fileName)
  );
  const found: Imports = { static: [], lazy: [] };
  for (const node of file.statements) {
    if (ts.isImportDeclaration(node)) {
      const clause = node.importClause;
      if (clause?.isTypeOnly) continue;
      if (clause && !clause.name && onlyTypes(clause.namedBindings)) continue;
      if (ts.isStringLiteral(node.moduleSpecifier)) found.static.push(node.moduleSpecifier.text);
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
      if (node.isTypeOnly || onlyTypes(node.exportClause)) continue;
      if (ts.isStringLiteral(node.moduleSpecifier)) found.static.push(node.moduleSpecifier.text);
    } else if (
      ts.isImportEqualsDeclaration(node) &&
      !node.isTypeOnly &&
      ts.isExternalModuleReference(node.moduleReference) &&
      ts.isStringLiteral(node.moduleReference.expression)
    ) {
      found.static.push(node.moduleReference.expression.text);
    }
  }
  // `typeof import("x")` is a type node, not a call, so it never lands here.
  if (/\b(?:import|require)\s*\(/.test(source)) {
    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node)) {
        const [first] = node.arguments;
        if (first && ts.isStringLiteralLike(first)) {
          if (node.expression.kind === ts.SyntaxKind.ImportKeyword) found.lazy.push(first.text);
          else if (ts.isIdentifier(node.expression) && node.expression.text === "require")
            found.static.push(first.text);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(file);
  }
  return found;
}

// ── The resolver ────────────────────────────────────────────────────────

const EXTENSIONS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"];
const CODE = /\.[cm]?[jt]sx?$/;

type Target = { file: string } | { pkg: string } | { unresolved: string };

function isFile(abs: string): boolean {
  return statSync(abs, { throwIfNoEntry: false })?.isFile() ?? false;
}

function repoPath(abs: string): string {
  return path.relative(ROOT, abs).split(path.sep).join("/");
}

/** Where a specifier points: a repo file (POSIX, from the repo root) or a package. */
function resolveImport(spec: string, from: string): Target {
  let base: string;
  if (spec.startsWith("@/")) base = path.join(ROOT, "src", spec.slice(2));
  else if (spec === "." || spec === ".." || spec.startsWith("./") || spec.startsWith("../"))
    base = path.resolve(ROOT, path.dirname(from), spec);
  else return { pkg: spec };
  const candidates = [
    base,
    ...EXTENSIONS.map((ext) => base + ext),
    ...EXTENSIONS.map((ext) => path.join(base, `index${ext}`)),
  ];
  const hit = candidates.find(isFile);
  return hit ? { file: repoPath(hit) } : { unresolved: `${from} imports "${spec}"` };
}

/** "@scope/name/sub" → "@scope/name"; "name/sub" → "name". */
function packageName(spec: string): string {
  const parts = spec.split("/");
  return spec.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
}

// ── The walk ────────────────────────────────────────────────────────────

const parsed = new Map<string, Imports>();
const unresolved = new Set<string>();

/** A repo file's imports; CSS, JSON and other assets import nothing. */
function importsOf(file: string): Imports {
  let found = parsed.get(file);
  if (!found) {
    found = CODE.test(file)
      ? moduleImports(readFileSync(path.join(ROOT, file), "utf8"), file)
      : { static: [], lazy: [] };
    parsed.set(file, found);
  }
  return found;
}

/** The files and packages a module's dynamic imports load. */
function lazyTargets(file: string): string[] {
  const out: string[] = [];
  for (const spec of importsOf(file).lazy) {
    const target = resolveImport(spec, file);
    if ("file" in target) out.push(target.file);
    else if ("pkg" in target) out.push(target.pkg);
    else unresolved.add(target.unresolved);
  }
  return out;
}

function staticTargets(file: string): string[] {
  const out: string[] = [];
  for (const spec of importsOf(file).static) {
    const target = resolveImport(spec, file);
    if ("file" in target) out.push(target.file);
    else if ("pkg" in target) out.push(target.pkg);
    else unresolved.add(target.unresolved);
  }
  return out;
}

interface Closure {
  /** Every repo file reached, with the file that first imported it (null for a root). */
  files: Map<string, string | null>;
  /** Every package reached, with the file that first imported it. */
  packages: Map<string, string>;
}

/** Everything the roots pull into their chunks, breadth first (shortest chains). */
function closure(roots: readonly string[]): Closure {
  const files = new Map<string, string | null>();
  const packages = new Map<string, string>();
  const queue: string[] = [];
  for (const root of roots) {
    if (!isFile(path.join(ROOT, root))) throw new Error(`walk root ${root} does not exist`);
    if (!files.has(root)) {
      files.set(root, null);
      queue.push(root);
    }
  }
  for (let i = 0; i < queue.length; i++) {
    const file = queue[i];
    for (const spec of importsOf(file).static) {
      const target = resolveImport(spec, file);
      if ("file" in target) {
        if (!files.has(target.file)) {
          files.set(target.file, file);
          queue.push(target.file);
        }
      } else if ("pkg" in target) {
        if (!packages.has(target.pkg)) packages.set(target.pkg, file);
      } else {
        unresolved.add(target.unresolved);
      }
    }
  }
  return { files, packages };
}

/** "root → … → file", for failure messages. */
function chainTo(c: Closure, file: string): string {
  const steps: string[] = [];
  let at: string | null | undefined = file;
  while (at) {
    steps.unshift(at);
    at = c.files.get(at);
  }
  return steps.join(" → ");
}

interface Ban {
  label: string;
  file?: (file: string) => boolean;
  pkg?: (spec: string) => boolean;
}

const exactly = (file: string): Ban => ({ label: file, file: (f) => f === file });
const pkgNamed = (re: RegExp, label: string): Ban => ({
  label,
  pkg: (spec) => re.test(packageName(spec)),
});

/** Each banned file or package the closure reaches, with the chain that reaches it. */
function violations(c: Closure, bans: readonly Ban[]): string[] {
  const out: string[] = [];
  for (const ban of bans) {
    if (ban.file) {
      for (const file of Array.from(c.files.keys())) {
        if (ban.file(file)) out.push(`${ban.label}: ${chainTo(c, file)}`);
      }
    }
    if (ban.pkg) {
      for (const [spec, importer] of Array.from(c.packages)) {
        if (ban.pkg(spec)) out.push(`${ban.label}: ${chainTo(c, importer)} → ${spec}`);
      }
    }
  }
  return out;
}

function filesUnder(dir: string): string[] {
  const abs = path.join(ROOT, dir);
  if (!statSync(abs, { throwIfNoEntry: false })?.isDirectory()) return [];
  return readdirSync(abs, { withFileTypes: true }).flatMap((entry) => {
    const rel = `${dir}${entry.name}`;
    if (entry.isDirectory()) return filesUnder(`${rel}/`);
    return CODE.test(entry.name) ? [rel] : [];
  });
}

const SUPABASE: Ban = {
  label: "Supabase",
  file: (f) => /supabase/i.test(f),
  pkg: (spec) => /supabase/i.test(spec),
};

let everyPage: Closure;
let mascotChunk: Closure;
let staticShell: Closure;
let toolFinder: Closure;
let comic: Closure;
let comicFiles: string[];
let utilsPackages: string[];

beforeAll(() => {
  everyPage = closure(EVERY_PAGE);
  mascotChunk = closure([MASCOT]);
  staticShell = closure(STATIC_SHELL);
  toolFinder = closure([TOOL_FINDER]);
  comicFiles = filesUnder(COMIC_DIR);
  comic = closure(comicFiles);
  utilsPackages = Array.from(closure([UTILS]).packages.keys());
}, 60_000);

// ── Self-tests: the parser, the resolver and the walk ───────────────────

describe("import graph walk (self-tests)", () => {
  it("parses every import form, skips types, comments and strings, and splits off import()", () => {
    const src = [
      'import a from "./a";',
      "import {",
      "  b,",
      "  type B,",
      '} from "./b";',
      'import type { T } from "./type-only";',
      'import { type U, type V } from "./inline-types";',
      'import "./side-effect.css";',
      'import * as ns from "./namespace";',
      'export { c } from "./re-export";',
      'export * from "./star";',
      'export * as all from "./star-as";',
      'export type { W } from "./type-export";',
      'export { type X } from "./inline-type-export";',
      'import cjs = require("./import-equals");',
      'const req = require("./required");',
      '// import nope from "./line-comment";',
      '/* import "./block-comment"; */',
      "const s = \"import('./in-a-string')\";",
      'type M = typeof import("./type-position");',
      'const Dyn = dynamic(() => import("./next-dynamic"), { ssr: false });',
      'const Lazy = lazy(() => import("./react-lazy"));',
      'const load = () => import("./loader").then((m) => m.x);',
      "const tpl = () => import(`./template`);",
    ].join("\n");
    const found = moduleImports(src);
    expect(found.static.sort()).toEqual(
      [
        "./a",
        "./b",
        "./side-effect.css",
        "./namespace",
        "./re-export",
        "./star",
        "./star-as",
        "./import-equals",
        "./required",
      ].sort()
    );
    expect(found.lazy.sort()).toEqual(
      ["./next-dynamic", "./react-lazy", "./loader", "./template"].sort()
    );
  });

  it("finds the imports real modules are known to have", () => {
    const mascot = importsOf(MASCOT);
    expect(mascot.static).toEqual(
      expect.arrayContaining([
        "react",
        "./mascot-bubble",
        "./panel-parts",
        "./lazy-visitor-body",
        "./engine/figure-metrics",
        "./mascot-assistant.module.css",
      ])
    );
    // React.lazy and next/dynamic.
    expect(mascot.lazy).toEqual(expect.arrayContaining(["./mascot-sprite", "./scenes-tab"]));
    expect(mascot.static).not.toContain("./mascot-sprite");
    expect(mascot.static).not.toContain("./visitor-guide");
    // A loader function's import(): the tool finder.
    expect(importsOf(FINDER_LOADER).lazy).toEqual(["./visitor-guide"]);
    expect(importsOf(FINDER_LOADER).static).not.toContain("./visitor-guide");

    // Multi-line named imports.
    expect(importsOf(HEADER).static).toEqual(
      expect.arrayContaining([
        "@/components/ui/breadcrumb",
        "lucide-react",
        "@/components/motion/transition-link",
      ])
    );
    // next/dynamic with a .then() picker.
    expect(importsOf(APP_SHELL).lazy).toContain("@/components/agent/mascot/mascot-assistant");
    // A re-export.
    expect(importsOf("src/components/agent/mascot/engine/sprite-poses.ts").static).toContain(
      "./figure-metrics"
    );
    // `import type` and `typeof import()` are not imports.
    expect(importsOf("src/lib/agent/mascot/use-panel-focus.ts").static).not.toContain(
      "@/lib/agent/store"
    );
  });

  it("resolves aliases, relative paths, folder indexes, assets and packages", () => {
    expect(resolveImport("@/lib/utils", HEADER)).toEqual({ file: UTILS });
    expect(resolveImport("./header", APP_SHELL)).toEqual({ file: HEADER });
    expect(resolveImport("./engine/figure-metrics", MASCOT)).toEqual({
      file: "src/components/agent/mascot/engine/figure-metrics.ts",
    });
    expect(resolveImport("@/components/collab/vote-room", HEADER)).toEqual({
      file: "src/components/collab/vote-room/index.ts",
    });
    expect(resolveImport("./mascot-assistant.module.css", MASCOT)).toEqual({
      file: "src/components/agent/mascot/mascot-assistant.module.css",
    });
    expect(resolveImport("next/dynamic", MASCOT)).toEqual({ pkg: "next/dynamic" });
    expect(resolveImport("./no-such-module", MASCOT)).toHaveProperty("unresolved");
    expect(packageName("@supabase/ssr/dist/x")).toBe("@supabase/ssr");
    expect(packageName("remark-gfm")).toBe("remark-gfm");
  });

  it("resolves every repo import the walks meet, static and dynamic", () => {
    // A specifier that resolves nowhere would drop its whole subtree unseen.
    for (const c of [everyPage, mascotChunk, staticShell, toolFinder, comic]) {
      for (const file of Array.from(c.files.keys())) lazyTargets(file);
    }
    expect(Array.from(unresolved)).toEqual([]);
  });

  it("walks into mascot-assistant and the tool finder on every page, though both load lazily", () => {
    expect(lazyTargets(APP_SHELL)).toContain(MASCOT);
    expect(staticTargets(APP_SHELL)).not.toContain(MASCOT);
    expect(everyPage.files.has(MASCOT)).toBe(true);
    expect(staticTargets(MASCOT)).toContain(FINDER_LOADER);
    expect(lazyTargets(FINDER_LOADER)).toContain(TOOL_FINDER);
    for (const file of ["src/components/agent/mascot/mascot-bubble.tsx", TOOL_FINDER]) {
      expect(everyPage.files.has(file), `${file} on every page`).toBe(true);
    }
    // A dynamic import is a boundary: the sprite stays out of the walk.
    expect(everyPage.files.has("src/components/agent/mascot/mascot-sprite.tsx")).toBe(false);
  });

  it("stops the static shell at next/dynamic", () => {
    // The extra roots must be what app-shell really ships in its first chunk:
    // a walk from app-shell alone, which seeds nothing else, has to reach them.
    const fromShell = closure([APP_SHELL]);
    for (const file of STATIC_SHELL) {
      expect(fromShell.files.has(file), `app-shell statically reaches ${file}`).toBe(true);
    }
    expect(fromShell.files.has(MASCOT)).toBe(false);
    expect(staticShell.files.has(MASCOT)).toBe(false);
  });

  it("names real files in every ban, and walks the modules the bans are about", () => {
    for (const file of [
      ...ACTION_RUNTIME,
      ...HEAVY_ENGINE,
      ...AMR_GEOMETRY,
      AMR_CORNER,
      ...TOOL_FINDER_MODULES,
    ]) {
      expect(isFile(path.join(ROOT, file)), `${file} exists`).toBe(true);
    }
    // The MCP server is where the registry is used, so banning it from a page
    // means something.
    expect(staticTargets("src/app/api/mcp/route.ts")).toContain(REGISTER_ALL);
    // Amr's own chunk uses the engine the static shell must not carry.
    expect(staticTargets(MASCOT)).toEqual(
      expect.arrayContaining([
        "src/components/agent/mascot/engine/sprite-poses.ts",
        "src/components/agent/mascot/engine/scenes.ts",
      ])
    );
    expect(comicFiles).toContain("src/components/agent/comic/comic-parts.tsx");
  });
});

// ── The rules ───────────────────────────────────────────────────────────

describe("every-page bundle", () => {
  it("never reaches the action registry", () => {
    expect(violations(everyPage, ACTION_RUNTIME.map(exactly))).toEqual([]);
  });

  it("leaves the tool stores that sync for the owner to a chunk only sync loads", () => {
    expect(everyPage.files.has(TOOL_STORES_LOADER)).toBe(true);
    expect(lazyTargets(TOOL_STORES_LOADER)).toContain(TOOL_STORES);
    const stores = staticTargets(TOOL_STORES);
    expect(stores.length).toBeGreaterThan(0);
    expect(violations(everyPage, [TOOL_STORES, ...stores].map(exactly))).toEqual([]);
  });

  it("keeps the tool finder out of Amr's own chunk: only a dynamic import reaches it", () => {
    expect(violations(mascotChunk, TOOL_FINDER_MODULES.map(exactly))).toEqual([]);
    // The walk sees its data once it follows that import, so the ban above bites.
    for (const file of TOOL_FINDER_MODULES) expect(toolFinder.files.has(file), file).toBe(true);
  });

  it("keeps the tool finder free of Supabase, export and markdown code, even lazily", () => {
    const bans = [
      SUPABASE,
      pkgNamed(/^html-to-image$/, "html-to-image"),
      pkgNamed(/^file-saver$/, "file-saver"),
      pkgNamed(/^(?:remark|react-markdown)/, "markdown"),
    ];
    expect(violations(toolFinder, bans)).toEqual([]);
    const lazyHits: string[] = [];
    for (const file of Array.from(toolFinder.files.keys())) {
      for (const target of lazyTargets(file)) {
        if (/supabase/i.test(target)) lazyHits.push(`${file} → ${target}`);
      }
    }
    expect(lazyHits).toEqual([]);
  });

  it("keeps Amr's sprite engine out of the static shell", () => {
    expect(violations(staticShell, HEAVY_ENGINE.map(exactly))).toEqual([]);
  });

  it("keeps Amr's geometry out of the static shell: it takes only amr-corner, which imports nothing", () => {
    expect(violations(staticShell, AMR_GEOMETRY.map(exactly))).toEqual([]);
    // The shell's two users read his corner and button from the leaf, so the
    // ban above bites on something real.
    expect(staticShell.files.has(AMR_CORNER)).toBe(true);
    expect(staticTargets(MOMENT_CHIP)).toContain(AMR_CORNER);
    expect(staticTargets("src/components/layout/amr-boundary.tsx")).toContain(AMR_CORNER);
    expect(staticTargets(AMR_CORNER)).toEqual([]);
    // Amr's own chunk still reaches the whole geometry.
    expect(mascotChunk.files.has(AMR_GEOMETRY[0])).toBe(true);
  });
});

describe("comic parts", () => {
  const allowedFile = (f: string) =>
    f === UTILS || f.startsWith(COMIC_DIR) || INK_DIRS.some((dir) => f.startsWith(dir));

  it("import only react, @/lib/utils, ink and each other", () => {
    const stray: string[] = [];
    for (const file of comicFiles) {
      for (const target of [...staticTargets(file), ...lazyTargets(file)]) {
        const ok = target.startsWith("src/") ? allowedFile(target) : target === "react";
        if (!ok) stray.push(`${file} imports ${target}`);
      }
    }
    expect(stray).toEqual([]);
  });

  it("pull in nothing beyond them, whatever ink and utils import", () => {
    const allowedPackages = new Set(["react", ...utilsPackages]);
    const stray = [
      ...Array.from(comic.files.keys())
        .filter((f) => !allowedFile(f))
        .map((f) => chainTo(comic, f)),
      ...Array.from(comic.packages)
        .filter(([spec]) => !allowedPackages.has(spec))
        .map(([spec, importer]) => `${chainTo(comic, importer)} → ${spec}`),
    ];
    expect(stray).toEqual([]);
  });
});
