import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { AwsError } from "./aws/errors.ts";
import { MAX_BODY_BYTES, STATUS_PATH } from "./constants.ts";
import type { ChatModel } from "./models/types.ts";
import { converseRoutes, unsupportedRoutes } from "./services/bedrock-runtime/routes.ts";

const ERROR_TYPE_HEADER = "X-Amzn-Errortype";
const BROWSER_REFUSED_MESSAGE =
  "Web pages can't call this port. Call it from your app's server or a Lambda function.";
const BODY_TOO_LARGE_MESSAGE = "The request body is over 100 MiB.";
const UNEXPECTED_ERROR_MESSAGE = "The AI service hit an unexpected error. See its log.";

function toAwsError(error: Error) {
  if (error instanceof AwsError) return error;
  console.error(error);
  return new AwsError("InternalServerException", UNEXPECTED_ERROR_MESSAGE);
}

export function createApp({ model, version }: { model: ChatModel; version: string }) {
  const app = new Hono();

  // This port has no login, and any page open in the browser can POST to localhost
  app.use(async (context, next) => {
    if (context.req.header("origin") !== undefined) {
      throw new AwsError("AccessDeniedException", BROWSER_REFUSED_MESSAGE);
    }
    await next();
  });
  // Ahead of the body limit: these answer without reading the body
  app.route("/", unsupportedRoutes);
  app.use(
    bodyLimit({
      maxSize: MAX_BODY_BYTES,
      onError: () => {
        throw new AwsError("ValidationException", BODY_TOO_LARGE_MESSAGE);
      },
    }),
  );
  app.route("/", converseRoutes(model));
  app.get(STATUS_PATH, (context) => context.json({ version, mode: model.mode }));

  app.notFound((context) => {
    const route = `${context.req.method} ${context.req.path}`;
    throw new AwsError("ResourceNotFoundException", `${route} isn't an API of the AI service.`);
  });
  app.onError((error, context) => {
    const { type, status, message } = toAwsError(error);
    context.header(ERROR_TYPE_HEADER, type);
    return context.json({ message }, status);
  });

  return app;
}
