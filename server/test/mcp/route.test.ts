import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import {
  CLIENT_CAPABILITIES_META_KEY,
  CLIENT_INFO_META_KEY,
  PROTOCOL_VERSION_META_KEY,
  SERVER_INFO_META_KEY,
} from "@modelcontextprotocol/server";
import { createApp } from "../../src/app.ts";
import { loadConfig } from "../../src/config.ts";
import { MCP_MAX_FILE_BYTES } from "../../src/mcp/constants.ts";
import { FLOCI_DOWN_MESSAGE } from "../../src/mcp/result.ts";

const FLOCI_ANSWERS: Record<string, unknown> = {
  "/_floci/info": { version: "2.6.0" },
  "/_floci/health": { services: { sqs: "running" } },
};
/** 2025 protocol client (no 2026-07-28 envelope): the SDK serves it on the stateless path. */
const PROTOCOL_VERSION = "2025-06-18";
const S3_BUCKET = "invoices";
const BIG_BINARY_KEY = "scans/2026-11.zip";
const MISSING_KEY = "scans/2026-10.zip";
const BIG_BINARY_BYTES = MCP_MAX_FILE_BYTES + 1;
const PUT_KEY = "scans/2026-12.zip";
const PUT_ETAG = '"5d41402abc4b2a76b9719d911017c592"';

let fakeFloci: http.Server;
let flociUrl: string;

beforeAll(async () => {
  fakeFloci = http.createServer((incoming, outgoing) => {
    outgoing.setHeader("content-type", "application/json");
    outgoing.end(JSON.stringify(FLOCI_ANSWERS[incoming.url ?? ""] ?? {}));
  });
  await new Promise<void>((resolve) => fakeFloci.listen(0, "127.0.0.1", resolve));
  flociUrl = `http://127.0.0.1:${(fakeFloci.address() as AddressInfo).port}`;
});
afterAll(() => fakeFloci.close());

const CONSOLE_VERSION = "9.9.9";

const appFor = (endpoint = flociUrl) =>
  createApp(loadConfig({ AWS_ENDPOINT_URL: endpoint, CONSOLE_VERSION }));

/** The JSON-RPC result is in the SSE "data:" line (or is the whole body when the SDK returns JSON). */
const rpcBody = (response: request.Response) => {
  const data = response.text.split("\n").find((line) => line.startsWith("data: "));
  return JSON.parse(data ? data.slice("data: ".length) : response.text);
};

function rpc(method: string, params: object, { query = "", app = appFor(), host = "" } = {}) {
  const call = request(app)
    .post(`/mcp${query}`)
    .set("accept", "application/json, text/event-stream")
    .set("mcp-protocol-version", PROTOCOL_VERSION)
    .send({ jsonrpc: "2.0", id: 1, method, params });

  return host ? call.set("host", host) : call;
}

