import { createHighlight } from "@cloudscape-design/code-view/highlight";
import { TextHighlightRules } from "ace-code/src/mode/text_highlight_rules";

const highlightOf = (
  states: Parameters<InstanceType<typeof TextHighlightRules>["addRules"]>[0],
) => {
  const rules = new TextHighlightRules();
  rules.addRules(states);
  return createHighlight(rules);
};

/**
 * For `.env` lines and single commands, with or without leading `NAME=value`; scripts use Cloudscape's shell highlighter.
 * Ace's shell rules leave command names and flags uncolored, and read `test` or `local-console` as keywords.
 */
export const commandHighlight = highlightOf({
  start: [
    { token: ["variable", "keyword.operator", "string"], regex: /([A-Za-z_]\w*)(=)(\S*)/ },
    { token: "support.function", regex: /[\w./-]+/, next: "arguments" },
  ],
  arguments: [
    { token: "string", regex: /"[^"]*"|'[^']*'|https?:\/\/\S+/ },
    { token: "constant.language", regex: /--?[A-Za-z][\w-]*/ },
    { token: "text", regex: /[^\s"']+/ },
  ],
});

export const connectionStringHighlight = highlightOf({
  start: [
    { token: "keyword", regex: /^[a-z][\w+.-]*:\/\// },
    { token: "constant.language", regex: /<[^>]+>/ },
    { token: ["variable", "keyword.operator", "string"], regex: /([A-Za-z]\w*)(=)([^&\s]*)/ },
  ],
});
