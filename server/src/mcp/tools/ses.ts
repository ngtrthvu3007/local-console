import {
  type EventDestination,
  type EventDestinationDefinition,
  EventType,
  type IdentityInfo as IdentityInfoSummary,
} from "@aws-sdk/client-sesv2";
import { z } from "zod";
import {
  ADD_DESTINATION_DEFAULTS,
  addDestinationSchema,
  addEmailSchema,
  createConfigurationSetSchema,
  type Email,
  emailAddress,
  EVENT_TYPE_LABELS,
  EVENTS_NEED_DESTINATION_NOTE,
  matchesSearch,
  needsMimeFields,
  SES_SERVICE_ID,
  SIMULATOR_HINTS,
  sesRoutes,
  type SesService,
  setConfigurationSetSchema,
  TEMPLATE_SYNTAX_LIMIT,
  templateDataSchema,
  templateFormValues,
  templateSchema,
  toDefinition,
  toInput,
  toTemplateContent,
  usesUnsupportedSyntax,
  withMimeFields,
} from "@localconsole/core/ses";
import { enumOfKeys, undefinedWhenMissing } from "@localconsole/core/shared";
import { APP_DATA_WARNING, GET_METHOD, LIST_METHOD, MCP_MAX_TEXT_CHARS } from "../constants.ts";
import {
  jsonInput,
  onlyWith,
  pageShape,
  parseForm,
  renamedFormInput,
  required,
  requiredUnlessList,
  sentFields,
  withAliases,
  withoutEmpty,
  nameOf,
} from "../input.ts";
import { toArn } from "../references.ts";
import type { Services } from "../services.ts";
import { bulkResult, ok, page, tooLargeForMcp, truncateText, withHint } from "../result.ts";
import {
  CREATES,
  defineTool,
  DESTROYS,
  READ_ONLY,
  UPDATES,
  type ToolContext,
  type ToolGroup,
} from "../tool.ts";

const readMethod = z.enum([LIST_METHOD, GET_METHOD]);
const names = (label: string) =>
  z.array(z.string().trim().min(1)).min(1).describe(`${label} names.`);
const configurationSetName = nameOf("configuration set name");

const emailUrl = ({ consoleUrl }: ToolContext, id?: string) =>
  consoleUrl(id ? sesRoutes.email(id) : sesRoutes.mailbox);
const templateUrl = ({ consoleUrl }: ToolContext, name?: string) =>
  consoleUrl(name ? sesRoutes.template(name) : sesRoutes.templates);
const setUrl = ({ consoleUrl }: ToolContext, name?: string) =>
  consoleUrl(name ? sesRoutes.configurationSetPage(name) : sesRoutes.configurationSets);

const shortText = (text: string) => {
  const short = truncateText(text);
  return { text: short.text, ...(short.truncated && { truncated: true }) };
};

// SendRawEmail mail only has subject / recipients after parsing the MIME
const withListFields = async (ses: SesService, email: Email) =>
  needsMimeFields(email) ? withMimeFields(email, await ses.readEmail(email)) : email;

const emailSummary = (email: Email) =>
  withoutEmpty({
    id: email.Id,
    timestamp: email.Timestamp,
    region: email.Region,
    source: email.Source,
    returnPath: email.ReturnPath,
    subject: email.Subject,
    to: email.Destination?.ToAddresses,
    cc: email.Destination?.CcAddresses,
    bcc: email.Destination?.BccAddresses,
    replyTo: email.ReplyToAddresses,
    rejectReason: email.RejectReason,
  });

