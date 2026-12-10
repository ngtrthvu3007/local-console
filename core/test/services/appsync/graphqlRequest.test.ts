import { describe, expect, it } from "vitest";
import { AUTH_TYPES } from "#services/appsync/constants.ts";
import { graphqlRequest } from "#services/appsync/graphqlRequest.ts";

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
});
