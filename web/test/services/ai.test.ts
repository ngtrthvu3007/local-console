import { createElement, type FunctionComponent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { services } from "../../src/registry.ts";
import { GetStarted } from "../../src/services/ai/components/GetStarted.tsx";
import { GoodToKnow } from "../../src/services/ai/components/GoodToKnow.tsx";
import { OverviewPage } from "../../src/services/ai/pages/OverviewPage.tsx";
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
} from "../../src/shared/constants.ts";
import type { AiStatus } from "../../src/shared/hooks/useAiStatus.ts";
import { navGroups, worksWithoutFloci } from "../../src/shared/navGroups.ts";
import { rankServices } from "../../src/shared/serviceRanking.ts";

const AI_IDS = [AI_SERVICE_ID, BEDROCK_SERVICE_ID];

let status: AiStatus;

vi.mock("../../src/shared/hooks/useAiStatus.ts", () => ({ useAiStatus: () => status }));
vi.mock("../../src/shared/components/PinServiceButton.tsx", () => ({
  PinServiceButton: () => null,
}));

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
    for (const { href } of pages) expect(worksWithoutFloci(href)).toBe(true);
  });

  it("opens them also with a trailing slash or upper case, and no other page", () => {
    for (const path of ["/bedrock/", "/Bedrock", "/ai/"])
      expect(worksWithoutFloci(path), path).toBe(true);
    for (const path of ["/s3/buckets", "/bedrock/nope"])
      expect(worksWithoutFloci(path), path).toBe(false);
  });
});

describe("AI Overview", () => {
  it("shows every part of the page and its links, also while the service is off", () => {
    status = { state: "off" };
    const html = render(OverviewPage);
    const headings = [...html.matchAll(/<(h[1-3])\b[^>]*>(.*?)<\/\1>/g)].map(
      ([, level, content]) => `${level} ${textOf(content ?? "")}`,
    );

    expect(headings).toEqual([
      "h1 AI on your machine",
      "h2 Get started",
      "h2 How it works",
      "h3 1. Turn on AI",
      "h3 2. Connect your app",
      "h3 3. Get your first answer",
      "h2 Features",
      "h2 Good to know",
      "h3 How apps and Lambda reach the AI service",
      "h3 APIs not supported yet",
    ]);
    for (const path of [
      sectionPath(CONNECT_SECTION),
      sectionPath(NOT_SUPPORTED_SECTION),
      BEDROCK_PATH,
    ]) {
      expect(html).toContain(`href="${path}"`);
    }
    expect([...html.matchAll(/<li>(.*?)<\/li>/g)].map(([, item]) => item)).toEqual(
      expect.arrayContaining([
        "ConverseStream (streaming)",
        "InvokeModel and InvokeModelWithResponseStream",
        "Converse with tool use (toolConfig)",
        "Converse with a document, or any block other than text and image",
      ]),
    );
  });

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
