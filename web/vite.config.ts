import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const server = { target: "http://localhost:3701" };

export default defineConfig({
  plugins: [react()],
  resolve: { tsconfigPaths: true },
  // Trailing "/": a bare "/api" prefix would also proxy the SPA route "/apigateway/*"
  server: { proxy: { "/api/": server, "/aws": server } },
});
