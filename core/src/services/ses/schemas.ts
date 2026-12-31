import { z } from "zod";
import { enumOfKeys, jsonObjectText, nameText } from "#shared/validation/schemas.ts";
import {
  CONFIGURATION_SET_NAME_MAX_LENGTH,
  CONFIGURATION_SET_NAME_PATTERN,
  CUSTOM_RECIPIENT,
  DESTINATION_KIND_LABELS,
  EVENT_TYPE_LABELS,
  SCENARIO_LABELS,
  SIMULATOR_HINTS,
} from "./constants.ts";

const INVALID_EMAIL = "Enter a valid email address.";

export const emailAddress = z.string().trim().pipe(z.email(INVALID_EMAIL));

export const addEmailSchema = z.object({ email: emailAddress });

export type AddEmailForm = z.infer<typeof addEmailSchema>;

const nameSchema = (label: string) =>
  nameText(
    `a ${label} name`,
    CONFIGURATION_SET_NAME_MAX_LENGTH,
    CONFIGURATION_SET_NAME_PATTERN,
    "Use only letters, numbers, hyphens (-) and underscores (_).",
  );

export const createConfigurationSetSchema = z.object({ name: nameSchema("configuration set") });

export const addDestinationSchema = z.object({
  name: nameSchema("destination"),
  eventTypes: z
    .array(enumOfKeys(EVENT_TYPE_LABELS))
    .min(1, "Choose at least one event type.")
    .describe('Events to send, e.g. ["SEND","BOUNCE"]'),
  kind: enumOfKeys(DESTINATION_KIND_LABELS),
  arn: z.string().min(1, "Choose a resource.").describe("ARN of the SNS topic or event bus"),
  enabled: z.boolean(),
});

// Form initial values; MCP uses them as defaults for fields the agent omits
export const ADD_DESTINATION_DEFAULTS = {
  kind: "sns",
  enabled: true,
} satisfies Pick<z.input<typeof addDestinationSchema>, "kind" | "enabled">;

export const setConfigurationSetSchema = z.object({ configurationSet: z.string() });

export const templateSchema = z
  .object({
    name: nameSchema("template"),
    subject: z.string().refine((subject) => subject.trim(), "Enter a subject."),
    html: z.string(),
    text: z.string(),
  })
  .refine(({ html, text }) => html || text, { path: ["html"], error: "Enter HTML or text." });

export type TemplateForm = z.infer<typeof templateSchema>;

export const templateDataSchema = jsonObjectText.min(
  1,
  "Enter a JSON object. Use {} when the template has no variables.",
);

export const testTemplateSchema = z.object({ data: templateDataSchema });

export const testEmailSchema = z
  .object({
    from: emailAddress,
    scenario: enumOfKeys(SCENARIO_LABELS),
    to: z.string().trim(),
    configurationSet: z.string(),
    subject: z.string(),
    body: z.string(),
  })
  .refine(
    ({ scenario, to }) => scenario !== CUSTOM_RECIPIENT || emailAddress.safeParse(to).success,
    { path: ["to"], error: INVALID_EMAIL },
  );

export type TestEmailForm = z.infer<typeof testEmailSchema>;

export const recipientOf = ({ scenario, to }: Pick<TestEmailForm, "scenario" | "to">) =>
  scenario === CUSTOM_RECIPIENT ? to : SIMULATOR_HINTS[scenario].address;
