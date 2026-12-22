// Vercel runs this before installing dependencies. Only a known, non-empty
// set of changes outside the app can skip a production build. Compare with
// the last successful release, so an earlier failed push isn't overlooked.
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const commit = /^[0-9a-f]{40}$/i;
const nonRuntime = /^(?:(?:docs|test|\.github|\.claude|design-system|mcp-server)\/|[^/]+\.md$)/;

export function skipDeployment(env, git = execFileSync) {
  const { VERCEL_ENV: target, VERCEL_GIT_PREVIOUS_SHA: base, VERCEL_GIT_COMMIT_SHA: head } = env;
  if (target !== "production" || !commit.test(base) || !commit.test(head) || base === head) {
    return false;
  }
  try {
    // See both paths on renames, including a file moved out of src/.
    const names = git("git", ["diff", "--name-only", "-z", "--no-renames", base, head, "--"], {
      encoding: "utf8",
    });
    const files = names.split("\0").filter(Boolean);
    return files.length > 0 && files.every((file) => nonRuntime.test(file));
  } catch {
    // Missing history in a shallow clone, or an unexpectedly large diff.
    return false;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // Vercel ignores on exit 0 and proceeds on 1.
  process.exitCode = skipDeployment(process.env) ? 0 : 1;
}
