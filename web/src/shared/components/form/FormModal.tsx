import type { ReactNode } from "react";
import Modal, { type ModalProps } from "@cloudscape-design/components/modal";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { ModalFooter } from "../modal/ModalFooter.tsx";

interface Props {
  header: string;
  actionText: string;
  cancelText?: string;
  loading?: boolean;
  disabled?: boolean;
  size?: ModalProps.Size;
  onSubmit: () => void;
  onDismiss: () => void;
  children: ReactNode;
}

// Mount only while open so every open starts a fresh form
export function FormModal(props: Props) {
  const { header, actionText, cancelText, loading, disabled, size, onSubmit, onDismiss, children } =
    props;

  const footer = (
    <ModalFooter
      actionText={actionText}
      cancelText={cancelText}
      loading={loading}
      disabled={disabled}
      onAction={onSubmit}
      onCancel={onDismiss}
    />
  );

  return (
    <Modal visible onDismiss={onDismiss} header={header} size={size} footer={footer}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <SpaceBetween size='m'>{children}</SpaceBetween>
        {/* With several inputs, Enter submits only if the form has a submit button; the real one is in the footer */}
        <button type='submit' hidden aria-hidden tabIndex={-1} disabled={disabled || loading} />
      </form>
    </Modal>
  );
}
