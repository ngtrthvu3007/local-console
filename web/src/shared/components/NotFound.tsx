import { useEffect } from "react";
import { useLocation } from "react-router";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import { useFollow } from "../hooks/useFollow.ts";
import { forgetMissingPage } from "../recentPages.ts";
import { EmptyState } from "./table/TableStates.tsx";

interface Props {
  title: string;
  description: string;
  backHref: string;
  backText: string;
}

export function NotFound({ title, description, backHref, backText }: Props) {
  const follow = useFollow();
  const { pathname, search } = useLocation();
  useEffect(() => forgetMissingPage(pathname, search), [pathname, search]);
  return (
    <Container>
      <EmptyState
        title={title}
        titleTag='h1'
        description={description}
        action={
          <Button href={backHref} onFollow={follow}>
            {backText}
          </Button>
        }
      />
    </Container>
  );
}
