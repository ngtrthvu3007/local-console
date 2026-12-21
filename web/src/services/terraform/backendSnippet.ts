import { AWS_TEST_CREDENTIALS } from "@localconsole/core/shared";
import { TERRAFORM_STATE_BUCKET, TERRAFORM_STATE_KEY } from "@localconsole/core/terraform";

export const terraformRun = (endpoint: string, command: string) =>
  `AWS_ACCESS_KEY_ID=${AWS_TEST_CREDENTIALS.accessKeyId} AWS_SECRET_ACCESS_KEY=${AWS_TEST_CREDENTIALS.secretAccessKey} \\\nAWS_ENDPOINT_URL=${endpoint} terraform ${command}`;

export const backendSnippet = (region: string, endpoint: string) =>
  [
    "terraform {",
    '  backend "s3" {',
    `    bucket         = "${TERRAFORM_STATE_BUCKET}"`,
    `    key            = "${TERRAFORM_STATE_KEY}"`,
    `    region         = "${region}"`,
    "    use_lockfile   = true",
    "    use_path_style = true",
    "  }",
    "}",
    "",
    terraformRun(endpoint, "init"),
  ].join("\n");
