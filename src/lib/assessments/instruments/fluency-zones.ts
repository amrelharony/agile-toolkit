/**
 * Team Assessments' "Fluency zones" check (the tools plan's P3.1): how
 * reliably each of four zones' skills show, each zone read on its own as
 * fluent, usual or not yet, by all of its skills (the team picks the zone
 * its business needs; the zones aren't steps). Results wait for 3 answers. Our own discussion aid,
 * not the model's diagnostic: the zone names are the model's (credited),
 * the statements and moves ours.
 */

import type { AssessmentDimension, AssessmentInstrument } from "../types";
import { FLUENCY_4, FLUENCY_EVERY_ITEM, fluencyBands, roundRobin, statements } from "./team-common";

const DIMENSIONS: readonly AssessmentDimension[] = [
  {
    id: "focusing",
    label: "Focusing",
    about: "Planning and working in terms of business value, in plain view.",
    bands: fluencyBands(FLUENCY_4, [
      "Rewrite the top backlog items as the value they bring, not as tasks.",
      "refinement",
    ]),
  },
  {
    id: "delivering",
    label: "Delivering",
    about:
      "Releasing when the business wants, with few defects and code that stays easy to change.",
    bands: fluencyBands(FLUENCY_4, [
      "Agree what 'releasable' means, and add it to your Definition of Done.",
      "dod-builder",
    ]),
  },
  {
    id: "optimizing",
    label: "Optimizing",
    about: "Choosing what to build from what the team learns about users and the market.",
    bands: fluencyBands(FLUENCY_4, [
      "Run one small test with users before building the next big feature.",
      "improve",
    ]),
  },
  {
    id: "strengthening",
    label: "Strengthening",
    about: "Helping the wider organisation learn and change, not only the team.",
    bands: fluencyBands(FLUENCY_4, [
      "Share one practice that works for you with another team.",
      "community-of-practice",
    ]),
  },
];

const ITEMS = [
  ...statements("focusing", [
    "We plan our work in terms of what it's worth to the business, not just as tasks.",
    "Anyone outside the team can see what we're working on and why.",
    "We change direction quickly when business priorities change.",
  ]),
  ...statements("delivering", [
    "We can release whenever the business wants, without a scramble.",
    "Few bugs reach the people who use our product.",
    "Our code stays easy to change as it grows.",
  ]),
  ...statements("optimizing", [
    "We decide what to build next from what we learn about the market and users.",
    "We have the people and the say to change the product's direction ourselves.",
    "We check whether our releases made a difference, and act on what we find.",
  ]),
  ...statements("strengthening", [
    "We help other teams and the wider organisation work better.",
    "What we learn changes how the organisation works, not only how we work.",
    "We take part in decisions that shape the teams around us.",
  ]),
];

export const instrument: AssessmentInstrument = {
  id: "fluency-zones",
  version: 1,
  toolId: "team-assessments",
  name: "Fluency zones",
  about:
    "Four zones of team fluency: Focusing, Delivering, Optimizing and Strengthening. Each zone brings its own benefits and costs, so pick the one your business needs.",
  useWhen: "You're deciding what the team should invest in to get better.",
  time: "8 minutes",
  family: "Fluency",
  respondent: "team",
  credit: {
    text: "After James Shore and Diana Larsen's Agile Fluency Model. This is our own discussion aid, not the Agile Fluency Diagnostic.",
    url: "https://www.agilefluency.org/",
  },
  scale: FLUENCY_4,
  dimensions: DIMENSIONS,
  items: roundRobin(
    DIMENSIONS.map((d) => d.id),
    ITEMS
  ),
  scoring: { kind: "mean" },
  everyItem: FLUENCY_EVERY_ITEM,
  minResponses: 3,
};
