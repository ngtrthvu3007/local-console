import Alert from "@cloudscape-design/components/alert";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import Tabs from "@cloudscape-design/components/tabs";
import { errorMessage } from "@localconsole/core/shared";
import { useTemplate } from "../hooks/useTemplates.ts";
import { emailBodyTabs } from "./emailBodyTabs.tsx";

export function TemplateContent({ html, text }: { html?: string; text?: string }) {
  const tabs = emailBodyTabs("Template HTML", html, text);
  if (!tabs.length) return <Alert type='warning'>No HTML or text to show</Alert>;
  return <Tabs tabs={tabs} />;
}

export function TemplatePanel({ name }: { name: string }) {
  const template = useTemplate(name);

  if (template.error) return <Alert type='error'>{errorMessage(template.error)}</Alert>;
  if (!template.data) return <StatusIndicator type='loading'>Loading template</StatusIndicator>;
  return <TemplateContent html={template.data.Html} text={template.data.Text} />;
}
