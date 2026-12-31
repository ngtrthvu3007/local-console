import { useState } from "react";
import ace from "ace-builds";
import type { EditorLanguage } from "@localconsole/core/shared";
// Needed because CodeEditor enables autocomplete
import "ace-builds/src-noconflict/ext-language_tools";
// Ctrl+F / Cmd+F loads the search box by relative path (404 under Vite), so preload it
import "ace-builds/src-noconflict/ext-searchbox";
import "ace-builds/src-noconflict/mode-graphqlschema";
import "ace-builds/src-noconflict/mode-javascript";
import "ace-builds/src-noconflict/mode-json";
import "ace-builds/src-noconflict/mode-python";
// Also defines ace/mode/html
import "ace-builds/src-noconflict/mode-velocity";
import "ace-builds/src-noconflict/mode-yaml";
import "ace-builds/src-noconflict/theme-dawn";
import "ace-builds/src-noconflict/theme-cloud_editor_dark";
// Autocomplete loads snippets by relative path (404 under Vite), so preload them
import "ace-builds/src-noconflict/snippets/graphqlschema";
import "ace-builds/src-noconflict/snippets/html";
import "ace-builds/src-noconflict/snippets/javascript";
import "ace-builds/src-noconflict/snippets/json";
import "ace-builds/src-noconflict/snippets/python";
import "ace-builds/src-noconflict/snippets/text";
import "ace-builds/src-noconflict/snippets/velocity";
import javascriptWorkerUrl from "ace-builds/src-noconflict/worker-javascript?url";
import jsonWorkerUrl from "ace-builds/src-noconflict/worker-json?url";
import CloudscapeCodeEditor, {
  type CodeEditorProps,
} from "@cloudscape-design/components/code-editor";
import { COPY_TEXTS } from "../../constants.ts";
import { CopyButton } from "../CopyButton.tsx";

// Cloudscape picks by color mode; cloud_editor_dark matches the page background
const EDITOR_THEMES = { light: ["dawn"], dark: ["cloud_editor_dark"] };
const DEFAULT_HEIGHT_PX = 320;
const AUTO_FOCUS_DELAY_MS = 100;

ace.config.setModuleUrl("ace/mode/json_worker", jsonWorkerUrl);
ace.config.setModuleUrl("ace/mode/javascript_worker", javascriptWorkerUrl);

// Ace mistakes a closing ` right after `${...}` for an opening one and inserts an extra ``.
// Disable auto-pairing for ` only
const JAVASCRIPT_PAIRED_QUOTES = { '"': '"', "'": "'" };
ace.require("ace/mode/javascript").Mode.prototype.$quotes = JAVASCRIPT_PAIRED_QUOTES;

// The YAML worker doesn't know CloudFormation tags (!Ref, !Sub…) and flags valid templates.
// Disabled: Floci reports real YAML errors on deploy
ace.require("ace/mode/yaml").Mode.prototype.createWorker = () => null;

// The HTML worker flags an email without a doctype, and loads by relative path (404 under Vite)
ace.require("ace/mode/html").Mode.prototype.createWorker = () => null;

// The dark theme draws the print margin as a bright line through the text, and lines wrap anyway
ace.config.setDefaultValue("renderer", "showPrintMargin", false);

// Ace's touch menu covers the code, and the copy button is already there
ace.config.setDefaultValue("editor", "enableMobileMenu", false);

// "text" mode is built into ace, so it needs no import
export type { EditorLanguage };

interface Props {
  value: string;
  onChange: (value: string) => void;
  language?: EditorLanguage;
  height?: number;
  autoFocus?: boolean;
}

// The Modal moves focus to itself on open, so focus the editor after that
function focusAfterModalOpens(editor: CodeEditorProps.Ref | null) {
  if (editor) setTimeout(() => editor.focus(), AUTO_FOCUS_DELAY_MS);
}

// Default export for React.lazy: ace is heavy
export default function CodeEditor({
  value,
  onChange,
  language = "json",
  height = DEFAULT_HEIGHT_PX,
  autoFocus = false,
}: Props) {
  const [contentHeight, setContentHeight] = useState(height);

  const [preferences, setPreferences] = useState<Partial<CodeEditorProps.Preferences>>({
    wrapLines: true,
  });

  return (
    <div className='console-editor'>
      <div className='console-editor__body'>
        <CloudscapeCodeEditor
          ref={autoFocus ? focusAfterModalOpens : undefined}
          ace={ace}
          language={language}
          value={value}
          onChange={({ detail }) => onChange(detail.value)}
          preferences={preferences}
          onPreferencesChange={({ detail }) => setPreferences(detail)}
          editorContentHeight={contentHeight}
          onEditorContentResize={({ detail }) => setContentHeight(detail.height)}
          themes={EDITOR_THEMES}
        />
      </div>
      <div className='console-editor__copy'>
        <CopyButton variant='icon' text={value} label={COPY_TEXTS.code} />
      </div>
    </div>
  );
}
