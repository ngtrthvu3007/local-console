import type { Parameter, ParameterHistory } from "@aws-sdk/client-ssm";
import { z } from "zod";
import { withQuery } from "@localconsole/core/shared";
import {
  isParameterMissing,
  PARAMETER_DEFAULTS,
  PARAMETER_TABS,
  parameterFormValues,
  parameterPathSchema,
  parameterSchema,
  RECURSIVE_VALUE,
  SEARCH_PARAMS,
  SSM_SERVICE_ID,
  ssmRoutes,
} from "@localconsole/core/ssm";
import { APP_DATA_WARNING, LIST_METHOD, MCP_MAX_TEXT_CHARS } from "../constants.ts";
import { pageShape, required, sentFields } from "../input.ts";
import { bulkResult, ok, page, tooLargeForMcp } from "../result.ts";
import {
  defineTool,
  DESTROYS,
  READ_ONLY,
  UPDATES,
  type ToolContext,
  type ToolGroup,
} from "../tool.ts";

const GET_METHOD = "get";
const HISTORY_METHOD = "history";
const BY_PATH_METHOD = "by_path";
const NAME_METHODS: readonly string[] = [GET_METHOD, HISTORY_METHOD];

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

const pathUrl = ({ consoleUrl }: ToolContext, path: string, recursive: boolean) =>
  consoleUrl(
    withQuery(ssmRoutes.parameters, {
      [SEARCH_PARAMS.path]: path,
      [SEARCH_PARAMS.recursive]: recursive ? RECURSIVE_VALUE : undefined,
    }),
  );

const assertSmallValues = (values: (string | undefined)[], consoleUrl: string) => {
  if (values.some((value) => (value?.length ?? 0) > MCP_MAX_TEXT_CHARS))
    throw tooLargeForMcp(VALUE_LABEL, consoleUrl);
};

const parameterRow = (parameter: Parameter & Pick<ParameterHistory, "Description">) => ({
  name: parameter.Name,
  type: parameter.Type,
  value: parameter.Value,
  version: parameter.Version,
  lastModifiedDate: parameter.LastModifiedDate,
  description: parameter.Description,
});

const readParameter = defineTool({
  name: "ssm_read_parameter",
  description: `Reads SSM parameters. method list: names containing search, without values; get: value, ARN and key; history: every version, newest first; by_path: parameters under a path (recursive for sub-paths) with values. SecureString values come back decrypted and enter your context. ${APP_DATA_WARNING}`,
  inputSchema: z
    .object({
      method: z.enum([LIST_METHOD, GET_METHOD, HISTORY_METHOD, BY_PATH_METHOD]),
      parameter: parameterName
        .optional()
        .describe("Parameter name, like /app/dev/db-host. Required for get and history."),
      path: z.string().optional().describe("Path, like /app/dev/. Required for by_path."),
      recursive: z.boolean().default(false).describe("by_path: include sub-paths."),
      search: z.string().default("").describe("list: name contains this text."),
      ...pageShape,
    })
    .superRefine(({ method, parameter, path }, context) => {
      if (NAME_METHODS.includes(method) && !parameter)
        context.addIssue({
          code: "custom",
          path: ["parameter"],
          message: `Enter parameter for method "${method}".`,
        });
      if (method === BY_PATH_METHOD && !path)
        context.addIssue({
          code: "custom",
          path: ["path"],
          message: `Enter path for method "${method}".`,
        });
    }),
  annotations: READ_ONLY,
  handler: async (
    { method, parameter: name, path, recursive, search, limit, nextToken },
    context,
  ) => {
    const { ssm } = context.services;

    if (method === LIST_METHOD) {
      const needle = search.toLowerCase();
      const matching = (await ssm.listParameters()).filter((parameter) =>
        (parameter.Name ?? "").toLowerCase().includes(needle),
      );
      const { items, ...rest } = page(matching, limit, nextToken);

      return ok(
        {
          ...rest,
          items: items.map((parameter) => ({ ...parameterRow(parameter), value: undefined })),
        },
        context.consoleUrl(ssmRoutes.parameters),
      );
    }

    if (method === BY_PATH_METHOD) {
      const target = parameterPathSchema.parse(required(path, "path"));
      const url = pathUrl(context, target, recursive);
      const { items, ...rest } = page(
        await ssm.listParametersByPath(target, recursive),
        limit,
        nextToken,
      );
      assertSmallValues(
        items.map((item) => item.Value),
        url,
      );

      return ok({ ...rest, items: items.map(parameterRow) }, url);
    }

    const target = required(name, "parameter");

    if (method === GET_METHOD) {
      const { parameter, description, keyId } = await ssm.getParameter(target);
      const url = parameterUrl(context, target);
      assertSmallValues([parameter.Value], url);

      return ok(
        {
          name: parameter.Name,
          arn: parameter.ARN,
          type: parameter.Type,
          value: parameter.Value,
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
    assertSmallValues(
      items.map((item) => item.Value),
      url,
    );

    return ok({ ...rest, items: items.map(parameterRow) }, url);
  },
});

const putParameter = defineTool({
  name: "ssm_put_parameter",
  description:
    "Creates an SSM parameter, or updates it when it exists (each save adds a version). An existing parameter changes only the fields you send; a new one starts as a String. keyId applies to SecureString only. Max 4 KB per value.",
  inputSchema: z.object({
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
    const existing = await ssm.getParameter(name).catch((error) => {
      if (isParameterMissing(error)) return undefined;
      throw error;
    });
    const editing = existing !== undefined;
    const base = editing ? parameterFormValues(name, existing) : { ...PARAMETER_DEFAULTS, name };
    const sent = sentFields(changes);
    const input = parameterSchema(editing).parse({ ...base, ...sent });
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
  inputSchema: z.object({ parameters: z.array(parameterName).min(1) }),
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
