import { FLOCI_ACCOUNT_ID } from "#shared/constants.ts";
import { parse, type CollectionTag, type ScalarTag } from "yaml";

export const NAME_PROPERTIES = {
  "AWS::SQS::Queue": "QueueName",
  "AWS::SNS::Topic": "TopicName",
  "AWS::Lambda::Function": "FunctionName",
  "AWS::DynamoDB::Table": "TableName",
} as const satisfies Readonly<Record<string, string>>;

export type NamedResourceType = keyof typeof NAME_PROPERTIES;

export interface TemplateResourceName {
  logicalId: string;
  type: NamedResourceType;
  name: string;
}

const isNamedResourceType = (type: string): type is NamedResourceType =>
  Object.hasOwn(NAME_PROPERTIES, type);

const PSEUDO_PARTITION = "aws";
const SUBSTITUTION_PATTERN = /\$\{([^}]*)\}/g;
const FUNCTION_PREFIX = "Fn::";
const REF_TAG = "Ref";

const SHORT_TAGS = [
  "Ref",
  "GetAtt",
  "Join",
  "Sub",
  "If",
  "FindInMap",
  "Select",
  "Split",
  "ImportValue",
  "GetAZs",
  "Base64",
  "Cidr",
  "Equals",
  "And",
  "Or",
  "Not",
  "Condition",
  "Transform",
  "Length",
  "ToJsonString",
];

type JsonObject = Record<string, unknown>;
type Context = { stackName: string; region: string };
type Parameters = Record<string, string>;

const isObject = (value: unknown): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const wrap = (shortName: string, value: unknown): JsonObject => ({
  [shortName === REF_TAG ? REF_TAG : `${FUNCTION_PREFIX}${shortName}`]: value,
});

const CUSTOM_TAGS: (ScalarTag | CollectionTag)[] = SHORT_TAGS.flatMap((shortName) => {
  const tag = `!${shortName}`;
  return [
    { tag, resolve: (value: string) => wrap(shortName, value) } satisfies ScalarTag,
    ...(["seq", "map"] as const).map(
      (collection) =>
        ({
          tag,
          collection,
          resolve: (node) => wrap(shortName, node.toJSON()),
        }) satisfies CollectionTag,
    ),
  ];
});

const parseTemplate = (template: string): unknown =>
  parse(template, { customTags: CUSTOM_TAGS, logLevel: "error", uniqueKeys: false });

const parameterDefaults = (parsed: JsonObject): Parameters => {
  const defaults: Parameters = {};
  const parameters = isObject(parsed.Parameters) ? parsed.Parameters : {};
  for (const [name, definition] of Object.entries(parameters)) {
    if (isObject(definition) && definition.Default !== undefined && definition.Default !== null) {
      defaults[name] = String(definition.Default);
    }
  }
  return defaults;
};

const lookup = (reference: string, parameters: Parameters, context: Context): string | undefined =>
  new Map([
    ["AWS::StackName", context.stackName],
    ["AWS::Region", context.region],
    ["AWS::AccountId", FLOCI_ACCOUNT_ID],
    ["AWS::Partition", PSEUDO_PARTITION],
  ]).get(reference) ?? parameters[reference];

const substitute = (
  text: string,
  variables: Parameters,
  parameters: Parameters,
  context: Context,
) => {
  let resolved = true;
  const result = text.replace(SUBSTITUTION_PATTERN, (_match, reference: string) => {
    const value = variables[reference] ?? lookup(reference, parameters, context);
    if (value === undefined) resolved = false;
    return value ?? "";
  });
  return resolved ? result : undefined;
};

const resolveValue = (
  value: unknown,
  parameters: Parameters,
  context: Context,
): string | undefined => {
  if (typeof value === "string") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (!isObject(value)) return undefined;
  if (typeof value[REF_TAG] === "string") return lookup(value[REF_TAG], parameters, context);
  const join = value[`${FUNCTION_PREFIX}Join`];
  if (Array.isArray(join) && typeof join[0] === "string" && Array.isArray(join[1])) {
    const parts = join[1].map((part) => resolveValue(part, parameters, context));
    return parts.every((part) => part !== undefined) ? parts.join(join[0]) : undefined;
  }
  const sub = value[`${FUNCTION_PREFIX}Sub`];
  if (typeof sub === "string") return substitute(sub, {}, parameters, context);
  const [text, map = {}] = Array.isArray(sub) ? sub : [];
  if (typeof text === "string" && isObject(map)) {
    const variables: Parameters = {};
    for (const [key, raw] of Object.entries(map)) {
      const resolved = resolveValue(raw, parameters, context);
      if (resolved !== undefined) variables[key] = resolved;
    }
    return substitute(text, variables, parameters, context);
  }
  return undefined;
};

/** Names Floci resolves before creating resources; a template that cannot be parsed yields none so deploy reports it itself. */
export const templateResourceNames = (
  template: string,
  context: Context,
): TemplateResourceName[] => {
  let parsed: unknown;
  try {
    parsed = parseTemplate(template);
  } catch {
    return [];
  }
  if (!isObject(parsed) || !isObject(parsed.Resources)) return [];
  const parameters = parameterDefaults(parsed);
  const names: TemplateResourceName[] = [];
  for (const [logicalId, resource] of Object.entries(parsed.Resources)) {
    if (!isObject(resource) || typeof resource.Type !== "string") continue;
    const type = resource.Type;
    if (!isNamedResourceType(type) || !isObject(resource.Properties)) continue;
    const name = resolveValue(resource.Properties[NAME_PROPERTIES[type]], parameters, context);
    if (name) names.push({ logicalId, type, name });
  }
  return names;
};
