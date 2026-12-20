import HelpPanel from "@cloudscape-design/components/help-panel";
import Link from "@cloudscape-design/components/link";
import { MQ_SERVICE_ID } from "@localconsole/core/mq";
import { SERVICE_DOCS_URL } from "@shared/constants.ts";
import { HelpAgentSection } from "@shared/components/HelpAgentSection.tsx";

export function MqHelp() {
  return (
    <HelpPanel
      header={<h2>Amazon MQ</h2>}
      footer={
        <Link href={`${SERVICE_DOCS_URL}/${MQ_SERVICE_ID}`} external>
          Learn more
        </Link>
      }
    >
      <p>RabbitMQ brokers for your app, without the RabbitMQ UI.</p>
      <h3>Common tasks</h3>
      <ul>
        <li>
          <b>Create broker</b> and keep the password.
        </li>
        <li>
          Open the broker and <b>Sign in</b> on the <b>Queues</b> tab.
        </li>
        <li>
          <b>Publish message</b>, then <b>Peek messages</b>.
        </li>
      </ul>
      <HelpAgentSection
        serviceId={MQ_SERVICE_ID}
        tools={["mq_publish_message", "mq_peek_message"]}
      />
      <h3>Differs from AWS</h3>
      <ul>
        <li>
          From your machine, use <code>localhost</code> on a port in 5672–5699.
        </li>
        <li>
          <b>Reboot</b> doesn't restart the broker.
        </li>
      </ul>
    </HelpPanel>
  );
}
