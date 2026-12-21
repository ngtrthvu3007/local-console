import HelpPanel from "@cloudscape-design/components/help-panel";
import Link from "@cloudscape-design/components/link";
import { STEPFUNCTIONS_SERVICE_ID } from "@localconsole/core/stepfunctions";
import { SERVICE_DOCS_URL } from "@shared/constants.ts";
import { HelpAgentSection } from "@shared/components/HelpAgentSection.tsx";

export function StepFunctionsHelp() {
  return (
    <HelpPanel
      header={<h2>AWS Step Functions</h2>}
      footer={
        <Link href={`${SERVICE_DOCS_URL}/${STEPFUNCTIONS_SERVICE_ID}`} external>
          Learn more
        </Link>
      }
    >
      <p>Run the state machines you deployed and follow each run step by step.</p>
      <h3>Common tasks</h3>
      <ul>
        <li>
          Open a state machine and choose <b>Start execution</b>.
        </li>
        <li>Select a step to read its input and output.</li>
        <li>When a Task fails, follow its link to the function's logs.</li>
      </ul>
      <HelpAgentSection
        serviceId={STEPFUNCTIONS_SERVICE_ID}
        tools={["stepfunctions_start_execution", "stepfunctions_read_execution"]}
      />
      <h3>Differs from AWS</h3>
      <ul>
        <li>
          <code>Wait</code> and <code>Retry</code> stop at 30 seconds.
        </li>
        <li>
          Only some <code>aws-sdk:*</code> tasks run. Call a Lambda function for the rest.
        </li>
      </ul>
    </HelpPanel>
  );
}
