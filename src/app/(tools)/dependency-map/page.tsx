import { DependencyMapClient } from "./dependency-map-client";

export const metadata = {
  title: "Dependency Map",
  description:
    "Graph of inter-team/inter-story dependencies that finds circular waits, the longest chain and due dates that clash.",
};

export default function Page() {
  return <DependencyMapClient />;
}
