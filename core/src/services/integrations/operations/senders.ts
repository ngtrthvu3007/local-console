import { isArnOrQualified } from "#shared/utils/arn.ts";
import { functionNameOfMapping } from "#services/lambda/helpers.ts";
import { FUNCTION_TABS, lambdaRoutes } from "#services/lambda/paths.ts";
import type { LambdaService } from "#services/lambda/service.ts";
import { listBucketRules } from "#services/s3/notificationRules.ts";
import { s3Routes } from "#services/s3/paths.ts";
import type { S3Service } from "#services/s3/service.ts";
import { sesRoutes } from "#services/ses/paths.ts";
import {
  listAsyncDestinations,
  listSetDestinations,
  type AsyncScanLambda,
  type SetScanSes,
} from "./scans.ts";

export interface Sender {
  id: string;
  type: string;
  name: string;
  detail: string;
  href: string;
}

export type SenderKind = "s3" | "lambda" | "ses";

export interface SenderServices {
  s3: Pick<S3Service, "listBuckets" | "getBucketNotifications">;
  lambda: AsyncScanLambda & Pick<LambdaService, "listMappings">;
  ses: SetScanSes;
}

// Function ARNs may carry a version / alias (my-function:prod); queue and topic ARNs match exactly
const refersTo = (candidate: string | undefined, arn: string) =>
  candidate !== undefined && isArnOrQualified(candidate, arn);

// Functions are skipped: the Triggers table already shows their S3 rows
async function fromS3(s3: SenderServices["s3"], arn: string): Promise<Sender[]> {
  return (await listBucketRules(s3))
    .filter(({ rule }) => refersTo(rule.arn, arn))
    .map(({ bucket, rule }) => ({
      id: `s3:${bucket}/${rule.id}`,
      type: "S3 notification",
      name: bucket,
      detail: rule.events.join(", "),
      href: s3Routes.bucket(bucket),
    }));
}

async function fromLambda(lambda: SenderServices["lambda"], arn: string): Promise<Sender[]> {
  const [functions, mappings] = await Promise.all([
    listAsyncDestinations(lambda),
    lambda.listMappings({}),
  ]);

  const async = functions.flatMap(({ name, onSuccess, onFailure }) =>
    (
      [
        ["success", onSuccess],
        ["failure", onFailure],
      ] as const
    )
      .filter(([, destination]) => refersTo(destination, arn))
      .map(([outcome]) => ({
        id: `lambda-async:${name}:${outcome}`,
        type: "Lambda async",
        name,
        detail: `On ${outcome}`,
        href: lambdaRoutes.function(name),
      })),
  );

  const onFailure = mappings
    .filter((mapping) => refersTo(mapping.DestinationConfig?.OnFailure?.Destination, arn))
    .map((mapping) => {
      const name = functionNameOfMapping(mapping);

      return {
        id: `lambda-trigger:${mapping.UUID}`,
        type: "Lambda trigger",
        name,
        detail: "On failure",
        href: lambdaRoutes.function(name, FUNCTION_TABS.triggers),
      };
    });

  return [...async, ...onFailure];
}

async function fromSes(ses: SetScanSes, arn: string): Promise<Sender[]> {
  return (await listSetDestinations(ses))
    .filter(({ destinations }) =>
      destinations.some((destination) => destination.SnsDestination?.TopicArn === arn),
    )
    .map(({ name }) => ({
      id: `ses:${name}`,
      type: "SES configuration set",
      name,
      detail: "Mail events",
      href: sesRoutes.configurationSetPage(name),
    }));
}

export async function listSenders(
  services: SenderServices,
  arn: string,
  kinds: readonly SenderKind[],
): Promise<Sender[]> {
  const found = await Promise.all([
    kinds.includes("s3") ? fromS3(services.s3, arn) : [],
    kinds.includes("lambda") ? fromLambda(services.lambda, arn) : [],
    kinds.includes("ses") ? fromSes(services.ses, arn) : [],
  ]);

  return found.flat();
}
