import HelpPanel from "@cloudscape-design/components/help-panel";
import Link from "@cloudscape-design/components/link";
import { SECRETS_SERVICE_ID } from "@localconsole/core/secretsmanager";
import { SERVICE_DOCS_URL } from "@shared/constants.ts";
import { HelpAgentSection } from "@shared/components/HelpAgentSection.tsx";

export function SecretsManagerHelp() {
  return (
    <HelpPanel
      header={<h2>AWS Secrets Manager</h2>}
      footer={
        <Link href={`${SERVICE_DOCS_URL}/${SECRETS_SERVICE_ID}`} external>
          Learn more
        </Link>
      }
    >
      <p>Credentials and settings your app reads at run time.</p>
      <h3>Common tasks</h3>
      <ul>
        <li>
          <b>Store a new secret</b> as key/value pairs.
        </li>
        <li>
          <b>Retrieve secret value</b> to check what your app reads.
        </li>
        <li>
          Test rotation with <b>Edit rotation</b>, then <b>Rotate secret immediately</b>.
        </li>
      </ul>
      <HelpAgentSection
        serviceId={SECRETS_SERVICE_ID}
        tools={["secretsmanager_read_secret", "secretsmanager_create_secret"]}
      />
      <h3>Differs from AWS</h3>
      <ul>
        <li>A failing rotation shows no error. Check the function's logs.</li>
        <li>A KMS key disabled later keeps working.</li>
      </ul>
    </HelpPanel>
  );
}
