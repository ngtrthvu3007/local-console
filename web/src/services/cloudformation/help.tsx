import HelpPanel from "@cloudscape-design/components/help-panel";
import Link from "@cloudscape-design/components/link";
import { HelpAgentSection } from "@shared/components";
import { CLOUDFORMATION_SERVICE_ID } from "@localconsole/core/cloudformation";
import { SERVICE_DOCS_URL } from "@shared/constants.ts";

export function CloudFormationHelp() {
  return (
    <HelpPanel
      header={<h2>AWS CloudFormation</h2>}
      footer={
        <Link href={`${SERVICE_DOCS_URL}/${CLOUDFORMATION_SERVICE_ID}`} external>
          Learn more
        </Link>
      }
    >
      <p>See what CDK, SAM or the CLI deployed, and why a deploy failed.</p>
      <h3>Common tasks</h3>
      <ul>
        <li>
          Open a stack and turn on <b>Failures only</b> on <b>Events</b>.
        </li>
        <li>
          On <b>Resources</b>, look for <b>Stubbed by Floci</b>.
        </li>
        <li>
          Copy values from <b>Outputs</b> into your app.
        </li>
      </ul>
      <HelpAgentSection
        serviceId={CLOUDFORMATION_SERVICE_ID}
        tools={["cloudformation_read_stack", "cloudformation_deploy_stack"]}
      />
      <h3>Differs from AWS</h3>
      <ul>
        <li>Unsupported types are stubbed: the stack succeeds, but nothing is created.</li>
        <li>
          Floci would take over a queue, topic, table or function a template names, so Deploy
          refuses one that already exists.
        </li>
      </ul>
    </HelpPanel>
  );
}
