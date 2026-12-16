import { useState } from "react";
import { EmptyState } from "@shared/components/TableStates.tsx";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import {
  FunctionTriggersTable,
  TRIGGER_COLUMNS,
} from "../../lambda/components/FunctionTriggersTable.tsx";
import { useQueueTriggers } from "../hooks/useQueueTriggers.ts";
import type { Queue } from "@localconsole/core/sqs";
import { AddTriggerModal } from "./AddTriggerModal.tsx";

const COLUMNS = [TRIGGER_COLUMNS.function, TRIGGER_COLUMNS.batchSize, TRIGGER_COLUMNS.state];

export function TriggersTab({ queue }: { queue: Queue }) {
  const { ref, compact } = useIsCompact();
  const triggers = useQueueTriggers(queue);
  const [adding, setAdding] = useState(false);

  return (
    <div ref={ref}>
      <FunctionTriggersTable
        triggers={triggers}
        columns={COLUMNS}
        compact={compact}
        description='Functions that run when messages arrive in this queue.'
        empty={
          <EmptyState title='No Lambda triggers' description='No function reads this queue yet.' />
        }
        addAction={{ primary: true, onClick: () => setAdding(true) }}
      />
      {adding && <AddTriggerModal queue={queue} onDismiss={() => setAdding(false)} />}
    </div>
  );
}
