/**
 * Team Types' load check: how much one team carries, in eight statements of
 * our own words in four dimensions (what the team owns, waiting on others,
 * focus and friction), answered on how often each happens. A higher answer
 * means more load, so no statement is reversed and the bands read the other
 * way from the default three ("Manageable" low, "Too much" high): they are
 * our own guide, not a standard (D16). After the idea of team cognitive
 * load in Team Topologies; the statements are ours.
 *
 * A round is about one team on the team map: Team Types files it with
 * `subject` set to the OrgTeam's id. Loaded through
 * `loadInstrument("team-load")`, never imported into a page.
 */

import type { AssessmentInstrument } from "../types";

export const instrument: AssessmentInstrument = {
  id: "team-load",
  version: 1,
  toolId: "team-topologies",
  name: "Team load check",
  about:
    "How much one team carries: what it owns, how often it waits on others, how often its focus breaks and how much of its time goes on work that doesn't help the product. A higher answer means more load.",
  useWhen:
    "A team seems stretched or owns a lot, or before you give it more work or change what it owns.",
  time: "5 minutes",
  family: "Team design",
  respondent: "team",
  credit: {
    text: "After the idea of team cognitive load in Team Topologies. The questions are our own.",
    url: "https://teamtopologies.com/",
  },
  scale: {
    id: "team-load-5",
    points: [
      { value: 1, label: "Rarely" },
      { value: 2, label: "Sometimes" },
      { value: 3, label: "Often" },
      { value: 4, label: "Most of the time" },
      { value: 5, label: "Almost always" },
    ],
  },
  dimensions: [
    {
      id: "scope",
      label: "What we own",
      about:
        "Whether the team owns more of the product than it can keep in its head and still learn.",
    },
    {
      id: "waiting",
      label: "Waiting on others",
      about: "Whether work stops for a few experts inside the team or for other teams.",
    },
    {
      id: "focus",
      label: "Focus",
      about: "Whether unrelated work and outside requests keep breaking up the team's attention.",
    },
    {
      id: "friction",
      label: "Friction",
      about: "Whether set-up, tools, paperwork and slow fault-finding eat time the product needs.",
    },
  ],
  items: [
    {
      id: "areas",
      text: "We look after more parts of the product than we can keep in our heads.",
      dimension: "scope",
    },
    {
      id: "learning",
      text: "We don't get time to learn the parts we're new to.",
      dimension: "scope",
    },
    {
      id: "experts",
      text: "Work waits for the one or two people who know that part.",
      dimension: "waiting",
    },
    {
      id: "waiting",
      text: "We wait on other teams before we can finish our own work.",
      dimension: "waiting",
    },
    {
      id: "switching",
      text: "We switch between unrelated kinds of work in the same week.",
      dimension: "focus",
    },
    {
      id: "interruptions",
      text: "Requests from outside the team break up our focus.",
      dimension: "focus",
    },
    {
      id: "toil",
      text: "Set-up, tools or paperwork take time that doesn't help the product.",
      dimension: "friction",
    },
    {
      id: "incidents",
      text: "When something breaks in what we own, it takes a long time to find out why.",
      dimension: "friction",
    },
  ],
  bands: [
    {
      min: 1,
      max: 2.5,
      label: "Manageable",
      meaning: "The team carries what it can hold and still has room to learn.",
      next: "Keep it this way: check again in a quarter.",
    },
    {
      min: 2.5,
      max: 3.5,
      label: "Stretched",
      meaning: "The team copes, but some of what it carries gets in the way of the work.",
      next: "Pick the heaviest item and agree one change this sprint.",
      toolId: "retro",
    },
    {
      min: 3.5,
      max: 5,
      label: "Too much",
      meaning: "The team carries more than it can hold, and the work shows it.",
      next: "Take one area or one kind of work off the team, or get help for it.",
      toolId: "reteaming",
    },
  ],
  overall: true,
  scoring: { kind: "mean" },
  minResponses: 3,
};
