import { useEffect, useRef } from "react";

// StrictMode runs effects twice: a second SQS poll / RabbitMQ peek would swallow messages
export function useRunOnMount(run: () => void) {
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    run();
  }, [run]);
}
