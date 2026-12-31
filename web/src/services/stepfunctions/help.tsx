import HelpPanel from "@cloudscape-design/components/help-panel";
import Link from "@cloudscape-design/components/link";
import { HelpAgentSection } from "@shared/components";
import { STEPFUNCTIONS_SERVICE_ID } from "@localconsole/core/stepfunctions";
import { SERVICE_DOCS_URL } from "@shared/constants.ts";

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
      <p>Create state machines, run them and follow each run step by step.</p>
      <h3>Common tasks</h3>
      <ul>
        <li>
          Choose <b>Create state machine</b> and write its definition, or open one your app deployed
          and choose <b>Edit</b>.
        </li>
        <li>
          Open a state machine and choose <b>Start execution</b>.
        </li>
        <li>Select a step to read its input and output.</li>
        <li>When a Task fails, follow its link to the function's logs.</li>
      </ul>
      <HelpAgentSection
        serviceId={STEPFUNCTIONS_SERVICE_ID}
        tools={[
          "stepfunctions_put_state_machine",
          "stepfunctions_start_execution",
          "stepfunctions_read_execution",
        ]}
      />
      <h3>Differs from AWS</h3>
      <ul>
        <li>
          <code>Wait</code> and <code>Retry</code> stop at 30 seconds.
        </li>
        <li>
          Only some <code>aws-sdk:*</code> tasks run. Call a Lambda function for the rest.
        </li>
        <li>The IAM role isn't checked, so a new state machine gets a placeholder role.</li>
      </ul>
    </HelpPanel>
  );
}
