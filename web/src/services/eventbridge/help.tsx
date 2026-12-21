import HelpPanel from "@cloudscape-design/components/help-panel";
import Link from "@cloudscape-design/components/link";
import { EVENTBRIDGE_SERVICE_ID, PATTERN_LIMITS } from "@localconsole/core/eventbridge";
import { isFlociNoteShown } from "@localconsole/core/shared";
import { SERVICE_DOCS_URL } from "@shared/constants.ts";
import { HelpAgentSection } from "@shared/components/HelpAgentSection.tsx";
import { useFlociStatus } from "@shared/hooks/useFlociStatus.ts";

const WILDCARD_NOTE = PATTERN_LIMITS.anythingButWildcard;

export function EventBridgeHelp() {
  const { version } = useFlociStatus();
  return (
    <HelpPanel
      header={<h2>Amazon EventBridge</h2>}
      footer={
        <Link href={`${SERVICE_DOCS_URL}/${EVENTBRIDGE_SERVICE_ID}`} external>
          Learn more
        </Link>
      }
    >
      <p>Rules route your app's events to functions, queues and topics.</p>
      <h3>Common tasks</h3>
      <ul>
        <li>
          <b>Create rule</b> with an event pattern; check it with <b>Test pattern</b>.
        </li>
        <li>
          <b>Add target</b> on the rule's <b>Targets</b> tab.
        </li>
        <li>
          Try it with <b>Send events</b> under <b>Event buses</b>.
        </li>
      </ul>
      <HelpAgentSection
        serviceId={EVENTBRIDGE_SERVICE_ID}
        tools={["eventbridge_put_event", "eventbridge_add_target"]}
      />
      <h3>Differs from AWS</h3>
      <ul>
        {isFlociNoteShown(WILDCARD_NOTE, version) && <li>{WILDCARD_NOTE.text}</li>}
        <li>An event sent to a missing bus is dropped, but still gets an ID.</li>
        <li>A one-time schedule in the past runs right away.</li>
      </ul>
    </HelpPanel>
  );
}
