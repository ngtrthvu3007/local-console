import { lines } from "@localconsole/core/shared";

export interface CodeSample {
  node: string;
  python: string;
}

// A JSON string is also a valid JS and Python string literal, so resource names are escaped safely
export const literal = (value: string) => JSON.stringify(value);

// SDK v3 and boto3 read AWS_ENDPOINT_URL and AWS_REGION from the env, so samples omit the Floci address
const AWS_ENV_NOTE = [
  "Endpoint, region and credentials come from the environment",
  "(Console Home › Connect your app)",
];

export const NODE_AWS_NOTE = lines(...AWS_ENV_NOTE.map((note) => `// ${note}`));
export const PYTHON_AWS_NOTE = lines(...AWS_ENV_NOTE.map((note) => `# ${note}`));

export const SAMPLE_TEXT = "Hello from my app";

const MESSAGE_GROUP = "default";

// FIFO requires MessageGroupId; without content-based deduplication every send also needs MessageDeduplicationId
export function fifoFields(fifo: boolean, contentBasedDedup: boolean) {
  const dedup = fifo && !contentBasedDedup;
  const group = literal(MESSAGE_GROUP);

  return {
    node: [
      ...(fifo ? [`  MessageGroupId: ${group},`] : []),
      ...(dedup ? ["  MessageDeduplicationId: crypto.randomUUID(),"] : []),
    ],
    python: [
      ...(fifo ? [`    MessageGroupId=${group},`] : []),
      ...(dedup ? ["    MessageDeduplicationId=str(uuid.uuid4()),"] : []),
    ],
    pythonImports: dedup ? ["import uuid"] : [],
  };
}
