import type { EC2Client } from "@aws-sdk/client-ec2";
import { bindClient } from "#shared/utils/bindClient.ts";
import {
  getInstance,
  getUserData,
  launchInstance,
  listImages,
  listInstances,
  runInstanceAction,
} from "./operations/instances.ts";
import { listNetworkOptions } from "./operations/network.ts";

export const createEc2Service = (ec2: EC2Client) =>
  bindClient(ec2, {
    listImages,
    listInstances,
    getInstance,
    getUserData,
    launchInstance,
    runInstanceAction,
    listNetworkOptions,
  });
