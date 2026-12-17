import type { StackEvent, StackResourceSummary } from "@aws-sdk/client-cloudformation";
import { z } from "zod";
import {
  childStackOf,
  CLOUDFORMATION_SERVICE_ID,
  cloudformationRoutes,
  DELETE_FAILED_HINT,
  DELETE_FAILED_STATUS,
  deleteFailures,
  DEPLOY_WAIT_MAX_POLLS,
  EDIT_TEMPLATE_NOTE,
  isFailed,
  isNoUpdatesError,
  isStackMissing,
  latestReasons,
  needsTls,
  NO_CHANGES_NOTICE,
  ownersOf,
  resourceHref,
  STACK_POLL_INTERVAL_MS,
  STARTER_TEMPLATE,
  stackTemplateSchema,
  statusGroup,
  stubbedResources,
  TLS_HINT,
} from "@localconsole/core/cloudformation";
import {
  existsUnlessMissing,
  MILLISECONDS_PER_SECOND,
  undefinedWhenMissing,
} from "@localconsole/core/shared";
import { GET_METHOD, LIST_METHOD, MCP_MAX_TEXT_CHARS } from "../constants.ts";
import { onlyWith, pageShape, parseForm, required } from "../input.ts";
import { functionNamed, queueNamed, topicNamed } from "../references.ts";
import { ok, page, tooLargeForMcp, truncateText } from "../result.ts";
import type { Services } from "../services.ts";
import { defineTool, DESTROYS, READ_ONLY, type ToolContext, type ToolGroup } from "../tool.ts";

const EVENTS_METHOD = "events";
const RESOURCES_METHOD = "resources";
const TEMPLATE_METHOD = "template";
const OWNER_METHOD = "owner";
const STACK_METHODS: readonly string[] = [
  GET_METHOD,
  EVENTS_METHOD,
  RESOURCES_METHOD,
  TEMPLATE_METHOD,
];
const TEMPLATE_LABEL = "Template";
const TEMPLATE_NEEDED = (name: string) =>
  `Send template to update stack ${name}: an existing stack has no default template.`;

const stackName = z.string().trim().min(1, "Enter a stack name.").describe("Stack name, like app.");

const stackUrl = ({ consoleUrl }: ToolContext, name: string) =>
  consoleUrl(cloudformationRoutes.stack(name));

const textOrTooLarge = (text: string, consoleUrl: string) => {
  if (text.length > MCP_MAX_TEXT_CHARS) throw tooLargeForMcp(TEMPLATE_LABEL, consoleUrl);
  return text;
};

const reasonOf = (reason?: string) => {
  if (reason === undefined) return {};
  const { text, truncated } = truncateText(reason);

  return { reason: text, ...(truncated && { reasonTruncated: truncated }) };
};

const eventRow = (stack: string) => (event: StackEvent) => {
  const child = childStackOf(event, stack);

  return {
    timestamp: event.Timestamp,
    logicalId: event.LogicalResourceId,
    type: event.ResourceType,
    status: event.ResourceStatus,
    ...reasonOf(event.ResourceStatusReason),
    ...(child && { childStack: child }),
    ...(needsTls(event.ResourceStatusReason) && { hint: TLS_HINT }),
  };
};

const resourceRow =
  (context: ToolContext, stubbed: ReadonlySet<string | undefined>) =>
  (resource: StackResourceSummary) => {
    const href =
      resource.ResourceType && resource.PhysicalResourceId
        ? resourceHref(resource.ResourceType, resource.PhysicalResourceId)
        : undefined;

    return {
      logicalId: resource.LogicalResourceId,
      type: resource.ResourceType,
      physicalId: resource.PhysicalResourceId,
      status: resource.ResourceStatus,
      ...(stubbed.has(resource.LogicalResourceId) && { stubbed: true }),
      ...(href && { consoleUrl: context.consoleUrl(href) }),
    };
  };

