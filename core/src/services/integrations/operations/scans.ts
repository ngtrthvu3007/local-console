import type { LambdaService } from "#services/lambda/service.ts";
import type { SesService } from "#services/ses/service.ts";

// Floci holds few resources, so each one is fetched in parallel

export interface AsyncDestinations {
  name: string;
  onSuccess?: string;
  onFailure?: string;
}

export type AsyncScanLambda = Pick<LambdaService, "listFunctions" | "getAsyncInvocation">;
export type SetScanSes = Pick<SesService, "listConfigurationSets" | "listEventDestinations">;

export async function listAsyncDestinations(lambda: AsyncScanLambda): Promise<AsyncDestinations[]> {
  const names = (await lambda.listFunctions()).flatMap((fn) => fn.FunctionName ?? []);

  return Promise.all(
    names.map(async (name) => {
      const destinations = (await lambda.getAsyncInvocation(name))?.DestinationConfig;
      return {
        name,
        onSuccess: destinations?.OnSuccess?.Destination,
        onFailure: destinations?.OnFailure?.Destination,
      };
    }),
  );
}

export async function listSetDestinations(ses: SetScanSes) {
  const names = await ses.listConfigurationSets();

  return Promise.all(
    names.map(async (name) => ({ name, destinations: await ses.listEventDestinations(name) })),
  );
}
