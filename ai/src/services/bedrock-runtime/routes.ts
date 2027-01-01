import { Hono } from "hono";
import { z } from "zod";
import { AwsError } from "../../aws/errors.ts";
import { UNSUPPORTED_OPERATIONS } from "../../constants.ts";
import type { ChatModel } from "../../models/types.ts";
import { converse } from "./converse.ts";
import { converseSchema } from "./schemas.ts";

const NOT_JSON_MESSAGE = "The request body is not valid JSON.";

export const unsupportedRoutes = new Hono();
for (const [action, operation] of Object.entries(UNSUPPORTED_OPERATIONS)) {
  unsupportedRoutes.post(`/model/:modelId/${action}`, () => {
    throw new AwsError("ValidationException", `${operation} is not supported yet.`);
  });
}

export function converseRoutes(model: ChatModel) {
  return new Hono().post("/model/:modelId/converse", async (context) => {
    // Caught here: a SyntaxError quotes the body, and onError would log it
    const body: unknown = await context.req.json().catch(() => {
      throw new AwsError("ValidationException", NOT_JSON_MESSAGE);
    });
    const request = converseSchema.safeParse(body);
    if (!request.success) {
      throw new AwsError("ValidationException", z.prettifyError(request.error));
    }
    return context.json(await converse(model, context.req.param("modelId"), request.data));
  });
}
