import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import http from "node:http";
import http2 from "node:http2";
import net from "node:net";
import { networkInterfaces } from "node:os";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { http2Call, listenOnFreePort, LOOPBACK, SOCKET_TEST_TIMEOUT_MS } from "./helpers.ts";

const ENTRY = fileURLToPath(new URL("../src/index.ts", import.meta.url));
const STOP_LIMIT_MS = 2000;

const lanAddress = Object.values(networkInterfaces())
  .flat()
  .find((address) => address?.family === "IPv4" && !address.internal)?.address;

const running: ChildProcess[] = [];
afterEach(() => {
  for (const child of running.splice(0)) child.kill("SIGKILL");
});

function run(settings: NodeJS.ProcessEnv) {
  const { HOST: _, ...environment } = process.env;
  const child = spawn(process.execPath, [ENTRY], { env: { ...environment, ...settings } });
  running.push(child);
  return child;
}

async function freePort() {
  const server = net.createServer();
  const port = await listenOnFreePort(server);
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function startService(settings: NodeJS.ProcessEnv = {}) {
  const port = await freePort();
  const child = run({ ...settings, PORT: String(port) });
  // The first line is printed once the port is open
  await once(child.stdout, "data");
  return { child, port };
}

async function http1Status(port: number, headers: http.OutgoingHttpHeaders) {
  const request = http.get({ host: LOOPBACK, port, path: "/nope", headers, agent: false });
  const [response] = await once(request, "response");
  response.resume();
  return response.statusCode;
}

describe("the AI service process", { timeout: SOCKET_TEST_TIMEOUT_MS }, () => {
  it("answers HTTP/1.1 and h2c on PORT, and refuses an empty Origin on both", async () => {
    const { port } = await startService();
    expect(await http1Status(port, {})).toBe(404);
    expect(await http1Status(port, { origin: "" })).toBe(403);
    const plain = await http2Call(port, { ":path": "/nope" });
    expect(plain.headers[":status"]).toBe(404);
    const fromPage = await http2Call(port, { ":path": "/nope", origin: "" });
    expect(fromPage.headers[":status"]).toBe(403);
  });

  it("gives AI_VERSION and the stub mode on the status route", async () => {
    const { port } = await startService({ AI_VERSION: "1.2.3" });
    const response = await fetch(`http://${LOOPBACK}:${port}/_ai/status`);
    expect(await response.json()).toEqual({ version: "1.2.3", mode: "stub" });
  });

  it.skipIf(!lanAddress)("listens on 127.0.0.1 only without HOST", async () => {
    const { port } = await startService();
    const client = net.connect(port, lanAddress);
    await expect(once(client, "connect")).rejects.toMatchObject({ code: "ECONNREFUSED" });
  });

  it("exits with code 0 at once on SIGTERM, with an idle h2c client connected", async () => {
    const { child, port } = await startService();
    const session = http2.connect(`http://${LOOPBACK}:${port}`);
    session.on("error", () => {});
    await once(session, "remoteSettings");

    const started = performance.now();
    child.kill("SIGTERM");
    const [code] = await once(child, "exit");
    expect(code).toBe(0);
    expect(performance.now() - started).toBeLessThan(STOP_LIMIT_MS);
    session.destroy();
  });

  it("exits with code 1 and names PORT when it is invalid", async () => {
    const child = run({ PORT: "abc" });
    let errors = "";
    child.stderr.on("data", (chunk) => (errors += chunk));
    const [code] = await once(child, "close");
    expect(code).toBe(1);
    expect(errors).toContain("Invalid configuration");
    expect(errors).toContain("PORT");
  });
});
