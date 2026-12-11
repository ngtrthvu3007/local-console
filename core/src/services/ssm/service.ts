import type { SSMClient } from "@aws-sdk/client-ssm";
import { bindClient } from "#shared/utils/bindClient.ts";
import {
  deleteParameters,
  getParameter,
  getParameterHistory,
  listParameters,
  listParametersByPath,
  putParameter,
} from "./operations/parameters.ts";

export const createSsmService = (ssm: SSMClient) =>
  bindClient(ssm, {
    listParameters,
    listParametersByPath,
    getParameter,
    getParameterHistory,
    putParameter,
    deleteParameters,
  });
