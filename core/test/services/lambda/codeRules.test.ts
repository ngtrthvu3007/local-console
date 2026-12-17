import { describe, expect, it } from "vitest";
import type { FunctionConfiguration } from "@aws-sdk/client-lambda";
import { unzipSync } from "fflate";
import { DEFAULT_ASYNC_INVOCATION, fromInvokeConfig } from "#services/lambda/asyncInvocation.ts";
import { INLINE_EDIT_MAX_BYTES, PACKAGE_TYPE_ZIP } from "#services/lambda/constants.ts";
import {
  canEditInline,
  toCreateFunctionInput,
  toEnvironmentChanges,
  toGeneralChanges,
} from "#services/lambda/helpers.ts";
import {
  CREATE_FUNCTION_DEFAULTS,
  createFunctionSchema,
  environmentSchema,
  generalConfigurationSchema,
} from "#services/lambda/schemas.ts";

const KEY_ARN = "arn:aws:kms:us-east-1:000000000000:key/k1";
const EDITABLE: FunctionConfiguration = {
  PackageType: PACKAGE_TYPE_ZIP,
  Runtime: "nodejs22.x",
  CodeSize: 1000,
};

describe("canEditInline", () => {
  it("allows small Node.js and Python zip packages only", () => {
    expect(canEditInline(EDITABLE)).toBe(true);
    expect(canEditInline({ ...EDITABLE, Runtime: "python3.13" })).toBe(true);
    expect(canEditInline({ ...EDITABLE, PackageType: "Image" })).toBe(false);
    expect(canEditInline({ ...EDITABLE, Runtime: "java21" })).toBe(false);
    expect(canEditInline({ ...EDITABLE, CodeSize: INLINE_EDIT_MAX_BYTES + 1 })).toBe(false);
  });
});

describe("toCreateFunctionInput", () => {
  it("uses the template of the runtime and turns environment rows into an object", () => {
    const values = createFunctionSchema.parse({
      ...CREATE_FUNCTION_DEFAULTS,
      name: "orders",
      runtime: "python3.13",
      environment: [{ key: "STAGE", value: "local" }],
    });
    const input = toCreateFunctionInput(values);
    expect(input).toMatchObject({
      name: "orders",
      memory: 128,
      timeout: 3,
      environment: { STAGE: "local" },
    });
    const [fileName] = Object.keys(unzipSync(input.zipFile));
    expect(fileName).toMatch(/\.py$/);
    expect(input.handler.split(".")[0]).toBe(fileName.replace(/\.py$/, ""));
  });

  it("sends no environment when there are no rows", () => {
    const values = createFunctionSchema.parse({ ...CREATE_FUNCTION_DEFAULTS, name: "orders" });
    expect(toCreateFunctionInput(values).environment).toBeUndefined();
  });
});

describe("configuration changes", () => {
  it("maps the general form", () => {
    const values = generalConfigurationSchema.parse({
      description: "d",
      memory: "256",
      timeout: "10",
      runtime: "nodejs22.x",
      handler: "index.handler",
    });
    expect(toGeneralChanges(values)).toEqual({
      Description: "d",
      MemorySize: 256,
      Timeout: 10,
      Runtime: "nodejs22.x",
      Handler: "index.handler",
    });
  });

  it("sends only the general fields passed", () => {
    expect(toGeneralChanges({ memory: 256 })).toStrictEqual({
      Description: undefined,
      MemorySize: 256,
      Timeout: undefined,
      Runtime: undefined,
      Handler: undefined,
    });
  });

  it("keeps the current KMS key unless it changes", () => {
    const current = { KMSKeyArn: KEY_ARN };
    const same = environmentSchema.parse({
      entries: [{ key: "A", value: "1" }],
      kmsKeyArn: KEY_ARN,
    });
    expect(toEnvironmentChanges(same, current)).toEqual({
      Environment: { Variables: { A: "1" } },
    });
    const cleared = environmentSchema.parse({ entries: [], kmsKeyArn: "" });
    expect(toEnvironmentChanges(cleared, current)).toEqual({
      Environment: { Variables: {} },
      KMSKeyArn: "",
    });
  });
});

describe("fromInvokeConfig", () => {
  it("gives the AWS defaults when there is no config", () => {
    expect(fromInvokeConfig(undefined)).toEqual(DEFAULT_ASYNC_INVOCATION);
  });
});
