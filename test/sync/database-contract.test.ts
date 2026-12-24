/**
 * What the site writes to the owner's account, against the rules the
 * migrations put on those tables. A row the database refuses is work that
 * never leaves the browser it was made in, and nothing else in the tests
 * would show it: they use a stand-in for the cloud that takes anything.
 *
 * The rules are read out of supabase/migrations, the newest one winning, so
 * a kind or a store key the account would refuse fails here, and so does a
 * migration that narrows a rule.
 */

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { SERVER_WRITABLE_BLOB_KEYS, kindFromToolId } from "@/lib/actions/server-store";
import { tools } from "@/lib/constants/tools";
import { BLOB_PAYLOAD_MAX_BYTES } from "@/lib/sync/blob-adapter";
import { ENTITY_ID_MAX, ENTITY_PAYLOAD_MAX_BYTES } from "@/lib/sync/entity-adapter";

const ROOT = path.resolve(__dirname, "../..");
const SRC = path.join(ROOT, "src");
const MIGRATIONS = path.join(ROOT, "supabase/migrations");

/* ── The database's side ─────────────────────────────────────────────── */

/** Every migration's statements, oldest first, without the comment lines. */
const sql = readdirSync(MIGRATIONS)
  .filter((f) => /^\d{4}_.+\.sql$/.test(f))
  .sort()
  .map((f) =>
    readFileSync(path.join(MIGRATIONS, f), "utf8")
      .split(/\r?\n/)
      .filter((line) => !line.trim().startsWith("--"))
      .join("\n")
  )
  .join("\n");

interface TextRule {
  min: number;
  max: number;
  pattern: RegExp;
}

/** The newest check on `column`: its length and its pattern. */
function textRule(column: string): TextRule {
  const found = Array.from(
    sql.matchAll(
      new RegExp(
        `char_length\\(${column}\\) between (\\d+) and (\\d+)\\s+and ${column} ~ '([^']+)'`,
        "g"
      )
    )
  ).at(-1);
  if (!found) throw new Error(`no migration checks ${column}`);
  return { min: Number(found[1]), max: Number(found[2]), pattern: new RegExp(found[3]) };
}

const fits = (rule: TextRule) => (value: string) =>
  value.length >= rule.min && value.length <= rule.max && rule.pattern.test(value);

/* ── The site's side ─────────────────────────────────────────────────── */

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const at = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(at);
    return /\.tsx?$/.test(entry.name) ? [at] : [];
  });
}

const parsed = new Map<string, ts.SourceFile>();
function parse(file: string): ts.SourceFile {
  const known = parsed.get(file);
  if (known) return known;
  const source = ts.createSourceFile(
    file,
    readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  );
  parsed.set(file, source);
  return source;
}

function moduleFile(from: string, specifier: string): string | null {
  const base = specifier.startsWith("@/")
    ? path.join(SRC, specifier.slice(2))
    : specifier.startsWith(".")
      ? path.resolve(path.dirname(from), specifier)
      : null;
  if (!base) return null;
  const tries = [".ts", ".tsx", "/index.ts", "/index.tsx"].map((end) => base + end);
  return tries.find((at) => existsSync(at) && statSync(at).isFile()) ?? null;
}

/** The text a constant holds, followed through imports and re-exports. */
function constant(file: string, name: string): string | null {
  for (const s of parse(file).statements) {
    if (ts.isVariableStatement(s)) {
      const d = s.declarationList.declarations.find((v) => v.name.getText() === name);
      if (d?.initializer) return textOf(file, d.initializer);
    }
    const names =
      ts.isImportDeclaration(s) && s.importClause?.namedBindings
        ? s.importClause.namedBindings
        : ts.isExportDeclaration(s)
          ? s.exportClause
          : undefined;
    if (!names || !(ts.isNamedImports(names) || ts.isNamedExports(names))) continue;
    const from = (s as ts.ImportDeclaration | ts.ExportDeclaration).moduleSpecifier;
    if (!from || !ts.isStringLiteral(from)) continue;
    for (const e of names.elements) {
      if (e.name.text !== name) continue;
      const target = moduleFile(file, from.text);
      return target ? constant(target, (e.propertyName ?? e.name).text) : null;
    }
  }
  return null;
}

/** What an expression spells, with `*` for a part only known as the page runs. */
function textOf(file: string, node: ts.Expression): string | null {
  if (ts.isAsExpression(node) || ts.isParenthesizedExpression(node)) {
    return textOf(file, node.expression);
  }
  if (ts.isStringLiteralLike(node)) return node.text;
  if (ts.isIdentifier(node)) return constant(file, node.text);
  if (!ts.isTemplateExpression(node)) return null;
  return node.templateSpans.reduce(
    (text, span) => text + (textOf(file, span.expression) ?? "*") + span.literal.text,
    node.head.text
  );
}

