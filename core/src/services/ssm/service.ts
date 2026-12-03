import type { SSMClient } from "@aws-sdk/client-ssm";
import { bindClient } from "#shared/utils/bindClient.ts";
import {
  deleteParameters,
  getParameter,
  listParameters,
  putParameter,
} from "./operations/parameters.ts";

export const createSsmService = (ssm: SSMClient) =>
  bindClient(ssm, { listParameters, getParameter, putParameter, deleteParameters });
