import type { Parameter, ParameterHistory } from "@aws-sdk/client-ssm";
import { z } from "zod";
import { checkKmsKey } from "../references.ts";
import { containsText, undefinedWhenMissing, withQuery } from "@localconsole/core/shared";
import {
  isParameterMissing,
  PARAMETER_DEFAULTS,
  PARAMETER_TABS,
  parameterFormValues,
  parameterPathSchema,
  parameterSchema,
  RECURSIVE_VALUE,
  SEARCH_PARAMS,
  SECURE_STRING,
  SSM_SERVICE_ID,
  ssmRoutes,
} from "@localconsole/core/ssm";
import {
  APP_DATA_WARNING,
  ARN_PREFIX,
  GET_METHOD,
  LIST_METHOD,
  MCP_MAX_TEXT_CHARS,
  VALUE_METHOD,
} from "../constants.ts";
import { onlyWith, pageShape, parseForm, required, sentFields } from "../input.ts";
import { bulkResult, ok, page, tooLargeForMcp } from "../result.ts";
import {
  defineTool,
  DESTROYS,
  READ_ONLY,
  UPDATES,
  type ToolContext,
  type ToolGroup,
} from "../tool.ts";

const HISTORY_METHOD = "history";
const BY_PATH_METHOD = "by_path";
const FIELD_OF_METHOD: Record<string, "parameter" | "path"> = {
  [GET_METHOD]: "parameter",
  [VALUE_METHOD]: "parameter",
  [HISTORY_METHOD]: "parameter",
  [BY_PATH_METHOD]: "path",
};

const parameterName = z
  .string()
  .trim()
  .min(1, "Enter a parameter name.")
  .describe("Parameter name, like /app/dev/db-host.");
const fields = parameterSchema(false).shape;

const VALUE_LABEL = "Parameter value";

const parameterUrl = (
  { consoleUrl }: ToolContext,
  name: string,
  tab?: typeof PARAMETER_TABS.history,
) => consoleUrl(ssmRoutes.parameter(name, tab));

const isSecure = ({ Type }: Parameter) => Type === SECURE_STRING;

const assertSmallValues = (parameters: Parameter[], consoleUrl: string, decrypted = false) => {
  if (
    parameters.some(
      (parameter) =>
        (decrypted || !isSecure(parameter)) && (parameter.Value?.length ?? 0) > MCP_MAX_TEXT_CHARS,
    )
  )
    throw tooLargeForMcp(VALUE_LABEL, consoleUrl);
};

/** A SecureString only says it has a value: the decrypted one comes from method value. */
const valueFields = (parameter: Parameter) =>
  isSecure(parameter) ? { hasValue: true } : { value: parameter.Value };

const parameterRow = (parameter: Parameter & Pick<ParameterHistory, "Description">) => ({
  name: parameter.Name,
  type: parameter.Type,
  version: parameter.Version,
  lastModifiedDate: parameter.LastModifiedDate,
  description: parameter.Description,
});

/** Floci finds a parameter by ARN, but not its key or history. */
const nameOfParameter = async ({ services }: ToolContext, ref: string) =>
  ref.startsWith(ARN_PREFIX) ? ((await services.ssm.getParameter(ref)).parameter.Name ?? ref) : ref;

