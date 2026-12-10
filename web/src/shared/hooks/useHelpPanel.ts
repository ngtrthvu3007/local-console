import { useEffect, type ComponentType } from "react";
import { createStore } from "../store.ts";

const store = createStore<ComponentType | null>(null);

export const useHelpPanelContent = store.use;

export function useHelpPanel(Help: ComponentType) {
  useEffect(() => {
    store.set(Help);
    return () => store.set(null);
  }, [Help]);
}
