import type { DBInstance } from "@aws-sdk/client-rds";
import {
  DATABASE_ACTIONS,
  DB_STATUSES,
  ENGINE_LABELS,
  FAILED_STATUSES,
  URL_SCHEMES,
  type DatabaseAction,
  type Engine,
} from "./constants.ts";

export const isSupportedEngine = (engine?: string): engine is Engine =>
  Boolean(engine && engine in ENGINE_LABELS);

// "PostgreSQL 16.4"; DBs created by CloudFormation have no version
export const engineText = (database: DBInstance) =>
  [
    isSupportedEngine(database.Engine) ? ENGINE_LABELS[database.Engine] : database.Engine,
    database.EngineVersion,
  ]
    .filter(Boolean)
    .join(" ");

export const isTransitional = (database: DBInstance) => {
  const status = database.DBInstanceStatus ?? "";
  return (
    status !== DB_STATUSES.available &&
    status !== DB_STATUSES.stopped &&
    !FAILED_STATUSES.includes(status)
  );
};

export const statusLabel = (status: string) =>
  (status.charAt(0).toUpperCase() + status.slice(1)).replaceAll("-", " ");

export interface Address {
  host: string;
  port: number;
}

export const addressText = (address: Address) => `${address.host}:${address.port}`;

export const endpointOf = (database: DBInstance): Address | undefined => {
  const { Address: host, Port: port } = database.Endpoint ?? {};
  return host && port ? { host, port } : undefined;
};

// Floci returns an IP inside the compose network; the dev machine connects via the port compose exposes on Floci's host
export const machineAddress = (flociPublicUrl: string, port?: number): Address | undefined =>
  port ? { host: new URL(flociPublicUrl).hostname, port } : undefined;

/** No password: no API returns it. */
export function connectionUrl(engine: Engine, database: DBInstance, address: Address) {
  const url = new URL(`${URL_SCHEMES[engine]}://${address.host}:${address.port}`);
  url.username = database.MasterUsername ?? "";
  url.pathname = database.DBName ?? "";
  return url.toString();
}

const REQUIRED_STATUSES: Record<Exclude<DatabaseAction, typeof DATABASE_ACTIONS.delete>, string> = {
  stop: DB_STATUSES.available,
  start: DB_STATUSES.stopped,
  reboot: DB_STATUSES.available,
};

export const actionAllowed = (action: DatabaseAction, status: string) =>
  action === DATABASE_ACTIONS.delete
    ? status !== DB_STATUSES.deleting
    : status === REQUIRED_STATUSES[action];

export function assertActionAllowed(database: DBInstance, action: DatabaseAction) {
  const id = database.DBInstanceIdentifier;
  const status = database.DBInstanceStatus ?? "";
  if (actionAllowed(action, status)) return;

  throw new Error(
    action === DATABASE_ACTIONS.delete
      ? `${id} is already being deleted.`
      : `Can't ${action} ${id} while it's ${status}. It must be ${REQUIRED_STATUSES[action]}.`,
  );
}
