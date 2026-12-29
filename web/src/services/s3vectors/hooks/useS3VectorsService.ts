import { S3VectorsClient } from "@aws-sdk/client-s3vectors";
import { createS3VectorsService } from "@localconsole/core/s3vectors";
import { useCoreService } from "@shared/aws.ts";

export const S3VECTORS_QUERY_ROOT = "s3vectors";

export const useS3VectorsService = () => useCoreService(S3VectorsClient, createS3VectorsService);
