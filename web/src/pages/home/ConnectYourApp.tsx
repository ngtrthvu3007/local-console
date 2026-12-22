import Box from "@cloudscape-design/components/box";
import ExpandableSection from "@cloudscape-design/components/expandable-section";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Tabs, { type TabsProps } from "@cloudscape-design/components/tabs";
import type { CodeViewProps } from "@cloudscape-design/code-view/code-view";
import { hclHighlight } from "@shared/codeHighlight.ts";
import { commandHighlight } from "@shared/commandHighlight.ts";
import { CodeSnippet } from "@shared/components/CodeSnippet.tsx";
import { AWS_TEST_CREDENTIALS } from "@localconsole/core/shared";
import { COPY_COMMAND_LABEL } from "@shared/constants.ts";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { markCopied } from "@shared/getStarted.ts";
import { useHomeSection } from "./homeSections.ts";
import {
  providerBlock,
  TERRAFORM_APPLY,
  terraformRun,
} from "../../services/terraform/backendSnippet.ts";

// SDK v3 reads AWS_REGION but boto3 only AWS_DEFAULT_REGION (NoRegionError otherwise): set both
const environmentFor = (endpoint: string, region: string) =>
  [
    `AWS_ENDPOINT_URL=${endpoint}`,
    `AWS_ACCESS_KEY_ID=${AWS_TEST_CREDENTIALS.accessKeyId}`,
    `AWS_SECRET_ACCESS_KEY=${AWS_TEST_CREDENTIALS.secretAccessKey}`,
    `AWS_REGION=${region}`,
    `AWS_DEFAULT_REGION=${region}`,
  ].join("\n");

const COPY_ENVIRONMENT_LABEL = "Copy environment variables";
const COPY_TERRAFORM_LABEL = "Copy Terraform snippet";

// Tabs have no content padding, so add the gap below the tab bar here
export function TabCodeBlock({
  code,
  note,
  copyLabel = COPY_ENVIRONMENT_LABEL,
  highlight = commandHighlight,
  command,
}: {
  code: string;
  note: string;
  copyLabel?: string;
  highlight?: CodeViewProps["highlight"];
  command?: string;
}) {
  return (
    <Box padding={{ top: "s" }}>
      <SpaceBetween size='s'>
        <CodeSnippet
          code={code}
          highlight={highlight}
          copyLabel={copyLabel}
          onCopy={markCopied}
          wrap
        />
        {command && (
          <CodeSnippet
            code={command}
            highlight={commandHighlight}
            copyLabel={COPY_COMMAND_LABEL}
            onCopy={markCopied}
            wrap
          />
        )}
        <Box variant='small' color='text-body-secondary'>
          {note}
        </Box>
      </SpaceBetween>
    </Box>
  );
}

export function ConnectYourApp() {
  const config = useLoadedConfig();
  const section = useHomeSection("connect-app");

  const tabs: TabsProps.Tab[] = [
    {
      id: "host",
      label: "On host",
      content: (
        <TabCodeBlock
          code={environmentFor(config.flociPublicUrl, config.region)}
          note='For apps started with npm, go run, IDE debuggers…'
        />
      ),
    },
    {
      id: "docker",
      label: "In Docker",
      content: (
        <TabCodeBlock
          code={environmentFor(config.flociInternalUrl, config.region)}
          note='The service must be on the same Compose network as Floci.'
        />
      ),
    },
    {
      id: "terraform",
      label: "Terraform / OpenTofu",
      content: (
        <TabCodeBlock
          code={providerBlock(config.region)}
          highlight={hclHighlight}
          command={terraformRun(config.flociPublicUrl, TERRAFORM_APPLY)}
          copyLabel={COPY_TERRAFORM_LABEL}
          note='OpenTofu reads the same settings; run tofu apply instead.'
        />
      ),
    },
  ];

  return (
    <ExpandableSection
      variant='container'
      headerText='Connect your app'
      headerDescription="Paste these into your app's environment. S3 clients should also set forcePathStyle: true."
      {...section}
    >
      <Tabs disableContentPaddings tabs={tabs} />
    </ExpandableSection>
  );
}
