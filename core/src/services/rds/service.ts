import type { RDSClient } from "@aws-sdk/client-rds";
import { bindClient } from "#shared/utils/bindClient.ts";
import {
  createDatabase,
  getDatabase,
  listDatabases,
  runDatabaseAction,
} from "./operations/databases.ts";

export const createRdsService = (rds: RDSClient) =>
  bindClient(rds, { listDatabases, getDatabase, createDatabase, runDatabaseAction });