describe("POST /mcp", () => {
  it("answers initialize with the server name", async () => {
    const response = await rpc("initialize", {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: "test", version: "1" },
    });
    expect(response.status).toBe(200);
    expect(rpcBody(response).result.serverInfo).toMatchObject({
      name: "local-console",
      version: CONSOLE_VERSION,
    });
  });

  it("lists only the tools of the groups in ?services=", async () => {
    const response = await rpc("tools/list", {}, { query: "?services=floci" });
    const names = rpcBody(response).result.tools.map((tool: { name: string }) => tool.name);
    expect(names).toEqual(["floci_read_status"]);
  });

  it("rejects an unknown group with a JSON-RPC error naming the valid ones", async () => {
    const response = await rpc("tools/list", {}, { query: "?services=nope" });
    expect(response.status).toBe(400);
    expect(response.body.error.message).toMatch(/nope.*floci, reset, sqs, ses/);
  });

  it("advertises the S3 write tools as objects without extra fields", async () => {
    const response = await rpc("tools/list", {}, { query: "?services=s3" });
    const writeTools = rpcBody(response).result.tools.filter(
      (tool: { annotations: { readOnlyHint: boolean } }) => !tool.annotations.readOnlyHint,
    );

    expect(writeTools.map((tool: { name: string }) => tool.name)).toEqual([
      "s3_presign_object",
      "s3_put_object",
      "s3_create_folder",
      "s3_delete_object",
      "s3_transfer_object",
      "s3_update_object",
      "s3_restore_version",
      "s3_create_bucket",
      "s3_empty_bucket",
      "s3_delete_bucket",
      "s3_update_bucket",
      "s3_create_notification",
      "s3_delete_notification",
      "s3_create_lifecycle_rule",
      "s3_delete_lifecycle_rule",
      "s3_abort_multipart_upload",
    ]);
    for (const { inputSchema } of writeTools)
      expect(inputSchema).toMatchObject({
        type: "object",
        properties: expect.any(Object),
        required: expect.any(Array),
        additionalProperties: false,
      });
  });

  it("blocks a request sent by another site (localOnly)", async () => {
    const response = await rpc("tools/list", {}).set("sec-fetch-site", "cross-site");
    expect(response.status).toBe(403);
  });

  it("builds consoleUrl from the Host of the request", async () => {
    const response = await rpc(
      "tools/call",
      { name: "floci_read_status", arguments: {} },
      { host: "127.0.0.1:4000" },
    );
    const { structuredContent } = rpcBody(response).result;
    expect(structuredContent).toMatchObject({ version: "2.6.0", runningServices: 1 });
    expect(structuredContent.services).toBeUndefined();
    expect(structuredContent.consoleUrl).toBe("http://127.0.0.1:4000/");
  });

  it("tells how to start Floci when it doesn't answer", async () => {
    const closed = http.createServer();
    await new Promise<void>((resolve) => closed.listen(0, "127.0.0.1", resolve));
    const { port } = closed.address() as AddressInfo;
    await new Promise((resolve) => closed.close(resolve));

    const response = await rpc(
      "tools/call",
      { name: "floci_read_status", arguments: {} },
      { app: appFor(`http://127.0.0.1:${port}`) },
    );
    const { result } = rpcBody(response);
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(FLOCI_DOWN_MESSAGE);
  });

  it("returns the form message when the input is invalid", async () => {
    const response = await rpc("tools/call", {
      name: "sqs_create_queue",
      arguments: { name: "" },
    });
    const { result } = rpcBody(response);
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Enter a queue name.");
  });
});

