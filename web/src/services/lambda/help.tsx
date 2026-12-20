import HelpPanel from "@cloudscape-design/components/help-panel";
import Link from "@cloudscape-design/components/link";
import { LAMBDA_SERVICE_ID } from "@localconsole/core/lambda";
import { SERVICE_DOCS_URL } from "@shared/constants.ts";
import { HelpAgentSection } from "@shared/components/HelpAgentSection.tsx";

export function LambdaHelp() {
  return (
    <HelpPanel
      header={<h2>AWS Lambda</h2>}
      footer={
        <Link href={`${SERVICE_DOCS_URL}/${LAMBDA_SERVICE_ID}`} external>
          Learn more
        </Link>
      }
    >
      <p>Write, deploy and test functions without a build pipeline.</p>
      <h3>Common tasks</h3>
      <ul>
        <li>
          Edit the handler on <b>Code</b> and choose <b>Deploy</b>.
        </li>
        <li>
          On <b>Test</b>, pick an event, then read the response and logs.
        </li>
        <li>
          <b>Add trigger</b> on <b>Triggers</b> to connect a bucket, queue, table or stream.
        </li>
      </ul>
      <HelpAgentSection
        serviceId={LAMBDA_SERVICE_ID}
        tools={["lambda_deploy_code", "lambda_invoke_function"]}
      />
      <h3>Differs from AWS</h3>
      <ul>
        <li>The first invoke downloads the runtime image: slow, and it fails offline.</li>
        <li>A deleted function's triggers stay, and run again on a new function with its name.</li>
      </ul>
    </HelpPanel>
  );
}