const readEmail = defineTool({
  name: "ses_read_email",
  description: `Reads the emails apps sent through SES (Floci keeps them). method list: newest first, filtered by search (recipient, sender or subject); get: one email with its HTML, text, headers and attachment names. ${APP_DATA_WARNING}`,
  inputSchema: z
    .strictObject({
      method: readMethod,
      id: z.string().trim().optional().describe("Email id from list. Required for get."),
      search: z.string().default("").describe("Recipient, sender or subject contains this text."),
      ...pageShape,
    })
    .superRefine(requiredUnlessList("id"))
    .superRefine(onlyWith("method", { search: [LIST_METHOD] })),
  annotations: READ_ONLY,
  handler: async ({ method, id, search, limit, nextToken }, context) => {
    const { ses } = context.services;
    const emails = await ses.listEmails();

    if (method === LIST_METHOD) {
      const listed = await Promise.all(emails.map((email) => withListFields(ses, email)));
      const matching = listed.filter((email) => matchesSearch(email, search)).map(emailSummary);
      return ok(page(matching, limit, nextToken), emailUrl(context));
    }

    const email = emails.find((candidate) => candidate.Id === id);
    if (!email) throw new Error(`Email ${id} doesn't exist.`);
    // Blocked mail has no content
    if (email.RejectReason) return ok(emailSummary(email), emailUrl(context, id));
    const { html, text, attachments, ...content } = await ses.readEmail(email);

    return ok(
      withoutEmpty({
        ...content,
        html: html && shortText(html),
        text: text && shortText(text),
        attachments: attachments.map(({ fileName, mimeType }) => ({ fileName, mimeType })),
      }),
      emailUrl(context, id),
    );
  },
});

const readIdentity = defineTool({
  name: "ses_read_identity",
  description:
    "Reads SES verified identities (sender email addresses) with their default configuration set. method list: every identity; get: one identity.",
  inputSchema: withAliases(
    z
      .strictObject({
        method: readMethod,
        identity: z
          .string()
          .trim()
          .optional()
          .describe("Identity (email address). Required for get."),
        ...pageShape,
      })
      .superRefine(requiredUnlessList("identity")),
    { name: "identity" },
  ),
  annotations: READ_ONLY,
  handler: async ({ method, identity: identityName, limit, nextToken }, context) => {
    const { ses } = context.services;
    const url = context.consoleUrl(sesRoutes.identities);
    const identityView = async (item: IdentityInfoSummary) =>
      withoutEmpty({
        identity: item.IdentityName,
        type: item.IdentityType,
        sendingEnabled: item.SendingEnabled,
        verificationStatus: item.VerificationStatus,
        configurationSet: await ses.getIdentityConfigurationSet(item.IdentityName ?? ""),
      });

    if (method === GET_METHOD) {
      const wanted = required(identityName, "identity");
      const identity = (await ses.listIdentities()).find((item) => item.IdentityName === wanted);
      if (!identity) throw new Error(`Identity ${wanted} doesn't exist.`);
      return ok(await identityView(identity), url);
    }

    const { items, ...rest } = page(await ses.listIdentities(), limit, nextToken);
    return ok({ ...rest, items: await Promise.all(items.map(identityView)) }, url);
  },
});

const RENDER_METHOD = "render";
const RENDER_REFUSED_ERROR = "BadRequestException";
const SENDER_REFUSED_ERROR = "MessageRejected";
const SENDER_REFUSED_HINT = "Verify the sender first with ses_create_identity.";
const EMPTY_TEMPLATE_DATA = "{}";
const templateDataInput = jsonInput
  .pipe(templateDataSchema)
  .optional()
  .describe("Values of the template's variables. Default: {}.");

const templateView = (
  name: string,
  { subject, html, text }: Awaited<ReturnType<SesService["renderTemplate"]>>,
) => ({ name, subject, html: html && shortText(html), text: text && shortText(text) });

