import Box from "@cloudscape-design/components/box";
import Link from "@cloudscape-design/components/link";
import Modal from "@cloudscape-design/components/modal";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { TerminalBlock } from "@shared/components/TerminalBlock.tsx";
import {
  FLOCI_APPLY_VERSION_COMMAND,
  FLOCI_VERSION_ENV,
  UPGRADING_FLOCI_URL,
} from "@shared/constants.ts";

export function ChangeVersionModal({
  visible,
  onDismiss,
}: {
  visible: boolean;
  onDismiss: () => void;
}) {
  return (
    <Modal visible={visible} onDismiss={onDismiss} header='Change Floci version'>
      <SpaceBetween size='m'>
        <Box>Back up your data first. Then add this line to your .env file:</Box>
        <TerminalBlock code={`${FLOCI_VERSION_ENV}=<version>`} copyLabel='Copy .env line' />
        <Box>Apply it:</Box>
        <TerminalBlock code={FLOCI_APPLY_VERSION_COMMAND} prompt />
        <Link href={UPGRADING_FLOCI_URL} external>
          Upgrading Floci
        </Link>
      </SpaceBetween>
    </Modal>
  );
}
