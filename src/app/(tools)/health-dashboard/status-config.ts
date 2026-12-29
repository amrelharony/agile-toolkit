/**
 * Health Dashboard — how a traffic light looks: theme-token classes and a
 * label. The limits that decide the light live in lib/health-dashboard
 * (the team's thresholds, shared with the agent); the old fixed hex
 * colours here ignored the theme (white-on-white "No data" in light mode).
 */

import type { TrafficStatus } from "@/lib/health-dashboard/settings";

export const STATUS_LABEL: Record<TrafficStatus, string> = {
  green: "On track",
  amber: "Needs attention",
  red: "At risk",
};

/** The value's and the badge's text. */
export const STATUS_TEXT: Record<TrafficStatus, string> = {
  green: "text-success",
  amber: "text-warning",
  red: "text-danger",
};
