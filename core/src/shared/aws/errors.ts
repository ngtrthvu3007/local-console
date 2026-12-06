const HTTP_NOT_FOUND = 404;
// AWS "not configured" errors: NoSuchTagSet, NoSuchBucketPolicy, NoSuchCORSConfiguration…
const NOT_CONFIGURED_ERROR_PREFIX = "NoSuch";
// CloudWatch Logs reports not found with 400 and this error name
const RESOURCE_NOT_FOUND_ERROR = "ResourceNotFoundException";
// Bucket không tồn tại là lỗi thật, không phải "chưa cấu hình" dù cũng là 404 + tiền tố NoSuch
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

// false = resource gone; other errors still throw. isMissing: for services reporting missing with another code (SQS returns 400)
export async function existsUnlessMissing(
  request: () => Promise<unknown>,
  isMissing: (error: unknown) => boolean = isNotFoundError,
): Promise<boolean> {
  try {
    await request();
    return true;
  } catch (error) {
    if (isMissing(error)) return false;
    throw error;
  }
}

// AWS returns an error for config never set: treat it as empty
export async function orEmptyWhenNotFound<T>(request: () => Promise<T>, emptyValue: T): Promise<T> {
  try {
    return await request();
  } catch (error) {
    if ((error as AwsError)?.name === MISSING_BUCKET_ERROR) throw error;
    if (isNotFoundError(error)) return emptyValue;
    throw error;
  }
}
