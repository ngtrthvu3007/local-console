import ExpandableSection from "@cloudscape-design/components/expandable-section";
import Tabs, { type TabsProps } from "@cloudscape-design/components/tabs";
import jsonHighlight from "@cloudscape-design/code-view/highlight/json";
import { tomlHighlight } from "@shared/codeHighlight.ts";
import { COPY_COMMAND_LABEL } from "@shared/constants.ts";
import { ROUTES } from "@server/constants.ts";
import { MCP_SERVER_NAME } from "@server/mcp/constants.ts";
import { TabCodeBlock } from "./ConnectYourApp.tsx";
import { useHomeSection } from "./homeSections.ts";

const COPY_CONFIG_LABEL = "Copy configuration";
const JSON_INDENT = 2;

export function ConnectYourAgent() {
  const section = useHomeSection("connect-agent");
  // Page origin, so the copied URL follows whatever port the console runs on
  const url = `${window.location.origin}${ROUTES.mcp}`;

  const tabs: TabsProps.Tab[] = [
    {
      id: "claude-code",
      label: "Claude Code",
      content: (
        <TabCodeBlock
          code={`claude mcp add --transport http ${MCP_SERVER_NAME} ${url}`}
          copyLabel={COPY_COMMAND_LABEL}
          note='Run once. Works for the CLI and the VS Code / JetBrains extensions.'
        />
      ),
    },
    {
      id: "codex",
      label: "Codex",
      content: (
        <TabCodeBlock
          code={`[mcp_servers.${MCP_SERVER_NAME}]\nurl = "${url}"`}
          highlight={tomlHighlight}
          copyLabel={COPY_CONFIG_LABEL}
          note='Add to ~/.codex/config.toml.'
        />
      ),
    },
    {
      id: "others",
      label: "Cursor and others",
      content: (
        <TabCodeBlock
          code={JSON.stringify(
            { mcpServers: { [MCP_SERVER_NAME]: { url } } },
            undefined,
            JSON_INDENT,
          )}
          highlight={jsonHighlight}
          copyLabel={COPY_CONFIG_LABEL}
          note='Cursor: ~/.cursor/mcp.json. Copilot, Cline, Continue…: add an HTTP MCP server with this URL.'
        />
      ),
    },
  ];

  return (
    <ExpandableSection
      variant='container'
      headerText='Connect your AI agent'
      headerDescription='Let your AI agent create, read and delete resources here. Add ?services=sqs,lambda to the URL to choose the services you need. ?services=all adds every service but takes a lot of context. Add ?read_only=true to only read. Upload and download files in the console.'
      {...section}
    >
      <Tabs disableContentPaddings tabs={tabs} />
    </ExpandableSection>
  );
}
