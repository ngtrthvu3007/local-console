const HTTP_NOT_FOUND = 404;
const HTTP_BAD_REQUEST = 400;
const NOT_CONFIGURED_ERROR_PREFIX = "NoSuch";
/** CloudWatch Logs reports not found with 400 and this error name. */
const RESOURCE_NOT_FOUND_ERROR = "ResourceNotFoundException";
/** A missing bucket is a real error, not "not configured", though it is also a 404 with a NoSuch prefix. */
const MISSING_BUCKET_ERROR = "NoSuchBucket";

interface AwsError {
  name?: string;
  $metadata?: { httpStatusCode?: number };
}

export function isNotFoundError(error: unknown): boolean {
  const awsError = error as AwsError;

  return (
    awsError?.$metadata?.httpStatusCode === HTTP_NOT_FOUND ||
    awsError?.name === RESOURCE_NOT_FOUND_ERROR ||
    Boolean(awsError?.name?.startsWith(NOT_CONFIGURED_ERROR_PREFIX))
  );
}

export const isBadRequestError = (error: unknown) =>
  (error as AwsError)?.$metadata?.httpStatusCode === HTTP_BAD_REQUEST;

/** Other errors still throw. isMissing: for services reporting missing with another code (SQS returns 400). */
export async function undefinedWhenMissing<T>(
  request: () => Promise<T>,
  isMissing: (error: unknown) => boolean = isNotFoundError,
): Promise<T | undefined> {
  try {
    return await request();
  } catch (error) {
    if (isMissing(error)) return undefined;
    throw error;
  }
}

/** false = resource gone, see undefinedWhenMissing. */
export const existsUnlessMissing = async (
  request: () => Promise<unknown>,
  isMissing?: (error: unknown) => boolean,
) => Boolean(await undefinedWhenMissing(() => request().then(() => true), isMissing));

export async function orEmptyWhenNotFound<T>(request: () => Promise<T>, emptyValue: T): Promise<T> {
  try {
    return await request();
  } catch (error) {
    if ((error as AwsError)?.name === MISSING_BUCKET_ERROR) throw error;
    if (isNotFoundError(error)) return emptyValue;
    throw error;
  }
}
