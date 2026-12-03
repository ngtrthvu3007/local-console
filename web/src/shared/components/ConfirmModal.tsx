import { Children, isValidElement, useEffect, useState, type ReactNode } from "react";
import Box from "@cloudscape-design/components/box";
import FormField from "@cloudscape-design/components/form-field";
import Input from "@cloudscape-design/components/input";
import Modal from "@cloudscape-design/components/modal";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { ModalFooter } from "./ModalFooter.tsx";

export const CONFIRM_DELETE = "delete";
export const CONFIRM_PERMANENT_DELETE = "permanently delete";

interface Props {
  visible: boolean;
  header: string;
  children?: ReactNode;
  confirmText?: string;
  actionText: string;
  loading?: boolean;
  onConfirm: () => void;
  onDismiss: () => void;
}

export function ConfirmModal({
  visible,
  header,
  children,
  confirmText,
  actionText,
  loading,
  onConfirm,
  onDismiss,
}: Props) {
  const [typedText, setTypedText] = useState("");

  // Clear the typed text however the modal closes, so reopening doesn't start with the button enabled
  useEffect(() => {
    if (!visible) setTypedText("");
  }, [visible]);

  const confirmed = !confirmText || typedText === confirmText;
  // Wrap text in one Box: SpaceBetween splits bare text into lines and warns about missing keys
  const body = Children.toArray(children).every(isValidElement) ? children : <Box>{children}</Box>;

  return (
    <Modal
      visible={visible}
      onDismiss={onDismiss}
      header={header}
      footer={
        <ModalFooter
          actionText={actionText}
          disabled={!confirmed}
          loading={loading}
          onAction={onConfirm}
          onCancel={onDismiss}
        />
      }
    >
      <SpaceBetween size='m'>
        {body}
        {confirmText && (
          <FormField label={`To confirm, type "${confirmText}"`}>
            <Input
              value={typedText}
              placeholder={confirmText}
              onChange={({ detail }) => setTypedText(detail.value)}
            />
          </FormField>
        )}
      </SpaceBetween>
    </Modal>
  );
}
