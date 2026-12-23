import { describe, expect, it } from "vitest";
import {
  isFormPath,
  pageFromCrumbs,
  parseRecentPages,
  pushRecentPage,
  timeAgo,
  withoutParents,
  withoutPath,
  type RecentPage,
} from "../../src/shared/recentPages.ts";
import { services } from "../../src/registry.ts";

const sqs = services.find((service) => service.id === "sqs")!;
const crumbs = [
  { text: "SQS", href: "/sqs" },
  { text: "Queues", href: "/sqs/queues" },
  { text: "orders", href: "/sqs/queues/orders" },
];
const page = (path: string, region = "us-east-1"): RecentPage => ({
  path,
  title: path,
  context: "",
  serviceId: "sqs",
  region,
  visitedAt: 1,
});

describe("recentPages", () => {
  it("detects form paths", () => {
    expect(isFormPath("/sqs/queues/create")).toBe(true);
    expect(isFormPath("/s3/buckets/b/upload")).toBe(true);
    expect(isFormPath("/sqs/queues/orders")).toBe(false);
  });

  it("builds a page from crumbs", () => {
    expect(pageFromCrumbs("/sqs/queues/orders", crumbs, sqs, "r", 1)).toMatchObject({
      title: "orders",
      context: "SQS · Queues",
    });
    expect(pageFromCrumbs("/sqs/queues", crumbs.slice(0, 2), sqs, "r", 1)).toMatchObject({
      title: "Queues",
      context: "SQS",
    });
    expect(pageFromCrumbs("/sqs/queues/orders", crumbs.slice(0, 2), sqs, "r", 1)).toBeUndefined();
    expect(pageFromCrumbs("/sqs/queues/create", crumbs, sqs, "r", 1)).toBeUndefined();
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
    const child = page("/q/orders");
    expect(paths(withoutParents([child, page("/q")]))).toEqual(["/q/orders"]);
    expect(paths(withoutParents([page("/q"), child]))).toEqual(["/q", "/q/orders"]);
    expect(paths(withoutParents([page("/q/orders", "eu-west-1"), page("/q")]))).toEqual([
      "/q/orders",
      "/q",
    ]);
    expect(paths(withoutParents(withoutPath([child, page("/q")], "/q/orders")))).toEqual(["/q"]);
  });

  it("drops a path in every region", () => {
    const list = [page("/a"), page("/a", "eu-west-1"), page("/b")];
    expect(withoutPath(list, "/a").map((entry) => entry.path)).toEqual(["/b"]);
  });
});
