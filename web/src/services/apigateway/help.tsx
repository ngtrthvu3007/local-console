import HelpPanel from "@cloudscape-design/components/help-panel";
import Link from "@cloudscape-design/components/link";
import { HelpAgentSection } from "@shared/components";
import { useFlociStatus } from "@shared/hooks";
import { ACCESS_TOKEN_NOTE, APIGATEWAY_SERVICE_ID } from "@localconsole/core/apigateway";
import { isFlociNoteShown } from "@localconsole/core/shared";
import { SERVICE_DOCS_URL } from "@shared/constants.ts";

export function ApiGatewayHelp() {
  const { version } = useFlociStatus();
  return (
    <HelpPanel
      header={<h2>Amazon API Gateway</h2>}
      footer={
        <Link href={`${SERVICE_DOCS_URL}/${APIGATEWAY_SERVICE_ID}`} external>
          Learn more
        </Link>
      }
    >
      <p>REST, HTTP and WebSocket APIs in front of your functions.</p>
      <h3>Common tasks</h3>
      <ul>
        <li>
          <b>Create API</b>, then add a resource and method on <b>Resources</b> (REST) or a route on{" "}
          <b>Routes</b> (HTTP).
        </li>
        <li>
          <b>Create stage</b> on <b>Stages</b> and copy the invoke URL.
        </li>
        <li>
          Send a request from the method's <b>Test</b> tab, or choose a route key to test an HTTP
          route.
        </li>
      </ul>
      <HelpAgentSection
        serviceId={APIGATEWAY_SERVICE_ID}
        tools={["apigateway_put_method", "apigateway_test_method"]}
      />
      <h3>Differs from AWS</h3>
      <ul>
        {isFlociNoteShown(ACCESS_TOKEN_NOTE, version) && <li>{ACCESS_TOKEN_NOTE.text}</li>}
        <li>
          Call the local URL from <b>Stages</b>, not <code>*.amazonaws.com</code>.
        </li>
        <li>Every stage serves the latest setup; deployments do nothing.</li>
      </ul>
    </HelpPanel>
  );
}
