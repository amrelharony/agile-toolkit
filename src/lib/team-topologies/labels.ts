/**
 * Team Types' words: the four team types and the three ways teams work
 * together, each with a one-liner of our own (the type and mode names are
 * credited to the book, `TEAM_TYPES_CREDIT`), the statuses, the type board
 * the teams sit on, and the tips shown under a load check's heaviest
 * dimensions. Static data, type imports only, so the page, the verbs, the
 * Markdown and the next steps all say the same thing.
 */

import type { BoardLayout } from "@/lib/boards/model";
import type {
  OrgAreaComplexity,
  OrgTeamType,
  TeamInteractionMode,
  TeamInteractionStatus,
} from "@/lib/stores/workspace-types";

/** The tool's id (the registry's, the history logger's and every round's `toolId`). */
export const TEAM_TOPOLOGIES_TOOL = "team-topologies" as const;

/** Each type's label and what it means, in our own words. */
export const TEAM_TYPE_INFO: Readonly<Record<OrgTeamType, { label: string; about: string }>> = {
  "stream-aligned": {
    label: "Stream-aligned",
    about: "Delivers one part of the product to its users, from idea to release, end to end.",
  },
  platform: {
    label: "Platform",
    about: "Offers services other teams pick up on their own, so they don't each build the same.",
  },
  enabling: {
    label: "Enabling",
    about: "Helps other teams learn a new skill or way of working for a while, then steps back.",
  },
  "complicated-subsystem": {
    label: "Complicated subsystem",
    about: "Looks after a part that needs deep specialist know-how, so other teams don't have to.",
  },
};

/** Each way of working together: its label, what it means and whether it is meant to end. */
export const TEAM_MODE_INFO: Readonly<
  Record<TeamInteractionMode, { label: string; about: string; ends: boolean }>
> = {
  collaboration: {
    label: "Collaborating",
    about: "Two teams work closely for a while to find something out together. Meant to end.",
    ends: true,
  },
  "x-as-a-service": {
    label: "As a service",
    about: "One team uses what another offers, with little need to talk.",
    ends: false,
  },
  facilitating: {
    label: "Facilitating",
    about: "One team helps another learn something or get unstuck. Meant to end.",
    ends: true,
  },
};

export const TEAM_STATUS_LABEL: Readonly<Record<TeamInteractionStatus, string>> = {
  planned: "Planned",
  active: "Active",
  ended: "Ended",
};

export const AREA_COMPLEXITY_LABEL: Readonly<Record<OrgAreaComplexity, string>> = {
  simple: "Simple",
  complicated: "Complicated",
  complex: "Complex",
};

/** The credit for the type and mode names (D5), shown as plain text with its link. */
export const TEAM_TYPES_CREDIT = {
  text: "The team types and interaction modes are named as in Matthew Skelton and Manuel Pais's book Team Topologies; the descriptions are our own.",
  url: "https://teamtopologies.com/",
} as const;

/** The load check's heaviest band, by label (pinned to the instrument's last band by its test). */
export const LOAD_TOO_MUCH_LABEL = "Too much";

/** Where a team without a type waits on the board. */
export const NO_TYPE_LABEL = "No type yet";

/** The board the teams sit on: one column per type, and the tray for teams with none yet. */
export const TEAM_TYPE_BOARD: BoardLayout = {
  id: "team-types",
  name: "Teams by type",
  columns: [
    {
      id: "stream-aligned",
      label: TEAM_TYPE_INFO["stream-aligned"].label,
      hint: TEAM_TYPE_INFO["stream-aligned"].about,
    },
    { id: "platform", label: TEAM_TYPE_INFO.platform.label, hint: TEAM_TYPE_INFO.platform.about },
    { id: "enabling", label: TEAM_TYPE_INFO.enabling.label, hint: TEAM_TYPE_INFO.enabling.about },
    {
      id: "complicated-subsystem",
      label: TEAM_TYPE_INFO["complicated-subsystem"].label,
      hint: TEAM_TYPE_INFO["complicated-subsystem"].about,
    },
  ],
  tray: { label: NO_TYPE_LABEL },
  cardMax: 40,
};

/**
 * A small thing to try under a load check's heaviest dimensions, in our own
 * words; `toolId` links to a tool that helps (the page hides the link when
 * the tool isn't there).
 */
export const LOAD_TIPS: Readonly<Record<string, { text: string; toolId?: string }>> = {
  scope: {
    text: "Plan moving an area to another team, or splitting the team, in Reteaming.",
    toolId: "reteaming",
  },
  waiting: {
    text: "Track what the team waits on as impediments, so it gets seen and cleared.",
    toolId: "impediments",
  },
  focus: {
    text: "Protect the team's focus with an interrupt buffer: one person takes outside requests for a sprint.",
    toolId: "interrupt-buffer",
  },
  friction: { text: "Ask the platform team to make it a one-step job." },
};
