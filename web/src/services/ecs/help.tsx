import HelpPanel from "@cloudscape-design/components/help-panel";
import Link from "@cloudscape-design/components/link";
import { HelpAgentSection } from "@shared/components";
import { ECS_SERVICE_ID } from "@localconsole/core/ecs";
import { SERVICE_DOCS_URL } from "@shared/constants.ts";

export function EcsHelp() {
  return (
    <HelpPanel
      header={<h2>Amazon Elastic Container Service</h2>}
      footer={
        <Link href={`${SERVICE_DOCS_URL}/${ECS_SERVICE_ID}`} external>
          Learn more
        </Link>
      }
    >
      <p>Run your containers as one-off tasks or services, the way they run on ECS.</p>
      <h3>Common tasks</h3>
      <ul>
        <li>
          <b>Create new task definition</b> with your image and command.
        </li>
        <li>
          Create a cluster, then <b>Run task</b>.
        </li>
        <li>
          Read the output on the task's <b>Logs</b> tab.
        </li>
        <li>
          Open a shell in a running container with the command on the task's <b>Containers</b> tab.
        </li>
      </ul>
      <HelpAgentSection serviceId={ECS_SERVICE_ID} tools={["ecs_run_task", "ecs_read_task"]} />
      <h3>Differs from AWS</h3>
      <ul>
        <li>When Floci restarts, it forgets standalone and stopped tasks.</li>
        <li>Fargate task ports aren't published to your machine.</li>
      </ul>
    </HelpPanel>
  );
}
