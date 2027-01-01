import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseEnv } from "node:util";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";

let fakeFloci: http.Server;
let flociUrl: string;
let lastAuthorization: string | undefined;

beforeAll(async () => {
  fakeFloci = http.createServer((incomingRequest, outgoingResponse) => {
    lastAuthorization = incomingRequest.headers.authorization;
    if (incomingRequest.url === "/_floci/health")
      return outgoingResponse.end('{"status":"running"}');
    outgoingResponse.setHeader("content-type", "application/json");
    outgoingResponse.end(
      JSON.stringify({ method: incomingRequest.method, url: incomingRequest.url }),
    );
  });
  await new Promise<void>((resolve) => fakeFloci.listen(0, "127.0.0.1", resolve));
  flociUrl = `http://127.0.0.1:${(fakeFloci.address() as AddressInfo).port}`;
});
afterAll(() => fakeFloci.close());

const appFor = (endpoint: string) => createApp(loadConfig({ AWS_ENDPOINT_URL: endpoint }));

// A port just opened then closed: nobody listens on it (fetch blocks port 1 as a "bad port")
const closedPort = async () => {
  const server = http.createServer();
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return port;
};

describe("GET /api/health", () => {
  it("is ok when Floci answers", async () => {
    const response = await request(appFor(flociUrl)).get("/api/health");
    expect(response.body).toEqual({
      status: "ok",
      endpoint: flociUrl,
      console: { name: "Local Console", version: "dev" },
    });
  });

  it("tells a foreign Host (sidecar, rebinding) only the status", async () => {
    const response = await request(appFor(flociUrl)).get("/api/health").set("host", "evil.com");
    expect(response.body).toEqual({ status: "ok" });
    const down = await request(appFor("http://127.0.0.1:1"))
      .get("/api/health")
      .set("host", "floci-console");
    expect(down.body).toEqual({ status: "unavailable" });
  });

  it("keeps the details for Host localhost", async () => {
    const response = await request(appFor(flociUrl))
      .get("/api/health")
      .set("host", "localhost:3701");
    expect(response.body).toMatchObject({ endpoint: flociUrl, console: { name: "Local Console" } });
  });

  it("is unavailable with a reason when Floci does not answer", async () => {
    const response = await request(appFor(`http://127.0.0.1:${await closedPort()}`)).get(
      "/api/health",
    );
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      status: "unavailable",
      console: { name: "Local Console", version: "dev" },
      error: expect.stringMatching(/ECONNREFUSED/),
    });
  });

  it("keeps a reason when localhost resolves to IPv4 and IPv6 (AggregateError without message)", async () => {
    const response = await request(appFor(`http://localhost:${await closedPort()}`)).get(
      "/api/health",
    );
    expect(response.body).toMatchObject({
      status: "unavailable",
      error: expect.stringMatching(/ECONNREFUSED/),
    });
  });
});

describe("/aws proxy", () => {
  it("strips /aws and forwards the request to Floci unchanged", async () => {
    const response = await request(appFor(flociUrl)).put("/aws/my-bucket/a.txt?x=1").send("hello");
    expect(response.body).toEqual({ method: "PUT", url: "/my-bucket/a.txt?x=1" });
  });
});

const listenOnLoopback = async (server: http.Server) => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("The test server has no port");
  return `http://127.0.0.1:${address.port}`;
};

