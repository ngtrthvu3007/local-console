import { useEffect, type ReactNode } from "react";
import { createStore } from "../store.ts";

interface SplitPanelContent {
  header: string;
  description?: ReactNode;
  body: ReactNode;
  onClose: () => void;
}

const store = createStore<SplitPanelContent | null>(null);

export const useSplitPanelContent = store.use;

export function useSplitPanel(content: SplitPanelContent | null) {
  // Runs after every render since content is a new element; no loop, as a Layout re-render doesn't re-render the page
  useEffect(() => store.set(content));
  useEffect(() => () => store.set(null), []);
}
