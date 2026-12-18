import {
  GetIntrospectionSchemaCommand,
  GetSchemaCreationStatusCommand,
  StartSchemaCreationCommand,
  type AppSyncClient,
  type Resolver,
} from "@aws-sdk/client-appsync";
import { orEmptyWhenNotFound } from "#shared/aws/errors.ts";
import { sleep } from "#shared/utils/bulk.ts";
import {
  fieldLabel,
  readSchema,
  schemaErrors,
  schemaTypeNames,
  sdlOfIntrospection,
} from "#services/appsync/apis.ts";
import {
  orphanedResolversMessage,
  SCHEMA_POLL,
  SCHEMA_STATUS,
  SCHEMA_TIMEOUT,
} from "#services/appsync/constants.ts";
import { listResolvers } from "./resolvers.ts";

// Floci returns SDL even for the JSON format
const SCHEMA_FORMAT = "SDL";
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

// null = no schema yet (Floci returns 404)
export const getSchema = (appsync: AppSyncClient, apiId: string) =>
  orEmptyWhenNotFound(async () => {
    const { schema } = await appsync.send(
      new GetIntrospectionSchemaCommand({ apiId, format: SCHEMA_FORMAT }),
    );
    return schema ? sdlOfIntrospection(textDecoder.decode(schema)) : null;
  }, null);

/** Floci still lists the resolvers of a removed field or type when asked by type name, and deletes data sources they use. */
export async function orphanedResolvers(
  appsync: AppSyncClient,
  apiId: string,
  nextSdl: string,
): Promise<Resolver[]> {
  const current = readSchema((await getSchema(appsync, apiId)) ?? "");
  const next = readSchema(nextSdl);
  if (!current || !next) return [];

  const has = (types: typeof next, { typeName, fieldName }: Resolver) =>
    types.some(({ name, fields }) => name === typeName && fields.includes(fieldName ?? ""));
  const resolvers = await listResolvers(appsync, apiId, schemaTypeNames(current));
  return resolvers.filter((resolver) => has(current, resolver) && !has(next, resolver));
}

// Schema save is async: poll the status until done. FAILED → errors collected from details
/** No resolver check: for an API that has no schema yet, where reading the schema answers 404 and the browser logs it. */
export async function writeSchema(appsync: AppSyncClient, apiId: string, sdl: string) {
  await appsync.send(
    new StartSchemaCreationCommand({ apiId, definition: textEncoder.encode(sdl) }),
  );

  for (let waited = 0; waited < SCHEMA_POLL.timeoutMs; waited += SCHEMA_POLL.intervalMs) {
    await sleep(SCHEMA_POLL.intervalMs);
    const { status, details } = await appsync.send(new GetSchemaCreationStatusCommand({ apiId }));
    if (status === SCHEMA_STATUS.success) return;
    if (status === SCHEMA_STATUS.failed) throw new Error(schemaErrors(details).join("\n"));
  }
  throw new Error(SCHEMA_TIMEOUT);
}

export async function saveSchema(appsync: AppSyncClient, apiId: string, sdl: string) {
  const orphans = await orphanedResolvers(appsync, apiId, sdl);
  if (orphans.length) throw new Error(orphanedResolversMessage(orphans.map(fieldLabel)));
  await writeSchema(appsync, apiId, sdl);
}
