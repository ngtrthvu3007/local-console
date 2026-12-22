import { createHighlight } from "@cloudscape-design/code-view/highlight";
import { TextHighlightRules } from "ace-code/src/mode/text_highlight_rules";

/** Ace's shell rules leave command names and flags uncolored, and read `test` or `local-console` as keywords. */
class CommandHighlightRules extends TextHighlightRules {
  constructor() {
    super();
    this.addRules({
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
  }
}

/** For `.env` lines and single commands, with or without leading `NAME=value`; scripts use Cloudscape's shell highlighter. */
export const commandHighlight = createHighlight(new CommandHighlightRules());
