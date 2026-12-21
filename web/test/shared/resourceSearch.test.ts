import { describe, expect, it } from "vitest";
import {
  loadResources,
  MAX_RESOURCE_RESULTS,
  rankResources,
  type FoundResource,
  type ResourceLister,
} from "../../src/shared/resourceSearch.ts";

const found = (name: string, kind = "Queue"): FoundResource => ({
  serviceId: "sqs",
  name,
  kind,
  href: `/sqs/queues/${name}`,
});
const names = (resources: FoundResource[]) => resources.map((resource) => resource.name);
const lister = (serviceId: string, list: ResourceLister["list"]): ResourceLister => ({
  serviceId,
  list,
});

describe("rankResources", () => {
  const resources = [found("my-orders"), found("orders-dlq"), found("audit")];

  it("puts names that start with the text before names that contain it", () => {
    expect(names(rankResources(resources, "ord"))).toEqual(["orders-dlq", "my-orders"]);
  });

  it("ignores case", () => {
    expect(names(rankResources(resources, "ORD"))).toEqual(["orders-dlq", "my-orders"]);
  });

  it("keeps at most the result limit", () => {
    const many = Array.from({ length: 10 }, (_, index) => found(`orders-${index}`));

    expect(rankResources(many, "orders")).toHaveLength(MAX_RESOURCE_RESULTS);
  });

  it("matches the name only, not the kind", () => {
    expect(rankResources([found("orders", "Queue")], "queue")).toEqual([]);
  });
});

describe("loadResources", () => {
  it("keeps the results of listers that succeed when another one fails", async () => {
    const listers = [
      lister("sqs", async () => [found("a"), found("b")]),
      lister("sns", async () => Promise.reject(new Error("401"))),
    ];

    expect(names(await loadResources(listers, "ap-southeast-1", new Set()))).toEqual(["a", "b"]);
  });

  it("returns nothing when every lister fails", async () => {
    const failing = lister("sqs", async () => Promise.reject(new Error("down")));

    expect(await loadResources([failing, failing], "ap-southeast-1", new Set())).toEqual([]);
  });

  it("does not call the listers of skipped services", async () => {
    const called: string[] = [];
    const listers = ["sqs", "sns"].map((id) =>
      lister(id, async (region) => {
        called.push(`${id}:${region}`);
        return [];
      }),
    );

    await loadResources(listers, "eu-west-1", new Set(["sns"]));

    expect(called).toEqual(["sqs:eu-west-1"]);
  });
});
