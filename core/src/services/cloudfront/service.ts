import type { CloudFrontClient } from "@aws-sdk/client-cloudfront";
import { bindClient } from "#shared/utils/bindClient.ts";
import {
  createDistribution,
  deleteDistribution,
  getDistribution,
  listDistributions,
  updateDistribution,
} from "./operations/distributions.ts";
import { createInvalidation, listInvalidations } from "./operations/invalidations.ts";
import { listPolicyNames } from "./operations/policies.ts";

// CloudFront is global: Floci returns the same list whatever region signs the request
export const createCloudFrontService = (cloudfront: CloudFrontClient) =>
  bindClient(cloudfront, {
    listDistributions,
    getDistribution,
    createDistribution,
    updateDistribution,
    deleteDistribution,
    listInvalidations,
    createInvalidation,
    listPolicyNames,
  });
