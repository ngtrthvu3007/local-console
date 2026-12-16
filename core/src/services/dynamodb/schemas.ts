import { z } from "zod";
import { kmsKeyIdSchema } from "#services/kms/schemas.ts";
import { enumOfKeys, isDuplicateAt, issueAdder } from "#shared/validation/schemas.ts";
import { formatBytes } from "#shared/utils/format.ts";
import {
  TABLE_ENCRYPTION,
  BOOLEAN_TEXTS,
  IMPORT_FILE_EXTENSION,
  IMPORT_MAX_BYTES,
  ITEM_FORMATS,
  NUMBER_TEXT_PATTERN,
  FILTER_OPERATORS,
  FILTER_VALUE_TYPES,
  KEY_TYPES,
  SEARCH_MODES,
  SORT_KEY_OPERATORS,
  STREAM_VIEW_TYPES,
  TABLE_NAME_LENGTH,
  TABLE_NAME_PATTERN,
  VALUELESS_FILTER_OPERATORS,
  type FilterOperator,
  type FilterValueType,
  type KeyType,
  type SearchMode,
  type SortKeyOperator,
} from "./constants.ts";
import type { IndexKeys } from "./keys.ts";

const resourceName = (noun: string) =>
  z
    .string()
    .trim()
    .min(1, `Enter a ${noun} name.`)
    .min(TABLE_NAME_LENGTH.min, `Must be at least ${TABLE_NAME_LENGTH.min} characters.`)
    .max(TABLE_NAME_LENGTH.max, `Must be at most ${TABLE_NAME_LENGTH.max} characters.`)
    .regex(
      TABLE_NAME_PATTERN,
      "Use only letters, numbers, underscores (_), hyphens (-) and dots (.).",
    );

const keyField = z.strictObject({ name: z.string().trim(), type: enumOfKeys(KEY_TYPES) });

export const createTableSchema = z
  .object({
    name: resourceName("table"),
    partitionKey: keyField,
    sortKey: keyField,
    indexes: z.array(
      z.strictObject({ name: z.string().trim(), partitionKey: keyField, sortKey: keyField }),
    ),
    encryption: z.enum([
      TABLE_ENCRYPTION.awsOwned,
      TABLE_ENCRYPTION.awsManaged,
      TABLE_ENCRYPTION.customer,
    ]),
    kmsKeyId: kmsKeyIdSchema,
  })
  .superRefine((values, context) => {
    const addIssue = issueAdder(context);
    if (!values.partitionKey.name)
      addIssue(["partitionKey", "name"], "Enter a partition key name.");
    // "Customer managed key" left at default would become the AWS managed key, so require a key
    if (values.encryption === TABLE_ENCRYPTION.customer && !values.kmsKeyId)
      addIssue(["kmsKeyId"], "Choose a KMS key.");

    // DynamoDB requires one type per attribute name across the table and every index
    const typeByName = new Map<string, KeyType>();

    const checkType = (key: z.infer<typeof keyField>, path: (string | number)[]) => {
      if (!key.name) return;
      const knownType = typeByName.get(key.name);

      if (knownType && knownType !== key.type) {
        addIssue(path, `"${key.name}" is already a ${KEY_TYPES[knownType]} key.`);
        return;
      }

      typeByName.set(key.name, key.type);
    };

    checkType(values.partitionKey, ["partitionKey", "type"]);
    checkType(values.sortKey, ["sortKey", "type"]);

    const indexNames = values.indexes.map((index) => index.name);

    values.indexes.forEach((index, position) => {
      const nameResult = resourceName("index").safeParse(index.name);

      if (!nameResult.success)
        addIssue(["indexes", position, "name"], nameResult.error.issues[0].message);
      else if (isDuplicateAt(indexNames, position))
        addIssue(["indexes", position, "name"], "Duplicate index name.");

      if (!index.partitionKey.name) {
        addIssue(["indexes", position, "partitionKey", "name"], "Enter a partition key name.");
      }

      checkType(index.partitionKey, ["indexes", position, "partitionKey", "type"]);
      checkType(index.sortKey, ["indexes", position, "sortKey", "type"]);
    });
  });

export type CreateTableForm = z.input<typeof createTableSchema>;

export const EMPTY_KEY = { name: "", type: "S" } as const satisfies CreateTableForm["partitionKey"];

