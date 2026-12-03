import { NOT_AVAILABLE } from "#shared/constants.ts";
import { truncate } from "#shared/utils/format.ts";
import { jsonObjectError } from "#shared/utils/json.ts";
import {
  FILTER_SUMMARY_MAX_LENGTH,
  SUBSCRIPTION_ATTRIBUTES,
  type FilterScope,
} from "./constants.ts";

const VALUE_SEPARATOR = " | ";
const KEY_SEPARATOR = ", ";

const valueText = (value: unknown): string =>
  typeof value === "object" && value !== null ? JSON.stringify(value) : String(value);

// {"type": ["order"], "region": ["us", "eu"]} → "type = order, region = us | eu"
export function summarizeFilterPolicy(text?: string): string {
  if (!text) return NOT_AVAILABLE;
  if (!text.trim() || jsonObjectError(text)) return text;
  const summary = Object.entries(JSON.parse(text))
    .map(([key, values]) =>
      Array.isArray(values) ? `${key} = ${values.map(valueText).join(VALUE_SEPARATOR)}` : key,
    )
    .join(KEY_SEPARATOR);
  return truncate(summary, FILTER_SUMMARY_MAX_LENGTH);
}

// Empty = no filter. SNS checks the detailed policy rules; its error shows in the modal
export const filterPolicyError = (text: string) =>
  jsonObjectError(text, "A filter policy is a JSON object.");

export interface FilterPolicyInput {
  filterPolicy: string;
  filterScope: FilterScope;
}

// Empty policy = no filter, so no scope is needed
export const filterPolicyAttributes = ({ filterPolicy, filterScope }: FilterPolicyInput) => {
  const policy = filterPolicy.trim();

  return {
    ...(policy && { [SUBSCRIPTION_ATTRIBUTES.filterScope]: filterScope }),
    [SUBSCRIPTION_ATTRIBUTES.filterPolicy]: policy,
  };
};
