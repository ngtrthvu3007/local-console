import express, { Router, type Request } from "express";
import { z } from "zod";
import { HTTP_CREATED } from "../../constants.ts";
import {
  createKey,
  listKeys,
  readKey,
  serverInfo,
  setTtl,
  updateKey,
  type WithRedis,
} from "./client.ts";
import {
  createKeyInputSchema,
  cursorSchema,
  deleteKeysSchema,
  keysQuerySchema,
  keyUpdateSchema,
  nameSchema,
  ttlInputSchema,
} from "./contract.ts";

// String edits up to 1 MB; JSON escaping can make the body larger than the value
const BODY_LIMIT = "4mb";

const clusterParams = z.object({ cluster: nameSchema });

const keyQuery = z.object({ name: nameSchema, cursor: cursorSchema });

// Redis data bridge: browsers can't open TCP connections to Redis
export function redisRouter(withRedisFor: (request: Request) => WithRedis): Router {
  const router = Router();
  router.use(express.json({ limit: BODY_LIMIT }));

  router.get("/:cluster/keys", async (request, response) => {
    const { cluster } = clusterParams.parse(request.params);
    const query = keysQuerySchema.parse(request.query);
    response.json(await withRedisFor(request)(cluster, (redis) => listKeys(redis, query)));
  });

  router.post("/:cluster/keys", async (request, response) => {
    const { cluster } = clusterParams.parse(request.params);
    const input = createKeyInputSchema.parse(request.body);
    await withRedisFor(request)(cluster, (redis) => createKey(redis, input));
    response.status(HTTP_CREATED).json({ name: input.name });
  });

  router.post("/:cluster/keys/delete", async (request, response) => {
    const { cluster } = clusterParams.parse(request.params);
    const { names } = deleteKeysSchema.parse(request.body);
    const deleted = await withRedisFor(request)(cluster, (redis) => redis.del(...names));
    response.json({ deleted });
  });

  router.get("/:cluster/key", async (request, response) => {
    const { cluster } = clusterParams.parse(request.params);
    const { name, cursor } = keyQuery.parse(request.query);
    response.json(await withRedisFor(request)(cluster, (redis) => readKey(redis, name, cursor)));
  });

  router.patch("/:cluster/key", async (request, response) => {
    const { cluster } = clusterParams.parse(request.params);
    const { name } = keyQuery.parse(request.query);
    const update = keyUpdateSchema.parse(request.body);
    await withRedisFor(request)(cluster, (redis) => updateKey(redis, name, update));
    response.json({ name });
  });

  router.put("/:cluster/key/ttl", async (request, response) => {
    const { cluster } = clusterParams.parse(request.params);
    const { name } = keyQuery.parse(request.query);
    const { seconds } = ttlInputSchema.parse(request.body);
    await withRedisFor(request)(cluster, (redis) => setTtl(redis, name, seconds));
    response.json({ name, ttl: seconds });
  });

  router.post("/:cluster/flush", async (request, response) => {
    const { cluster } = clusterParams.parse(request.params);
    await withRedisFor(request)(cluster, (redis) => redis.flushdb());
    response.json({ flushed: true });
  });

  router.get("/:cluster/info", async (request, response) => {
    const { cluster } = clusterParams.parse(request.params);
    response.json(await withRedisFor(request)(cluster, serverInfo));
  });

  return router;
}
