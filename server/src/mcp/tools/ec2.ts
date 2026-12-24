import type { Image, Instance } from "@aws-sdk/client-ec2";
import type { ToolAnnotations } from "@modelcontextprotocol/server";
import { z } from "zod";
import {
  amiWarning,
  defaultImage,
  EC2_SERVICE_ID,
  ec2Routes,
  INSTANCE_ACTIONS,
  type InstanceActionInput,
  INSTANCE_STATES,
  instanceId,
  instanceNotFound,
  instanceTypeError,
  instanceTypesFor,
  launchInstanceSchema,
  nameTag,
  STATE_FILTER_ALL,
  stateOf,
  STOP_DURATION_NOTE,
} from "@localconsole/core/ec2";
import { APP_DATA_WARNING, LIST_METHOD } from "../constants.ts";
import {
  formInput,
  onlyWith,
  pageShape,
  required,
  requiredUnlessList,
  withoutEmpty,
} from "../input.ts";
import { fail, ok, page } from "../result.ts";
import {
  CREATES,
  defineTool,
  DESTROYS,
  READ_ONLY,
  UPDATES,
  type ToolContext,
  type ToolGroup,
} from "../tool.ts";

export const NO_DEFAULT_IMAGE =
  "Floci has no Amazon Linux 2023 image: pass image from ec2_read_image.";
const RETURNS_AT_ONCE =
  "The tool returns at once; read the result again with ec2_read_instance get.";
const LAUNCH_TIMINGS =
  "User data runs 40–80 seconds after launch, and the first launch downloads the image (about 1 minute).";

const instanceRef = z
  .string()
  .trim()
  .min(1, "Enter an instance id.")
  .describe("Instance id, like i-0abc.");
const instanceSummary = (item: Instance) =>
  withoutEmpty({
    instance: instanceId(item),
    name: nameTag(item.Tags),
    state: stateOf(item),
    instanceType: item.InstanceType,
    image: item.ImageId,
    launchedAt: item.LaunchTime?.toISOString(),
    privateIp: item.PrivateIpAddress,
    publicIp: item.PublicIpAddress,
    securityGroups: item.SecurityGroups?.map((group) => group.GroupId).filter(Boolean),
  });

const imageSummary = (item: Image) =>
  withoutEmpty({
    image: item.ImageId,
    name: item.Name,
    description: item.Description,
    architecture: item.Architecture,
    warning: amiWarning(item),
  });

const launchFields = launchInstanceSchema.shape;

const instanceUrl = ({ consoleUrl }: ToolContext, id: string) => consoleUrl(ec2Routes.instance(id));

const readInstance = defineTool({
  name: "ec2_read_instance",
  description: `Reads EC2 instances (real containers in Floci). method list: instances, filtered by state; get: one instance with its decoded userData. ${APP_DATA_WARNING}`,
  inputSchema: z
    .strictObject({
      method: z.enum([LIST_METHOD, "get"]),
      instance: instanceRef.optional().describe("Instance id. Required for get."),
      state: z
        .enum([STATE_FILTER_ALL, ...Object.values(INSTANCE_STATES)])
        .optional()
        .describe("Only for list: show instances in this state."),
      ...pageShape,
    })
    .superRefine(requiredUnlessList("instance"))
    .superRefine(onlyWith("method", { state: [LIST_METHOD] })),
  annotations: READ_ONLY,
  handler: async ({ method, instance, state = STATE_FILTER_ALL, limit, nextToken }, context) => {
    const { ec2 } = context.services;
    if (method === LIST_METHOD) {
      const instances = (await ec2.listInstances()).filter(
        (item) => state === STATE_FILTER_ALL || stateOf(item) === state,
      );

      return ok(
        page(instances.map(instanceSummary), limit, nextToken),
        context.consoleUrl(ec2Routes.instances),
      );
    }

    const wanted = required(instance, "instance");
    const found = await ec2.getInstance(wanted);
    if (!found) throw new Error(instanceNotFound(wanted));

    return ok(
      withoutEmpty({ ...instanceSummary(found), userData: await ec2.getUserData(wanted) }),
      instanceUrl(context, wanted),
    );
  },
});

const readImage = defineTool({
  name: "ec2_read_image",
  description: "Lists the AMIs of Floci's catalog; warning says when Floci may not run an image.",
  inputSchema: z.strictObject(pageShape),
  annotations: READ_ONLY,
  handler: async ({ limit, nextToken }, context) => {
    const { items, ...rest } = page(await context.services.ec2.listImages(), limit, nextToken);

    return ok(
      { ...rest, items: items.map(imageSummary) },
      context.consoleUrl(ec2Routes.launchInstance),
    );
  },
});

const launchInstance = defineTool({
  name: "ec2_launch_instance",
  description: `Launches one instance. Without image it uses Amazon Linux 2023. ${LAUNCH_TIMINGS} warning says when the image may not start. ${RETURNS_AT_ONCE}`,
  inputSchema: formInput(
    launchInstanceSchema.omit({ imageId: true }),
    { name: "" },
    {
      instanceType: launchFields.instanceType
        .optional()
        .describe("t3.* for x86_64 images, t4g.* for arm64. Omit it for the smallest that fits."),
      image: launchFields.imageId
        .optional()
        .describe("Image id from ec2_read_image. Omit it to use Amazon Linux 2023."),
      userData: launchFields.userData
        .prefault("")
        .describe("Plain shell script run at first boot, not base64."),
    },
  ),
  annotations: CREATES,
  handler: async ({ image, ...form }, context) => {
    const { ec2 } = context.services;
    const images = await ec2.listImages();
    const chosen = image ? images.find((item) => item.ImageId === image) : defaultImage(images);
    if (image && !chosen)
      throw new Error(
        `Image ${image} isn't in Floci's catalog, so Floci would start Amazon Linux 2023 instead. ec2_read_image lists the images.`,
      );
    if (!chosen?.ImageId) return fail(NO_DEFAULT_IMAGE);
    const instanceType = form.instanceType ?? instanceTypesFor(chosen)[0];
    const mismatch = instanceTypeError(chosen, instanceType);
    if (mismatch) return fail(mismatch);

    const instance = await ec2.launchInstance({ ...form, instanceType, imageId: chosen.ImageId });

    return ok({ instance, warning: amiWarning(chosen) }, instanceUrl(context, instance));
  },
});

const actionTool = (
  action: InstanceActionInput["action"],
  description: string,
  annotations: ToolAnnotations,
) =>
  defineTool({
    name: `ec2_${action}_instance`,
    description: `${description} ${RETURNS_AT_ONCE}`,
    inputSchema: z.strictObject({ instance: instanceRef }),
    annotations,
    handler: async ({ instance }, context) => {
      await context.services.ec2.runInstanceAction({ id: instance, action });

      return ok({ instance }, instanceUrl(context, instance));
    },
  });

export const EC2_TOOLS: ToolGroup = {
  id: EC2_SERVICE_ID,
  tools: [
    readInstance,
    readImage,
    launchInstance,
    actionTool(INSTANCE_ACTIONS.start, "Starts a stopped instance.", UPDATES),
    actionTool(INSTANCE_ACTIONS.stop, `Stops a running instance. ${STOP_DURATION_NOTE}`, UPDATES),
    actionTool(
      INSTANCE_ACTIONS.reboot,
      "Reboots a running instance. After a Floci restart, an instance still reports running but its container is stopped: reboot won't help, so stop it and then start it.",
      CREATES,
    ),
    actionTool(
      INSTANCE_ACTIONS.terminate,
      "Terminates an instance and its container for good.",
      DESTROYS,
    ),
  ],
};
