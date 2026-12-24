import type { Image } from "@aws-sdk/client-ec2";
import {
  ARM_ARCHITECTURE,
  ARM_INSTANCE_TYPES,
  DEFAULT_AMI_ARCHITECTURE,
  DEFAULT_AMI_DESCRIPTION,
  type InstanceType,
  X86_INSTANCE_TYPES,
} from "#services/ec2/constants.ts";

// AMIs that Floci doesn't run as named or that may not boot (arm64 on Intel is untested, hence "may")
const AMI_WARNINGS: { applies: (image: Image) => boolean; message: string }[] = [
  {
    applies: (image) => image.Architecture === ARM_ARCHITECTURE,
    message:
      "An arm64 image may fail to start on an Intel machine. The instance then ends up Terminated, with no reason.",
  },
  {
    applies: (image) => /windows/i.test(`${image.Name} ${image.Description}`),
    message: "Floci doesn't run Windows: it starts this AMI as Amazon Linux 2023.",
  },
  {
    applies: (image) => /alpine/i.test(`${image.Name} ${image.Description}`),
    message:
      "Floci often can't pull the Alpine image (registry rate limit). The instance then ends up Terminated, with no reason.",
  },
];

export const amiWarning = (image?: Image) =>
  image && AMI_WARNINGS.find(({ applies }) => applies(image))?.message;

export const defaultImage = (images: Image[]) =>
  images.find(
    (image) =>
      image.Description === DEFAULT_AMI_DESCRIPTION &&
      image.Architecture === DEFAULT_AMI_ARCHITECTURE,
  );

// Like AWS, Floci from 2.7.0 refuses an instance type of another architecture than the AMI
export const instanceTypesFor = (image?: Image): readonly InstanceType[] =>
  image?.Architecture === ARM_ARCHITECTURE ? ARM_INSTANCE_TYPES : X86_INSTANCE_TYPES;

export function instanceTypeError(image: Image, instanceType: InstanceType) {
  const types = instanceTypesFor(image);
  if (types.includes(instanceType)) return undefined;
  return `Instance type ${instanceType} doesn't run the ${image.Architecture} image ${image.ImageId}. Use ${types.join(", ")}.`;
}
