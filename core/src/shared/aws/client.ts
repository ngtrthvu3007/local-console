import { AWS_TEST_CREDENTIALS } from "#shared/constants.ts";

export interface AwsClientConfig {
  region: string;
  credentials: typeof AWS_TEST_CREDENTIALS;
  endpoint: string;
}

// Callers pass the service's SDK class, so the SDK only loads where it's used (web: the page's chunk).
// endpoint: web goes through the /aws proxy, server calls Floci directly
export const awsClient = <T>(
  Client: new (config: AwsClientConfig) => T,
  { region, endpoint }: { region: string; endpoint: string },
) => new Client({ region, credentials: AWS_TEST_CREDENTIALS, endpoint });
