import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import http from "node:http";

function retinaApiBridge(): Plugin {
  return {
    name: "retinax-fastapi-bridge",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url || "";
        const isRetinaApi =
          url === "/api/health" ||
          url.startsWith("/api/retina/") ||
          url.startsWith("/api/telemedicine/");
        if (!isRetinaApi) return next();

        const proxyReq = http.request(
          {
            hostname: "127.0.0.1",
            port: 8000,
            path: url,
            method: req.method,
            headers: req.headers,
          },
          (proxyRes) => {
            res.writeHead(proxyRes.statusCode || 200, proxyRes.headers);
            proxyRes.pipe(res, { end: true });
          },
        );
        proxyReq.on("error", () => {
          // FastAPI server is offline: respond 200 offline marker so browser triggers local fallback without 502 console noise
          if (!res.headersSent) {
            res.statusCode = 200;
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ offline: true, backendConnected: false }));
          }
        });
        req.pipe(proxyReq, { end: true });
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwind(), retinaApiBridge()],
});
