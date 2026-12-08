// `npm run typecheck`: tsc --noEmit over the app, then over the tests and scripts in two halves.
//
// One program over everything (tsconfig.json) needed about 4.9 GB of heap
// after the tools plan's phase 2, close to CI's 6 GB ceiling on a 7 GB runner,
// and phase 3 adds about as much again. The tests and scripts alone came to
// about 5.3 GB, because they import nearly the whole app, so they are checked
// in two halves. The type check runs as three smaller programs, one after the
// other, each in its own process with its own heap: tsconfig.build.json (the
// app, the same program next build checks), tsconfig.test-ui.json (the UI
// tests) and tsconfig.test-lib.json (the other tests and the scripts), each
// with the app files it imports. CI's static job runs the same three, as
// three steps. The measured sizes are in the header comment of
// .github/workflows/ci.yml.
//
//   npm run typecheck                            # every program; exit 1 if any failed
//   npm run typecheck -- --extendedDiagnostics   # extra arguments go to each tsc run
//
// Each run gets a 6,144 MB heap unless NODE_OPTIONS already names one, the
// rule in scripts/next-build.mjs (CI sets its own).
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

/** The programs, in the order they run. test/build/typecheck-projects.test.ts checks them. */
export const PROJECTS = ["tsconfig.build.json", "tsconfig.test-ui.json", "tsconfig.test-lib.json"];

const HEAP = "--max-old-space-size=6144";

/** NODE_OPTIONS for each tsc run: the caller's, plus the heap unless it names one. */
export function nodeOptionsFor(current = "") {
  return /--max-old-space-size=/.test(current) ? current : `${current} ${HEAP}`.trim();
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const tsc = createRequire(import.meta.url).resolve("typescript/lib/tsc.js");
  const env = { ...process.env, NODE_OPTIONS: nodeOptionsFor(process.env.NODE_OPTIONS ?? "") };
  let failed = false;
  for (const project of PROJECTS) {
    const result = spawnSync(
      process.execPath,
      [tsc, "--noEmit", "-p", project, ...process.argv.slice(2)],
      { stdio: "inherit", env }
    );
    if (result.error) throw result.error;
    const code = result.status ?? 1;
    console.log(`${project}: EXIT=${code}${result.signal ? ` (${result.signal})` : ""}`);
    if (code !== 0) failed = true;
  }
  process.exit(failed ? 1 : 0);
}
