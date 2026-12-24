import { useMutation, useQueryClient } from "@tanstack/react-query";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { CodeSnippet, commandHighlight } from "@shared/components/code";
import { ConfirmModal } from "@shared/components/modal";
import { notifyOutcome, useFlociService, useFlociStatus } from "@shared/hooks";
import { RESET_PORT_NOTE } from "@localconsole/core/elasticache";
import { RESET_DATABASE_NOTE } from "@localconsole/core/rds";
import { isFlociNoteShown } from "@localconsole/core/shared";
import { COPY_COMMAND_LABEL, FLOCI_RESTART_COMMAND } from "@shared/constants.ts";
import { clearRecentPages } from "@shared/recentPages.ts";

const CONFIRM_RESET = "reset";

// No resetQueries: it also drops config, so Layout unmounts the page and the modal is gone before it can report success
function useResetFloci() {
  const queryClient = useQueryClient();
  const floci = useFlociService();

  return useMutation({
    mutationFn: floci.resetData,
    onSuccess: () => {
      clearRecentPages();
      return queryClient.invalidateQueries();
    },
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
  const { version } = useFlociStatus();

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
          Deletes everything in every region, from buckets and databases to the SES mailbox and text
          messages. This can&apos;t be undone.
        </Box>
        <Alert type='info'>
          <SpaceBetween size='xs'>
            <Box>
              Containers of deleted DocumentDB clusters and Amazon MQ brokers keep running until you
              restart Floci:
            </Box>
            <CodeSnippet
              code={FLOCI_RESTART_COMMAND}
              highlight={commandHighlight}
              copyLabel={COPY_COMMAND_LABEL}
              wrap
            />
            {[RESET_DATABASE_NOTE, RESET_PORT_NOTE]
              .filter((note) => isFlociNoteShown(note, version))
              .map((note) => (
                <Box key={note.text}>{note.text}</Box>
              ))}
          </SpaceBetween>
        </Alert>
      </SpaceBetween>
    </ConfirmModal>
  );
}
