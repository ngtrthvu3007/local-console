import { useState } from "react";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Modal from "@cloudscape-design/components/modal";
import Multiselect, { type MultiselectProps } from "@cloudscape-design/components/multiselect";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { services } from "../../registry.ts";
import { SERVICE_GROUPS } from "../constants.ts";
import { SERVICE_GROUP_IDS } from "../navGroups.ts";
import { keepPinOrder, usePinnedServices } from "../pinnedServices.ts";
import { ModalFooter } from "./ModalFooter.tsx";

const EDIT_TEXT = "Edit";
const MODAL_HEADER = "Edit pinned services";
const NOTHING_PINNED_TEXT = "Nothing pinned";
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

function EditPinnedModal({ onDismiss }: { onDismiss: () => void }) {
  const { pinned, setPinned } = usePinnedServices();
  const [draft, setDraft] = useState(() => pinned.map((service) => service.id));

  return (
    <Modal
      visible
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

/** Sits in the `info` slot of the Pinned group, so the sidebar items stay free of modal state. */
export function EditPinnedButton() {
  const { pinned } = usePinnedServices();
  const [open, setOpen] = useState(false);

  return (
    <>
      <SpaceBetween direction='horizontal' size='xs' alignItems='center'>
        {pinned.length === 0 && (
          <Box variant='small' color='text-status-inactive'>
            {NOTHING_PINNED_TEXT}
          </Box>
        )}
        <Button variant='inline-link' ariaLabel={MODAL_HEADER} onClick={() => setOpen(true)}>
          {EDIT_TEXT}
        </Button>
      </SpaceBetween>
      {open && <EditPinnedModal onDismiss={() => setOpen(false)} />}
    </>
  );
}
