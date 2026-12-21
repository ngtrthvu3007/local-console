import { terraformRun } from "../../services/terraform/backendSnippet.ts";

export const terraformSnippet = (region: string, endpoint: string) =>
  [
    'provider "aws" {',
    `  region = "${region}"`,
    "  s3_use_path_style = true",
    "}",
    "",
    terraformRun(endpoint, "apply"),
  ].join("\n");
