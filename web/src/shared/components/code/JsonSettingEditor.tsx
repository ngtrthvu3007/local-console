import { useEffect, useState } from "react";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import { jsonError } from "@localconsole/core/shared";
import { ConfirmModal } from "../modal/ConfirmModal.tsx";
import { LazyCodeEditor } from "./LazyCodeEditor.tsx";
import { ErrorState, type FailableQuery } from "../table/TableStates.tsx";

interface Props {
  title: string;
  description: string;
  savedText: string | null;
  query: FailableQuery & { isLoading: boolean };
  saving: boolean;
  exampleText: string;
  onSave: (text: string) => void;
  onDelete: (then: () => void) => void;
  validate?: (value: unknown) => string | undefined;
}

export function JsonSettingEditor({
  title,
  description,
  savedText,
  query,
  saving,
  exampleText,
  onSave,
  onDelete,
  validate,
}: Props) {
  const [draft, setDraft] = useState("");
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  useEffect(() => setDraft(savedText ?? ""), [savedText]);

  const error =
    jsonError(draft) ?? (draft.trim() && validate ? validate(JSON.parse(draft)) : undefined);
  const changed = draft !== (savedText ?? "");
  // After a load error the saved value is unknown: lock every button so the real config isn't overwritten
  const locked = query.isLoading || query.isError;

  const body = query.isLoading ? (
    <StatusIndicator type='loading'>Loading settings</StatusIndicator>
  ) : query.isError ? (
    <ErrorState error={query.error} onRetry={() => query.refetch()} />
  ) : (
    <FormField stretch errorText={error}>
      <LazyCodeEditor value={draft} onChange={setDraft} />
    </FormField>
  );

  return (
    <Container
      header={
        <Header
          variant='h2'
          description={description}
          actions={
            <SpaceBetween direction='horizontal' size='xs'>
              <Button disabled={locked} onClick={() => setDraft(exampleText)}>
                Insert example
              </Button>
              <Button
                disabled={locked || savedText === null}
                onClick={() => setConfirmingDelete(true)}
              >
                Delete
              </Button>
              <Button
                variant='primary'
                disabled={locked || !changed || !draft.trim() || Boolean(error)}
                loading={saving}
                onClick={() => onSave(draft)}
              >
                Save
              </Button>
            </SpaceBetween>
          }
        >
          {title}
        </Header>
      }
    >
      {body}
      <ConfirmModal
        visible={confirmingDelete}
        header={`Delete ${title.toLowerCase()}?`}
        actionText='Delete'
        loading={saving}
        onDismiss={() => setConfirmingDelete(false)}
        onConfirm={() => onDelete(() => setConfirmingDelete(false))}
      />
    </Container>
  );
}
