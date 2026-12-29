import jsonHighlight from "@cloudscape-design/code-view/highlight/json";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { PageSpinner } from "@shared/components";
import { CodeSnippet } from "@shared/components/code";
import { EmptyState, ErrorState } from "@shared/components/table";
import { prettyJson } from "@localconsole/core/shared";
import type { IndexRef } from "@localconsole/core/s3vectors";
import { useVector } from "../hooks/useVectors.ts";

export function VectorPanelBody({ index, vectorKey }: { index: IndexRef; vectorKey: string }) {
  const vector = useVector(index, vectorKey);

  if (vector.isLoading) return <PageSpinner />;
  if (vector.data === null) return <EmptyState title='This vector no longer exists.' />;
  if (!vector.data) return <ErrorState error={vector.error} onRetry={() => vector.refetch()} />;

  const { metadata = {}, values } = vector.data;

  return (
    <SpaceBetween size='l'>
      <SpaceBetween size='xs'>
        <Header variant='h3'>Metadata</Header>
        <CodeSnippet
          code={prettyJson(metadata)}
          highlight={jsonHighlight}
          wrap
          ariaLabel='Metadata'
          copyLabel='Copy metadata'
        />
      </SpaceBetween>
      <SpaceBetween size='xs'>
        <Header variant='h3' counter={`(${values.length})`}>
          Values
        </Header>
        <CodeSnippet
          code={JSON.stringify(values)}
          wrap
          ariaLabel='Values'
          copyLabel='Copy values'
        />
      </SpaceBetween>
    </SpaceBetween>
  );
}
