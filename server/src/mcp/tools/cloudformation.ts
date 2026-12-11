import type { StackEvent, StackResourceSummary } from "@aws-sdk/client-cloudformation";
import { z } from "zod";
import {
  childStackOf,
  CLOUDFORMATION_SERVICE_ID,
  cloudformationRoutes,
  DELETE_FAILED_HINT,
  DELETE_FAILED_STATUS,
  deleteFailures,
  EDIT_TEMPLATE_NOTE,
  isFailed,
  isNoUpdatesError,
  isStackMissing,
  latestReasons,
  needsTls,
  NO_CHANGES_NOTICE,
  ownersOf,
  resourceHref,
  STARTER_TEMPLATE,
  stackTemplateSchema,
  stubbedResources,
  TLS_HINT,
} from "@localconsole/core/cloudformation";
import { LIST_METHOD, MCP_MAX_TEXT_CHARS } from "../constants.ts";
import { pageShape, required } from "../input.ts";
import { ok, page, tooLargeForMcp, truncateText } from "../result.ts";
import { defineTool, DESTROYS, READ_ONLY, type ToolContext, type ToolGroup } from "../tool.ts";

const GET_METHOD = "get";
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
    "Reads CloudFormation stacks, also the ones cdk deploy or sam deploy made. method list: every stack with its status; get: one stack with its outputs, the resources Floci stubbed (created nothing for them) and, when deleting failed, why; events: newest first, failuresOnly keeps the failed ones (childStack names a nested stack to read next); resources: physical IDs with a console link; template: the deployed template as is; owner: which stack made the resource with this physical ID (a queue URL or name, function name, bucket name…). Changing or deleting by hand a resource a stack made leaves the stack out of step and can make its deletion fail: change the template and deploy it again instead.",
  inputSchema: z
    .object({
      method: z.enum([
        LIST_METHOD,
        GET_METHOD,
        EVENTS_METHOD,
        RESOURCES_METHOD,
        TEMPLATE_METHOD,
        OWNER_METHOD,
      ]),
      stack: stackName
        .optional()
        .describe("Stack name. Required for get, events, resources and template."),
      failuresOnly: z.boolean().default(false).describe("events: keep only failed events."),
      physicalId: z
        .string()
        .trim()
        .min(1)
        .optional()
        .describe("owner: physical ID of the resource, like a queue URL or a bucket name."),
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
    }),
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

const deployStack = defineTool({
  name: "cloudformation_deploy_stack",
  description: `Creates a stack, or updates it from a whole new template (YAML or JSON), like Create stack and Edit template in the console. Resources left out of the template are deleted. A new stack without template gets a sample SQS queue. Templates up to ${MCP_MAX_TEXT_CHARS} characters: deploy bigger CDK or SAM apps with cdk deploy or sam deploy and read them here. Parameters can't be passed, so a template whose parameters have no default fails. Stacks made by CDK can't be updated here. ${EDIT_TEMPLATE_NOTE} The stack may still be in progress when this returns: read it with cloudformation_read_stack method get until it settles, and check stubbed for resource types Floci doesn't create.`,
  inputSchema: z.strictObject({
    name: stackName,
    template: z
      .string()
      .optional()
      .describe("Whole template, YAML or JSON. Required to update an existing stack."),
  }),
  annotations: DESTROYS,
  handler: async ({ name, template }, context) => {
    const { cloudformation } = context.services;
    const url = stackUrl(context, name);
    if (template !== undefined) textOrTooLarge(template, url);

    const existing = await cloudformation.getStack(name).catch((error) => {
      if (isStackMissing(error)) return undefined;
      throw error;
    });
    const editing = existing !== undefined;
    if (editing) {
      if (template === undefined) throw new Error(TEMPLATE_NEEDED(name));
      const lock = await cloudformation.editLock(name);
      if (lock) throw new Error(lock);
    }

    const values = stackTemplateSchema(editing).parse({
      name,
      template: template ?? STARTER_TEMPLATE,
    });
    const changed = await cloudformation.deployStack(values, editing).then(
      () => true,
      (error) => {
        if (isNoUpdatesError(error)) return false;
        throw error;
      },
    );
    const { StackStatus } = await cloudformation.getStack(name);

    return ok(
      {
        name,
        created: !editing,
        changed,
        status: StackStatus,
        ...(!changed && { notice: NO_CHANGES_NOTICE }),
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

const deleteStack = defineTool({
  name: "cloudformation_delete_stack",
  description:
    "Deletes a stack with the resources it made, like Delete in the console, and waits until it is gone (up to a minute). If Floci can't delete some resources the stack ends DELETE_FAILED and the error says which and why.",
  inputSchema: z.strictObject({ name: stackName }),
  annotations: DESTROYS,
  handler: async ({ name }, context) => {
    const { cloudformation } = context.services;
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
