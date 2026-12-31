import { useState } from "react";
import type { UserPoolType } from "@aws-sdk/client-cognito-identity-provider";
import Alert from "@cloudscape-design/components/alert";
import Button from "@cloudscape-design/components/button";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { Table, type TableProps, TwoLineCell } from "@shared/components/table";
import { useFlociStatus } from "@shared/hooks";
import { isFlociNoteShown, NOT_AVAILABLE } from "@localconsole/core/shared";
import { FunctionLink } from "../../lambda/components/FunctionLink.tsx";
import {
  CUSTOM_SENDER_HINT,
  FEDERATED_PRE_SIGN_UP_NOTE,
  poolTriggerRows,
} from "@localconsole/core/cognito";
import { EditTriggersModal } from "./EditTriggersModal.tsx";

type TriggerRow = ReturnType<typeof poolTriggerRows>[number];

const COLUMNS: TableProps.ColumnDefinition<TriggerRow>[] = [
  {
    id: "trigger",
    header: "Trigger",
    isRowHeader: true,
    cell: (row) =>
      row.editable ? row.label : <TwoLineCell primary={row.label} secondary={CUSTOM_SENDER_HINT} />,
  },
  {
    id: "function",
    header: "Function",
    cell: (row) => (row.arn ? <FunctionLink arn={row.arn} /> : NOT_AVAILABLE),
  },
];

export function TriggersTab({ pool, poolId }: { pool: UserPoolType; poolId: string }) {
  const { version } = useFlociStatus();
  const [editing, setEditing] = useState(false);

  return (
    <SpaceBetween size='l'>
      <Table
        trackBy='key'
        items={poolTriggerRows(pool.LambdaConfig)}
        columnDefinitions={COLUMNS}
        wrapLines
        header={
          <Header variant='h2' actions={<Button onClick={() => setEditing(true)}>Edit</Button>}>
            Lambda triggers
          </Header>
        }
      />
      {isFlociNoteShown(FEDERATED_PRE_SIGN_UP_NOTE, version) && (
        <Alert type='info'>{FEDERATED_PRE_SIGN_UP_NOTE.text}</Alert>
      )}
      {editing && (
        <EditTriggersModal pool={pool} poolId={poolId} onDismiss={() => setEditing(false)} />
      )}
    </SpaceBetween>
  );
}
