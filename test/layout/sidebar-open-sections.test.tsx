/**
 * The sections a person leaves open in the sidebar were saved under a key
 * with a capital letter in it, which the owner's account refuses
 * (user_state_store_key_check): the choice never reached another device, and
 * a restore of any backup that held it was refused whole. The key is all
 * lower case now, and what was saved under the old one is carried over.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: () => {} }),
}));
vi.mock("@/lib/sonification/emit", () => ({ emit: () => {} }));

import { Sidebar } from "@/components/layout/sidebar";
import { SECTIONS } from "@/lib/constants/sections";
import { _debugListAdapters } from "@/lib/sync/register";

const OLD = "agile-toolkit:sidebar:openCategories:v2";
const NOW = "agile-toolkit:sidebar:open-sections";
const [first, second] = SECTIONS;

const heading = (label: string) => screen.getByText(label).closest("button");

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
});

describe("the sections left open", () => {
  it("are still open once their saved copy has its new name", () => {
    window.localStorage.setItem(OLD, JSON.stringify({ [first.id]: true }));
    render(<Sidebar mobileOpen onClose={() => {}} />);
    expect(heading(first.label)).toHaveAttribute("aria-expanded", "true");
    expect(heading(second.label)).toHaveAttribute("aria-expanded", "false");
    expect(window.localStorage.getItem(NOW)).toBe(JSON.stringify({ [first.id]: true }));
    expect(window.localStorage.getItem(OLD)).toBeNull();
  });

  it("aren't put back by an old copy once the new name holds a choice", () => {
    window.localStorage.setItem(OLD, JSON.stringify({ [first.id]: true }));
    window.localStorage.setItem(NOW, JSON.stringify({ [second.id]: true }));
    render(<Sidebar mobileOpen onClose={() => {}} />);
    expect(heading(first.label)).toHaveAttribute("aria-expanded", "false");
    expect(heading(second.label)).toHaveAttribute("aria-expanded", "true");
    expect(window.localStorage.getItem(OLD)).toBeNull();
  });

  it("sync under the new name alone", () => {
    render(<Sidebar mobileOpen onClose={() => {}} />);
    expect(_debugListAdapters().blobs).toContain(NOW);
    expect(_debugListAdapters().blobs).not.toContain(OLD);
  });
});
