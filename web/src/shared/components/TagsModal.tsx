import { useState } from "react";
import Modal from "@cloudscape-design/components/modal";
import TagEditor, { type TagEditorProps } from "@cloudscape-design/components/tag-editor";
import { ModalFooter } from "./ModalFooter.tsx";

export interface Tag {
  key: string;
  value: string;
}

/** TagEditor only marks removed tags, it doesn't drop them. */
export const activeTags = (tags: readonly TagEditorProps.Tag[]): Tag[] =>
  tags.filter((tag) => !tag.markedForRemoval).map(({ key, value }) => ({ key, value }));

interface Props {
  header: string;
  /** Saved tags; must be loaded before mounting. */
  tags: Tag[];
  saving?: boolean;
  tagLimit?: number;
  onSave: (tags: Tag[]) => void;
  onDismiss: () => void;
}

/** Mount only while open: the draft is seeded from tags at open time. */
export function TagsModal({ header, tags, saving, tagLimit, onSave, onDismiss }: Props) {
  const [draft, setDraft] = useState<TagEditorProps.Tag[]>(() =>
    tags.map((tag) => ({ ...tag, existing: true })),
  );
  const [valid, setValid] = useState(true);

  return (
    <Modal
      visible
      onDismiss={onDismiss}
      size='large'
      header={header}
      footer={
        <ModalFooter
          actionText='Save changes'
          disabled={!valid}
          loading={saving}
          onAction={() => onSave(activeTags(draft))}
          onCancel={onDismiss}
        />
      }
    >
      <TagEditor
        tags={draft}
        tagLimit={tagLimit}
        onChange={({ detail }) => {
          setDraft([...detail.tags]);
          setValid(detail.valid);
        }}
      />
    </Modal>
  );
}
