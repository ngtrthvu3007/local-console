import { useEffect } from "react";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import { useFlociStatus } from "@shared/hooks/useFlociStatus.ts";
import { hideGetStarted, showGetStarted, useGetStarted } from "@shared/getStarted.ts";

const TITLE = "Get started";
const HIDE_LABEL = "Hide";

export function GetStarted() {
  const state = useGetStarted();
  const running = useFlociStatus().state === "running";

  const allDone = running && !!state.copied && !!state.openedResource;

  useEffect(() => {
    if (allDone) hideGetStarted();
  }, [allDone]);

  if (!showGetStarted(state, running)) return null;

  const steps = [
    { done: running, text: "Floci is running" },
    { done: !!state.copied, text: "Connect your app", hint: "copy the settings below" },
    {
      done: !!state.openedResource,
      text: "See your first resource",
      hint: "create one, or run your app",
    },
  ];

  return (
    <Container
      header={
        <Header variant='h2' actions={<Button onClick={hideGetStarted}>{HIDE_LABEL}</Button>}>
          {TITLE}
        </Header>
      }
    >
      <SpaceBetween size='xs'>
        {steps.map((step) => (
          <StatusIndicator key={step.text} type={step.done ? "success" : "pending"}>
            {step.text}
            {step.hint && !step.done && (
              <Box variant='span' color='text-body-secondary'>
                {" "}
                · {step.hint}
              </Box>
            )}
          </StatusIndicator>
        ))}
      </SpaceBetween>
    </Container>
  );
}
