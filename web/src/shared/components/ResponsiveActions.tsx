import type { ReactNode } from "react";
import "./ResponsiveActions.css";

export function ResponsiveActions({
  children,
  footer = false,
  toolbar = false,
}: {
  children: ReactNode;
  footer?: boolean;
  toolbar?: boolean;
}) {
  const className = [
    "console-actions",
    footer && "console-actions--footer",
    toolbar && "console-actions--toolbar",
  ]
    .filter(Boolean)
    .join(" ");

  return <div className={className}>{children}</div>;
}