const readTemplate = defineTool({
  name: "ses_read_template",
  description: `Reads SES email templates. method list: every template; get: subject, HTML and text of one template; render: the same with templateData filled in, nothing is sent. ${APP_DATA_WARNING}`,
  inputSchema: withAliases(
    z
      .strictObject({
        method: z.enum([LIST_METHOD, GET_METHOD, RENDER_METHOD]),
        template: z
          .string()
          .trim()
          .optional()
          .describe("Template name. Required for get and render."),
        templateData: templateDataInput,
        ...pageShape,
      })
      .superRefine(requiredUnlessList("template"))
      .superRefine(onlyWith("method", { templateData: [RENDER_METHOD] })),
    { name: "template" },
  ),
  annotations: READ_ONLY,
  handler: async ({ method, template, templateData, limit, nextToken }, context) => {
    const { ses } = context.services;
    if (method === LIST_METHOD) {
      const { items, ...rest } = page(await ses.listTemplates(), limit, nextToken);
      return ok(
        {
          ...rest,
          items: items.map(({ TemplateName, CreatedTimestamp }) =>
            withoutEmpty({ name: TemplateName, createdAt: CreatedTimestamp }),
          ),
        },
        templateUrl(context),
      );
    }

    const name = required(template, "template");
    const content = await ses.getTemplate(name);
    const url = templateUrl(context, name);
    if (method === GET_METHOD) {
      const { Subject: subject, Html: html, Text: text } = content;
      return ok(withoutEmpty(templateView(name, { subject, html, text })), url);
    }

    const unsupported = usesUnsupportedSyntax(content);
    try {
      const rendered = await ses.renderTemplate(name, templateData ?? EMPTY_TEMPLATE_DATA);
      const limits = unsupported ? [TEMPLATE_SYNTAX_LIMIT] : [];
      return ok(withoutEmpty({ ...templateView(name, rendered), limits }), url);
    } catch (error) {
      if (!unsupported) throw error;
      return withHint(error, RENDER_REFUSED_ERROR, TEMPLATE_SYNTAX_LIMIT);
    }
  },
});

const eventDestinationView = ({
  Name,
  Enabled,
  MatchingEventTypes,
  SnsDestination,
  EventBridgeDestination,
  ...other
}: EventDestination) =>
  withoutEmpty({
    eventDestination: Name,
    enabled: Enabled,
    eventTypes: MatchingEventTypes,
    kind: SnsDestination ? "sns" : EventBridgeDestination && "eventbus",
    target: SnsDestination?.TopicArn ?? EventBridgeDestination?.EventBusArn,
    ...other,
  });

const eventDestinationsOf = async ({ services }: ToolContext, set: string) =>
  (await services.ses.listEventDestinations(set)).map(eventDestinationView);

const readConfigurationSet = defineTool({
  name: "ses_read_configuration_set",
  description:
    "Reads SES configuration sets with their event destinations (SNS topic or event bus). method list: every set; get: one set.",
  inputSchema: withAliases(
    z
      .strictObject({
        method: readMethod,
        configurationSet: z
          .string()
          .trim()
          .optional()
          .describe("Configuration set name. Required for get."),
        ...pageShape,
      })
      .superRefine(requiredUnlessList("configurationSet")),
    { name: "configurationSet" },
  ),
  annotations: READ_ONLY,
  handler: async ({ method, configurationSet: name, limit, nextToken }, context) => {
    const { ses } = context.services;
    const withDestinations = async (set: string) => ({
      name: set,
      eventDestinations: await eventDestinationsOf(context, set),
    });

    if (method === GET_METHOD)
      return ok(await withDestinations(required(name, "configurationSet")), setUrl(context, name));

    const { items, ...rest } = page(await ses.listConfigurationSets(), limit, nextToken);
    return ok({ ...rest, items: await Promise.all(items.map(withDestinations)) }, setUrl(context));
  },
});

const sent = (value: unknown) => value !== undefined;

const sendEmail = defineTool({
  name: "ses_send_email",
  description: `Sends a test email from a verified identity. Floci keeps it in the mailbox (ses_read_email) and delivers nothing. scenario sends to an SES simulator address, for a Delivery, Bounce or Complaint event. ${EVENTS_NEED_DESTINATION_NOTE}`,
  inputSchema: z
    .strictObject({
      from: emailAddress.describe(
        "Sender: a verified identity, or an address of a verified domain.",
      ),
      to: emailAddress.optional().describe("Recipient. Send this or scenario."),
      scenario: enumOfKeys(SIMULATOR_HINTS).optional(),
      subject: z.string().optional(),
      body: z.string().optional().describe("Plain text."),
      template: nameOf("template name")
        .optional()
        .describe("Template name, in place of subject and body."),
      templateData: templateDataInput,
      configurationSet: configurationSetName
        .optional()
        .describe("Default: the identity's configuration set."),
    })
    .refine(({ to, scenario }) => sent(to) !== sent(scenario), "Send either to or scenario.")
    .refine(
      ({ subject, body, template }) =>
        sent(template) ? !sent(subject) && !sent(body) : sent(subject) && sent(body),
      "Send either subject and body, or template.",
    )
    .refine(
      ({ template, templateData }) => sent(template) || !sent(templateData),
      "templateData needs template.",
    ),
  annotations: CREATES,
  handler: async (input, context) => {
    const { from, scenario, subject = "", body = "", template, configurationSet } = input;
    const to = scenario ? SIMULATOR_HINTS[scenario].address : required(input.to, "to");
    const id = await context.services.ses
      .sendEmail({
        from,
        to,
        configurationSet,
        content: template
          ? { template, data: input.templateData ?? EMPTY_TEMPLATE_DATA }
          : { subject, body },
      })
      .catch((error) => withHint(error, SENDER_REFUSED_ERROR, SENDER_REFUSED_HINT));
    return ok({ id, to }, emailUrl(context, id));
  },
});

