import { fillPath, servicePath } from "#shared/utils/paths.ts";

export const EC2_SERVICE_ID = "ec2";

export const INSTANCE_TABS = { details: "details", userData: "user-data" } as const;

export const EC2_ROUTE_PATTERNS = {
  instances: "instances",
  launchInstance: "instances/launch",
  instance: "instances/:instanceId",
} as const;

const fullPath = servicePath(EC2_SERVICE_ID);

export const ec2Routes = {
  instances: fullPath(EC2_ROUTE_PATTERNS.instances),
  launchInstance: fullPath(EC2_ROUTE_PATTERNS.launchInstance),
  instance: (instanceId: string) => fillPath(fullPath(EC2_ROUTE_PATTERNS.instance), { instanceId }),
};
