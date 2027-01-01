import { createApp } from "./app.ts";
import { loadConfig, type Config } from "./config.ts";
import { createListener } from "./listener.ts";
import { stubModel } from "./models/stub.ts";

const EXIT_FAILURE = 1;

let config: Config;
try {
  config = loadConfig();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(EXIT_FAILURE);
}

const { server, close } = createListener(
  createApp({ model: stubModel, version: config.AI_VERSION }).fetch,
);
server.listen(config.PORT, config.HOST, () => {
  console.log(`Local Console AI service on http://${config.HOST}:${config.PORT}`);
});

process.once("SIGTERM", () => void close().then(() => process.exit()));
