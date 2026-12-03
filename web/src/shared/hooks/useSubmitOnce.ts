import { useRef } from "react";

// Async validation means isPending isn't set yet when a second click lands;
// without this guard a double click creates two resources
export function useSubmitOnce(submit: () => Promise<unknown>) {
  const submitting = useRef(false);

  return async () => {
    if (submitting.current) return;
    submitting.current = true;

    try {
      await submit();
    } finally {
      submitting.current = false;
    }
  };
}
