import { describe, expect, it, vi } from "vitest";
import { AUTH_TYPES, QUERY_ALERTS } from "#services/appsync/constants.ts";
import { graphqlRequest, runGraphql } from "#services/appsync/graphqlRequest.ts";

const REGION = "ap-southeast-1";
const PROXY = "http://localhost:3701/aws";
const input = {
  graphqlUri: "http://localhost.floci.io:4566/v1/apis/a1/graphql",
  proxyBase: PROXY,
  flociInternalUrl: "http://floci:4566",
  body: "{}",
};
const URL_THROUGH_PROXY = `${PROXY}/v1/apis/a1/graphql`;

describe("graphqlRequest", () => {
  it("sends the API key header", async () => {
    expect(
      await graphqlRequest({ ...input, auth: { type: AUTH_TYPES.apiKey, key: "da2-x" } }),
    ).toEqual({
      url: URL_THROUGH_PROXY,
      headers: { "content-type": "application/json", "x-api-key": "da2-x" },
    });
  });

  it("sends the Cognito token as the authorization header", async () => {
    expect(
      await graphqlRequest({ ...input, auth: { type: AUTH_TYPES.cognito, token: "t" } }),
    ).toEqual({
      url: URL_THROUGH_PROXY,
      headers: { "content-type": "application/json", authorization: "t" },
    });
  });

  it.each(["http://floci:4566", "https://floci"])(
    "signs IAM queries for %s without a host header",
    async (flociInternalUrl) => {
      const { url, headers } = await graphqlRequest({
        ...input,
        flociInternalUrl,
        auth: { type: AUTH_TYPES.iam, region: REGION },
      });
      expect(url).toBe(URL_THROUGH_PROXY);
      expect(headers.authorization).toMatch(/^AWS4-HMAC-SHA256 /);
      expect(headers.authorization).toContain(`/${REGION}/appsync/aws4_request`);
      expect(headers["content-type"]).toBe("application/json");
      expect(headers["x-amz-date"]).toBeDefined();
      expect(headers.host).toBeUndefined();
    },
  );

  it("signs IAM queries for the host the proxy forwards to, not the host in uris.GRAPHQL", async () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 3) });
    const authorization = async (graphqlUri: string, flociInternalUrl: string) => {
      const { headers } = await graphqlRequest({
        graphqlUri,
        flociInternalUrl,
        proxyBase: "http://localhost:4500/aws",
        body: "{}",
        auth: { type: "AWS_IAM", region: REGION },
      });
      return headers.authorization;
    };

    try {
      const signed = await authorization(input.graphqlUri, "http://localhost.floci.io:4566");
      expect(
        await authorization(
          "http://localhost:4566/v1/apis/a1/graphql",
          "http://localhost.floci.io:4566",
        ),
      ).toBe(signed);
      expect(await authorization(input.graphqlUri, "http://172.28.0.2:4566")).not.toBe(signed);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("runGraphql", () => {
  const api = { uris: { GRAPHQL: input.graphqlUri } };
  const key = { type: AUTH_TYPES.apiKey, key: "da2-x" } as const;

  function setup(status = 200, text = '{"data":{}}') {
    const sent: { url: string; body: Record<string, unknown> }[] = [];
    const fetcher = (async (url: string, init: RequestInit) => {
      sent.push({ url, body: JSON.parse(String(init.body)) });
      return new Response(text, { status });
    }) as unknown as typeof fetch;
    const run = (query: string, rest: { operationName?: string; variables?: object } = {}) =>
      runGraphql(
        {
          api,
          query,
          auth: key,
          proxyBase: PROXY,
          flociInternalUrl: input.flociInternalUrl,
          operationName: rest.operationName,
          variables: rest.variables && { ...rest.variables },
        },
        fetcher,
      );

    return { sent, run };
  }

  const TWO = "query A { a } mutation B { b }";

  it("runs the first operation unless one is named", async () => {
    const { sent, run } = setup();
    await run(TWO);
    await run(TWO, { operationName: "B" });
    expect(sent.map(({ body }) => body.operationName)).toEqual(["A", "B"]);
    expect(sent[0].url).toBe(URL_THROUGH_PROXY);
  });

  it("never swaps an unknown name for the first operation, which may change data", async () => {
    const { sent, run } = setup();
    await run("mutation A { a } query B { b }", { operationName: "Nope" });
    expect(sent[0].body.operationName).toBe("Nope");
  });

  it("refuses the subscription it would run, without calling Floci", async () => {
    const { sent, run } = setup();
    await expect(run("subscription S { s }")).rejects.toThrow(QUERY_ALERTS.subscription);
    await expect(run("query A { a } subscription S { s }", { operationName: "S" })).rejects.toThrow(
      QUERY_ALERTS.subscription,
    );
    expect(sent).toEqual([]);

    await run("query A { a } subscription S { s }");
    expect(sent).toHaveLength(1);
  });

  it("returns the response as text, with a hint for the status", async () => {
    const ok = setup();
    expect(await ok.run("{ a }", { variables: { id: 1 } })).toEqual({
      status: 200,
      ms: expect.any(Number),
      text: '{"data":{}}',
      alert: undefined,
    });
    expect(ok.sent[0].body).toEqual({ query: "{ a }", variables: { id: 1 } });

    expect(await setup(401, "no").run("{ a }")).toMatchObject({
      status: 401,
      text: "no",
      alert: QUERY_ALERTS.unauthorized,
    });
  });
});
