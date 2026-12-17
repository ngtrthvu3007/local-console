import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DeleteFunctionCommand, LambdaClient } from "@aws-sdk/client-lambda";
import {
  CancelRotateSecretCommand,
  CreateSecretCommand,
  DeleteSecretCommand,
  DescribeSecretCommand,
  GetSecretValueCommand,
  ListSecretsCommand,
  PutSecretValueCommand,
  RotateSecretCommand,
  SecretsManagerClient,
  UpdateSecretCommand,
} from "@aws-sdk/client-secrets-manager";
import {
  DeleteParametersCommand,
  DescribeParametersCommand,
  GetParameterCommand,
  PutParameterCommand,
  SSMClient,
} from "@aws-sdk/client-ssm";
import { createSsmService } from "@localconsole/core/ssm";
import {
  FUNCTION_TIMEOUT_SECONDS,
  ROTATION_LAMBDA_SOURCE,
  consoleConfig,
  createTestFunction,
  uniqueName,
  viaConsole,
  waitFor,
} from "./helpers.ts";

const secretName = `${uniqueName("secret")}/db`;
const rotatedName = uniqueName("rotated");
const functionName = uniqueName("rotate");
const parameterRoot = `/${uniqueName("param")}`;

let secrets: SecretsManagerClient;
let ssm: SSMClient;
let lambda: LambdaClient;

beforeAll(async () => {
  const config = viaConsole((await consoleConfig()).region);
  secrets = new SecretsManagerClient(config);
  ssm = new SSMClient(config);
  lambda = new LambdaClient(config);
});

afterAll(async () => {
  const ignore = () => undefined;
  for (const name of [secretName, rotatedName]) {
    await secrets
      .send(new DeleteSecretCommand({ SecretId: name, ForceDeleteWithoutRecovery: true }))
      .catch(ignore);
  }
  await lambda.send(new DeleteFunctionCommand({ FunctionName: functionName })).catch(ignore);
});

describe("secrets", () => {
  it("creates, reads by name and by ARN with or without its suffix, and updates", async () => {
    const { ARN = "" } = await secrets.send(
      new CreateSecretCommand({ Name: secretName, SecretString: '{"u":"a"}' }),
    );
    expect(ARN).toMatch(/:secret:.+-[A-Za-z0-9]{6}$/);

    for (const id of [secretName, ARN, ARN.slice(0, -7)]) {
      const { SecretString } = await secrets.send(new GetSecretValueCommand({ SecretId: id }));
      expect(SecretString, id).toBe('{"u":"a"}');
    }

    await secrets.send(new PutSecretValueCommand({ SecretId: secretName, SecretString: "b" }));
    const { SecretString } = await secrets.send(
      new GetSecretValueCommand({ SecretId: secretName }),
    );
    expect(SecretString).toBe("b");
  });

  it("changes the description without touching the value", async () => {
    await secrets.send(new UpdateSecretCommand({ SecretId: secretName, Description: "Orders DB" }));

    const { Description } = await secrets.send(new DescribeSecretCommand({ SecretId: secretName }));
    expect(Description).toBe("Orders DB");
    const { SecretString } = await secrets.send(
      new GetSecretValueCommand({ SecretId: secretName }),
    );
    expect(SecretString).toBe("b");
  });

  it("hides a secret scheduled for deletion from the list", async () => {
    await secrets.send(new DeleteSecretCommand({ SecretId: secretName, RecoveryWindowInDays: 7 }));
    const { SecretList = [] } = await secrets.send(
      new ListSecretsCommand({ Filters: [{ Key: "name", Values: [secretName] }] }),
    );
    expect(SecretList.map((secret) => secret.Name)).not.toContain(secretName);
    const { DeletedDate } = await secrets.send(new DescribeSecretCommand({ SecretId: secretName }));
    expect(DeletedDate).toBeDefined();
  });

  it("rotates with a real Lambda through all four steps", async () => {
    const { arn: functionArn } = await createTestFunction(lambda, {
      name: functionName,
      source: ROTATION_LAMBDA_SOURCE,
      timeout: FUNCTION_TIMEOUT_SECONDS,
    });
    await secrets.send(new CreateSecretCommand({ Name: rotatedName, SecretString: "before" }));

    await secrets.send(
      new RotateSecretCommand({
        SecretId: rotatedName,
        RotationLambdaARN: functionArn,
        RotationRules: { ScheduleExpression: "rate(1 days)" },
        RotateImmediately: true,
      }),
    );

    const rotated = await waitFor("the new AWSCURRENT value", async () => {
      const { SecretString } = await secrets.send(
        new GetSecretValueCommand({ SecretId: rotatedName }),
      );
      return SecretString?.startsWith("rotated-") ? SecretString : undefined;
    });
    expect(rotated).toMatch(/^rotated-/);
    const { RotationEnabled, LastRotatedDate } = await secrets.send(
      new DescribeSecretCommand({ SecretId: rotatedName }),
    );
    expect(RotationEnabled).toBe(true);
    expect(LastRotatedDate).toBeDefined();

    // Lambda's Triggers tab finds secrets by RotationLambdaARN in ListSecrets, not DescribeSecret
    const { SecretList = [] } = await secrets.send(new ListSecretsCommand({}));
    const listed = SecretList.find((secret) => secret.Name === rotatedName);
    expect(listed?.RotationLambdaARN).toBe(functionArn);
  }, 180_000);

  it("turns rotation off when cancelled", async () => {
    await secrets.send(new CancelRotateSecretCommand({ SecretId: rotatedName }));

    const { RotationEnabled } = await secrets.send(
      new DescribeSecretCommand({ SecretId: rotatedName }),
    );
    expect(RotationEnabled).toBe(false);
  });
});

