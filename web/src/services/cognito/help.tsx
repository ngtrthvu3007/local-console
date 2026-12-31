import HelpPanel from "@cloudscape-design/components/help-panel";
import Link from "@cloudscape-design/components/link";
import { HelpAgentSection } from "@shared/components";
import { useFlociStatus } from "@shared/hooks";
import { COGNITO_SERVICE_ID, RESET_CODE_NOTE } from "@localconsole/core/cognito";
import { isFlociNoteShown } from "@localconsole/core/shared";
import { SERVICE_DOCS_URL } from "@shared/constants.ts";

export function CognitoHelp() {
  const { version } = useFlociStatus();
  return (
    <HelpPanel
      header={<h2>Amazon Cognito</h2>}
      footer={
        <Link href={`${SERVICE_DOCS_URL}/${COGNITO_SERVICE_ID}`} external>
          Learn more
        </Link>
      }
    >
      <p>User pools to test your app's sign-up and sign-in.</p>
      <h3>Common tasks</h3>
      <ul>
        <li>
          <b>Create user pool</b>, then <b>Create app client</b>.
        </li>
        <li>
          <b>Create user</b> with a temporary password, and attributes like <code>custom:role</code>{" "}
          if your app reads them.
        </li>
        <li>
          <b>Test sign-in</b> and check the decoded tokens.
        </li>
      </ul>
      <HelpAgentSection
        serviceId={COGNITO_SERVICE_ID}
        tools={["cognito_create_user", "cognito_sign_in_user"]}
      />
      <h3>Differs from AWS</h3>
      <ul>
        <li>Emails and texts land in the SES mailbox and the SNS SMS inbox.</li>
        <li>A user can be created without an attribute that the pool requires.</li>
        {isFlociNoteShown(RESET_CODE_NOTE, version) && (
          <li>
            <b>Reset password</b>: {RESET_CODE_NOTE.text}
          </li>
        )}
        <li>
          Check <code>iss</code> against the issuer on the <b>Details</b> tab.
        </li>
      </ul>
    </HelpPanel>
  );
}
