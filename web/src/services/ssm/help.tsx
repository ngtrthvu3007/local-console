import HelpPanel from "@cloudscape-design/components/help-panel";
import Link from "@cloudscape-design/components/link";
import { SSM_SERVICE_ID } from "@localconsole/core/ssm";
import { SERVICE_DOCS_URL } from "@shared/constants.ts";
import { HelpAgentSection } from "@shared/components/HelpAgentSection.tsx";

export function SsmHelp() {
  return (
    <HelpPanel
      header={<h2>AWS Systems Manager</h2>}
      footer={
        <Link href={`${SERVICE_DOCS_URL}/${SSM_SERVICE_ID}`} external>
          Learn more
        </Link>
      }
    >
      <p>Parameter Store: the configuration values your app loads at run time.</p>
      <h3>Common tasks</h3>
      <ul>
        <li>
          <b>Create parameter</b> with a path such as <code>/app/dev/db-host</code>.
        </li>
        <li>
          Copy the code from the <b>Connect</b> card into your app.
        </li>
        <li>
          Enter a <b>Path</b> on the list to see what your app loads.
        </li>
      </ul>
      <HelpAgentSection
        serviceId={SSM_SERVICE_ID}
        tools={["ssm_read_parameter", "ssm_put_parameter"]}
      />
      <h3>Differs from AWS</h3>
      <ul>
        <li>
          A disabled KMS key on a <code>SecureString</code> keeps working.
        </li>
      </ul>
    </HelpPanel>
  );
}
