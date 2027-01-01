import { IconSparkles } from "@tabler/icons-react";
import type { ServiceDefinition } from "../../registry.ts";
import { lazyPage } from "@shared/lazyPage.ts";
import { AI_OVERVIEW_PATH, AI_SERVICE_ID } from "@shared/constants.ts";
import { AI_TITLE } from "./routes.ts";

export const aiService: ServiceDefinition = {
  id: AI_SERVICE_ID,
  name: "Overview",
  fullName: AI_TITLE,
  description: "Build and test Amazon Bedrock apps without an AWS account",
  icon: IconSparkles,
  category: "ai",
  group: "ai",
  flociKeys: [],
  navigation: [{ text: "Overview", href: AI_OVERVIEW_PATH }],
  routes: [{ index: true, ...lazyPage(() => import("./pages/OverviewPage.tsx"), "OverviewPage") }],
};
