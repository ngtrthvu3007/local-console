import { ReferenceLink } from "@shared/components/MissingReference.tsx";
import { useBuses } from "../hooks/useBuses.ts";
import { eventbridgeRoutes } from "@localconsole/core/eventbridge";

// Buses have no detail page to probe, so compare with the loaded bus list to show "not found"
export function BusLink({ name }: { name: string }) {
  const buses = useBuses().data;
  const missing = buses !== undefined && !buses.some((bus) => bus.name === name);
  return <ReferenceLink name={name} href={eventbridgeRoutes.rules(name)} missing={missing} />;
}
