import Box from "@cloudscape-design/components/box";
import Container from "@cloudscape-design/components/container";
import ContentLayout from "@cloudscape-design/components/content-layout";
import Grid, { type GridProps } from "@cloudscape-design/components/grid";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { PinServiceButton } from "@shared/components";
import { useBreadcrumbs, useFollow, useHelpPanel } from "@shared/hooks";
import { BEDROCK_PATH } from "@shared/constants.ts";
import { GetStarted } from "../components/GetStarted.tsx";
import { GoodToKnow } from "../components/GoodToKnow.tsx";
import { HowItWorks } from "../components/HowItWorks.tsx";
import { AiHelp } from "../help.tsx";
import { AI_TITLE, overviewCrumbs } from "../routes.ts";

// The intro beside the Get started box, stacked on narrow screens
const INTRO_GRID: GridProps.ElementDefinition[] = [
  { colspan: { default: 12, s: 7 } },
  { colspan: { default: 12, s: 5 } },
];

export function OverviewPage() {
  useBreadcrumbs(overviewCrumbs);
  useHelpPanel(AiHelp);
  const follow = useFollow();

  return (
    <ContentLayout
      header={
        <Grid gridDefinition={INTRO_GRID}>
          <Header
            variant='h1'
            info={<PinServiceButton />}
            description='Build and test Amazon Bedrock apps without an AWS account. Answers come from your own computer: no cost, no data sent out.'
          >
            {AI_TITLE}
          </Header>
          <GetStarted />
        </Grid>
      }
    >
      <SpaceBetween size='l'>
        <HowItWorks />
        <Container header={<Header variant='h2'>Features</Header>}>
          <SpaceBetween size='xxs'>
            <Link href={BEDROCK_PATH} onFollow={follow} fontSize='heading-s'>
              Bedrock
            </Link>
            <Box>Your app calls Converse and gets an answer.</Box>
          </SpaceBetween>
        </Container>
        <GoodToKnow />
      </SpaceBetween>
    </ContentLayout>
  );
}
