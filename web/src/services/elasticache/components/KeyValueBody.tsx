import { useState } from "react";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { PageSpinner, ResponsiveActions } from "@shared/components";
import { ValueEditor } from "@shared/components/form";
import { EmptyState, ErrorState } from "@shared/components/table";
import { notifyOutcome } from "@shared/hooks";
import type { KeyValue } from "@server/routes/redis/contract.ts";
import {
  binaryValueNote,
  UNSUPPORTED_KEY_NOTE,
  unsupportedKeyTitle,
} from "@localconsole/core/elasticache";
import { STRING_EDITOR_HEIGHT_PX } from "../constants.ts";
import { isKeyNotFound, useUpdateKey, type KeyValueQuery } from "../hooks/useRedis.ts";
import { CollectionTable } from "./CollectionTable.tsx";

type StringValue = Extract<KeyValue, { kind: "string" }>;

function StringEditor({ cluster, value }: { cluster: string; value: StringValue }) {
  const updateKey = useUpdateKey(cluster, value.name);
  const [text, setText] = useState(value.value ?? "");
  const changed = text !== value.value;

  // Binary or too large: saving the decoded string back would corrupt the original data
  if (value.value === null) {
    return <Box color='text-body-secondary'>{binaryValueNote(value.length)}</Box>;
  }

  const save = () =>
    updateKey.mutate(
      { operation: "setString", value: text },
      notifyOutcome({ success: `Saved ${value.name}`, errorHeader: `Couldn't save ${value.name}` }),
    );

  return (
    <SpaceBetween size='s'>
      <ValueEditor value={text} onChange={setText} height={STRING_EDITOR_HEIGHT_PX} />
      <ResponsiveActions footer>
        <Button disabled={!changed} onClick={() => setText(value.value ?? "")}>
          Reset
        </Button>
        <Button variant='primary' disabled={!changed} loading={updateKey.isPending} onClick={save}>
          Save
        </Button>
      </ResponsiveActions>
    </SpaceBetween>
  );
}

interface Props {
  cluster: string;
  name: string;
  query: KeyValueQuery;
  value?: KeyValue;
}

export function KeyValueBody({ cluster, name, query, value }: Props) {
  if (query.isLoading) return <PageSpinner />;
  if (isKeyNotFound(query.error)) {
    return (
      <EmptyState
        title={`Key ${name} no longer exists`}
        description='It was deleted or it expired.'
      />
    );
  }
  if (!value) return <ErrorState error={query.error} onRetry={() => query.refetch()} />;

  switch (value.kind) {
    case "string":
      return <StringEditor key={value.name} cluster={cluster} value={value} />;
    case "unsupported":
      return (
        <EmptyState title={unsupportedKeyTitle(value.type)} description={UNSUPPORTED_KEY_NOTE} />
      );
    default:
      return (
        <CollectionTable
          key={value.name}
          cluster={cluster}
          name={name}
          value={value}
          query={query}
        />
      );
  }
}
