import { getRequestListener } from "@hono/node-server";
import http from "node:http";
import http2 from "node:http2";
import net from "node:net";

type FetchCallback = Parameters<typeof getRequestListener>[0];

// How the HTTP/2 preface begins: without TLS, nothing else tells the two protocols apart
const HTTP2_START = "PRI";

export function createListener(fetch: FetchCallback) {
  const answer = getRequestListener(fetch);
  // Set here, not in the app: the library answers a bad Host or path without calling it
  const onRequest = (...[request, response]: Parameters<typeof answer>) => {
    response.setHeader("X-Content-Type-Options", "nosniff");
    void answer(request, response);
  };
  const httpServer = http.createServer(onRequest);
  const http2Server = http2.createServer(onRequest);
  const sockets = new Set<net.Socket>();

  const server = net.createServer({ pauseOnConnect: true }, (socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.on("error", () => socket.destroy());
    let head = Buffer.alloc(0);
    const route = () => {
      const chunk: Buffer | null = socket.read();
      if (!chunk) return socket.destroy();
      head = Buffer.concat([head, chunk]);
      const start = head.toString("latin1", 0, HTTP2_START.length);
      // "P" alone can still become POST, PUT or PRI
      if (start.length < HTTP2_START.length && HTTP2_START.startsWith(start)) {
        socket.once("readable", route);
        return;
      }
      socket.unshift(head);
      (start === HTTP2_START ? http2Server : httpServer).emit("connection", socket);
    };
    socket.once("readable", route);
    // pauseOnConnect leaves the handle stopped: this starts it without flowing
    socket.resume();
    socket.pause();
  });

  // server.close() alone waits for idle HTTP/2 clients to leave
  const close = () =>
    new Promise<void>((resolve) => {
      server.close(() => resolve());
      for (const socket of sockets) socket.destroy();
    });

  return { server, close };
}
