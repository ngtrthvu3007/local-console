import {
  DescribeImagesCommand,
  DescribeInstanceAttributeCommand,
  RebootInstancesCommand,
  RunInstancesCommand,
  StartInstancesCommand,
  StopInstancesCommand,
  TerminateInstancesCommand,
  paginateDescribeInstances,
  type EC2Client,
} from "@aws-sdk/client-ec2";
import { collectPages } from "#shared/aws/pagination.ts";
import { NAME_TAG_KEY } from "#services/ec2/constants.ts";
import {
  ACTION_ALLOWED,
  INSTANCE_ACTIONS,
  stateOf,
  type InstanceAction,
} from "#services/ec2/instances.ts";
import type { NewInstance } from "#services/ec2/schemas.ts";
import { base64ToUtf8, utf8ToBase64 } from "#shared/utils/encoding.ts";

export interface InstanceActionInput {
  id: string;
  action: InstanceAction;
}

// Floci's AMI catalog has ~30 entries, so load it once
export const listImages = async (ec2: EC2Client) =>
  (await ec2.send(new DescribeImagesCommand({}))).Images ?? [];

export async function listInstances(ec2: EC2Client) {
  const reservations = await collectPages(
    paginateDescribeInstances({ client: ec2 }, {}),
    (page) => page.Reservations,
  );
  return reservations.flatMap((group) => group.Instances ?? []);
}

// null also once Floci removes the instance for good (~1 hour later).
// Search the full list instead of DescribeInstances(InstanceIds): Floci returns 400 for an unknown id
// and the browser logs console.error
export const getInstance = async (ec2: EC2Client, id: string) =>
  (await listInstances(ec2)).find((instance) => instance.InstanceId === id) ?? null;

export async function getUserData(ec2: EC2Client, id: string) {
  const { UserData } = await ec2.send(
    new DescribeInstanceAttributeCommand({ InstanceId: id, Attribute: "userData" }),
  );
  return UserData?.Value ? base64ToUtf8(UserData.Value) : "";
}

export async function launchInstance(ec2: EC2Client, instance: NewInstance) {
  const { Instances = [] } = await ec2.send(
    new RunInstancesCommand({
      ImageId: instance.imageId,
      InstanceType: instance.instanceType,
      MinCount: 1,
      MaxCount: 1,
      UserData: instance.userData ? utf8ToBase64(instance.userData) : undefined,
      TagSpecifications: instance.name
        ? [{ ResourceType: "instance", Tags: [{ Key: NAME_TAG_KEY, Value: instance.name }] }]
        : undefined,
    }),
  );
  const id = Instances[0]?.InstanceId;
  if (!id) throw new Error("Floci didn't return an instance ID.");
  return id;
}

export const instanceNotFound = (id: string) => `Instance ${id} not found.`;

export const actionNotAllowed = (action: InstanceAction, id: string, state: string) =>
  `Can't ${action} ${id}: the instance is ${state}.`;

export async function runInstanceAction(ec2: EC2Client, { id, action }: InstanceActionInput) {
  const instance = await getInstance(ec2, id);
  if (!instance) throw new Error(instanceNotFound(id));
  const state = stateOf(instance);
  if (!ACTION_ALLOWED[action](state)) throw new Error(actionNotAllowed(action, id, state));
  const input = { InstanceIds: [id] };

  switch (action) {
    case INSTANCE_ACTIONS.stop:
      return ec2.send(new StopInstancesCommand(input));
    case INSTANCE_ACTIONS.start:
      return ec2.send(new StartInstancesCommand(input));
    case INSTANCE_ACTIONS.reboot:
      return ec2.send(new RebootInstancesCommand(input));
    case INSTANCE_ACTIONS.terminate:
      return ec2.send(new TerminateInstancesCommand(input));
  }
}
