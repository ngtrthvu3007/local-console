import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import type { KeyValuePairsProps } from "@cloudscape-design/components/key-value-pairs";
import SpaceBetween from "@cloudscape-design/components/space-between";
import jsonHighlight from "@cloudscape-design/code-view/highlight/json";
import { DetailPairs } from "@shared/components/DetailPairs.tsx";
import { CodeSnippet } from "@shared/components/CodeSnippet.tsx";
import { ConnectCard } from "@shared/components/CodeSamples.tsx";
import { copyable } from "@shared/components/CopyButton.tsx";
import { NOT_AVAILABLE, reformatJson } from "@localconsole/core/shared";
import { ITEM_LIST_WIDTH_PX } from "@shared/constants.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { ruleSample } from "../codeSamples.ts";
import { BusLink } from "./BusLink.tsx";
import { RULE_TYPES, ruleType, type Rule } from "@localconsole/core/eventbridge";

const DETAILS_COLUMNS = 3;

export function RuleDetailsTab({ rule }: { rule: Rule }) {
  const { ref, compact } = useIsCompact(ITEM_LIST_WIDTH_PX);

  const items: KeyValuePairsProps.Item[] = [
    { label: "Type", value: RULE_TYPES[ruleType(rule)] },
    { label: "State", value: rule.enabled ? "Enabled" : "Disabled" },
    { label: "Event bus", value: <BusLink name={rule.bus} /> },
    { label: "Description", value: rule.description ?? NOT_AVAILABLE },
    ...(rule.scheduleExpression
      ? [{ label: "Schedule expression", value: rule.scheduleExpression }]
      : []),
  ];

  return (
    <div ref={ref}>
      <SpaceBetween size='l'>
        <Container header={<Header variant='h2'>General</Header>}>
          <DetailPairs
            columns={compact ? 1 : DETAILS_COLUMNS}
            wideItems={[{ label: "ARN", value: copyable(rule.arn) }]}
            items={items}
          />
        </Container>
        {rule.eventPattern && (
          <Container header={<Header variant='h2'>Event pattern</Header>}>
            <CodeSnippet code={reformatJson(rule.eventPattern)} highlight={jsonHighlight} />
          </Container>
        )}
        <ConnectCard sample={ruleSample(rule)} />
      </SpaceBetween>
    </div>
  );
}
