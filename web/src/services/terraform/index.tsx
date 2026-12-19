import { Navigate } from "react-router";
import { IconBrandTerraform } from "@tabler/icons-react";
import type { ServiceDefinition } from "../../registry.ts";
import { lazyPage } from "@shared/lazyPage.ts";
import {
  TERRAFORM_ROUTE_PATTERNS,
  TERRAFORM_SERVICE_ID,
  terraformRoutes,
} from "@localconsole/core/terraform";

export const terraformService: ServiceDefinition = {
  id: TERRAFORM_SERVICE_ID,
  name: "Terraform",
  fullName: "Terraform / OpenTofu state",
  description: "State files in S3: resources, outputs and stuck locks",
  icon: IconBrandTerraform,
  category: "management",
  group: "management",
  flociKeys: ["s3"],
  navigation: [{ text: "States", href: terraformRoutes.states }],
  routes: [
    { index: true, element: <Navigate to={terraformRoutes.states} replace /> },
    {
      path: TERRAFORM_ROUTE_PATTERNS.states,
      ...lazyPage(() => import("./pages/StatesPage.tsx"), "StatesPage"),
    },
    {
      path: TERRAFORM_ROUTE_PATTERNS.state,
      ...lazyPage(() => import("./pages/StatePage.tsx"), "StatePage"),
    },
  ],
};
