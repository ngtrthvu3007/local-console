import HelpPanel from "@cloudscape-design/components/help-panel";
import Link from "@cloudscape-design/components/link";
import { SNS_SERVICE_ID } from "@localconsole/core/sns";
import { SERVICE_DOCS_URL } from "@shared/constants.ts";
import { HelpAgentSection } from "@shared/components/HelpAgentSection.tsx";

export function SnsHelp() {
  return (
    <HelpPanel
      header={<h2>Amazon SNS</h2>}
      footer={
        <Link href={`${SERVICE_DOCS_URL}/${SNS_SERVICE_ID}`} external>
          Learn more
        </Link>
      }
    >
      <p>Topics that fan out to your queues, functions and HTTP endpoints.</p>
      <h3>Common tasks</h3>
      <ul>
        <li>
          Create a topic, then <b>Create subscription</b> to a queue or function.
        </li>
        <li>
          <b>Publish message</b> and check that it arrived.
        </li>
        <li>
          Read your app's texts under <b>Text messaging (SMS)</b>.
        </li>
      </ul>
      <HelpAgentSection
        serviceId={SNS_SERVICE_ID}
        tools={["sns_publish_message", "sns_create_subscription"]}
      />
      <h3>Differs from AWS</h3>
      <ul>
        <li>Only SQS, Lambda and HTTP(S) subscriptions deliver.</li>
        <li>
          To reach your machine from Floci, use <code>host.docker.internal</code>.
        </li>
      </ul>
    </HelpPanel>
  );
}