const readStack = defineTool({
  name: "cloudformation_read_stack",
  description:
    "Reads CloudFormation stacks, also those made by cdk deploy or sam deploy. method list: stacks with status; get: outputs, the resources Floci stubbed (created nothing for them) and, when deleting failed, why; events: newest first, failuresOnly keeps failed ones (childStack names a nested stack to read next); resources: physical IDs with a console link; template: the deployed template; owner: the stack that made the resource with this physical ID (queue URL or name, function name…). Changing or deleting a stack's resource by hand leaves the stack out of step and can make its deletion fail: change the template and deploy again.",
  inputSchema: z
    .strictObject({
      method: z.enum([
        LIST_METHOD,
        GET_METHOD,
        EVENTS_METHOD,
        RESOURCES_METHOD,
        TEMPLATE_METHOD,
        OWNER_METHOD,
      ]),
      stack: stackName.optional().describe("Required except for list and owner."),
      failuresOnly: z.boolean().default(false).describe("events: keep only failed events."),
      physicalId: z
        .string()
        .trim()
        .min(1)
        .optional()
        .describe("owner: physical ID, like a queue URL or bucket name."),
      ...pageShape,
    })
    .superRefine(({ method, stack, physicalId }, context) => {
      if (STACK_METHODS.includes(method) && !stack)
        context.addIssue({
          code: "custom",
          path: ["stack"],
          message: `Enter stack for method "${method}".`,
        });
      if (method === OWNER_METHOD && !physicalId)
        context.addIssue({
          code: "custom",
          path: ["physicalId"],
          message: `Enter physicalId for method "${method}".`,
        });
    })
    .superRefine(onlyWith("method", { failuresOnly: [EVENTS_METHOD], physicalId: [OWNER_METHOD] })),
  annotations: READ_ONLY,
  handler: async ({ method, stack, failuresOnly, physicalId, limit, nextToken }, context) => {
    const { cloudformation } = context.services;
    const listUrl = context.consoleUrl(cloudformationRoutes.stacks);

    if (method === LIST_METHOD) {
      const { items, ...rest } = page(await cloudformation.listStacks(), limit, nextToken);

      return ok(
        {
          ...rest,
          items: items.map((item) => ({
            name: item.StackName,
            status: item.StackStatus,
            createdAt: item.CreationTime,
            updatedAt: item.LastUpdatedTime,
          })),
        },
        listUrl,
      );
    }

    if (method === OWNER_METHOD) {
      const owners = ownersOf(
        await cloudformation.listStacksWithResources(),
        required(physicalId, "physicalId"),
      );

      return ok(
        {
          items: owners.map((owner) => ({ ...owner, consoleUrl: stackUrl(context, owner.stack) })),
        },
        listUrl,
      );
    }

    const name = required(stack, "stack");
    const url = stackUrl(context, name);

    if (method === TEMPLATE_METHOD)
      return ok({ template: textOrTooLarge(await cloudformation.getTemplate(name), url) }, url);

    if (method === EVENTS_METHOD) {
      const events = await cloudformation.listEvents(name);
      const shown = failuresOnly
        ? events.filter((event) => isFailed(event.ResourceStatus))
        : events;

      return ok(page(shown.map(eventRow(name)), limit, nextToken), url);
    }

    const [resources, events] = await Promise.all([
      cloudformation.listResources(name),
      cloudformation.listEvents(name),
    ]);
    const stubbed = stubbedResources(resources, latestReasons(events));

    if (method === RESOURCES_METHOD) {
      const stubbedIds = new Set(stubbed.map((resource) => resource.LogicalResourceId));

      return ok(page(resources.map(resourceRow(context, stubbedIds)), limit, nextToken), url);
    }

    const [details, description] = await Promise.all([
      cloudformation.getStack(name),
      cloudformation.getStackDescription(name),
    ]);
    const failures =
      details.StackStatus === DELETE_FAILED_STATUS ? deleteFailures(resources, events) : [];

    return ok(
      {
        name,
        status: details.StackStatus,
        ...reasonOf(details.StackStatusReason),
        description,
        createdAt: details.CreationTime,
        updatedAt: details.LastUpdatedTime,
        outputs: (details.Outputs ?? []).map((output) => ({
          key: output.OutputKey,
          value: output.OutputValue,
          description: output.Description,
        })),
        stubbed: stubbed.map((resource) => ({
          logicalId: resource.LogicalResourceId,
          type: resource.ResourceType,
        })),
        ...(failures.length > 0 && {
          deleteFailures: failures.map((failure) => ({
            logicalId: failure.LogicalResourceId,
            type: failure.ResourceType,
            physicalId: failure.PhysicalResourceId,
            reason: failure.reason,
          })),
          hint: DELETE_FAILED_HINT,
        }),
      },
      url,
    );
  },
});

const failureLine = (failure: {
  LogicalResourceId?: string;
  ResourceType?: string;
  reason?: string;
}) =>
  `${failure.LogicalResourceId} (${failure.ResourceType})${failure.reason ? `: ${failure.reason}` : ""}`;

const DEPLOY_WAIT_SECONDS =
  (DEPLOY_WAIT_MAX_POLLS * STACK_POLL_INTERVAL_MS) / MILLISECONDS_PER_SECOND;

/** Floci takes these over when the name exists, then deletes them with their data if the stack fails or is deleted. */
const TAKEN_OVER_TYPES = [
  { type: "AWS::SQS::Queue", property: "QueueName", find: queueNamed },
  { type: "AWS::SNS::Topic", property: "TopicName", find: topicNamed },
  { type: "AWS::Lambda::Function", property: "FunctionName", find: functionNamed },
  {
    type: "AWS::DynamoDB::Table",
    property: "TableName",
    find: ({ dynamodb }: Services, name: string) => dynamodb.getTable(name),
  },
];

/**
 * shortcut: reads only literal names, after their Type, because no YAML parser is installed. A name built
 * with Ref or Sub is missed; upgrade by parsing the template.
 */
function literalNames(template: string, type: string, property: string) {
  const name = new RegExp(
    `${type}(?![\\w:])(?:(?!AWS::)[^])*?\\b${property}["']?\\s*:\\s*["']?([\\w.-]+)`,
    "g",
  );
  return [...template.matchAll(name)].map(([, found = ""]) => found);
}

