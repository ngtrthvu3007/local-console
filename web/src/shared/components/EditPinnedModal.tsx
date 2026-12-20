import { lazy, Suspense, useState } from "react";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { usePinnedServices } from "../pinnedServices.ts";

const EditPinnedModal = lazy(() => import("./EditPinnedDialog.tsx"));

const EDIT_TEXT = "Edit";
const MODAL_HEADER = "Edit pinned services";
const NOTHING_PINNED_TEXT = "Nothing pinned";

/** Sits in the `info` slot of the Pinned group, so the sidebar items stay free of modal state. */
export function EditPinnedButton() {
  const { pinned } = usePinnedServices();
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);

  return (
    <>
      <SpaceBetween direction='horizontal' size='xs' alignItems='center'>
        {pinned.length === 0 && (
          <Box variant='small' color='text-status-inactive'>
            {NOTHING_PINNED_TEXT}
          </Box>
        )}
        <Button
          variant='inline-link'
          ariaLabel={MODAL_HEADER}
          onClick={() => {
            setLoaded(true);
            setOpen(true);
          }}
        >
          {EDIT_TEXT}
        </Button>
      </SpaceBetween>
      {loaded && (
        <Suspense fallback={null}>
          <EditPinnedModal visible={open} onDismiss={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  );
}
