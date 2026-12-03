import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import { BulkActionModal } from "@shared/components/BulkActionModal.tsx";
import { pluralize } from "@localconsole/core/shared";
import type { UserAction } from "@localconsole/core/cognito";
import { useUserActions } from "../hooks/useUsers.ts";

const ACTION_COPY: Record<
  UserAction,
  { header: string; verb: string; done: string; description: string }
> = {
  confirm: {
    header: "Confirm sign-up",
    verb: "Confirm",
    done: "Confirmed",
    description: "Marks the user as confirmed so they can sign in.",
  },
  enable: {
    header: "Enable",
    verb: "Enable",
    done: "Enabled",
    description: "Lets the user sign in again.",
  },
  disable: {
    header: "Disable",
    verb: "Disable",
    done: "Disabled",
    description: "The user can't sign in until you enable them again.",
  },
  resetPassword: {
    header: "Reset password",
    verb: "Reset",
    done: "Reset password of",
    description:
      "The user is moved to RESET_REQUIRED and must use forgot password; the code arrives in the SES mailbox. Floci 2.4.0 doesn't email a code at this step.",
  },
  signOut: {
    header: "Sign out everywhere",
    verb: "Sign out",
    done: "Signed out",
    description: "Revokes the user's refresh and access tokens.",
  },
  delete: {
    header: "Delete",
    verb: "Delete",
    done: "Deleted",
    description: "",
  },
};

interface Props {
  poolId: string;
  action: UserAction;
  usernames: readonly string[];
  // Tên hiển thị của từng username (email pool: username là UUID)
  labelOf?: (username: string) => string;
  onDismiss: () => void;
  onDone: () => void; // gọi khi thành công, thay cho onDismiss
}

// Chỉ mount khi mở
export function UserActionModal({ poolId, action, usernames, labelOf, onDismiss, onDone }: Props) {
  const userActions = useUserActions(poolId);
  const copy = ACTION_COPY[action];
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
        <Alert type='warning'>The users and their group memberships are deleted.</Alert>
      ) : (
        <Box color='text-body-secondary'>{copy.description}</Box>
      )}
    </BulkActionModal>
  );
}
