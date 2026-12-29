import { useState } from "react";
import Box from "@cloudscape-design/components/box";
import FormField from "@cloudscape-design/components/form-field";
import Input from "@cloudscape-design/components/input";
import Modal from "@cloudscape-design/components/modal";
import SpaceBetween from "@cloudscape-design/components/space-between";
import {
  emptyOrError,
  EmptyState,
  Figure,
  FigureHeader,
  Table,
  type TableProps,
} from "@shared/components/table";
import {
  DEFAULT_SIMILAR_COUNT,
  type IndexRef,
  SIMILAR_COUNT,
  type SimilarVector,
  similarCountSchema,
} from "@localconsole/core/s3vectors";
import { useSimilarVectors } from "../hooks/useVectors.ts";
import { distanceText, metadataSummary, vectorKeyStyle } from "../vectorText.ts";

const columns: TableProps.ColumnDefinition<SimilarVector>[] = [
  {
    id: "key",
    header: "Key",
    isRowHeader: true,
    cell: ({ key }) => <span style={vectorKeyStyle}>{key}</span>,
  },
  {
    id: "distance",
    header: <FigureHeader>Distance</FigureHeader>,
    cell: ({ distance }) => <Figure>{distanceText(distance)}</Figure>,
  },
  { id: "metadata", header: "Metadata", cell: ({ metadata }) => metadataSummary(metadata) },
];

interface Props {
  index: IndexRef;
  vectorKey: string;
  onDismiss: () => void;
}

export function SimilarVectorsModal({ index, vectorKey, onDismiss }: Props) {
  const [countText, setCountText] = useState(String(DEFAULT_SIMILAR_COUNT));
  const [count, setCount] = useState(DEFAULT_SIMILAR_COUNT);
  const similar = useSimilarVectors(index, vectorKey, count);
  const countError = similarCountSchema.safeParse(countText).error?.issues[0].message;

  // An invalid count keeps the last results on screen
  const changeCount = (text: string) => {
    setCountText(text);
    const { data } = similarCountSchema.safeParse(text);
    if (data) setCount(data);
  };

  return (
    <Modal visible size='large' header={`Vectors similar to ${vectorKey}`} onDismiss={onDismiss}>
      <SpaceBetween size='m'>
        <Box color='text-body-secondary'>A smaller distance means more similar.</Box>
        <FormField
          label='Results'
          constraintText={`${SIMILAR_COUNT.min}–${SIMILAR_COUNT.max}`}
          errorText={countError}
        >
          <Input
            type='number'
            value={countText}
            onChange={({ detail }) => changeCount(detail.value)}
          />
        </FormField>
        <Table
          variant='borderless'
          trackBy='key'
          items={similar.data ?? []}
          loading={similar.isLoading}
          loadingText='Finding similar vectors'
          columnDefinitions={columns}
          wrapLines
          empty={emptyOrError(
            similar,
            <EmptyState
              title={
                similar.data === null
                  ? "This vector no longer exists."
                  : "No other vectors in this index"
              }
            />,
          )}
        />
      </SpaceBetween>
    </Modal>
  );
}
