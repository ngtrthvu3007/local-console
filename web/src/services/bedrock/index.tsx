import { IconBrain } from "@tabler/icons-react";
import type { ServiceDefinition } from "../../registry.ts";
import { lazyPage } from "@shared/lazyPage.ts";
import { BEDROCK_PATH, BEDROCK_SERVICE_ID } from "@shared/constants.ts";
import { BEDROCK_TITLE } from "./routes.ts";

export const bedrockService: ServiceDefinition = {
  id: BEDROCK_SERVICE_ID,
  name: "Bedrock",
  fullName: BEDROCK_TITLE,
  description: "Amazon Bedrock Converse with stub answers: connect your app and Lambda functions",
  icon: IconBrain,
  category: "ai",
  group: "ai",
  flociKeys: [],
  navigation: [{ text: "Bedrock", href: BEDROCK_PATH }],
  routes: [{ index: true, ...lazyPage(() => import("./pages/BedrockPage.tsx"), "BedrockPage") }],
};
