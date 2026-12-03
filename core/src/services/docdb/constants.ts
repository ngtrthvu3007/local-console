export const DOCDB_ENGINE = "docdb";
// DocumentDB shares the RDS API: filter every call by engine so RDS databases don't mix in
export const ENGINE_FILTER = [{ Name: "engine", Values: [DOCDB_ENGINE] }];
export const DOCDB_PORT = 27017;
// Same group name as AWS so it links with CloudWatch Logs
export const DOCDB_LOG_GROUP_PREFIX = "/aws/docdb/cluster/";
export const auditLogGroup = (id: string) => `${DOCDB_LOG_GROUP_PREFIX}${id}/audit`;

export const INSTANCE_CLASSES = ["db.t3.medium", "db.r5.large", "db.r6g.large"] as const;
export const DEFAULT_INSTANCE_CLASS = INSTANCE_CLASSES[0];
export const CLASS_OPTIONS = INSTANCE_CLASSES.map((value) => ({ value, label: value }));
export const INSTANCE_COUNT = { min: 1, max: 16, default: 1 } as const;

// AWS rule; Floci accepts invalid values, so the form validates
export const IDENTIFIER_MAX_LENGTH = 63;
export const IDENTIFIER_PATTERN = /^[a-z](?!.*--)[a-z0-9-]*(?<!-)$/;
const identifierRule = (max: number) =>
  `Use 1–${max} lowercase letters, numbers or hyphens. Start with a letter; no two hyphens in a row or at the end.`;
export const IDENTIFIER_RULE = identifierRule(IDENTIFIER_MAX_LENGTH);
// Instances created with the cluster are named <cluster>-<n> (n up to INSTANCE_COUNT.max): leave room for the suffix
export const CLUSTER_IDENTIFIER_MAX_LENGTH =
  IDENTIFIER_MAX_LENGTH - `-${INSTANCE_COUNT.max}`.length;
export const CLUSTER_IDENTIFIER_RULE = identifierRule(CLUSTER_IDENTIFIER_MAX_LENGTH);
export const USERNAME_MAX_LENGTH = 63;
export const USERNAME_PATTERN = /^[A-Za-z][A-Za-z0-9]*$/;
export const USERNAME_RULE = "Use 1–63 letters or numbers, starting with a letter.";
export const PASSWORD_LENGTH = { min: 8, max: 100 } as const;
// Printable ASCII except / " @ (unlike RDS, DocumentDB allows ' and spaces)
export const PASSWORD_PATTERN = /^[ !#-.0-?A-~]+$/;
export const PASSWORD_RULE = 'Use 8–100 printable ASCII characters except /, " and @.';

// Bridge for local GUIs (Compass, mongosh): Floci doesn't publish the MongoDB port
export const SOCAT_IMAGE = "alpine/socat:1.8.0.3";
export const FLOCI_CONTAINER_PREFIX = "floci-aws-docdb-";
export const FORWARD_CONTAINER_PREFIX = "docdb-forward-";
export const PASSWORD_PLACEHOLDER = "<password>";
export const USER_PLACEHOLDER = "<user>";
