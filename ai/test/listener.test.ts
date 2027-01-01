import { once } from "node:events";
import http from "node:http";
import http2 from "node:http2";
import net from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { createListener } from "../src/listener.ts";
import { http2Call, listenOnFreePort, LOOPBACK, SOCKET_TEST_TIMEOUT_MS } from "./helpers.ts";

const BODY_BYTES = 6 * 1024 * 1024;
const PAUSE_MS = 100;
const CLOSE_LIMIT_MS = 1000;
const FRAME_TYPE_OFFSET = 3;
const SETTINGS_FRAME_TYPE = 4;
const EMPTY_SETTINGS_FRAME = "\0\0\0\x04\0\0\0\0\0";
const HTTP2_PREFACE = `PRI * HTTP/2.0\r\n\r\nSM\r\n\r\n${EMPTY_SETTINGS_FRAME}`;
const HTTP1_POST =
  "POST / HTTP/1.1\r\nHost: localhost\r\nContent-Length: 2\r\nConnection: close\r\n\r\nhi";

const bodyLength = async (request: Request) =>
  new Response(String((await request.arrayBuffer()).byteLength));

const opened: (() => Promise<void>)[] = [];
afterEach(async () => {
  await Promise.all(opened.splice(0).map((close) => close()));
});

async function startListener() {
  const { server, close } = createListener(bodyLength);
  opened.push(close);
  const port = await listenOnFreePort(server);
  const connections = () =>
    new Promise<number>((resolve, reject) =>
      server.getConnections((error, count) => (error ? reject(error) : resolve(count))),
    );
  return { port, connections, close };
}

const post = (port: number, body: string | Buffer<ArrayBuffer>) =>
  fetch(`http://${LOOPBACK}:${port}/`, { method: "POST", body });

// The first bytes of the answer, or nothing when the server hangs up
function sendInTwoParts(port: number, request: string, firstBytes: number) {
  return new Promise<Buffer>((resolve, reject) => {
    const client = net.connect(port, LOOPBACK);
    client.once("data", (data) => {
      resolve(typeof data === "string" ? Buffer.from(data) : data);
      client.destroy();
    });
    client.once("close", () => resolve(Buffer.alloc(0)));
    client.once("error", reject);
    client.write(request.slice(0, firstBytes));
    setTimeout(() => client.write(request.slice(firstBytes)), PAUSE_MS);
  });
}

describe("createListener", { timeout: SOCKET_TEST_TIMEOUT_MS }, () => {
  // SDKs keep the connection: after the hand-over it must go on reading
  it("answers a second HTTP/1.1 request on the same connection", async () => {
    const { port } = await startListener();
    const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
    const clientPorts: number[] = [];
    for (const body of ["one", "three"]) {
      const request = http.request({ host: LOOPBACK, port, method: "POST", agent });
      request.end(body);
      const [response] = await once(request, "response");
      clientPorts.push(response.socket.localPort);
      let text = "";
      for await (const chunk of response) text += chunk;
      expect(text).toBe(String(body.length));
    }
    expect(clientPorts[1]).toBe(clientPorts[0]);
    agent.destroy();
  });

  it("receives a 6 MB body over HTTP/1.1", async () => {
    const { port } = await startListener();
    const response = await post(port, Buffer.alloc(BODY_BYTES));
    expect(response.status).toBe(200);
    expect(await response.text()).toBe(String(BODY_BYTES));
  });

  it("receives a 6 MB body over h2c", async () => {
    const { port } = await startListener();
    const response = await http2Call(port, { ":method": "POST" }, Buffer.alloc(BODY_BYTES));
    expect(response.headers[":status"]).toBe(200);
    expect(response.text).toBe(String(BODY_BYTES));
  });

  // A bad Host or scheme is refused by the library, which doesn't call the handler
  it.each([
    ["localhost", 200],
    ["bad host", 400],
  ])("sends nosniff over HTTP/1.1, Host %j", async (host, status) => {
    const { port } = await startListener();
    const request = http.get({ host: LOOPBACK, port, headers: { host }, agent: false });
    const [response] = await once(request, "response");
    response.resume();
    expect(response.statusCode).toBe(status);
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
  });

  it.each([
    ["http", 200],
    ["ftp", 400],
  ])("sends nosniff over h2c, scheme %j", async (scheme, status) => {
    const { port } = await startListener();
    const response = await http2Call(port, { ":scheme": scheme });
    expect(response.headers[":status"]).toBe(status);
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
  });

  it("waits for the rest of a POST whose first byte arrives alone", async () => {
    const { port } = await startListener();
    const answer = await sendInTwoParts(port, HTTP1_POST, 1);
    expect(answer.toString()).toMatch(/^HTTP\/1\.1 200/);
  });

  it.each([1, 2])("speaks h2c when the preface arrives %i byte(s) first", async (firstBytes) => {
    const { port } = await startListener();
    const answer = await sendInTwoParts(port, HTTP2_PREFACE, firstBytes);
    expect(answer[FRAME_TYPE_OFFSET]).toBe(SETTINGS_FRAME_TYPE);
  });

  it.each(["", "P", "PR"])("drops a client that sends %j and leaves", async (sent) => {
    const { port, connections } = await startListener();
    const client = net.connect(port, LOOPBACK);
    client.resume();
    await once(client, "connect");
    client.end(sent);
    await once(client, "close");
    await expect.poll(connections).toBe(0);
    expect((await post(port, "next")).status).toBe(200);
  });

  it.each(["", "P"])("survives a client that sends %j and resets", async (sent) => {
    const { port, connections } = await startListener();
    const client = net.connect(port, LOOPBACK);
    await once(client, "connect");
    client.write(sent);
    await expect.poll(connections).toBe(1);
    client.resetAndDestroy();
    await expect.poll(connections).toBe(0);
    expect((await post(port, "next")).status).toBe(200);
  });

  it("closes at once with an idle h2c client and a silent one connected", async () => {
    const { port, connections, close } = await startListener();
    const session = http2.connect(`http://${LOOPBACK}:${port}`);
    session.on("error", () => {});
    await once(session, "remoteSettings");
    const silent = net.connect(port, LOOPBACK);
    silent.on("error", () => {});
    await expect.poll(connections).toBe(2);
    opened.length = 0;

    const started = performance.now();
    await close();
    expect(performance.now() - started).toBeLessThan(CLOSE_LIMIT_MS);
    silent.destroy();
    session.destroy();
  });
});
