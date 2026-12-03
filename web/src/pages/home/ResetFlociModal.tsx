import { useMutation, useQueryClient } from "@tanstack/react-query";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { ConfirmModal } from "@shared/components/ConfirmModal.tsx";
import { TerminalBlock } from "@shared/components/TerminalBlock.tsx";
import { FLOCI_RESTART_COMMAND } from "@shared/constants.ts";
import { useFlociService } from "@shared/hooks/useFlociService.ts";
import { notifyOutcome } from "@shared/hooks/useNotify.ts";

const CONFIRM_RESET = "reset";

// No resetQueries: it also drops config, so Layout unmounts the page and the modal is gone before it can report success
function useResetFloci() {
  const queryClient = useQueryClient();
  const floci = useFlociService();

  return useMutation({
    mutationFn: floci.resetData,
    onSuccess: () => queryClient.invalidateQueries(),
  });
}

export function ResetFlociModal({
  visible,
  onDismiss,
}: {
  visible: boolean;
  onDismiss: () => void;
}) {
  const reset = useResetFloci();

  const confirm = () =>
    reset.mutate(
      undefined,
      notifyOutcome({
        success: "Reset Floci: all data deleted",
        errorHeader: "Couldn't reset Floci",
        then: onDismiss,
      }),
    );

  return (
    <ConfirmModal
      visible={visible}
      header='Reset all Floci data?'
      confirmText={CONFIRM_RESET}
      actionText='Reset'
      loading={reset.isPending}
      onConfirm={confirm}
      onDismiss={onDismiss}
    >
      <SpaceBetween size='m'>
        <Box>
          Deletes everything in every region: buckets, functions, tables, databases, queues, topics,
          caches, brokers, the SES mailbox and text messages. This can&apos;t be undone.
        </Box>
        {/* Floci 2.4.0 reset leaves Valkey / RabbitMQ / RDS DB containers running until Floci restarts;
            old DBs keep their ports (7001…), so creating a DB fails with "Failed to start RDS proxy" until then */}
        <Alert type='info'>
          <SpaceBetween size='xs'>
            <Box>
              Containers of deleted databases, caches and brokers keep running until Floci restarts,
              and creating a database fails until then. To stop them:
            </Box>
            <TerminalBlock code={FLOCI_RESTART_COMMAND} prompt />
          </SpaceBetween>
        </Alert>
      </SpaceBetween>
    </ConfirmModal>
  );
}
