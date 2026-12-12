import { terraformRoutes } from "@localconsole/core/terraform";

export const statesCrumbs = [
  { text: "Terraform", href: terraformRoutes.states },
  { text: "States", href: terraformRoutes.states },
];

export const stateCrumbs = (bucket: string, key: string) => [
  ...statesCrumbs,
  { text: key, href: terraformRoutes.state(bucket, key) },
];