async function refuseTakeover(services: Services, template: string, ownIds: readonly string[]) {
  const isOwn = (name: string) => ownIds.some((id) => id.split(/[:/]/).at(-1) === name);

  for (const { type, property, find } of TAKEN_OVER_TYPES) {
    for (const name of literalNames(template, type, property)) {
      const exists = !isOwn(name) && (await find(services, name).then(Boolean, () => false));
      if (exists)
        throw new Error(
          `${type} ${name} already exists outside this stack. Floci would take it over and delete it, with its data, if the stack fails or is deleted. Use another ${property}, or delete it first.`,
        );
    }
  }
}

const deployStack = defineTool({
  name: "cloudformation_deploy_stack",
  description: `Creates a stack, or updates it from a whole new template (YAML or JSON). Resources left out of the template are deleted; warning says when one could not be. A queue, topic, table or function that already exists outside the stack is refused: Floci would take it over. A new stack without template gets a sample SQS queue. Templates up to ${MCP_MAX_TEXT_CHARS} characters; deploy bigger apps with cdk deploy or sam deploy. Parameters can't be passed: a template whose parameters lack defaults fails. Stacks made by CDK can't be updated here. ${EDIT_TEMPLATE_NOTE} Waits up to ${DEPLOY_WAIT_SECONDS} seconds and fails with the broken resources when the stack rolls back; a status still IN_PROGRESS needs cloudformation_read_stack method get until it settles. Check stubbed there for types Floci doesn't create.`,
  inputSchema: z.strictObject({
    stack: stackName,
    template: z
      .string()
      .optional()
      .describe("Whole template, YAML or JSON. Required to update an existing stack."),
  }),
  annotations: DESTROYS,
  handler: async ({ stack: name, template }, context) => {
    const { cloudformation } = context.services;
    const url = stackUrl(context, name);
    if (template !== undefined) textOrTooLarge(template, url);

    const existing = await undefinedWhenMissing(
      () => cloudformation.getStack(name),
      isStackMissing,
    );
    const editing = existing !== undefined;
    if (editing) {
      if (template === undefined) throw new Error(TEMPLATE_NEEDED(name));
      const lock = await cloudformation.editLock(name);
      if (lock) throw new Error(lock);
    }

    const eventsBefore = editing ? await cloudformation.listEvents(name) : [];
    const ownResources = editing ? await cloudformation.listResources(name) : [];
    await refuseTakeover(
      context.services,
      template ?? "",
      ownResources.map(({ PhysicalResourceId = "" }) => PhysicalResourceId),
    );
    const values = parseForm(
      stackTemplateSchema(editing),
      { name, template: template ?? STARTER_TEMPLATE },
      { name: "stack" },
    );
    const changed = await cloudformation.deployStack(values, editing).then(
      () => true,
      (error) => {
        if (isNoUpdatesError(error)) return false;
        throw error;
      },
    );
    const { StackStatus, StackStatusReason } = await cloudformation.waitForStack(name);
    if (changed && statusGroup(StackStatus) === "error") {
      const known = new Set(eventsBefore.map((event) => event.EventId));
      const failures = (await cloudformation.listEvents(name)).filter(
        (event) => !known.has(event.EventId) && isFailed(event.ResourceStatus),
      );
      const ended = `Stack ${name} ended ${StackStatus}.${editing ? "" : " Delete it before deploying again."}`;
      throw new Error(
        [
          ended,
          ...failures.map((event) => failureLine({ ...event, reason: event.ResourceStatusReason })),
        ].join("\n"),
      );
    }

    return ok(
      {
        stack: name,
        created: !editing,
        changed,
        status: StackStatus,
        ...(!changed && { notice: NO_CHANGES_NOTICE }),
        ...(changed && StackStatusReason && { warning: StackStatusReason }),
      },
      url,
    );
  },
});

const deleteStack = defineTool({
  name: "cloudformation_delete_stack",
  description:
    "Deletes a stack with its resources and waits until it is gone (up to a minute). If Floci can't delete some, the stack ends DELETE_FAILED and the error says which and why.",
  inputSchema: z.strictObject({ stack: stackName }),
  annotations: DESTROYS,
  handler: async ({ stack: name }, context) => {
    const { cloudformation } = context.services;
    if (!(await existsUnlessMissing(() => cloudformation.getStack(name), isStackMissing)))
      throw new Error(`Stack ${name} not found.`);
    try {
      await cloudformation.deleteStack(name);
    } catch (error) {
      const [resources, events] = await Promise.all([
        cloudformation.listResources(name),
        cloudformation.listEvents(name),
      ]).catch(() => {
        throw error;
      });
      const failures = deleteFailures(resources, events).map(failureLine);
      if (!failures.length) throw error;
      throw new Error([DELETE_FAILED_HINT, ...failures].join("\n"), { cause: error });
    }

    return ok({ deleted: name }, context.consoleUrl(cloudformationRoutes.stacks));
  },
});

export const CLOUDFORMATION_TOOLS: ToolGroup = {
  id: CLOUDFORMATION_SERVICE_ID,
  tools: [readStack, deployStack, deleteStack],
};
