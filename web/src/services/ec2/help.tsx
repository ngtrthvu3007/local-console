import HelpPanel from "@cloudscape-design/components/help-panel";
import Link from "@cloudscape-design/components/link";
import { EC2_SERVICE_ID } from "@localconsole/core/ec2";
import { SERVICE_DOCS_URL } from "@shared/constants.ts";
import { HelpAgentSection } from "@shared/components/HelpAgentSection.tsx";

export function Ec2Help() {
  return (
    <HelpPanel
      header={<h2>Amazon EC2</h2>}
      footer={
        <Link href={`${SERVICE_DOCS_URL}/${EC2_SERVICE_ID}`} external>
          Learn more
        </Link>
      }
    >
      <p>Instances that run as Docker containers, to test scripts that expect an EC2 host.</p>
      <h3>Common tasks</h3>
      <ul>
        <li>
          <b>Launch instance</b> with a shell script in <b>User data</b>.
        </li>
        <li>
          Wait for <b>Running</b> on the instance page.
        </li>
        <li>
          Stop and start it from <b>Actions</b> to test restarts.
        </li>
      </ul>
      <HelpAgentSection
        serviceId={EC2_SERVICE_ID}
        tools={["ec2_launch_instance", "ec2_read_instance"]}
      />
      <h3>Differs from AWS</h3>
      <ul>
        <li>Instances are containers, not VMs, and Windows isn't supported.</li>
        <li>User data runs 40–80 seconds after the first start, and only once.</li>
        <li>After Floci restarts, stop and start your instances.</li>
      </ul>
    </HelpPanel>
  );
}
