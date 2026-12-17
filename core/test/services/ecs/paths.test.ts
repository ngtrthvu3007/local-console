import { describe, expect, it } from "vitest";
import { CLUSTER_TABS, ecsRoutes } from "#services/ecs/paths.ts";

describe("ecsRoutes", () => {
  it("drops the default tab", () => {
    expect(ecsRoutes.cluster("app", CLUSTER_TABS.services)).toBe(ecsRoutes.cluster("app"));
  });

  it("opens Run task without a prefill", () => {
    expect(ecsRoutes.runTask()).toBe("/ecs/run-task");
    expect(ecsRoutes.runTask({ cluster: "app" })).toBe("/ecs/run-task?cluster=app");
  });

  it("copies a revision only when given one", () => {
    expect(ecsRoutes.createTaskDefinition()).toBe("/ecs/task-definitions/create");
    expect(ecsRoutes.createTaskDefinition("api:3")).toBe(
      "/ecs/task-definitions/create?from=api%3A3",
    );
  });

  it("links tasks and the new service form under their cluster", () => {
    expect(ecsRoutes.task("app", "t1")).toBe("/ecs/clusters/app/tasks/t1");
    expect(ecsRoutes.createService("app")).toBe("/ecs/clusters/app/services/create");
  });

  it("links the family when there is no revision", () => {
    expect(ecsRoutes.revision("api")).toBe(ecsRoutes.family("api"));
    expect(ecsRoutes.family("api")).toBe("/ecs/task-definitions/api");
  });
});
