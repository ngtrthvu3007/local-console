import { describe, expect, it } from "vitest";
import {
  isFormPath,
  pageFromCrumbs,
  parseRecentPages,
  pushRecentPage,
  timeAgo,
  withoutLocation,
  withoutParents,
  type RecentPage,
} from "../../src/shared/recentPages.ts";
import { services } from "../../src/registry.ts";

const sqs = services.find((service) => service.id === "sqs")!;
const kms = services.find((service) => service.id === "kms")!;
const crumbs = [
  { text: "SQS", href: "/sqs" },
  { text: "Queues", href: "/sqs/queues" },
  { text: "orders", href: "/sqs/queues/orders" },
];
const keyCrumbs = (key: string) => [
  { text: "AWS KMS", href: "/kms/keys" },
  { text: "Customer managed keys", href: "/kms/keys" },
  { text: key, href: `/kms/keys/detail?key=${key}` },
];
const page = (path: string, region = "us-east-1", parents: string[] = []): RecentPage => ({
  path,
  title: path,
  context: "",
  parents,
  serviceId: "sqs",
  region,
  visitedAt: 1,
});

describe("recentPages", () => {
  it("detects form paths", () => {
    expect(isFormPath("/sqs/queues/create")).toBe(true);
    expect(isFormPath("/s3/buckets/b/upload")).toBe(true);
    expect(isFormPath("/ec2/instances/launch")).toBe(true);
    expect(isFormPath("/ecs/run-task")).toBe(true);
    expect(isFormPath("/sqs/queues/orders")).toBe(false);
  });

  it("builds a page from crumbs", () => {
    expect(pageFromCrumbs("/sqs/queues/orders", "", crumbs, sqs, "r", 1)).toMatchObject({
      path: "/sqs/queues/orders",
      title: "orders",
      context: "SQS · Queues",
      parents: ["/sqs", "/sqs/queues"],
    });
    expect(pageFromCrumbs("/sqs/queues", "", crumbs.slice(0, 2), sqs, "r", 1)).toMatchObject({
      title: "Queues",
      context: "SQS",
    });
    expect(
      pageFromCrumbs("/sqs/queues/orders", "", crumbs.slice(0, 2), sqs, "r", 1),
    ).toBeUndefined();
    expect(pageFromCrumbs("/sqs/queues/create", "", crumbs, sqs, "r", 1)).toBeUndefined();
  });

  it("builds a page whose name is in the query, on any tab", () => {
    const opened = (search: string, key = "k1") =>
      pageFromCrumbs("/kms/keys/detail", search, keyCrumbs(key), kms, "r", 1);

    expect(opened("?key=k1")).toMatchObject({ path: "/kms/keys/detail?key=k1", title: "k1" });
    expect(opened("?key=k1&tab=aliases")?.path).toBe("/kms/keys/detail?key=k1");
    expect(opened("?key=k2")).toBeUndefined();
    expect(opened("?key=k1", "")).toBeUndefined();
  });

  it("pushes pages", () => {
    const list = pushRecentPage([page("/a"), page("/b")], page("/b"));
    expect(list.map((entry) => entry.path)).toEqual(["/b", "/a"]);
    const two = pushRecentPage([page("/a", "eu-west-1")], page("/a"));
    expect(two).toHaveLength(2);
    let many: RecentPage[] = [];
    for (let i = 0; i < 21; i++) many = pushRecentPage(many, page(`/p${i}`));
    expect(many).toHaveLength(20);
  });

  it("parses junk and removed services", () => {
    expect(parseRecentPages("{bad", ["sqs"])).toEqual([]);
    expect(
      parseRecentPages(JSON.stringify([page("/a"), { ...page("/b"), serviceId: "gone" }]), ["sqs"]),
    ).toEqual([page("/a")]);
  });

  it("formats time ago", () => {
    expect(timeAgo(1_000_000 - 120_000, 1_000_000)).toBe("2 minutes ago");
  });

  it("hides parents of newer children", () => {
    const paths = (list: RecentPage[]) => list.map((entry) => entry.path);
    const child = page("/q/orders", "us-east-1", ["/q"]);
    expect(paths(withoutParents([child, page("/q")]))).toEqual(["/q/orders"]);
    expect(paths(withoutParents([page("/q"), child]))).toEqual(["/q", "/q/orders"]);
    expect(paths(withoutParents([page("/q/orders", "eu-west-1", ["/q"]), page("/q")]))).toEqual([
      "/q/orders",
      "/q",
    ]);
    const api = page("/apigateway/v1/abc", "us-east-1", ["/apigateway/apis"]);
    expect(paths(withoutParents([api, page("/apigateway/apis")]))).toEqual(["/apigateway/v1/abc"]);
    expect(paths(withoutParents(withoutLocation([child, page("/q")], "/q/orders", "")))).toEqual([
      "/q",
    ]);
  });

  it("drops a missing page in every region, whatever tab it was on", () => {
    const key = "/kms/keys/detail?key=k1";
    const list = [page(key), page(key, "eu-west-1"), page("/kms/keys/detail?key=k2"), page("/b")];
    expect(
      withoutLocation(list, "/kms/keys/detail", "?key=k1&tab=aliases").map((entry) => entry.path),
    ).toEqual(["/kms/keys/detail?key=k2", "/b"]);
  });
});
