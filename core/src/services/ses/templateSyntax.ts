import type { EmailTemplateContent } from "@aws-sdk/client-sesv2";

export const TEMPLATE_SYNTAX_LIMIT =
  "Floci only fills in simple variables like {{name}}. Conditions, loops and nested fields work on AWS but not here.";

// A {{ that doesn't open a plain {{name}} or {{{name}}}
const UNSUPPORTED_TAG = /\{\{(?!\{?\s*[\w-]+\s*\}\})/;

export const usesUnsupportedSyntax = ({ Subject, Html, Text }: EmailTemplateContent) =>
  [Subject, Html, Text].some((part) => part && UNSUPPORTED_TAG.test(part));
