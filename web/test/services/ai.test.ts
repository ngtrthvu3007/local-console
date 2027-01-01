import { describe, expect, it } from "vitest";
import { services } from "../../src/registry.ts";
import {
  AI_SERVICE_ID,
  BEDROCK_SERVICE_ID,
  PAGES_WITHOUT_FLOCI,
} from "../../src/shared/constants.ts";
import { navGroups } from "../../src/shared/navGroups.ts";
import { rankServices } from "../../src/shared/serviceRanking.ts";

const AI_IDS = [AI_SERVICE_ID, BEDROCK_SERVICE_ID];

describe("AI group", () => {
  it("is the last group of the sidebar, with Overview first", () => {
    const last = navGroups(services, [], []).at(-1);

    expect(last?.group).toBe("ai");
    expect(last?.members.map((service) => service.id)).toEqual(AI_IDS);
  });

  it("finds the Bedrock page in the console search", () => {
    expect(rankServices(services, "bedrock", []).map((service) => service.id)).toContain(
      BEDROCK_SERVICE_ID,
    );
  });

  it("opens both pages while Floci is down", () => {
    const pages = services.filter((service) => service.group === "ai").flatMap((s) => s.navigation);

    expect(pages).toHaveLength(AI_IDS.length);
    for (const { href } of pages) expect(PAGES_WITHOUT_FLOCI).toContain(href);
  });
});
