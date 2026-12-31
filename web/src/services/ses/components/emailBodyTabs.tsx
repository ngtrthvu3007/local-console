import type { TabsProps } from "@cloudscape-design/components/tabs";
import { CodeSnippet } from "@shared/components/code";
import { PREVIEW_FRAME_STYLE } from "@shared/constants.ts";
import { HtmlPreview } from "./HtmlPreview.tsx";

export function emailBodyTabs(htmlTitle: string, html?: string, text?: string) {
  const tabs: TabsProps.Tab[] = [];
  if (html) {
    tabs.push({
      id: "html",
      label: "HTML",
      content: <HtmlPreview html={html} title={htmlTitle} />,
    });
  }
  if (text) {
    tabs.push({
      id: "text",
      label: "Text",
      content: (
        <div style={PREVIEW_FRAME_STYLE}>
          <CodeSnippet code={text} wrap />
        </div>
      ),
    });
  }
  return tabs;
}
