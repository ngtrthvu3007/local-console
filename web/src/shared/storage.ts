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
