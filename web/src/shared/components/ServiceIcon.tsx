import type { ServiceDefinition } from "../../registry.ts";
import { SERVICE_CATEGORY_COLORS, SERVICE_GLYPH_SIZE_PX } from "../constants.ts";

// Decorative only: the service name always sits next to it
export function ServiceIcon({
  service,
}: {
  service: Pick<ServiceDefinition, "icon" | "category">;
}) {
  const { icon: Glyph, category } = service;

  return (
    <span
      className='console-service-icon'
      style={{ background: SERVICE_CATEGORY_COLORS[category] }}
      aria-hidden
    >
      <Glyph size={SERVICE_GLYPH_SIZE_PX} />
    </span>
  );
}
