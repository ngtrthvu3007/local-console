import { Hono } from "hono";
import { z } from "zod";
import { AwsError } from "../../aws/errors.ts";
import { UNSUPPORTED_OPERATIONS } from "../../constants.ts";
import type { ChatModel } from "../../models/types.ts";
import { converse } from "./converse.ts";
import { converseSchema } from "./schemas.ts";

const NOT_JSON_MESSAGE = "The request body is not valid JSON.";
const TOO_MANY_PROBLEMS_MESSAGE = "The request body has too many invalid fields to list.";
const MAX_LISTED_PROBLEMS = 10;

export const unsupportedRoutes = new Hono();
for (const [action, operation] of Object.entries(UNSUPPORTED_OPERATIONS)) {
  unsupportedRoutes.post(`/model/:modelId/${action}`, () => {
    throw new AwsError("ValidationException", `${operation} is not supported yet.`);
  });
}

// zod passes all its issues to one push() call, which overflows the stack past about 100,000
function validate(body: unknown) {
  try {
    return converseSchema.safeParse(body);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    throw new AwsError("ValidationException", TOO_MANY_PROBLEMS_MESSAGE);
  }
}

export function converseRoutes(model: ChatModel) {
  return new Hono().post("/model/:modelId/converse", async (context) => {
    // Caught here: a SyntaxError quotes the body, and onError would log it
    const body: unknown = await context.req.json().catch(() => {
      throw new AwsError("ValidationException", NOT_JSON_MESSAGE);
    });
    const request = validate(body);
    if (!request.success) {
      const issues = request.error.issues.slice(0, MAX_LISTED_PROBLEMS);
      throw new AwsError("ValidationException", z.prettifyError({ issues }));
    }
    return context.json(await converse(model, context.req.param("modelId"), request.data));
  });
}
