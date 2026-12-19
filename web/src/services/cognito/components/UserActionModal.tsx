import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import { BulkActionModal } from "@shared/components/BulkActionModal.tsx";
import { useFlociStatus } from "@shared/hooks/useFlociStatus.ts";
import { isFlociNoteShown, pluralize } from "@localconsole/core/shared";
import { ACTION_COPY, DELETE_USER_NOTE, type UserAction } from "@localconsole/core/cognito";
import { useUserActions } from "../hooks/useUsers.ts";

interface Props {
  poolId: string;
  action: UserAction;
  usernames: readonly string[];
  // Display name per username (in email pools the username is a UUID)
  labelOf?: (username: string) => string;
  onDismiss: () => void;
  onDone: () => void;
}

export function UserActionModal({ poolId, action, usernames, labelOf, onDismiss, onDone }: Props) {
  const userActions = useUserActions(poolId);
  const copy = ACTION_COPY[action];
  const { version: flociVersion } = useFlociStatus();
  const noteText =
    copy.note && isFlociNoteShown(copy.note, flociVersion) ? copy.note.text : undefined;
  const isDelete = action === "delete";

  return (
    <BulkActionModal
      mutation={userActions}
      items={{ action, usernames: [...usernames] }}
      lines={usernames.map((username) => labelOf?.(username) ?? username)}
      noun='user'
      header={isDelete ? `Delete ${pluralize(usernames.length, "user")}` : copy.header}
      verb={copy.verb}
      done={copy.done}
      confirmText={isDelete ? undefined : false}
      onDismiss={onDismiss}
      onDone={onDone}
    >
      {isDelete ? (
        <Alert type='warning'>{DELETE_USER_NOTE}</Alert>
      ) : (
        <Box color='text-body-secondary'>
          {copy.description}
          {noteText && ` ${noteText}`}
        </Box>
      )}
    </BulkActionModal>
  );
}