describe("POST /mcp from a 2026-07-28 client", () => {
  const MODERN_PROTOCOL_VERSION = "2026-07-28";
  const MODERN_META = {
    [PROTOCOL_VERSION_META_KEY]: MODERN_PROTOCOL_VERSION,
    [CLIENT_INFO_META_KEY]: { name: "test", version: "1" },
    [CLIENT_CAPABILITIES_META_KEY]: {},
  };

  function modernRpc(
    method: string,
    params: { name?: string; arguments?: object } = {},
    query = "",
  ) {
    const call = request(appFor())
      .post(`/mcp${query}`)
      .set("accept", "application/json, text/event-stream")
      .set("mcp-protocol-version", MODERN_PROTOCOL_VERSION)
      .set("mcp-method", method)
      .send({ jsonrpc: "2.0", id: 1, method, params: { ...params, _meta: MODERN_META } });

    return params.name ? call.set("mcp-name", params.name) : call;
  }

  it("answers server/discover with the 2026-07-28 revision and the server name", async () => {
    const { result } = rpcBody(await modernRpc("server/discover"));
    expect(result.supportedVersions).toContain(MODERN_PROTOCOL_VERSION);
    expect(result._meta[SERVER_INFO_META_KEY]).toMatchObject({
      name: "local-console",
      version: CONSOLE_VERSION,
    });
  });

  it("lists only the tools of ?services= and read_only", async () => {
    const response = await modernRpc("tools/list", {}, "?services=sqs&read_only=true");
    const names = rpcBody(response).result.tools.map((tool: { name: string }) => tool.name);
    expect(names).toEqual(["sqs_read_queue", "sqs_peek_message"]);
  });

  it("keeps only ssm_read_parameter with ?services=ssm&read_only=true", async () => {
    const response = await modernRpc("tools/list", {}, "?services=ssm&read_only=true");
    const names = rpcBody(response).result.tools.map((tool: { name: string }) => tool.name);
    expect(names).toEqual(["ssm_read_parameter"]);
  });

  it("keeps only the 2 read tools with ?services=logs&read_only=true", async () => {
    const response = await modernRpc("tools/list", {}, "?services=logs&read_only=true");
    const names = rpcBody(response).result.tools.map((tool: { name: string }) => tool.name);
    expect(names).toEqual(["logs_read_log_group", "logs_read_event"]);
  });

  it("keeps only the 2 read tools with ?services=stepfunctions&read_only=true", async () => {
    const response = await modernRpc("tools/list", {}, "?services=stepfunctions&read_only=true");
    const names = rpcBody(response).result.tools.map((tool: { name: string }) => tool.name);
    expect(names).toEqual(["stepfunctions_read_state_machine", "stepfunctions_read_execution"]);
  });

  it("keeps only cloudformation_read_stack with ?services=cloudformation&read_only=true", async () => {
    const response = await modernRpc("tools/list", {}, "?services=cloudformation&read_only=true");
    const names = rpcBody(response).result.tools.map((tool: { name: string }) => tool.name);
    expect(names).toEqual(["cloudformation_read_stack"]);
  });

  it("keeps only docdb_read_cluster with ?services=docdb&read_only=true", async () => {
    const response = await modernRpc("tools/list", {}, "?services=docdb&read_only=true");
    const names = rpcBody(response).result.tools.map((tool: { name: string }) => tool.name);
    expect(names).toEqual(["docdb_read_cluster"]);
  });

  it("keeps only secretsmanager_read_secret with ?services=secretsmanager&read_only=true", async () => {
    const response = await modernRpc("tools/list", {}, "?services=secretsmanager&read_only=true");
    const names = rpcBody(response).result.tools.map((tool: { name: string }) => tool.name);
    expect(names).toEqual(["secretsmanager_read_secret"]);
  });

  it("keeps only rds_read_database with ?services=rds&read_only=true", async () => {
    const response = await modernRpc("tools/list", {}, "?services=rds&read_only=true");
    const names = rpcBody(response).result.tools.map((tool: { name: string }) => tool.name);
    expect(names).toEqual(["rds_read_database"]);
  });

  it("keeps only the two read tools with ?services=kinesis&read_only=true", async () => {
    const response = await modernRpc("tools/list", {}, "?services=kinesis&read_only=true");
    const names = rpcBody(response).result.tools.map((tool: { name: string }) => tool.name);
    expect(names).toEqual(["kinesis_read_stream", "kinesis_read_record"]);
  });

  it("keeps only kms_read_key with ?services=kms&read_only=true", async () => {
    const response = await modernRpc("tools/list", {}, "?services=kms&read_only=true");
    const names = rpcBody(response).result.tools.map((tool: { name: string }) => tool.name);
    expect(names).toEqual(["kms_read_key"]);
  });

  it("keeps only the two read tools with ?services=elasticache&read_only=true", async () => {
    const response = await modernRpc("tools/list", {}, "?services=elasticache&read_only=true");
    const names = rpcBody(response).result.tools.map((tool: { name: string }) => tool.name);
    expect(names).toEqual(["elasticache_read_cluster", "elasticache_read_key"]);
  });

  it("keeps only the four read tools with ?services=ecs&read_only=true", async () => {
    const response = await modernRpc("tools/list", {}, "?services=ecs&read_only=true");
    const names = rpcBody(response).result.tools.map((tool: { name: string }) => tool.name);
    expect(names).toEqual([
      "ecs_read_cluster",
      "ecs_read_service",
      "ecs_read_task",
      "ecs_read_task_definition",
    ]);
  });

  it("keeps only the read tools with ?services=mq&read_only=true", async () => {
    const response = await modernRpc("tools/list", {}, "?services=mq&read_only=true");
    const names = rpcBody(response).result.tools.map((tool: { name: string }) => tool.name);
    expect(names).toEqual(["mq_read_broker", "mq_read_queue", "mq_read_exchange"]);
  });

  it("keeps only the read tool with ?services=appsync&read_only=true", async () => {
    const response = await modernRpc("tools/list", {}, "?services=appsync&read_only=true");
    const names = rpcBody(response).result.tools.map((tool: { name: string }) => tool.name);
    expect(names).toEqual(["appsync_read_api"]);
  });

  it("keeps only the read tool with ?services=cloudfront&read_only=true", async () => {
    const response = await modernRpc("tools/list", {}, "?services=cloudfront&read_only=true");
    const names = rpcBody(response).result.tools.map((tool: { name: string }) => tool.name);
    expect(names).toEqual(["cloudfront_read_distribution"]);
  });

  it("keeps only the four read tools with ?services=eventbridge&read_only=true", async () => {
    const response = await modernRpc("tools/list", {}, "?services=eventbridge&read_only=true");
    const names = rpcBody(response).result.tools.map((tool: { name: string }) => tool.name);
    expect(names).toEqual([
      "eventbridge_read_bus",
      "eventbridge_read_rule",
      "eventbridge_read_schedule",
      "eventbridge_test_pattern",
    ]);
  });

  it("lists the 23 cognito tools with ?services=cognito", async () => {
    const response = await modernRpc("tools/list", {}, "?services=cognito");
    const names = rpcBody(response).result.tools.map((tool: { name: string }) => tool.name);
    expect(names).toEqual([
      "cognito_read_user_pool",
      "cognito_read_user",
      "cognito_read_group",
      "cognito_read_client",
      "cognito_read_identity_provider",
      "cognito_create_user_pool",
      "cognito_update_user_pool",
      "cognito_delete_user_pool",
      "cognito_create_user",
      "cognito_update_user",
      "cognito_reset_user_password",
      "cognito_sign_out_user",
      "cognito_delete_user",
      "cognito_create_group",
      "cognito_delete_group",
      "cognito_add_group_member",
      "cognito_remove_group_member",
      "cognito_create_client",
      "cognito_update_client",
      "cognito_delete_client",
      "cognito_put_identity_provider",
      "cognito_delete_identity_provider",
      "cognito_sign_in_user",
    ]);
  });

  it("keeps only the five read tools with ?services=cognito&read_only=true", async () => {
    const response = await modernRpc("tools/list", {}, "?services=cognito&read_only=true");
    const names = rpcBody(response).result.tools.map((tool: { name: string }) => tool.name);
    expect(names).toEqual([
      "cognito_read_user_pool",
      "cognito_read_user",
      "cognito_read_group",
      "cognito_read_client",
      "cognito_read_identity_provider",
    ]);
  });

  it("leaves the cognito tools out unless ?services asks for them", async () => {
    const response = await modernRpc("tools/list");
    const names = rpcBody(response).result.tools.map((tool: { name: string }) => tool.name);
    expect(names.filter((name: string) => name.startsWith("cognito_"))).toEqual([]);
  });

  it("keeps only apigateway_read_api with ?services=apigateway&read_only=true", async () => {
    const response = await modernRpc("tools/list", {}, "?services=apigateway&read_only=true");
    const names = rpcBody(response).result.tools.map((tool: { name: string }) => tool.name);
    expect(names).toEqual(["apigateway_read_api"]);
  });

  it("keeps s3_presign_object out with read_only, since a PUT URL writes", async () => {
    const response = await modernRpc("tools/list", {}, "?services=s3&read_only=true");
    const names = rpcBody(response).result.tools.map((tool: { name: string }) => tool.name);
    expect(names).toEqual(["s3_read_bucket", "s3_read_object", "s3_get_object"]);
  });

  it("calls a tool and returns structured content", async () => {
    const response = await modernRpc("tools/call", { name: "floci_read_status", arguments: {} });
    const { structuredContent } = rpcBody(response).result;
    expect(structuredContent).toMatchObject({ version: "2.6.0", runningServices: 1 });
    expect(structuredContent.services).toBeUndefined();
  });

  it("returns the form message when the input is invalid", async () => {
    const response = await modernRpc("tools/call", {
      name: "sqs_create_queue",
      arguments: { name: "" },
    });
    const { result } = rpcBody(response);
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Enter a queue name.");
  });

  it("rejects an unknown group with the valid ones", async () => {
    const response = await modernRpc("tools/list", {}, "?services=nope");
    expect(response.status).toBe(400);
    expect(response.body.error.message).toMatch(/nope.*floci, reset, sqs, ses/);
  });

  it("explains a call to a tool the URL leaves out", async () => {
    const response = await modernRpc("tools/call", {
      name: "ssm_read_parameter",
      arguments: { method: "list" },
    });
    expect(rpcBody(response).error.message).toContain("Add ssm to ?services=");

    const readOnly = await modernRpc(
      "tools/call",
      { name: "sqs_delete_queue", arguments: { names: ["a"] } },
      "?services=sqs&read_only=true",
    );
    expect(rpcBody(readOnly).error.message).toContain("read_only=true");
  });
});

