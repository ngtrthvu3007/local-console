import { fillPath, servicePath, withQuery } from "#shared/utils/paths.ts";

export const STEPFUNCTIONS_SERVICE_ID = "stepfunctions";

export const STATE_MACHINE_TABS = { executions: "executions", definition: "definition" } as const;

// arn: the execution being viewed (ARNs contain ":", so it goes in the query); step: the step open in the panel
export const SEARCH_PARAMS = { arn: "arn", step: "step" } as const;

export const STEPFUNCTIONS_ROUTE_PATTERNS = {
  stateMachines: "statemachines",
  stateMachine: "statemachines/:name",
  execution: "execution",
} as const;

const fullPath = servicePath(STEPFUNCTIONS_SERVICE_ID);

export const stepfunctionsRoutes = {
  stateMachines: fullPath(STEPFUNCTIONS_ROUTE_PATTERNS.stateMachines),
  stateMachine: (name: string) =>
    fillPath(fullPath(STEPFUNCTIONS_ROUTE_PATTERNS.stateMachine), { name }),
  execution: (arn: string, stepId?: string) =>
    withQuery(fullPath(STEPFUNCTIONS_ROUTE_PATTERNS.execution), {
      [SEARCH_PARAMS.arn]: arn,
      [SEARCH_PARAMS.step]: stepId,
    }),
};
