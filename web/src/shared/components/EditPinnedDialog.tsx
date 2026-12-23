import { useState } from "react";
import Modal from "@cloudscape-design/components/modal";
import Multiselect, { type MultiselectProps } from "@cloudscape-design/components/multiselect";
import { services } from "../../registry.ts";
import { SERVICE_GROUPS } from "../constants.ts";
import { SERVICE_GROUP_IDS } from "../navGroups.ts";
import { keepPinOrder, usePinnedServices } from "../pinnedServices.ts";
import { ModalFooter } from "./modal/ModalFooter.tsx";

const MODAL_HEADER = "Edit pinned services";
const SAVE_TEXT = "Save";
const PLACEHOLDER = "Choose services";

const GROUPED_OPTIONS: MultiselectProps.OptionGroup[] = SERVICE_GROUP_IDS.map((group) => ({
  label: SERVICE_GROUPS[group].label,
  options: services
    .filter((service) => service.group === group)
    .map((service) => ({ value: service.id, label: service.name })),
}));

const SERVICE_OPTIONS = GROUPED_OPTIONS.flatMap((group) => group.options);

const selectedIds = (options: readonly MultiselectProps.Option[]) =>
  options.flatMap((option) => (option.value ? [option.value] : []));

/** Stays mounted after first open so Modal restores focus on close; the draft is re-seeded each time it opens. */
export default function EditPinnedModal({
  visible,
  onDismiss,
}: {
  visible: boolean;
  onDismiss: () => void;
}) {
  const { pinned, setPinned } = usePinnedServices();
  const [draft, setDraft] = useState(() => pinned.map((service) => service.id));
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setDraft(pinned.map((service) => service.id));
  }

  return (
    <Modal
      visible={visible}
      onDismiss={onDismiss}
      header={MODAL_HEADER}
      footer={
        <ModalFooter
          actionText={SAVE_TEXT}
          onAction={() => {
            setPinned(draft);
            onDismiss();
          }}
          onCancel={onDismiss}
        />
      }
    >
      <Multiselect
        ariaLabel={MODAL_HEADER}
        placeholder={PLACEHOLDER}
        filteringType='auto'
        options={GROUPED_OPTIONS}
        selectedOptions={draft.flatMap((id) =>
          SERVICE_OPTIONS.filter((option) => option.value === id),
        )}
        onChange={({ detail }) =>
          setDraft((current) => keepPinOrder(current, selectedIds(detail.selectedOptions)))
        }
      />
    </Modal>
  );
}
