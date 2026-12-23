/**
 * Early typing, the pages outside the tools: the census half for the guest
 * join form, /join's room-code box, and the owner's access-token and squad
 * forms.
 *
 * Each of these forms is in the server HTML, so it shows before the scripts
 * arrive; text typed into it then was wiped by the first render after
 * hydration. Now the form sits in a ReadyFieldset: no field takes typing in
 * the server HTML, and every field does once the page has hydrated, with no
 * hydration error.
 */
import { afterEach, beforeEach, describe, it, vi } from "vitest";
import type { ComponentType } from "react";

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => "/x",
  useRouter: () => ({
    push: () => {},
    replace: () => {},
    prefetch: () => {},
    back: () => {},
    refresh: () => {},
  }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/auth/auth-provider", async (importOriginal) => {
  const { useAuthDouble } = await import("./early-typing-auth");
  return {
    ...(await importOriginal<typeof import("@/lib/auth/auth-provider")>()),
    useAuth: useAuthDouble,
    useAuthOptional: useAuthDouble,
  };
});

import {
  expectReadyOnlyAfterHydration,
  page,
  resetWorld,
  unmountAll,
} from "./early-typing-harness";
import { JoinClient } from "@/app/(guest)/guest/join/join-client";
import { JoinCodeForm } from "@/app/join/join-code-form";
import { AccessTokensClient } from "@/app/settings/access-tokens/access-tokens-client";
import { SquadsClient } from "@/app/settings/squads/squads-client";

/** [page, its form]. The settings forms show while the owner check is still loading. */
const FORMS: [string, ComponentType][] = [
  ["guest/join", () => <JoinClient initialCode="" nextUrl="/guest" />],
  ["join", () => <JoinCodeForm />],
  ["settings/access-tokens", AccessTokensClient],
  ["settings/squads", SquadsClient],
];

beforeEach(resetWorld);
afterEach(unmountAll);

describe("early typing: the pages outside the tools", () => {
  it.each(FORMS)(
    "%s: its form takes no typing before hydration, and all of it after",
    async (_page, Form) => {
      await expectReadyOnlyAfterHydration(page(Form));
    },
    30_000
  );
});
