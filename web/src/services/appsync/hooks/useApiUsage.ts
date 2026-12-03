import { usageOf } from "@localconsole/core/appsync";
import { useApiFunctions } from "./useFunctions.ts";
import { useResolvers } from "./useResolvers.ts";
import { useSchemaTypes } from "./useSchema.ts";

// Block deleting data sources / functions still in use: Floci allows it, then queries fail
export function useApiUsage(apiId: string) {
  const { schema, typeNames } = useSchemaTypes(apiId);
  const resolvers = useResolvers(apiId, typeNames);
  const functions = useApiFunctions(apiId);
  return {
    ...usageOf(resolvers.data ?? [], functions.data ?? []),
    // Usage is unknown until loaded, so keep delete locked (e.g. Data sources tab opened directly from CloudFormation)
    loading: schema.isLoading || resolvers.isPending || functions.isPending,
  };
}
