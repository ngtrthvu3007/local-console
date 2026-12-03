import {
  CreateFunctionCommand,
  type LambdaClient,
  Runtime,
  waitUntilFunctionActiveV2,
} from "@aws-sdk/client-lambda";
import {
  CreateQueueCommand,
  type CreateQueueCommandInput,
  GetQueueAttributesCommand,
  type SQSClient,
} from "@aws-sdk/client-sqs";
import { strToU8, zipSync } from "fflate";

// Console under test; change the port with LOCAL_CONSOLE_URL
export const CONSOLE_URL = process.env.LOCAL_CONSOLE_URL ?? "http://localhost:3701";
export const AWS_PROXY_URL = `${CONSOLE_URL}/aws`;

// Floci accepts any credentials, like the console's AWS_TEST_CREDENTIALS
export const TEST_CREDENTIALS = { accessKeyId: "test", secretAccessKey: "test" };
export const ACCOUNT_ID = "000000000000";

// Floci's SES mailbox: its own endpoint, not in the SDK
const MAILBOX_URL = `${AWS_PROXY_URL}/_aws/ses`;

export interface Mail {
  Id: string;
  Source?: string;
  Region?: string;
  Subject?: string;
  Destination?: { ToAddresses?: string[] };
}

export const mailbox = async (): Promise<Mail[]> =>
  (await (await fetch(MAILBOX_URL)).json()).messages ?? [];

export const deleteMail = (id: string) =>
  fetch(`${MAILBOX_URL}?id=${encodeURIComponent(id)}`, { method: "DELETE" });

// Delete by id only, and only the calling test's mail
export async function deleteMails(match: (mail: Mail) => boolean) {
  for (const mail of (await mailbox()).filter(match)) await deleteMail(mail.Id);
}

// Every resource tests create has this prefix, for cleanup and to avoid touching other data
export const uniqueName = (kind: string) =>
  `lc-it-${kind}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export interface ConsoleConfig {
  region: string;
  flociPublicUrl: string;
  flociInternalUrl: string;
}

export async function consoleConfig(): Promise<ConsoleConfig> {
  return (await fetch(`${CONSOLE_URL}/api/config`)).json() as Promise<ConsoleConfig>;
}

// SDK clients go through the console's /aws proxy, the same path the browser uses
export const viaConsole = (region: string) => ({
  region,
  endpoint: AWS_PROXY_URL,
  credentials: TEST_CREDENTIALS,
});

export async function waitFor<T>(
  description: string,
  check: () => Promise<T | undefined>,
  { timeoutMs = 120_000, intervalMs = 1_000 } = {},
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;

  while (Date.now() < deadline) {
    try {
      const result = await check();
      if (result !== undefined) return result;
    } catch (error) {
      lastError = error;
    }

    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }

  throw new Error(`Timed out waiting for ${description}${lastError ? `: ${lastError}` : ""}`);
}

const FUNCTION_ROLE = "lc-it-lambda";
const FUNCTION_FILE = "index.mjs";
const FUNCTION_HANDLER = "index.handler";
const FUNCTION_ACTIVE_TIMEOUT_SECONDS = 120;

// Lambda defaults to 3 seconds: not enough for functions that call the SDK or cold-start in a new container
export const FUNCTION_TIMEOUT_SECONDS = 30;

interface TestFunctionInput {
  name: string;
  source: string;
  // IAM role name, not ARN
  role?: string;
  runtime?: Runtime;
  file?: string;
  timeout?: number;
}

export async function createTestFunction(
  lambda: LambdaClient,
  {
    name,
    source,
    role = FUNCTION_ROLE,
    runtime = Runtime.nodejs22x,
    file = FUNCTION_FILE,
    timeout,
  }: TestFunctionInput,
) {
  const { FunctionArn = "" } = await lambda.send(
    new CreateFunctionCommand({
      FunctionName: name,
      Runtime: runtime,
      Handler: FUNCTION_HANDLER,
      Role: `arn:aws:iam::${ACCOUNT_ID}:role/${role}`,
      Code: { ZipFile: zipSync({ [file]: strToU8(source) }) },
      Timeout: timeout,
    }),
  );

  await waitUntilFunctionActiveV2(
    { client: lambda, maxWaitTime: FUNCTION_ACTIVE_TIMEOUT_SECONDS },
    { FunctionName: name },
  );
  return { name, arn: FunctionArn };
}

export async function createTestQueue(
  sqs: SQSClient,
  name: string,
  attributes?: CreateQueueCommandInput["Attributes"],
) {
  const { QueueUrl = "" } = await sqs.send(
    new CreateQueueCommand({ QueueName: name, Attributes: attributes }),
  );
  const { Attributes } = await sqs.send(
    new GetQueueAttributesCommand({ QueueUrl, AttributeNames: ["QueueArn"] }),
  );
  return { url: QueueUrl, arn: Attributes?.QueueArn ?? "" };
}

export async function consoleApi(
  method: string,
  path: string,
  { body, headers }: { body?: unknown; headers?: Record<string, string> } = {},
) {
  const response = await fetch(`${CONSOLE_URL}${path}`, {
    method,
    headers: { "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : undefined };
}

// Rotation Lambda per the AWS template: createSecret writes AWSPENDING, finishSecret promotes it to AWSCURRENT
export const ROTATION_LAMBDA_SOURCE = `
import {
  SecretsManagerClient, PutSecretValueCommand, DescribeSecretCommand, UpdateSecretVersionStageCommand,
} from "@aws-sdk/client-secrets-manager";
const client = new SecretsManagerClient({});
export const handler = async ({ SecretId, ClientRequestToken, Step }) => {
  if (Step === "createSecret") {
    await client.send(new PutSecretValueCommand({
      SecretId, ClientRequestToken, SecretString: "rotated-" + Date.now(), VersionStages: ["AWSPENDING"],
    }));
  }
  if (Step === "finishSecret") {
    const { VersionIdsToStages = {} } = await client.send(new DescribeSecretCommand({ SecretId }));
    const current = Object.keys(VersionIdsToStages).find((id) => VersionIdsToStages[id].includes("AWSCURRENT"));
    if (current !== ClientRequestToken) {
      await client.send(new UpdateSecretVersionStageCommand({
        SecretId, VersionStage: "AWSCURRENT", MoveToVersionId: ClientRequestToken, RemoveFromVersionId: current,
      }));
    }
  }
};
`;
