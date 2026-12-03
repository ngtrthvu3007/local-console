import { useCallback, useState } from "react";
import { readStorage, writeStorage } from "@shared/storage.ts";

// AWS never returns the password, so keep user / pass in sessionStorage: survives reloads, cleared when the tab closes
const STORAGE_PREFIX = "localconsole:mq:";
const SESSION = "sessionStorage";

export function useBrokerAuthorization(broker: string) {
  const key = `${STORAGE_PREFIX}${broker}`;
  const [authorization, setAuthorization] = useState(() => readStorage(key, SESSION) ?? undefined);

  const update = useCallback(
    (value?: string) => {
      writeStorage(key, value ?? "", SESSION);
      setAuthorization(value);
    },
    [key],
  );

  return [authorization, update] as const;
}
