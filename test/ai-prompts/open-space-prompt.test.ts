// @vitest-environment node
import { describe, expect, it } from "vitest";
import { generateOpenSpacePrompts } from "@/lib/ai-prompts/open-space";
import { buildExample } from "@/app/(tools)/open-space/example";

/**
 * Open Space's copyable prompts (lib/ai-prompts/open-space): one for
 * shaping the agenda, and one for the proceedings once sessions kept notes,
 * the event's text wrapped as data inside <user_content>, and never a name:
 * no convener and no action's owner.
 */

const example = buildExample(new Date("2026-11-27T08:00:00.000Z"));

describe("generateOpenSpacePrompts", () => {
  it("are for the event on screen, its text wrapped as data", () => {
    expect(generateOpenSpacePrompts(null)).toEqual([]);
    expect(generateOpenSpacePrompts({ ...example, sessions: [] })).toEqual([]);
    const prompts = generateOpenSpacePrompts(example);
    expect(prompts.map((p) => p.id)).toEqual(["open-space-agenda", "open-space-proceedings"]);
    const [agenda, proceedings] = prompts;
    expect(agenda.prompt).toContain("<user_content>");
    expect(agenda.prompt).toContain("Theme: What would make our platform easier to build on?");
    expect(agenda.prompt).toContain("| Self-service test environments | Garden | 10:00 | 18 |");
    expect(agenda.prompt).toContain(
      "| What the platform team could stop doing | Not placed | - | 6 |"
    );
    expect(proceedings.prompt).toContain("### Docs nobody can find");
    expect(proceedings.prompt).toContain(
      "- Action: Try one search box over the wiki and the repository docs"
    );
  });

  it("leaves out conveners and owners, even in the agenda's problems", () => {
    for (const p of generateOpenSpacePrompts(example)) {
      for (const name of ["Priya", "Tom", "Lena", "Omar", "Jo", "Sam"]) {
        expect(p.prompt, `${p.id}: ${name}`).not.toMatch(new RegExp(`\\b${name}\\b`));
      }
    }
  });

  it("says a space's seats with the singular after 1", () => {
    const one = {
      ...example,
      spaces: [{ ...example.spaces[0], seats: 1 }, ...example.spaces.slice(1)],
    };
    const [agenda] = generateOpenSpacePrompts(one);
    expect(agenda.prompt).toContain(`${example.spaces[0].name} (1 seat)`);
    expect(agenda.prompt).toContain(`${example.spaces[1].name} (12 seats)`);
  });

  it("offers only the agenda prompt before any session kept notes", () => {
    const bare = {
      ...example,
      sessions: example.sessions.map((s) => ({ ...s, notes: undefined, actions: undefined })),
    };
    expect(generateOpenSpacePrompts(bare).map((p) => p.id)).toEqual(["open-space-agenda"]);
  });
});
