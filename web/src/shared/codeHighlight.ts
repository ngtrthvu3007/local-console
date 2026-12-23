import type { CodeViewProps } from "@cloudscape-design/code-view/code-view";
import { createHighlight } from "@cloudscape-design/code-view/highlight";
import jsonHighlight from "@cloudscape-design/code-view/highlight/json";
import shHighlight from "@cloudscape-design/code-view/highlight/sh";
import { TerraformHighlightRules } from "ace-code/src/mode/terraform_highlight_rules";
import { TomlHighlightRules } from "ace-code/src/mode/toml_highlight_rules";
import { jsonError } from "@localconsole/core/shared";

type Highlight = CodeViewProps["highlight"];

/** Another interpreter's shebang (Python) or cloud-init YAML; any other text is taken as shell. */
const NOT_SHELL = /^#(?:cloud-config|!(?!.*\b(?:ba|z)?sh\b))/;

/** Cloudscape ships no HCL or TOML highlighter, so these build one from Ace's rules. */
export const hclHighlight: Highlight = createHighlight(new TerraformHighlightRules());
export const tomlHighlight: Highlight = createHighlight(new TomlHighlightRules());

export const jsonHighlightIfValid = (text: string | undefined): Highlight =>
  text?.trim() && jsonError(text) === undefined ? jsonHighlight : undefined;

export const userDataHighlight = (text: string | undefined): Highlight =>
  text && !NOT_SHELL.test(text) ? shHighlight : undefined;
