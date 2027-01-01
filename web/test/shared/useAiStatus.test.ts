import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HEALTH_REFRESH_INTERVAL_MS } from "../../src/shared/constants.ts";
import { useAiStatus, type AiStatus } from "../../src/shared/hooks/useAiStatus.ts";

const SERVICE_INFO = { version: "dev", mode: "stub" };
const answers = () => Promise.resolve(Response.json(SERVICE_INFO));
const proxyFails = () => Promise.resolve(new Response(null, { status: 502 }));

const readStatus = (client: QueryClient) => {
  let status: AiStatus | undefined;
  const Probe = () => {
    status = useAiStatus();
    return null;
  };
  renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(Probe)));
  return status;
};

const askService = async (client: QueryClient, respond: () => Promise<Response>) => {
  vi.stubGlobal("fetch", vi.fn(respond));
  await client.getQueryCache().getAll()[0]?.fetch();
  return readStatus(client);
};

describe("useAiStatus", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is checking until the first answer", () => {
    expect(readStatus(new QueryClient())).toEqual({ state: "checking" });
  });

  // An open page hears of a start or a stop only through this
  it("keeps asking while the page is open", () => {
    const client = new QueryClient();
    readStatus(client);

    expect(client.getQueryCache().getAll()[0]?.options).toMatchObject({
      refetchInterval: HEALTH_REFRESH_INTERVAL_MS,
    });
  });

  it("follows the service as it starts and stops", async () => {
    const client = new QueryClient();
    readStatus(client);

    expect(await askService(client, proxyFails)).toEqual({ state: "off" });
    expect(await askService(client, answers)).toEqual({ state: "running", ...SERVICE_INFO });
    expect(await askService(client, proxyFails)).toEqual({ state: "off" });
  });
});
