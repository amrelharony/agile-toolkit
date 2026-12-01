/**
 * Team Types' example: five teams of a payments product, how they work
 * together, and three load checks, so every part of the page has something
 * to show. Payments' two complex areas trip the areas rule and its latest
 * load check reads Too much (six people); Checkout's reads Stretched (five
 * people); Engineering Enablement facilitates Checkout with no end day.
 * Every id is an example id: never sent, counted or changed by Amr.
 */

import type { AssessmentRound, OrgTeam, TeamInteraction } from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";
import { daysBefore, loadRoundName } from "@/lib/team-topologies/model";

export interface TeamTopologyExample {
  teams: OrgTeam[];
  links: TeamInteraction[];
  rounds: AssessmentRound[];
}

const id = {
  checkout: exampleId("tt-checkout"),
  payments: exampleId("tt-payments"),
  platform: exampleId("tt-cloud-platform"),
  fraud: exampleId("tt-fraud-models"),
  enablement: exampleId("tt-enablement"),
};

/** A day `n` days after `day`. */
const daysAfter = (day: string, n: number) => daysBefore(day, -n);

/** Counts per statement, five points each (Rarely … Almost always). */
type Counts = Record<string, number[]>;

const PAYMENTS_NOW: Counts = {
  areas: [0, 0, 1, 2, 3],
  learning: [0, 1, 1, 2, 2],
  experts: [0, 1, 2, 1, 2],
  waiting: [0, 2, 2, 1, 1],
  switching: [0, 1, 2, 1, 2],
  interruptions: [0, 0, 2, 2, 2],
  toil: [1, 2, 1, 1, 1],
  incidents: [0, 1, 2, 2, 1],
};

const PAYMENTS_BEFORE: Counts = {
  areas: [0, 1, 1, 2, 1],
  learning: [0, 1, 2, 2, 0],
  experts: [0, 1, 2, 2, 0],
  waiting: [0, 2, 2, 1, 0],
  switching: [0, 1, 2, 1, 1],
  interruptions: [0, 1, 1, 2, 1],
  toil: [1, 1, 2, 1, 0],
  incidents: [0, 1, 3, 1, 0],
};

const CHECKOUT_NOW: Counts = {
  areas: [0, 1, 3, 1, 0],
  learning: [1, 1, 2, 1, 0],
  experts: [0, 2, 2, 1, 0],
  waiting: [0, 1, 2, 2, 0],
  switching: [0, 1, 1, 2, 1],
  interruptions: [0, 0, 2, 2, 1],
  toil: [1, 2, 1, 1, 0],
  incidents: [1, 3, 0, 1, 0],
};

/** The example, dated around `today` (YYYY-MM-DD). */
export function buildExample(today: string): TeamTopologyExample {
  const at = `${today}T09:00:00.000Z`;
  const team = (t: Omit<OrgTeam, "createdAt" | "updatedAt">): OrgTeam => ({
    ...t,
    createdAt: at,
    updatedAt: at,
  });
  const teams: OrgTeam[] = [
    team({
      id: id.checkout,
      name: "Checkout",
      type: "stream-aligned",
      purpose: "Turns a full basket into a paid order, on the web and in the app.",
      size: 7,
      areas: [
        { id: exampleId("tt-area-basket"), name: "Basket", complexity: "complicated" },
        { id: exampleId("tt-area-pages"), name: "Checkout pages", complexity: "simple" },
        { id: exampleId("tt-area-promos"), name: "Promotions", complexity: "complicated" },
      ],
      contact: "The #checkout channel",
    }),
    team({
      id: id.payments,
      name: "Payments",
      type: "stream-aligned",
      purpose: "Takes card payments, and handles refunds and disputes.",
      size: 6,
      areas: [
        { id: exampleId("tt-area-cards"), name: "Card payments", complexity: "complex" },
        { id: exampleId("tt-area-refunds"), name: "Refunds", complexity: "complicated" },
        { id: exampleId("tt-area-disputes"), name: "Disputes", complexity: "complex" },
      ],
    }),
    team({
      id: id.platform,
      name: "Cloud Platform",
      type: "platform",
      purpose: "Runs the shared hosting, build pipelines and logs every team uses.",
      size: 5,
      offers: "Build pipelines, hosting and logs, ready to use from day one.",
      contact: "The #cloud-platform channel, or a ticket on its board",
    }),
    team({
      id: id.fraud,
      name: "Fraud Models",
      type: "complicated-subsystem",
      purpose: "Scores each payment for fraud risk.",
      size: 4,
      areas: [{ id: exampleId("tt-area-scoring"), name: "Fraud scoring", complexity: "complex" }],
    }),
    team({
      id: id.enablement,
      name: "Engineering Enablement",
      type: "enabling",
      purpose: "Helps teams take up automated testing and safer releases.",
      size: 3,
    }),
  ];
  const link = (
    key: string,
    l: Omit<TeamInteraction, "id" | "createdAt" | "updatedAt">
  ): TeamInteraction => ({ id: exampleId(key), ...l, createdAt: at, updatedAt: at });
  const links: TeamInteraction[] = [
    link("tt-link-platform-checkout", {
      from: id.platform,
      to: id.checkout,
      mode: "x-as-a-service",
      status: "active",
      purpose: "Hosting and the build pipeline",
    }),
    link("tt-link-platform-payments", {
      from: id.platform,
      to: id.payments,
      mode: "x-as-a-service",
      status: "active",
      purpose: "Hosting and logs",
    }),
    link("tt-link-payments-fraud", {
      from: id.payments,
      to: id.fraud,
      mode: "collaboration",
      status: "active",
      purpose: "Working out where fraud checks sit in card payments",
      until: daysAfter(today, 21),
    }),
    link("tt-link-enablement-checkout", {
      from: id.enablement,
      to: id.checkout,
      mode: "facilitating",
      status: "active",
      purpose: "Automated tests for the checkout pages",
    }),
  ];
  const round = (
    key: string,
    teamId: string,
    name: string,
    date: string,
    responses: number,
    counts: Counts
  ): AssessmentRound => ({
    id: exampleId(key),
    toolId: "team-topologies",
    instrumentId: "team-load",
    version: 1,
    name: loadRoundName(name),
    date,
    audience: "team",
    subject: teamId,
    source: "count",
    responses,
    minN: 3,
    counts,
    createdAt: `${date}T10:00:00.000Z`,
    updatedAt: `${date}T10:00:00.000Z`,
  });
  const rounds: AssessmentRound[] = [
    round("tt-load-payments-1", id.payments, "Payments", daysBefore(today, 40), 5, PAYMENTS_BEFORE),
    round("tt-load-payments-2", id.payments, "Payments", daysBefore(today, 10), 6, PAYMENTS_NOW),
    round("tt-load-checkout-1", id.checkout, "Checkout", daysBefore(today, 6), 5, CHECKOUT_NOW),
  ];
  return { teams, links, rounds };
}
