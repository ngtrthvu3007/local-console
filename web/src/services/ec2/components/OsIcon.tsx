import type { Image } from "@aws-sdk/client-ec2";
import {
  IconBrandAmazon,
  IconBrandDebian,
  IconBrandRedhat,
  IconBrandUbuntu,
  IconBrandWindows,
  IconTerminal2,
  type Icon,
} from "@tabler/icons-react";
import { SERVICE_GLYPH_SIZE_PX } from "@shared/constants.ts";

interface OsStyle {
  icon: Icon;
  color: string;
}

const GENERIC_OS: OsStyle = { icon: IconTerminal2, color: "#6B7280" };

// First matching rule wins. Tabler has logos only for the first 5 OSes; Rocky / SUSE / Alpine use a generic icon in a distinct color
const OS_STYLES: { pattern: RegExp; style: OsStyle }[] = [
  { pattern: /amzn|al2023|amazon/i, style: { icon: IconBrandAmazon, color: "#FF9900" } },
  { pattern: /ubuntu/i, style: { icon: IconBrandUbuntu, color: "#E95420" } },
  { pattern: /debian/i, style: { icon: IconBrandDebian, color: "#A81D33" } },
  { pattern: /windows/i, style: { icon: IconBrandWindows, color: "#0078D4" } },
  { pattern: /rhel|red hat/i, style: { icon: IconBrandRedhat, color: "#EE0000" } },
  { pattern: /rocky/i, style: { ...GENERIC_OS, color: "#10B981" } },
  { pattern: /suse|sles|smlm/i, style: { ...GENERIC_OS, color: "#73BA25" } },
  { pattern: /alpine/i, style: { ...GENERIC_OS, color: "#0D597F" } },
];

export function osStyleOf(image?: Image): OsStyle {
  const text = `${image?.Name ?? ""} ${image?.Description ?? ""}`;
  return OS_STYLES.find(({ pattern }) => pattern.test(text))?.style ?? GENERIC_OS;
}

// Decorative only (the OS name is in the text), so hidden from screen readers
export function OsIcon({ image }: { image?: Image }) {
  const { icon: Glyph, color } = osStyleOf(image);

  return (
    <span className='console-service-icon' style={{ background: color }} aria-hidden>
      <Glyph size={SERVICE_GLYPH_SIZE_PX} />
    </span>
  );
}
