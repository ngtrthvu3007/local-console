import { BreakableText } from "@shared/components/BreakableText.tsx";
import { FunctionNameLink } from "../../lambda/components/FunctionLink.tsx";
import {
  INTEGRATION_ARROW,
  describeIntegration,
  integrationLabel,
  lambdaLabel,
} from "@localconsole/core/apigateway";

export function IntegrationValue({ type, uri }: { type?: string; uri?: string }) {
  const view = describeIntegration(type, uri);
  if (view.kind === "lambda" && view.functionName) {
    return (
      <>
        {lambdaLabel(view.proxy) + INTEGRATION_ARROW}
        <FunctionNameLink name={view.functionName} />
      </>
    );
  }
  return <BreakableText text={integrationLabel(view, uri)} />;
}
