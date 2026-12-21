import HelpPanel from "@cloudscape-design/components/help-panel";
import Link from "@cloudscape-design/components/link";
import { KMS_SERVICE_ID } from "@localconsole/core/kms";
import { SERVICE_DOCS_URL } from "@shared/constants.ts";
import { HelpAgentSection } from "@shared/components/HelpAgentSection.tsx";

export function KmsHelp() {
  return (
    <HelpPanel
      header={<h2>AWS Key Management Service</h2>}
      footer={
        <Link href={`${SERVICE_DOCS_URL}/${KMS_SERVICE_ID}`} external>
          Learn more
        </Link>
      }
    >
      <p>Keys to try encryption on, and to pick for other services.</p>
      <h3>Common tasks</h3>
      <ul>
        <li>
          <b>Create key</b> with an alias.
        </li>
        <li>
          On <b>Try it</b>, encrypt some text and decrypt it back.
        </li>
        <li>Pick the key when you create a secret, queue or table.</li>
      </ul>
      <HelpAgentSection serviceId={KMS_SERVICE_ID} tools={["kms_create_key", "kms_read_key"]} />
      <h3>Differs from AWS</h3>
      <ul>
        <li>Other services keep using a key after you disable it.</li>
        <li>Key policies aren't enforced.</li>
      </ul>
    </HelpPanel>
  );
}
