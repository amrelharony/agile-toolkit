import type { Metadata } from "next";
import { ModelMigrationClient } from "./model-migration-client";

export const metadata: Metadata = {
  title: "Model Upgrade Migration Tracker",
  description:
    "Checklist + parity-test log for model upgrades: eval change, cost change, golden answers.",
};

export default function Page() {
  return <ModelMigrationClient />;
}
