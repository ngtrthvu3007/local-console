import HelpPanel from "@cloudscape-design/components/help-panel";
import Link from "@cloudscape-design/components/link";
import { TERRAFORM_SERVICE_ID } from "@localconsole/core/terraform";
import { TERRAFORM_GUIDE_URL } from "@shared/constants.ts";
import { HelpAgentSection } from "@shared/components/HelpAgentSection.tsx";

export function TerraformHelp() {
  return (
    <HelpPanel
      header={<h2>Terraform / OpenTofu state</h2>}
      footer={
        <Link href={TERRAFORM_GUIDE_URL} external>
          Learn more
        </Link>
      }
    >
      <p>See what an apply wrote to Floci, and clear a lock a killed run left behind.</p>
      <h3>Common tasks</h3>
      <ul>
        <li>Open a state to see its resources and output names.</li>
        <li>Follow a resource to its page in the console.</li>
        <li>
          On a locked state, choose <b>Force unlock</b> when no run is in progress.
        </li>
      </ul>
      <HelpAgentSection
        serviceId={TERRAFORM_SERVICE_ID}
        tools={["terraform_read_state", "terraform_force_unlock"]}
      />
      <h3>Good to know</h3>
      <ul>
        <li>
          Only states in an S3 bucket of this Floci show. States on your disk (
          <code>backend "local"</code>) don't.
        </li>
        <li>Encrypted OpenTofu states and DynamoDB table locks aren't shown.</li>
      </ul>
    </HelpPanel>
  );
}
