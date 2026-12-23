import javascriptHighlight from "@cloudscape-design/code-view/highlight/javascript";
import pythonHighlight from "@cloudscape-design/code-view/highlight/python";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import Tabs from "@cloudscape-design/components/tabs";
import type { CodeSample } from "../../codeSamples.ts";
import { CodeSnippet } from "./CodeSnippet.tsx";

const LANGUAGES = [
  { id: "node", label: "Node.js", highlight: javascriptHighlight },
  { id: "python", label: "Python", highlight: pythonHighlight },
] as const;

const CONNECT_DESCRIPTION = "Code for your app, with this resource filled in.";

export function CodeSamples({ sample }: { sample: CodeSample }) {
  return (
    <Tabs
      disableContentPaddings
      tabs={LANGUAGES.map(({ id, label, highlight }) => ({
        id,
        label,
        content: (
          <CodeSnippet code={sample[id]} highlight={highlight} wrap ariaLabel={`${label} code`} />
        ),
      }))}
    />
  );
}

export function ConnectCard({ sample }: { sample: CodeSample }) {
  return (
    <Container
      header={
        <Header variant='h2' description={CONNECT_DESCRIPTION}>
          Connect
        </Header>
      }
    >
      <CodeSamples sample={sample} />
    </Container>
  );
}
