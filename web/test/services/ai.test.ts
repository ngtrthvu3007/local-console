import { createElement, type FunctionComponent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { services } from "../../src/registry.ts";
import { GetStarted } from "../../src/services/ai/components/GetStarted.tsx";
import { GoodToKnow } from "../../src/services/ai/components/GoodToKnow.tsx";
import {
  CONNECT_SECTION,
  NOT_SUPPORTED_SECTION,
  sectionPath,
} from "../../src/services/ai/routes.ts";
import {
  AI_OVERVIEW_PATH,
  AI_SERVICE_ID,
  AI_START_COMMAND,
  BEDROCK_PATH,
  BEDROCK_SERVICE_ID,
  COMPOSE_ENV_LINE,
  FLOCI_ANSWER_START,
  HOST_ENV_LINE,
  LAMBDA_ENV_LINE,
  PAGES_WITHOUT_FLOCI,
} from "../../src/shared/constants.ts";
import type { AiStatus } from "../../src/shared/hooks/useAiStatus.ts";
import { navGroups } from "../../src/shared/navGroups.ts";
import { rankServices } from "../../src/shared/serviceRanking.ts";

const AI_IDS = [AI_SERVICE_ID, BEDROCK_SERVICE_ID];

let status: AiStatus;

vi.mock("../../src/shared/hooks/useAiStatus.ts", () => ({ useAiStatus: () => status }));

const render = (component: FunctionComponent, url = AI_OVERVIEW_PATH) =>
  renderToStaticMarkup(
    createElement(MemoryRouter, { initialEntries: [url] }, createElement(component)),
  );

// Code blocks split their text into highlighted spans
const textOf = (html: string) => html.replace(/<[^>]+>/g, "");

const openSections = (url: string) =>
  [...render(GoodToKnow, url).matchAll(/aria-expanded="(true|false)"/g)].map(
    ([, expanded]) => expanded === "true",
  );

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

describe("AI Overview", () => {
  it("says how to start the AI service while it is off", () => {
    status = { state: "off" };
    const html = render(GetStarted);

    expect(html).toContain("AI service isn&#x27;t running");
    expect(textOf(html)).toContain(AI_START_COMMAND);
    expect(html).not.toContain(BEDROCK_PATH);
  });

  it("shows the mode and the way to Bedrock while it runs", () => {
    status = { state: "running", version: "dev", mode: "stub" };
    const html = render(GetStarted);

    expect(html).toContain(">stub<");
    expect(html).toContain(`href="${BEDROCK_PATH}"`);
    expect(textOf(html)).not.toContain(AI_START_COMMAND);
  });

  it("says how an app and a Lambda reach the AI service, also while it is off", () => {
    status = { state: "off" };
    const text = textOf(render(GoodToKnow));

    for (const fact of [HOST_ENV_LINE, COMPOSE_ENV_LINE, LAMBDA_ENV_LINE, FLOCI_ANSWER_START]) {
      expect(text).toContain(fact);
    }
  });

  it("opens only the section that the address names", () => {
    expect(openSections(AI_OVERVIEW_PATH)).toEqual([false, false]);
    expect(openSections(sectionPath(CONNECT_SECTION))).toEqual([true, false]);
    expect(openSections(sectionPath(NOT_SUPPORTED_SECTION))).toEqual([false, true]);
  });
});
