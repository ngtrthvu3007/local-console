import {
  CreateResolverCommand,
  DeleteResolverCommand,
  UpdateResolverCommand,
  paginateListResolvers,
  type AppSyncClient,
  type Resolver,
} from "@aws-sdk/client-appsync";
import { collectPages } from "#shared/aws/pagination.ts";
import {
  clearedCode,
  fieldLabel,
  formOfResolver,
  readSchema,
  resolverInput,
} from "#services/appsync/apis.ts";
import {
  notInSchemaMessage,
  QUERY_ALERTS,
  RESOLVER_KIND_LOCKED,
} from "#services/appsync/constants.ts";
import type { ResolverForm } from "#services/appsync/schemas.ts";
import { getSchema } from "./schema.ts";

export interface ResolverField {
  typeName: string;
  fieldName: string;
}

export interface SaveResolverInput extends ResolverField {
  current?: Resolver;
  form: ResolverForm;
}

// ListResolvers works per type only, so call it for every schema type in parallel
export async function listResolvers(
  appsync: AppSyncClient,
  apiId: string,
  typeNames: readonly string[],
) {
  const perType = await Promise.all(
    typeNames.map((typeName) =>
      collectPages(
        paginateListResolvers({ client: appsync }, { apiId, typeName }),
        (page) => page.resolvers,
      ),
    ),
  );
  return perType.flat();
}

export const deleteResolver = (
  appsync: AppSyncClient,
  apiId: string,
  { typeName, fieldName }: ResolverField,
) => appsync.send(new DeleteResolverCommand({ apiId, typeName, fieldName }));

/** Floci saves a resolver on a field that doesn't exist. A schema readSchema can't parse is left for Floci to judge. */
async function checkField(
  appsync: AppSyncClient,
  apiId: string,
  { typeName, fieldName }: ResolverField,
) {
  const sdl = await getSchema(appsync, apiId);
  if (!sdl) throw new Error(QUERY_ALERTS.noSchema);

  const types = readSchema(sdl);
  const known = types?.find(({ name }) => name === typeName)?.fields.includes(fieldName);
  if (types && !known) throw new Error(notInSchemaMessage(fieldLabel({ typeName, fieldName })));
}

export async function saveResolver(
  appsync: AppSyncClient,
  apiId: string,
  { typeName, fieldName, current, form }: SaveResolverInput,
) {
  if (!current) await checkField(appsync, apiId, { typeName, fieldName });
  else if (formOfResolver(current).kind !== form.kind) throw new Error(RESOLVER_KIND_LOCKED);

  const input = { apiId, ...resolverInput(form, typeName, fieldName) };
  return appsync.send(
    current
      ? new UpdateResolverCommand({ ...input, ...clearedCode(form) })
      : new CreateResolverCommand(input),
  );
}
