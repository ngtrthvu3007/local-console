import type { IdentityInfo as IdentityInfoSummary } from "@aws-sdk/client-sesv2";
import { z } from "zod";
import {
  ADD_DESTINATION_DEFAULTS,
  addDestinationSchema,
  addEmailSchema,
  createConfigurationSetSchema,
  type Email,
  matchesSearch,
  needsMimeFields,
  SEARCH_PARAMS,
  SES_SERVICE_ID,
  sesRoutes,
  type SesService,
  setConfigurationSetSchema,
  withMimeFields,
} from "@localconsole/core/ses";
import { withQuery } from "@localconsole/core/shared";
import { APP_DATA_WARNING, GET_METHOD, LIST_METHOD } from "../constants.ts";
import {
  onlyWith,
  pageShape,
  renamedFormInput,
  required,
  requiredUnlessList,
  withAliases,
  withoutEmpty,
} from "../input.ts";
import { toArn } from "../references.ts";
import { bulkResult, ok, page, truncateText } from "../result.ts";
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
const configurationSetName = z.string().trim().min(1, "Enter a configuration set name.");

const emailUrl = ({ consoleUrl }: ToolContext, id?: string) =>
  consoleUrl(withQuery(sesRoutes.mailbox, { [SEARCH_PARAMS.email]: id }));
const templateUrl = ({ consoleUrl }: ToolContext, name?: string) =>
  consoleUrl(withQuery(sesRoutes.templates, { [SEARCH_PARAMS.template]: name }));
const setUrl = ({ consoleUrl }: ToolContext, name?: string) =>
  consoleUrl(name ? sesRoutes.configurationSetPage(name) : sesRoutes.configurationSets);

const shortText = (text: string) => {
  const short = truncateText(text);
  return { text: short.text, ...(short.truncated && { truncated: true }) };
};

// Like the UI's useMimeFields: SendRawEmail mail only has subject / recipients after parsing the MIME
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
    // Blocked mail has no content; the UI also shows only the reason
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

const readTemplate = defineTool({
  name: "ses_read_template",
  description: `Reads SES email templates. method list: every template; get: subject, HTML and text of one template. ${APP_DATA_WARNING}`,
  inputSchema: withAliases(
    z
      .strictObject({
        method: readMethod,
        template: z.string().trim().optional().describe("Template name. Required for get."),
        ...pageShape,
      })
      .superRefine(requiredUnlessList("template")),
    { name: "template" },
  ),
  annotations: READ_ONLY,
  handler: async ({ method, template: name, limit, nextToken }, context) => {
    const { ses } = context.services;
    if (method === LIST_METHOD)
      return ok(page(await ses.listTemplates(), limit, nextToken), templateUrl(context));

    const { Html, Text, Subject } = await ses.getTemplate(required(name, "template"));
    return ok(
      withoutEmpty({
        name,
        subject: Subject,
        html: Html && shortText(Html),
        text: Text && shortText(Text),
      }),
      templateUrl(context, name),
    );
  },
});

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
      eventDestinations: await ses.listEventDestinations(set),
    });

    if (method === GET_METHOD)
      return ok(await withDestinations(required(name, "configurationSet")), setUrl(context, name));

    const { items, ...rest } = page(await ses.listConfigurationSets(), limit, nextToken);
    return ok({ ...rest, items: await Promise.all(items.map(withDestinations)) }, setUrl(context));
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

const putEventDestination = defineTool({
  name: "ses_put_event_destination",
  description:
    "Creates or replaces an event destination of an SES configuration set: an SNS topic (kind sns) or the default event bus (kind eventbus) that receives the chosen event types. target is its name or ARN. Floci sends Delivery and Bounce events only for mail to success@ and bounce@simulator.amazonses.com.",
  inputSchema: withAliases(
    renamedFormInput(
      addDestinationSchema,
      ADD_DESTINATION_DEFAULTS,
      { configurationSet: configurationSetName },
      {
        name: { to: "eventDestination" },
        arn: {
          to: "target",
          describe:
            "Name or ARN: the SNS topic for kind sns, the event bus (default) for eventbus.",
        },
      },
    ),
    { name: "eventDestination", arn: "target" },
  ),
  annotations: UPDATES,
  handler: async ({ configurationSet, name, ...input }, context) => {
    const { ses } = context.services;
    const existing = await ses.listEventDestinations(configurationSet);
    const arn = await toArn(context.services, input.kind, input.arn);
    const change = { set: configurationSet, name, input: { ...input, arn } };

    if (existing.some((destination) => destination.Name === name))
      await ses.updateEventDestination(change);
    else await ses.addEventDestination(change);

    return ok(
      { name, eventDestinations: await ses.listEventDestinations(configurationSet) },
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
  handler: async ({ configurationSets: sets }, context) =>
    bulkResult(await context.services.ses.deleteConfigurationSets(sets), setUrl(context)),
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
    deleteEmail,
    createIdentity,
    setIdentityConfigurationSet,
    deleteIdentity,
    deleteTemplate,
    createConfigurationSet,
    putEventDestination,
    deleteConfigurationSet,
    deleteEventDestination,
  ],
};
