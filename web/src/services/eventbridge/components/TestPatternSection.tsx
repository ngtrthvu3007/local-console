import { useEffect, useState } from "react";
import Button from "@cloudscape-design/components/button";
import ExpandableSection from "@cloudscape-design/components/expandable-section";
import FormField from "@cloudscape-design/components/form-field";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import { ResponsiveActions } from "@shared/components/ResponsiveActions.tsx";
import { ValueEditor } from "@shared/components/ValueEditor.tsx";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { errorMessage, jsonObjectError } from "@localconsole/core/shared";
import {
  DEFAULT_SAMPLE_EVENT,
  patternError,
  wrapSampleEvent,
} from "@localconsole/core/eventbridge";
import { useTestPattern } from "../hooks/useRules.ts";
import { SHORT_EDITOR_HEIGHT_PX } from "@shared/constants.ts";

export function TestPatternSection({ pattern }: { pattern: string }) {
  const { region } = useLoadedConfig();
  const test = useTestPattern();
  const [sample, setSample] = useState(DEFAULT_SAMPLE_EVENT);
  const [problem, setProblem] = useState<string>();

  const { reset } = test;
  useEffect(() => {
    reset();
    setProblem(undefined);
  }, [pattern, sample, reset]);

  const run = () => {
    const error =
      patternError(pattern) ?? jsonObjectError(sample, "A sample event is a JSON object.");
    setProblem(error);
    if (!error) test.mutate({ pattern, event: wrapSampleEvent(sample, region) });
  };

  return (
    <ExpandableSection headerText='Test pattern'>
      <SpaceBetween size='s'>
        <FormField
          label='Sample event'
          description='Write source, detail-type and detail. The other fields are filled in for you.'
          errorText={problem}
          stretch
        >
          <ValueEditor value={sample} onChange={setSample} height={SHORT_EDITOR_HEIGHT_PX} />
        </FormField>
        <ResponsiveActions footer>
          <SpaceBetween size='s' direction='horizontal' alignItems='center'>
            <Button formAction='none' loading={test.isPending} onClick={run}>
              Test
            </Button>
            {test.isError && (
              <StatusIndicator type='error'>{errorMessage(test.error)}</StatusIndicator>
            )}
            {test.isSuccess && !problem && (
              <StatusIndicator type={test.data ? "success" : "stopped"}>
                {test.data ? "Match" : "No match"}
              </StatusIndicator>
            )}
          </SpaceBetween>
        </ResponsiveActions>
      </SpaceBetween>
    </ExpandableSection>
  );
}
