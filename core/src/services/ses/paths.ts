import { servicePath, withQuery } from "#shared/utils/paths.ts";

export const SES_SERVICE_ID = "ses";

export const SES_ROUTE_PATTERNS = {
  mailbox: "mailbox",
  identities: "identities",
  templates: "templates",
  createTemplate: "templates/create",
  editTemplate: "templates/edit",
  testTemplate: "templates/test",
  configurationSets: "configuration-sets",
} as const;

export const SEARCH_PARAMS = {
  email: "email",
  template: "template",
  configurationSet: "set",
  search: "search",
} as const;

const fullPath = servicePath(SES_SERVICE_ID);

export const sesRoutes = {
  mailbox: fullPath(SES_ROUTE_PATTERNS.mailbox),
  email: (id: string) =>
    withQuery(fullPath(SES_ROUTE_PATTERNS.mailbox), { [SEARCH_PARAMS.email]: id }),
  identities: fullPath(SES_ROUTE_PATTERNS.identities),
  templates: fullPath(SES_ROUTE_PATTERNS.templates),
  template: (name: string) =>
    withQuery(fullPath(SES_ROUTE_PATTERNS.templates), { [SEARCH_PARAMS.template]: name }),
  createTemplate: fullPath(SES_ROUTE_PATTERNS.createTemplate),
  editTemplate: (name: string) =>
    withQuery(fullPath(SES_ROUTE_PATTERNS.editTemplate), { [SEARCH_PARAMS.template]: name }),
  testTemplate: (name: string) =>
    withQuery(fullPath(SES_ROUTE_PATTERNS.testTemplate), { [SEARCH_PARAMS.template]: name }),
  configurationSets: fullPath(SES_ROUTE_PATTERNS.configurationSets),
  configurationSetPage: (name: string) =>
    withQuery(fullPath(SES_ROUTE_PATTERNS.configurationSets), {
      [SEARCH_PARAMS.configurationSet]: name,
    }),
};
