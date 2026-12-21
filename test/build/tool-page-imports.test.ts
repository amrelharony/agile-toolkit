// @vitest-environment node
import { beforeAll, describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

/**
 * What a tool page loads before anyone touches it. A library only a click
 * needs (an image export, say) belongs behind an `import()` at the place that
 * uses it, so the page's first load doesn't carry it (audit V3 S11, SYS-08).
 *
 * The walk is the one in test/agent/bundle-boundary.test.ts, cut down: it
 * parses each module with the TypeScript parser, resolves `@/` and relative
 * specifiers to files and follows static imports, re-exports and require()
 * calls, never an `import()` call (next/dynamic, React.lazy and the
 * hand-written loaders: a chunk boundary). `import type` and all-`type`
 * binding lists are skipped, because the compiler drops them. Every repo
 * specifier must resolve, or a whole subtree would drop out unseen.
 */

const ROOT = process.cwd();
const TOOL_DIRS = ["src/app/(tools)/", "src/app/(guest)/"];
const ROOT_LAYOUT = "src/app/layout.tsx";

/** The one module that may import html-to-image statically, and why. */
const KUDOS_CARD_IMAGE = "src/lib/kudos/card-image.ts";
/**
 * The pages that reach it: a kudos card's image must be ready within the
 * share sheet's few seconds after the click (see card-image), so it keeps
 * the library with its page.
 */
const KUDOS_PAGES = [
  "src/app/(guest)/guest/kudos/[entityId]/page.tsx",
  "src/app/(tools)/kudos/page.tsx",
];

/** Where a PNG, JPG or PDF export loads html-to-image when it is used. */
const IMAGE_EXPORTERS = ["src/lib/utils/export.ts", "src/lib/whiteboard/export.ts"];

/** Libraries the tool pages already load on demand, kept that way. */
const ON_DEMAND = [
  /^recharts$/,
  /^d3(-|$)/,
  /^pdfjs-dist$/,
  /^gsap$/,
  /^@tsparticles\//,
  /^use-sound$/,
  /^html-to-image$/,
];

// ── The parser ──────────────────────────────────────────────────────────

interface Imports {
  /** Specifiers that ship in the importer's chunk: imports, re-exports, require(). */
  static: string[];
  /** Specifiers loaded with an `import()` call. */
  lazy: string[];
}

/** `{ type A, type B }`: every binding is a type, so the compiler drops the statement. */
function onlyTypes(bindings: ts.NamedImportBindings | ts.NamedExportBindings | undefined): boolean {
  if (!bindings || !(ts.isNamedImports(bindings) || ts.isNamedExports(bindings))) return false;
  return bindings.elements.length > 0 && bindings.elements.every((el) => el.isTypeOnly);
}

function moduleImports(source: string, fileName: string): Imports {
  const kind = fileName.endsWith(".tsx")
    ? ts.ScriptKind.TSX
    : /\.[cm]?jsx?$/.test(fileName)
      ? ts.ScriptKind.JSX
      : ts.ScriptKind.TS;
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, false, kind);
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
    }
  }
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

// ── The resolver and the walk ───────────────────────────────────────────

const EXTENSIONS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"];
const CODE = /\.[cm]?[jt]sx?$/;

type Target = { file: string } | { pkg: string } | { unresolved: string };

function isFile(abs: string): boolean {
  return statSync(abs, { throwIfNoEntry: false })?.isFile() ?? false;
}

function resolveImport(spec: string, from: string): Target {
  let base: string;
  if (spec.startsWith("@/")) base = path.join(ROOT, "src", spec.slice(2));
  else if (spec === "." || spec === ".." || spec.startsWith("./") || spec.startsWith("../"))
    base = path.resolve(ROOT, path.dirname(from), spec);
  else {
    const parts = spec.split("/");
    return { pkg: spec.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0] };
  }
  const hit = [
    base,
    ...EXTENSIONS.map((ext) => base + ext),
    ...EXTENSIONS.map((ext) => path.join(base, `index${ext}`)),
  ].find(isFile);
  return hit
    ? { file: path.relative(ROOT, hit).split(path.sep).join("/") }
    : { unresolved: `${from} imports "${spec}"` };
}

const parsed = new Map<string, Imports>();
const unresolved = new Set<string>();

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