const readParameter = defineTool({
  name: "ssm_read_parameter",
  description: `Reads SSM parameters. method list: names containing search, without values; get: value (hasValue for a SecureString), ARN and key; history: every version, newest first; by_path: parameters under a path (recursive for sub-paths) with values; value: one parameter's value, decrypted. A SecureString shows hasValue instead of its value in get, history and by_path: only method value returns it, decrypted into your context. ${APP_DATA_WARNING}`,
  inputSchema: z
    .strictObject({
      method: z.enum([LIST_METHOD, GET_METHOD, VALUE_METHOD, HISTORY_METHOD, BY_PATH_METHOD]),
      parameter: parameterName
        .optional()
        .describe(
          "Parameter name or ARN, like /app/dev/db-host. Required for get, value and history.",
        ),
      path: z.string().optional().describe("Path, like /app/dev/. Required for by_path."),
      recursive: z.boolean().default(false).describe("by_path: include sub-paths."),
      search: z.string().default("").describe("list: name contains this text."),
      ...pageShape,
    })
    .superRefine((values, context) => {
      const field = FIELD_OF_METHOD[values.method];
      if (field && !values[field])
        context.addIssue({
          code: "custom",
          path: [field],
          message: `Enter ${field} for method "${values.method}".`,
        });
    })
    .superRefine(
      onlyWith("method", {
        path: [BY_PATH_METHOD],
        recursive: [BY_PATH_METHOD],
        search: [LIST_METHOD],
      }),
    ),
  annotations: READ_ONLY,
  handler: async (
    { method, parameter: name, path, recursive, search, limit, nextToken },
    context,
  ) => {
    const { ssm } = context.services;

    if (method === LIST_METHOD) {
      const matching = (await ssm.listParameters()).filter(({ Name }) =>
        containsText([Name], search),
      );
      const { items, ...rest } = page(matching, limit, nextToken);

      return ok(
        {
          ...rest,
          items: items.map(parameterRow),
        },
        context.consoleUrl(ssmRoutes.parameters),
      );
    }

    if (method === BY_PATH_METHOD) {
      const target = parameterPathSchema.parse(required(path, "path"));
      const url = context.consoleUrl(
        withQuery(ssmRoutes.parameters, {
          [SEARCH_PARAMS.path]: target,
          [SEARCH_PARAMS.recursive]: recursive ? RECURSIVE_VALUE : undefined,
        }),
      );
      const { items, ...rest } = page(
        await ssm.listParametersByPath(target, recursive),
        limit,
        nextToken,
      );
      assertSmallValues(items, url);

      return ok(
        {
          ...rest,
          items: items.map((parameter) => ({
            ...parameterRow(parameter),
            ...valueFields(parameter),
          })),
        },
        url,
      );
    }

    const target = await nameOfParameter(context, required(name, "parameter"));

    if (method === VALUE_METHOD || method === GET_METHOD) {
      const { parameter, description, keyId } = await ssm.getParameter(target);
      const url = parameterUrl(context, target);
      const decrypted = method === VALUE_METHOD;
      assertSmallValues([parameter], url, decrypted);

      return ok(
        {
          name: parameter.Name,
          arn: parameter.ARN,
          type: parameter.Type,
          ...(decrypted ? { value: parameter.Value } : valueFields(parameter)),
          description,
          keyId,
          version: parameter.Version,
          lastModifiedDate: parameter.LastModifiedDate,
        },
        url,
      );
    }

    const url = parameterUrl(context, target, PARAMETER_TABS.history);
    const { items, ...rest } = page(await ssm.getParameterHistory(target), limit, nextToken);
    assertSmallValues(items, url);

    return ok(
      {
        ...rest,
        items: items.map((parameter) => ({
          ...parameterRow(parameter),
          ...valueFields(parameter),
        })),
      },
      url,
    );
  },
});

const putParameter = defineTool({
  name: "ssm_put_parameter",
  description:
    "Creates an SSM parameter, or updates it when it exists (each save adds a version). An existing parameter changes only the fields you send; a new one starts as a String. keyId applies to SecureString only. Max 4 KB per value.",
  inputSchema: z.strictObject({
    parameter: parameterName,
    type: fields.type.optional().describe("String, StringList or SecureString."),
    value: fields.value.optional().describe("Value. A StringList separates items with commas."),
    description: fields.description.optional(),
    keyId: fields.keyId
      .optional()
      .describe("SecureString KMS key: ID, alias or ARN. Empty uses alias/aws/ssm."),
  }),
  annotations: UPDATES,
  handler: async ({ parameter: name, ...changes }, context) => {
    const { ssm } = context.services;
    const existing = await undefinedWhenMissing(() => ssm.getParameter(name), isParameterMissing);
    const editing = existing !== undefined;
    const base = editing ? parameterFormValues(name, existing) : { ...PARAMETER_DEFAULTS, name };
    const sent = sentFields(changes);
    const input = parseForm(parameterSchema(editing), { ...base, ...sent }, { name: "parameter" });
    if (sent.keyId && input.type !== SECURE_STRING)
      throw new Error(`Set type to ${SECURE_STRING} to use keyId.`);
    await checkKmsKey(context.services, sent.keyId);
    const { Version } = await ssm.putParameter(input, editing);

    return ok(
      { parameter: name, created: !editing, version: Version },
      parameterUrl(context, name),
    );
  },
});

const deleteParameter = defineTool({
  name: "ssm_delete_parameter",
  description:
    "Deletes SSM parameters by name. A deleted parameter loses its version history for good.",
  inputSchema: z.strictObject({ parameters: z.array(parameterName).min(1) }),
  annotations: DESTROYS,
  handler: async ({ parameters }, context) =>
    bulkResult(
      await context.services.ssm.deleteParameters(parameters),
      context.consoleUrl(ssmRoutes.parameters),
    ),
});

export const SSM_TOOLS: ToolGroup = {
  id: SSM_SERVICE_ID,
  tools: [readParameter, putParameter, deleteParameter],
};
