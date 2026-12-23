import Alert from "@cloudscape-design/components/alert";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import Tabs, { type TabsProps } from "@cloudscape-design/components/tabs";
import { CodeSnippet } from "@shared/components/CodeSnippet.tsx";
import { errorMessage } from "@localconsole/core/shared";
import { PREVIEW_FRAME_STYLE } from "@shared/constants.ts";
import { useTemplate } from "../hooks/useTemplates.ts";
import { HtmlPreview } from "./HtmlPreview.tsx";

export function TemplatePanel({ name }: { name: string }) {
  const template = useTemplate(name);

  if (template.error) return <Alert type='error'>{errorMessage(template.error)}</Alert>;
  if (!template.data) return <StatusIndicator type='loading'>Loading template</StatusIndicator>;

  const { Html: html, Text: text } = template.data;
  const tabs: TabsProps.Tab[] = [];
  if (html) {
    tabs.push({
      id: "html",
      label: "HTML",
      content: <HtmlPreview html={html} title='Template HTML' />,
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
  if (!tabs.length) return <Alert type='warning'>This template has no content</Alert>;
  return <Tabs tabs={tabs} />;
}
