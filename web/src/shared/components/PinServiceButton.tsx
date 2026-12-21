import { useLocation } from "react-router";
import Button from "@cloudscape-design/components/button";
import { services } from "../../registry.ts";
import { serviceIdFromPath } from "../navGroups.ts";
import { usePinnedServices } from "../pinnedServices.ts";

const SERVICE_IDS = services.map((service) => service.id);
const pinLabel = (name: string) => `Pin ${name} to the sidebar`;
const unpinLabel = (name: string) => `Unpin ${name} from the sidebar`;

export function PinServiceButton() {
  const { pathname } = useLocation();
  const { pinned, toggle } = usePinnedServices();
  const id = serviceIdFromPath(pathname, SERVICE_IDS);
  const service = services.find((candidate) => candidate.id === id);
  if (!service) return null;
  const isPinned = pinned.some((p) => p.id === service.id);

  return (
    <span className='console-pin-button'>
      <Button
        variant='icon'
        iconName={isPinned ? "star-filled" : "star"}
        ariaLabel={isPinned ? unpinLabel(service.name) : pinLabel(service.name)}
        onClick={() => toggle(service.id)}
      />
    </span>
  );
}
