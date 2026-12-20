import Box from "@cloudscape-design/components/box";
import ExpandableSection from "@cloudscape-design/components/expandable-section";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Tabs, { type TabsProps } from "@cloudscape-design/components/tabs";
import { TerminalBlock } from "@shared/components/TerminalBlock.tsx";
import { AWS_TEST_CREDENTIALS } from "@localconsole/core/shared";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { markCopied } from "@shared/getStarted.ts";
import { useHomeSection } from "./homeSections.ts";
import { terraformSnippet } from "./terraform.ts";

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
}: {
  code: string;
  note: string;
  copyLabel?: string;
}) {
  return (
    <Box padding={{ top: "s" }}>
      <SpaceBetween size='s'>
        <TerminalBlock code={code} copyLabel={copyLabel} onCopy={markCopied} />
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
          code={terraformSnippet(config.region, config.flociPublicUrl)}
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
