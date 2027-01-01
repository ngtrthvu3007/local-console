import { once } from "node:events";
import http2 from "node:http2";
import type net from "node:net";

export const LOOPBACK = "127.0.0.1";
// Only a guard against a hang: on a loaded machine Node takes tens of seconds to start
export const SOCKET_TEST_TIMEOUT_MS = 120_000;

export async function listenOnFreePort(server: net.Server) {
  server.listen(0, LOOPBACK);
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("The server has no port");
  return address.port;
}

export async function http2Call(port: number, headers: http2.OutgoingHttpHeaders, body?: Buffer) {
  const session = http2.connect(`http://${LOOPBACK}:${port}`);
  try {
    const stream = session.request(headers, { endStream: false });
    stream.end(body);
    const [responseHeaders] = await once(stream, "response");
    let text = "";
    for await (const chunk of stream) text += chunk;
    return { headers: responseHeaders, text };
  } finally {
    // close() is graceful: a server closing right after would reset the session
    session.destroy();
  }
}
