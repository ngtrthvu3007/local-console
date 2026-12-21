import { useCallback, useState } from "react";
import { readStorage, writeStorage } from "@shared/storage.ts";

/** AWS never returns the password, so user / pass live in sessionStorage: kept across reloads, cleared when the tab closes. */
export const BROKER_AUTH_PREFIX = "localconsole:mq:";
export const BROKER_AUTH_AREA = "sessionStorage";

export function useBrokerAuthorization(broker: string) {
  const key = `${BROKER_AUTH_PREFIX}${broker}`;
  const [authorization, setAuthorization] = useState(
    () => readStorage(key, BROKER_AUTH_AREA) ?? undefined,
  );

  const update = useCallback(
    (value?: string) => {
      writeStorage(key, value ?? "", BROKER_AUTH_AREA);
      setAuthorization(value);
    },
    [key],
  );

  return [authorization, update] as const;
}
