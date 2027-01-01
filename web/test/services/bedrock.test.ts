import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { services } from "../../src/registry.ts";
import { BedrockPage } from "../../src/services/bedrock/pages/BedrockPage.tsx";
import type { CodeSnippet } from "../../src/shared/components/code/CodeSnippet.tsx";
import {
  AI_START_COMMAND,
  BEDROCK_SERVICE_ID,
  CHECK_DATA_GUIDE_URL,
} from "../../src/shared/constants.ts";
import type { AiStatus } from "../../src/shared/hooks/useAiStatus.ts";
import { rankServices } from "../../src/shared/serviceRanking.ts";

let status: AiStatus;

vi.mock("../../src/shared/hooks/useAiStatus.ts", () => ({ useAiStatus: () => status }));
vi.mock("../../src/shared/components/PinServiceButton.tsx", () => ({
  PinServiceButton: () => null,
}));
// Only the copy button reads `code`, so the block shows what a click copies
vi.mock("../../src/shared/components/code/CodeSnippet.tsx", () => ({
  CodeSnippet: ({ code, copyLabel }: ComponentProps<typeof CodeSnippet>) =>
    createElement("pre", { title: copyLabel }, code),
}));

const render = (current: AiStatus) => {
  status = current;
  return renderToStaticMarkup(createElement(MemoryRouter, null, createElement(BedrockPage)));
};

const copiedLines = (html: string) =>
  [...html.matchAll(/<pre title="[^"]*">([^<]*)<\/pre>/g)].map((match) => match[1]);

const RUNNING: AiStatus = { state: "running", version: "dev", mode: "stub" };

describe("Bedrock page", () => {
  it("shows how to turn AI on, without blaming Floci, while the service is off", () => {
    const html = render({ state: "off" });

    expect(copiedLines(html)).toEqual(["docker compose --profile ai up -d", "COMPOSE_PROFILES=ai"]);
    expect(html).not.toMatch(/floci/i);
    expect(html).not.toContain("Connect your app");
  });

  it("gives the line for each kind of app while the service runs", () => {
    const html = render(RUNNING);

    expect(html).toContain("gives stub answers");
    expect(copiedLines(html)).toEqual([
      "AWS_ENDPOINT_URL_BEDROCK_RUNTIME=http://localhost:3702",
      "AWS_ENDPOINT_URL_BEDROCK_RUNTIME=http://ai:3702",
      "AI_LAMBDA_DOCKER_FLAGS=--env AWS_ENDPOINT_URL_BEDROCK_RUNTIME=http://ai:3702",
      "docker compose --profile ai up -d",
    ]);
  });

  it("says how to check the setup and what breaks it", () => {
    const text = render(RUNNING).replace(/<[^>]+>/g, "");

    for (const fact of [
      "same Docker network",
      ".env",
      "standalone ECS tasks are lost",
      "wins over a variable of the same name",
      "starts with Local Console stub response",
      "Floci stub response",
      "late 2023",
      "60 seconds",
      "read_timeout",
    ]) {
      expect(text).toContain(fact);
    }
  });

  it("warns about data above the start command, which can recreate Floci", () => {
    for (const current of [{ state: "off" }, RUNNING] satisfies AiStatus[]) {
      const html = render(current);
      const warning = html.indexOf(`href="${CHECK_DATA_GUIDE_URL}"`);

      expect(warning, current.state).toBeGreaterThan(-1);
      expect(warning, current.state).toBeLessThan(html.indexOf(AI_START_COMMAND));
    }
  });

  it("offers no setup while the first check is still running", () => {
    expect(copiedLines(render({ state: "checking" }))).toEqual([]);
  });

  it("is found by its AWS name in the console search", () => {
    expect(rankServices(services, "amazon bedrock", []).map((service) => service.id)).toContain(
      BEDROCK_SERVICE_ID,
    );
  });
});
