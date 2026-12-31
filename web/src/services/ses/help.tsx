import HelpPanel from "@cloudscape-design/components/help-panel";
import Link from "@cloudscape-design/components/link";
import { HelpAgentSection } from "@shared/components";
import { SES_SERVICE_ID } from "@localconsole/core/ses";
import { SERVICE_DOCS_URL } from "@shared/constants.ts";

export function SesHelp() {
  return (
    <HelpPanel
      header={<h2>Amazon SES</h2>}
      footer={
        <Link href={`${SERVICE_DOCS_URL}/${SES_SERVICE_ID}`} external>
          Learn more
        </Link>
      }
    >
      <p>
        Floci keeps every email your app sends instead of delivering it. You read them here, in a
        local mailbox.
      </p>
      <h3>Common tasks</h3>
      <ul>
        <li>
          Under <b>Identities</b>, add the address your app sends from, then copy the code into your
          app.
        </li>
        <li>
          To try it without your app, select an identity and choose <b>Send test email</b>. It can
          also simulate a bounce or a complaint.
        </li>
        <li>
          Open <b>Mailbox</b> with <b>Auto refresh</b> on and click an email to check its HTML, text
          and attachments.
        </li>
        <li>
          Under <b>Templates</b>, create or edit an email template, then select it and choose{" "}
          <b>Test template</b> to see it with your own data.
        </li>
        <li>
          To react to mail events, create a configuration set with an event destination and make it
          the identity's default.
        </li>
      </ul>
      <HelpAgentSection serviceId={SES_SERVICE_ID} tools={["ses_read_email", "ses_send_email"]} />
      <h3>Differs from AWS</h3>
      <ul>
        <li>Nothing is delivered. Every email stays in the mailbox.</li>
        <li>
          Domain identities stay pending until their DKIM records exist in Route 53, so mail from
          them is rejected. Send from an email identity instead.
        </li>
        <li>
          Templates only fill in simple variables like <code>{"{{name}}"}</code>. Conditions, loops
          and nested fields are not supported.
        </li>
        <li>
          Previews load remote images. If an image URL contains a template variable, <b>Render</b>{" "}
          sends its value to that host, so use made-up data.
        </li>
        <li>
          Delivery delay events are never sent; Reject only for mail with the EICAR test string.
        </li>
      </ul>
    </HelpPanel>
  );
}
