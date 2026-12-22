import Box from "@cloudscape-design/components/box";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import List from "@cloudscape-design/components/list";
import { services } from "../../registry.ts";
import { ServiceIcon } from "@shared/components/ServiceIcon.tsx";
import { useFollow } from "@shared/hooks/useFollow.ts";
import { timeAgo, useRecentPages, type RecentPage } from "@shared/recentPages.ts";

const TITLE = "Continue where you left off";

export function ContinueCard() {
  const recent = useRecentPages();
  const follow = useFollow();
  const now = Date.now();

  if (recent.length === 0) return null;

  const renderPage = (page: RecentPage) => {
    const service = services.find((candidate) => candidate.id === page.serviceId);

    return {
      id: page.path,
      icon: service && <ServiceIcon service={service} />,
      content: (
        <Link href={page.path} onFollow={follow}>
          {page.title}
        </Link>
      ),
      secondaryContent: page.context,
      actions: <Box color='text-body-secondary'>{timeAgo(page.visitedAt, now)}</Box>,
    };
  };

  return (
    <Container header={<Header variant='h2'>{TITLE}</Header>}>
      <div className='console-link-list'>
        <List ariaLabel={TITLE} items={recent} renderItem={renderPage} />
      </div>
    </Container>
  );
}
