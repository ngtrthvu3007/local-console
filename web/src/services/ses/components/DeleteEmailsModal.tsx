import Box from "@cloudscape-design/components/box";
import { BulkActionModal } from "@shared/components/modal";
import { useLoadedConfig } from "@shared/hooks";
import { pluralize } from "@localconsole/core/shared";
import { useDeleteEmails } from "../hooks/useMailbox.ts";
import { NO_SUBJECT, type Email } from "@localconsole/core/ses";

interface Props {
  emails: readonly Email[];
  all: boolean;
  onDismiss: () => void;
  onDeleted: () => void;
}

export function DeleteEmailsModal({ emails, all, onDismiss, onDeleted }: Props) {
  const { region } = useLoadedConfig();
  const deleteEmails = useDeleteEmails();

  return (
    <BulkActionModal
      mutation={deleteEmails}
      items={emails.map((email) => email.Id)}
      lines={emails.map((email) => email.Subject || NO_SUBJECT)}
      noun='email'
      header={all ? "Delete all emails" : `Delete ${pluralize(emails.length, "email")}?`}
      onDismiss={onDismiss}
      onDone={onDeleted}
    >
      {all && <Box>Only emails in {region} are deleted.</Box>}
    </BulkActionModal>
  );
}
