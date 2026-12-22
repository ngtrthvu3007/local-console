import Box from "@cloudscape-design/components/box";
import Link from "@cloudscape-design/components/link";
import Modal from "@cloudscape-design/components/modal";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { s3Routes } from "@localconsole/core/s3";
import { TERRAFORM_STATE_BUCKET } from "@localconsole/core/terraform";
import { hclHighlight } from "@shared/codeHighlight.ts";
import { commandHighlight } from "@shared/commandHighlight.ts";
import { CodeSnippet } from "@shared/components/CodeSnippet.tsx";
import { COPY_COMMAND_LABEL, TERRAFORM_DOCS_URL } from "@shared/constants.ts";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { useFollow } from "@shared/hooks/useFollow.ts";
import { backendBlock, TERRAFORM_INIT, terraformRun } from "../backendSnippet.ts";

export function SetUpBackendModal({ onDismiss }: { onDismiss: () => void }) {
  const { region, flociPublicUrl } = useLoadedConfig();
  const follow = useFollow();

  return (
    <Modal visible onDismiss={onDismiss} header='Set up S3 backend'>
      <SpaceBetween size='m'>
        <Box>
          <Link href={s3Routes.createBucketNamed(TERRAFORM_STATE_BUCKET)} onFollow={follow}>
            Create a bucket
          </Link>{" "}
          for the states, or use one you already have. Then add this backend to your configuration:
        </Box>
        <CodeSnippet code={backendBlock(region)} highlight={hclHighlight} wrap />
        <Box>Initialize it:</Box>
        <CodeSnippet
          code={terraformRun(flociPublicUrl, TERRAFORM_INIT)}
          highlight={commandHighlight}
          copyLabel={COPY_COMMAND_LABEL}
          wrap
        />
        <Link href={TERRAFORM_DOCS_URL} external>
          Keep the state in S3
        </Link>
      </SpaceBetween>
    </Modal>
  );
}