describe("/api/ai proxy", () => {
  let unfinished: http.ServerResponse;
  const received: http.IncomingMessage[] = [];
  const fakeAi = http.createServer((incomingRequest, outgoingResponse) => {
    received.push(incomingRequest);
    if (incomingRequest.url === "/unfinished") {
      unfinished = outgoingResponse;
      return void outgoingResponse.write("half");
    }
    outgoingResponse.setHeader("content-type", "application/json");
    outgoingResponse.end('{"version":"dev","mode":"stub"}');
  });
  let aiUrl: string;

  beforeAll(async () => {
    aiUrl = await listenOnLoopback(fakeAi);
  });
  beforeEach(() => {
    received.length = 0;
  });
  afterAll(() => fakeAi.close());

  const appWithAi = (url: string) =>
    createApp(loadConfig({ AWS_ENDPOINT_URL: flociUrl, AI_SERVICE_URL: url }));
  const statusFrom = (url: string, headers: Record<string, string> = {}) =>
    request(appWithAi(url)).get("/api/ai/_ai/status").set("host", "localhost:3701").set(headers);

  it("forwards without /api/ai and without the console's Origin", async () => {
    const response = await statusFrom(aiUrl, { origin: "http://localhost:3701" });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ version: "dev", mode: "stub" });
    expect(received.map(({ url, headers }) => [url, headers.origin])).toEqual([
      ["/_ai/status", undefined],
    ]);
  });

  it("refuses a foreign Origin or Host before the AI service hears of it", async () => {
    const responses = await Promise.all([
      statusFrom(aiUrl, { origin: "http://evil.test" }),
      statusFrom(aiUrl, { origin: "http://localhost:8080" }),
      statusFrom(aiUrl, { host: "evil.test" }),
      statusFrom(aiUrl, { "sec-fetch-site": "cross-site" }),
    ]);
    expect(responses.map((response) => response.status)).toEqual([403, 403, 403, 403]);
    expect(received).toEqual([]);

    await statusFrom(aiUrl);
    expect(received).toHaveLength(1);
  });

  it("cuts the answer off when the AI service dies halfway through it", async () => {
    const appServer = http.createServer(appWithAi(aiUrl));
    // Resolves once the headers are here, so a 502 can no longer be sent
    const response = await fetch(`${await listenOnLoopback(appServer)}/api/ai/unfinished`);
    unfinished.destroy();
    await expect(response.text()).rejects.toThrow();
    appServer.close();
  });

  // .invalid never resolves, like the name "ai" when the compose profile is off
  it.each([
    ["nothing listens", async () => `http://127.0.0.1:${await closedPort()}`],
    ["the name is unknown", async () => "http://ai.invalid:3702"],
  ])("answers 502 when %s, and the rest of the console works", async (_case, urlOfAi) => {
    const url = await urlOfAi();
    const response = await statusFrom(url);
    expect(response.status).toBe(502);
    expect(response.text).toBe("");

    const app = appWithAi(url);
    const others = await Promise.all([
      request(app).get("/api/config"),
      request(app).put("/aws/b/a.txt"),
    ]);
    expect(others.map((other) => other.status)).toEqual([200, 200]);
  });
});

describe("response headers", () => {
  it("forbid framing and don't advertise Express on every response", async () => {
    const app = appFor(flociUrl);
    const responses = await Promise.all([
      request(app).get("/api/health"),
      request(app).get("/api/config"),
      request(app).put("/aws/b/a.txt"),
    ]);
    for (const response of responses) {
      expect(response.headers["content-security-policy"]).toBe("frame-ancestors 'none'");
      expect(response.headers["x-frame-options"]).toBe("DENY");
      expect(response.headers["x-content-type-options"]).toBe("nosniff");
      expect(response.headers["x-powered-by"]).toBeUndefined();
    }
  });
});

describe("response headers on the web app", () => {
  it("also cover the page and the files of the web app", async () => {
    const directory = mkdtempSync(path.join(tmpdir(), "console-static-"));
    writeFileSync(path.join(directory, "index.html"), "<html></html>");
    writeFileSync(path.join(directory, "app.js"), "1");
    const app = createApp(loadConfig({ AWS_ENDPOINT_URL: flociUrl, STATIC_DIR: directory }));

    for (const url of ["/", "/s3/buckets", "/app.js"]) {
      const response = await request(app).get(url);
      expect(response.status, url).toBe(200);
      expect(response.headers["x-content-type-options"], url).toBe("nosniff");
      expect(response.headers["x-frame-options"], url).toBe("DENY");
    }
  });
});

describe("localOnly", () => {
  it("blocks a foreign Origin even without Sec-Fetch-Site", async () => {
    const app = appFor(flociUrl);
    const responses = await Promise.all(
      ["http://evil.test", "http://localhost:8080", "null"].map((origin) =>
        request(app).post("/aws/my-bucket").set("host", "localhost:3701").set("origin", origin),
      ),
    );
    for (const response of responses) {
      expect(response.status).toBe(403);
      expect(response.body.code).toBe("Forbidden");
    }
  });

  it("allows an Origin that matches the Host", async () => {
    const response = await request(appFor(flociUrl))
      .get("/api/config")
      .set("host", "localhost:5173")
      .set("origin", "http://localhost:5173");
    expect(response.status).toBe(200);
  });

  it("blocks a request sent by another site (CSRF)", async () => {
    const response = await request(appFor(flociUrl))
      .post("/aws/my-bucket")
      .set("sec-fetch-site", "cross-site");
    expect(response.status).toBe(403);
    expect(response.body.code).toBe("Forbidden");
  });

  it("blocks a foreign Host (DNS rebinding)", async () => {
    const response = await request(appFor(flociUrl)).get("/api/config").set("host", "evil.test");
    expect(response.status).toBe(403);
  });

  it("allows the console itself, IPv6 localhost and non-browser clients", async () => {
    const app = appFor(flociUrl);
    const sameOrigin = await request(app).get("/api/config").set("sec-fetch-site", "same-origin");
    const ipv6 = await request(app).get("/api/config").set("host", "[::1]:3701");
    const curl = await request(app).get("/api/config");
    expect([sameOrigin.status, ipv6.status, curl.status]).toEqual([200, 200, 200]);
  });

  it("keeps health open for Floci, which calls it by container name", async () => {
    const response = await request(appFor(flociUrl)).get("/api/health").set("host", "console");
    expect(response.body.status).toBe("ok");
  });
});

