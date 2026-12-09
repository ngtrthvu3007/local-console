import { AWS_TEST_CREDENTIALS } from "@localconsole/core/shared";

export const terraformSnippet = (region: string, endpoint: string) =>
  [
    'provider "aws" {',
    `  region = "${region}"`,
    "  s3_use_path_style = true",
    "}",
    "",
    `AWS_ACCESS_KEY_ID=${AWS_TEST_CREDENTIALS.accessKeyId} AWS_SECRET_ACCESS_KEY=${AWS_TEST_CREDENTIALS.secretAccessKey} \\`,
    `AWS_ENDPOINT_URL=${endpoint} terraform apply`,
  ].join("\n");
