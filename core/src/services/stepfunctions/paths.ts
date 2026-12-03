import { fillPath, servicePath, withQuery } from "#shared/utils/paths.ts";

export const STEPFUNCTIONS_SERVICE_ID = "stepfunctions";

export const STATE_MACHINE_TABS = { executions: "executions", definition: "definition" } as const;

// arn: execution đang xem (ARN có dấu ":" nên nằm trên query); step: bước đang mở ở panel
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
  execution: (arn: string) =>
    withQuery(fullPath(STEPFUNCTIONS_ROUTE_PATTERNS.execution), { [SEARCH_PARAMS.arn]: arn }),
};