const ID_OR_ALL = "Send id, or all: true to delete every email of this region.";

const deleteEmail = defineTool({
  name: "ses_delete_email",
  description:
    "Deletes one email from the local SES mailbox, or with all: true every email of this region.",
  inputSchema: z
    .strictObject({
      id: z.string().trim().min(1).optional().describe("Email id from ses_read_email."),
      all: z.boolean().optional().describe("true deletes every email of this region."),
    })
    .refine(({ id, all }) => (id === undefined) === (all === true), ID_OR_ALL),
  annotations: DESTROYS,
  handler: async ({ id }, context) => {
    const { ses } = context.services;
    const inMailbox = (await ses.listEmails()).map((email) => email.Id);
    if (id && !inMailbox.includes(id)) throw new Error(`Email ${id} not found.`);

    return bulkResult(
      await ses.deleteEmails(id ? [id] : inMailbox),
      emailUrl(context),
      id ? { deleted: id } : {},
    );
  },
});

const createIdentity = defineTool({
  name: "ses_create_identity",
  description:
    "Adds a verified email identity to SES so apps can send from it (verified at once on Floci).",
  inputSchema: withAliases(
    renamedFormInput(
      addEmailSchema,
      {},
      {},
      {
        email: { to: "identity", describe: "Email address to verify." },
      },
    ),
    { email: "identity" },
  ),
  annotations: CREATES,
  handler: async ({ email }, context) => {
    await context.services.ses.createIdentity(email);
    return ok({ identity: email }, context.consoleUrl(sesRoutes.identities));
  },
});

const setIdentityConfigurationSet = defineTool({
  name: "ses_set_identity_configuration_set",
  description:
    "Sets the default configuration set of an SES identity, so its emails send events to that set's destinations. Empty configurationSet removes it.",
  inputSchema: setConfigurationSetSchema.extend({ identity: z.string().trim().min(1) }).strict(),
  annotations: UPDATES,
  handler: async ({ identity, configurationSet }, context) => {
    await context.services.ses.setIdentityConfigurationSet({
      identity,
      configurationSet: configurationSet || undefined,
    });
    return ok({ identity, configurationSet }, context.consoleUrl(sesRoutes.identities));
  },
});

const deleteIdentity = defineTool({
  name: "ses_delete_identity",
  description: "Deletes SES identities; apps can no longer send from them.",
  inputSchema: withAliases(z.strictObject({ identities: names("Identity") }), {
    names: "identities",
  }),
  annotations: DESTROYS,
  handler: async ({ identities }, context) =>
    bulkResult(
      await context.services.ses.deleteIdentities(identities),
      context.consoleUrl(sesRoutes.identities),
    ),
});

const TEMPLATE_PARTS = ["html", "text"] as const;
const templatePart = z
  .string()
  .max(MCP_MAX_TEXT_CHARS, `Use at most ${MCP_MAX_TEXT_CHARS} characters, or the console.`)
  .optional();

