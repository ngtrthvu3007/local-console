import { createStore } from "./store.ts";

type StorageArea = "localStorage" | "sessionStorage";

// Storage can be blocked (private mode, blocked site data), even on accessing window[area].
// Data here is only a convenience, losing it is fine
export function readStorage(key: string, area: StorageArea = "localStorage"): string | null {
  try {
    return window[area].getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage(key: string, value: string, area: StorageArea = "localStorage") {
  try {
    if (value) window[area].setItem(key, value);
    else window[area].removeItem(key);
  } catch {
    // Not saved: lasts only for this visit
  }
}

/** Store whose value is read from storage once and written back on every `set`. */
export function createStoredStore<T>(
  key: string,
  parse: (raw: string | null) => T,
  serialize: (value: T) => string,
) {
  const store = createStore(parse(readStorage(key)));

  return {
    get: store.get,
    use: store.use,
    set(value: T) {
      writeStorage(key, serialize(value));
      store.set(value);
    },
  };
}
