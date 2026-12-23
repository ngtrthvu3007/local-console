import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import { ErrorState } from "@shared/components/TableStates.tsx";
import { LazyCodeEditor } from "@shared/components/LazyCodeEditor.tsx";
import { notifyOutcome } from "@shared/hooks/useNotify.ts";
import {
  resolverRows,
  SCHEMA_SAVE_NOTE,
  STARTER_SCHEMA,
  ORPHANED_RESOLVERS_PREFIX,
  SCHEMA_TIMEOUT,
} from "@localconsole/core/appsync";
import { useResolvers } from "../hooks/useResolvers.ts";
import { useSaveSchema, useSchemaTypes } from "../hooks/useSchema.ts";
import { ResolversTable } from "./ResolversTable.tsx";

const EDITOR_HEIGHT_PX = 420;

interface Props {
  apiId: string;
  compact: boolean;
  // Lives in the detail page: Tabs renders only the active tab, so switching would drop the draft
  draft?: string;
  onDraftChange: (draft?: string) => void;
}

export function SchemaTab({ apiId, compact, draft, onDraftChange }: Props) {
  const { schema, types, typeNames } = useSchemaTypes(apiId);
  const save = useSaveSchema(apiId);
  const saved = schema.data ?? STARTER_SCHEMA;
  const text = draft ?? saved;
  const changed = draft !== undefined ? draft !== schema.data : schema.data === null;

  const resolvers = useResolvers(apiId, typeNames);
  const rows = resolverRows(types, resolvers.data ?? []);

  const submit = () =>
    save.mutate(text, {
      ...notifyOutcome({
        success: "Saved schema",
        errorHeader: "Couldn't save schema",
        then: () => onDraftChange(undefined),
      }),
      // Errors show only in the Schema block's Alert (Floci's error list), not as a flash
      onError: undefined,
    });

  const header = (
    <Header
      variant='h2'
      description={SCHEMA_SAVE_NOTE}
      actions={
        <Button
          variant='primary'
          disabled={!changed || !schema.isSuccess}
          loading={save.isPending}
          onClick={submit}
        >
          Save schema
        </Button>
      }
    >
      Schema
    </Header>
  );

  return (
    <SpaceBetween size='l'>
      <Container header={header}>
        <SpaceBetween size='m'>
          {save.error && (
            <Alert
              type='error'
              header={
                save.error.message === SCHEMA_TIMEOUT ||
                save.error.message.startsWith(ORPHANED_RESOLVERS_PREFIX)
                  ? undefined
                  : "Floci didn't accept the schema"
              }
            >
              {save.error.message.split("\n").map((line) => (
                <Box key={line}>{line}</Box>
              ))}
            </Alert>
          )}
          {schema.isLoading && <StatusIndicator type='loading'>Loading schema</StatusIndicator>}
          {/* Read failed (not "no schema yet"): don't show the sample, saving it would overwrite the real schema */}
          {schema.isError && (
            <ErrorState error={schema.error} onRetry={() => void schema.refetch()} />
          )}
          {schema.isSuccess && (
            <LazyCodeEditor
              value={text}
              onChange={(value) => onDraftChange(value === schema.data ? undefined : value)}
              language='graphqlschema'
              height={EDITOR_HEIGHT_PX}
            />
          )}
        </SpaceBetween>
      </Container>
      <ResolversTable apiId={apiId} rows={rows} loading={resolvers.isLoading} compact={compact} />
    </SpaceBetween>
  );
}