/** Where a store key is given, and what goes before the name given there. */
const KEY_CALLS: Readonly<Record<string, string>> = {
  createPersistedStore: "agile-toolkit:",
  useCloudPersisted: "",
  usePersisted: "",
  setCloudPersistedValue: "",
};

/** Every key the site registers for cloud sync, with the file that does. */
function registeredStoreKeys(): Array<{ key: string; file: string }> {
  const out: Array<{ key: string; file: string }> = [];
  for (const file of sourceFiles(SRC)) {
    const text = readFileSync(file, "utf8");
    if (!/createPersistedStore|usePersisted|loudPersisted|registerBlobStore/.test(text)) continue;
    const at = path.relative(ROOT, file);
    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
        const call = node.expression.text;
        const [first] = node.arguments;
        if (first && call in KEY_CALLS) {
          out.push({ key: KEY_CALLS[call] + (textOf(file, first) ?? "?"), file: at });
        }
        if (first && call === "registerBlobStore" && ts.isObjectLiteralExpression(first)) {
          const named = first.properties.find((p) => p.name?.getText() === "storeKey");
          // The two helpers above pass their own argument on: a name, not a text.
          if (named && ts.isPropertyAssignment(named)) {
            const key = textOf(file, named.initializer);
            if (key) out.push({ key, file: at });
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(parse(file));
  }
  return out;
}

/* ── The two against each other ──────────────────────────────────────── */

describe("the kinds the workspace syncs under", () => {
  const rule = textRule("kind");
  let kinds: string[] = [];

  beforeAll(async () => {
    await import("@/lib/stores/workspace-store");
    const { _debugListAdapters } = await import("@/lib/sync/register");
    await vi.waitFor(
      () => expect(_debugListAdapters().blobs).toContain("agile-toolkit:workspace:scalars"),
      { timeout: 20_000 }
    );
    kinds = _debugListAdapters().entities;
  }, 30_000);

  it("are all taken by user_entities", () => {
    expect(kinds.length).toBeGreaterThan(100);
    expect(kinds.filter((kind) => !fits(rule)(kind))).toEqual([]);
  });

  it("and so are the ones MCP and the routes write", () => {
    const written = new Set<string>();
    for (const file of sourceFiles(SRC)) {
      const text = readFileSync(file, "utf8");
      for (const [, kind] of Array.from(text.matchAll(/"(workspace:[^"\s]+)"/g))) written.add(kind);
      // An action set's kind comes from its name (server-store.ts).
      for (const [, tool] of Array.from(text.matchAll(/toolId: "(workspace\.[^"]+)"/g))) {
        written.add(kindFromToolId(tool));
      }
    }
    expect(written.size).toBeGreaterThan(100);
    expect(Array.from(written).filter((kind) => !fits(rule)(kind))).toEqual([]);
  });
});

describe("the keys stores sync under", () => {
  const rule = textRule("store_key");

  it("are all taken by user_state", () => {
    const keys = registeredStoreKeys();
    expect(keys.length).toBeGreaterThan(40);
    // The one part filled in as the page runs is a tool's id (or "_global").
    const longestId = tools.map((t) => t.id).sort((a, b) => b.length - a.length)[0];
    expect(tools.filter((t) => !/^[a-z0-9_-]+$/.test(t.id))).toEqual([]);
    const refused = keys.filter(({ key }) => !fits(rule)(key.replace("*", longestId)));
    expect(refused).toEqual([]);
  });

  it("and so are the ones MCP may write to", () => {
    expect(Array.from(SERVER_WRITABLE_BLOB_KEYS).filter((key) => !fits(rule)(key))).toEqual([]);
  });
});

describe("the limits on one row", () => {
  it("are the ones the code sorts a refused batch by", () => {
    const columns = (name: string) =>
      new RegExp(`create table if not exists public\\.${name} \\(([\\s\\S]+?)\\n\\);`).exec(
        sql
      )![1];
    const table = columns("user_entities");
    expect(table).toContain(`check (char_length(entity_id) between 1 and ${ENTITY_ID_MAX})`);
    expect(table).toContain(`check (octet_length(payload::text) <= ${ENTITY_PAYLOAD_MAX_BYTES})`);
    expect(columns("user_state")).toContain(
      `check (octet_length(payload::text) <= ${BLOB_PAYLOAD_MAX_BYTES})`
    );
  });
});
