import { ReferenceLink } from "@shared/components/MissingReference.tsx";
import { useClusters } from "../hooks/useClusters.ts";
import { ecsRoutes, type CLUSTER_TABS } from "@localconsole/core/ecs";

interface Props {
  name: string;
  tab?: (typeof CLUSTER_TABS)[keyof typeof CLUSTER_TABS];
}

// Resolve via the cluster list instead of ListTasks / ListServices on an unknown cluster (400 logs console.error, and Floci auto-creates a cluster named "default")
export function ClusterLink({ name, tab }: Props) {
  const clusters = useClusters().data;
  const missing = clusters !== undefined && !clusters.some((cluster) => cluster.name === name);
  return <ReferenceLink name={name} href={ecsRoutes.cluster(name, tab)} missing={missing} />;
}