describe("API", () => {
  it("returns the config for the web app", async () => {
    const response = await request(appFor(flociUrl)).get("/api/config");
    expect(response.body).toEqual({
      region: "ap-southeast-1",
      flociPublicUrl: "http://localhost:4566",
      flociInternalUrl: flociUrl,
      version: "dev",
    });
  });

  it("reports the console version", async () => {
    const app = createApp(loadConfig({ AWS_ENDPOINT_URL: flociUrl, CONSOLE_VERSION: "1.1.0" }));
    const [health, config] = await Promise.all([
      request(app).get("/api/health"),
      request(app).get("/api/config"),
    ]);
    expect(health.body.console).toEqual({ name: "Local Console", version: "1.1.0" });
    expect(config.body.version).toBe("1.1.0");
  });

  it("answers unknown /api routes with a 404 JSON", async () => {
    const response = await request(appFor(flociUrl)).get("/api/nope");
    expect(response.status).toBe(404);
    expect(response.body.code).toBe("NotFound");
  });
});

describe("/api region", () => {
  const signedRegion = () => lastAuthorization?.match(/Credential=[^/]+\/\d+\/([^/]+)\//)?.[1];
  const basicAuth = `Basic ${Buffer.from("admin:admin").toString("base64")}`;

  it("looks Redis clusters and RabbitMQ brokers up in the region the browser sends", async () => {
    const app = appFor(flociUrl);
    await request(app).get("/api/redis/c1/info").set("x-console-region", "us-east-1");
    expect(signedRegion()).toBe("us-east-1");
    await request(app)
      .get("/api/mq/b-1/queues")
      .set("authorization", basicAuth)
      .set("x-console-region", "eu-west-1");
    expect(signedRegion()).toBe("eu-west-1");
  });

  it("uses AWS_REGION without the header", async () => {
    await request(appFor(flociUrl)).get("/api/redis/c1/info");
    expect(signedRegion()).toBe("ap-southeast-1");
  });

  it("rejects a malformed or unknown region", async () => {
    const app = appFor(flociUrl);
    const responses = await Promise.all([
      request(app).get("/api/redis/c1/info").set("x-console-region", "../evil"),
      request(app).get("/api/redis/c1/info").set("x-console-region", "zz-aa-1"),
      request(app)
        .get("/api/mq/b-1/queues")
        .set("authorization", basicAuth)
        .set("x-console-region", "US-EAST-1"),
    ]);
    for (const response of responses) {
      expect(response.status).toBe(400);
      expect(response.body.code).toBe("ValidationError");
    }
  });
});

describe("loadConfig", () => {
  it("defaults to port 3701", () => {
    expect(loadConfig({}).PORT).toBe(3701);
  });

  it("looks for the AI service at http://ai:3702 without AI_SERVICE_URL", () => {
    expect(loadConfig({}).AI_SERVICE_URL).toBe("http://ai:3702");
  });

  it("points npm run dev:server at the AI service of npm run dev:ai", () => {
    const file = readFileSync(new URL("../.env.development", import.meta.url), "utf8");
    expect(loadConfig(parseEnv(file)).AI_SERVICE_URL).toBe("http://localhost:3702");
  });

  it("reports invalid variables clearly", () => {
    expect(() => loadConfig({ PORT: "abc" })).toThrow(/PORT/);
    expect(() => loadConfig({ AWS_ENDPOINT_URL: "not-a-url" })).toThrow(/AWS_ENDPOINT_URL/);
    expect(() => loadConfig({ AI_SERVICE_URL: "not-a-url" })).toThrow(/AI_SERVICE_URL/);
  });
});
