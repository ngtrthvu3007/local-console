import { useEffect } from "react";
import { createStore } from "../store.ts";

const store = createStore(false);

export const useFullWidthContent = store.use;

export function useFullWidth() {
  useEffect(() => {
    store.set(true);
    return () => store.set(false);
  }, []);
}