interface Closure {
  /** Every repo file reached, with the file that first imported it (null for a root). */
  files: Map<string, string | null>;
  /** Every package reached, with the file that first imported it. */
  packages: Map<string, string>;
}

/** Everything a page pulls into its first load, breadth first (shortest chains). */
function closure(roots: readonly string[]): Closure {
  const files = new Map<string, string | null>();
  const packages = new Map<string, string>();
  const queue: string[] = [];
  for (const root of roots) {
    if (!isFile(path.join(ROOT, root))) throw new Error(`walk root ${root} does not exist`);
    files.set(root, null);
    queue.push(root);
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

function chainTo(c: Closure, file: string): string {
  const steps: string[] = [];
  let at: string | null | undefined = file;
  while (at) {
    steps.unshift(at);
    at = c.files.get(at);
  }
  return steps.join(" → ");
}

function filesUnder(dir: string, name?: RegExp): string[] {
  const abs = path.join(ROOT, dir);
  if (!statSync(abs, { throwIfNoEntry: false })?.isDirectory()) return [];
  return readdirSync(abs, { withFileTypes: true }).flatMap((entry) => {
    const rel = `${dir}${entry.name}`;
    if (entry.isDirectory()) return filesUnder(`${rel}/`, name);
    return CODE.test(entry.name) && (!name || name.test(entry.name)) ? [rel] : [];
  });
}

/** The files Next.js wraps a page in: its folder's and every parent folder's. */
const WRAPPER = /^(layout|template|loading|error|not-found)\.[jt]sx?$/;

let pages: string[];
/** Each tool page's first load: the page, the layouts above it and what they import. */
const firstLoad = new Map<string, Closure>();

beforeAll(() => {
  pages = TOOL_DIRS.flatMap((dir) => filesUnder(dir, /^page\.[jt]sx?$/));
  const wrappers = TOOL_DIRS.flatMap((dir) => filesUnder(dir, WRAPPER));
  for (const page of pages) {
    // The layouts and boundaries on the page's way down from the app root.
    const above = wrappers.filter((f) => page.startsWith(f.slice(0, f.lastIndexOf("/") + 1)));
    firstLoad.set(page, closure([ROOT_LAYOUT, ...above, page]));
  }
}, 120_000);

describe("tool pages' first load", () => {
  it("walks every tool page, resolving every import", () => {
    expect(pages.length).toBeGreaterThan(150);
    expect(Array.from(unresolved)).toEqual([]);
    // The shared export module is on nearly every tool page, so the rules
    // below are about something real.
    const withExport = pages.filter((p) => firstLoad.get(p)!.files.has(IMAGE_EXPORTERS[0]));
    expect(withExport.length).toBeGreaterThan(100);
  });

  it("imports html-to-image statically from the kudos card image alone", () => {
    const importers = filesUnder("src/").filter((file) =>
      importsOf(file).static.some((spec) => spec === "html-to-image")
    );
    expect(importers).toEqual([KUDOS_CARD_IMAGE]);
  });

  it("loads html-to-image with the page only on the kudos pages", () => {
    const withLibrary = pages.filter((p) => firstLoad.get(p)!.packages.has("html-to-image"));
    expect(withLibrary.sort()).toEqual(KUDOS_PAGES);
    for (const page of KUDOS_PAGES) {
      expect(firstLoad.get(page)!.packages.get("html-to-image")).toBe(KUDOS_CARD_IMAGE);
    }
  });

  it("still loads html-to-image where a PNG, JPG or PDF export is made", () => {
    for (const file of IMAGE_EXPORTERS) {
      expect(importsOf(file).lazy, file).toContain("html-to-image");
    }
  });

  it("keeps the libraries only a click or a later view needs out of every tool page", () => {
    const hits: string[] = [];
    for (const page of pages) {
      const load = firstLoad.get(page)!;
      for (const [pkg, importer] of Array.from(load.packages)) {
        if (pkg === "html-to-image" && KUDOS_PAGES.includes(page)) continue;
        if (ON_DEMAND.some((re) => re.test(pkg))) hits.push(`${chainTo(load, importer)} → ${pkg}`);
      }
    }
    expect(hits).toEqual([]);
  });
});
