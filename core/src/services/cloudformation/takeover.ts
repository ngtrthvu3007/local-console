import { isQueueMissing } from "#services/sqs/index.ts";
import { isTopicMissing } from "#services/sns/index.ts";
import { existsUnlessMissing, isNotFoundError } from "#shared/aws/errors.ts";
import { NAME_PROPERTIES, templateResourceNames, type NamedResourceType } from "./templateNames.ts";

type Find = (name: string) => Promise<unknown>;

/** Facades the check reads: each getter resolves when the resource exists and rejects with the service's own error. */
export interface TakeoverServices {
  sqs: { getQueue: Find };
  sns: { getTopic: Find };
  lambda: { getFunction: Find };
  dynamodb: { getTable: Find };
}

const ARN_OR_URL_SEPARATOR = /[:/]/;

type Lookup = {
  find: (services: TakeoverServices, name: string) => Promise<unknown>;
  isMissing: (error: unknown) => boolean;
};

/** A not-found error means the name is free; any other error stops the deploy. */
const LOOKUPS = {
  "AWS::SQS::Queue": { find: ({ sqs }, name) => sqs.getQueue(name), isMissing: isQueueMissing },
  "AWS::SNS::Topic": { find: ({ sns }, name) => sns.getTopic(name), isMissing: isTopicMissing },
  "AWS::Lambda::Function": {
    find: ({ lambda }, name) => lambda.getFunction(name),
    isMissing: isNotFoundError,
  },
  "AWS::DynamoDB::Table": {
    find: ({ dynamodb }, name) => dynamodb.getTable(name),
    isMissing: isNotFoundError,
  },
} as const satisfies Record<NamedResourceType, Lookup>;

export interface OwnResource {
  type: string;
  id: string;
}

export const takeoverMessage = (type: NamedResourceType, name: string, property: string) =>
  `${type} ${name} already exists outside this stack. Floci would take it over and delete it, with its data, if the stack fails or is deleted. Use another ${property}, or delete it first.`;

export const unreadResourcesMessage = (stack: string, reason: string) =>
  `Couldn't read the resources of stack ${stack} to check the template: ${reason}.`;

/** Fails closed: when the stack's own resources cannot be read, the template is not deployed. */
export async function readOwnResources(
  stack: string,
  list: () => Promise<readonly { ResourceType?: string; PhysicalResourceId?: string }[]>,
): Promise<OwnResource[]> {
  try {
    const resources = await list();
    return resources.map(({ ResourceType = "", PhysicalResourceId = "" }) => ({
      type: ResourceType,
      id: PhysicalResourceId,
    }));
  } catch (error) {
    throw new Error(
      unreadResourcesMessage(stack, error instanceof Error ? error.message : String(error)),
    );
  }
}

/** Floci takes over an existing resource a template names, then deletes it with its data if the stack fails or is deleted. */
export async function refuseTakeover(
  services: TakeoverServices,
  template: string,
  context: { stackName: string; region: string },
  ownResources: readonly OwnResource[],
): Promise<void> {
  const isOwn = (type: string, name: string) =>
    ownResources.some(
      (own) => own.type === type && own.id.split(ARN_OR_URL_SEPARATOR).at(-1) === name,
    );

  for (const { type, name } of templateResourceNames(template, context)) {
    if (isOwn(type, name)) continue;
    const { find, isMissing } = LOOKUPS[type];
    if (await existsUnlessMissing(() => find(services, name), isMissing))
      throw new Error(takeoverMessage(type, name, NAME_PROPERTIES[type]));
  }
}
