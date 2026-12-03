import { servicePath, withQuery } from "#shared/utils/paths.ts";

export const SES_SERVICE_ID = "ses";

export const SES_ROUTE_PATTERNS = {
  mailbox: "mailbox",
  identities: "identities",
  templates: "templates",
  configurationSets: "configuration-sets",
} as const;

export const SEARCH_PARAMS = {
  email: "email",
  template: "template",
  configurationSet: "set",
  search: "search", // điền sẵn ô tìm của hộp thư (link từ Cognito)
} as const;

const fullPath = servicePath(SES_SERVICE_ID);

export const sesRoutes = {
  mailbox: fullPath(SES_ROUTE_PATTERNS.mailbox),
  identities: fullPath(SES_ROUTE_PATTERNS.identities),
  templates: fullPath(SES_ROUTE_PATTERNS.templates),
  configurationSets: fullPath(SES_ROUTE_PATTERNS.configurationSets),
  configurationSetPage: (name: string) =>
    withQuery(fullPath(SES_ROUTE_PATTERNS.configurationSets), {
      [SEARCH_PARAMS.configurationSet]: name,
    }),
};
