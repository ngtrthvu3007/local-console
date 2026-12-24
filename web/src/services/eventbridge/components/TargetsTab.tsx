import { useState } from "react";
import type { Target } from "@aws-sdk/client-eventbridge";
import Header from "@cloudscape-design/components/header";
import { ActionBar, type BarAction, refreshAction } from "@shared/components";
import { ConfirmModal } from "@shared/components/modal";
import {
  emptyOrError,
  EmptyState,
  selectionLabels,
  Table,
  type TableProps,
} from "@shared/components/table";
import { notifyOutcome, useIsCompact } from "@shared/hooks";
import { NOT_AVAILABLE, pluralize, lastArnPart } from "@localconsole/core/shared";
import { QueueLink } from "../../sqs/components/QueueLink.tsx";
import { useRemoveTargets, useTargets } from "../hooks/useTargets.ts";
import {
  addableKindOf,
  eventbridgeRoutes,
  TARGET_KINDS,
  targetInputLabel,
  targetKindOfArn,
} from "@localconsole/core/eventbridge";
import { TargetResource } from "./TargetResource.tsx";

const ID_FIELD = "Id";

const columns: TableProps.ColumnDefinition<Target>[] = [
  {
    id: "type",
    header: "Type",
    isRowHeader: true,
    cell: (target) => TARGET_KINDS[targetKindOfArn(target.Arn ?? "")],
  },
  {
    id: "resource",
    header: "Resource",
    cell: (target) => (
      <TargetResource
        arn={target.Arn ?? ""}
        ecsTaskDefinition={target.EcsParameters?.TaskDefinitionArn}
        rule
      />
    ),
  },
  { id: "input", header: "Input", cell: targetInputLabel },
  {
    id: "deadLetterQueue",
    header: "Dead-letter queue",
    cell: (target) =>
      target.DeadLetterConfig?.Arn ? (
        <QueueLink name={lastArnPart(target.DeadLetterConfig.Arn)} />
      ) : (
        NOT_AVAILABLE
      ),
  },
];

export function TargetsTab({ bus, rule }: { bus: string; rule: string }) {
  const { ref, compact } = useIsCompact();
  const targets = useTargets(bus, rule);
  const removeTargets = useRemoveTargets(bus, rule);
  const [selected, setSelected] = useState<Target[]>([]);
  const [removing, setRemoving] = useState(false);
  const one = selected.length === 1 ? selected[0] : undefined;
  const editKind = one && addableKindOf(one.Arn ?? "");

  const remove = () =>
    removeTargets.mutate(
      selected.map((target) => target.Id ?? ""),
      notifyOutcome({
        success: `Removed ${pluralize(selected.length, "target")}`,
        errorHeader: "Couldn't remove",
        then: () => {
          setRemoving(false);
          setSelected([]);
        },
      }),
    );

  const barActions: BarAction[] = [
    refreshAction(targets),
    {
      id: "edit",
      text: "Edit",
      disabled: !editKind,
      disabledReason:
        one && !editKind
          ? `The console can't edit ${TARGET_KINDS[targetKindOfArn(one.Arn ?? "")]} targets.`
          : undefined,
      href: one?.Id && eventbridgeRoutes.editTarget(bus, rule, one.Id),
    },
    { id: "remove", text: "Remove", disabled: !selected.length, onClick: () => setRemoving(true) },
    {
      id: "add",
      text: "Add target",
      primary: true,
      quiet: true,
      href: eventbridgeRoutes.createTarget(bus, rule),
    },
  ];

  return (
    <div ref={ref}>
      <Table
        variant='container'
        items={targets.data ?? []}
        trackBy={ID_FIELD}
        selectionType='multi'
        ariaLabels={selectionLabels<Target>("target", (target) => target.Id ?? "")}
        selectedItems={selected}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
        loading={targets.isLoading}
        loadingText='Loading targets'
        columnDefinitions={columns}
        wrapLines
        empty={emptyOrError(
          targets,
          <EmptyState title='No targets' description='This rule has nowhere to send events.' />,
        )}
        header={
          <Header
            counter={targets.data ? `(${targets.data.length})` : undefined}
            actions={<ActionBar compact={compact} actions={barActions} />}
          >
            Targets
          </Header>
        }
      />
      <ConfirmModal
        visible={removing}
        header={`Remove ${pluralize(selected.length, "target")}?`}
        actionText='Remove'
        loading={removeTargets.isPending}
        onDismiss={() => setRemoving(false)}
        onConfirm={remove}
      >
        {selected.map((target) => lastArnPart(target.Arn ?? "")).join(", ")}
      </ConfirmModal>
    </div>
  );
}
