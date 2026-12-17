import { queueNameOfUrl } from "#services/sqs/queues.ts";

interface StackResourceRef {
  type: string;
  physicalId: string;
  logicalId: string;
}

export interface StackWithResources {
  name: string;
  resources: readonly StackResourceRef[];
}

const SQS_QUEUE_TYPE = "AWS::SQS::Queue";
const KEY_SEPARATOR = "|";

// SQS physical ID is the queue URL; the queue page uses the name
export const indexKey = (type: string, physicalId: string) =>
  [type, type === SQS_QUEUE_TYPE ? queueNameOfUrl(physicalId) : physicalId].join(KEY_SEPARATOR);

export function buildResourceIndex(stacks: readonly StackWithResources[]): Map<string, string> {
  const index = new Map<string, string>();
  const entries = stacks.flatMap((stack) =>
    stack.resources.map(
      ({ type, physicalId }) => [indexKey(type, physicalId), stack.name] as const,
    ),
  );

  for (const [key, stackName] of entries) if (!index.has(key)) index.set(key, stackName);

  return index;
}

const matchesPhysicalId = ({ type, physicalId }: StackResourceRef, wanted: string) =>
  physicalId === wanted || (type === SQS_QUEUE_TYPE && queueNameOfUrl(physicalId) === wanted);

export const ownersOf = (stacks: readonly StackWithResources[], physicalId: string) =>
  stacks.flatMap((stack) =>
    stack.resources
      .filter((resource) => matchesPhysicalId(resource, physicalId))
      .map(({ type, logicalId }) => ({ stack: stack.name, logicalId, type })),
  );
