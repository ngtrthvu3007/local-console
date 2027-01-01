import { AiHelpPanel } from "@shared/components";
import { BEDROCK_TITLE } from "./routes.ts";

export function BedrockHelp() {
  return (
    <AiHelpPanel title={BEDROCK_TITLE}>
      <p>Your app and Lambda functions call Converse, and the AI service answers them.</p>
      <h3>Differs from AWS</h3>
      <ul>
        <li>Answers are stub text, not from a model.</li>
        <li>
          <code>ConverseStream</code>, <code>InvokeModel</code> and tool use aren't supported yet.
        </li>
      </ul>
    </AiHelpPanel>
  );
}
