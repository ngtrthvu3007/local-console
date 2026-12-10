import HelpPanel from "@cloudscape-design/components/help-panel";
import Link from "@cloudscape-design/components/link";
import { LAMBDA_SERVICE_ID } from "@localconsole/core/lambda";
import { SERVICE_DOCS_URL } from "@shared/constants.ts";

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
      <p>
        Write, deploy and test functions without a build pipeline. You edit Node.js or Python code
        right on the page and run it on Floci.
      </p>
      <h3>Common tasks</h3>
      <ul>
        <li>
          Create a function, edit the handler on the <b>Code</b> tab and choose <b>Deploy</b>.
        </li>
        <li>
          On the <b>Test</b> tab, pick a template or write an event, then read the response and
          logs.
        </li>
        <li>
          Use <b>Add trigger</b> on the <b>Triggers</b> tab to connect a bucket, queue, table or
          stream.
        </li>
        <li>
          Check later runs on the <b>Monitor</b> tab.
        </li>
      </ul>
      <h3>Differs from AWS</h3>
      <ul>
        <li>
          The first invoke downloads the runtime image (Node.js is about 140 MB). It's slow, and it
          fails offline.
        </li>
        <li>
          Floci keeps a deleted function's queue and stream triggers. They run again if you create a
          function with the same name. The delete dialog removes them for you.
        </li>
        <li>A disabled KMS key on environment variables keeps working.</li>
      </ul>
    </HelpPanel>
  );
}
