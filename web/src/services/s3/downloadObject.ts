import { DOWNLOAD_URL_LIFETIME_SECONDS, fileNameOf, type S3Service } from "@localconsole/core/s3";
import { notifyError } from "@shared/hooks/useNotify.ts";

// Via pre-signed URL: the browser fetches from Floci directly, so large files don't load into memory.
// Errors are reported here, so callers don't need to catch
export async function downloadObject(
  s3: S3Service,
  bucket: string,
  key: string,
  versionId?: string,
) {
  try {
    const url = await s3.presign({
      bucket,
      key,
      versionId,
      method: "GET",
      expiresIn: DOWNLOAD_URL_LIFETIME_SECONDS,
      asAttachment: true,
    });
    const link = document.createElement("a");
    link.href = url;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
  } catch (error) {
    notifyError(error, `Couldn't download ${fileNameOf(key)}`);
  }
}
