import { useCallback, useState } from "react";
import { COMPACT_WIDTH_PX } from "../constants.ts";

// Measure the container, not the screen: an open sidebar narrows it too. Callback ref because the element may mount late
export function useIsCompact(maxWidth = COMPACT_WIDTH_PX) {
  const [compact, setCompact] = useState(false);

  const ref = useCallback(
    (element: HTMLElement | null) => {
      if (!element) return;

      const observer = new ResizeObserver(([entry]) =>
        setCompact(entry.contentRect.width < maxWidth),
      );

      setCompact(element.clientWidth < maxWidth);
      observer.observe(element);
      return () => observer.disconnect();
    },
    [maxWidth],
  );

  return { ref, compact };
}
