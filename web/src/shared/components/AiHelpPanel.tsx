import type { ReactNode } from "react";
import HelpPanel from "@cloudscape-design/components/help-panel";
import Link from "@cloudscape-design/components/link";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { AI_GUIDE_URL, AI_OVERVIEW_PATH } from "../constants.ts";
import { useFollow } from "../hooks/useFollow.ts";

export function AiHelpPanel({ title, children }: { title: string; children: ReactNode }) {
  const follow = useFollow();
  return (
    <HelpPanel
      header={<h2>{title}</h2>}
      footer={
        <SpaceBetween size='xxs'>
          <Link href={AI_OVERVIEW_PATH} onFollow={follow}>
            AI overview
          </Link>
          <Link href={AI_GUIDE_URL} external>
            AI guide
          </Link>
        </SpaceBetween>
      }
    >
      {children}
    </HelpPanel>
  );
}
