import {
  DeleteParametersCommand,
  DescribeParametersCommand,
  GetParameterCommand,
  PutParameterCommand,
  paginateDescribeParameters,
  paginateGetParameterHistory,
  paginateGetParametersByPath,
  type SSMClient,
} from "@aws-sdk/client-ssm";
import { chunks, collectPages } from "#shared/aws/pagination.ts";
import {
  DELETE_PARAMETERS_BATCH,
  SECURE_STRING,
  type ParameterType,
} from "#services/ssm/constants.ts";

// SSM reports not found as 400 with this error name (isNotFoundError misses it)
const PARAMETER_NOT_FOUND = "ParameterNotFound";

export const isParameterMissing = (error: unknown) =>
  error instanceof Error && error.name === PARAMETER_NOT_FOUND;

export interface ParameterInput {
  name: string;
  description: string;
  type: ParameterType;
  value: string;
  keyId: string;
}

export const listParameters = (ssm: SSMClient) =>
  collectPages(paginateDescribeParameters({ client: ssm }, {}), (page) => page.Parameters);

const describeParameter = async (ssm: SSMClient, name: string) =>
  (
    await ssm.send(
      new DescribeParametersCommand({
        ParameterFilters: [{ Key: "Name", Option: "Equals", Values: [name] }],
      }),
    )
  ).Parameters?.[0];

// The value comes from GetParameter; the description only from DescribeParameters
export async function getParameter(ssm: SSMClient, name: string) {
  const [{ Parameter }, described] = await Promise.all([
    ssm.send(new GetParameterCommand({ Name: name, WithDecryption: true })),
    describeParameter(ssm, name),
  ]);

  return {
    parameter: Parameter ?? {},
    description: described?.Description ?? "",
    keyId: described?.KeyId ?? "",
  };
}

export const getParameterHistory = async (ssm: SSMClient, name: string) =>
  (
    await collectPages(
      paginateGetParameterHistory({ client: ssm }, { Name: name, WithDecryption: true }),
      (page) => page.Parameters,
    )
  ).toSorted((newer, older) => (older.Version ?? 0) - (newer.Version ?? 0));

export const listParametersByPath = (ssm: SSMClient, path: string, recursive: boolean) =>
  collectPages(
    paginateGetParametersByPath(
      { client: ssm },
      { Path: path, Recursive: recursive, WithDecryption: true },
    ),
    (page) => page.Parameters,
  );

/** Floci drops the allowed pattern on overwrite, so an edit sends the current one back. */
export const putParameter = async (
  ssm: SSMClient,
  { name, description, type, value, keyId }: ParameterInput,
  editing: boolean,
) =>
  ssm.send(
    new PutParameterCommand({
      Name: name,
      AllowedPattern: editing ? (await describeParameter(ssm, name))?.AllowedPattern : undefined,
      Description: description,
      Type: type,
      Value: value,
      // Only SecureString takes a key; empty = the default alias/aws/ssm
      KeyId: type === SECURE_STRING && keyId ? keyId : undefined,
      Overwrite: editing,
    }),
  );

// DeleteParameters takes at most 10 names; missing names come back in InvalidParameters
export async function deleteParameters(ssm: SSMClient, names: readonly string[]) {
  const failures: string[] = [];

  for (const batch of chunks(names, DELETE_PARAMETERS_BATCH)) {
    const { InvalidParameters = [] } = await ssm.send(
      new DeleteParametersCommand({ Names: batch }),
    );

    failures.push(...InvalidParameters.map((name) => `${name}: not found`));
  }

  return { count: names.length - failures.length, failures };
}
