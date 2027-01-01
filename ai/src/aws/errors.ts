export const AWS_ERROR_STATUS = {
  ValidationException: 400,
  AccessDeniedException: 403,
  ResourceNotFoundException: 404,
  ModelTimeoutException: 408,
  ModelErrorException: 424,
  ThrottlingException: 429,
  InternalServerException: 500,
} as const;

export type AwsErrorType = keyof typeof AWS_ERROR_STATUS;

export class AwsError extends Error {
  readonly type: AwsErrorType;
  readonly status: (typeof AWS_ERROR_STATUS)[AwsErrorType];

  constructor(type: AwsErrorType, message: string) {
    super(message);
    this.type = type;
    this.status = AWS_ERROR_STATUS[type];
  }
}