describe("S3 tools through the S3 wiring", () => {
  let fakeS3: http.Server;
  let s3Url: string;
  const s3Requests: string[] = [];
  let putHeaders: http.IncomingHttpHeaders = {};

  beforeAll(async () => {
    fakeS3 = http.createServer((incoming, outgoing) => {
      const { pathname } = new URL(incoming.url ?? "/", s3Url);
      s3Requests.push(`${incoming.method} ${pathname}`);
      if (incoming.method === "PUT") {
        putHeaders = incoming.headers;
        outgoing.setHeader("etag", PUT_ETAG);
        outgoing.end();
        return;
      }
      if (pathname !== `/${S3_BUCKET}/${BIG_BINARY_KEY}`) {
        outgoing.statusCode = 404;
        outgoing.end();
        return;
      }
      outgoing.setHeader("content-type", "application/octet-stream");
      outgoing.setHeader("content-length", BIG_BINARY_BYTES);
      outgoing.end(Buffer.alloc(BIG_BINARY_BYTES));
    });
    await new Promise<void>((resolve) => fakeS3.listen(0, "127.0.0.1", resolve));
    s3Url = `http://127.0.0.1:${(fakeS3.address() as AddressInfo).port}`;
  });
  afterAll(() => fakeS3.close());
  beforeEach(() => {
    s3Requests.length = 0;
    putHeaders = {};
  });

  it("refuses a binary file over the MCP limit without reading its body", async () => {
    const response = await rpc(
      "tools/call",
      { name: "s3_get_object", arguments: { bucket: S3_BUCKET, key: BIG_BINARY_KEY } },
      { app: appFor(s3Url), host: "127.0.0.1:4000" },
    );

    const { result } = rpcBody(response);
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(
      `File is too large for MCP, use the console: http://127.0.0.1:4000/s3/buckets/${S3_BUCKET}/object?key=scans%2F2026-11.zip`,
    );
    expect(s3Requests).toContain(`HEAD /${S3_BUCKET}/${BIG_BINARY_KEY}`);
    expect(s3Requests).not.toContain(`GET /${S3_BUCKET}/${BIG_BINARY_KEY}`);
  });

  it("names the object and bucket when the key doesn't exist", async () => {
    const response = await rpc(
      "tools/call",
      { name: "s3_get_object", arguments: { bucket: S3_BUCKET, key: MISSING_KEY } },
      { app: appFor(s3Url) },
    );

    const { result } = rpcBody(response);
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(
      `Object ${MISSING_KEY} doesn't exist in bucket ${S3_BUCKET}.`,
    );
  });

  const putObject = (bytes: number, options: object = {}) =>
    rpc(
      "tools/call",
      {
        name: "s3_put_object",
        arguments: {
          bucket: S3_BUCKET,
          key: PUT_KEY,
          contentBase64: Buffer.alloc(bytes).toString("base64"),
          ...options,
        },
      },
      { app: appFor(s3Url), host: "127.0.0.1:4000" },
    );

  it("refuses a put over the MCP limit with the upload page link, before calling S3", async () => {
    const { result } = rpcBody(await putObject(MCP_MAX_FILE_BYTES + 1));

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(
      `File is too large for MCP, use the console: http://127.0.0.1:4000/s3/buckets/${S3_BUCKET}/upload`,
    );
    expect(s3Requests).not.toContain(`PUT /${S3_BUCKET}/${PUT_KEY}`);
  });

  it("puts a file of exactly the MCP limit", async () => {
    const { result } = rpcBody(await putObject(MCP_MAX_FILE_BYTES));

    expect(result.structuredContent).toMatchObject({ key: PUT_KEY, eTag: PUT_ETAG });
    expect(s3Requests).toContain(`PUT /${S3_BUCKET}/${PUT_KEY}`);
  });

  it("sends no encryption header for a default put", async () => {
    await putObject(1);

    expect(s3Requests).toContain(`PUT /${S3_BUCKET}/${PUT_KEY}`);
    expect(putHeaders["x-amz-server-side-encryption"]).toBeUndefined();
  });

  it("sends SSE-KMS with the key for encryption sse-kms", async () => {
    await putObject(1, { encryption: "sse-kms", kmsKeyId: "alias/invoices-key" });

    expect(putHeaders).toMatchObject({
      "x-amz-server-side-encryption": "aws:kms",
      "x-amz-server-side-encryption-aws-kms-key-id": "alias/invoices-key",
    });
  });

  it("sends the SDK default Content-Type for an empty contentType", async () => {
    await putObject(1, { contentType: "" });

    expect(putHeaders["content-type"]).toBe("application/octet-stream");
  });
});
