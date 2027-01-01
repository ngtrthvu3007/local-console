import { AiHelpPanel } from "@shared/components";
import { AI_TITLE } from "./routes.ts";

export function AiHelp() {
  return (
    <AiHelpPanel title={AI_TITLE}>
      <p>
        Build and test Amazon Bedrock apps on your own machine. The AI service answers them, so you
        need no AWS account.
      </p>
      <h3>Good to know</h3>
      <ul>
        <li>The AI service is off until you start it.</li>
        <li>It runs on its own: these pages work while Floci is down.</li>
      </ul>
    </AiHelpPanel>
  );
}