describe("parameters", () => {
  const names = Array.from({ length: 9 }, (_, index) => `${parameterRoot}/p${index}`);

  afterAll(async () => {
    await ssm.send(new DeleteParametersCommand({ Names: names })).catch(() => undefined);
  });

  it("returns a SecureString encrypted without decryption", async () => {
    const name = names[0];
    await ssm.send(new PutParameterCommand({ Name: name, Value: "s3cret", Type: "SecureString" }));

    const encrypted = await ssm.send(new GetParameterCommand({ Name: name }));
    expect(encrypted.Parameter?.Value).not.toBe("s3cret");

    const decrypted = await ssm.send(new GetParameterCommand({ Name: name, WithDecryption: true }));
    expect(decrypted.Parameter?.Value).toBe("s3cret");
  });

  it("finds one parameter by exact name, with its description and key", async () => {
    const name = names[0];
    await ssm.send(
      new PutParameterCommand({
        Name: name,
        Value: "s3cret",
        Type: "SecureString",
        Description: "DB password",
        Overwrite: true,
      }),
    );

    const { Parameters = [] } = await ssm.send(
      new DescribeParametersCommand({
        ParameterFilters: [{ Key: "Name", Option: "Equals", Values: [name] }],
      }),
    );
    expect(Parameters).toHaveLength(1);
    expect(Parameters[0]).toMatchObject({ Name: name, Description: "DB password" });
    expect(Parameters[0].KeyId).toMatch(/\S/);
  });

  it("reports names that don't exist when deleting a batch", async () => {
    for (const name of names.slice(1)) {
      await ssm.send(new PutParameterCommand({ Name: name, Value: "x", Type: "String" }));
    }
    const missing = `${parameterRoot}/missing`;

    const { DeletedParameters = [], InvalidParameters = [] } = await ssm.send(
      new DeleteParametersCommand({ Names: [...names, missing] }),
    );

    expect(DeletedParameters).toHaveLength(names.length);
    expect(InvalidParameters).toEqual([missing]);
  });
});

describe("parameter history and paths", () => {
  const historyName = `${parameterRoot}/history/db-host`;
  const deepRoot = `${parameterRoot}/deep`;
  const PATH_COUNT = 12;
  const direct = Array.from({ length: PATH_COUNT }, (_, index) => `${deepRoot}/p${index}`);
  const nested = `${deepRoot}/sub/secret`;
  const DELETE_BATCH = 10;
  const service = () => createSsmService(ssm);

  afterAll(async () => {
    const all = [historyName, nested, ...direct];
    for (let start = 0; start < all.length; start += DELETE_BATCH) {
      await ssm
        .send(new DeleteParametersCommand({ Names: all.slice(start, start + DELETE_BATCH) }))
        .catch(() => undefined);
    }
  });

  it("lists every version newest first, decrypted after a type change", async () => {
    await ssm.send(new PutParameterCommand({ Name: historyName, Value: "a", Type: "String" }));
    await ssm.send(
      new PutParameterCommand({ Name: historyName, Value: "b", Type: "String", Overwrite: true }),
    );
    await ssm.send(
      new PutParameterCommand({
        Name: historyName,
        Value: "c",
        Type: "SecureString",
        Overwrite: true,
      }),
    );

    const history = await service().getParameterHistory(historyName);

    expect(history.map(({ Version, Value, Type }) => ({ Version, Value, Type }))).toEqual([
      { Version: 3, Value: "c", Type: "SecureString" },
      { Version: 2, Value: "b", Type: "String" },
      { Version: 1, Value: "a", Type: "String" },
    ]);
  });

  it("reads every parameter under a path, with or without subpaths and a trailing /", async () => {
    for (const name of direct) {
      await ssm.send(new PutParameterCommand({ Name: name, Value: "x", Type: "String" }));
    }
    await ssm.send(
      new PutParameterCommand({ Name: nested, Value: "s3cret", Type: "SecureString" }),
    );

    expect(await service().listParametersByPath(deepRoot, false)).toHaveLength(PATH_COUNT);
    expect(await service().listParametersByPath(`${deepRoot}/`, false)).toHaveLength(PATH_COUNT);
    const recursive = await service().listParametersByPath(deepRoot, true);
    expect(recursive).toHaveLength(PATH_COUNT + 1);
    expect(recursive.find((parameter) => parameter.Name === nested)?.Value).toBe("s3cret");
  });
});
