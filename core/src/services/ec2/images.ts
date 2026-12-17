import type { Image } from "@aws-sdk/client-ec2";
import { DEFAULT_AMI_ARCHITECTURE, DEFAULT_AMI_DESCRIPTION } from "#services/ec2/constants.ts";

// AMIs that Floci doesn't run as named or that may not boot (arm64 on Intel is untested, hence "may")
const AMI_WARNINGS: { applies: (image: Image) => boolean; message: string }[] = [
  {
    applies: (image) => image.Architecture === "arm64",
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
