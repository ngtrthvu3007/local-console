import Box from "@cloudscape-design/components/box";
import SpaceBetween from "@cloudscape-design/components/space-between";
import type { TableProps } from "@shared/components/ResponsiveTable.tsx";
import type { LifecycleRule } from "@aws-sdk/client-s3";
import { EnabledStatus } from "@shared/components/StatusBadge.tsx";
import { NOT_AVAILABLE } from "@localconsole/core/shared";
import { notifyOutcome } from "@shared/hooks/useNotify.ts";
import {
  LIFECYCLE_STATUS,
  describeLifecycleActions,
  lifecycleScope,
  toLifecycleRule,
} from "@localconsole/core/s3";
import { useLifecycleRules, useSaveLifecycleRules } from "../../hooks/useBucketSettings.ts";
import { LifecycleModal } from "./LifecycleModal.tsx";
import { RulesSection } from "./RulesSection.tsx";

const ruleId = (rule: LifecycleRule) => rule.ID ?? NOT_AVAILABLE;

function ActionsCell({ rule }: { rule: LifecycleRule }) {
  const actions = describeLifecycleActions(rule);
  if (!actions.length) return NOT_AVAILABLE;
  return (
    <SpaceBetween size='xxxs'>
      {actions.map((action) => (
        <Box key={action}>{action}</Box>
      ))}
    </SpaceBetween>
  );
}

const COLUMNS: TableProps.ColumnDefinition<LifecycleRule>[] = [
  { id: "name", header: "Name", isRowHeader: true, cell: ruleId },
  {
    id: "status",
    header: "Status",
    cell: (rule) => <EnabledStatus enabled={rule.Status === LIFECYCLE_STATUS.enabled} />,
  },
  { id: "scope", header: "Scope", cell: lifecycleScope },
  { id: "actions", header: "Actions", cell: (rule) => <ActionsCell rule={rule} /> },
];

const DESCRIPTION =
  "Expire objects, clean up old versions and abort unfinished uploads automatically.";

export function LifecycleSection({ bucket }: { bucket: string }) {
  const lifecycle = useLifecycleRules(bucket);
  const saveRules = useSaveLifecycleRules(bucket);
  return (
    <RulesSection
      title='Lifecycle rules'
      description={DESCRIPTION}
      createText='Create lifecycle rule'
      empty={{ title: "No lifecycle rules" }}
      rules={lifecycle.data ?? []}
      query={lifecycle}
      ruleId={ruleId}
      columns={COLUMNS}
      saving={saveRules.isPending}
      save={(rules, success, then) =>
        saveRules.mutate(
          rules,
          notifyOutcome({ success, errorHeader: "Couldn't save lifecycle rules", then }),
        )
      }
      createModal={({ existingIds, onCreate, onDismiss }) => (
        <LifecycleModal
          existingIds={existingIds}
          saving={saveRules.isPending}
          onDismiss={onDismiss}
          onSave={(values) =>
            onCreate(toLifecycleRule(values), `Created lifecycle rule ${values.id}`)
          }
        />
      )}
    />
  );
}
