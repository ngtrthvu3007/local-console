import Box from "@cloudscape-design/components/box";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { useFollow } from "@shared/hooks";
import { LOCAL_ANSWER_START } from "@shared/constants.ts";
import { CONNECT_SECTION, NOT_SUPPORTED_SECTION, sectionPath } from "../routes.ts";

export function HowItWorks() {
  const follow = useFollow();

  const steps = [
    {
      title: "Turn on AI",
      text: "The AI service is off until you start it. It runs in its own container, ai.",
    },
    {
      title: "Connect your app",
      text: "Point Bedrock Runtime at the AI service with one environment variable. S3, SQS and your other services still go to Floci.",
      link: { text: "How apps and Lambda reach it", section: CONNECT_SECTION },
    },
    {
      title: "Get your first answer",
      text: `Call Converse as usual. The AI service is a stub for now: it runs no real model, and answers with “${LOCAL_ANSWER_START} for model=<your model ID>”.`,
      link: { text: "What isn't supported yet", section: NOT_SUPPORTED_SECTION },
    },
  ];

  return (
    <Container header={<Header variant='h2'>How it works</Header>}>
      <ColumnLayout columns={steps.length} variant='text-grid'>
        {steps.map(({ title, text, link }, index) => (
          <SpaceBetween key={title} size='xxs'>
            <Box variant='h3' padding='n'>
              {index + 1}. {title}
            </Box>
            <Box variant='p'>{text}</Box>
            {link && (
              <Link href={sectionPath(link.section)} onFollow={follow}>
                {link.text}
              </Link>
            )}
          </SpaceBetween>
        ))}
      </ColumnLayout>
    </Container>
  );
}
