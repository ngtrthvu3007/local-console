import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app.ts";
import { loadConfig } from "../../src/config.ts";
import { MCP_MAX_FILE_BYTES } from "../../src/mcp/constants.ts";
import { FLOCI_DOWN_MESSAGE } from "../../src/mcp/result.ts";

const FLOCI_ANSWERS: Record<string, unknown> = {
  "/_floci/info": { version: "2.4.0" },
  "/_floci/health": { services: { sqs: "running" } },
};
// 2025 protocol client (no 2026-07-28 envelope): the SDK serves it on the stateless path
const PROTOCOL_VERSION = "2025-06-18";
const S3_BUCKET = "invoices";
const BIG_BINARY_KEY = "scans/2026-11.zip";
const MISSING_KEY = "scans/2026-10.zip";
// Vượt giới hạn 1 byte: file nhị phân này phải bị từ chối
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

const appFor = (endpoint = flociUrl) => createApp(loadConfig({ AWS_ENDPOINT_URL: endpoint }));

// The JSON-RPC result is in the SSE "data:" line (or is the whole body when the SDK returns JSON)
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
    expect(rpcBody(response).result.serverInfo.name).toBe("local-console");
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
      "s3_put_object",
      "s3_create_folder",
      "s3_delete_object",
      "s3_transfer_object",
      "s3_update_object",
      "s3_restore_version",
      "s3_create_bucket",
      "s3_delete_bucket",
      "s3_update_bucket",
      "s3_create_notification",
      "s3_delete_notification",
      "s3_create_lifecycle_rule",
      "s3_delete_lifecycle_rule",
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
    expect(structuredContent).toMatchObject({ version: "2.4.0", services: { sqs: "running" } });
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

describe("S3 tools through the S3 wiring", () => {
  let fakeS3: http.Server;
  let s3Url: string;
  // "METHOD /bucket/key" của mọi request tới S3 giả: chứng minh body không bị đọc
  const s3Requests: string[] = [];
  // Header của PUT gần nhất: kiểm mã hóa và Content-Type thật sự gửi tới S3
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
      // GET cũng trả đủ body: nếu tool đọc body trước khi kiểm tra size thì vẫn bị từ chối,
      // chỉ còn danh sách request bắt được lỗi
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

  // SDK coi "" như không có Content-Type: gửi mặc định, không gửi header rỗng
  it("sends the SDK default Content-Type for an empty contentType", async () => {
    await putObject(1, { contentType: "" });

    expect(putHeaders["content-type"]).toBe("application/octet-stream");
  });
});
