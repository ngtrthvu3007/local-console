export const ARN_SEPARATOR = ":";

export const lastArnPart = (arn: string) => arn.split(ARN_SEPARATOR).pop() ?? arn;

// Function ARNs may carry a version / alias (my-function:prod) and still be the same function
export const isArnOrQualified = (candidate: string, arn: string) =>
  candidate === arn || candidate.startsWith(`${arn}${ARN_SEPARATOR}`);
