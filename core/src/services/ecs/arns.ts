import { ARN_SEPARATOR } from "#shared/utils/arn.ts";
import { FLOCI_ACCOUNT_ID } from "#shared/constants.ts";
import { secretNameOfArn } from "#services/secretsmanager/paths.ts";
import { STATUS } from "./constants.ts";
import type { RevisionRow } from "./operations/taskDefinitions.ts";

const PATH_SEPARATOR = "/";
const REVISION_SEPARATOR = ":";
const CLUSTER_MARKER = ":cluster/";
const SERVICE_MARKER = ":service/";
const TASK_DEFINITION_MARKER = ":task-definition/";
const SECRETS_ARN_PREFIX = "arn:aws:secretsmanager:";
// A secret ARN has 7 parts "arn:aws:secretsmanager:<region>:<account>:secret:<name>-<6 chars>";
// anything after (":<json key>:<stage>:<version>") is ECS-specific, not part of the secret name
const SECRET_ARN_PARTS = 7;

const afterMarker = (text: string, marker: string) => {
  const at = text.indexOf(marker);
  return at < 0 ? undefined : text.slice(at + marker.length);
};

export const clusterNameOf = (nameOrArn: string) =>
  afterMarker(nameOrArn, CLUSTER_MARKER) ?? nameOrArn;

// "…:task/<cluster>/<id>" → "<id>"
export const taskIdOf = (arn: string) => arn.split(PATH_SEPARATOR).pop() ?? arn;

// "…:service/<cluster>/<service>"; old-format ARNs have no cluster → undefined
export function serviceRefOf(arn: string) {
  const [cluster, service] = afterMarker(arn, SERVICE_MARKER)?.split(PATH_SEPARATOR) ?? [];
  return cluster && service ? { cluster, service } : undefined;
}

// Also accepts "<family>:<revision>". No revision (targets / CDK pointing at the family = latest) → undefined
export function taskDefinitionRefOf(arnOrLabel: string): { family: string; revision?: number } {
  const label = afterMarker(arnOrLabel, TASK_DEFINITION_MARKER) ?? arnOrLabel;
  const at = label.lastIndexOf(REVISION_SEPARATOR);
  if (at < 0) return { family: label, revision: undefined };
  return { family: label.slice(0, at), revision: Number(label.slice(at + 1)) };
}

// EventBridge / Scheduler ECS targets need the full ARN; the form only has family + revision
export const taskDefinitionArn = (region: string, family: string, revision: string | number) =>
  `arn:aws:ecs:${region}:${FLOCI_ACCOUNT_ID}${TASK_DEFINITION_MARKER}${family}${REVISION_SEPARATOR}${revision}`;

export const taskDefinitionLabel = (arn: string) => {
  const { family, revision } = taskDefinitionRefOf(arn);
  return revision === undefined ? family : `${family}${REVISION_SEPARATOR}${revision}`;
};

// ListTaskDefinitions filters by prefix: "api" also matches "api-worker"
export const revisionsOfFamily = (arns: string[], family: string) =>
  arns
    .map((arn) => ({ arn, ...taskDefinitionRefOf(arn) }))
    .filter((ref) => ref.family === family)
    .sort((a, b) => (b.revision ?? 0) - (a.revision ?? 0))
    .map((ref) => ref.arn);

// Keep the current revision even if Inactive, so opening Update just to change desired count never deploys
// another revision; pick the latest Active only when empty or from another family
export function revisionToSelect(rows: readonly RevisionRow[], revision: string) {
  const latestActive = rows.find((row) => row.status === STATUS.active);
  if (!latestActive || rows.some((row) => String(row.revision) === revision)) return undefined;
  return String(latestActive.revision);
}

export function secretRefOf(valueFrom: string) {
  if (!valueFrom.startsWith(SECRETS_ARN_PREFIX)) {
    return { kind: "parameter" as const, name: valueFrom };
  }

  const secretArn = valueFrom.split(ARN_SEPARATOR).slice(0, SECRET_ARN_PARTS).join(ARN_SEPARATOR);
  return { kind: "secret" as const, name: secretNameOfArn(secretArn) };
}
