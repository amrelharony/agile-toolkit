import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RoleMap, roleStops, standing } from "@/app/(tools)/rapid-decision/role-map";
import type { Decision, DecisionTemplate } from "@/lib/stores/workspace-types";

/** The way a decision takes through its people: the roles in order, and who stands at each. */

const record = (
  template: DecisionTemplate,
  decider: string,
  roles: Decision["roles"] = {}
): Decision =>
  ({
    id: "d",
    title: "Move releases",
    decision: "",
    status: "proposed",
    date: "2026-12-01",
    template,
    decider,
    roles,
  }) as Decision;

const people = (d: Decision) =>
  Array.from(render(<RoleMap decision={d} />).container.querySelectorAll("[data-role-stop]")).map(
    (el) => [el.getAttribute("data-role-stop"), Number(el.getAttribute("data-people"))]
  );

describe("the role map", () => {
  it("leads a RAPID decision from the input to the ones who perform it", () => {
    const d = record("rapid", "Morgan", {
      recommend: ["Priya"],
      agree: ["Sam", "Ana"],
      perform: ["Release team"],
      input: ["Support", " ", "QA"],
    });
    expect(roleStops(d).map((s) => [s.letter, s.label, s.names])).toEqual([
      ["I", "Input (I)", ["Support", "QA"]],
      ["R", "Recommend (R)", ["Priya"]],
      ["A", "Agree (A)", ["Sam", "Ana"]],
      ["D", "Decide (D)", ["Morgan"]],
      ["P", "Perform (P)", ["Release team"]],
    ]);
  });

  it("leads a DACI decision to its Approver, and an ADR has none", () => {
    expect(roleStops(record("daci", "Priya", { driver: ["Sam"] })).map((s) => s.label)).toEqual([
      "Contributors",
      "Driver",
      "Approver",
      "Informed",
    ]);
    const { container } = render(<RoleMap decision={record("adr", "Priya")} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("puts an empty chair where nobody is named", () => {
    const d = record("daci", "", { driver: ["Sam"] });
    expect(people(d)).toEqual([
      ["contributor", 0],
      ["driver", 1],
      ["decider", 0],
      ["informed", 0],
    ]);
    expect(document.querySelectorAll("[data-chair]")).toHaveLength(3);
  });

  it("counts the ones there is no room for", () => {
    const names = ["Ana", "Ben", "Carl", "Dina"];
    expect(standing(names.slice(0, 3), 3)).toEqual({ shown: ["Ana", "Ben", "Carl"], more: 0 });
    expect(standing(names, 3)).toEqual({ shown: ["Ana", "Ben"], more: 2 });
    expect(standing([], 3)).toEqual({ shown: [], more: 0 });
  });

  it("is a picture of the fields under it, silent for a screen reader", () => {
    const { container } = render(<RoleMap decision={record("rapid", "Morgan")} />);
    expect(container.querySelector("[data-role-map]")).toHaveAttribute("aria-hidden", "true");
  });
});
