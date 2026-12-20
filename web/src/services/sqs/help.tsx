import HelpPanel from "@cloudscape-design/components/help-panel";
import Link from "@cloudscape-design/components/link";
import { SQS_SERVICE_ID } from "@localconsole/core/sqs";
import { SERVICE_DOCS_URL } from "@shared/constants.ts";
import { HelpAgentSection } from "@shared/components/HelpAgentSection.tsx";

export function SqsHelp() {
  return (
    <HelpPanel
      header={<h2>Amazon SQS</h2>}
      footer={
        <Link href={`${SERVICE_DOCS_URL}/${SQS_SERVICE_ID}`} external>
          Learn more
        </Link>
      }
    >
      <p>
        Queues your app sends to and reads from. Check what your app sent, then play producer or
        consumer while you test.
      </p>
      <h3>Common tasks</h3>
      <ul>
        <li>
          Create a queue, then copy its URL or code from the <b>Connect</b> card on the{" "}
          <b>Settings</b> tab.
        </li>
        <li>
          Open the <b>Messages</b> tab with <b>Auto refresh</b> on to watch what your app sends.
        </li>
        <li>
          Use <b>Send message</b> to feed your worker, or <b>Poll for messages</b> to read and
          delete like a consumer.
        </li>
      </ul>
      <HelpAgentSection
        serviceId={SQS_SERVICE_ID}
        tools={["sqs_send_message", "sqs_peek_message"]}
      />
      <h3>Differs from AWS</h3>
      <ul>
        <li>
          Queue URLs use <code>localhost.floci.io</code>, which points to <code>127.0.0.1</code>{" "}
          through public DNS. Offline, add <code>127.0.0.1 localhost.floci.io</code> to{" "}
          <code>/etc/hosts</code>.
        </li>
        <li>
          Delete a dead-letter queue and Floci drops the source queue's failed messages for good.
        </li>
        <li>A disabled KMS key on a queue keeps working.</li>
      </ul>
    </HelpPanel>
  );
}
