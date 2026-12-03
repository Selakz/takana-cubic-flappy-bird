import http from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

const ALLOWED_ENDPOINTS = new Set([
  "/health",
  "/level",
  "/execute",
  "/undo",
  "/redo",
  "/reset",
]);

const keepAliveAgent = new http.Agent({
  keepAlive: true,
  maxSockets: 4,
});

function sendJsonError(res: ServerResponse, statusCode: number, error: string): void {
  if (res.headersSent) {
    res.end();
    return;
  }
  const payload = JSON.stringify({ error });
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Content-Length", Buffer.byteLength(payload));
  res.end(payload);
}

function createBridgeProxyMiddleware() {
  return (req: IncomingMessage, res: ServerResponse, next: () => void): void => {
    const rawUrl = req.url ?? "";
    const match = /^\/bridge\/(\d+)(\/[a-zA-Z0-9_-]+)(?:\?.*)?$/.exec(rawUrl);
    if (!match) {
      next();
      return;
    }

    const port = Number.parseInt(match[1], 10);
    const endpoint = match[2];

    if (!Number.isInteger(port) || port < 1024 || port > 65535) {
      sendJsonError(res, 400, "Invalid TAKANA_Cubic RemoteBridge port (expected 1024-65535).");
      return;
    }

    if (!ALLOWED_ENDPOINTS.has(endpoint)) {
      sendJsonError(res, 404, `Endpoint not allowed: ${endpoint}`);
      return;
    }

    const proxyReq = http.request(
      {
        hostname: "127.0.0.1",
        port,
        path: endpoint,
        method: req.method ?? "GET",
        agent: keepAliveAgent,
        headers: {
          "content-type": req.headers["content-type"] ?? "application/json; charset=utf-8",
          accept: "application/json",
        },
      },
      (proxyRes) => {
        res.statusCode = proxyRes.statusCode ?? 502;
        res.setHeader(
          "Content-Type",
          proxyRes.headers["content-type"] ?? "application/json; charset=utf-8",
        );
        res.setHeader("Cache-Control", "no-store");
        proxyRes.pipe(res);
      },
    );

    proxyReq.on("error", (err: NodeJS.ErrnoException) => {
      const message =
        err.code === "ECONNREFUSED"
          ? `Cannot connect to TAKANA_Cubic RemoteBridge at 127.0.0.1:${port}.`
          : `Bridge proxy error: ${err.message}`;
      sendJsonError(res, 502, message);
    });

    req.on("aborted", () => {
      proxyReq.destroy();
    });

    req.pipe(proxyReq);
  };
}

function takanaBridgeProxyPlugin(): Plugin {
  const middleware = createBridgeProxyMiddleware();
  return {
    name: "takana-bridge-proxy",
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}

export default defineConfig({
  plugins: [react(), takanaBridgeProxyPlugin()],
  server: {
    host: "127.0.0.1",
    port: 5173,
  },
  preview: {
    host: "127.0.0.1",
    port: 4173,
  },
});
