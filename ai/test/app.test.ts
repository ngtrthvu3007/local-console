import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.ts";
import { AwsError } from "../src/aws/errors.ts";
import { DEV_VERSION, MAX_BODY_BYTES } from "../src/constants.ts";
import { createListener } from "../src/listener.ts";
import { stubModel } from "../src/models/stub.ts";
import { http2Call, listenOnFreePort, SOCKET_TEST_TIMEOUT_MS } from "./helpers.ts";

const METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"];

const newApp = () => createApp({ model: stubModel, version: DEV_VERSION });

const errorHeaders = (response: Response) => ({
  status: response.status,
  type: response.headers.get("x-amzn-errortype"),
});

afterEach(() => vi.restoreAllMocks());

describe("createApp", () => {
  it.each(["http://localhost:3701", "http://evil.example", "null", ""])(
    "refuses every method with Origin %j, without CORS headers",
    async (origin) => {
      for (const method of METHODS) {
        const response = await newApp().request("/model/m/converse", {
          method,
          headers: { origin },
        });
        expect(errorHeaders(response)).toEqual({
          status: 403,
          type: "AccessDeniedException",
        });
        expect(response.headers.get("access-control-allow-origin")).toBeNull();
      }
    },
  );

  it("gives its version and the mode of its model on the status route", async () => {
    const app = createApp({ model: stubModel, version: "1.4.0" });
    const response = await app.request("/_ai/status");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ version: "1.4.0", mode: "stub" });
  });

  it("names the method and path of an unknown route in an AWS error", async () => {
    const response = await newApp().request("/knowledgebases?max=1", { method: "PUT" });
    expect(errorHeaders(response)).toEqual({
      status: 404,
      type: "ResourceNotFoundException",
    });
    expect(await response.json()).toEqual({
      message: "PUT /knowledgebases isn't an API of the AI service.",
    });
  });

  const converseOfLength = (bytes: number, headers: Record<string, string> = {}) =>
    newApp().request("/model/m/converse", {
      method: "POST",
      headers: { "content-length": String(bytes), ...headers },
      body: "x",
    });

  it("refuses a body over 100 MiB, after it checked Origin", async () => {
    const tooLarge = await converseOfLength(MAX_BODY_BYTES + 1);
    expect(errorHeaders(tooLarge)).toEqual({ status: 400, type: "ValidationException" });
    expect(await tooLarge.json()).toEqual({ message: "The request body is over 100 MiB." });

    const fromPage = await converseOfLength(MAX_BODY_BYTES + 1, { origin: "http://evil.example" });
    expect(fromPage.status).toBe(403);
    // At the limit the route reads the body, which here is not JSON
    const atLimit = await converseOfLength(MAX_BODY_BYTES);
    expect(await atLimit.json()).toEqual({ message: "The request body is not valid JSON." });
  });

  it(
    "answers after a body that has no Content-Length, over a real socket",
    { timeout: SOCKET_TEST_TIMEOUT_MS },
    async () => {
      const { server, close } = createListener(newApp().fetch);
      const port = await listenOnFreePort(server);
      const headers = { ":method": "POST", ":path": "/nope" };
      const response = await http2Call(port, headers, Buffer.alloc(1024 * 1024));
      expect(response.headers[":status"]).toBe(404);
      await close();
    },
  );

  it("answers an AwsError with its status, type and message", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const app = newApp();
    app.get("/throttled", () => {
      throw new AwsError("ThrottlingException", "Slow down.");
    });
    const response = await app.request("/throttled");
    expect(errorHeaders(response)).toEqual({
      status: 429,
      type: "ThrottlingException",
    });
    expect(await response.json()).toEqual({ message: "Slow down." });
    expect(log).not.toHaveBeenCalled();
  });

  it("hides an unexpected error from the caller and logs it", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const failure = new Error("secret detail");
    const app = newApp();
    app.get("/broken", () => {
      throw failure;
    });
    const response = await app.request("/broken");
    expect(errorHeaders(response)).toEqual({
      status: 500,
      type: "InternalServerException",
    });
    expect(await response.json()).toEqual({
      message: "The AI service hit an unexpected error. See its log.",
    });
    expect(log).toHaveBeenCalledWith(failure);
  });
});