const putTemplate = defineTool({
  name: "ses_put_template",
  description: `Creates an SES email template, or updates it when it exists: fields not sent stay as they are, and "" clears html or text. A template needs a subject, and html or text. ${TEMPLATE_SYNTAX_LIMIT}`,
  inputSchema: withAliases(
    z.strictObject({
      template: templateSchema.shape.name.describe("Template name."),
      subject: templateSchema.shape.subject.optional(),
      html: templatePart,
      text: templatePart,
    }),
    { name: "template" },
  ),
  annotations: UPDATES,
  handler: async ({ template: name, ...changes }, context) => {
    const { ses } = context.services;
    const existing = await undefinedWhenMissing(() => ses.getTemplate(name));
    const current = templateFormValues(name, existing ?? {});
    const url = templateUrl(context, name);

    // The agent only saw the start of a long part, so replacing it could lose the rest
    const unread = TEMPLATE_PARTS.find(
      (part) => changes[part] !== undefined && current[part].length > MCP_MAX_TEXT_CHARS,
    );
    if (unread) throw tooLargeForMcp(`The current ${unread}`, url);

    // SES replaces the whole template on an update, so the parts not sent have to go along
    const form = parseForm(templateSchema, { ...current, ...changes }, { name: "template" });
    const content = toTemplateContent(form);
    await (existing ? ses.updateTemplate(name, content) : ses.createTemplate(name, content));

    const limits = usesUnsupportedSyntax(content) ? [TEMPLATE_SYNTAX_LIMIT] : [];
    return ok(withoutEmpty({ template: name, created: !existing, limits }), url);
  },
});

const deleteTemplate = defineTool({
  name: "ses_delete_template",
  description: "Deletes SES email templates.",
  inputSchema: withAliases(z.strictObject({ templates: names("Template") }), {
    names: "templates",
  }),
  annotations: DESTROYS,
  handler: async ({ templates }, context) =>
    bulkResult(await context.services.ses.deleteTemplates(templates), templateUrl(context)),
});

const createConfigurationSet = defineTool({
  name: "ses_create_configuration_set",
  description: "Creates an SES configuration set. Add destinations with ses_put_event_destination.",
  inputSchema: withAliases(
    renamedFormInput(
      createConfigurationSetSchema,
      {},
      {},
      {
        name: { to: "configurationSet", describe: "Configuration set name." },
      },
    ),
    { name: "configurationSet" },
  ),
  annotations: CREATES,
  handler: async ({ name }, context) => {
    await context.services.ses.createConfigurationSet(name);
    return ok({ name }, setUrl(context, name));
  },
});

const destinationFields = {
  eventTypes: z
    .array(z.enum(EventType))
    .min(1, "Choose at least one event type.")
    .optional()
    .describe('Events to send, e.g. ["SEND","BOUNCE"]. The list replaces the current one.'),
  kind: addDestinationSchema.shape.kind
    .optional()
    .describe(`Default for a new one: ${ADD_DESTINATION_DEFAULTS.kind}.`),
  target: nameOf("target")
    .optional()
    .describe("Name or ARN: the SNS topic for kind sns, the event bus (default) for eventbus."),
  enabled: z.boolean().optional().describe("Default for a new one: true."),
};

type DestinationChanges = z.output<z.ZodObject<typeof destinationFields>>;

// Update overwrites the whole destination, so keep what wasn't sent, also a target these tools can't set
async function editedDestination(
  services: Services,
  { Name, ...current }: EventDestination,
  { kind, target, eventTypes, enabled }: DestinationChanges,
): Promise<EventDestinationDefinition> {
  const known = toInput({ Name, ...current });
  const changesTarget = kind !== undefined || target !== undefined;
  if (changesTarget && !known)
    throw new Error(
      `${Name} sends to a target these tools can't set, like CloudWatch: only its eventTypes and enabled can change.`,
    );
  if (kind && kind !== known?.kind) required(target, "target");

  const kept = {
    ...current,
    Enabled: enabled ?? current.Enabled,
    MatchingEventTypes: eventTypes ?? current.MatchingEventTypes,
  };
  if (!target || !known) return kept;

  const newKind = kind ?? known.kind;
  return toDefinition({
    kind: newKind,
    arn: await toArn(services, newKind, target),
    eventTypes: kept.MatchingEventTypes ?? [],
    enabled: Boolean(kept.Enabled),
  });
}

