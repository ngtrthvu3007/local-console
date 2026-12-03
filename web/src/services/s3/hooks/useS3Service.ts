import { useMemo } from "react";
import { S3Client } from "@aws-sdk/client-s3";
import { S3_CLIENT_OPTIONS, createS3Service } from "@localconsole/core/s3";
import { AWS_TEST_CREDENTIALS } from "@localconsole/core/shared";
import { proxyEndpoint } from "@shared/aws.ts";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";

const s3Client = (region: string, endpoint: string) =>
  new S3Client({ region, credentials: AWS_TEST_CREDENTIALS, ...S3_CLIENT_OPTIONS, endpoint });

// Client gọi API qua proxy của console
export function useS3Client() {
  const { region } = useLoadedConfig();

  return useMemo(() => s3Client(region, proxyEndpoint()), [region]);
}

export function useS3Service() {
  const s3 = useS3Client();
  const { region, flociPublicUrl } = useLoadedConfig();

  // signer ký URL theo FLOCI_PUBLIC_URL để trình duyệt/app gọi thẳng Floci
  return useMemo(
    () => createS3Service(s3, { signer: s3Client(region, flociPublicUrl), region }),
    [s3, region, flociPublicUrl],
  );
}