export const CREATE_TABLE_DEFAULTS: CreateTableForm = {
  name: "",
  partitionKey: EMPTY_KEY,
  sortKey: EMPTY_KEY,
  indexes: [],
  encryption: TABLE_ENCRYPTION.awsOwned,
  kmsKeyId: "",
};

function valueProblem(type: KeyType | FilterValueType, value: string): string | undefined {
  if (type === "N" && !NUMBER_TEXT_PATTERN.test(value.trim())) return "Enter a number.";
  if (type === "BOOL" && !BOOLEAN_TEXTS.includes(value.trim())) return "Enter true or false.";
  return undefined;
}

export const itemSearchSchema = (keysFor: (indexName: string) => IndexKeys) =>
  z
    .object({
      mode: z.enum([SEARCH_MODES.scan, SEARCH_MODES.query] as [SearchMode, SearchMode]),
      indexName: z.string(),
      partitionKeyValue: z.string(),
      sortKey: z.object({
        operator: enumOfKeys<SortKeyOperator>(SORT_KEY_OPERATORS),
        value: z.string(),
        secondValue: z.string(),
      }),
      filters: z.array(
        z.object({
          attribute: z.string(),
          operator: enumOfKeys<FilterOperator>(FILTER_OPERATORS),
          type: enumOfKeys<FilterValueType>(FILTER_VALUE_TYPES),
          value: z.string(),
          secondValue: z.string(),
        }),
      ),
      descending: z.boolean(),
    })
    .superRefine((values, context) => {
      const addIssue = issueAdder(context);
      const keys = keysFor(values.indexName);

      if (values.mode === SEARCH_MODES.query) {
        if (!values.partitionKeyValue.trim()) {
          addIssue(["partitionKeyValue"], `Enter a value for ${keys.partitionKey.name}.`);
        } else {
          const problem = valueProblem(keys.partitionKey.type, values.partitionKeyValue);
          if (problem) addIssue(["partitionKeyValue"], problem);
        }

        const sortKey = keys.sortKey;

        if (sortKey && values.sortKey.value.trim()) {
          if (values.sortKey.operator === "begins_with" && sortKey.type !== "S") {
            addIssue(["sortKey", "operator"], "Begins with works only on String keys.");
          }

          const problem = valueProblem(sortKey.type, values.sortKey.value);
          if (problem) addIssue(["sortKey", "value"], problem);

          if (values.sortKey.operator === "between") {
            const endProblem = !values.sortKey.secondValue.trim()
              ? "Enter the end of the range."
              : valueProblem(sortKey.type, values.sortKey.secondValue);

            if (endProblem) addIssue(["sortKey", "secondValue"], endProblem);
          }
        }
      }

      values.filters.forEach((filter, index) => {
        if (!filter.attribute.trim())
          addIssue(["filters", index, "attribute"], "Enter an attribute name.");
        if (VALUELESS_FILTER_OPERATORS.includes(filter.operator)) return;
        const problem = valueProblem(filter.type, filter.value);
        if (problem) addIssue(["filters", index, "value"], problem);

        if (filter.operator === "between") {
          const endProblem = !filter.secondValue.trim()
            ? "Enter the end of the range."
            : valueProblem(filter.type, filter.secondValue);

          if (endProblem) addIssue(["filters", index, "secondValue"], endProblem);
        }
      });
    });

export type ItemSearchForm = z.input<ReturnType<typeof itemSearchSchema>>;

// ---------- Import ----------

export const importTooLargeMessage = `The file must be at most ${formatBytes(IMPORT_MAX_BYTES)}.`;

// zod still runs refine after length(1) fails, so check with every to avoid crashing when no file is chosen
export const importSchema = z.object({
  files: z
    .array(z.instanceof(File))
    .length(1, "Choose a .json file.")
    .refine(
      (files) => files.every((file) => file.name.toLowerCase().endsWith(IMPORT_FILE_EXTENSION)),
      "The file must be a .json file.",
    )
    .refine((files) => files.every((file) => file.size <= IMPORT_MAX_BYTES), importTooLargeMessage),
  format: z.enum([ITEM_FORMATS.dynamodb, ITEM_FORMATS.json]),
});

export const ttlSchema = z
  .object({ enabled: z.boolean(), attributeName: z.string().trim() })
  .refine((values) => !values.enabled || values.attributeName, {
    message: "Enter the attribute that holds the expiry time.",
    path: ["attributeName"],
  });

export const streamSchema = z.object({
  enabled: z.boolean(),
  viewType: enumOfKeys(STREAM_VIEW_TYPES),
});
