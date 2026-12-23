import type { ReactNode } from "react";
import Container from "@cloudscape-design/components/container";
import Spinner from "@cloudscape-design/components/spinner";
import { isNotFoundError } from "@localconsole/core/shared";
import { LOGO_PATH } from "../constants.ts";
import { NotFound } from "./NotFound.tsx";
import { ErrorState, type FailableQuery } from "./table/TableStates.tsx";

const LOADING_LABEL = "Loading";
const DEFAULT_NOT_FOUND_DESCRIPTION =
  "It may have been deleted, the name is wrong, or it's in another region.";

// Shows after a short delay (CSS) so fast loads don't flash
export function PageSpinner({ logo = false }: { logo?: boolean }) {
  return (
    <div className='console-page-loading' role='status' aria-label={LOADING_LABEL}>
      {logo && <img src={LOGO_PATH} alt='' className='console-page-loading__logo' />}
      <Spinner size='large' />
    </div>
  );
}

interface PageStateOptions {
  ready: boolean;
  notFound?: boolean;
  title: string;
  backHref: string;
  backText: string;
  description?: string;
}

export function pageState(
  query: FailableQuery & { isLoading: boolean },
  {
    ready,
    notFound = query.isError && isNotFoundError(query.error),
    description = DEFAULT_NOT_FOUND_DESCRIPTION,
    ...back
  }: PageStateOptions,
): ReactNode | undefined {
  if (query.isLoading) return <PageSpinner />;
  if (notFound) return <NotFound description={description} {...back} />;

  if (!ready) {
    return (
      <Container>
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      </Container>
    );
  }

  return undefined;
}
