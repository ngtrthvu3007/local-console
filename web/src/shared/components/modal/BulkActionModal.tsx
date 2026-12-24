import type { ReactNode } from "react";
import type { UseMutationResult } from "@tanstack/react-query";
import { pluralize } from "@localconsole/core/shared";
import { notifyBulkOutcome } from "../../hooks/useNotify.ts";
import { CONFIRM_DELETE, ConfirmModal } from "./ConfirmModal.tsx";
import { DeletePreview } from "./DeletePreview.tsx";

interface Props<TVariables> {
  mutation: UseMutationResult<{ count: number; failures: string[] }, unknown, TVariables>;
  items: TVariables;
  lines: readonly ReactNode[];
  // e.g. "queue", "event bus"
  noun: string;
  nouns?: string;
  header?: string;
  verb?: string;
  done?: string;
  confirmText?: string | false;
  children?: ReactNode;
  onDismiss: () => void;
  // Called instead of onDismiss when at least one item succeeded
  onDone: () => void;
}

// When nothing succeeds, just close: a detail page shouldn't navigate away after a failed delete.
// Mount only while open
export function BulkActionModal<TVariables>(props: Props<TVariables>) {
  const { mutation, items, lines, noun, nouns, verb = "Delete", done = "Deleted" } = props;
  const confirmText = props.confirmText ?? CONFIRM_DELETE;

  const submit = () =>
    mutation.mutate(
      items,
      notifyBulkOutcome({
        success: (result) => `${done} ${pluralize(result.count, noun, nouns)}`,
        errorHeader: `Couldn't ${verb.toLowerCase()}`,
        then: (result) => (result.count ? props.onDone() : props.onDismiss()),
      }),
    );

  return (
    <ConfirmModal
      visible
      header={props.header ?? `${verb} ${pluralize(lines.length, noun, nouns)}?`}
      confirmText={confirmText || undefined}
      actionText={verb}
      loading={mutation.isPending}
      onConfirm={submit}
      onDismiss={props.onDismiss}
    >
      <DeletePreview lines={lines} />
      {props.children}
    </ConfirmModal>
  );
}