const putEventDestination = defineTool({
  name: "ses_put_event_destination",
  description:
    "Creates an event destination of an SES configuration set, or edits it when it exists: fields not sent stay as they are. It sends the chosen event types to an SNS topic (kind sns) or the default event bus (kind eventbus). target is its name or ARN. A new one needs eventTypes and target. Floci sends Delivery and Bounce events only for mail to success@ and bounce@simulator.amazonses.com.",
  inputSchema: withAliases(
    z.strictObject({
      configurationSet: configurationSetName,
      eventDestination: addDestinationSchema.shape.name,
      ...destinationFields,
    }),
    { name: "eventDestination", arn: "target" },
  ),
  annotations: UPDATES,
  handler: async ({ configurationSet, eventDestination: name, ...sent }, context) => {
    const { services } = context;
    const { ses } = services;
    const current = (await ses.listEventDestinations(configurationSet)).find(
      (destination) => destination.Name === name,
    );
    const neverSent = sent.eventTypes?.find(
      (type) => !(type in EVENT_TYPE_LABELS) && !current?.MatchingEventTypes?.includes(type),
    );
    if (neverSent)
      throw new Error(
        `Floci never sends ${neverSent} events: use ${Object.keys(EVENT_TYPE_LABELS).join(", ")}.`,
      );

    if (current)
      await ses.updateEventDestination({
        set: configurationSet,
        name,
        input: await editedDestination(services, current, sent),
      });
    else {
      const { kind, enabled } = { ...ADD_DESTINATION_DEFAULTS, ...sentFields(sent) };
      await ses.addEventDestination({
        set: configurationSet,
        name,
        input: {
          kind,
          enabled,
          eventTypes: required(sent.eventTypes, "eventTypes"),
          arn: await toArn(services, kind, required(sent.target, "target")),
        },
      });
    }

    return ok(
      { name, eventDestinations: await eventDestinationsOf(context, configurationSet) },
      setUrl(context, configurationSet),
    );
  },
});

const deleteConfigurationSet = defineTool({
  name: "ses_delete_configuration_set",
  description: "Deletes SES configuration sets and their event destinations.",
  inputSchema: withAliases(z.strictObject({ configurationSets: names("Configuration set") }), {
    names: "configurationSets",
  }),
  annotations: DESTROYS,
  handler: async ({ configurationSets: sets }, context) => {
    const { ses } = context.services;
    const users = await Promise.all(
      (await ses.listIdentities()).map(async ({ IdentityName = "" }) => ({
        identity: IdentityName,
        set: await ses.getIdentityConfigurationSet(IdentityName),
      })),
    );
    const result = await ses.deleteConfigurationSets(sets);
    const left = new Set(await ses.listConfigurationSets());
    const warnings = users
      .filter(({ set }) => sets.includes(set) && !left.has(set))
      .map(
        ({ identity, set }) =>
          `${identity} still uses ${set}, so its emails fail. Change that with ses_set_identity_configuration_set.`,
      );

    return bulkResult(result, setUrl(context), warnings.length ? { warnings } : {});
  },
});

const deleteEventDestination = defineTool({
  name: "ses_delete_event_destination",
  description: "Deletes one event destination of an SES configuration set.",
  inputSchema: withAliases(
    z.strictObject({
      configurationSet: configurationSetName,
      eventDestination: z.string().trim().min(1),
    }),
    { name: "eventDestination" },
  ),
  annotations: DESTROYS,
  handler: async ({ configurationSet, eventDestination: name }, context) => {
    await context.services.ses.deleteEventDestination(configurationSet, name);
    return ok({ deleted: name }, setUrl(context, configurationSet));
  },
});

export const SES_TOOLS: ToolGroup = {
  id: SES_SERVICE_ID,
  tools: [
    readEmail,
    readIdentity,
    readTemplate,
    readConfigurationSet,
    sendEmail,
    deleteEmail,
    createIdentity,
    setIdentityConfigurationSet,
    deleteIdentity,
    putTemplate,
    deleteTemplate,
    createConfigurationSet,
    putEventDestination,
    deleteConfigurationSet,
    deleteEventDestination,
  ],
};
