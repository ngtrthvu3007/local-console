import { defineConfig } from "vitest/config";

// IT runs black-box against the running console (docker-compose.yml next to this file)
export default defineConfig({
  test: {
    include: ["it/**/*.test.ts"],
    environment: "node",
    // Floci starts new containers for Redis / RabbitMQ / Lambda, which takes tens of seconds
    testTimeout: 180_000,
    hookTimeout: 180_000,
    // Run serially so Docker doesn't start many containers at once
    fileParallelism: false,
  },
});
