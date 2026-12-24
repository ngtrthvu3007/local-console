import Button from "@cloudscape-design/components/button";
import Header from "@cloudscape-design/components/header";
import Table from "@shared/components/table/ResponsiveTable.tsx";
import { EmptyState } from "./TableStates.tsx";
import type { Tag } from "../modal/TagsModal.tsx";

interface Props {
  tags: Tag[];
  loading?: boolean;
  onEdit: () => void;
}

export function TagsTable({ tags, loading, onEdit }: Props) {
  return (
    <Table
      variant='container'
      items={tags}
      loading={loading}
      loadingText='Loading tags'
      trackBy='key'
      columnDefinitions={[
        { id: "key", header: "Key", cell: (tag) => tag.key, isRowHeader: true },
        { id: "value", header: "Value", cell: (tag) => tag.value },
      ]}
      empty={<EmptyState title='No tags' />}
      header={
        <Header counter={`(${tags.length})`} actions={<Button onClick={onEdit}>Edit</Button>}>
          Tags
        </Header>
      }
    />
  );
}
